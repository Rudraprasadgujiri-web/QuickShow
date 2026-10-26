import Stripe from "stripe";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";

import Booking from "../models/Booking.js";
import Show from "../models/Show.js";
import { inngest } from "../inngest/index.js";

const SEAT_PATTERN = /^[A-J][1-9]$/;
const MAX_SEATS = 5;

class SeatConfirmationError extends Error {
  constructor(message) {
    super(message);
    this.name = "SeatConfirmationError";
  }
}

const getStripe = () =>
  new Stripe(process.env.STRIPE_SECRET_KEY);

const getPaymentIntentId = (object) => {
  const value = object?.payment_intent;

  return typeof value === "string"
    ? value
    : value?.id || null;
};

const getBookingId = (object) =>
  object?.metadata?.bookingId || null;

const getExpectedPaise = (booking) =>
  Math.round(Number(booking.amount) * 100);

const validSeats = (seats) =>
  Array.isArray(seats) &&
  seats.length >= 1 &&
  seats.length <= MAX_SEATS &&
  seats.every(
    (seat) =>
      typeof seat === "string" &&
      SEAT_PATTERN.test(seat)
  ) &&
  new Set(seats).size === seats.length;

// ==========================================
// RELEASE SEATS AFTER CANCELLATION
// ==========================================

const releaseCancelledSeats = async (booking) => {
  const bookingId = booking._id.toString();

  for (const seat of booking.bookedSeats || []) {
    if (!SEAT_PATTERN.test(seat)) continue;

    // Modern bookings store booking ID as owner.
    const released = await Show.updateOne(
      {
        _id: booking.show,
        [`occupiedSeats.${seat}`]: bookingId,
      },
      {
        $unset: {
          [`occupiedSeats.${seat}`]: "",
        },
      }
    );

    if (released.modifiedCount > 0) continue;

    // Legacy bookings may store Clerk user ID.
    // Never release that seat if another active
    // paid booking by the same user owns it.
    const otherBooking = await Booking.exists({
      _id: { $ne: booking._id },
      user: booking.user,
      show: booking.show,
      bookedSeats: seat,
      isPaid: true,
      cancellationStatus: {
        $nin: ["cancelled", "refund_pending"],
      },
    });

    if (otherBooking) continue;

    await Show.updateOne(
      {
        _id: booking.show,
        [`occupiedSeats.${seat}`]: booking.user,
      },
      {
        $unset: {
          [`occupiedSeats.${seat}`]: "",
        },
      }
    );
  }
};

// ==========================================
// VERIFY CANCELLATION REFUND
// ==========================================

const findCancellationBooking = async (refund) => {
  const bookingId = getBookingId(refund);

  if (
    bookingId &&
    mongoose.isValidObjectId(bookingId)
  ) {
    return Booking.findById(bookingId)
      .select("+paymentIntentId +refundId");
  }

  // Fallback for refunds without booking metadata.
  // Only match a refund already recorded against
  // a cancellation request.
  return Booking.findOne({
    refundId: refund.id,
    cancellationStatus: {
      $in: ["refund_pending", "cancelled"],
    },
  }).select("+paymentIntentId +refundId");
};

const validateCancellationRefund = (
  booking,
  refund
) => {
  if (!booking) return false;

  if (
    !["refund_pending", "cancelled"].includes(
      booking.cancellationStatus
    )
  ) {
    return false;
  }

  if (
    !booking.paymentIntentId ||
    booking.paymentIntentId !==
      getPaymentIntentId(refund)
  ) {
    throw new Error(
      "Cancellation refund payment reference mismatch."
    );
  }

  if (
    booking.refundId &&
    booking.refundId !== refund.id
  ) {
    throw new Error(
      "Cancellation refund ID mismatch."
    );
  }

  const expectedPaise = getExpectedPaise(booking);

  if (
    !Number.isSafeInteger(expectedPaise) ||
    expectedPaise < 50 ||
    refund.amount !== expectedPaise ||
    refund.currency?.toLowerCase() !== "inr"
  ) {
    throw new Error(
      "Cancellation refund amount or currency mismatch."
    );
  }

  return true;
};

// ==========================================
// FINALIZE SUCCESSFUL REFUND
// ==========================================

const finalizeRefund = async (refund) => {
  const booking = await findCancellationBooking(
    refund
  );

  if (!validateCancellationRefund(booking, refund)) {
    return;
  }

  if (refund.status !== "succeeded") {
    return;
  }

  // Only the cancellation workflow may
  // invalidate an issued ticket.
  const result = await Booking.updateOne(
    {
      _id: booking._id,
      cancellationStatus: "refund_pending",
      $or: [
        { refundId: refund.id },
        { refundId: null },
        { refundId: { $exists: false } },
      ],
    },
    {
      $set: {
        cancellationStatus: "cancelled",
        cancelledAt: new Date(),
        refundId: refund.id,
        refundStatus: "succeeded",
        refundAmount: refund.amount / 100,
        ticketToken: null,
        ticketIssuedAt: null,
        paymentLink: "",
      },
    }
  );

  // Retry seat release even when the booking
  // was already marked cancelled.
  if (
    result.modifiedCount > 0 ||
    booking.cancellationStatus === "cancelled"
  ) {
    await releaseCancelledSeats(booking);
  }
};

// ==========================================
// HANDLE REFUND STATUS UPDATES
// ==========================================

const handleRefundEvent = async (refund) => {
  const booking = await findCancellationBooking(
    refund
  );

  if (!validateCancellationRefund(booking, refund)) {
    return;
  }

  if (refund.status === "succeeded") {
    await finalizeRefund(refund);
    return;
  }

  await Booking.updateOne(
    {
      _id: booking._id,
      cancellationStatus: "refund_pending",
      $or: [
        { refundId: refund.id },
        { refundId: null },
        { refundId: { $exists: false } },
      ],
    },
    {
      $set: {
        refundId: refund.id,
        refundStatus: refund.status,
      },
    }
  );
};

// ==========================================
// CONFIRM SUCCESSFUL STRIPE PAYMENT
// ==========================================

const confirmCheckoutPayment = async (
  checkout,
  bookingId,
  paymentIntentId
) => {
  let newlyConfirmed = false;

  const mongoSession =
    await mongoose.startSession();

  try {
    await mongoSession.withTransaction(async () => {
      const booking = await Booking.findById(
        bookingId
      )
        .select("+ticketToken +paymentIntentId")
        .session(mongoSession);

      if (!booking) {
        throw new Error(
          "Paid booking was not found."
        );
      }

      // Verify Checkout Session booking metadata.
      if (
        String(checkout.metadata?.bookingId) !==
        String(bookingId)
      ) {
        throw new Error(
          "Stripe Checkout booking metadata mismatch."
        );
      }

      const expectedPaise = getExpectedPaise(
        booking
      );

      if (
        checkout.mode !== "payment" ||
        checkout.payment_status !== "paid" ||
        checkout.currency?.toLowerCase() !== "inr" ||
        !Number.isSafeInteger(expectedPaise) ||
        expectedPaise < 50 ||
        checkout.amount_total !== expectedPaise
      ) {
        throw new Error(
          "Stripe currency or payment amount mismatch."
        );
      }

      // Do not issue tickets after cancellation.
      if (
        (booking.cancellationStatus || "active") !==
        "active"
      ) {
        return;
      }

      if (
        booking.paymentIntentId &&
        booking.paymentIntentId !== paymentIntentId
      ) {
        throw new Error(
          "Booking payment reference mismatch."
        );
      }

      // Duplicate webhook or payment already
      // confirmed through the status endpoint.
      if (booking.isPaid) {
        booking.paymentIntentId = paymentIntentId;

        if (
          !booking.ticketToken ||
          !booking.ticketIssuedAt
        ) {
          booking.ticketToken =
            booking.ticketToken ||
            randomBytes(32).toString("hex");

          booking.ticketIssuedAt =
            booking.ticketIssuedAt || new Date();
        }

        await booking.save({
          session: mongoSession,
        });

        return;
      }

      const seats = booking.bookedSeats;

      if (!validSeats(seats)) {
        throw new Error(
          "Invalid booked seats."
        );
      }

      // Payment may arrive after the seat hold expires.
      // Seat availability is checked atomically.
      const seatConditions = seats.map(
        (seat) => ({
          $or: [
            {
              [`occupiedSeats.${seat}`]: {
                $exists: false,
              },
            },
            {
              [`occupiedSeats.${seat}`]:
                booking._id.toString(),
            },
          ],
        })
      );

      const occupiedUpdates =
        Object.fromEntries(
          seats.map((seat) => [
            `occupiedSeats.${seat}`,
            booking._id.toString(),
          ])
        );

      const showUpdate = await Show.updateOne(
        {
          _id: booking.show,
          $and: seatConditions,
        },
        {
          $set: occupiedUpdates,
          $pull: {
            seatLocks: {
              userId: booking.user,
              seatId: { $in: seats },
            },
          },
        },
        {
          session: mongoSession,
        }
      );

      if (showUpdate.matchedCount !== 1) {
        throw new SeatConfirmationError(
          "Seats are unavailable after payment."
        );
      }

      booking.isPaid = true;
      booking.paymentIntentId = paymentIntentId;
      booking.paymentLink = "";

      booking.ticketToken =
        booking.ticketToken ||
        randomBytes(32).toString("hex");

      booking.ticketIssuedAt =
        booking.ticketIssuedAt || new Date();

      booking.isCheckedIn = false;
      booking.checkedInAt = null;
      booking.checkedInBy = null;

      await booking.save({
        session: mongoSession,
      });

      newlyConfirmed = true;
    });
  } finally {
    await mongoSession.endSession();
  }

  return newlyConfirmed;
};

// ==========================================
// REFUND PAYMENT WHEN SEATS ARE UNAVAILABLE
// ==========================================

const refundSeatConflict = async (
  stripe,
  bookingId,
  paymentIntentId
) => {
  // Recheck if concurrent confirmation succeeded.
  const booking = await Booking.findById(
    bookingId
  ).select("+paymentIntentId");

  if (booking?.isPaid) {
    return;
  }

  // Avoid duplicate refunds.
  const existingRefunds =
    await stripe.refunds.list({
      payment_intent: paymentIntentId,
      limit: 100,
    });

  const existing = existingRefunds.data.find(
    (refund) =>
      refund.metadata?.bookingId ===
        String(bookingId) &&
      refund.metadata?.reason ===
        "seat_conflict"
  );

  if (existing) {
    console.warn(
      "Existing seat-conflict refund:",
      existing.id,
      existing.status
    );

    return;
  }

  const refund = await stripe.refunds.create(
    {
      payment_intent: paymentIntentId,
      reason: "requested_by_customer",
      metadata: {
        bookingId: String(bookingId),
        reason: "seat_conflict",
      },
    },
    {
      idempotencyKey:
        `seat-conflict-refund-${paymentIntentId}`,
    }
  );

  console.warn(
    `Seat-conflict refund ${refund.id} for booking ${bookingId}: ${refund.status}`
  );
};

// ==========================================
// STRIPE WEBHOOK HANDLER
// ==========================================

export const stripeWebhooks = async (
  request,
  response
) => {
  if (
    !process.env.STRIPE_SECRET_KEY ||
    !process.env.STRIPE_WEBHOOK_SECRET
  ) {
    console.error(
      "Stripe webhook environment variables are missing."
    );

    return response
      .status(500)
      .send("Webhook configuration error");
  }

  const stripe = getStripe();
  let event;

  // Verify the event using Stripe's signature.
  // The route must receive the raw request body.
  try {
    event = stripe.webhooks.constructEvent(
      request.body,
      request.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    console.error(
      "Stripe signature verification failed:",
      error.message
    );

    return response
      .status(400)
      .send("Invalid webhook signature");
  }

  // ========================================
  // REFUND EVENTS
  // ========================================

  if (
    event.type === "refund.created" ||
    event.type === "refund.updated"
  ) {
    try {
      const refund = event.data.object;

      await handleRefundEvent(refund);

      return response.json({
        received: true,
      });
    } catch (error) {
      console.error(
        "Refund webhook processing failed:",
        error
      );

      return response
        .status(500)
        .send("Refund processing failed");
    }
  }

  // ========================================
  // CHECKOUT EVENTS
  // ========================================

  if (
    event.type !== "checkout.session.completed" &&
    event.type !==
      "checkout.session.async_payment_succeeded"
  ) {
    return response.json({
      received: true,
    });
  }

  const checkout = event.data.object;

  if (checkout.payment_status !== "paid") {
    return response.json({
      received: true,
    });
  }

  const bookingId = getBookingId(checkout);

  if (
    !bookingId ||
    !mongoose.isValidObjectId(bookingId)
  ) {
    console.error(
      "Missing or invalid booking ID in Stripe metadata."
    );

    return response
      .status(400)
      .send("Invalid booking metadata");
  }

  const paymentIntentId =
    getPaymentIntentId(checkout);

  if (!paymentIntentId) {
    return response
      .status(500)
      .send("Missing payment reference");
  }

  try {
    const newlyConfirmed =
      await confirmCheckoutPayment(
        checkout,
        bookingId,
        paymentIntentId
      );

    if (newlyConfirmed) {
      try {
        await inngest.send({
          id: `show-booked-${bookingId}`,
          name: "app/show.booked",
          data: {
            bookingId,
          },
        });
      } catch (notificationError) {
        console.error(
          "Booking notification failed:",
          notificationError
        );
      }
    }

    return response.json({
      received: true,
    });
  } catch (error) {
    console.error(
      "Stripe webhook processing error:",
      error
    );

    if (error instanceof SeatConfirmationError) {
      try {
        await refundSeatConflict(
          stripe,
          bookingId,
          paymentIntentId
        );

        return response.json({
          received: true,
          refundInitiated: true,
        });
      } catch (refundError) {
        console.error(
          "Seat-conflict refund failed:",
          refundError
        );

        return response
          .status(500)
          .send(
            "Refund failed; retry required"
          );
      }
    }

    return response
      .status(500)
      .send("Webhook processing failed");
  }
};
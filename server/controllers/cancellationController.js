
import mongoose from "mongoose";
import Stripe from "stripe";

import Booking from "../models/Booking.js";
import Show from "../models/Show.js";

const CUTOFF_MS = 2 * 60 * 60 * 1000;
const SEAT_PATTERN = /^[A-J][1-9]$/;

const getUserId = (req) =>
  typeof req.auth === "function"
    ? req.auth()?.userId || null
    : null;

const getStripe = () => {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("Stripe is not configured.");
  }

  return new Stripe(process.env.STRIPE_SECRET_KEY);
};

const expectedRefundPaise = (booking) =>
  Math.round(Number(booking.amount) * 100);

const getPaymentIntentId = (refund) => {
  const value = refund.payment_intent;

  return typeof value === "string"
    ? value
    : value?.id || null;
};

const getCancellationKey = (booking) =>
  `quickshow-cancel-${booking._id.toString()}`;

// ==========================================
// RELEASE CANCELLED BOOKING SEATS
// ==========================================

export const releaseBookingSeats = async (booking) => {
  const bookingId = booking._id.toString();

  for (const seat of booking.bookedSeats || []) {
    if (
      typeof seat !== "string" ||
      !SEAT_PATTERN.test(seat)
    ) {
      throw new Error("Invalid seat in booking.");
    }

    // Modern bookings store booking ID.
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

    if (released.modifiedCount > 0) {
      continue;
    }

    // Older bookings may store Clerk user ID.
    // Do not release a seat belonging to another
    // active paid booking by the same user.
    const otherBooking = await Booking.exists({
      _id: { $ne: booking._id },
      show: booking.show,
      user: booking.user,
      isPaid: true,
      cancellationStatus: {
        $nin: ["cancelled", "refund_pending"],
      },
      bookedSeats: seat,
    });

    if (otherBooking) {
      continue;
    }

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
// VERIFY REFUND
// ==========================================

const verifyRefund = (booking, refund) => {
  const expectedPaise = expectedRefundPaise(booking);

  if (
    !Number.isSafeInteger(expectedPaise) ||
    expectedPaise < 50 ||
    refund.currency?.toLowerCase() !== "inr" ||
    refund.amount !== expectedPaise ||
    getPaymentIntentId(refund) !== booking.paymentIntentId ||
    (
      refund.metadata?.bookingId &&
      refund.metadata.bookingId !== booking._id.toString()
    ) ||
    (
      booking.refundId &&
      booking.refundId !== refund.id
    )
  ) {
    throw new Error(
      "Refund verification failed: payment, amount, currency, or booking reference mismatch."
    );
  }

  return true;
};

// ==========================================
// FINALIZE SUCCESSFUL REFUND
// ==========================================

export const finalizeCancellation = async (
  booking,
  refund
) => {
  verifyRefund(booking, refund);

  if (refund.status !== "succeeded") {
    throw new Error(
      "Refund has not succeeded yet."
    );
  }

  if (
    !["refund_pending", "cancelled"].includes(
      booking.cancellationStatus
    )
  ) {
    throw new Error(
      "Booking is not in the cancellation workflow."
    );
  }

  // Only transition a pending cancellation.
  // Repeated calls are safe.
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
        cancellationStatus: "cancelled",
        cancelledAt:
          booking.cancelledAt || new Date(),
        refundId: refund.id,
        refundStatus: "succeeded",
        refundAmount: refund.amount / 100,
        ticketToken: null,
        ticketIssuedAt: null,
        paymentLink: "",
      },
    }
  );

  const updated = await Booking.findById(
    booking._id
  ).select("+paymentIntentId +refundId");

  if (
    !updated ||
    updated.cancellationStatus !== "cancelled" ||
    updated.refundId !== refund.id
  ) {
    throw new Error(
      "Cancellation could not be finalized."
    );
  }

  // Safe to retry if seat release was interrupted.
  await releaseBookingSeats(updated);

  return updated;
};

// ==========================================
// FIND EXISTING STRIPE REFUND
// ==========================================

const findExistingRefund = async (
  stripe,
  booking
) => {
  if (booking.refundId) {
    return stripe.refunds.retrieve(booking.refundId);
  }

  if (!booking.paymentIntentId) {
    throw new Error(
      "Payment reference is unavailable."
    );
  }

  // Recover a refund created before its ID
  // could be saved in MongoDB.
  const refunds = await stripe.refunds.list({
    payment_intent: booking.paymentIntentId,
    limit: 100,
  });

  const matching = refunds.data.find(
    (refund) =>
      refund.metadata?.bookingId ===
      booking._id.toString() &&
      refund.metadata?.reason !== "seat_conflict" &&
      refund.amount === expectedRefundPaise(booking) &&
      refund.currency?.toLowerCase() === "inr"
  );

  return matching || null;
};

// ==========================================
// CANCEL TICKET
// POST /api/booking/cancel/:bookingId
// ==========================================

export const cancelBooking = async (req, res) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in.",
      });
    }

    const { bookingId } = req.params;

    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking ID.",
      });
    }

    let booking = await Booking.findOne({
      _id: bookingId,
      user: userId,
    }).select("+paymentIntentId +refundId");

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    const stripe = getStripe();

    // ======================================
    // ALREADY CANCELLED
    // ======================================

    if (booking.cancellationStatus === "cancelled") {
      if (booking.refundId) {
        const refund = await stripe.refunds.retrieve(
          booking.refundId
        );

        if (refund.status === "succeeded") {
          booking = await finalizeCancellation(
            booking,
            refund
          );
        }
      }

      return res.json({
        success: true,
        message: "This ticket is already cancelled.",
        cancellationStatus: "cancelled",
        refundStatus: booking.refundStatus,
      });
    }

    // ======================================
    // REFUND ALREADY PROCESSING
    // ======================================

    if (
      booking.cancellationStatus ===
      "refund_pending"
    ) {
      const existingRefund = await findExistingRefund(
        stripe,
        booking
      );

      if (existingRefund) {
        verifyRefund(booking, existingRefund);

        if (existingRefund.status === "succeeded") {
          booking = await finalizeCancellation(
            booking,
            existingRefund
          );

          return res.json({
            success: true,
            message:
              "Ticket cancelled and full refund succeeded.",
            cancellationStatus: "cancelled",
            refundStatus: "succeeded",
          });
        }

        await Booking.updateOne(
          {
            _id: booking._id,
            cancellationStatus: "refund_pending",
            $or: [
              { refundId: existingRefund.id },
              { refundId: null },
              { refundId: { $exists: false } },
            ],
          },
          {
            $set: {
              refundId: existingRefund.id,
              refundStatus: existingRefund.status,
              refundAmount:
                existingRefund.amount / 100,
            },
          }
        );

        return res.status(202).json({
          success: true,
          message:
            existingRefund.status === "failed" ||
            existingRefund.status === "canceled"
              ? "Refund requires administrator review."
              : "Refund is still processing.",
          cancellationStatus: "refund_pending",
          refundStatus: existingRefund.status,
        });
      }

      // No existing refund found.
      // Reuse the same Stripe idempotency key
      // rather than generating a new request.
    } else {
      // ====================================
      // NEW CANCELLATION
      // ====================================

      if (
        (booking.cancellationStatus || "active") !==
        "active"
      ) {
        return res.status(409).json({
          success: false,
          message:
            "This booking cannot be cancelled.",
        });
      }

      const show = await Show.findById(
        booking.show
      );

      if (!show) {
        return res.status(404).json({
          success: false,
          message: "Show not found.",
        });
      }

      const showTime = new Date(
        show.showDateTime
      ).getTime();

      if (
        !Number.isFinite(showTime) ||
        Date.now() >= showTime - CUTOFF_MS
      ) {
        return res.status(403).json({
          success: false,
          message:
            "Cancellation closes 2 hours before showtime.",
        });
      }

      if (!booking.isPaid) {
        return res.status(409).json({
          success: false,
          message:
            "This booking has no confirmed payment.",
        });
      }

      if (booking.isCheckedIn) {
        return res.status(409).json({
          success: false,
          message:
            "Checked-in tickets cannot be cancelled.",
        });
      }

      if (!booking.paymentIntentId) {
        return res.status(409).json({
          success: false,
          message:
            "Payment reference unavailable. Contact support.",
        });
      }

      const expectedPaise =
        expectedRefundPaise(booking);

      if (
        !Number.isSafeInteger(expectedPaise) ||
        expectedPaise < 50
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Invalid refund amount. Contact support.",
        });
      }

      // Atomically claim the cancellation.
      const claimed = await Booking.findOneAndUpdate(
        {
          _id: booking._id,
          user: userId,
          isPaid: true,
          isCheckedIn: false,
          cancellationStatus: "active",
        },
        {
          $set: {
            cancellationStatus: "refund_pending",
          },
        },
        {
          new: true,
        }
      ).select("+paymentIntentId +refundId");

      if (!claimed) {
        return res.status(409).json({
          success: false,
          message:
            "Cancellation is already being processed.",
        });
      }

      booking = claimed;
    }

    // ======================================
    // REQUEST FULL STRIPE REFUND
    // ======================================

    // If an earlier attempt created a refund,
    // use that refund rather than issuing another.
    let refund = await findExistingRefund(
      stripe,
      booking
    );

    if (!refund) {
      refund = await stripe.refunds.create(
        {
          payment_intent: booking.paymentIntentId,
          reason: "requested_by_customer",
          metadata: {
            bookingId: booking._id.toString(),
            reason: "customer_cancellation",
          },
        },
        {
          idempotencyKey: getCancellationKey(booking),
        }
      );
    }

    verifyRefund(booking, refund);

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
          refundAmount: refund.amount / 100,
        },
      }
    );

    // ======================================
    // REFUND SUCCEEDED
    // ======================================

    if (refund.status === "succeeded") {
      booking = await finalizeCancellation(
        booking,
        refund
      );

      return res.json({
        success: true,
        message:
          "Ticket cancelled. Full refund succeeded.",
        cancellationStatus: "cancelled",
        refundStatus: "succeeded",
        refundAmount: refund.amount / 100,
      });
    }

    // ======================================
    // REFUND PENDING
    // ======================================

    return res.status(202).json({
      success: true,
      message:
        refund.status === "failed" ||
        refund.status === "canceled"
          ? "Refund requires administrator review."
          : "Refund request submitted. Processing is pending.",
      cancellationStatus: "refund_pending",
      refundStatus: refund.status,
      refundAmount: refund.amount / 100,
    });
  } catch (error) {
    console.error("cancelBooking error:", error);

    return res.status(500).json({
      success: false,
      message:
        "Unable to complete cancellation. Please check your booking status.",
    });
  }
};

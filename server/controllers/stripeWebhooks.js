import Stripe from "stripe";
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import Booking from "../models/Booking.js";
import Show from "../models/Show.js";
import { inngest } from "../inngest/index.js";

class SeatConfirmationError extends Error {
  constructor(message) {
    super(message);
    this.name = "SeatConfirmationError";
  }
}

const getPaymentIntentId = (checkout) =>
  typeof checkout.payment_intent === "string"
    ? checkout.payment_intent
    : checkout.payment_intent?.id || null;

export const stripeWebhooks = async (request, response) => {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
    console.error("Stripe webhook environment variables are missing.");
    return response.status(500).send("Webhook configuration error");
  }

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      request.body,
      request.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    console.error("Stripe signature verification failed:", error.message);
    return response.status(400).send("Invalid webhook signature");
  }

  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.async_payment_succeeded"
  ) {
    return response.json({ received: true });
  }

  const checkout = event.data.object;
  if (checkout.payment_status !== "paid") {
    return response.json({ received: true });
  }

  const bookingId = checkout.metadata?.bookingId;
  if (!bookingId || !mongoose.isValidObjectId(bookingId)) {
    console.error("Missing or invalid booking ID in Stripe metadata.");
    return response.status(400).send("Invalid booking metadata");
  }

  const paymentIntentId = getPaymentIntentId(checkout);
  let newlyConfirmed = false;

  try {
    const mongoSession = await mongoose.startSession();

    try {
      await mongoSession.withTransaction(async () => {
        // Read hidden ticketToken explicitly for existing records.
        const booking = await Booking.findById(bookingId)
          .select("+ticketToken")
          .session(mongoSession);

        if (!booking) {
          // A paid checkout without its booking needs manual investigation.
          throw new Error("Paid booking was not found.");
        }

        const expectedPaise = Math.round(Number(booking.amount) * 100);
        if (
          checkout.mode !== "payment" ||
          checkout.currency?.toLowerCase() !== "inr" ||
          !Number.isSafeInteger(expectedPaise) ||
          expectedPaise < 50 ||
          checkout.amount_total !== expectedPaise
        ) {
          throw new Error("Stripe currency or payment amount mismatch.");
        }

        // Duplicate webhook: do not reserve seats or issue a second token.
        // Repair a previously paid booking that has no ticket yet.
        if (booking.isPaid) {
          if (!booking.ticketToken || !booking.ticketIssuedAt) {
            booking.ticketToken = booking.ticketToken || randomBytes(32).toString("hex");
            booking.ticketIssuedAt = booking.ticketIssuedAt || new Date();
            await booking.save({ session: mongoSession });
          }
          return;
        }

        const seats = booking.bookedSeats;
        if (
          !Array.isArray(seats) ||
          seats.length === 0 ||
          seats.length > 5 ||
          new Set(seats).size !== seats.length ||
          !seats.every((seat) => /^[A-J][1-9]$/.test(seat))
        ) {
          throw new Error("Invalid booked seats.");
        }

        // Ensure all seats are still available and held by this customer.
        const now = new Date();
        const seatConditions = seats.flatMap((seat) => [
          { [`occupiedSeats.${seat}`]: { $exists: false } },
          {
            seatLocks: {
              $elemMatch: {
                seatId: seat,
                userId: booking.user,
                expiresAt: { $gt: now },
              },
            },
          },
        ]);

        const occupiedSeatUpdates = Object.fromEntries(
          seats.map((seat) => [
            `occupiedSeats.${seat}`,
            booking._id.toString(),
          ])
        );

        const showUpdate = await Show.updateOne(
          { _id: booking.show, $and: seatConditions },
          {
            $set: occupiedSeatUpdates,
            $pull: {
              seatLocks: {
                userId: booking.user,
                seatId: { $in: seats },
              },
            },
          },
          { session: mongoSession }
        );

        if (showUpdate.modifiedCount !== 1) {
          throw new SeatConfirmationError(
            "Seats are unavailable or the payment hold expired."
          );
        }

        booking.isPaid = true;
        booking.paymentLink = "";
        booking.ticketToken = booking.ticketToken || randomBytes(32).toString("hex");
        booking.ticketIssuedAt = booking.ticketIssuedAt || new Date();
        booking.isCheckedIn = false;
        booking.checkedInAt = null;
        booking.checkedInBy = null;
        await booking.save({ session: mongoSession });
        newlyConfirmed = true;
      });
    } finally {
      await mongoSession.endSession();
    }

    // Send the existing confirmation workflow only for a new confirmation.
    if (newlyConfirmed) {
      try {
        await inngest.send({
          id: `show-booked-${bookingId}`,
          name: "app/show.booked",
          data: { bookingId },
        });
      } catch (notificationError) {
        // Payment and ticket are already committed; never refund for email failure.
        console.error("Booking notification failed:", notificationError);
      }
    }

    return response.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook processing error:", error);

    if (error instanceof SeatConfirmationError) {
      // Recheck in case another webhook confirmed this booking concurrently.
      const currentBooking = await Booking.findById(bookingId).lean().catch(() => null);
      if (currentBooking?.isPaid) {
        return response.json({ received: true });
      }

      if (!paymentIntentId) {
        return response.status(500).send("Refund requires manual review");
      }

      try {
        await stripe.refunds.create(
          { payment_intent: paymentIntentId },
          { idempotencyKey: `seat-conflict-refund-${paymentIntentId}` }
        );
        console.error(`Payment refunded for booking ${bookingId}: seats unavailable.`);
        return response.json({ received: true, refunded: true });
      } catch (refundError) {
        console.error("Refund failed:", refundError);
        return response.status(500).send("Refund failed; retry required");
      }
    }

    // Other errors (including DB outages) should retry, not automatically refund.
    return response.status(500).send("Webhook processing failed");
  }
};

import Stripe from "stripe";
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Show from "../models/Show.js";
import { inngest } from "../inngest/index.js";

class SeatConfirmationError extends Error {
  constructor(message) {
    super(message);
    this.name = "SeatConfirmationError";
  }
}

export const stripeWebhooks = async (request, response) => {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
    console.error("Stripe webhook environment variables are missing.");
    return response.status(500).send("Webhook configuration error");
  }

  const stripeInstance = new Stripe(process.env.STRIPE_SECRET_KEY);
  const signature = request.headers["stripe-signature"];

  let event;

  // 1. Verify that this request genuinely came from Stripe.
  try {
    event = stripeInstance.webhooks.constructEvent(
      request.body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    console.error("Stripe signature verification failed:", error.message);
    return response.status(400).send("Invalid webhook signature");
  }

  // 2. Process successful Checkout payments only.
  const supportedEvents = [
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
  ];

  if (!supportedEvents.includes(event.type)) {
    return response.json({ received: true });
  }

  const checkout = event.data.object;

  // For the completed event, payment may still be pending.
  if (
    event.type === "checkout.session.completed" &&
    checkout.payment_status !== "paid"
  ) {
    return response.json({ received: true });
  }

  const bookingId = checkout.metadata?.bookingId;

  if (!bookingId || !mongoose.isValidObjectId(bookingId)) {
    console.error("Missing or invalid bookingId in Stripe metadata.");
    return response.status(400).send("Invalid booking metadata");
  }

  // We need a payment intent if the seats cannot be confirmed
  // and the payment must be refunded.
  const paymentIntentId =
    typeof checkout.payment_intent === "string"
      ? checkout.payment_intent
      : checkout.payment_intent?.id;

  let bookingConfirmed = false;

  try {
    // 3. Confirm the seats and mark the booking paid atomically.
    const mongoSession = await mongoose.startSession();

    try {
      await mongoSession.withTransaction(async () => {
        const booking = await Booking.findById(bookingId).session(
          mongoSession
        );

        if (!booking) {
          throw new SeatConfirmationError("Booking was not found.");
        }

        // Prevent a second webhook from confirming the same booking again.
        if (booking.isPaid) {
          bookingConfirmed = true;
          return;
        }

        // Check every seat: it must still be unbooked and held
        // by this booking's user.
        const seatConditions = booking.bookedSeats.flatMap((seat) => [
          { [`occupiedSeats.${seat}`]: { $exists: false } },
          {
            seatLocks: {
              $elemMatch: {
                seatId: seat,
                userId: booking.user,
                expiresAt: { $gt: new Date() },
              },
            },
          },
        ]);

        const occupiedSeatUpdates = Object.fromEntries(
          booking.bookedSeats.map((seat) => [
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
            $set: occupiedSeatUpdates,
            $pull: {
              seatLocks: {
                userId: booking.user,
                seatId: { $in: booking.bookedSeats },
              },
            },
          },
          { session: mongoSession }
        );

        if (showUpdate.modifiedCount !== 1) {
          throw new SeatConfirmationError(
            "Seats are no longer available or their holds have expired."
          );
        }

        booking.isPaid = true;
        booking.paymentLink = "";
        await booking.save({ session: mongoSession });

        bookingConfirmed = true;
      });
    } finally {
      await mongoSession.endSession();
    }

    if (!bookingConfirmed) {
      throw new Error("Booking confirmation did not complete.");
    }

    // 4. Trigger the existing booking confirmation email workflow.
    // Use a stable event ID to help prevent duplicate event processing.
    await inngest.send({
      id: `show-booked-${bookingId}`,
      name: "app/show.booked",
      data: { bookingId },
    });

    return response.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook processing error:", error);

    // If payment succeeded but the seats cannot be confirmed,
    // refund the payment instead of silently losing the money.
    if (error instanceof SeatConfirmationError) {
      if (!paymentIntentId) {
        console.error("Cannot refund: payment intent is missing.");
        return response.status(500).send("Refund requires manual review");
      }

      try {
        await stripeInstance.refunds.create(
          { payment_intent: paymentIntentId },
          { idempotencyKey: `seat-conflict-refund-${bookingId}` }
        );

        console.error(
          `Payment refunded because booking ${bookingId} could not be confirmed.`
        );

        return response.json({
          received: true,
          refunded: true,
        });
      } catch (refundError) {
        console.error("Refund failed:", refundError.message);
        return response.status(500).send("Refund failed; retry required");
      }
    }

    return response.status(500).send("Webhook processing failed");
  }
};

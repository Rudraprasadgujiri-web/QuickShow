
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";

// Generate a cryptographically secure ticket token.
// This is different from the MongoDB booking ID.
const generateTicketToken = () => {
  return randomBytes(32).toString("hex");
};

const bookingSchema = new mongoose.Schema(
  {
    // Clerk user ID
    user: {
      type: String,
      required: true,
      ref: "User",
    },

    // Reference to the selected movie screening
    show: {
      type: String,
      required: true,
      ref: "Show",
    },

    // Total booking amount in Indian rupees
    amount: {
      type: Number,
      required: true,
      min: 0,
    },

    // Seats selected by the customer
    bookedSeats: {
      type: [String],
      required: true,
      validate: {
        validator: (seats) =>
          Array.isArray(seats) &&
          seats.length > 0 &&
          new Set(seats).size === seats.length,
        message:
          "A booking must contain at least one unique seat.",
      },
    },

    // Stripe-confirmed payment status
    isPaid: {
      type: Boolean,
      default: false,
    },

    // Existing Stripe checkout/payment link
    paymentLink: {
      type: String,
      default: "",
    },

    // QR E-TICKET FIELDS

    // Secure token encoded inside the QR code.
    // It is generated only after confirmed payment
    // by the payment-confirmation workflow.
    ticketToken: {
      type: String,
      default: null,
      select: false,
    },

    // Time when the QR ticket was issued
    ticketIssuedAt: {
      type: Date,
      default: null,
    },

    // Whether theatre entry has been completed
    isCheckedIn: {
      type: Boolean,
      default: false,
    },

    // Date and time of successful theatre entry
    checkedInAt: {
      type: Date,
      default: null,
    },

    // ID of the authorized staff member
    checkedInBy: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Each QR token must identify at most one booking.
// Partial index excludes older bookings without tokens.
bookingSchema.index(
  { ticketToken: 1 },
  {
    unique: true,
    partialFilterExpression: {
      ticketToken: { $type: "string" },
    },
  }
);

// Index for customer booking history
bookingSchema.index({
  user: 1,
  createdAt: -1,
});

// Helper to issue a QR ticket.
// This method must be called only after payment
// has been verified by the backend.
bookingSchema.methods.issueTicket = async function () {
  if (!this.isPaid) {
    throw new Error(
      "QR tickets can only be issued for paid bookings."
    );
  }

  // Preserve an existing ticket on repeated calls.
  // This prevents generating multiple valid tickets.
  if (this.ticketIssuedAt) {
    return this;
  }

  this.ticketToken = generateTicketToken();
  this.ticketIssuedAt = new Date();

  await this.save();

  return this;
};

// Reuse the model during development/hot reload.
const Booking =
  mongoose.models.Booking ||
  mongoose.model("Booking", bookingSchema);

export default Booking;

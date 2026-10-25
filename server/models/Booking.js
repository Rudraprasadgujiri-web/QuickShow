
import mongoose from "mongoose";
import { randomBytes } from "node:crypto";

// Generate a secure QR ticket token
const generateTicketToken = () => {
  return randomBytes(32).toString("hex");
};

// ==========================================
// BOOKING SCHEMA
// ==========================================

const bookingSchema = new mongoose.Schema(
  {
    // Clerk user ID
    user: {
      type: String,
      required: true,
      ref: "User",
    },

    // Reference to the selected show
    show: {
      type: String,
      required: true,
      ref: "Show",
    },

    // Total ticket amount in INR
    amount: {
      type: Number,
      required: true,
      min: 0,
    },

    // Selected seats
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

    // ======================================
    // PAYMENT DETAILS
    // ======================================

    isPaid: {
      type: Boolean,
      default: false,
    },

    paymentLink: {
      type: String,
      default: "",
    },

    // Stripe payment reference for refunds
    paymentIntentId: {
      type: String,
      default: null,
      select: false,
    },

    // ======================================
    // TICKET CANCELLATION AND REFUND
    // ======================================

    cancellationStatus: {
      type: String,
      enum: [
        "active",
        "refund_pending",
        "cancelled",
      ],
      default: "active",
    },

    cancelledAt: {
      type: Date,
      default: null,
    },

    refundId: {
      type: String,
      default: null,
      select: false,
    },

    refundStatus: {
      type: String,
      default: null,
    },

    // Refund amount in INR
    refundAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // ======================================
    // QR E-TICKET
    // ======================================

    ticketToken: {
      type: String,
      default: null,
      select: false,
    },

    ticketIssuedAt: {
      type: Date,
      default: null,
    },

    // ======================================
    // THEATRE CHECK-IN
    // ======================================

    isCheckedIn: {
      type: Boolean,
      default: false,
    },

    checkedInAt: {
      type: Date,
      default: null,
    },

    checkedInBy: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// ==========================================
// DATABASE INDEXES
// ==========================================

// Ensure QR tokens are unique
bookingSchema.index(
  { ticketToken: 1 },
  {
    unique: true,
    partialFilterExpression: {
      ticketToken: { $type: "string" },
    },
  }
);

// Faster customer booking history
bookingSchema.index({
  user: 1,
  createdAt: -1,
});

// ==========================================
// ISSUE QR TICKET
// ==========================================

bookingSchema.methods.issueTicket = async function () {

  // Only active paid bookings can receive tickets
  if (
    !this.isPaid ||
    this.cancellationStatus !== "active"
  ) {
    throw new Error(
      "Only active paid bookings can receive QR tickets."
    );
  }

  // Checked-in tickets cannot be reissued
  if (this.isCheckedIn) {
    throw new Error(
      "This ticket has already been checked in."
    );
  }

  // Prevent generating duplicate QR tickets
  if (this.ticketIssuedAt && this.ticketToken) {
    return this;
  }

  this.ticketToken = generateTicketToken();
  this.ticketIssuedAt = new Date();

  await this.save();

  return this;
};

// ==========================================
// CREATE OR REUSE MODEL
// ==========================================

const Booking =
  mongoose.models.Booking ||
  mongoose.model("Booking", bookingSchema);

export default Booking;


import mongoose from "mongoose";

// Temporary seat lock schema
const seatLockSchema = new mongoose.Schema(
  {
    seatId: {
      type: String,
      required: true,
      trim: true,
    },

    userId: {
      type: String,
      required: true,
    },

    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    _id: false,
  }
);

// Main Show schema
const showSchema = new mongoose.Schema(
  {
    // Movie reference (TMDB movie ID stored as a string)
    movie: {
      type: String,
      required: true,
      ref: "Movie",
    },

    // Date and time of the movie show
    showDateTime: {
      type: Date,
      required: true,
    },

    // Ticket price
    showPrice: {
      type: Number,
      required: true,
      min: 0,
    },

    // City where the show is scheduled
    city: {
      type: String,
      required: true,
      trim: true,
    },

    // Theatre name
    theatre: {
      type: String,
      required: true,
      trim: true,
    },

    // Language of the movie show
    language: {
      type: String,
      required: true,
      trim: true,
    },

    // Seats confirmed as booked after successful payment
    occupiedSeats: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },

    // Temporary seat reservations
    // Each lock expires after the configured hold duration
    seatLocks: {
      type: [seatLockSchema],
      default: () => [],
    },
  },
  {
    minimize: false,
    timestamps: true,
  }
);

// Create or reuse the Show model
const Show =
  mongoose.models.Show ||
  mongoose.model("Show", showSchema);

export default Show;

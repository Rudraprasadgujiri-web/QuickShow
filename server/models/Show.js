
import mongoose from "mongoose";

const seatLockSchema = new mongoose.Schema(
  {
    seatId: {
      type: String,
      required: true,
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
  { _id: false }
);

const showSchema = new mongoose.Schema(
  {
    movie: {
      type: String,
      required: true,
      ref: "Movie",
    },

    showDateTime: {
      type: Date,
      required: true,
    },

    showPrice: {
      type: Number,
      required: true,
    },
   
        city: {
      type: String,
      required: true,
      trim: true,
    },

    theatre: {
      type: String,
      required: true,
      trim: true,
    },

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

    // Temporary seat reservations must always be an array
    seatLocks: {
      type: [seatLockSchema],
      default: () => [],
    },
  },
  { minimize: false }
);

const Show = mongoose.model("Show", showSchema);

export default Show;

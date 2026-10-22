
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

// Seat category pricing schema
const seatCategorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      enum: [
        "Economy",
        "Regular",
        "Premium",
        "Recliner",
      ],
    },

    // Ticket price in Indian rupees
    price: {
      type: Number,
      required: true,
      min: 0,
    },

    // Seat rows belonging to this category
    rows: {
      type: [String],
      required: true,
    },
  },
  {
    _id: false,
  }
);

// Default category structure
// Prices are examples and can be changed by admin
const getDefaultSeatCategories = (basePrice) => [
  {
    name: "Economy",
    price: basePrice,
    rows: ["A", "B"],
  },
  {
    name: "Regular",
    price: basePrice,
    rows: ["C", "D"],
  },
  {
    name: "Premium",
    price: basePrice,
    rows: ["E", "F", "G", "H"],
  },
  {
    name: "Recliner",
    price: basePrice,
    rows: ["I", "J"],
  },
];

// Main Show schema
const showSchema = new mongoose.Schema(
  {
    // Movie reference
    movie: {
      type: String,
      required: true,
      ref: "Movie",
    },

    // Show date and time
    showDateTime: {
      type: Date,
      required: true,
    },

    // Base ticket price in INR
    // Kept for compatibility with existing code
    showPrice: {
      type: Number,
      required: true,
      min: 0,
    },

    // Currency used for all ticket prices
    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
    },

    // Seat categories and their prices
    seatCategories: {
      type: [seatCategorySchema],
      default: function () {
        return getDefaultSeatCategories(
          this.showPrice ?? 0
        );
      },
    },

    // City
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

    // Movie language
    language: {
      type: String,
      required: true,
      trim: true,
    },

    // Screening format
    format: {
      type: String,
      enum: ["2D", "3D", "IMAX", "4DX"],
      default: "2D",
    },

    // Confirmed booked seats
    occupiedSeats: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },

    // Temporary seat reservations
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

// Validate seat category row assignments
showSchema.path("seatCategories").validate(
  function (categories) {
    if (!categories || categories.length === 0) {
      return false;
    }

    const validRows = new Set(
      "ABCDEFGHIJ".split("")
    );

    const usedRows = new Set();
    const usedNames = new Set();

    for (const category of categories) {
      if (usedNames.has(category.name)) {
        return false;
      }

      usedNames.add(category.name);

      if (!category.rows?.length) {
        return false;
      }

      for (const row of category.rows) {
        if (!validRows.has(row)) {
          return false;
        }

        if (usedRows.has(row)) {
          return false;
        }

        usedRows.add(row);
      }
    }

    return usedRows.size === validRows.size;
  },
  "Seat categories must assign rows A-J exactly once, without duplicates."
);

// Index for faster show searches
showSchema.index({
  movie: 1,
  showDateTime: 1,
  city: 1,
});

// Create or reuse Show model
const Show =
  mongoose.models.Show ||
  mongoose.model("Show", showSchema);

export default Show;

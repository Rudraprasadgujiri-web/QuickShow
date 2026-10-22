
import mongoose from "mongoose";

// Available special presentation features
export const SPECIAL_FORMATS = [
  "Dolby Atmos",
  "Laser",
  "4K",
  "Dolby",
];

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

// Default seat categories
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
    showPrice: {
      type: Number,
      required: true,
      min: 0,
    },

    // Currency
    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
    },

    // Seat categories and prices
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

    // Theatre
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

    // Special presentation features
    // Multiple features can be selected per show.
    specialFormats: {
      type: [
        {
          type: String,
          enum: SPECIAL_FORMATS,
          trim: true,
        },
      ],
      default: [],
      validate: {
        validator: function (values) {
          return (
            Array.isArray(values) &&
            new Set(values).size === values.length
          );
        },
        message: "Special formats must not contain duplicates.",
      },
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

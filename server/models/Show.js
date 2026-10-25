
import mongoose from "mongoose";

// Screening formats with independent prices
export const SCREENING_FORMATS = [
  "2D",
  "3D",
  "IMAX",
  "4DX",
  "4K",
];

// Optional presentation features
export const SPECIAL_FORMATS = [
  "Dolby Atmos",
  "Laser",
  "4K",
  "Dolby",
];

export const SEAT_CATEGORY_ROWS = {
  Economy: ["A", "B"],
  Regular: ["C", "D"],
  Premium: ["E", "F", "G", "H"],
  Recliner: ["I", "J"],
};

// Temporary seat locks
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
  { _id: false }
);

// Individual seat category prices
const seatCategorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      enum: Object.keys(SEAT_CATEGORY_ROWS),
    },
    price: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isFinite,
        message: "Seat price must be a finite number.",
      },
    },
    rows: {
      type: [String],
      required: true,
    },
  },
  { _id: false }
);

export const getDefaultSeatCategories = (basePrice = 0) => {
  return Object.entries(SEAT_CATEGORY_ROWS).map(
    ([name, rows]) => ({
      name,
      price: basePrice,
      rows: [...rows],
    })
  );
};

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

    // Base price for this specific screening
    showPrice: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isFinite,
        message: "Show price must be a finite number.",
      },
    },

    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
    },

    // Each screening has its own seat prices
    seatCategories: {
      type: [seatCategorySchema],
      default: function () {
        return getDefaultSeatCategories(
          this.showPrice ?? 0
        );
      },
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

    // 2D, 3D, IMAX, 4DX or 4K
    format: {
      type: String,
      enum: SCREENING_FORMATS,
      default: "2D",
      required: true,
    },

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
        validator: (values) =>
          Array.isArray(values) &&
          new Set(values).size === values.length,
        message: "Special formats must not contain duplicates.",
      },
    },

    occupiedSeats: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },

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

// Validate that every seat row belongs to one category
showSchema.path("seatCategories").validate(
  function (categories) {
    if (!Array.isArray(categories)) return false;

    const expectedNames = Object.keys(
      SEAT_CATEGORY_ROWS
    );

    if (categories.length !== expectedNames.length) {
      return false;
    }

    const usedNames = new Set();
    const usedRows = new Set();

    for (const category of categories) {
      if (!expectedNames.includes(category.name)) {
        return false;
      }

      if (usedNames.has(category.name)) {
        return false;
      }

      usedNames.add(category.name);

      if (!Array.isArray(category.rows)) {
        return false;
      }

      const expectedRows =
        SEAT_CATEGORY_ROWS[category.name];

      if (
        category.rows.length !== expectedRows.length
      ) {
        return false;
      }

      for (const row of category.rows) {
        if (!expectedRows.includes(row)) {
          return false;
        }

        if (usedRows.has(row)) {
          return false;
        }

        usedRows.add(row);
      }
    }

    return usedRows.size === 10;
  },
  "Seat categories must assign rows A-J correctly."
);

// Efficient queries by city, movie and date
showSchema.index({
  movie: 1,
  showDateTime: 1,
  city: 1,
});

// Screening search index
showSchema.index({
  city: 1,
  showDateTime: 1,
  format: 1,
});

const Show =
  mongoose.models.Show ||
  mongoose.model("Show", showSchema);

export default Show;

import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Show from "../models/Show.js";
import Stripe from "stripe";
import { randomBytes } from "node:crypto";

const HOLD_DURATION_MS = 5 * 60 * 1000;
const CHECKOUT_DURATION_MS = 31 * 60 * 1000;
const CHECKOUT_LOCK_DURATION_MS = 36 * 60 * 1000;
const MAX_SEATS_PER_USER = 5;

const isValidSeat = (seat) =>
  typeof seat === "string" && /^[A-J][1-9]$/.test(seat);

const validateSeats = (showId, selectedSeats) =>
  mongoose.isValidObjectId(showId) &&
  Array.isArray(selectedSeats) &&
  selectedSeats.length >= 1 &&
  selectedSeats.length <= MAX_SEATS_PER_USER &&
  selectedSeats.every(isValidSeat) &&
  new Set(selectedSeats).size === selectedSeats.length;

const getSeatPrice = (show, seatId) => {
  const row = seatId[0];

  const categories = show.seatCategories;

  const category = Array.isArray(categories)
    ? categories.find((entry) =>
        entry.rows?.includes(row)
      )
    : null;

  const price = category
    ? Number(category.price)
    : Number(show.showPrice);

  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(
      `Invalid ticket price for seat ${seatId}.`
    );
  }

  const paise = Math.round(price * 100);

  if (!Number.isSafeInteger(paise) || paise < 50) {
    throw new Error(
      `Invalid INR amount for seat ${seatId}.`
    );
  }

  return {
    seatId,
    category: category?.name || "Standard",
    price: paise / 100,
    paise,
  };
};

const getSeatPrices = (show, seats) =>
  seats.map((seat) => getSeatPrice(show, seat));

const getTotalPaise = (seatPrices) =>
  seatPrices.reduce(
    (total, item) => total + item.paise,
    0
  );

const getStripeLineItems = (show, seatPrices) =>
  seatPrices.map(({ seatId, category, paise }) => ({
    price_data: {
      currency: "inr",
      product_data: {
        name: `${show.movie.title} - ${category} (${seatId})`,
      },
      unit_amount: paise,
    },
    quantity: 1,
  }));

const getUserId = (req) => {
  if (typeof req.auth !== "function") {
    return null;
  }

  return req.auth()?.userId || null;
};

// Extract checkout session ID from Stripe URL.
const getCheckoutSessionId = (paymentLink) => {
  try {
    const url = new URL(paymentLink);

    if (
      url.hostname !== "checkout.stripe.com" &&
      !url.hostname.endsWith(".stripe.com")
    ) {
      return null;
    }

    return (
      url.pathname.match(
        /(cs_(?:test|live)_[^/]+)/
      )?.[1] || null
    );
  } catch {
    return null;
  }
};

// ==========================================
// CONFIRM STRIPE PAYMENT
// ==========================================

export const confirmPaidBookingFromStripeSession =
  async (stripeSession, bookingId) => {
    if (!mongoose.isValidObjectId(bookingId)) {
      throw new Error("Invalid booking ID.");
    }

    if (
      stripeSession?.mode !== "payment" ||
      stripeSession?.payment_status !== "paid" ||
      stripeSession?.currency?.toLowerCase() !== "inr" ||
      String(stripeSession?.metadata?.bookingId) !==
        String(bookingId)
    ) {
      throw new Error(
        "Stripe has not confirmed this INR payment."
      );
    }

    const paymentIntentId =
      typeof stripeSession.payment_intent === "string"
        ? stripeSession.payment_intent
        : stripeSession.payment_intent?.id;

    if (!paymentIntentId) {
      throw new Error(
        "Stripe Payment Intent ID is missing."
      );
    }

    const mongoSession =
      await mongoose.startSession();

    try {
      await mongoSession.withTransaction(async () => {
        const booking = await Booking.findById(
          bookingId
        )
          .select("+ticketToken +paymentIntentId")
          .session(mongoSession);

        if (!booking) {
          throw new Error("Booking not found.");
        }

        if (
          (booking.cancellationStatus || "active") !==
          "active"
        ) {
          throw new Error(
            "Cancelled or refund-pending bookings cannot be confirmed."
          );
        }

        const expectedPaise = Math.round(
          Number(booking.amount) * 100
        );

        if (
          !Number.isSafeInteger(expectedPaise) ||
          expectedPaise < 50 ||
          stripeSession.amount_total !== expectedPaise
        ) {
          throw new Error(
            "Stripe payment amount does not match the booking."
          );
        }

        if (
          booking.paymentIntentId &&
          booking.paymentIntentId !== paymentIntentId
        ) {
          throw new Error(
            "Payment Intent does not match the booking."
          );
        }

        // Webhook may already have confirmed payment.
        if (booking.isPaid) {
          booking.paymentIntentId = paymentIntentId;

          if (
            !booking.ticketToken ||
            !booking.ticketIssuedAt
          ) {
            booking.ticketToken =
              booking.ticketToken ||
              randomBytes(32).toString("hex");

            booking.ticketIssuedAt =
              booking.ticketIssuedAt ||
              new Date();
          }

          await booking.save({
            session: mongoSession,
          });

          return;
        }

        const seats = booking.bookedSeats;

        if (
          !Array.isArray(seats) ||
          seats.length < 1 ||
          seats.length > MAX_SEATS_PER_USER ||
          !seats.every(isValidSeat) ||
          new Set(seats).size !== seats.length
        ) {
          throw new Error(
            "Invalid booking seats."
          );
        }

        const now = new Date();

        const seatConditions = seats.map(
          (seat) => ({
            $or: [
              {
                [`occupiedSeats.${seat}`]: {
                  $exists: false,
                },
              },
              {
                [`occupiedSeats.${seat}`]:
                  booking._id.toString(),
              },
            ],
          })
        );

        const occupiedUpdates =
          Object.fromEntries(
            seats.map((seat) => [
              `occupiedSeats.${seat}`,
              booking._id.toString(),
            ])
          );

        const showUpdate =
          await Show.updateOne(
            {
              _id: booking.show,
              $and: seatConditions,
            },
            {
              $set: occupiedUpdates,
              $pull: {
                seatLocks: {
                  userId: booking.user,
                  seatId: {
                    $in: seats,
                  },
                },
              },
            },
            {
              session: mongoSession,
            }
          );

        if (showUpdate.matchedCount !== 1) {
          throw new Error(
            "Payment succeeded but seats could not be confirmed. Manual review is required."
          );
        }

        booking.isPaid = true;
        booking.paymentLink = "";
        booking.paymentIntentId = paymentIntentId;

        booking.ticketToken =
          booking.ticketToken ||
          randomBytes(32).toString("hex");

        booking.ticketIssuedAt =
          booking.ticketIssuedAt ||
          now;

        booking.isCheckedIn = false;
        booking.checkedInAt = null;
        booking.checkedInBy = null;

        await booking.save({
          session: mongoSession,
        });
      });
    } finally {
      await mongoSession.endSession();
    }

    return Booking.findById(bookingId);
  };

// ==========================================
// GET BOOKING PAYMENT STATUS
// ==========================================

export const getBookingPaymentStatus = async (
  req,
  res
) => {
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

    const booking = await Booking.findOne({
      _id: bookingId,
      user: userId,
    });

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    const cancellationStatus =
      booking.cancellationStatus || "active";

    if (cancellationStatus !== "active") {
      return res.json({
        success: true,
        isPaid: booking.isPaid,
        ticketIssued: false,
        cancellationStatus,
        refundStatus:
          booking.refundStatus || null,
      });
    }

    if (booking.isPaid) {
      return res.json({
        success: true,
        isPaid: true,
        ticketIssued: Boolean(
          booking.ticketIssuedAt
        ),
        cancellationStatus,
      });
    }

    const sessionId =
      getCheckoutSessionId(
        booking.paymentLink
      );

    if (!sessionId) {
      return res.json({
        success: true,
        isPaid: false,
        ticketIssued: false,
        cancellationStatus,
      });
    }

    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error(
        "Stripe is not configured."
      );
    }

    const stripe = new Stripe(
      process.env.STRIPE_SECRET_KEY
    );

    const stripeSession =
      await stripe.checkout.sessions.retrieve(
        sessionId
      );

    if (
      stripeSession.payment_status === "paid"
    ) {
      const confirmed =
        await confirmPaidBookingFromStripeSession(
          stripeSession,
          bookingId
        );

      return res.json({
        success: true,
        isPaid: confirmed.isPaid,
        ticketIssued: Boolean(
          confirmed.ticketIssuedAt
        ),
        cancellationStatus:
          confirmed.cancellationStatus ||
          "active",
      });
    }

    return res.json({
      success: true,
      isPaid: false,
      ticketIssued: false,
      cancellationStatus,
    });
  } catch (error) {
    console.error(
      "getBookingPaymentStatus error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to verify payment status.",
    });
  }
};
const safeSeatLocks = {
  $cond: [
    { $isArray: "$seatLocks" },
    "$seatLocks",
    [],
  ],
};

const removeUserLocks = async (
  showId,
  userId,
  seats
) => {
  return Show.updateOne(
    { _id: showId },
    [
      {
        $set: {
          seatLocks: {
            $filter: {
              input: safeSeatLocks,
              as: "lock",
              cond: {
                $not: [
                  {
                    $and: [
                      {
                        $eq: [
                          "$$lock.userId",
                          { $literal: userId },
                        ],
                      },
                      {
                        $in: [
                          "$$lock.seatId",
                          { $literal: seats },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          },
        },
      },
    ]
  );
};

// ==========================================
// 1. HOLD SEATS FOR FIVE MINUTES
// ==========================================

export const holdSeats = async (req, res) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message:
          "Please log in to reserve seats.",
      });
    }

    const {
      showId,
      selectedSeats,
    } = req.body;

    if (
      !validateSeats(
        showId,
        selectedSeats
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Select between 1 and 5 valid, unique seats.",
      });
    }

    const now = new Date();

    const expiresAt = new Date(
      now.getTime() +
        HOLD_DURATION_MS
    );

    const unbookedConditions =
      selectedSeats.map((seat) => ({
        [`occupiedSeats.${seat}`]: {
          $exists: false,
        },
      }));

    const activeLocks = {
      $filter: {
        input: safeSeatLocks,
        as: "lock",
        cond: {
          $gt: [
            "$$lock.expiresAt",
            now,
          ],
        },
      },
    };

    const conflictingLocks = {
      $filter: {
        input: activeLocks,
        as: "lock",
        cond: {
          $and: [
            {
              $in: [
                "$$lock.seatId",
                {
                  $literal:
                    selectedSeats,
                },
              ],
            },
            {
              $ne: [
                "$$lock.userId",
                {
                  $literal: userId,
                },
              ],
            },
          ],
        },
      },
    };

    const otherActiveSeats = {
      $filter: {
        input: activeLocks,
        as: "lock",
        cond: {
          $and: [
            {
              $eq: [
                "$$lock.userId",
                {
                  $literal: userId,
                },
              ],
            },
            {
              $not: [
                {
                  $in: [
                    "$$lock.seatId",
                    {
                      $literal:
                        selectedSeats,
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    };

    const filter = {
      _id: showId,
      $and: [
        ...unbookedConditions,
        {
          $expr: {
            $and: [
              {
                $eq: [
                  {
                    $size:
                      conflictingLocks,
                  },
                  0,
                ],
              },
              {
                $lte: [
                  {
                    $add: [
                      {
                        $size:
                          otherActiveSeats,
                      },
                      selectedSeats.length,
                    ],
                  },
                  MAX_SEATS_PER_USER,
                ],
              },
            ],
          },
        },
      ],
    };

    const remainingLocks = {
      $filter: {
        input: safeSeatLocks,
        as: "lock",
        cond: {
          $and: [
            {
              $gt: [
                "$$lock.expiresAt",
                now,
              ],
            },
            {
              $not: [
                {
                  $and: [
                    {
                      $eq: [
                        "$$lock.userId",
                        {
                          $literal: userId,
                        },
                      ],
                    },
                    {
                      $in: [
                        "$$lock.seatId",
                        {
                          $literal:
                            selectedSeats,
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    };

    const newLocks =
      selectedSeats.map(
        (seatId) => ({
          seatId,
          userId,
          expiresAt,
        })
      );

    const show =
      await Show.findOneAndUpdate(
        filter,
        [
          {
            $set: {
              seatLocks: {
                $concatArrays: [
                  remainingLocks,
                  {
                    $literal:
                      newLocks,
                  },
                ],
              },
            },
          },
        ],
        { new: true }
      );

    if (!show) {
      const exists =
        await Show.exists({
          _id: showId,
        });

      return res
        .status(
          exists ? 409 : 404
        )
        .json({
          success: false,
          message: exists
            ? "A seat is unavailable, or you have reached the five-seat limit. Refresh and try again."
            : "Show not found.",
        });
    }

    return res.json({
      success: true,
      message:
        "Seats held for five minutes.",
      heldSeats:
        selectedSeats,
      expiresAt,
    });
  } catch (error) {
    console.error(
      "holdSeats error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to reserve seats.",
    });
  }
};

// ==========================================
// 2. RELEASE TEMPORARY SEAT HOLDS
// ==========================================

export const releaseSeatHold = async (
  req,
  res
) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please log in.",
      });
    }

    const {
      showId,
      selectedSeats,
    } = req.body;

    if (
      !mongoose.isValidObjectId(
        showId
      ) ||
      !Array.isArray(
        selectedSeats
      ) ||
      !selectedSeats.every(
        isValidSeat
      ) ||
      new Set(
        selectedSeats
      ).size !==
        selectedSeats.length
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid show or seat selection.",
      });
    }

    await removeUserLocks(
      showId,
      userId,
      selectedSeats
    );

    return res.json({
      success: true,
      message:
        "Temporary seat holds released.",
    });
  } catch (error) {
    console.error(
      "releaseSeatHold error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to release seats.",
    });
  }
};

// ==========================================
// 3. GET OCCUPIED AND HELD SEATS
// ==========================================

export const getOccupiedSeats = async (
  req,
  res
) => {
  try {
    const { showId } =
      req.params;

    if (
      !mongoose.isValidObjectId(
        showId
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid show ID.",
      });
    }

    const show =
      await Show.findById(
        showId
      ).lean();

    if (!show) {
      return res.status(404).json({
        success: false,
        message:
          "Show not found.",
      });
    }

    const now = new Date();
    const userId = getUserId(req);

    const occupied =
      show.occupiedSeats &&
      typeof show.occupiedSeats ===
        "object" &&
      !Array.isArray(
        show.occupiedSeats
      )
        ? show.occupiedSeats
        : {};

    const confirmedSeats =
      Object.keys(
        occupied
      );

    const locks =
      Array.isArray(
        show.seatLocks
      )
        ? show.seatLocks
        : [];

    const activeLocks =
      locks.filter(
        (lock) =>
          new Date(
            lock.expiresAt
          ) > now
      );

    const heldSeats = [
      ...new Set(
        activeLocks.map(
          (lock) =>
            lock.seatId
        )
      ),
    ];

    const myHeldSeats =
      userId
        ? [
            ...new Set(
              activeLocks
                .filter(
                  (lock) =>
                    lock.userId ===
                    userId
                )
                .map(
                  (lock) =>
                    lock.seatId
                )
            ),
          ]
        : [];

    const expiresAtBySeat =
      Object.fromEntries(
        activeLocks.map(
          (lock) => [
            lock.seatId,
            lock.expiresAt,
          ]
        )
      );

    return res.json({
      success: true,
      confirmedSeats,
      heldSeats,
      myHeldSeats,
      occupiedSeats: [
        ...new Set([
          ...confirmedSeats,
          ...heldSeats,
        ]),
      ],
      expiresAtBySeat,
    });
  } catch (error) {
    console.error(
      "getOccupiedSeats error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to fetch seat availability.",
    });
  }
};
// ==========================================
// 4. CREATE BOOKING AND STRIPE CHECKOUT
// ==========================================

export const createBooking = async (
  req,
  res
) => {
  let booking = null;
  let stripe = null;
  let stripeSession = null;
  let showId = null;
  let selectedSeats = [];
  let userId = null;
  let releaseLocksOnError = false;

  try {
    userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message:
          "Please log in to proceed.",
      });
    }

    ({
      showId,
      selectedSeats,
    } = req.body);

    if (
      !validateSeats(
        showId,
        selectedSeats
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Please select between 1 and 5 valid seats.",
      });
    }

    const origin =
      req.headers.origin;

    if (!origin) {
      return res.status(400).json({
        success: false,
        message:
          "Unable to determine the checkout return URL.",
      });
    }

    if (
      !process.env
        .STRIPE_SECRET_KEY
    ) {
      throw new Error(
        "STRIPE_SECRET_KEY is not configured."
      );
    }

    const now = new Date();

    const lockExpiresAt =
      new Date(
        now.getTime() +
          CHECKOUT_LOCK_DURATION_MS
      );

    const checkoutConditions =
      selectedSeats.map(
        (seat) => ({
          $expr: {
            $gt: [
              {
                $size: {
                  $filter: {
                    input:
                      safeSeatLocks,
                    as: "lock",
                    cond: {
                      $and: [
                        {
                          $eq: [
                            "$$lock.seatId",
                            {
                              $literal:
                                seat,
                            },
                          ],
                        },
                        {
                          $eq: [
                            "$$lock.userId",
                            {
                              $literal:
                                userId,
                            },
                          ],
                        },
                        {
                          $gt: [
                            "$$lock.expiresAt",
                            now,
                          ],
                        },
                      ],
                    },
                  },
                },
              },
              0,
            ],
          },
        })
      );

    const checkoutFilter = {
      _id: showId,
      $and: [
        ...selectedSeats.map(
          (seat) => ({
            [`occupiedSeats.${seat}`]:
              {
                $exists: false,
              },
          })
        ),
        ...checkoutConditions,
      ],
    };

    const extendedShow =
      await Show.findOneAndUpdate(
        checkoutFilter,
        [
          {
            $set: {
              seatLocks: {
                $map: {
                  input:
                    safeSeatLocks,
                  as: "lock",
                  in: {
                    $cond: [
                      {
                        $and: [
                          {
                            $eq: [
                              "$$lock.userId",
                              {
                                $literal:
                                  userId,
                              },
                            ],
                          },
                          {
                            $in: [
                              "$$lock.seatId",
                              {
                                $literal:
                                  selectedSeats,
                              },
                            ],
                          },
                          {
                            $gt: [
                              "$$lock.expiresAt",
                              now,
                            ],
                          },
                        ],
                      },
                      {
                        $mergeObjects: [
                          "$$lock",
                          {
                            expiresAt: {
                              $literal:
                                lockExpiresAt,
                            },
                          },
                        ],
                      },
                      "$$lock",
                    ],
                  },
                },
              },
            },
          },
        ],
        { new: true }
      );

    if (!extendedShow) {
      return res.status(409).json({
        success: false,
        message:
          "Your seat hold has expired or a seat is unavailable. Please select your seats again.",
      });
    }

    releaseLocksOnError = true;

    const show =
      await Show.findById(
        showId
      ).populate("movie");

    if (
      !show ||
      !show.movie
    ) {
      await removeUserLocks(
        showId,
        userId,
        selectedSeats
      );

      releaseLocksOnError = false;

      return res.status(404).json({
        success: false,
        message:
          "Show or movie information was not found.",
      });
    }

    const seatPrices =
      getSeatPrices(
        show,
        selectedSeats
      );

    const totalPaise =
      getTotalPaise(
        seatPrices
      );

    booking =
      await Booking.create({
        user: userId,
        show: showId,
        amount:
          totalPaise / 100,
        bookedSeats:
          selectedSeats,
      });

    stripe = new Stripe(
      process.env
        .STRIPE_SECRET_KEY
    );

    stripeSession =
      await stripe.checkout.sessions.create({
        mode: "payment",

        success_url:
          `${origin}/loading/my-bookings`,

        cancel_url:
          `${origin}/my-bookings`,

        line_items:
          getStripeLineItems(
            show,
            seatPrices
          ),

        metadata: {
          bookingId:
            booking._id.toString(),
        },

        expires_at:
          Math.floor(
            (Date.now() +
              CHECKOUT_DURATION_MS) /
              1000
          ),
      });

    booking.paymentLink =
      stripeSession.url;

    await booking.save();

    return res.json({
      success: true,
      url: stripeSession.url,
      bookingId:
        booking._id,
    });
  } catch (error) {
    console.error(
      "createBooking error:",
      error
    );

    if (
      stripeSession?.id &&
      stripe
    ) {
      try {
        await stripe.checkout.sessions.expire(
          stripeSession.id
        );
      } catch (
        expireError
      ) {
        console.error(
          "Stripe session expiry error:",
          expireError.message
        );
      }
    }

    if (booking?._id) {
      await Booking.findByIdAndDelete(
        booking._id
      ).catch(
        (cleanupError) =>
          console.error(
            "Booking cleanup error:",
            cleanupError.message
          )
      );
    }

    if (
      releaseLocksOnError &&
      showId &&
      userId &&
      selectedSeats.length
    ) {
      await removeUserLocks(
        showId,
        userId,
        selectedSeats
      ).catch(
        (cleanupError) =>
          console.error(
            "Seat hold cleanup error:",
            cleanupError.message
          )
      );
    }

    return res.status(500).json({
      success: false,
      message:
        "Unable to create booking. Please try again.",
    });
  }
};

// ==========================================
// 5. RESTART STRIPE CHECKOUT
// ==========================================

export const createCheckoutForExistingBooking =
  async (req, res) => {
    let stripe = null;
    let stripeSession = null;

    try {
      const userId =
        getUserId(req);

      const {
        bookingId,
      } = req.params;

      const origin =
        req.headers.origin;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message:
            "Please log in to continue.",
        });
      }

      if (
        !mongoose.isValidObjectId(
          bookingId
        )
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid booking ID.",
        });
      }

      if (!origin) {
        return res.status(400).json({
          success: false,
          message:
            "Unable to determine the checkout return URL.",
        });
      }

      if (
        !process.env
          .STRIPE_SECRET_KEY
      ) {
        throw new Error(
          "STRIPE_SECRET_KEY is not configured."
        );
      }

      const booking =
        await Booking.findOne({
          _id: bookingId,
          user: userId,
        });

      if (!booking) {
        return res.status(404).json({
          success: false,
          message:
            "Booking not found.",
        });
      }

      // Block payment retry after cancellation.
      if (
        (booking.cancellationStatus ||
          "active") !== "active"
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Cancelled or refund-pending bookings cannot restart checkout.",
        });
      }

      if (booking.isPaid) {
        return res.status(409).json({
          success: false,
          message:
            "This booking has already been paid.",
        });
      }

      const seats =
        booking.bookedSeats;

      if (
        !mongoose.isValidObjectId(
          booking.show
        ) ||
        !Array.isArray(seats) ||
        seats.length < 1 ||
        seats.length >
          MAX_SEATS_PER_USER ||
        !seats.every(
          isValidSeat
        ) ||
        new Set(seats).size !==
          seats.length
      ) {
        return res.status(400).json({
          success: false,
          message:
            "The booking details are invalid.",
        });
      }

      stripe = new Stripe(
        process.env
          .STRIPE_SECRET_KEY
      );

      // Check previous Stripe Checkout session.
      if (
        booking.paymentLink
      ) {
        const previousSessionId =
          getCheckoutSessionId(
            booking.paymentLink
          );

        if (
          previousSessionId
        ) {
          const previousSession =
            await stripe.checkout.sessions.retrieve(
              previousSessionId
            );

          if (
            previousSession.payment_status ===
            "paid"
          ) {
            await confirmPaidBookingFromStripeSession(
              previousSession,
              booking._id.toString()
            );

            return res.status(200).json({
              success: true,
              paid: true,
              isPaid: true,
              message:
                "Payment confirmed. Your QR ticket is ready.",
            });
          }

          if (
            previousSession.status ===
            "open"
          ) {
            await stripe.checkout.sessions.expire(
              previousSession.id
            );
          }
        }
      }

      const now =
        new Date();

      const seatConditions =
        seats.map(
          (seat) => ({
            [`occupiedSeats.${seat}`]:
              {
                $exists: false,
              },
          })
        );

      const lockConditions =
        seats.map(
          (seat) => ({
            $expr: {
              $gt: [
                {
                  $size: {
                    $filter: {
                      input:
                        safeSeatLocks,
                      as: "lock",
                      cond: {
                        $and: [
                          {
                            $eq: [
                              "$$lock.seatId",
                              {
                                $literal:
                                  seat,
                              },
                            ],
                          },
                          {
                            $eq: [
                              "$$lock.userId",
                              {
                                $literal:
                                  userId,
                              },
                            ],
                          },
                          {
                            $gt: [
                              "$$lock.expiresAt",
                              now,
                            ],
                          },
                        ],
                      },
                    },
                  },
                },
                0,
              ],
            },
          })
        );

      const show =
        await Show.findOne({
          _id: booking.show,
          $and: [
            ...seatConditions,
            ...lockConditions,
          ],
        }).populate(
          "movie"
        );

      if (
        !show ||
        !show.movie
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Your seat hold has expired or the seats are unavailable. Return to seat selection to reserve them again.",
        });
      }

      const seatPrices =
        getSeatPrices(
          show,
          seats
        );

      const totalPaise =
        getTotalPaise(
          seatPrices
        );

      if (
        Math.round(
          Number(
            booking.amount
          ) * 100
        ) !== totalPaise
      ) {
        return res.status(409).json({
          success: false,
          message:
            "The ticket price has changed or this is an older booking. Please make a new reservation.",
        });
      }

      stripeSession =
        await stripe.checkout.sessions.create({
          mode: "payment",

          success_url:
            `${origin}/loading/my-bookings`,

          cancel_url:
            `${origin}/my-bookings`,

          line_items:
            getStripeLineItems(
              show,
              seatPrices
            ),

          metadata: {
            bookingId:
              booking._id.toString(),
          },

          expires_at:
            Math.floor(
              (Date.now() +
                CHECKOUT_DURATION_MS) /
                1000
            ),
        });

      booking.paymentLink =
        stripeSession.url;

      await booking.save();

      return res.json({
        success: true,
        url:
          stripeSession.url,
      });
    } catch (error) {
      console.error(
        "createCheckoutForExistingBooking error:",
        error
      );

      if (
        stripeSession?.id &&
        stripe
      ) {
        try {
          await stripe.checkout.sessions.expire(
            stripeSession.id
          );
        } catch (
          expireError
        ) {
          console.error(
            "Stripe session expiry error:",
            expireError.message
          );
        }
      }

      return res.status(500).json({
        success: false,
        message:
          "Unable to restart checkout. Please try again.",
      });
    }
  };
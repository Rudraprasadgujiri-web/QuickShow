import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Show from "../models/Show.js";
import Stripe from "stripe";

const HOLD_DURATION_MS = 5 * 60 * 1000;
const CHECKOUT_DURATION_MS = 31 * 60 * 1000;
const CHECKOUT_LOCK_DURATION_MS = 36 * 60 * 1000;
const MAX_SEATS_PER_USER = 5;

// ---------------------------------------------
// Seat validation
// ---------------------------------------------

const isValidSeat = (seat) =>
  typeof seat === "string" && /^[A-J][1-9]$/.test(seat);

const validateSeats = (showId, selectedSeats) =>
  mongoose.isValidObjectId(showId) &&
  Array.isArray(selectedSeats) &&
  selectedSeats.length >= 1 &&
  selectedSeats.length <= MAX_SEATS_PER_USER &&
  selectedSeats.every(isValidSeat) &&
  new Set(selectedSeats).size === selectedSeats.length;

// ---------------------------------------------
// Seat category pricing in Indian Rupees
// ---------------------------------------------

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

  // Convert INR to paise for Stripe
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

// Stripe receives a separate line item for each seat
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

// ---------------------------------------------
// Authentication
// ---------------------------------------------

const getUserId = (req) => {
  if (typeof req.auth !== "function") {
    return null;
  }

  const auth = req.auth();

  return auth?.userId || null;
};

// Verify payment with Stripe before issuing an entry ticket.
// Call this from the Stripe webhook or an authenticated status endpoint.
export const confirmPaidBookingFromStripeSession = async (session, bookingId) => {
  if (!mongoose.isValidObjectId(bookingId)) {
    throw new Error("Invalid booking ID for payment confirmation.");
  }

  if (
    session?.mode !== "payment" ||
    session?.payment_status !== "paid" ||
    session?.currency?.toLowerCase() !== "inr" ||
    String(session?.metadata?.bookingId) !== String(bookingId)
  ) {
    throw new Error("Stripe has not confirmed this INR booking payment.");
  }

  const booking = await Booking.findById(bookingId).select("+ticketToken");
  if (!booking) throw new Error("Paid booking was not found.");

  const expectedPaise = Math.round(Number(booking.amount) * 100);
  if (
    !Number.isSafeInteger(expectedPaise) ||
    expectedPaise < 50 ||
    session.amount_total !== expectedPaise
  ) {
    throw new Error("Stripe payment amount does not match the booking.");
  }

  if (!booking.isPaid) {
    // Atomically prevent another booking from claiming these seats.
    // A seat already assigned to this user is safe for a webhook retry.
    const seatConditions = booking.bookedSeats.map((seat) => ({
      $or: [
        { [`occupiedSeats.${seat}`]: { $exists: false } },
        { [`occupiedSeats.${seat}`]: booking.user },
      ],
    }));

    const setOccupied = Object.fromEntries(
      booking.bookedSeats.map((seat) => [
        `occupiedSeats.${seat}`,
        booking.user,
      ])
    );

    const update = await Show.updateOne(
      { _id: booking.show, $and: seatConditions },
      {
        $set: setOccupied,
        $pull: {
          seatLocks: {
            userId: booking.user,
            seatId: { $in: booking.bookedSeats },
          },
        },
      }
    );

    if (!update.matchedCount) {
      throw new Error(
        "Payment succeeded, but the seats could not be confirmed. Manual review is required."
      );
    }

    await Booking.updateOne(
      { _id: booking._id, isPaid: false },
      { $set: { isPaid: true, paymentLink: "" } }
    );
  }

  // Ticket issuance is idempotent: a token is set only if missing.
  // The token is not returned in this response or in public booking lists.
  const { randomBytes } = await import("node:crypto");
  await Booking.updateOne(
    {
      _id: booking._id,
      isPaid: true,
      ticketIssuedAt: null,
    },
    {
      $set: {
        ticketToken: randomBytes(32).toString("hex"),
        ticketIssuedAt: new Date(),
      },
    }
  );

  return Booking.findById(bookingId);
};

// Extract the Stripe session ID from the stored checkout URL.
const getCheckoutSessionId = (paymentLink) => {
  try {
    const url = new URL(paymentLink);
    if (!url.hostname.endsWith("stripe.com")) return null;
    return url.pathname.match(/(cs_(?:test|live)_[^/]+)/)?.[1] || null;
  } catch {
    return null;
  }
};

// GET /api/booking/status/:bookingId
// Authenticated status reconciliation for customers returning from Stripe.
export const getBookingPaymentStatus = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: "Please sign in." });
    }

    const { bookingId } = req.params;
    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ success: false, message: "Invalid booking ID." });
    }

    const booking = await Booking.findOne({ _id: bookingId, user: userId });
    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found." });
    }

    if (booking.isPaid) {
      return res.json({ success: true, isPaid: true, ticketIssued: Boolean(booking.ticketIssuedAt) });
    }

    const sessionId = getCheckoutSessionId(booking.paymentLink);
    if (!sessionId) {
      return res.json({ success: true, isPaid: false, ticketIssued: false });
    }

    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error("Stripe is not configured.");
    }

    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status === "paid") {
      const confirmed = await confirmPaidBookingFromStripeSession(session, bookingId);
      return res.json({ success: true, isPaid: confirmed.isPaid, ticketIssued: Boolean(confirmed.ticketIssuedAt) });
    }

    return res.json({ success: true, isPaid: false, ticketIssued: false });
  } catch (error) {
    console.error("getBookingPaymentStatus error:", error);
    return res.status(500).json({ success: false, message: "Unable to verify payment status." });
  }
};

// Safely handle missing seatLocks
const safeSeatLocks = {
  $cond: [
    { $isArray: "$seatLocks" },
    "$seatLocks",
    [],
  ],
};

// ---------------------------------------------
// Remove selected seat locks
// ---------------------------------------------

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

// =============================================
// 1. HOLD SEATS FOR FIVE MINUTES
// =============================================

export const holdSeats = async (req, res) => {
  try {
    const userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please log in to reserve seats.",
      });
    }

    const { showId, selectedSeats } = req.body;

    if (!validateSeats(showId, selectedSeats)) {
      return res.status(400).json({
        success: false,
        message:
          "Select between 1 and 5 valid, unique seats.",
      });
    }

    const now = new Date();

    const expiresAt = new Date(
      now.getTime() + HOLD_DURATION_MS
    );

    const unbookedConditions = selectedSeats.map(
      (seat) => ({
        [`occupiedSeats.${seat}`]: {
          $exists: false,
        },
      })
    );

    const activeLocks = {
      $filter: {
        input: safeSeatLocks,
        as: "lock",
        cond: {
          $gt: ["$$lock.expiresAt", now],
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
                { $literal: selectedSeats },
              ],
            },
            {
              $ne: [
                "$$lock.userId",
                { $literal: userId },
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
                { $literal: userId },
              ],
            },
            {
              $not: [
                {
                  $in: [
                    "$$lock.seatId",
                    { $literal: selectedSeats },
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
                  { $size: conflictingLocks },
                  0,
                ],
              },
              {
                $lte: [
                  {
                    $add: [
                      { $size: otherActiveSeats },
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
              $gt: ["$$lock.expiresAt", now],
            },
            {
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
                        { $literal: selectedSeats },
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

    const newLocks = selectedSeats.map(
      (seatId) => ({
        seatId,
        userId,
        expiresAt,
      })
    );

    const show = await Show.findOneAndUpdate(
      filter,
      [
        {
          $set: {
            seatLocks: {
              $concatArrays: [
                remainingLocks,
                { $literal: newLocks },
              ],
            },
          },
        },
      ],
      { new: true }
    );

    if (!show) {
      const exists = await Show.exists({
        _id: showId,
      });

      return res.status(
        exists ? 409 : 404
      ).json({
        success: false,
        message: exists
          ? "A seat is unavailable, or you have reached the five-seat limit. Refresh and try again."
          : "Show not found.",
      });
    }

    return res.json({
      success: true,
      message: "Seats held for five minutes.",
      heldSeats: selectedSeats,
      expiresAt,
    });
  } catch (error) {
    console.error("holdSeats error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to reserve seats.",
    });
  }
};

// =============================================
// 2. RELEASE TEMPORARY SEAT HOLDS
// =============================================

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

    const { showId, selectedSeats } = req.body;

    if (
      !mongoose.isValidObjectId(showId) ||
      !Array.isArray(selectedSeats) ||
      !selectedSeats.every(isValidSeat) ||
      new Set(selectedSeats).size !==
        selectedSeats.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid show or seat selection.",
      });
    }

    await removeUserLocks(
      showId,
      userId,
      selectedSeats
    );

    return res.json({
      success: true,
      message: "Temporary seat holds released.",
    });
  } catch (error) {
    console.error(
      "releaseSeatHold error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Unable to release seats.",
    });
  }
};

// =============================================
// 3. GET OCCUPIED AND HELD SEATS
// =============================================

export const getOccupiedSeats = async (
  req,
  res
) => {
  try {
    const { showId } = req.params;

    if (!mongoose.isValidObjectId(showId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid show ID.",
      });
    }

    const show = await Show.findById(
      showId
    ).lean();

    if (!show) {
      return res.status(404).json({
        success: false,
        message: "Show not found.",
      });
    }

    const now = new Date();
    const userId = getUserId(req);

    const occupied =
      show.occupiedSeats &&
      typeof show.occupiedSeats === "object" &&
      !Array.isArray(show.occupiedSeats)
        ? show.occupiedSeats
        : {};

    const confirmedSeats = Object.keys(
      occupied
    );

    const locks = Array.isArray(
      show.seatLocks
    )
      ? show.seatLocks
      : [];

    const activeLocks = locks.filter(
      (lock) =>
        new Date(lock.expiresAt) > now
    );

    const heldSeats = [
      ...new Set(
        activeLocks.map(
          (lock) => lock.seatId
        )
      ),
    ];

    const myHeldSeats = userId
      ? [
          ...new Set(
            activeLocks
              .filter(
                (lock) =>
                  lock.userId === userId
              )
              .map(
                (lock) => lock.seatId
              )
          ),
        ]
      : [];

    const expiresAtBySeat =
      Object.fromEntries(
        activeLocks.map((lock) => [
          lock.seatId,
          lock.expiresAt,
        ])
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

// =============================================
// 4. CREATE BOOKING AND STRIPE CHECKOUT
// =============================================

export const createBooking = async (
  req,
  res
) => {
  let booking = null;
  let stripe = null;
  let session = null;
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

    const origin = req.headers.origin;

    if (!origin) {
      return res.status(400).json({
        success: false,
        message:
          "Unable to determine the checkout return URL.",
      });
    }

    if (
      !process.env.STRIPE_SECRET_KEY
    ) {
      throw new Error(
        "STRIPE_SECRET_KEY is not configured."
      );
    }

    const now = new Date();

    const lockExpiresAt = new Date(
      now.getTime() +
        CHECKOUT_LOCK_DURATION_MS
    );

    const checkoutConditions =
      selectedSeats.map((seat) => ({
        $expr: {
          $gt: [
            {
              $size: {
                $filter: {
                  input: safeSeatLocks,
                  as: "lock",
                  cond: {
                    $and: [
                      {
                        $eq: [
                          "$$lock.seatId",
                          { $literal: seat },
                        ],
                      },
                      {
                        $eq: [
                          "$$lock.userId",
                          { $literal: userId },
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
      }));

    const checkoutFilter = {
      _id: showId,
      $and: [
        ...selectedSeats.map(
          (seat) => ({
            [`occupiedSeats.${seat}`]: {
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
                  input: safeSeatLocks,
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

    const show = await Show.findById(
      showId
    ).populate("movie");

    if (!show || !show.movie) {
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

    // Calculate each seat's actual INR price
    const seatPrices = getSeatPrices(
      show,
      selectedSeats
    );

    const totalPaise = getTotalPaise(
      seatPrices
    );

    // Store booking total in rupees
    booking = await Booking.create({
      user: userId,
      show: showId,
      amount: totalPaise / 100,
      bookedSeats: selectedSeats,
    });

    stripe = new Stripe(
      process.env.STRIPE_SECRET_KEY
    );

    // Each seat has its own category price
    session =
      await stripe.checkout.sessions.create({
        mode: "payment",

        success_url:
          `${origin}/loading/my-bookings`,

        cancel_url:
          `${origin}/my-bookings`,

        line_items: getStripeLineItems(
          show,
          seatPrices
        ),

        metadata: {
          bookingId:
            booking._id.toString(),
        },

        expires_at: Math.floor(
          (Date.now() +
            CHECKOUT_DURATION_MS) /
            1000
        ),
      });

    booking.paymentLink = session.url;

    await booking.save();

    return res.json({
      success: true,
      url: session.url,
      bookingId: booking._id,
    });
  } catch (error) {
    console.error(
      "createBooking error:",
      error
    );

    if (session?.id && stripe) {
      try {
        await stripe.checkout.sessions.expire(
          session.id
        );
      } catch (expireError) {
        console.error(
          "Stripe session expiry error:",
          expireError.message
        );
      }
    }

    if (booking?._id) {
      await Booking.findByIdAndDelete(
        booking._id
      ).catch((cleanupError) =>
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
      ).catch((cleanupError) =>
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

// =============================================
// 5. RESTART STRIPE CHECKOUT
// =============================================

export const createCheckoutForExistingBooking =
  async (req, res) => {
    let stripe = null;
    let session = null;

    try {
      const userId = getUserId(req);

      const { bookingId } = req.params;

      const origin = req.headers.origin;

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
        !process.env.STRIPE_SECRET_KEY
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
        !seats.every(isValidSeat) ||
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
        process.env.STRIPE_SECRET_KEY
      );

      // Check existing payment session
      if (booking.paymentLink) {
        let previousSessionId = null;

        try {
          const previousUrl = new URL(
            booking.paymentLink
          );

          const match =
            previousUrl.pathname.match(
              /(cs_(?:test|live)_[^/]+)/
            );

          previousSessionId =
            match?.[1] || null;
        } catch {
          previousSessionId = null;
        }

        if (previousSessionId) {
          const previousSession =
            await stripe.checkout.sessions.retrieve(
              previousSessionId
            );

          // Reconcile a successful payment and issue a secure QR ticket.
          if (previousSession.payment_status === "paid") {
            await confirmPaidBookingFromStripeSession(
              previousSession,
              booking._id.toString()
            );

            return res.status(200).json({
              success: true,
              paid: true,
              isPaid: true,
              message: "Payment confirmed. Your QR ticket is ready.",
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

      const now = new Date();

      const seatConditions =
        seats.map((seat) => ({
          [`occupiedSeats.${seat}`]: {
            $exists: false,
          },
        }));

      const lockConditions =
        seats.map((seat) => ({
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
        }));

      const show =
        await Show.findOne({
          _id: booking.show,
          $and: [
            ...seatConditions,
            ...lockConditions,
          ],
        }).populate("movie");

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

      // Calculate current seat prices
      const seatPrices =
        getSeatPrices(
          show,
          seats
        );

      const totalPaise =
        getTotalPaise(
          seatPrices
        );

      // Do not silently change an
      // existing booking's total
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

      // Create new INR checkout session
      session =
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

          expires_at: Math.floor(
            (Date.now() +
              CHECKOUT_DURATION_MS) /
              1000
          ),
        });

      booking.paymentLink =
        session.url;

      await booking.save();

      return res.json({
        success: true,
        url: session.url,
      });
    } catch (error) {
      console.error(
        "createCheckoutForExistingBooking error:",
        error
      );

      if (session?.id && stripe) {
        try {
          await stripe.checkout.sessions.expire(
            session.id
          );
        } catch (expireError) {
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

import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import Show from "../models/Show.js";
import Stripe from "stripe";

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

const getUserId = (req) => {
  if (typeof req.auth !== "function") {
    return null;
  }

  const auth = req.auth();
  return auth?.userId || null;
};

// Safely treat missing or malformed seatLocks as an empty array.
const safeSeatLocks = {
  $cond: [
    { $isArray: "$seatLocks" },
    "$seatLocks",
    [],
  ],
};

// Release the selected seats held by this user.
const removeUserLocks = async (showId, userId, seats) => {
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

// --------------------------------------------------
// 1. Temporarily hold seats for five minutes
// --------------------------------------------------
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
        message: "Select between 1 and 5 valid, unique seats.",
      });
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + HOLD_DURATION_MS);

    const unbookedConditions = selectedSeats.map((seat) => ({
      [`occupiedSeats.${seat}`]: { $exists: false },
    }));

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

    const newLocks = selectedSeats.map((seatId) => ({
      seatId,
      userId,
      expiresAt,
    }));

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
      const exists = await Show.exists({ _id: showId });

      return res.status(exists ? 409 : 404).json({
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

// --------------------------------------------------
// 2. Release this user's temporary seat holds
// --------------------------------------------------
export const releaseSeatHold = async (req, res) => {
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
      new Set(selectedSeats).size !== selectedSeats.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid show or seat selection.",
      });
    }

    await removeUserLocks(showId, userId, selectedSeats);

    return res.json({
      success: true,
      message: "Temporary seat holds released.",
    });
  } catch (error) {
    console.error("releaseSeatHold error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to release seats.",
    });
  }
};

// --------------------------------------------------
// 3. Get confirmed seats and active temporary holds
// --------------------------------------------------
export const getOccupiedSeats = async (req, res) => {
  try {
    const { showId } = req.params;

    if (!mongoose.isValidObjectId(showId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid show ID.",
      });
    }

    const show = await Show.findById(showId).lean();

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

    const confirmedSeats = Object.keys(occupied);

    const locks = Array.isArray(show.seatLocks)
      ? show.seatLocks
      : [];

    const activeLocks = locks.filter(
      (lock) => new Date(lock.expiresAt) > now
    );

    const heldSeats = [
      ...new Set(activeLocks.map((lock) => lock.seatId)),
    ];

    const myHeldSeats = userId
      ? [
          ...new Set(
            activeLocks
              .filter((lock) => lock.userId === userId)
              .map((lock) => lock.seatId)
          ),
        ]
      : [];

    const expiresAtBySeat = Object.fromEntries(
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
        ...new Set([...confirmedSeats, ...heldSeats]),
      ],
      expiresAtBySeat,
    });
  } catch (error) {
    console.error("getOccupiedSeats error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch seat availability.",
    });
  }
};

// --------------------------------------------------
// 4. Create a booking and its initial Stripe session
// --------------------------------------------------
export const createBooking = async (req, res) => {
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
        message: "Please log in to proceed.",
      });
    }

    ({ showId, selectedSeats } = req.body);

    if (!validateSeats(showId, selectedSeats)) {
      return res.status(400).json({
        success: false,
        message: "Please select between 1 and 5 valid seats.",
      });
    }

    const origin = req.headers.origin;

    if (!origin) {
      return res.status(400).json({
        success: false,
        message: "Unable to determine the checkout return URL.",
      });
    }

    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error("STRIPE_SECRET_KEY is not configured.");
    }

    const now = new Date();
    const lockExpiresAt = new Date(
      now.getTime() + CHECKOUT_LOCK_DURATION_MS
    );

    const checkoutConditions = selectedSeats.map((seat) => ({
      $expr: {
        $gt: [
          {
            $size: {
              $filter: {
                input: safeSeatLocks,
                as: "lock",
                cond: {
                  $and: [
                    { $eq: ["$$lock.seatId", { $literal: seat }] },
                    { $eq: ["$$lock.userId", { $literal: userId }] },
                    { $gt: ["$$lock.expiresAt", now] },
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
        ...selectedSeats.map((seat) => ({
          [`occupiedSeats.${seat}`]: { $exists: false },
        })),
        ...checkoutConditions,
      ],
    };

    const extendedShow = await Show.findOneAndUpdate(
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
                        { $eq: ["$$lock.userId", { $literal: userId }] },
                        {
                          $in: [
                            "$$lock.seatId",
                            { $literal: selectedSeats },
                          ],
                        },
                        { $gt: ["$$lock.expiresAt", now] },
                      ],
                    },
                    {
                      $mergeObjects: [
                        "$$lock",
                        { expiresAt: { $literal: lockExpiresAt } },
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

    const show = await Show.findById(showId).populate("movie");

    if (!show || !show.movie) {
      await removeUserLocks(showId, userId, selectedSeats);
      releaseLocksOnError = false;

      return res.status(404).json({
        success: false,
        message: "Show or movie information was not found.",
      });
    }

    booking = await Booking.create({
      user: userId,
      show: showId,
      amount: show.showPrice * selectedSeats.length,
      bookedSeats: selectedSeats,
    });

    stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

    session = await stripe.checkout.sessions.create({
      mode: "payment",
      success_url: `${origin}/loading/my-bookings`,
      cancel_url: `${origin}/my-bookings`,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: show.movie.title,
            },
            unit_amount: Math.round(show.showPrice * 100),
          },
          quantity: selectedSeats.length,
        },
      ],
      metadata: {
        bookingId: booking._id.toString(),
      },
      expires_at: Math.floor(
        (Date.now() + CHECKOUT_DURATION_MS) / 1000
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
    console.error("createBooking error:", error);

    if (session?.id && stripe) {
      try {
        await stripe.checkout.sessions.expire(session.id);
      } catch (expireError) {
        console.error(
          "Stripe session expiry error:",
          expireError.message
        );
      }
    }

    if (booking?._id) {
      await Booking.findByIdAndDelete(booking._id).catch(
        (cleanupError) =>
          console.error("Booking cleanup error:", cleanupError.message)
      );
    }

    if (releaseLocksOnError && showId && userId && selectedSeats.length) {
      await removeUserLocks(showId, userId, selectedSeats).catch(
        (cleanupError) =>
          console.error("Seat hold cleanup error:", cleanupError.message)
      );
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create booking. Please try again.",
    });
  }
};

// --------------------------------------------------
// 5. Create a fresh Stripe session for an existing booking
// --------------------------------------------------
export const createCheckoutForExistingBooking = async (req, res) => {
  let stripe = null;
  let session = null;

  try {
    const userId = getUserId(req);
    const { bookingId } = req.params;
    const origin = req.headers.origin;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please log in to continue.",
      });
    }

    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking ID.",
      });
    }

    if (!origin) {
      return res.status(400).json({
        success: false,
        message: "Unable to determine the checkout return URL.",
      });
    }

    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error("STRIPE_SECRET_KEY is not configured.");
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

    if (booking.isPaid) {
      return res.status(409).json({
        success: false,
        message: "This booking has already been paid.",
      });
    }

    const seats = booking.bookedSeats;

    if (
      !mongoose.isValidObjectId(booking.show) ||
      !Array.isArray(seats) ||
      seats.length < 1 ||
      seats.length > MAX_SEATS_PER_USER ||
      !seats.every(isValidSeat) ||
      new Set(seats).size !== seats.length
    ) {
      return res.status(400).json({
        success: false,
        message: "The booking details are invalid.",
      });
    }

    stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

    // Check the previous session before creating another one.
    if (booking.paymentLink) {
      let previousSessionId = null;

      try {
        const previousUrl = new URL(booking.paymentLink);
        const match = previousUrl.pathname.match(
          /(cs_(?:test|live)_[^/]+)/
        );

        previousSessionId = match?.[1] || null;
      } catch {
        previousSessionId = null;
      }

      if (previousSessionId) {
        const previousSession =
          await stripe.checkout.sessions.retrieve(previousSessionId);

        if (previousSession.payment_status === "paid") {
  // Stripe confirms that the customer has paid.
  // Repair MongoDB if the webhook did not update the booking.
  const paidBooking = await Booking.findById(booking._id);

  if (paidBooking && !paidBooking.isPaid) {
    const paidShow = await Show.findById(paidBooking.show);

    if (!paidShow) {
      return res.status(404).json({
        success: false,
        message: "Payment succeeded, but the show was not found. Contact support.",
      });
    }

    // Mark the seats as confirmed.
    const occupiedSeats =
      paidShow.occupiedSeats &&
      typeof paidShow.occupiedSeats === "object" &&
      !Array.isArray(paidShow.occupiedSeats)
        ? { ...paidShow.occupiedSeats }
        : {};

    for (const seat of paidBooking.bookedSeats) {
      occupiedSeats[seat] = paidBooking.user;
    }

    paidShow.occupiedSeats = occupiedSeats;

    // Remove temporary locks for these seats.
    paidShow.seatLocks = (paidShow.seatLocks || []).filter(
      (lock) =>
        !(
          lock.userId === paidBooking.user &&
          paidBooking.bookedSeats.includes(lock.seatId)
        )
    );

    await paidShow.save();

    paidBooking.isPaid = true;
    await paidBooking.save();
  }

  return res.status(200).json({
    success: true,
    paid: true,
    message: "Payment already completed. Your booking has been updated.",
  });
}

        if (previousSession.status === "open") {
          await stripe.checkout.sessions.expire(previousSession.id);
        }
      }
    }

    const now = new Date();

    const seatConditions = seats.map((seat) => ({
      [`occupiedSeats.${seat}`]: { $exists: false },
    }));

    const lockConditions = seats.map((seat) => ({
      $expr: {
        $gt: [
          {
            $size: {
              $filter: {
                input: safeSeatLocks,
                as: "lock",
                cond: {
                  $and: [
                    { $eq: ["$$lock.seatId", { $literal: seat }] },
                    { $eq: ["$$lock.userId", { $literal: userId }] },
                    { $gt: ["$$lock.expiresAt", now] },
                  ],
                },
              },
            },
          },
          0,
        ],
      },
    }));

    const show = await Show.findOne({
      _id: booking.show,
      $and: [...seatConditions, ...lockConditions],
    }).populate("movie");

    if (!show || !show.movie) {
      return res.status(409).json({
        success: false,
        message:
          "Your seat hold has expired or the seats are unavailable. Return to seat selection to reserve them again.",
      });
    }

    session = await stripe.checkout.sessions.create({
      mode: "payment",
      success_url: `${origin}/loading/my-bookings`,
      cancel_url: `${origin}/my-bookings`,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: show.movie.title,
            },
            unit_amount: Math.round(show.showPrice * 100),
          },
          quantity: seats.length,
        },
      ],
      metadata: {
        bookingId: booking._id.toString(),
      },
      expires_at: Math.floor(
        (Date.now() + CHECKOUT_DURATION_MS) / 1000
      ),
    });

    booking.paymentLink = session.url;
    await booking.save();

    return res.json({
      success: true,
      url: session.url,
    });
  } catch (error) {
    console.error("createCheckoutForExistingBooking error:", error);

    if (session?.id && stripe) {
      try {
        await stripe.checkout.sessions.expire(session.id);
      } catch (expireError) {
        console.error(
          "Stripe session expiry error:",
          expireError.message
        );
      }
    }

    return res.status(500).json({
      success: false,
      message: "Unable to restart checkout. Please try again.",
    });
  }
};

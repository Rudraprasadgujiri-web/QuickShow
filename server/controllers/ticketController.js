
import Booking from "../models/Booking.js";
import Show from "../models/Show.js";

const TICKET_PATTERN = /^[a-f0-9]{64}$/i;

// Allow check-in from 60 minutes before showtime
// until the scheduled showtime.
const CHECK_IN_BEFORE_MS = 60 * 60 * 1000;
const CHECK_IN_AFTER_MS = 0;

const getStaffId = (req) =>
  typeof req.auth === "function"
    ? req.auth()?.userId || null
    : null;

const isValidToken = (token) =>
  typeof token === "string" &&
  TICKET_PATTERN.test(token);

const getShowTime = (show) => {
  if (!show?.showDateTime) return null;

  const timestamp = new Date(
    show.showDateTime
  ).getTime();

  return Number.isFinite(timestamp)
    ? timestamp
    : null;
};

const getTicketStatus = (booking) => {
  if (!booking) {
    return {
      valid: false,
      status: "invalid",
      message: "Invalid or unpaid ticket.",
    };
  }

  if (
    (booking.cancellationStatus || "active") !==
    "active"
  ) {
    return {
      valid: false,
      status: "cancelled",
      message:
        "This ticket has been cancelled or a refund is processing.",
    };
  }

  if (!booking.isPaid) {
    return {
      valid: false,
      status: "unpaid",
      message: "This ticket has not been paid.",
    };
  }

  if (booking.isCheckedIn) {
    return {
      valid: false,
      status: "already_checked_in",
      message:
        "Ticket has already been checked in.",
    };
  }

  const showTime = getShowTime(booking.show);

  if (showTime === null) {
    return {
      valid: false,
      status: "show_unavailable",
      message:
        "Show information is unavailable.",
    };
  }

  const now = Date.now();

  if (now < showTime - CHECK_IN_BEFORE_MS) {
    return {
      valid: false,
      status: "too_early",
      message:
        "Check-in is not open yet.",
    };
  }

  if (now > showTime + CHECK_IN_AFTER_MS) {
    return {
      valid: false,
      status: "expired",
      message:
        "The ticket check-in window has closed.",
    };
  }

  return {
    valid: true,
    status: "valid",
    message: "Ticket is valid.",
  };
};

const findTicket = async (ticketToken) => {
  if (!isValidToken(ticketToken)) {
    return null;
  }

  return Booking.findOne({
    ticketToken,
    isPaid: true,
  })
    .select("+ticketToken")
    .populate({
      path: "show",
      populate: {
        path: "movie",
      },
    });
};

// ==========================================
// VERIFY TICKET WITHOUT CHECKING IN
// ==========================================

export const verifyTicket = async (req, res) => {
  try {
    const staffId = getStaffId(req);

    if (!staffId) {
      return res.status(401).json({
        success: false,
        message:
          "Staff authentication required.",
      });
    }

    const ticketToken = req.body?.ticketToken;

    if (!isValidToken(ticketToken)) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid QR ticket format.",
      });
    }

    const booking = await findTicket(
      ticketToken
    );

    if (!booking) {
      return res.status(404).json({
        success: false,
        message:
          "Invalid or unpaid ticket.",
      });
    }

    const result = getTicketStatus(
      booking
    );

    return res.status(
      result.valid ? 200 : 409
    ).json({
      success: result.valid,
      valid: result.valid,
      status: result.status,
      message: result.message,
      ticket: {
        bookingId: booking._id,
        movie:
          booking.show?.movie?.title ||
          null,
        theatre:
          booking.show?.theatre ||
          null,
        city:
          booking.show?.city ||
          null,
        showDateTime:
          booking.show?.showDateTime ||
          null,
        seats: booking.bookedSeats,
        isPaid: booking.isPaid,
        isCheckedIn:
          booking.isCheckedIn,
        checkedInAt:
          booking.checkedInAt,
        cancellationStatus:
          booking.cancellationStatus ||
          "active",
      },
    });
  } catch (error) {
    console.error(
      "Verify ticket error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to verify ticket.",
    });
  }
};

// ==========================================
// CHECK IN A TICKET ONLY ONCE
// ==========================================

export const checkInTicket = async (req, res) => {
  try {
    const staffId = getStaffId(req);

    if (!staffId) {
      return res.status(401).json({
        success: false,
        message:
          "Staff authentication required.",
      });
    }

    const ticketToken = req.body?.ticketToken;

    if (!isValidToken(ticketToken)) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid QR ticket format.",
      });
    }

    const booking = await findTicket(
      ticketToken
    );

    if (!booking) {
      return res.status(404).json({
        success: false,
        message:
          "Invalid or unpaid ticket.",
      });
    }

    const result = getTicketStatus(
      booking
    );

    if (!result.valid) {
      return res.status(409).json({
        success: false,
        status: result.status,
        message: result.message,
      });
    }

    const showTime = getShowTime(
      booking.show
    );

    const now = new Date();

    // Recheck cancellation and check-in status
    // atomically during the database update.
    const updatedBooking =
      await Booking.findOneAndUpdate(
        {
          _id: booking._id,
          ticketToken,
          isPaid: true,
          isCheckedIn: false,
          cancellationStatus: "active",
        },
        {
          $set: {
            isCheckedIn: true,
            checkedInAt: now,
            checkedInBy: staffId,
          },
        },
        {
          new: true,
        }
      );

    if (!updatedBooking) {
      return res.status(409).json({
        success: false,
        message:
          "Ticket is cancelled, invalid, or already checked in.",
      });
    }

    // The showtime was validated above.
    // Check-in updates use a single atomic write
    // so simultaneous scans cannot both succeed.
    return res.json({
      success: true,
      message:
        "Ticket checked in successfully.",
      bookingId:
        updatedBooking._id,
      checkedInAt:
        updatedBooking.checkedInAt,
      showDateTime:
        new Date(showTime),
      seats:
        updatedBooking.bookedSeats,
    });
  } catch (error) {
    console.error(
      "Check-in error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to check in ticket.",
    });
  }
};

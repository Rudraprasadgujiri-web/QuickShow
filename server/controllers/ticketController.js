import Booking from "../models/Booking.js";

const TICKET_PATTERN = /^[a-f0-9]{64}$/i;
const CHECK_IN_BEFORE_MS = 60 * 60 * 1000;
const CHECK_IN_AFTER_MS = 30 * 60 * 1000;

const getStaffId = (req) =>
  typeof req.auth === "function" ? req.auth()?.userId || null : null;

const isValidToken = (token) =>
  typeof token === "string" && TICKET_PATTERN.test(token);

const getShowTime = (show) => {
  if (!show?.showDateTime) return null;
  const timestamp = new Date(show.showDateTime).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
};

const getTicketStatus = (booking, now = Date.now()) => {
  if (!booking) {
    return { valid: false, status: "invalid", message: "Ticket not found." };
  }

  if ((booking.cancellationStatus || "active") !== "active") {
    return {
      valid: false,
      status: "cancelled",
      message: "This ticket is cancelled or its refund is processing.",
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
      message: "This ticket has already been checked in.",
    };
  }

  const showTime = getShowTime(booking.show);

  if (showTime === null) {
    return {
      valid: false,
      status: "show_unavailable",
      message: "Show information is unavailable.",
    };
  }

  if (now < showTime - CHECK_IN_BEFORE_MS) {
    return {
      valid: false,
      status: "too_early",
      message: "Check-in opens 60 minutes before showtime.",
    };
  }

  if (now > showTime + CHECK_IN_AFTER_MS) {
    return {
      valid: false,
      status: "expired",
      message: "Check-in closed 30 minutes after showtime.",
    };
  }

  return {
    valid: true,
    status: "valid",
    message: "Ticket is valid for check-in.",
  };
};

const findTicket = async (ticketToken) => {
  if (!isValidToken(ticketToken)) return null;

  return Booking.findOne({ ticketToken })
    .select("+ticketToken")
    .populate({
      path: "show",
      populate: { path: "movie" },
    });
};

const ticketDetails = (booking) => ({
  bookingId: booking._id,
  movie: booking.show?.movie?.title || null,
  theatre: booking.show?.theatre || null,
  city: booking.show?.city || null,
  showDateTime: booking.show?.showDateTime || null,
  seats: booking.bookedSeats,
  isPaid: booking.isPaid,
  isCheckedIn: booking.isCheckedIn,
  checkedInAt: booking.checkedInAt,
  cancellationStatus: booking.cancellationStatus || "active",
});

export const verifyTicket = async (req, res) => {
  try {
    if (!getStaffId(req)) {
      return res.status(401).json({
        success: false,
        message: "Staff authentication required.",
      });
    }

    const ticketToken = req.body?.ticketToken;

    if (!isValidToken(ticketToken)) {
      return res.status(400).json({
        success: false,
        valid: false,
        status: "invalid",
        message: "Invalid QR ticket format.",
      });
    }

    const booking = await findTicket(ticketToken);

    if (!booking) {
      return res.status(404).json({
        success: false,
        valid: false,
        status: "invalid",
        message: "Ticket not found.",
      });
    }

    const result = getTicketStatus(booking);

    return res.status(result.valid ? 200 : 409).json({
      success: result.valid,
      ...result,
      ticket: ticketDetails(booking),
    });
  } catch (error) {
    console.error("Verify ticket error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to verify ticket.",
    });
  }
};

export const checkInTicket = async (req, res) => {
  try {
    const staffId = getStaffId(req);

    if (!staffId) {
      return res.status(401).json({
        success: false,
        message: "Staff authentication required.",
      });
    }

    const ticketToken = req.body?.ticketToken;

    if (!isValidToken(ticketToken)) {
      return res.status(400).json({
        success: false,
        status: "invalid",
        message: "Invalid QR ticket format.",
      });
    }

    const booking = await findTicket(ticketToken);

    if (!booking) {
      return res.status(404).json({
        success: false,
        status: "invalid",
        message: "Ticket not found.",
      });
    }

    const now = new Date();
    const result = getTicketStatus(booking, now.getTime());

    if (!result.valid) {
      return res.status(409).json({
        success: false,
        ...result,
        ticket: ticketDetails(booking),
      });
    }

    // Atomic update prevents duplicate check-in
    // and simultaneous cancellation.
    const updatedBooking = await Booking.findOneAndUpdate(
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
      { new: true }
    );

    if (!updatedBooking) {
      return res.status(409).json({
        success: false,
        status: "conflict",
        message:
          "Ticket was checked in or cancelled by another request. Verify it again.",
      });
    }

    return res.json({
      success: true,
      status: "already_checked_in",
      message: "Ticket checked in successfully.",
      bookingId: updatedBooking._id,
      checkedInAt: updatedBooking.checkedInAt,
      showDateTime: booking.show.showDateTime,
      seats: updatedBooking.bookedSeats,
    });
  } catch (error) {
    console.error("Check-in error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to check in ticket.",
    });
  }
};

import Booking from "../models/Booking.js";

const getStaffId = (req) => req.auth()?.userId;

const findTicket = async (ticketToken) => {
  if (
    typeof ticketToken !== "string" ||
    !/^[a-f0-9]{64}$/i.test(ticketToken)
  ) {
    return null;
  }

  return Booking.findOne({
    ticketToken,
    isPaid: true,
  })
    .populate({
      path: "show",
      populate: { path: "movie" },
    })
    .lean();
};

// Verify ticket without checking in
export const verifyTicket = async (req, res) => {
  try {
    const booking = await findTicket(req.body?.ticketToken);

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Invalid or unpaid ticket.",
      });
    }

    return res.json({
      success: true,
      message: booking.isCheckedIn
        ? "Ticket has already been checked in."
        : "Ticket is valid.",
      ticket: {
        bookingId: booking._id,
        movie: booking.show?.movie?.title,
        theatre: booking.show?.theatre,
        city: booking.show?.city,
        showDateTime: booking.show?.showDateTime,
        seats: booking.bookedSeats,
        isCheckedIn: booking.isCheckedIn,
        checkedInAt: booking.checkedInAt,
      },
    });
  } catch (error) {
    console.error("Verify ticket error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to verify ticket.",
    });
  }
};

// Check in a ticket only once
export const checkInTicket = async (req, res) => {
  try {
    const ticketToken = req.body?.ticketToken;
    const staffId = getStaffId(req);

    if (!staffId) {
      return res.status(401).json({
        success: false,
        message: "Staff authentication required.",
      });
    }

    if (
      typeof ticketToken !== "string" ||
      !/^[a-f0-9]{64}$/i.test(ticketToken)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid ticket format.",
      });
    }

    const booking = await Booking.findOneAndUpdate(
      {
        ticketToken,
        isPaid: true,
        isCheckedIn: false,
      },
      {
        $set: {
          isCheckedIn: true,
          checkedInAt: new Date(),
          checkedInBy: staffId,
        },
      },
      { new: true }
    );

    if (!booking) {
      return res.status(409).json({
        success: false,
        message: "Ticket is invalid or already checked in.",
      });
    }

    return res.json({
      success: true,
      message: "Ticket checked in successfully.",
      bookingId: booking._id,
      checkedInAt: booking.checkedInAt,
    });
  } catch (error) {
    console.error("Check-in error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to check in ticket.",
    });
  }
};

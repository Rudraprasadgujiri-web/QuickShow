
import express from "express";

import {
  createBooking,
  createCheckoutForExistingBooking,
  getBookingPaymentStatus,
  getOccupiedSeats,
  holdSeats,
  releaseSeatHold,
} from "../controllers/bookingController.js";

const bookingRouter = express.Router();

// ==========================================
// 1. HOLD SEATS FOR FIVE MINUTES
// ==========================================

bookingRouter.post("/hold", holdSeats);

// ==========================================
// 2. RELEASE TEMPORARY SEAT HOLDS
// ==========================================

bookingRouter.post(
  "/release-hold",
  releaseSeatHold
);

// ==========================================
// 3. GET OCCUPIED AND HELD SEATS
// ==========================================

bookingRouter.get(
  "/seats/:showId",
  getOccupiedSeats
);

// ==========================================
// 4. CREATE BOOKING AND STRIPE CHECKOUT
// ==========================================

bookingRouter.post(
  "/create",
  createBooking
);

// ==========================================
// 5. RETRY PAYMENT FOR EXISTING BOOKING
// ==========================================

bookingRouter.post(
  "/checkout/:bookingId",
  createCheckoutForExistingBooking
);

// ==========================================
// 6. CHECK STRIPE PAYMENT STATUS
// ==========================================

// This endpoint must verify the signed-in
// user owns the booking before returning
// payment details.
bookingRouter.get(
  "/status/:bookingId",
  getBookingPaymentStatus
);

export default bookingRouter;

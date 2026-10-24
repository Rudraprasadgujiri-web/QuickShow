
import express from "express";
import { requireAuth } from "@clerk/express";

import {
  createBooking,
  createCheckoutForExistingBooking,
  getBookingPaymentStatus,
  getOccupiedSeats,
  holdSeats,
  releaseSeatHold,
} from "../controllers/bookingController.js";

import {
  cancelBooking,
} from "../controllers/cancellationController.js";

const bookingRouter = express.Router();

/* ==========================================
   HOLD SEATS FOR FIVE MINUTES
========================================== */

bookingRouter.post(
  "/hold",
  requireAuth(),
  holdSeats
);

/* ==========================================
   RELEASE TEMPORARY SEAT HOLDS
========================================== */

bookingRouter.post(
  "/release-hold",
  requireAuth(),
  releaseSeatHold
);

/* ==========================================
   GET OCCUPIED SEATS
========================================== */

bookingRouter.get(
  "/seats/:showId",
  getOccupiedSeats
);

/* ==========================================
   CREATE BOOKING
========================================== */

bookingRouter.post(
  "/create",
  requireAuth(),
  createBooking
);

/* ==========================================
   RETRY STRIPE CHECKOUT
========================================== */

bookingRouter.post(
  "/checkout/:bookingId",
  requireAuth(),
  createCheckoutForExistingBooking
);

/* ==========================================
   CHECK PAYMENT STATUS
========================================== */

bookingRouter.get(
  "/status/:bookingId",
  requireAuth(),
  getBookingPaymentStatus
);

/* ==========================================
   CANCEL BOOKING AND REQUEST REFUND
========================================== */

bookingRouter.post(
  "/cancel/:bookingId",
  requireAuth(),
  cancelBooking
);

export default bookingRouter;

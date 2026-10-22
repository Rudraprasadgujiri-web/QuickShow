
import express from "express";

import { protectAdmin } from "../middleware/auth.js";

import {
  isAdmin,
  getDashboardData,
  getAllShows,
  getAllBookings,
  getAllMovies,
  addMovie,
  removeMovie,
} from "../controllers/adminController.js";

// QR Ticket Controllers
import {
  verifyTicket,
  checkInTicket,
} from "../controllers/ticketController.js";

const adminRouter = express.Router();

// ===============================
// EXISTING ADMIN APIs
// ===============================

adminRouter.get(
  "/is-admin",
  protectAdmin,
  isAdmin
);

adminRouter.get(
  "/dashboard",
  protectAdmin,
  getDashboardData
);

adminRouter.get(
  "/all-shows",
  protectAdmin,
  getAllShows
);

adminRouter.get(
  "/all-bookings",
  protectAdmin,
  getAllBookings
);

// ===============================
// MOVIE MANAGEMENT APIs
// ===============================

adminRouter.get(
  "/movies",
  protectAdmin,
  getAllMovies
);

adminRouter.post(
  "/movies",
  protectAdmin,
  addMovie
);

adminRouter.patch(
  "/movies/:movieId/remove",
  protectAdmin,
  removeMovie
);

// ===============================
// QR TICKET VERIFICATION APIs
// ===============================

// Verify a paid QR ticket
adminRouter.post(
  "/tickets/verify",
  protectAdmin,
  verifyTicket
);

// Check in a customer using QR ticket
adminRouter.post(
  "/tickets/check-in",
  protectAdmin,
  checkInTicket
);

export default adminRouter;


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
  deleteMoviePermanently,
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

// Get listed and hidden movies
adminRouter.get(
  "/movies",
  protectAdmin,
  getAllMovies
);

// Add or restore movie
adminRouter.post(
  "/movies",
  protectAdmin,
  addMovie
);

// Hide movie without deleting it
adminRouter.patch(
  "/movies/:movieId/remove",
  protectAdmin,
  removeMovie
);

// Permanently delete movie
// Only permitted if the movie has no shows
adminRouter.delete(
  "/movies/:movieId/permanent",
  protectAdmin,
  deleteMoviePermanently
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

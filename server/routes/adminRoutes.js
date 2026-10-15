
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

const adminRouter = express.Router();

// Existing admin APIs
adminRouter.get("/is-admin", protectAdmin, isAdmin);
adminRouter.get("/dashboard", protectAdmin, getDashboardData);
adminRouter.get("/all-shows", protectAdmin, getAllShows);
adminRouter.get("/all-bookings", protectAdmin, getAllBookings);

// Movie management APIs
adminRouter.get("/movies", protectAdmin, getAllMovies);
adminRouter.post("/movies", protectAdmin, addMovie);
adminRouter.patch("/movies/:movieId/remove", protectAdmin, removeMovie);

export default adminRouter;

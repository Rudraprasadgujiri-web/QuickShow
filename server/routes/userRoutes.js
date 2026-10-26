
import express from "express";

import {
  getFavorites,
  getUserBookings,
  updateFavorite,
  getUserProfile,
  updateProfilePhoto,
  removeProfilePhoto,
} from "../controllers/userController.js";

const userRouter = express.Router();

// ==========================================
// USER BOOKINGS
// ==========================================

// Get all bookings of logged-in user
userRouter.get(
  "/bookings",
  getUserBookings
);

// ==========================================
// USER FAVORITES
// ==========================================

// Add or remove favorite movie
userRouter.post(
  "/update-favorite",
  updateFavorite
);

// Get all favorite movies
userRouter.get(
  "/favorites",
  getFavorites
);

// ==========================================
// USER PROFILE
// ==========================================

// Get logged-in user's profile
// Available for both admins and regular users
userRouter.get(
  "/profile",
  getUserProfile
);

// ==========================================
// PROFILE PHOTO MANAGEMENT
// ==========================================

// Synchronize uploaded Clerk profile photo
// with MongoDB
userRouter.put(
  "/profile/photo",
  updateProfilePhoto
);

// Remove custom profile photo override
// and fall back to Google/Clerk photo
userRouter.delete(
  "/profile/photo",
  removeProfilePhoto
);

export default userRouter;

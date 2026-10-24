
import express from "express";
import { protectAdmin } from "../middleware/auth.js";

import {
  searchMovies,
  getNowPlayingMovies,
  getUpcomingMovies,
  addShow,
  getShows,
  getShow,
} from "../controllers/showController.js";

const showRouter = express.Router();

/* ==========================================
   PUBLIC MOVIE ROUTES
========================================== */

// Search movies from TMDB
showRouter.get("/search", searchMovies);

// Currently playing movies in India
showRouter.get("/now-playing", getNowPlayingMovies);

// Coming Soon movies in India
showRouter.get("/upcoming", getUpcomingMovies);

// Scheduled movie shows
showRouter.get("/all", getShows);

/* ==========================================
   ADMIN ROUTES
========================================== */

// Only admins can add movie shows
showRouter.post("/add", protectAdmin, addShow);

/* ==========================================
   MOVIE DETAILS
========================================== */

// IMPORTANT:
// Keep the dynamic route AFTER all static routes.
// Otherwise /upcoming may be treated as a movie ID.
showRouter.get("/:movieId", getShow);

export default showRouter;

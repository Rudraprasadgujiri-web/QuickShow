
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

// Search movies using TMDB
showRouter.get("/search", searchMovies);

// Now Playing movies in India
showRouter.get("/now-playing", getNowPlayingMovies);

// Upcoming movies in India
showRouter.get("/upcoming", getUpcomingMovies);

// Active scheduled movie shows
showRouter.get("/all", getShows);

/* ==========================================
   ADMIN ROUTES
========================================== */

// Only admins can add shows
showRouter.post("/add", protectAdmin, addShow);

/* ==========================================
   MOVIE DETAILS
========================================== */

// Dynamic route must remain last
showRouter.get("/:movieId", getShow);

export default showRouter;

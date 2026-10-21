
import express from "express";

import {
  getNowPlayingMovies,
  searchMovies,
  addShow,
  getShows,
  getShow,
} from "../controllers/showController.js";

const showRouter = express.Router();

// Get movies currently playing from TMDB
showRouter.get("/now-playing", getNowPlayingMovies);

// Search movies by title using TMDB
// Example: /api/show/search?query=Dangal&page=1
showRouter.get("/search", searchMovies);

// Get movies that have upcoming shows
showRouter.get("/all", getShows);

// Add a new show
showRouter.post("/add", addShow);

// Get movie details and its upcoming showtimes
// Keep this route last
showRouter.get("/:movieId", getShow);


export default showRouter;

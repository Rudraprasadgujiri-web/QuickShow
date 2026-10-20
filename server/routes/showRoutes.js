import express from "express";
import {
  getNowPlayingMovies,
  addShow,
  getShows,
  getShow,
} from "../controllers/showController.js";

const showRouter = express.Router();

// Get movies currently playing from TMDB
showRouter.get("/now-playing", getNowPlayingMovies);

// Get movies that have upcoming shows
showRouter.get("/all", getShows);

// Add a new show
showRouter.post("/add", addShow);

// Get movie details and its upcoming showtimes
showRouter.get("/:movieId", getShow);

export default showRouter;
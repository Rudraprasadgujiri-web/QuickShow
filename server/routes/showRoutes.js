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

showRouter.get("/search", searchMovies);
showRouter.get("/now-playing", getNowPlayingMovies);
showRouter.get("/upcoming", getUpcomingMovies);
showRouter.get("/all", getShows);

showRouter.post("/add", protectAdmin, addShow);

// IMPORTANT: Keep this route last.
showRouter.get("/:movieId", getShow);

export default showRouter;
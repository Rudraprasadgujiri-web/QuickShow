
import express from "express";
import {
  addShow,
  getNowPlayingMovies,
  getShow,
  getShows,
} from "../controllers/showController.js";
import { protectAdmin } from "../middleware/auth.js";

const showRouter = express.Router();

// Specific public routes
showRouter.get("/now-playing", getNowPlayingMovies);
showRouter.get("/all", getShows);

// Admin route
showRouter.post("/add", protectAdmin, addShow);

// Dynamic route — keep it last
showRouter.get("/:movieId", getShow);

export default showRouter;

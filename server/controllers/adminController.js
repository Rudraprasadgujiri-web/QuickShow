import axios from "axios";
import https from "node:https";

import Booking from "../models/Booking.js";
import Movie from "../models/Movie.js";
import Show from "../models/Show.js";
import User from "../models/User.js";

const tmdbClient = axios.create({
  baseURL: "https://api.themoviedb.org/3",
  timeout: 20000,
  httpsAgent: new https.Agent({
    keepAlive: false,
  }),
  headers: {
    Accept: "application/json",
    Connection: "close",
  },
});

// Fetch TMDB data using the server-side access token.
const tmdbGet = async (url) => {
  const token = process.env.TMDB_API_KEY;

  if (!token) {
    throw new Error("TMDB_API_KEY is missing from the server environment.");
  }

  let lastError;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await tmdbClient.get(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
    } catch (error) {
      lastError = error;

      const retryable =
        !error.response &&
        ["ECONNRESET", "ETIMEDOUT", "ECONNABORTED", "EAI_AGAIN"].includes(
          error.code
        );

      if (!retryable || attempt === 3) {
        break;
      }
    }
  }

  throw lastError;
};

// API to check whether the authenticated user is an admin.
// The protectAdmin middleware must validate admin access first.
export const isAdmin = async (req, res) => {
  res.json({ success: true, isAdmin: true });
};

// API to get dashboard data.
export const getDashboardData = async (req, res) => {
  try {
    const bookings = await Booking.find({ isPaid: true });

    const activeShows = await Show.find({
      showDateTime: { $gte: new Date() },
    }).populate("movie");

    const totalUser = await User.countDocuments();

    const dashboardData = {
      totalBookings: bookings.length,
      totalRevenue: bookings.reduce(
        (total, booking) => total + booking.amount,
        0
      ),
      activeShows,
      totalUser,
    };

    res.json({ success: true, dashboardData });
  } catch (error) {
    console.error("Dashboard error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// API to get all upcoming shows.
export const getAllShows = async (req, res) => {
  try {
    const shows = await Show.find({
      showDateTime: { $gte: new Date() },
    })
      .populate("movie")
      .sort({ showDateTime: 1 });

    res.json({ success: true, shows });
  } catch (error) {
    console.error("Get all shows error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// API to get all bookings.
export const getAllBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({})
      .populate("user")
      .populate({
        path: "show",
        populate: { path: "movie" },
      })
      .sort({ createdAt: -1 });

    res.json({ success: true, bookings });
  } catch (error) {
    console.error("Get all bookings error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// GET /api/admin/movies
// Return both listed and removed movies so the admin can restore them.
export const getAllMovies = async (req, res) => {
  try {
    const movies = await Movie.find({}).sort({ title: 1 });

    res.json({
      success: true,
      movies,
    });
  } catch (error) {
    console.error("Get movies error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// POST /api/admin/movies
// Add a movie from TMDB or restore an existing movie.
export const addMovie = async (req, res) => {
  try {
    const movieId = String(req.body.movieId || "").trim();

    if (!/^\d+$/.test(movieId)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid TMDB movie ID.",
      });
    }

    const existingMovie = await Movie.findById(movieId);

    if (existingMovie) {
      existingMovie.isListed = true;
      await existingMovie.save();

      return res.json({
        success: true,
        message: "Movie added or restored successfully.",
        movie: existingMovie,
      });
    }

    const [detailsResponse, creditsResponse] = await Promise.all([
      tmdbGet(`/movie/${movieId}`),
      tmdbGet(`/movie/${movieId}/credits`),
    ]);

    const data = detailsResponse.data;
    const credits = creditsResponse.data;

    const movie = await Movie.create({
      _id: String(data.id),
      title: data.title || data.original_title || "Untitled Movie",
      overview: data.overview || "",
      poster_path: data.poster_path || "",
      backdrop_path: data.backdrop_path || "",
      release_date: data.release_date || "",
      original_language: data.original_language || "",
      tagline: data.tagline || "",
      genres: Array.isArray(data.genres) ? data.genres : [],
      casts: Array.isArray(credits.cast) ? credits.cast : [],
      vote_average: Number(data.vote_average) || 0,
      runtime: Number(data.runtime) || 0,
      isListed: true,
    });

    res.status(201).json({
      success: true,
      message: "Movie added successfully.",
      movie,
    });
  } catch (error) {
    console.error("Add movie error:", error.response?.data || error);

    res.status(error.response?.status === 404 ? 404 : 500).json({
      success: false,
      message:
        error.response?.status === 404
          ? "Movie was not found on TMDB."
          : error.message || "Unable to add movie.",
    });
  }
};

// PATCH /api/admin/movies/:movieId/remove
// Hide a movie without deleting shows or bookings.
export const removeMovie = async (req, res) => {
  try {
    const movieId = String(req.params.movieId || "").trim();

    const movie = await Movie.findById(movieId);

    if (!movie) {
      return res.status(404).json({
        success: false,
        message: "Movie not found.",
      });
    }

    movie.isListed = false;
    await movie.save();

    res.json({
      success: true,
      message: "Movie removed from the customer catalogue.",
    });
  } catch (error) {
    console.error("Remove movie error:", error);

    res.status(500).json({
      success: false,
      message: error.message || "Unable to remove movie.",
    });
  }
};


import axios from "axios";
import https from "node:https";

import Booking from "../models/Booking.js";
import Movie from "../models/Movie.js";
import Show from "../models/Show.js";
import User from "../models/User.js";

// ==========================================
// TMDB API CONFIGURATION
// ==========================================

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

// Fetch TMDB movie details with retries.
const tmdbGet = async (url) => {
  const token = process.env.TMDB_API_KEY;

  if (!token) {
    throw new Error(
      "TMDB_API_KEY is missing from the server environment."
    );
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
        [
          "ECONNRESET",
          "ETIMEDOUT",
          "ECONNABORTED",
          "EAI_AGAIN",
        ].includes(error.code);

      if (!retryable || attempt === 3) {
        break;
      }
    }
  }

  throw lastError;
};

// ==========================================
// 1. CHECK ADMIN
// ==========================================

export const isAdmin = async (req, res) => {
  return res.json({
    success: true,
    isAdmin: true,
  });
};

// ==========================================
// 2. DASHBOARD DATA
// ==========================================

export const getDashboardData = async (req, res) => {
  try {
    const bookings = await Booking.find({
      isPaid: true,
    });

    const activeShows = await Show.find({
      showDateTime: {
        $gte: new Date(),
      },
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

    return res.json({
      success: true,
      dashboardData,
    });
  } catch (error) {
    console.error("Dashboard error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ==========================================
// 3. GET UPCOMING SHOWS
// ==========================================

export const getAllShows = async (req, res) => {
  try {
    const shows = await Show.find({
      showDateTime: {
        $gte: new Date(),
      },
    })
      .populate("movie")
      .sort({ showDateTime: 1 });

    return res.json({
      success: true,
      shows,
    });
  } catch (error) {
    console.error("Get all shows error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ==========================================
// 4. GET ALL BOOKINGS
// ==========================================

export const getAllBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({})
      .populate("user")
      .populate({
        path: "show",
        populate: {
          path: "movie",
        },
      })
      .sort({ createdAt: -1 });

    return res.json({
      success: true,
      bookings,
    });
  } catch (error) {
    console.error("Get all bookings error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
const archiveExpiredMovies = async () => {
  const now = new Date();

  const movieIdsWithShows = await Show.distinct("movie");

  const movieIdsWithUpcomingShows = await Show.distinct(
    "movie",
    {
      showDateTime: { $gte: now },
    }
  );

  const expiredMovieIds = movieIdsWithShows.filter(
    (id) =>
      !movieIdsWithUpcomingShows.some(
        (activeId) => String(activeId) === String(id)
      )
  );

  if (expiredMovieIds.length > 0) {
    await Movie.updateMany(
      {
        _id: { $in: expiredMovieIds },
        isArchived: { $ne: true },
      },
      {
        $set: {
          isArchived: true,
          isListed: false,
        },
      }
    );
  }
};
// ==========================================
// 5. GET ALL MOVIES
// ==========================================

// GET /api/admin/movies
// Includes both listed and hidden movies.

export const getAllMovies = async (req, res) => {
  try {
    await archiveExpiredMovies();

    const movies = await Movie.find({
      isArchived: { $ne: true },
    }).sort({ title: 1 });

    return res.json({
      success: true,
      movies,
    });
  } catch (error) {
    console.error("Get movies error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
// ==========================================
// 6. ADD OR RESTORE MOVIE
// ==========================================

// POST /api/admin/movies

export const addMovie = async (req, res) => {
  try {
    const movieId = String(
      req.body?.movieId || ""
    ).trim();

    if (!/^\d+$/.test(movieId)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid TMDB movie ID.",
      });
    }

    const existingMovie = await Movie.findById(movieId);

    if (existingMovie) {
  existingMovie.isListed = true;
  existingMovie.isArchived = false;
      await existingMovie.save();

      return res.json({
        success: true,
        message: "Movie added or restored successfully.",
        movie: existingMovie,
      });
    }

    const [detailsResponse, creditsResponse] =
      await Promise.all([
        tmdbGet(`/movie/${movieId}`),
        tmdbGet(`/movie/${movieId}/credits`),
      ]);

    const data = detailsResponse.data;
    const credits = creditsResponse.data;

    const movie = await Movie.create({
      _id: String(data.id),

      title:
        data.title ||
        data.original_title ||
        "Untitled Movie",

      overview: data.overview || "",
      poster_path: data.poster_path || "",
      backdrop_path: data.backdrop_path || "",
      release_date: data.release_date || "",
      original_language: data.original_language || "",
      tagline: data.tagline || "",

      genres: Array.isArray(data.genres)
        ? data.genres
        : [],

      casts: Array.isArray(credits.cast)
        ? credits.cast
        : [],

      vote_average: Number(data.vote_average) || 0,
      vote_count: Number(data.vote_count) || 0,
      runtime: Number(data.runtime) || 0,

      isListed: true,
    });

    return res.status(201).json({
      success: true,
      message: "Movie added successfully.",
      movie,
    });
  } catch (error) {
    console.error(
      "Add movie error:",
      error.response?.data || error
    );

    return res
      .status(error.response?.status === 404 ? 404 : 500)
      .json({
        success: false,
        message:
          error.response?.status === 404
            ? "Movie was not found on TMDB."
            : error.message || "Unable to add movie.",
      });
  }
};

// ==========================================
// 7. HIDE MOVIE
// ==========================================

// PATCH /api/admin/movies/:movieId/remove
// Keep movie, shows and bookings in MongoDB.

export const removeMovie = async (req, res) => {
  try {
    const movieId = String(
      req.params.movieId || ""
    ).trim();

    if (!/^\d+$/.test(movieId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid movie ID.",
      });
    }

    const movie = await Movie.findById(movieId);

    if (!movie) {
      return res.status(404).json({
        success: false,
        message: "Movie not found.",
      });
    }

    movie.isListed = false;
    await movie.save();

    return res.json({
      success: true,
      message: "Movie removed from the customer catalogue.",
    });
  } catch (error) {
    console.error("Remove movie error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Unable to remove movie.",
    });
  }
};

// ==========================================
// 8. PERMANENTLY DELETE MOVIE
// ==========================================

// DELETE /api/admin/movies/:movieId/permanent
//
// Deletes a movie if:
// - It has no shows, OR
// - All its shows have expired and have no bookings.
//
// Blocks deletion if:
// - Any show is upcoming or has an invalid date.
// - Any booking references an associated show.
//
// A MongoDB transaction keeps show and movie
// deletion together, avoiding partial deletion.


export const deleteMoviePermanently = async (req, res) => {
  const movieId = String(req.params.movieId || "").trim();

  if (!/^\d+$/.test(movieId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid movie ID.",
    });
  }

  const session = await Movie.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      const movie = await Movie.findById(movieId)
        .session(session);

      if (!movie) {
        const error = new Error("Movie not found.");
        error.statusCode = 404;
        throw error;
      }

      const now = new Date();

      const shows = await Show.find({
        movie: movieId,
      })
        .select("_id showDateTime")
        .session(session)
        .lean();

      const hasUpcomingShows = shows.some((show) => {
        const date = new Date(show.showDateTime);

        return (
          !show.showDateTime ||
          Number.isNaN(date.getTime()) ||
          date >= now
        );
      });

      if (hasUpcomingShows) {
        const error = new Error(
          "This movie has upcoming shows and cannot be deleted yet."
        );
        error.statusCode = 409;
        throw error;
      }

      const showIds = shows.map((show) => show._id);

      const hasBookings =
        showIds.length > 0 &&
        Boolean(
          await Booking.exists({
            show: { $in: showIds },
          }).session(session)
        );

      if (hasBookings) {
        // Preserve movie and show documents for
        // existing booking and QR ticket history.
        movie.isListed = false;
        await movie.save({ session });

        result = {
          success: true,
          archived: true,
          message:
            "Expired movie hidden to preserve booking records.",
        };

        return;
      }

      // No booking history: remove expired shows.
      const deletedShows = await Show.deleteMany({
        movie: movieId,
        showDateTime: { $lt: now },
      }).session(session);

      // Permanently delete the movie.
      await Movie.deleteOne({
        _id: movieId,
      }).session(session);

      result = {
        success: true,
        archived: false,
        deletedShows: deletedShows.deletedCount,
        message: `"${movie.title}" permanently deleted.`,
      };
    });

    return res.json(result);
  } catch (error) {
    console.error("Delete movie error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message:
        error.statusCode
          ? error.message
          : "Unable to delete movie.",
    });
  } finally {
    await session.endSession();
  }
};


import axios from "axios";
import https from "node:https";

import Booking from "../models/Booking.js";
import Movie from "../models/Movie.js";
import Show from "../models/Show.js";
import User from "../models/User.js";

/* ==================== TMDB CONFIG ==================== */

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

const tmdbGet = async (url) => {
  const token = process.env.TMDB_API_KEY?.trim();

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

/* ==================== CHECK ADMIN ==================== */

export const isAdmin = async (req, res) => {
  return res.json({
    success: true,
    isAdmin: true,
  });
};

/* ==================== DASHBOARD ==================== */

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
        (total, booking) =>
          total + Number(booking.amount || 0),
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

/* ==================== GET UPCOMING SHOWS ==================== */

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

/* ==================== GET ALL BOOKINGS ==================== */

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

/* ==================== GET ALL MOVIES ==================== */

// GET /api/admin/movies
//
// IMPORTANT:
// Return all saved movies, including archived movies.
//
// ManageMovies.jsx separates them into:
// - Listed Movies
// - Hidden Movies
//
// Do not automatically archive movies when
// their scheduled shows expire.

export const getAllMovies = async (req, res) => {
  try {
    const movies = await Movie.find({})
      .sort({ title: 1 });

    return res.status(200).json({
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

/* ==================== ADD OR RESTORE MOVIE ==================== */

// POST /api/admin/movies
//
// Existing movie:
// Restore it to the visible catalogue.
//
// New movie:
// Fetch details from TMDB and save it.

export const addMovie = async (req, res) => {
  try {
    const movieId = String(
      req.body?.movieId || ""
    ).trim();

    if (!/^\d+$/.test(movieId)) {
      return res.status(400).json({
        success: false,
        message:
          "Please provide a valid TMDB movie ID.",
      });
    }

    const existingMovie = await Movie.findById(
      movieId
    );

    if (existingMovie) {
      existingMovie.isListed = true;
      existingMovie.isArchived = false;

      await existingMovie.save();

      return res.status(200).json({
        success: true,
        message:
          "Movie added or restored successfully.",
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
      tmdbId: Number(data.id),
      title:
        data.title ||
        data.original_title ||
        "Untitled Movie",
      overview: data.overview || "",
      poster_path: data.poster_path || "",
      backdrop_path: data.backdrop_path || "",
      release_date: data.release_date || "",
      original_language:
        data.original_language || "",
      tagline: data.tagline || "",
      genres: Array.isArray(data.genres)
        ? data.genres
        : [],
      casts: Array.isArray(credits.cast)
        ? credits.cast
        : [],
      vote_average:
        Number(data.vote_average) || 0,
      vote_count:
        Number(data.vote_count) || 0,
      runtime: Number(data.runtime) || 0,
      isListed: true,
      isArchived: false,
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
      .status(
        error.response?.status === 404
          ? 404
          : 500
      )
      .json({
        success: false,
        message:
          error.response?.status === 404
            ? "Movie was not found on TMDB."
            : error.message ||
              "Unable to add movie.",
      });
  }
};

/* ==================== HIDE MOVIE ==================== */

// PATCH /api/admin/movies/:movieId/remove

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

    const movie = await Movie.findById(
      movieId
    );

    if (!movie) {
      return res.status(404).json({
        success: false,
        message: "Movie not found.",
      });
    }

    movie.isListed = false;

    await movie.save();

    return res.status(200).json({
      success: true,
      message:
        "Movie removed from the customer catalogue.",
    });
  } catch (error) {
    console.error("Remove movie error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message ||
        "Unable to remove movie.",
    });
  }
};

/* ==================== PERMANENT DELETE ==================== */

// DELETE /api/admin/movies/:movieId/permanent
//
// Protect future shows and existing booking records.

export const deleteMoviePermanently = async (
  req,
  res
) => {
  const movieId = String(
    req.params.movieId || ""
  ).trim();

  if (!/^\d+$/.test(movieId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid movie ID.",
    });
  }

  let session;

  try {
    session = await Movie.startSession();

    let result;

    await session.withTransaction(async () => {
      const movie = await Movie.findById(
        movieId
      ).session(session);

      if (!movie) {
        const error = new Error(
          "Movie not found."
        );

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

      const upcomingShows = shows.filter(
        (show) => {
          const timestamp = new Date(
            show.showDateTime
          ).getTime();

          return (
            !show.showDateTime ||
            !Number.isFinite(timestamp) ||
            timestamp >= now.getTime()
          );
        }
      );

      if (upcomingShows.length > 0) {
        const error = new Error(
          `Cannot permanently delete "${movie.title}": ` +
            `${upcomingShows.length} upcoming or undated show(s) still exist. ` +
            "Use Hide Movie to remove it from the customer catalogue " +
            "without affecting shows or bookings."
        );

        error.statusCode = 409;
        error.reason = "ACTIVE_SHOWS";
        error.conflictCount =
          upcomingShows.length;

        throw error;
      }

      const showIds = shows.map(
        (show) => show._id
      );

      const bookingExists =
        showIds.length > 0
          ? await Booking.exists({
              show: {
                $in: showIds,
              },
            }).session(session)
          : null;

      if (bookingExists) {
        movie.isListed = false;
        movie.isArchived = true;

        await movie.save({
          session,
        });

        result = {
          success: true,
          archived: true,
          message:
            `"${movie.title}" was archived rather than deleted ` +
            "because booking records must be preserved.",
        };

        return;
      }

      const deletedShows =
        await Show.deleteMany({
          movie: movieId,
        }).session(session);

      const deletedMovie =
        await Movie.deleteOne({
          _id: movieId,
        }).session(session);

      if (
        deletedMovie.deletedCount !== 1
      ) {
        throw new Error(
          "Movie deletion did not complete."
        );
      }

      result = {
        success: true,
        archived: false,
        deletedShows:
          deletedShows.deletedCount,
        message:
          `"${movie.title}" permanently deleted.`,
      };
    });

    return res.json(result);
  } catch (error) {
    console.error(
      "Delete movie error:",
      error
    );

    return res
      .status(
        error.statusCode || 500
      )
      .json({
        success: false,
        message: error.statusCode
          ? error.message
          : "Unable to delete movie. Check server logs and MongoDB transaction support.",
        ...(error.reason
          ? {
              reason: error.reason,
            }
          : {}),
        ...(error.conflictCount !== undefined
          ? {
              conflictCount:
                error.conflictCount,
            }
          : {}),
      });
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};


import mongoose from "mongoose";
import Movie from "../models/Movie.js";
import Show from "../models/Show.js";
import { inngest } from "../inngest/index.js";

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1500;
const REQUEST_TIMEOUT_MS = 15000;

/**
 * Request data from TMDB using native fetch.
 */
const tmdbGet = async (path, config = {}) => {
  const token = process.env.TMDB_API_KEY?.trim();

  if (!token) {
    throw new Error(
      "TMDB_API_KEY is missing from the server environment."
    );
  }

  const url = new URL(
    `${TMDB_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`
  );

  for (const [key, value] of Object.entries(config.params || {})) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }

  let lastError;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const error = new Error(
          data.status_message ||
            `TMDB request failed with HTTP ${response.status}.`
        );

        error.status = response.status;
        error.details = data;
        throw error;
      }

      return { data };
    } catch (error) {
      lastError = error;

      console.error("TMDB request error:", {
        url: url.toString(),
        attempt: `${attempt}/${MAX_RETRIES}`,
        message: error.message,
        causeCode: error.cause?.code,
        status: error.status ?? null,
      });

      const retryable =
        !error.status ||
        error.status === 429 ||
        error.status >= 500;

      if (!retryable || attempt === MAX_RETRIES) {
        break;
      }

      const delay = RETRY_DELAY_MS * attempt;

      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError || new Error("TMDB request failed.");
};

/**
 * Send a consistent API error response.
 */
const sendError = (res, message, error) => {
  console.error(message, {
    message: error?.message,
    code: error?.code,
    causeCode: error?.cause?.code,
    status: error?.status,
  });

  let status = 500;

  if (error?.status === 404) {
    status = 404;
  } else if (error?.status === 429) {
    status = 503;
  } else if (error?.status && error.status >= 400 && error.status < 500) {
    status = error.status;
  } else if (
    error?.name === "CastError" ||
    error?.name === "ValidationError"
  ) {
    status = 400;
  }

  return res.status(status).json({
    success: false,
    message,
    ...(process.env.NODE_ENV === "development" && {
      details: error?.message,
    }),
  });
};

/**
 * Map TMDB movie details to the Movie schema.
 */
const mapMovieDetails = (details, extra = {}) => ({
  _id: details.id,
  title: details.title,
  overview: details.overview,
  poster_path: details.poster_path,
  backdrop_path: details.backdrop_path,
  genres: details.genres || [],
  release_date: details.release_date,
  original_language: details.original_language,
  runtime: details.runtime,
  vote_average: details.vote_average,
  ...extra,
});

/**
 * Fetch a TMDB movie and save it if it doesn't exist.
 */
const getOrCreateTmdbMovie = async (tmdbId) => {
  const response = await tmdbGet(`/movie/${tmdbId}`, {
    params: { language: "en-US" },
  });

  const details = response.data;

  let movie = await Movie.findById(details.id);

  if (!movie) {
    movie = await Movie.create(mapMovieDetails(details));
  }

  return movie;
};

/**
 * GET /api/show/now-playing
 */
export const getNowPlayingMovies = async (req, res) => {
  try {
    const allMovies = [];
    const seenIds = new Set();

    for (let page = 1; page <= 3; page++) {
      const response = await tmdbGet("/movie/now_playing", {
        params: {
          language: "en-US",
          region: "IN",
          page,
        },
      });

      const data = response.data;

      for (const movie of data.results || []) {
        if (!seenIds.has(movie.id)) {
          seenIds.add(movie.id);
          allMovies.push(movie);
        }
      }

      if (page >= (data.total_pages || 1)) {
        break;
      }
    }

    return res.status(200).json({
      success: true,
      count: allMovies.length,
      movies: allMovies,
    });
  } catch (error) {
    return sendError(
      res,
      "Failed to fetch now-playing movies.",
      error
    );
  }
};

/**
 * POST /api/show/add
 *
 * Supports showtime entries in these formats:
 * { date: "2026-10-20", time: ["18:00", "21:00"] }
 * { dateTime: "2026-10-20", time: ["18:00"] }
 * { showDateTime: "2026-10-20", time: ["18:00"] }
 *
 * The frontend's current { date, time } format is supported.
 */
export const addShow = async (req, res) => {
  try {
    const {
      movieId,
      showsInput,
      showPrice,
      city,
      theatre,
      language,
    } = req.body || {};

    // Validate required fields.
    if (
      movieId === undefined ||
      movieId === null ||
      !/^\d+$/.test(String(movieId)) ||
      !Array.isArray(showsInput) ||
      showsInput.length === 0 ||
      showPrice === undefined ||
      showPrice === null ||
      city?.trim() === "" ||
      typeof city !== "string" ||
      theatre?.trim() === "" ||
      typeof theatre !== "string" ||
      language?.trim() === "" ||
      typeof language !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Please provide a valid movieId, showtimes, showPrice, city, theatre, and language.",
      });
    }

    const price = Number(showPrice);

    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({
        success: false,
        message: "showPrice must be a valid non-negative number.",
      });
    }

    // Accept a valid TMDB movie ID and find/create the movie.
    const movie = await getOrCreateTmdbMovie(String(movieId));

    const showDocuments = [];

    for (const item of showsInput) {
      if (!item || typeof item !== "object") {
        return res.status(400).json({
          success: false,
          message: "Each showtime entry must be an object.",
        });
      }

      // IMPORTANT: Frontend sends `date`, not just showDateTime/dateTime.
      const date =
        item.date ||
        item.showDateTime ||
        item.dateTime;

      // Frontend sends `time` as an array of selected times.
      const times = Array.isArray(item.time)
        ? item.time
        : Array.isArray(item.times)
          ? item.times
          : [];

      if (
        typeof date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        times.length === 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Each showtime entry must contain a valid date and a non-empty time array.",
          received: {
            date: date ?? null,
            time: item.time ?? item.times ?? null,
          },
        });
      }

      // Reject impossible calendar dates such as 2026-02-31.
      const [year, month, day] = date.split("-").map(Number);
      const calendarDate = new Date(Date.UTC(year, month - 1, day));

      if (
        calendarDate.getUTCFullYear() !== year ||
        calendarDate.getUTCMonth() !== month - 1 ||
        calendarDate.getUTCDate() !== day
      ) {
        return res.status(400).json({
          success: false,
          message: `Invalid calendar date: ${date}`,
        });
      }

      for (const time of times) {
        if (
          typeof time !== "string" ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
        ) {
          return res.status(400).json({
            success: false,
            message: `Invalid showtime: ${time}`,
          });
        }

        // Build a local date/time string.
        const showDateTime = new Date(`${date}T${time}:00`);

        if (Number.isNaN(showDateTime.getTime())) {
          return res.status(400).json({
            success: false,
            message: `Invalid show date or time: ${date} ${time}`,
          });
        }

        // Don't allow new shows to be scheduled in the past.
        if (showDateTime <= new Date()) {
          return res.status(400).json({
            success: false,
            message: `Show date and time must be in the future: ${date} ${time}`,
          });
        }

        showDocuments.push({
          movie: movie._id,
          showDateTime,
          showPrice: price,
          city: city.trim(),
          theatre: theatre.trim(),
          language: language.trim(),
          occupiedSeats: {},
          seatLocks: [],
        });
      }
    }

    if (showDocuments.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid showtimes were provided.",
      });
    }

    // Save all selected showtimes.
    const createdShows = await Show.insertMany(showDocuments);

    // Notify Inngest. A notification failure shouldn't undo saved shows.
    try {
      await inngest.send({
        name: "app/show.added",
        data: {
          showIds: createdShows.map((show) =>
            show._id.toString()
          ),
        },
      });
    } catch (error) {
      console.error(
        "Inngest notification failed:",
        error.message
      );
    }

    return res.status(201).json({
      success: true,
      message: "Shows added successfully.",
      count: createdShows.length,
      shows: createdShows,
    });
  } catch (error) {
    return sendError(res, "Failed to add shows.", error);
  }
};

/**
 * GET /api/show/all
 * Return upcoming shows and their unique movies.
 */
export const getShows = async (req, res) => {
  try {
    const shows = await Show.find({
      showDateTime: { $gte: new Date() },
    })
      .populate("movie")
      .sort({ showDateTime: 1 });

    const uniqueMovies = new Map();

    for (const show of shows) {
      if (show.movie) {
        uniqueMovies.set(
          show.movie._id.toString(),
          show.movie
        );
      }
    }

    return res.status(200).json({
      success: true,
      shows,
      movies: Array.from(uniqueMovies.values()),
    });
  } catch (error) {
    return sendError(res, "Failed to fetch shows.", error);
  }
};

/**
 * GET /api/show/:id
 * Supports MongoDB ObjectIds and numeric TMDB IDs.
 */
export const getShow = async (req, res) => {
  try {
    const { id } = req.params;

    if (
      !id ||
      id === "undefined" ||
      id === "null" ||
      (!/^\d+$/.test(id) && !mongoose.isValidObjectId(id))
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid movie ID is required.",
      });
    }

    let movie = null;

    if (mongoose.isValidObjectId(id)) {
      movie = await Movie.findById(id);
    }

    if (!movie && /^\d+$/.test(id)) {
      movie = await getOrCreateTmdbMovie(id);
    }

    if (!movie) {
      return res.status(404).json({
        success: false,
        message: "Movie not found.",
      });
    }

    const shows = await Show.find({
      movie: movie._id,
      showDateTime: { $gte: new Date() },
    }).sort({ showDateTime: 1 });

    let trailer = null;
    let cast = [];

    const tmdbId = /^\d+$/.test(id)
      ? id
      : String(movie._id);

    if (/^\d+$/.test(tmdbId)) {
      try {
        const [videosResponse, creditsResponse] =
          await Promise.all([
            tmdbGet(`/movie/${tmdbId}/videos`, {
              params: { language: "en-US" },
            }),
            tmdbGet(`/movie/${tmdbId}/credits`, {
              params: { language: "en-US" },
            }),
          ]);

        const videos = videosResponse.data.results || [];

        trailer =
          videos.find(
            (video) =>
              video.site === "YouTube" &&
              video.type === "Trailer" &&
              video.official
          ) ||
          videos.find(
            (video) =>
              video.site === "YouTube" &&
              video.type === "Trailer"
          ) ||
          null;

        cast = (creditsResponse.data.cast || [])
          .slice(0, 12)
          .map((person) => ({
            id: person.id,
            name: person.name,
            profile_path: person.profile_path,
          }));
      } catch (error) {
        console.warn(
          "Could not load trailer or cast:",
          error.message
        );
      }
    }

    return res.status(200).json({
      success: true,
      movie: {
        ...movie.toObject(),
        cast,
      },
      shows,
      dateTime: shows,
      trailer: trailer
        ? {
            key: trailer.key,
            name: trailer.name,
          }
        : null,
    });
  } catch (error) {
    return sendError(
      res,
      "Failed to fetch show details.",
      error
    );
  }
};

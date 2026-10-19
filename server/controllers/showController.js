
import Movie from "../models/Movie.js";
import Show from "../models/Show.js";
import { inngest } from "../inngest/index.js";

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1500;
const REQUEST_TIMEOUT_MS = 15000;

/**
 * Request data from TMDB using native fetch.
 * Returns { data } to preserve existing controller usage.
 */
const tmdbGet = async (path, config = {}) => {
  const token = process.env.TMDB_API_KEY?.trim();

  if (!token) {
    throw new Error("TMDB_API_KEY is missing from the server .env file.");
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

      const retryable =
        !error.status ||
        error.status === 429 ||
        error.status >= 500;

      if (!retryable || attempt === MAX_RETRIES) {
        break;
      }

      const delay = RETRY_DELAY_MS * attempt;

      console.warn(
        `TMDB request failed: ${path}. ` +
          `Attempt ${attempt}/${MAX_RETRIES}. ` +
          `Retrying in ${delay}ms. Error: ${error.message}`
      );

      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError || new Error("TMDB request failed.");
};

/**
 * Send a consistent error response.
 */
const sendError = (res, message, error) => {
  console.error(message, {
    message: error?.message,
    code: error?.code,
    status: error?.status,
  });

  let status = 502;

  if (error?.status === 404) {
    status = 404;
  } else if (error?.status === 429) {
    status = 503;
  } else if (error?.status === 401 || error?.status === 403) {
    status = 502;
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
 * GET /api/show/now-playing
 * Fetch now-playing movies from TMDB in India.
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
      const movies = data.results || [];

      for (const movie of movies) {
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
 * Expected body:
 * {
 *   movieId,
 *   showsInput,
 *   showPrice,
 *   city,
 *   theatre,
 *   language
 * }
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
    } = req.body;

    if (
      movieId === undefined ||
      movieId === null ||
      String(movieId).trim() === "" ||
      String(movieId) === "undefined" ||
      String(movieId) === "null" ||
      !Array.isArray(showsInput) ||
      showsInput.length === 0 ||
      showPrice === undefined ||
      !city?.trim() ||
      !theatre?.trim() ||
      !language?.trim()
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

    let movie = await Movie.findById(movieId);

    // If the movie is not in MongoDB, fetch it from TMDB.
    if (!movie) {
      const tmdbResponse = await tmdbGet(`/movie/${movieId}`, {
        params: {
          language: "en-US",
        },
      });

      const details = tmdbResponse.data;
      let credits = {};

      try {
        const creditsResponse = await tmdbGet(
          `/movie/${movieId}/credits`,
          {
            params: {
              language: "en-US",
            },
          }
        );

        credits = creditsResponse.data;
      } catch (error) {
        console.warn(
          "Could not retrieve movie credits:",
          error.message
        );
      }

      movie = await Movie.create({
        _id: movieId,
        title: details.title,
        overview: details.overview,
        poster_path: details.poster_path,
        backdrop_path: details.backdrop_path,
        genres: details.genres || [],
        release_date: details.release_date,
        original_language: details.original_language,
        runtime: details.runtime,
        vote_average: details.vote_average,
        cast: (credits.cast || []).slice(0, 10),
        director: (credits.crew || []).find(
          (member) => member.job === "Director"
        ),
      });
    }

    const showDocuments = [];

    for (const item of showsInput) {
      const dateTime = item.showDateTime || item.dateTime;

      if (
        !dateTime ||
        !Array.isArray(item.time) ||
        item.time.length === 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Each showtime entry must contain a date and a non-empty time array.",
        });
      }

      for (const time of item.time) {
        const showDateTime = new Date(`${dateTime}T${time}`);

        if (
          !time ||
          Number.isNaN(showDateTime.getTime())
        ) {
          return res.status(400).json({
            success: false,
            message: `Invalid show date or time: ${dateTime} ${time}`,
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

    const createdShows = await Show.insertMany(showDocuments);

    // Notify Inngest after the shows are saved.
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
 * Retrieve upcoming shows and their unique movies.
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
 * Retrieve movie details and upcoming showtimes.
 */
export const getShow = async (req, res) => {
  try {
    const { id } = req.params;

    if (
      !id ||
      id === "undefined" ||
      id === "null"
    ) {
      return res.status(400).json({
        success: false,
        message: "A valid movie ID is required.",
      });
    }

    let movie = await Movie.findById(id);

    // If the movie is not stored locally, fetch it from TMDB.
    if (!movie) {
      const response = await tmdbGet(`/movie/${id}`, {
        params: {
          language: "en-US",
        },
      });

      const details = response.data;

      movie = await Movie.create({
        _id: id,
        title: details.title,
        overview: details.overview,
        poster_path: details.poster_path,
        backdrop_path: details.backdrop_path,
        genres: details.genres || [],
        release_date: details.release_date,
        original_language: details.original_language,
        runtime: details.runtime,
        vote_average: details.vote_average,
      });
    }

    const shows = await Show.find({
      movie: movie._id,
      showDateTime: { $gte: new Date() },
    }).sort({ showDateTime: 1 });

    return res.status(200).json({
      success: true,
      movie,
      shows,
    });
  } catch (error) {
    return sendError(
      res,
      "Failed to fetch show details.",
      error
    );
  }
};

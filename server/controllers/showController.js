
import https from "node:https";
import axios from "axios";

import Movie from "../models/Movie.js";
import Show from "../models/Show.js";
import { inngest } from "../inngest/index.js";

// ============================================
// TMDB API CONFIGURATION
// ============================================

const tmdb = axios.create({
  baseURL: "https://api.themoviedb.org/3",
  timeout: 15000,
  httpsAgent: new https.Agent({
    keepAlive: false,
    minVersion: "TLSv1.2",
  }),
  headers: {
    accept: "application/json",
    Connection: "close",
  },
});

// ============================================
// RETRY TEMPORARY TMDB NETWORK ERRORS
// ============================================

const sleep = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

const tmdbGet = async (url, config = {}) => {
  const token = process.env.TMDB_API_KEY;

  if (!token) {
    const error = new Error("TMDB_API_KEY is missing.");
    error.code = "TMDB_API_KEY_MISSING";
    throw error;
  }

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await tmdb.get(url, {
        ...config,
        timeout: 30000,
        headers: {
          ...config.headers,
          Authorization: `Bearer ${token}`,
          Connection: "close",
        },
      });
    } catch (error) {
      const retryable =
        [
          "ECONNRESET",
          "ETIMEDOUT",
          "ECONNABORTED",
          "EAI_AGAIN",
          "EPIPE",
        ].includes(error.code) ||
        [429, 500, 502, 503, 504].includes(
          error.response?.status
        );

      if (!retryable || attempt === 4) {
        throw error;
      }

      const delay = attempt * 2000;

      console.warn(
        `TMDB request failed: ${url}. ` +
          `Attempt ${attempt}/4. Retrying in ${delay}ms.`
      );

      await sleep(delay);
    }
  }
};

// ============================================
// COMMON ERROR HANDLER
// ============================================

const sendError = (res, error, fallbackMessage) => {
  console.error(fallbackMessage, {
    message: error.message,
    code: error.code,
    status: error.response?.status,
    url: error.config?.url,
    details: error.response?.data,
  });

  if (error.code === "TMDB_API_KEY_MISSING") {
    return res.status(500).json({
      success: false,
      message:
        "TMDB API token is missing from the server environment.",
    });
  }

  return res.status(error.response?.status || 500).json({
    success: false,
    message:
      error.response?.data?.status_message ||
      error.response?.data?.message ||
      fallbackMessage,
  });
};

// ============================================
// GET NOW-PLAYING MOVIES
// ============================================

export const getNowPlayingMovies = async (req, res) => {
  try {
    const movies = [];

    for (let page = 1; page <= 3; page++) {
      const response = await tmdbGet("/movie/now_playing", {
        params: { page },
      });

      movies.push(...response.data.results);
    }

    return res.json({
      success: true,
      count: movies.length,
      movies,
    });
  } catch (error) {
    return sendError(
      res,
      error,
      "Failed to fetch now-playing movies."
    );
  }
};

// ============================================
// ADD A NEW SHOW
// ============================================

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
      movieId == null ||
      String(movieId).trim() === "" ||
      !Array.isArray(showsInput) ||
      showsInput.length === 0 ||
      showPrice == null ||
      !Number.isFinite(Number(showPrice)) ||
      Number(showPrice) <= 0 ||
      typeof city !== "string" ||
      !city.trim() ||
      typeof theatre !== "string" ||
      !theatre.trim() ||
      typeof language !== "string" ||
      !language.trim()
    ) {
      return res.status(400).json({
        success: false,
        message:
          "A movie, show timings, positive ticket price, city, theatre, and language are required.",
      });
    }

    for (const show of showsInput) {
      if (
        !show.date ||
        !Array.isArray(show.times) ||
        show.times.length === 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Each selected date must have at least one showtime.",
        });
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(show.date)) {
        return res.status(400).json({
          success: false,
          message: `Invalid date: ${show.date}`,
        });
      }

      for (const time of show.times) {
        if (
          typeof time !== "string" ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
        ) {
          return res.status(400).json({
            success: false,
            message: `Invalid showtime: ${time}`,
          });
        }
      }
    }

    console.log("Add show: finding movie", movieId);

    const normalizedMovieId = String(movieId).trim();

    let movie = await Movie.findById(normalizedMovieId);

    // Restore an existing movie if it was previously unlisted.
    if (movie && movie.isListed === false) {
      movie.isListed = true;
      await movie.save();
    }

    // Fetch and store movie details if not in MongoDB.
    if (!movie) {
      if (!process.env.TMDB_API_KEY) {
        return res.status(500).json({
          success: false,
          message:
            "TMDB API token is missing from the server environment.",
        });
      }

      console.log(
        "Add show: fetching movie details from TMDB"
      );

      const [detailsResponse, creditsResponse] =
        await Promise.all([
          tmdbGet(`/movie/${normalizedMovieId}`),
          tmdbGet(`/movie/${normalizedMovieId}/credits`),
        ]);

      const data = detailsResponse.data;

      movie = await Movie.create({
        _id: String(data.id),
        title: data.title || data.original_title || "Untitled Movie",
        overview: data.overview || "",
        poster_path: data.poster_path || "",
        backdrop_path: data.backdrop_path || "",
        genres: data.genres || [],
        casts: creditsResponse.data.cast || [],
        release_date: data.release_date || "",
        original_language: data.original_language || "",
        tagline: data.tagline || "",
        vote_average: Number(data.vote_average) || 0,
        runtime: Number(data.runtime) || 0,
        isListed: true,
      });
    }

    const now = new Date();
    const showsToCreate = [];

    for (const show of showsInput) {
      for (const time of show.times) {
        const showDateTime = new Date(
          `${show.date}T${time}:00`
        );

        if (
          Number.isNaN(showDateTime.getTime()) ||
          showDateTime.toISOString().slice(0, 10) !==
            show.date
        ) {
          return res.status(400).json({
            success: false,
            message:
              `Invalid date or time: ${show.date} ${time}`,
          });
        }

        if (showDateTime <= now) {
          return res.status(400).json({
            success: false,
            message:
              `Showtime must be in the future: ${show.date} ${time}`,
          });
        }

        showsToCreate.push({
          movie: movie._id,
          showDateTime,
          showPrice: Number(showPrice),
          city: city.trim(),
          theatre: theatre.trim(),
          language: language.trim(),
          occupiedSeats: {},
          seatLocks: [],
        });
      }
    }

    if (showsToCreate.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please select at least one showtime.",
      });
    }

    console.log("Add show: saving shows to MongoDB");

    const savedShows = await Show.insertMany(showsToCreate);

    console.log(
      `Add show: saved ${savedShows.length} show(s)`
    );

    // Keep the shows saved even if the notification fails.
    try {
      console.log("Add show: sending Inngest event");

      await inngest.send({
        name: "app/show.added",
        data: {
          movieTitle: movie.title,
        },
      });

      console.log("Add show: Inngest event sent");
    } catch (inngestError) {
      console.error(
        "Inngest event failed after shows were saved:",
        {
          message: inngestError.message,
          code: inngestError.code,
          status: inngestError.status,
        }
      );
    }

    return res.status(201).json({
      success: true,
      message: "Shows added successfully.",
      count: savedShows.length,
    });
  } catch (error) {
    return sendError(
      res,
      error,
      "Unable to add show."
    );
  }
};

// ============================================
// GET CUSTOMER MOVIES WITH UPCOMING SHOWS
// ============================================

export const getShows = async (req, res) => {
  try {
    const shows = await Show.find({
      showDateTime: { $gte: new Date() },
    })
      .populate("movie")
      .sort({ showDateTime: 1 });

    const uniqueMovies = new Map();

    shows.forEach((show) => {
      // Treat old records without isListed as listed.
      // Hide movies explicitly removed by the admin.
      if (
        show.movie &&
        show.movie.isListed !== false
      ) {
        uniqueMovies.set(
          String(show.movie._id),
          show.movie
        );
      }
    });

    return res.json({
      success: true,
      shows: Array.from(uniqueMovies.values()),
    });
  } catch (error) {
    return sendError(
      res,
      error,
      "Unable to fetch shows."
    );
  }
};

// ============================================
// GET MOVIE DETAILS, SHOWTIMES AND TRAILER
// ============================================

export const getShow = async (req, res) => {
  try {
    const { movieId } = req.params;

    let movie = await Movie.findById(movieId);

    // Do not serve a removed movie's details through
    // the customer-facing movie details endpoint.
    if (movie && movie.isListed === false) {
      return res.status(404).json({
        success: false,
        message: "This movie is no longer available.",
      });
    }

    if (!movie) {
      if (!process.env.TMDB_API_KEY) {
        return res.status(500).json({
          success: false,
          message:
            "TMDB API token is missing from the server environment.",
        });
      }

      try {
        const [detailsResponse, creditsResponse] =
          await Promise.all([
            tmdbGet(`/movie/${movieId}`),
            tmdbGet(`/movie/${movieId}/credits`),
          ]);

        const data = detailsResponse.data;

        movie = {
          _id: String(data.id),
          title: data.title || data.original_title || "Untitled Movie",
          overview: data.overview || "",
          poster_path: data.poster_path || "",
          backdrop_path: data.backdrop_path || "",
          genres: data.genres || [],
          casts: creditsResponse.data.cast || [],
          release_date: data.release_date || "",
          original_language: data.original_language || "",
          tagline: data.tagline || "",
          vote_average: Number(data.vote_average) || 0,
          runtime: Number(data.runtime) || 0,
        };
      } catch (tmdbError) {
        console.error("TMDB movie details error:", {
          message: tmdbError.message,
          code: tmdbError.code,
          status: tmdbError.response?.status,
          url: tmdbError.config?.url,
        });

        return res
          .status(
            tmdbError.response?.status === 404
              ? 404
              : 502
          )
          .json({
            success: false,
            message:
              tmdbError.response?.status === 404
                ? "Movie not found on TMDB."
                : "Unable to fetch movie details from TMDB.",
          });
      }
    }

    // Get upcoming showtimes for this movie.
    const shows = await Show.find({
      movie: movieId,
      showDateTime: { $gte: new Date() },
    }).sort({ showDateTime: 1 });

    const dateTime = {};

    shows.forEach((show) => {
      const date = show.showDateTime
        .toISOString()
        .split("T")[0];

      if (!dateTime[date]) {
        dateTime[date] = [];
      }

      dateTime[date].push({
        time: show.showDateTime,
        showId: show._id,
        city: show.city || "",
        theatre: show.theatre || "",
        language: show.language || "",
        showPrice: show.showPrice,
      });
    });

    // Fetch trailer without failing the movie details page
    // if TMDB has no trailer or the request fails.
    let trailer = null;

    try {
      const { data } = await tmdbGet(
        `/movie/${movieId}/videos`
      );

      trailer =
        data.results?.find(
          (video) =>
            video.site === "YouTube" &&
            video.type === "Trailer" &&
            video.official === true
        ) ||
        data.results?.find(
          (video) =>
            video.site === "YouTube" &&
            video.type === "Trailer"
        ) ||
        null;
    } catch (error) {
      console.error("Trailer fetch error:", {
        message: error.message,
        code: error.code,
        url: error.config?.url,
      });
    }

    return res.json({
      success: true,
      movie,
      dateTime,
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
      error,
      "Unable to fetch movie details."
    );
  }
};

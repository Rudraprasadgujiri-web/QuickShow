
import mongoose from "mongoose";
import Movie from "../models/Movie.js";
import Show, { SPECIAL_FORMATS } from "../models/Show.js";
import { inngest } from "../inngest/index.js";
import { tmdbGet } from "../utils/tmdbClient.js";

/* ==================== CONSTANTS ==================== */

const CURRENCY = "INR";

const VALID_FORMATS = [
  "2D",
  "3D",
  "IMAX",
  "4DX",
  "4K",
];

const SEAT_CATEGORY_ROWS = {
  Economy: ["A", "B"],
  Regular: ["C", "D"],
  Premium: ["E", "F", "G", "H"],
  Recliner: ["I", "J"],
};

/* ==================== ERROR HANDLER ==================== */

const sendError = (res, message, error) => {
  console.error(message, {
    name: error?.name,
    status: error?.status,
    causeCode: error?.cause?.code,
    details: error?.message,
  });

  let status = 500;

  if (error?.status === 404) {
    status = 404;
  } else if (error?.status === 429) {
    status = 503;
  } else if (
    error?.status >= 400 &&
    error?.status < 500
  ) {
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
    ...(process.env.NODE_ENV === "development"
      ? { details: error?.message }
      : {}),
  });
};

/* ==================== PRICE VALIDATION ==================== */

const isValidPrice = (value) => {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    typeof value === "boolean"
  ) {
    return false;
  }

  const price = Number(value);

  if (!Number.isFinite(price) || price < 0.5) {
    return false;
  }

  const paise = price * 100;

  return (
    Number.isSafeInteger(Math.round(paise)) &&
    Math.abs(paise - Math.round(paise)) < 0.000001
  );
};

/* ==================== SEAT CATEGORIES ==================== */

const buildSeatCategories = (
  basePrice,
  providedCategories
) => {
  const names = Object.keys(SEAT_CATEGORY_ROWS);

  // Support older clients that send only showPrice.
  if (
    providedCategories === undefined ||
    providedCategories === null
  ) {
    return names.map((name) => ({
      name,
      price: Number(basePrice),
      rows: [...SEAT_CATEGORY_ROWS[name]],
    }));
  }

  if (
    !Array.isArray(providedCategories) ||
    providedCategories.length !== names.length
  ) {
    const error = new Error(
      "Provide Economy, Regular, Premium and Recliner prices."
    );
    error.status = 400;
    throw error;
  }

  const receivedNames = new Set();

  for (const category of providedCategories) {
    if (
      !category ||
      typeof category.name !== "string" ||
      !names.includes(category.name) ||
      receivedNames.has(category.name) ||
      !isValidPrice(category.price)
    ) {
      const error = new Error(
        "Invalid or duplicate seat category or INR price."
      );
      error.status = 400;
      throw error;
    }

    receivedNames.add(category.name);

    if (category.rows !== undefined) {
      const expectedRows =
        SEAT_CATEGORY_ROWS[category.name];

      if (
        !Array.isArray(category.rows) ||
        category.rows.length !== expectedRows.length ||
        !expectedRows.every((row) =>
          category.rows.includes(row)
        )
      ) {
        const error = new Error(
          `Invalid row assignment for ${category.name}.`
        );
        error.status = 400;
        throw error;
      }
    }
  }

  return names.map((name) => {
    const category = providedCategories.find(
      (item) => item.name === name
    );

    return {
      name,
      price: Number(category.price),
      rows: [...SEAT_CATEGORY_ROWS[name]],
    };
  });
};

/* ==================== TMDB MOVIE HELPER ==================== */

const getOrCreateTmdbMovie = async (tmdbId) => {
  const numericId = Number(tmdbId);

  if (
    !Number.isSafeInteger(numericId) ||
    numericId <= 0
  ) {
    const error = new Error("Invalid TMDB movie ID.");
    error.status = 400;
    throw error;
  }

  const movieId = String(numericId);

  let movie = await Movie.findById(movieId);

  if (movie) {
    return movie;
  }

  const details = await tmdbGet(
    `/movie/${numericId}`,
    {
      language: "en-US",
    }
  );

  movie = await Movie.findOneAndUpdate(
    { _id: movieId },
    {
      $set: {
        title: details.title || "Untitled",
        overview: details.overview || "",
        poster_path: details.poster_path || "",
        backdrop_path: details.backdrop_path || "",
        release_date: details.release_date || "",
        original_language:
          details.original_language || "",
        tagline: details.tagline || "",
        genres: details.genres || [],
        runtime: details.runtime || 0,
        vote_average: details.vote_average || 0,
        tmdbId: numericId,
      },
    },
    {
      new: true,
      upsert: true,
      runValidators: true,
      setDefaultsOnInsert: true,
    }
  );

  return movie;
};

/* ==================== SEARCH MOVIES ==================== */

// GET /api/show/search?query=Movie&page=1

export const searchMovies = async (req, res) => {
  try {
    const query = String(
      req.query.query || ""
    ).trim();

    const page = Number(req.query.page || 1);

    if (query.length < 2) {
      return res.status(400).json({
        success: false,
        message:
          "Enter at least 2 characters to search.",
      });
    }

    if (query.length > 100) {
      return res.status(400).json({
        success: false,
        message:
          "Search query cannot exceed 100 characters.",
      });
    }

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 500
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid page number.",
      });
    }

    const data = await tmdbGet("/search/movie", {
      query,
      page,
      language: "en-US",
      include_adult: false,
    });

    const uniqueMovies = Array.from(
      new Map(
        (data.results || [])
          .filter((movie) => movie?.id != null)
          .map((movie) => [
            String(movie.id),
            movie,
          ])
      ).values()
    );

    return res.status(200).json({
      success: true,
      count: uniqueMovies.length,
      page: data.page || page,
      totalPages: data.total_pages || 0,
      totalResults: data.total_results || 0,
      movies: uniqueMovies,
    });
  } catch (error) {
    return sendError(
      res,
      "Failed to search movies.",
      error
    );
  }
};

/* ==================== NOW PLAYING ==================== */

// GET /api/show/now-playing
// TMDB movies currently playing in India.

export const getNowPlayingMovies = async (
  req,
  res
) => {
  try {
    const allMovies = [];
    const seen = new Set();

    for (let page = 1; page <= 3; page++) {
      const data = await tmdbGet(
        "/movie/now_playing",
        {
          language: "en-US",
          region: "IN",
          page,
        }
      );

      for (const movie of data.results || []) {
        if (!movie?.id) {
          continue;
        }

        const movieId = String(movie.id);

        if (seen.has(movieId)) {
          continue;
        }

        seen.add(movieId);
        allMovies.push(movie);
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

/* ==================== COMING SOON ==================== */

// GET /api/show/upcoming
// Upcoming TMDB movies in India.

export const getUpcomingMovies = async (
  req,
  res
) => {
  try {
    const allMovies = [];
    const seen = new Set();

    // Calculate today's date in Indian time.
    const dateParts = new Intl.DateTimeFormat(
      "en-GB",
      {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }
    ).formatToParts(new Date());

    const dateValues = Object.fromEntries(
      dateParts.map((part) => [
        part.type,
        part.value,
      ])
    );

    const today =
      `${dateValues.year}-` +
      `${dateValues.month}-` +
      `${dateValues.day}`;

    for (let page = 1; page <= 3; page++) {
      const data = await tmdbGet(
        "/movie/upcoming",
        {
          language: "en-US",
          region: "IN",
          page,
        }
      );

      for (const movie of data.results || []) {
        if (
          !movie?.id ||
          !movie.release_date
        ) {
          continue;
        }

        // Do not display movies with past dates.
        if (movie.release_date < today) {
          continue;
        }

        const movieId = String(movie.id);

        if (seen.has(movieId)) {
          continue;
        }

        seen.add(movieId);

        allMovies.push({
          ...movie,
          isUpcoming: true,
          bookingAvailable: false,
        });
      }

      if (page >= (data.total_pages || 1)) {
        break;
      }
    }

    allMovies.sort((a, b) =>
      a.release_date.localeCompare(
        b.release_date
      )
    );

    return res.status(200).json({
      success: true,
      count: allMovies.length,
      movies: allMovies,
    });
  } catch (error) {
    return sendError(
      res,
      "Failed to fetch upcoming movies.",
      error
    );
  }
};

/* ==================== ADD SHOW ==================== */

// POST /api/show/add
// Admin-only route (protected in showRoutes.js).

export const addShow = async (req, res) => {
  try {
    const {
      movieId,
      showsInput,
      showPrice,
      city,
      theatre,
      language,
      format = "2D",
      specialFormats = [],
      seatCategories,
      currency = CURRENCY,
    } = req.body || {};

    // Validate basic show information.
    if (
      !/^\d+$/.test(String(movieId ?? "")) ||
      !Array.isArray(showsInput) ||
      showsInput.length === 0 ||
      showsInput.length > 100 ||
      currency !== CURRENCY ||
      !isValidPrice(showPrice) ||
      typeof city !== "string" ||
      !city.trim() ||
      typeof theatre !== "string" ||
      !theatre.trim() ||
      typeof language !== "string" ||
      !language.trim() ||
      typeof format !== "string" ||
      !VALID_FORMATS.includes(format.toUpperCase())
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Provide a valid movieId, showtimes, INR price, city, theatre, language and format.",
      });
    }

    // Validate special presentation formats.
    if (
      !Array.isArray(specialFormats) ||
      specialFormats.some(
        (feature) =>
          typeof feature !== "string" ||
          !SPECIAL_FORMATS.includes(feature)
      ) ||
      new Set(specialFormats).size !==
        specialFormats.length
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid special formats. Use Dolby Atmos, Laser, 4K or Dolby.",
      });
    }

    // Validate category prices.
    const validatedCategories =
      buildSeatCategories(
        showPrice,
        seatCategories
      );

    const documents = [];
    const uniqueShowtimes = new Set();

    // Validate every date and time.
    for (const item of showsInput) {
      const date =
        item?.date ||
        item?.showDateTime ||
        item?.dateTime;

      const times = Array.isArray(item?.time)
        ? item.time
        : Array.isArray(item?.times)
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
            times,
          },
        });
      }

      const [year, month, day] = date
        .split("-")
        .map(Number);

      const calendarDate = new Date(
        Date.UTC(year, month - 1, day)
      );

      if (
        calendarDate.getUTCFullYear() !== year ||
        calendarDate.getUTCMonth() !== month - 1 ||
        calendarDate.getUTCDate() !== day
      ) {
        return res.status(400).json({
          success: false,
          message:
            `Invalid calendar date: ${date}`,
        });
      }

      for (const time of times) {
        if (
          typeof time !== "string" ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
        ) {
          return res.status(400).json({
            success: false,
            message:
              `Invalid showtime: ${time}`,
          });
        }

        // Admin-entered showtime is interpreted in IST.
        const showDateTime = new Date(
          `${date}T${time}:00+05:30`
        );

        if (
          Number.isNaN(
            showDateTime.getTime()
          ) ||
          showDateTime <= new Date()
        ) {
          return res.status(400).json({
            success: false,
            message:
              `Show date and time must be in the future: ${date} ${time}`,
          });
        }

        const timestamp =
          showDateTime.getTime();

        if (uniqueShowtimes.has(timestamp)) {
          return res.status(400).json({
            success: false,
            message:
              `Duplicate showtime: ${date} ${time}`,
          });
        }

        uniqueShowtimes.add(timestamp);

        if (documents.length >= 100) {
          return res.status(400).json({
            success: false,
            message:
              "You can add at most 100 showtimes per request.",
          });
        }

        documents.push({
          showDateTime,

          showPrice: Number(showPrice),

          currency: CURRENCY,

          seatCategories:
            validatedCategories.map(
              (category) => ({
                name: category.name,
                price: category.price,
                rows: [...category.rows],
              })
            ),

          city: city.trim(),
          theatre: theatre.trim(),
          language: language.trim(),

          format: format.toUpperCase(),

          specialFormats: [
            ...specialFormats,
          ],

          occupiedSeats: {},
          seatLocks: [],
        });
      }
    }

    // Fetch movie information from TMDB
    // and save it to MongoDB if necessary.
    const movie = await getOrCreateTmdbMovie(
      movieId
    );

    // Save all showtimes.
    const created = await Show.insertMany(
      documents.map((document) => ({
        ...document,
        movie: String(movie._id),
      }))
    );

    // Notify Inngest.
    // A notification failure must not undo saved shows.
    try {
      await inngest.send({
        name: "app/show.added",
        data: {
          showIds: created.map((show) =>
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
      message:
        "Shows added successfully.",
      count: created.length,
      currency: CURRENCY,
      shows: created,
    });
  } catch (error) {
    return sendError(
      res,
      "Failed to add shows.",
      error
    );
  }
};

/* ==================== GET ALL SCHEDULED SHOWS ==================== */

// GET /api/show/all
// Return only future scheduled shows.

export const getShows = async (req, res) => {
  try {
    const shows = await Show.find({
      showDateTime: {
        $gte: new Date(),
      },
    })
      .populate("movie")
      .sort({ showDateTime: 1 });

    const uniqueMovies = new Map();

    for (const show of shows) {
      if (show.movie) {
        uniqueMovies.set(
          String(show.movie._id),
          show.movie
        );
      }
    }

    return res.status(200).json({
      success: true,
      shows,
      movies: Array.from(
        uniqueMovies.values()
      ),
    });
  } catch (error) {
    return sendError(
      res,
      "Failed to fetch shows.",
      error
    );
  }
};

/* ==================== MOVIE DETAILS ==================== */

// GET /api/show/:movieId

export const getShow = async (req, res) => {
  try {
    const id = req.params.movieId;

    if (
      typeof id !== "string" ||
      !id.trim() ||
      (
        !mongoose.isValidObjectId(id) &&
        !/^\d+$/.test(id)
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "A valid movie ID is required.",
      });
    }

    let movie = await Movie.findById(id);

    // If the movie is not saved locally,
    // retrieve its details from TMDB.
    if (!movie && /^\d+$/.test(id)) {
      movie = await getOrCreateTmdbMovie(id);
    }

    if (!movie) {
      return res.status(404).json({
        success: false,
        message: "Movie not found.",
      });
    }

    // Retrieve future showtimes only.
    const shows = await Show.find({
      movie: String(movie._id),
      showDateTime: {
        $gte: new Date(),
      },
    }).sort({ showDateTime: 1 });

    let trailer = null;
    let cast = [];

    const tmdbId = Number(
      movie.tmdbId || movie._id
    );

    if (
      Number.isSafeInteger(tmdbId) &&
      tmdbId > 0
    ) {
      // Fetch trailer and cast independently.
      const [
        videosResult,
        creditsResult,
      ] = await Promise.allSettled([
        tmdbGet(
          `/movie/${tmdbId}/videos`,
          {
            language: "en-US",
          }
        ),

        tmdbGet(
          `/movie/${tmdbId}/credits`,
          {
            language: "en-US",
          }
        ),
      ]);

      // Find the official YouTube trailer.
      if (
        videosResult.status === "fulfilled"
      ) {
        const videosList =
          videosResult.value.results || [];

        trailer =
          videosList.find(
            (video) =>
              video.site === "YouTube" &&
              video.type === "Trailer" &&
              video.official &&
              video.key
          ) ||
          videosList.find(
            (video) =>
              video.site === "YouTube" &&
              video.type === "Trailer" &&
              video.key
          ) ||
          null;
      } else {
        console.warn(
          "Movie trailer lookup unavailable:",
          videosResult.reason?.cause?.code ||
            videosResult.reason?.message
        );
      }

      // Get the first 12 cast members.
      if (
        creditsResult.status === "fulfilled"
      ) {
        cast = (
          creditsResult.value.cast || []
        )
          .slice(0, 12)
          .map((person) => ({
            id: person.id,
            name: person.name,
            profile_path:
              person.profile_path,
          }));
      } else {
        console.warn(
          "Movie cast lookup unavailable:",
          creditsResult.reason?.cause?.code ||
            creditsResult.reason?.message
        );
      }
    }

    const movieData = movie.toObject();

    return res.status(200).json({
      success: true,

      movie: {
        ...movieData,
        cast,
      },

      shows,

      // Keep compatibility with DateSelect.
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

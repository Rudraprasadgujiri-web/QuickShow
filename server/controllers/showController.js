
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

const LANGUAGES = {
  hindi: "hi",
  marathi: "mr",
  telugu: "te",
  tamil: "ta",
  malayalam: "ml",
  kannada: "kn",
  bengali: "bn",
  bangla: "bn",
  punjabi: "pa",
  gujarati: "gu",
  english: "en",
  odia: "or",
  oriya: "or",
};

const GENRE_IDS = {
  action: 28,
  adventure: 12,
  animation: 16,
  comedy: 35,
  crime: 80,
  documentary: 99,
  drama: 18,
  family: 10751,
  fantasy: 14,
  history: 36,
  horror: 27,
  music: 10402,
  mystery: 9648,
  romance: 10749,
  "science fiction": 878,
  thriller: 53,
  war: 10752,
  western: 37,
};

const GENRE_ALIASES = {
  romantic: "romance",
  "sci-fi": "science fiction",
  scifi: "science fiction",
  scary: "horror",
  funny: "comedy",
};

const normalize = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const phraseRegex = (value) =>
  new RegExp(
    `\\b${escapeRegex(value).replace(/\s+/g, "\\s+")}\\b`,
    "i"
  );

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

/* ==================== SEARCH HELPERS ==================== */

const parseSearch = (value) => {
  const query = normalize(value);

  const languageEntry = Object.entries(
    LANGUAGES
  ).find(([name]) => phraseRegex(name).test(query));

  const genreNames = [
    ...Object.keys(GENRE_ALIASES),
    ...Object.keys(GENRE_IDS),
  ].sort((a, b) => b.length - a.length);

  const genreMatch = genreNames.find((name) =>
    phraseRegex(name).test(query)
  );

  const genre = genreMatch
    ? GENRE_ALIASES[genreMatch] || genreMatch
    : "";

  const upcoming =
    /\b(upcoming|coming soon|future releases?)\b/i.test(
      query
    );

  const now =
    /\b(now showing|currently showing|now playing|in theatres|in theaters)\b/i.test(
      query
    );

  let title = query;

  const removePhrases = [
    "show me",
    "find me",
    "search for",
    "looking for",
    "please",
    "movies",
    "movie",
    "films",
    "film",
    "cinema",
    "language",
    "all",
    "some",
    "latest",
    "new",
    "upcoming",
    "coming soon",
    "future release",
    "future releases",
    "now showing",
    "currently showing",
    "now playing",
    "in theatres",
    "in theaters",
  ];

  if (languageEntry) {
    removePhrases.push(languageEntry[0]);
  }

  if (genreMatch) {
    removePhrases.push(genreMatch);
  }

  for (const phrase of removePhrases.sort(
    (a, b) => b.length - a.length
  )) {
    title = title.replace(
      new RegExp(phraseRegex(phrase).source, "gi"),
      " "
    );
  }

  title = normalize(
    title.replace(
      /\b(the|a|an|in|of|with|for|from)\b/gi,
      " "
    )
  );

  return {
    language: languageEntry?.[1] || "",
    genre,
    title,
    upcoming,
    now,
  };
};

const resolveLanguage = (value) => {
  const language = normalize(value);

  if (!language) return "";

  return LANGUAGES[language] || language;
};

const resolveGenre = (value) => {
  const genre = normalize(value);

  if (!genre) return "";

  return GENRE_ALIASES[genre] || genre;
};

const getTodayInIndia = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map((part) => [
      part.type,
      part.value,
    ])
  );

  return `${values.year}-${values.month}-${values.day}`;
};

const matchesSearch = (movie, filters) => {
  if (!movie || movie.adult === true) {
    return false;
  }

  if (filters.language) {
    if (
      resolveLanguage(movie.original_language) !==
      filters.language
    ) {
      return false;
    }
  }

  if (filters.genre) {
    const wantedId = GENRE_IDS[filters.genre];

    const genreIds = [
      ...(Array.isArray(movie.genre_ids)
        ? movie.genre_ids
        : []),
      ...(Array.isArray(movie.genres)
        ? movie.genres.map((genre) =>
            typeof genre === "object"
              ? genre?.id
              : genre
          )
        : []),
    ]
      .map(Number)
      .filter(Number.isFinite);

    const genreNames = (
      Array.isArray(movie.genres)
        ? movie.genres
        : []
    )
      .map((genre) =>
        typeof genre === "string"
          ? normalize(genre)
          : normalize(genre?.name)
      )
      .filter(Boolean);

    if (
      !genreIds.includes(wantedId) &&
      !genreNames.some((name) =>
        name.includes(filters.genre)
      )
    ) {
      return false;
    }
  }

  if (filters.title) {
    const title = normalize(movie.title);
    const originalTitle = normalize(
      movie.original_title
    );

    const words = filters.title.split(" ");

    if (
      !words.every(
        (word) =>
          title.includes(word) ||
          originalTitle.includes(word)
      )
    ) {
      return false;
    }
  }

  if (filters.upcoming || filters.now) {
    const releaseDate = String(
      movie.release_date || ""
    ).slice(0, 10);

    if (!releaseDate) return false;

    const today = getTodayInIndia();

    if (
      filters.upcoming &&
      releaseDate <= today
    ) {
      return false;
    }

    if (
      filters.now &&
      releaseDate > today
    ) {
      return false;
    }
  }

  return true;
};

const uniqueMovies = (movies) =>
  Array.from(
    new Map(
      movies
        .filter((movie) => movie?.id != null)
        .map((movie) => [
          String(movie.id),
          movie,
        ])
    ).values()
  );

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
    Math.abs(paise - Math.round(paise)) <
      0.000001
  );
};

/* ==================== SEAT CATEGORIES ==================== */

const buildSeatCategories = (
  basePrice,
  providedCategories
) => {
  const names = Object.keys(
    SEAT_CATEGORY_ROWS
  );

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
        category.rows.length !==
          expectedRows.length ||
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

/* ==================== INDIAN CERTIFICATION ==================== */

const getIndianCertification = (
  releaseDatesData
) => {
  const india = (
    releaseDatesData?.results || []
  ).find(
    (entry) => entry?.iso_3166_1 === "IN"
  );

  const releases = (
    india?.release_dates || []
  ).filter(
    (entry) =>
      typeof entry?.certification ===
        "string" &&
      entry.certification.trim()
  );

  const priority = {
    3: 0,
    2: 1,
    4: 2,
    1: 3,
    5: 4,
    6: 5,
  };

  releases.sort(
    (a, b) =>
      (priority[a.type] ?? 99) -
      (priority[b.type] ?? 99)
  );

  return (
    releases[0]?.certification.trim() ||
    null
  );
};

/* ==================== TMDB MOVIE HELPER ==================== */

const getOrCreateTmdbMovie = async (
  tmdbId
) => {
  const numericId = Number(tmdbId);

  if (
    !Number.isSafeInteger(numericId) ||
    numericId <= 0
  ) {
    const error = new Error(
      "Invalid TMDB movie ID."
    );
    error.status = 400;
    throw error;
  }

  const movieId = String(numericId);

  let movie = await Movie.findById(
    movieId
  );

  if (movie) return movie;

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
        title:
          details.title || "Untitled",
        overview:
          details.overview || "",
        poster_path:
          details.poster_path || "",
        backdrop_path:
          details.backdrop_path || "",
        release_date:
          details.release_date || "",
        original_language:
          details.original_language || "",
        tagline:
          details.tagline || "",
        genres:
          details.genres || [],
        runtime:
          details.runtime || 0,
        vote_average:
          details.vote_average || 0,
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

/* ==================== ADVANCED SEARCH ==================== */

// GET /api/show/search?query=Pushpa
// GET /api/show/search?query=Hindi horror movies
// GET /api/show/search?genre=comedy&language=mr
// GET /api/show/search?query=Upcoming Telugu action movies

export const searchMovies = async (
  req,
  res
) => {
  try {
    const query = String(
      req.query.query || ""
    ).trim();

    const page = Number(
      req.query.page || 1
    );

    const languageInput = String(
      req.query.language || ""
    ).trim();

    const genreInput = String(
      req.query.genre || ""
    ).trim();

    const statusInput = normalize(
      req.query.status
    );

    if (
      query.length > 100 ||
      languageInput.length > 30 ||
      genreInput.length > 50
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Search parameters are too long.",
      });
    }

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 500
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid page number.",
      });
    }

    const parsed = parseSearch(query);

    const language = resolveLanguage(
      languageInput || parsed.language
    );

    const genre = resolveGenre(
      genreInput || parsed.genre
    );

    if (
      genre &&
      !Object.hasOwn(GENRE_IDS, genre)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Unsupported movie genre.",
      });
    }

    if (
      language &&
      !/^[a-z]{2,3}$/.test(language)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid language code.",
      });
    }

    if (
      statusInput &&
      ![
        "upcoming",
        "coming-soon",
        "now",
        "now-playing",
        "all",
      ].includes(statusInput)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid release status.",
      });
    }

    const upcoming =
      statusInput === "upcoming" ||
      statusInput === "coming-soon" ||
      (!statusInput && parsed.upcoming);

    const now =
      statusInput === "now" ||
      statusInput === "now-playing" ||
      (!statusInput && parsed.now);

    const filters = {
      title: parsed.title,
      language,
      genre,
      upcoming,
      now,
    };

    if (
      !query &&
      !language &&
      !genre &&
      !upcoming &&
      !now
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Provide a movie name, language, genre or release status.",
      });
    }

    let data;

    // TMDB's search/movie endpoint is best
    // for movie-title searches.
    if (filters.title) {
      data = await tmdbGet(
        "/search/movie",
        {
          query: filters.title,
          page,
          language: "en-US",
          include_adult: false,
        }
      );
    } else {
      // TMDB discover supports genre and
      // language filtering directly.
      const params = {
        page,
        language: "en-US",
        region: "IN",
        include_adult: false,
        sort_by:
          "popularity.desc",
      };

      if (language) {
        params.with_original_language =
          language;
      }

      if (genre) {
        params.with_genres =
          GENRE_IDS[genre];
      }

      const today = getTodayInIndia();

      if (upcoming) {
        params["primary_release_date.gte"] =
          today;
      } else if (now) {
        params["primary_release_date.lte"] =
          today;
      }

      data = await tmdbGet(
        "/discover/movie",
        params
      );
    }

    const movies = uniqueMovies(
      (data.results || []).filter(
        (movie) =>
          matchesSearch(
            movie,
            filters
          )
      )
    ).map((movie) => ({
      ...movie,
      bookingAvailable: false,
      isUpcoming:
        Boolean(movie.release_date) &&
        movie.release_date >
          getTodayInIndia(),
    }));

    return res.status(200).json({
      success: true,
      query,
      filters,
      count: movies.length,
      page: data.page || page,
      totalPages:
        data.total_pages || 0,
      totalResults:
        data.total_results || 0,
      movies,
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

export const getNowPlayingMovies = async (
  req,
  res
) => {
  try {
    const allMovies = [];
    const seen = new Set();

    for (
      let page = 1;
      page <= 3;
      page++
    ) {
      const data = await tmdbGet(
        "/movie/now_playing",
        {
          language: "en-US",
          region: "IN",
          page,
        }
      );

      for (const movie of data.results || []) {
        if (!movie?.id) continue;

        const movieId = String(
          movie.id
        );

        if (seen.has(movieId)) {
          continue;
        }

        seen.add(movieId);
        allMovies.push(movie);
      }

      if (
        page >=
        (data.total_pages || 1)
      ) {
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

export const getUpcomingMovies = async (
  req,
  res
) => {
  try {
    const allMovies = [];
    const seen = new Set();
    const today = getTodayInIndia();

    for (
      let page = 1;
      page <= 3;
      page++
    ) {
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

        if (
          movie.release_date < today
        ) {
          continue;
        }

        const movieId = String(
          movie.id
        );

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

      if (
        page >=
        (data.total_pages || 1)
      ) {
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
// Admin-only route.

export const addShow = async (
  req,
  res
) => {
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

    if (
      !/^\d+$/.test(
        String(movieId ?? "")
      ) ||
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
      !VALID_FORMATS.includes(
        format.toUpperCase()
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Provide a valid movieId, showtimes, INR price, city, theatre, language and format.",
      });
    }

    if (
      !Array.isArray(
        specialFormats
      ) ||
      specialFormats.some(
        (feature) =>
          typeof feature !==
            "string" ||
          !SPECIAL_FORMATS.includes(
            feature
          )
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

    const validatedCategories =
      buildSeatCategories(
        showPrice,
        seatCategories
      );

    const documents = [];
    const uniqueShowtimes =
      new Set();

    for (const item of showsInput) {
      const date =
        item?.date ||
        item?.showDateTime ||
        item?.dateTime;

      const times = Array.isArray(
        item?.time
      )
        ? item.time
        : Array.isArray(
              item?.times
            )
          ? item.times
          : [];

      if (
        typeof date !==
          "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(
          date
        ) ||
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

      const [
        year,
        month,
        day,
      ] = date
        .split("-")
        .map(Number);

      const calendarDate =
        new Date(
          Date.UTC(
            year,
            month - 1,
            day
          )
        );

      if (
        calendarDate.getUTCFullYear() !==
          year ||
        calendarDate.getUTCMonth() !==
          month - 1 ||
        calendarDate.getUTCDate() !==
          day
      ) {
        return res.status(400).json({
          success: false,
          message:
            `Invalid calendar date: ${date}`,
        });
      }

      for (const time of times) {
        if (
          typeof time !==
            "string" ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(
            time
          )
        ) {
          return res.status(400).json({
            success: false,
            message:
              `Invalid showtime: ${time}`,
          });
        }

        const showDateTime =
          new Date(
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

        if (
          uniqueShowtimes.has(
            timestamp
          )
        ) {
          return res.status(400).json({
            success: false,
            message:
              `Duplicate showtime: ${date} ${time}`,
          });
        }

        uniqueShowtimes.add(
          timestamp
        );

        if (
          documents.length >=
          100
        ) {
          return res.status(400).json({
            success: false,
            message:
              "You can add at most 100 showtimes per request.",
          });
        }

        documents.push({
          showDateTime,
          showPrice:
            Number(showPrice),
          currency: CURRENCY,
          seatCategories:
            validatedCategories.map(
              (category) => ({
                name:
                  category.name,
                price:
                  category.price,
                rows: [
                  ...category.rows,
                ],
              })
            ),
          city: city.trim(),
          theatre:
            theatre.trim(),
          language:
            language.trim(),
          format:
            format.toUpperCase(),
          specialFormats: [
            ...specialFormats,
          ],
          occupiedSeats: {},
          seatLocks: [],
        });
      }
    }

    const movie =
      await getOrCreateTmdbMovie(
        movieId
      );

    const created =
      await Show.insertMany(
        documents.map(
          (document) => ({
            ...document,
            movie: String(
              movie._id
            ),
          })
        )
      );

    try {
      await inngest.send({
        name: "app/show.added",
        data: {
          showIds: created.map(
            (show) =>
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

/* ==================== GET ALL SHOWS ==================== */

// GET /api/show/all

export const getShows = async (
  req,
  res
) => {
  try {
    const shows = await Show.find({
      showDateTime: {
        $gte: new Date(),
      },
    })
      .populate("movie")
      .sort({
        showDateTime: 1,
      });

    const uniqueMovies =
      new Map();

    for (const show of shows) {
      if (show.movie) {
        uniqueMovies.set(
          String(
            show.movie._id
          ),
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

export const getShow = async (
  req,
  res
) => {
  try {
    const id =
      req.params.movieId;

    if (
      typeof id !== "string" ||
      !id.trim() ||
      (
        !mongoose.isValidObjectId(
          id
        ) &&
        !/^\d+$/.test(id)
      )
    ) {
      return res.status(400).json({
        success: false,
        message:
          "A valid movie ID is required.",
      });
    }

    let movie =
      await Movie.findById(id);

    if (
      !movie &&
      /^\d+$/.test(id)
    ) {
      movie =
        await getOrCreateTmdbMovie(
          id
        );
    }

    if (!movie) {
      return res.status(404).json({
        success: false,
        message:
          "Movie not found.",
      });
    }

    const shows =
      await Show.find({
        movie: String(
          movie._id
        ),
        showDateTime: {
          $gte: new Date(),
        },
      }).sort({
        showDateTime: 1,
      });

    let trailer = null;
    let cast = [];
    let indianCertification =
      null;

    const tmdbId = Number(
      movie.tmdbId ||
        movie._id
    );

    if (
      Number.isSafeInteger(
        tmdbId
      ) &&
      tmdbId > 0
    ) {
      const [
        videosResult,
        creditsResult,
        certificationResult,
      ] =
        await Promise.allSettled([
          tmdbGet(
            `/movie/${tmdbId}/videos`,
            {
              language:
                "en-US",
            }
          ),
          tmdbGet(
            `/movie/${tmdbId}/credits`,
            {
              language:
                "en-US",
            }
          ),
          tmdbGet(
            `/movie/${tmdbId}/release_dates`
          ),
        ]);

      if (
        certificationResult.status ===
        "fulfilled"
      ) {
        indianCertification =
          getIndianCertification(
            certificationResult.value
          );

        if (
          indianCertification &&
          (
            movie.certification !==
              indianCertification ||
            movie.certificationCountry !==
              "IN"
          )
        ) {
          try {
            await Movie.updateOne(
              {
                _id: movie._id,
              },
              {
                $set: {
                  certification:
                    indianCertification,
                  certificationCountry:
                    "IN",
                },
              }
            );

            movie.certification =
              indianCertification;

            movie.certificationCountry =
              "IN";
          } catch (
            saveError
          ) {
            console.warn(
              "Unable to save certification:",
              saveError.message
            );
          }
        }
      } else {
        console.warn(
          "Movie certification lookup unavailable:",
          certificationResult.reason
            ?.message
        );
      }

      if (
        videosResult.status ===
        "fulfilled"
      ) {
        const videosList =
          videosResult.value
            .results || [];

        trailer =
          videosList.find(
            (video) =>
              video.site ===
                "YouTube" &&
              video.type ===
                "Trailer" &&
              video.official &&
              video.key
          ) ||
          videosList.find(
            (video) =>
              video.site ===
                "YouTube" &&
              video.type ===
                "Trailer" &&
              video.key
          ) ||
          null;
      } else {
        console.warn(
          "Movie trailer lookup unavailable:",
          videosResult.reason
            ?.cause?.code ||
            videosResult.reason
              ?.message
        );
      }

      if (
        creditsResult.status ===
        "fulfilled"
      ) {
        cast = (
          creditsResult.value
            .cast || []
        )
          .slice(0, 12)
          .map((person) => ({
            id: person.id,
            name:
              person.name,
            profile_path:
              person.profile_path,
          }));
      } else {
        console.warn(
          "Movie cast lookup unavailable:",
          creditsResult.reason
            ?.cause?.code ||
            creditsResult.reason
              ?.message
        );
      }
    }

    const movieData =
      movie.toObject();

    const certification =
      indianCertification ||
      (
        movieData.certificationCountry ===
        "IN"
          ? movieData.certification
          : null
      ) ||
      null;

    return res.status(200).json({
      success: true,
      movie: {
        ...movieData,
        certification,
        certificationCountry:
          certification
            ? "IN"
            : null,
        cast,
      },
      shows,
      dateTime: shows,
      trailer: trailer
        ? {
            key:
              trailer.key,
            name:
              trailer.name,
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

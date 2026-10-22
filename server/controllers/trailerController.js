
import { tmdbGet } from "../utils/tmdbClient.js";

/* -------------------- CONFIGURATION -------------------- */

const CACHE_DURATION = 60 * 60 * 1000;
const EMPTY_CACHE_DURATION = 2 * 60 * 1000;

const RECENT_DAYS = 60;
const MAX_TRAILERS = 40;
const PAGES_PER_LANGUAGE = 3;
const TRAILER_BATCH_SIZE = 3;

const INDIAN_TARGET = 30;
const ENGLISH_TARGET = 10;

const INDIAN_LANGUAGES = [
  "hi",
  "te",
  "ta",
  "ml",
  "kn",
  "mr",
  "bn",
  "pa",
  "gu",
];

const ENGLISH_LANGUAGE = "en";

let cachedTrailers = [];
let cacheExpiresAt = 0;
let pendingRequest = null;

const sleep = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/* -------------------- DATE HELPERS -------------------- */

const formatDate = (date) =>
  date.toISOString().split("T")[0];

const getReleaseDateRange = () => {
  const today = new Date();
  const start = new Date(today);

  start.setUTCDate(
    start.getUTCDate() - RECENT_DAYS
  );

  return {
    startDate: formatDate(start),
    endDate: formatDate(today),
  };
};

const isRecentMovie = (
  movie,
  startDate,
  endDate
) => {
  const releaseDate = movie?.release_date;

  return (
    typeof releaseDate === "string" &&
    releaseDate >= startDate &&
    releaseDate <= endDate
  );
};

/* -------------------- MOVIE DISCOVERY -------------------- */

const getMoviesByLanguage = async (
  language,
  startDate,
  endDate
) => {
  const movies = [];

  for (
    let page = 1;
    page <= PAGES_PER_LANGUAGE;
    page++
  ) {
    try {
      const data = await tmdbGet(
        "/discover/movie",
        {
          with_original_language: language,
          "primary_release_date.gte": startDate,
          "primary_release_date.lte": endDate,
          sort_by: "popularity.desc",
          include_adult: false,
          page,
        }
      );

      const recentMovies = (
        data.results || []
      ).filter((movie) =>
        isRecentMovie(
          movie,
          startDate,
          endDate
        )
      );

      movies.push(...recentMovies);

      if (
        !data.results?.length ||
        page >= (data.total_pages || 1)
      ) {
        break;
      }
    } catch (error) {
      console.warn(
        `TMDB discovery unavailable: ${language}, page ${page}`,
        error.cause?.code ||
          error.message
      );

      break;
    }
  }

  return movies;
};

/* -------------------- GET MOVIE TRAILER -------------------- */

const getMovieTrailer = async (movie) => {
  try {
    const data = await tmdbGet(
      `/movie/${movie.id}/videos`,
      {
        language: "en-US",
      }
    );

    let videos = data.results || [];

    const hasTrailer = videos.some(
      (video) =>
        video.site === "YouTube" &&
        video.type === "Trailer" &&
        video.key
    );

    if (
      !hasTrailer &&
      movie.original_language &&
      movie.original_language !== "en"
    ) {
      try {
        const fallback = await tmdbGet(
          `/movie/${movie.id}/videos`,
          {
            language: movie.original_language,
          }
        );

        videos = [
          ...videos,
          ...(fallback.results || []),
        ];
      } catch (error) {
        // Continue with available English videos.
      }
    }

    const trailer =
      videos.find(
        (video) =>
          video.site === "YouTube" &&
          video.type === "Trailer" &&
          video.official === true &&
          video.key
      ) ||
      videos.find(
        (video) =>
          video.site === "YouTube" &&
          video.type === "Trailer" &&
          video.key
      );

    if (!trailer) {
      return null;
    }

    const image = movie.backdrop_path
      ? `https://image.tmdb.org/t/p/w780${movie.backdrop_path}`
      : movie.poster_path
        ? `https://image.tmdb.org/t/p/w500${movie.poster_path}`
        : null;

    if (!image) {
      return null;
    }

    return {
      id: movie.id,
      title:
        movie.title ||
        movie.original_title ||
        "Untitled",
      language: movie.original_language,
      release_date: movie.release_date,
      overview: movie.overview || "",
      image,
      videoUrl:
        `https://www.youtube.com/watch?v=${trailer.key}`,
      videoKey: trailer.key,
    };
  } catch (error) {
    console.warn(
      `Trailer unavailable for movie ${movie.id}:`,
      error.cause?.code ||
        error.message
    );

    return null;
  }
};

/* -------------------- SHUFFLE -------------------- */

const shuffleTrailers = (items) => {
  const shuffled = [...items];

  for (
    let i = shuffled.length - 1;
    i > 0;
    i--
  ) {
    const j = Math.floor(
      Math.random() * (i + 1)
    );

    [
      shuffled[i],
      shuffled[j],
    ] = [
      shuffled[j],
      shuffled[i],
    ];
  }

  return shuffled;
};

/* -------------------- COLLECT TRAILERS -------------------- */

const collectTrailers = async (
  movies,
  targetCount
) => {
  const trailers = [];

  for (
    let index = 0;
    index < movies.length;
    index += TRAILER_BATCH_SIZE
  ) {
    const batch = movies.slice(
      index,
      index + TRAILER_BATCH_SIZE
    );

    const results = await Promise.allSettled(
      batch.map(getMovieTrailer)
    );

    for (const result of results) {
      if (
        result.status === "fulfilled" &&
        result.value
      ) {
        trailers.push(result.value);
      }
    }

    if (trailers.length >= targetCount) {
      break;
    }

    if (
      index + TRAILER_BATCH_SIZE <
      movies.length
    ) {
      await sleep(250);
    }
  }

  return trailers;
};

/* -------------------- BUILD TRAILERS -------------------- */

const buildTrailerCollection = async (
  startDate,
  endDate
) => {
  const languages = [
    ...INDIAN_LANGUAGES,
    ENGLISH_LANGUAGE,
  ];

  const languageResults =
    await Promise.allSettled(
      languages.map((language) =>
        getMoviesByLanguage(
          language,
          startDate,
          endDate
        )
      )
    );

  const indianMovies = new Map();
  const englishMovies = new Map();

  languageResults.forEach(
    (result, index) => {
      if (result.status !== "fulfilled") {
        console.warn(
          `Movie discovery failed for ${languages[index]}`
        );

        return;
      }

      for (const movie of result.value) {
        if (!movie.id) {
          continue;
        }

        if (
          INDIAN_LANGUAGES.includes(
            movie.original_language
          )
        ) {
          indianMovies.set(
            movie.id,
            movie
          );
        } else if (
          movie.original_language ===
          ENGLISH_LANGUAGE
        ) {
          englishMovies.set(
            movie.id,
            movie
          );
        }
      }
    }
  );

  const indianMovieList = shuffleTrailers(
    Array.from(indianMovies.values())
  );

  const englishMovieList = shuffleTrailers(
    Array.from(englishMovies.values())
  );

  // Process Indian and English trailers separately.
  const indianResults = await collectTrailers(
    indianMovieList,
    INDIAN_TARGET
  );

  const englishResults = await collectTrailers(
    englishMovieList,
    ENGLISH_TARGET
  );

  const validIndian = indianResults.filter(
    (trailer) =>
      isRecentMovie(
        trailer,
        startDate,
        endDate
      )
  );

  const validEnglish = englishResults.filter(
    (trailer) =>
      isRecentMovie(
        trailer,
        startDate,
        endDate
      )
  );

  const selected = [
    ...shuffleTrailers(validIndian).slice(
      0,
      INDIAN_TARGET
    ),
    ...shuffleTrailers(validEnglish).slice(
      0,
      ENGLISH_TARGET
    ),
  ];

  return shuffleTrailers(selected).slice(
    0,
    MAX_TRAILERS
  );
};

/* -------------------- GET TRAILERS API -------------------- */

// GET /api/trailers

export const getTrailers = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
    } = getReleaseDateRange();

    const validCachedTrailers =
      cachedTrailers.filter(
        (trailer) =>
          isRecentMovie(
            trailer,
            startDate,
            endDate
          )
      );

    const cacheValid =
      Date.now() < cacheExpiresAt &&
      validCachedTrailers.length > 0;

    if (cacheValid) {
      return res.json({
        success: true,
        count: validCachedTrailers.length,
        period: {
          from: startDate,
          to: endDate,
        },
        trailers: validCachedTrailers,
      });
    }

    if (!pendingRequest) {
      pendingRequest =
        buildTrailerCollection(
          startDate,
          endDate
        ).finally(() => {
          pendingRequest = null;
        });
    }

    const freshTrailers =
      await pendingRequest;

    if (freshTrailers.length > 0) {
      cachedTrailers = freshTrailers;

      cacheExpiresAt =
        Date.now() + CACHE_DURATION;
    } else {
      cacheExpiresAt =
        Date.now() + EMPTY_CACHE_DURATION;
    }

    const responseTrailers =
      freshTrailers.length > 0
        ? freshTrailers
        : validCachedTrailers;

    return res.json({
      success: true,
      count: responseTrailers.length,
      period: {
        from: startDate,
        to: endDate,
      },
      trailers: responseTrailers,
    });
  } catch (error) {
    console.error(
      "Get trailers error:",
      error.message
    );

    const {
      startDate,
      endDate,
    } = getReleaseDateRange();

    const fallbackTrailers =
      cachedTrailers.filter(
        (trailer) =>
          isRecentMovie(
            trailer,
            startDate,
            endDate
          )
      );

    if (fallbackTrailers.length > 0) {
      return res.json({
        success: true,
        count: fallbackTrailers.length,
        period: {
          from: startDate,
          to: endDate,
        },
        trailers: fallbackTrailers,
      });
    }

    return res.status(503).json({
      success: false,
      message:
        "Movie trailers are temporarily unavailable.",
      count: 0,
      period: {
        from: startDate,
        to: endDate,
      },
      trailers: [],
    });
  }
};


const TMDB_URL = "https://api.themoviedb.org/3";

// Configuration
const CACHE_DURATION = 30 * 60 * 1000;
const RECENT_DAYS = 60;
const MAX_TRAILERS = 40;
const PAGES_PER_LANGUAGE = 3;
const TRAILER_BATCH_SIZE = 6;

// Target approximately 75% Indian trailers
const INDIAN_TARGET = 30;
const ENGLISH_TARGET = 10;

let cachedTrailers = [];
let cacheExpiresAt = 0;
let pendingRequest = null;

// Indian movie languages
const INDIAN_LANGUAGES = [
  "hi", // Hindi
  "te", // Telugu
  "ta", // Tamil
  "ml", // Malayalam
  "kn", // Kannada
  "mr", // Marathi
  "bn", // Bengali
  "pa", // Punjabi
  "gu", // Gujarati
];

const ENGLISH_LANGUAGE = "en";

// Convert date to YYYY-MM-DD
const formatDate = (date) =>
  date.toISOString().split("T")[0];

// Calculate last 60 days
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

// Validate movie release date
const isRecentMovie = (movie, startDate, endDate) => {
  const releaseDate = movie.release_date;

  return (
    typeof releaseDate === "string" &&
    releaseDate >= startDate &&
    releaseDate <= endDate
  );
};

// TMDB API helper
const tmdbRequest = async (path, params = {}) => {
  const token = process.env.TMDB_API_KEY?.trim();

  if (!token) {
    throw new Error(
      "TMDB_API_KEY is missing from server environment."
    );
  }

  const url = new URL(`${TMDB_URL}${path}`);

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  });

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      accept: "application/json",
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(
      `TMDB request failed: ${response.status}`
    );
  }

  return response.json();
};

// Discover movies from multiple pages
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
      const data = await tmdbRequest(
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

      const recentMovies = (data.results || []).filter(
        (movie) =>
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
      console.error(
        `Discovery failed for ${language}, page ${page}:`,
        error.message
      );

      break;
    }
  }

  return movies;
};

// Get the best available YouTube trailer
const getMovieTrailer = async (movie) => {
  try {
    // Request video metadata without restricting
    // results to English only
    const data = await tmdbRequest(
      `/movie/${movie.id}/videos`,
      {
        language: "en-US",
      }
    );

    let videos = data.results || [];

    // Try original language when English trailer is missing
    const hasTrailer = videos.some(
      (video) =>
        video.site === "YouTube" &&
        video.type === "Trailer"
    );

    if (!hasTrailer) {
      const originalLanguage =
        movie.original_language;

      if (originalLanguage) {
        const fallback = await tmdbRequest(
          `/movie/${movie.id}/videos`,
          {
            language: originalLanguage,
          }
        );

        videos = [
          ...videos,
          ...(fallback.results || []),
        ];
      }
    }

    const trailer =
      videos.find(
        (video) =>
          video.site === "YouTube" &&
          video.type === "Trailer" &&
          video.official === true
      ) ||
      videos.find(
        (video) =>
          video.site === "YouTube" &&
          video.type === "Trailer"
      );

    if (!trailer?.key) return null;

    const image = movie.backdrop_path
      ? `https://image.tmdb.org/t/p/w780${movie.backdrop_path}`
      : movie.poster_path
        ? `https://image.tmdb.org/t/p/w500${movie.poster_path}`
        : null;

    if (!image) return null;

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
    console.error(
      `Trailer fetch failed for ${movie.id}:`,
      error.message
    );

    return null;
  }
};

// Shuffle an array
const shuffleTrailers = (items) => {
  const shuffled = [...items];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [shuffled[i], shuffled[j]] = [
      shuffled[j],
      shuffled[i],
    ];
  }

  return shuffled;
};

// Collect trailers in batches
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

    const results = await Promise.all(
      batch.map(getMovieTrailer)
    );

    trailers.push(
      ...results.filter(Boolean)
    );

    if (trailers.length >= targetCount) {
      break;
    }
  }

  return trailers;
};

// Build fresh trailer collection
const buildTrailerCollection = async (
  startDate,
  endDate
) => {
  const languages = [
    ...INDIAN_LANGUAGES,
    ENGLISH_LANGUAGE,
  ];

  const languageResults = await Promise.allSettled(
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

  languageResults.forEach((result, index) => {
    if (result.status !== "fulfilled") {
      console.error(
        `Discovery failed for ${languages[index]}:`,
        result.reason?.message
      );
      return;
    }

    for (const movie of result.value) {
      if (!movie.id) continue;

      if (
        INDIAN_LANGUAGES.includes(
          movie.original_language
        )
      ) {
        indianMovies.set(movie.id, movie);
      } else if (
        movie.original_language ===
        ENGLISH_LANGUAGE
      ) {
        englishMovies.set(movie.id, movie);
      }
    }
  });

  // Shuffle before fetching to avoid always
  // selecting movies from the same language
  const indianMovieList = shuffleTrailers(
    Array.from(indianMovies.values())
  );

  const englishMovieList = shuffleTrailers(
    Array.from(englishMovies.values())
  );

  // Fetch Indian and English trailers separately
  const [indianResults, englishResults] =
    await Promise.all([
      collectTrailers(
        indianMovieList,
        INDIAN_TARGET
      ),
      collectTrailers(
        englishMovieList,
        ENGLISH_TARGET
      ),
    ]);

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

  // Prioritize Indian movies, with English included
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

// GET /api/trailers
export const getTrailers = async (req, res) => {
  try {
    const { startDate, endDate } =
      getReleaseDateRange();

    // Use cache when still valid
    if (
      Date.now() < cacheExpiresAt &&
      cachedTrailers.every((trailer) =>
        isRecentMovie(
          trailer,
          startDate,
          endDate
        )
      )
    ) {
      return res.json({
        success: true,
        count: cachedTrailers.length,
        period: {
          from: startDate,
          to: endDate,
        },
        trailers: cachedTrailers,
      });
    }

    // Reuse an ongoing request if several users
    // open the homepage simultaneously
    if (!pendingRequest) {
      pendingRequest = buildTrailerCollection(
        startDate,
        endDate
      ).finally(() => {
        pendingRequest = null;
      });
    }

    const trailers = await pendingRequest;

    cachedTrailers = trailers;
    cacheExpiresAt =
      Date.now() + CACHE_DURATION;

    return res.json({
      success: true,
      count: cachedTrailers.length,
      period: {
        from: startDate,
        to: endDate,
      },
      trailers: cachedTrailers,
    });
  } catch (error) {
    console.error(
      "Get trailers error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Failed to load movie trailers.",
    });
  }
};

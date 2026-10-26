
import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import MovieCard from "../components/MovieCard";
import BlurCircle from "../components/BlurCircle";
import { useAppContext } from "../context/AppContext";
import {
  Clapperboard,
  CalendarDays,
  Film,
  ArrowRight,
  Search,
  X,
  SlidersHorizontal,
  RotateCcw,
  ChevronDown,
  RefreshCw,
} from "lucide-react";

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

const LANGUAGE_OPTIONS = [
  ["", "All Languages"],
  ["hi", "Hindi"],
  ["mr", "Marathi"],
  ["en", "English"],
  ["te", "Telugu"],
  ["ta", "Tamil"],
  ["ml", "Malayalam"],
  ["kn", "Kannada"],
  ["bn", "Bengali"],
  ["pa", "Punjabi"],
  ["gu", "Gujarati"],
  ["or", "Odia"],
];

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
  "romantic comedy": "romance",
  "sci-fi": "science fiction",
  scifi: "science fiction",
  scary: "horror",
  funny: "comedy",
};

const GENRE_OPTIONS = [
  ["", "All Genres"],
  ...Object.keys(GENRE_IDS).map((genre) => [
    genre,
    genre
      .split(" ")
      .map((word) => word[0].toUpperCase() + word.slice(1))
      .join(" "),
  ]),
];

const FORMAT_OPTIONS = [
  ["", "All Formats"],
  ["2D", "2D"],
  ["3D", "3D"],
  ["IMAX", "IMAX"],
  ["4DX", "4DX"],
  ["4K", "4K"],
];

const SORT_OPTIONS = [
  ["default", "Recommended"],
  ["rating", "Highest Rated"],
  ["popular", "Most Popular"],
  ["latest", "Latest Release"],
  ["oldest", "Oldest Release"],
  ["az", "Title: A to Z"],
];

const normalize = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const getMovieId = (movie) =>
  movie?._id ?? movie?.id ?? movie?.tmdbId;

const getMovieFromItem = (item) => {
  if (!item || typeof item !== "object") return null;

  if (item.movie && typeof item.movie === "object") {
    return item.movie;
  }

  return item;
};

const isVisibleMovie = (movie) =>
  Boolean(
    movie &&
    typeof movie === "object" &&
    getMovieId(movie) != null &&
    movie.isListed !== false &&
    movie.isArchived !== true
  );

const getReleaseTime = (movie) => {
  const date = movie?.release_date || movie?.releaseDate;
  if (!date) return NaN;

  return new Date(
    `${String(date).slice(0, 10)}T00:00:00`
  ).getTime();
};

const getPosterUrl = (movie) => {
  const raw =
    movie?.poster_path ||
    movie?.posterPath ||
    movie?.poster;

  if (!raw) return "/placeholder.png";

  if (/^https?:\/\//i.test(raw)) return raw;

  return `https://image.tmdb.org/t/p/w780/${String(raw).replace(/^\/+/, "")}`;
};

const formatReleaseDate = (date) => {
  if (!date) return "Date to be announced";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "Date to be announced";
  }

  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const parseSearch = (value) => {
  const query = normalize(value);
  const words = query.split(/\s+/).filter(Boolean);

  const languageEntry = Object.entries(LANGUAGES).find(
    ([name]) => words.includes(name)
  );

  const genreNames = [
    ...Object.keys(GENRE_ALIASES),
    ...Object.keys(GENRE_IDS),
  ].sort((a, b) => b.length - a.length);

  const genreMatch = genreNames.find((name) =>
    ` ${query} `.includes(` ${name} `)
  );

  const genre = genreMatch
    ? GENRE_ALIASES[genreMatch] || genreMatch
    : "";

  const upcoming =
    /\b(upcoming|coming soon|future releases?)\b/i.test(query);

  const now =
    /\b(now showing|currently showing|now playing|bookable)\b/i.test(
      query
    );

  let title = ` ${query} `;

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
    "bookable",
    languageEntry?.[0],
    genreMatch,
  ].filter(Boolean);

  for (const phrase of removePhrases.sort(
    (a, b) => b.length - a.length
  )) {
    title = title.split(` ${phrase} `).join(" ");
  }

  title = normalize(
    title.replace(/\b(the|a|an|in|of|with|for|from)\b/gi, " ")
  );

  return {
    language: languageEntry?.[1] || "",
    genre,
    title,
    upcoming,
    now,
  };
};

const normalizeLanguage = (value) => {
  const normalized = normalize(value);
  return LANGUAGES[normalized] || normalized;
};

const matchesMovie = (
  movie,
  filters,
  scheduledLanguages = []
) => {
  if (filters.language) {
    const languages = [
      movie.original_language,
      movie.originalLanguage,
      movie.language,
      ...(Array.isArray(movie.languages)
        ? movie.languages
        : []),
      ...scheduledLanguages,
    ]
      .filter(Boolean)
      .map(normalizeLanguage);

    if (!languages.includes(filters.language)) {
      return false;
    }
  }

  if (filters.genre) {
    const targetId = GENRE_IDS[filters.genre];

    const ids = [
      ...(Array.isArray(movie.genre_ids)
        ? movie.genre_ids
        : []),
      ...(Array.isArray(movie.genres)
        ? movie.genres.map((genre) =>
            typeof genre === "object" ? genre?.id : genre
          )
        : []),
    ]
      .map(Number)
      .filter(Number.isFinite);

    const names = (
      Array.isArray(movie.genres) ? movie.genres : []
    )
      .map((genre) =>
        typeof genre === "string" ? genre : genre?.name
      )
      .filter(Boolean)
      .map(normalize);

    if (
      !ids.includes(targetId) &&
      !names.some((name) => name.includes(filters.genre))
    ) {
      return false;
    }
  }

  if (filters.title) {
    const title = normalize(movie.title);

    const originalTitle = normalize(
      movie.original_title || movie.originalTitle
    );

    const words = filters.title.split(" ").filter(Boolean);

    if (
      !words.every(
        (word) =>
          title.includes(word) || originalTitle.includes(word)
      )
    ) {
      return false;
    }
  }

  return true;
};

const sortMovies = (movies, sortBy, upcoming = false) => {
  const result = [...movies];

  switch (sortBy) {
    case "rating":
      return result.sort(
        (a, b) =>
          Number(b.vote_average || 0) -
          Number(a.vote_average || 0)
      );

    case "popular":
      return result.sort(
        (a, b) =>
          Number(b.popularity || 0) -
          Number(a.popularity || 0)
      );

    case "latest":
      return result.sort(
        (a, b) =>
          (getReleaseTime(b) || 0) -
          (getReleaseTime(a) || 0)
      );

    case "oldest":
      return result.sort(
        (a, b) =>
          (getReleaseTime(a) || 0) -
          (getReleaseTime(b) || 0)
      );

    case "az":
      return result.sort((a, b) =>
        String(a.title || "").localeCompare(
          String(b.title || "")
        )
      );

    default:
      return upcoming
        ? result.sort(
            (a, b) =>
              (getReleaseTime(a) || 0) -
              (getReleaseTime(b) || 0)
          )
        : result;
  }
};

const FilterSelect = ({
  label,
  value,
  options,
  onChange,
}) => (
  <label className="flex min-w-0 flex-col gap-2">
    <span className="text-xs font-semibold text-gray-300">
      {label}
    </span>

    <div className="relative">
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full appearance-none rounded-xl border border-white/15 bg-[#191920] px-4 py-3 pr-9 text-sm text-white outline-none transition focus:border-primary"
      >
        {options.map(([optionValue, optionLabel]) => (
          <option
            key={optionValue}
            value={optionValue}
            className="bg-[#191920]"
          >
            {optionLabel}
          </option>
        ))}
      </select>

      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
    </div>
  </label>
);

const ComingSoonCard = ({ movie }) => (
  <div className="group min-w-0">
    <div className="relative aspect-[2/3] overflow-hidden rounded-2xl border border-white/10 bg-[#17171d]">
      <img
        src={getPosterUrl(movie)}
        width={780}
        height={1170}
        decoding="async"
        loading="lazy"
        alt={`${movie.title} poster`}
        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        onError={(event) => {
          event.currentTarget.onerror = null;
          event.currentTarget.src = "/placeholder.png";
        }}
      />

      <span className="absolute left-3 top-3 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
        Coming Soon
      </span>
    </div>

    <div className="mt-4">
      <h3 className="line-clamp-2 text-base font-semibold text-white">
        {movie.title}
      </h3>

      <p className="mt-2 flex items-center gap-2 text-sm text-gray-400">
        <CalendarDays className="h-4 w-4 text-primary" />
        {formatReleaseDate(
          movie.release_date || movie.releaseDate
        )}
      </p>

      <span className="mt-3 inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-4 py-2 text-xs font-semibold text-primary">
        <Film className="h-4 w-4" />
        Coming Soon
      </span>
    </div>
  </div>
);

const Movies = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const {
    cityShows = [],
    shows = [],
    upcomingMovies = [],
    selectedLocation,
  } = useAppContext();

  const city = selectedLocation?.city || "Mumbai";
  const searchQuery = searchParams.get("q") || "";

  const [inputValue, setInputValue] = useState(searchQuery);
  const [showFilters, setShowFilters] = useState(false);

  const [languageFilter, setLanguageFilter] = useState("");
  const [genreFilter, setGenreFilter] = useState("");
  const [formatFilter, setFormatFilter] = useState("");
  const [sortBy, setSortBy] = useState("default");

  const [apiShows, setApiShows] = useState([]);
  const [apiMovies, setApiMovies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  // Keep the current time fresh so expired shows disappear.
  const [currentTime, setCurrentTime] = useState(
    () => Date.now()
  );

  useEffect(() => {
    setInputValue(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 60000);

    return () => clearInterval(interval);
  }, []);

  // Fetch directly from the customer API.
  useEffect(() => {
    let cancelled = false;

    const fetchCustomerMovies = async () => {
      setLoading(true);
      setFetchError("");

      try {
        const baseUrl = String(
          import.meta.env.VITE_BASE_URL || ""
        ).replace(/\/+$/, "");

        const response = await axios.get(
          `${baseUrl}/api/show/all`,
          {
            timeout: 20000,
            params: {
              _t: Date.now(),
            },
          }
        );

        if (cancelled) return;

        const data = response.data || {};

        if (data.success === false) {
          throw new Error(
            data.message || "Unable to load movies."
          );
        }

        setApiShows(
          Array.isArray(data.shows) ? data.shows : []
        );

        setApiMovies(
          Array.isArray(data.movies) ? data.movies : []
        );
      } catch (error) {
        if (cancelled) return;

        console.error(
          "Failed to fetch customer movies:",
          error.response?.data || error.message
        );

        setFetchError(
          error.response?.data?.message ||
            error.message ||
            "Unable to refresh movies from the server."
        );

        // Preserve any successfully loaded data.
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchCustomerMovies();

    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const updateParams = (updates) => {
    const next = new URLSearchParams(searchParams);

    for (const [key, value] of Object.entries(updates)) {
      if (value) {
        next.set(key, value);
      } else {
        next.delete(key);
      }
    }

    setSearchParams(next, {
      preventScrollReset: true,
    });
  };

  const activeSection = [
    "upcoming",
    "coming-soon",
  ].includes(searchParams.get("tab"))
    ? "upcoming"
    : "now";

  const intent = useMemo(
    () => parseSearch(searchQuery),
    [searchQuery]
  );

  const activeFilterCount = [
    languageFilter,
    genreFilter,
    formatFilter,
    sortBy !== "default" ? sortBy : "",
  ].filter(Boolean).length;

  const clearFilters = () => {
    setLanguageFilter("");
    setGenreFilter("");
    setFormatFilter("");
    setSortBy("default");
  };

  const setActiveSection = (section) => {
    updateParams({
      tab: section === "upcoming" ? "coming-soon" : "",
    });

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  // Build a list of unique bookable movies.
  const scheduledData = useMemo(() => {
    const uniqueMovies = new Map();
    const languagesByMovie = new Map();
    const formatsByMovie = new Map();

    const selectedCity = normalize(city);
    const seenShows = new Set();

    // The direct API is the primary source.
    // Context data is used as a fallback.
    const records = [
      ...(Array.isArray(apiShows) ? apiShows : []),
      ...(Array.isArray(cityShows) ? cityShows : []),
      ...(Array.isArray(shows) ? shows : []),
    ];

    let validUpcomingCount = 0;
    let otherCityCount = 0;
    let hiddenCount = 0;
    let expiredCount = 0;

    for (const item of records) {
      if (!item || typeof item !== "object") {
        continue;
      }

      const movie = getMovieFromItem(item);

      if (!movie || getMovieId(movie) == null) {
        continue;
      }

      if (!isVisibleMovie(movie)) {
        hiddenCount += 1;
        continue;
      }

      // A movie must have a real future show to be bookable.
      if (!item.showDateTime) {
        continue;
      }

      const showTime = new Date(
        item.showDateTime
      ).getTime();

      if (
        !Number.isFinite(showTime) ||
        showTime <= currentTime
      ) {
        expiredCount += 1;
        continue;
      }

      validUpcomingCount += 1;

      const showCity = normalize(
        item.city ||
          item.location?.city ||
          ""
      );

      // An explicitly selected city must match.
      // Older records with no city are not excluded.
      if (
        selectedCity &&
        showCity &&
        showCity !== selectedCity
      ) {
        otherCityCount += 1;
        continue;
      }

      const id = String(getMovieId(movie));

      const showId = String(
        item._id ||
          item.id ||
          `${id}-${showTime}-${normalize(item.theatre)}-${normalize(item.language)}`
      );

      if (seenShows.has(showId)) {
        continue;
      }

      seenShows.add(showId);

      if (!uniqueMovies.has(id)) {
        uniqueMovies.set(id, movie);
      }

      if (!languagesByMovie.has(id)) {
        languagesByMovie.set(id, new Set());
      }

      if (!formatsByMovie.has(id)) {
        formatsByMovie.set(id, new Set());
      }

      if (item.language) {
        languagesByMovie
          .get(id)
          .add(item.language);
      }

      if (item.format) {
        formatsByMovie
          .get(id)
          .add(
            String(item.format).toUpperCase()
          );
      }
    }

    return {
      movies: [...uniqueMovies.values()],
      languagesByMovie,
      formatsByMovie,
      validUpcomingCount,
      otherCityCount,
      hiddenCount,
      expiredCount,
    };
  }, [
    apiShows,
    cityShows,
    shows,
    city,
    currentTime,
  ]);

  const nowShowingMovies = scheduledData.movies;

  const comingSoonMovies = useMemo(() => {
    const uniqueMovies = new Map();

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const scheduledIds = new Set(
      nowShowingMovies.map((movie) =>
        String(getMovieId(movie))
      )
    );

    const records = [
      ...(Array.isArray(upcomingMovies)
        ? upcomingMovies
        : []),
      ...(Array.isArray(apiMovies)
        ? apiMovies
        : []),
    ];

    for (const item of records) {
      const movie = getMovieFromItem(item);

      if (!isVisibleMovie(movie)) {
        continue;
      }

      const releaseTime = getReleaseTime(movie);

      if (
        !Number.isFinite(releaseTime) ||
        releaseTime < today.getTime()
      ) {
        continue;
      }

      const id = String(getMovieId(movie));

      if (
        scheduledIds.has(id) ||
        uniqueMovies.has(id)
      ) {
        continue;
      }

      uniqueMovies.set(id, movie);
    }

    return sortMovies(
      [...uniqueMovies.values()],
      "default",
      true
    );
  }, [
    upcomingMovies,
    apiMovies,
    nowShowingMovies,
  ]);

  const combinedFilters = useMemo(
    () => ({
      title: intent.title,
      language:
        languageFilter || intent.language,
      genre: genreFilter || intent.genre,
    }),
    [
      intent,
      languageFilter,
      genreFilter,
    ]
  );

  const filteredNow = useMemo(() => {
    const filtered = nowShowingMovies.filter(
      (movie) => {
        const id = String(getMovieId(movie));

        const languages = [
          ...(scheduledData.languagesByMovie.get(id) ||
            []),
        ];

        if (
          !matchesMovie(
            movie,
            combinedFilters,
            languages
          )
        ) {
          return false;
        }

        if (formatFilter) {
          const formats =
            scheduledData.formatsByMovie.get(id);

          if (!formats?.has(formatFilter)) {
            return false;
          }
        }

        return true;
      }
    );

    return sortMovies(filtered, sortBy);
  }, [
    nowShowingMovies,
    scheduledData,
    combinedFilters,
    formatFilter,
    sortBy,
  ]);

  const filteredUpcoming = useMemo(() => {
    const filtered = comingSoonMovies.filter(
      (movie) =>
        matchesMovie(movie, combinedFilters)
    );

    return sortMovies(
      filtered,
      sortBy,
      true
    );
  }, [
    comingSoonMovies,
    combinedFilters,
    sortBy,
  ]);

  const displayedMovies =
    activeSection === "now"
      ? filteredNow
      : filteredUpcoming;

  const submitSearch = (event) => {
    event.preventDefault();

    const query = inputValue.trim();
    const parsed = parseSearch(query);

    updateParams({
      q: query,
      tab: parsed.upcoming
        ? "coming-soon"
        : parsed.now
          ? ""
          : searchParams.get("tab") || "",
    });
  };

  const clearSearch = () => {
    setInputValue("");
    updateParams({ q: "" });
  };

  const resetAllFilters = () => {
    clearSearch();
    clearFilters();
  };

  const getEmptyMessage = () => {
    if (
      searchQuery.trim() ||
      activeFilterCount > 0
    ) {
      return "Try changing your movie search or filters.";
    }

    if (activeSection === "upcoming") {
      return "Upcoming movie data is not available yet.";
    }

    if (
      scheduledData.validUpcomingCount > 0 &&
      scheduledData.otherCityCount > 0
    ) {
      return `No upcoming shows match ${city}. Try selecting another city.`;
    }

    if (
      apiShows.length > 0 &&
      scheduledData.expiredCount > 0
    ) {
      return "The available showtimes have passed. Please ask the admin to schedule new shows.";
    }

    if (
      apiShows.length > 0 &&
      scheduledData.hiddenCount > 0
    ) {
      return "Some scheduled movies are hidden or archived by the admin.";
    }

    return `There are currently no active movie shows scheduled in ${city}.`;
  };

  return (
    <div className="relative min-h-[80vh] overflow-hidden px-5 pb-24 pt-32 sm:px-8 md:px-12 lg:px-16 xl:px-20">
      <BlurCircle top="150px" left="0px" />
      <BlurCircle bottom="50px" right="50px" />

      <div className="relative z-10 mx-auto max-w-[1150px]">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-primary">
              Quick Show
            </p>

            <h1 className="text-2xl font-bold text-white sm:text-3xl">
              Explore Movies
            </h1>

            <p className="mt-2 text-sm text-gray-400">
              Discover movies showing in {city} and
              explore upcoming releases.
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setRefreshKey((value) => value + 1)
            }
            disabled={loading}
            className="flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm text-gray-300 hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                loading ? "animate-spin" : ""
              }`}
            />
            Refresh
          </button>
        </div>

        {fetchError && (
          <div className="mb-5 rounded-xl border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-200">
            {fetchError}
          </div>
        )}

        <form
          onSubmit={submitSearch}
          className="mb-5 flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 px-4 py-3"
        >
          <Search className="h-5 w-5 shrink-0 text-gray-400" />

          <input
            type="text"
            value={inputValue}
            onChange={(event) =>
              setInputValue(event.target.value)
            }
            placeholder="Search Hindi horror, Marathi comedy, Pushpa..."
            className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-gray-500"
            aria-label="Search movies"
          />

          {inputValue && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              className="text-gray-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          <button
            type="submit"
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            Search
          </button>
        </form>

        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              setShowFilters((previous) => !previous)
            }
            aria-expanded={showFilters}
            className={`flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold transition ${
              showFilters || activeFilterCount
                ? "border-primary bg-primary/10 text-primary"
                : "border-white/15 bg-white/5 text-gray-300 hover:bg-white/10"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Advanced Filters

            {activeFilterCount > 0 && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-white">
                {activeFilterCount}
              </span>
            )}

            <ChevronDown
              className={`h-4 w-4 transition-transform ${
                showFilters ? "rotate-180" : ""
              }`}
            />
          </button>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-2 text-sm text-gray-400 hover:text-white"
            >
              <RotateCcw className="h-4 w-4" />
              Clear Filters
            </button>
          )}
        </div>

        {showFilters && (
          <div className="mb-9 rounded-2xl border border-white/10 bg-[#131319]/95 p-5 shadow-xl sm:p-6">
            <h2 className="text-base font-semibold text-white">
              Filter Movies
            </h2>

            <p className="mb-5 mt-1 text-xs text-gray-400">
              Choose your preferred language, genre,
              format and sorting.
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FilterSelect
                label="Language"
                value={languageFilter}
                options={LANGUAGE_OPTIONS}
                onChange={setLanguageFilter}
              />

              <FilterSelect
                label="Genre"
                value={genreFilter}
                options={GENRE_OPTIONS}
                onChange={setGenreFilter}
              />

              <FilterSelect
                label="Movie Format"
                value={formatFilter}
                options={FORMAT_OPTIONS}
                onChange={setFormatFilter}
              />

              <FilterSelect
                label="Sort By"
                value={sortBy}
                options={SORT_OPTIONS}
                onChange={setSortBy}
              />
            </div>

            {activeSection === "upcoming" && (
              <p className="mt-4 text-xs text-gray-500">
                Screening formats apply only to Now
                Showing movies.
              </p>
            )}

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg border border-white/15 px-5 py-2.5 text-sm text-gray-300 hover:bg-white/10"
              >
                Clear Filters
              </button>

              <button
                type="button"
                onClick={() => setShowFilters(false)}
                className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white"
              >
                Apply Filters
              </button>
            </div>
          </div>
        )}

        <div className="mb-9 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setActiveSection("now")}
            className={`flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold ${
              activeSection === "now"
                ? "bg-primary text-white"
                : "border border-white/15 bg-white/5 text-gray-300 hover:bg-white/10"
            }`}
          >
            <Clapperboard className="h-4 w-4" />
            Now Showing

            <span className="rounded-full bg-black/20 px-2 py-0.5 text-xs">
              {filteredNow.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveSection("upcoming")
            }
            className={`flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold ${
              activeSection === "upcoming"
                ? "bg-primary text-white"
                : "border border-white/15 bg-white/5 text-gray-300 hover:bg-white/10"
            }`}
          >
            <CalendarDays className="h-4 w-4" />
            Coming Soon

            <span className="rounded-full bg-black/20 px-2 py-0.5 text-xs">
              {filteredUpcoming.length}
            </span>
          </button>
        </div>

        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white sm:text-2xl">
              {activeSection === "now"
                ? `Now Showing in ${city}`
                : "Coming Soon"}
            </h2>

            <p className="mt-2 text-sm text-gray-400">
              {searchQuery.trim()
                ? `Results for "${searchQuery}"`
                : activeSection === "now"
                  ? `Movies currently scheduled in ${city}.`
                  : "Discover upcoming movie releases."}
            </p>
          </div>

          <span className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-gray-300">
            {displayedMovies.length}{" "}
            {displayedMovies.length === 1
              ? "Movie"
              : "Movies"}
          </span>
        </div>

        {loading &&
          displayedMovies.length === 0 &&
          activeSection === "now" && (
            <div className="py-20 text-center text-sm text-gray-400">
              Loading scheduled movies...
            </div>
          )}

        {activeSection === "now" &&
          displayedMovies.length > 0 && (
            <div className="grid grid-cols-2 justify-items-center gap-x-3 gap-y-6 sm:gap-x-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-5 lg:gap-y-7">
              {displayedMovies.map((movie) => (
                <MovieCard
                  key={String(getMovieId(movie))}
                  movie={movie}
                />
              ))}
            </div>
          )}

        {activeSection === "upcoming" &&
          displayedMovies.length > 0 && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:gap-x-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-5">
              {displayedMovies.map((movie) => (
                <ComingSoonCard
                  key={String(getMovieId(movie))}
                  movie={movie}
                />
              ))}
            </div>
          )}

        {displayedMovies.length === 0 &&
          !(loading && activeSection === "now") && (
            <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] px-6 text-center">
              {activeSection === "now" ? (
                <Clapperboard className="mb-5 h-12 w-12 text-gray-500" />
              ) : (
                <CalendarDays className="mb-5 h-12 w-12 text-gray-500" />
              )}

              <h2 className="text-lg font-semibold text-white">
                {searchQuery.trim() ||
                activeFilterCount > 0
                  ? "No matching movies found"
                  : activeSection === "now"
                    ? `No movies available in ${city}`
                    : "No upcoming movies available"}
              </h2>

              <p className="mt-3 max-w-md text-sm leading-6 text-gray-400">
                {getEmptyMessage()}
              </p>

              {(searchQuery.trim() ||
                activeFilterCount > 0) && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="mt-5 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white"
                >
                  Clear Search & Filters
                </button>
              )}
            </div>
          )}

        <div className="mt-12 flex justify-center">
          <button
            type="button"
            onClick={() =>
              setActiveSection(
                activeSection === "now"
                  ? "upcoming"
                  : "now"
              )
            }
            className="flex items-center gap-2 rounded-full border border-white/20 px-6 py-3 text-sm font-medium text-white transition hover:border-primary hover:text-primary"
          >
            {activeSection === "now"
              ? "Explore Coming Soon"
              : "Back to Now Showing"}

            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default Movies;

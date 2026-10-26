
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import axios from "axios";
import { useAuth, useUser } from "@clerk/clerk-react";
import { useNavigate } from "react-router-dom";

axios.defaults.baseURL = (import.meta.env.VITE_BASE_URL || "http://localhost:5000").replace(/\/$/, "");

export const AppContext = createContext(null);

export const DEFAULT_LOCATION = {
  city: "Mumbai",
  country: "India",
};

export const COUNTRIES_API =
  "https://countriesnow.space/api/v0.1";

const FALLBACK_COUNTRIES = [
  "India",
  "United States",
  "United Kingdom",
  "Canada",
  "Australia",
];

const FALLBACK_INDIA_CITIES = [
  "Mumbai", "Pune", "Navi Mumbai", "Thane",
  "Delhi", "New Delhi", "Bengaluru",
  "Hyderabad", "Chennai", "Kolkata",
  "Ahmedabad", "Jaipur", "Surat",
  "Nagpur", "Nashik", "Lucknow",
  "Indore", "Chandigarh", "Bhopal",
  "Patna", "Kochi", "Goa",
];

// ==========================================
// LOCATION HELPERS
// ==========================================

const normalizeText = (value) =>
  typeof value === "string"
    ? value.trim().toLowerCase()
    : "";

const getCountriesData = async (path, country) => {
  const controller = new AbortController();

  const timer = setTimeout(
    () => controller.abort(),
    12000
  );

  try {
    const response = await fetch(
      `${COUNTRIES_API}${path}`,
      {
        method: country ? "POST" : "GET",
        headers: country
          ? { "Content-Type": "application/json" }
          : undefined,
        body: country
          ? JSON.stringify({ country })
          : undefined,
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      throw new Error(
        `Location service returned ${response.status}`
      );
    }

    const data = await response.json();

    if (data.error || !Array.isArray(data.data)) {
      throw new Error(
        data.msg || "Invalid location response"
      );
    }

    return data.data;
  } finally {
    clearTimeout(timer);
  }
};

// ==========================================
// MOVIE HELPERS
// ==========================================

const normalizeMovie = (movie) => {
  if (!movie || typeof movie !== "object") {
    return null;
  }

  const movieId =
    movie._id ?? movie.id ?? movie.tmdbId;

  if (movieId == null) return null;

  return {
    ...movie,
    _id: movieId,

    tmdbId:
      movie.tmdbId ??
      (typeof movie.id === "number"
        ? movie.id
        : undefined),

    title:
      movie.title ||
      movie.original_title ||
      movie.name ||
      "Untitled",

    poster_path: movie.poster_path || movie.posterPath || null,
    backdrop_path: movie.backdrop_path || movie.backdropPath || null,
    genre_ids: Array.isArray(movie.genre_ids)
      ? movie.genre_ids
      : Array.isArray(movie.genres)
        ? movie.genres.map((genre) => genre?.id).filter(Boolean)
        : [],

    genres: Array.isArray(movie.genres)
      ? movie.genres
      : [],

    vote_average:
      movie.vote_average ??
      movie.voteAverage ??
      null,

    vote_count:
      movie.vote_count ??
      movie.voteCount ??
      0,

    release_date:
      movie.release_date ||
      movie.releaseDate ||
      "",
  };
};

const normalizeShow = (show) => {
  if (!show || typeof show !== "object") {
    return null;
  }

  if (show.movie && typeof show.movie === "object") {
    return {
      ...show,
      movie: normalizeMovie(show.movie),
    };
  }

  if (
    show.title ||
    show.original_title ||
    show.name
  ) {
    return normalizeMovie(show);
  }

  return {
    ...show,
    movie: null,
  };
};

const getMovieFromRecord = (record) => {
  if (!record || typeof record !== "object") {
    return null;
  }

  if (
    record.movie &&
    typeof record.movie === "object"
  ) {
    return record.movie;
  }

  if (record.title || record.original_title) {
    return record;
  }

  return null;
};

const getMovieId = (movie) =>
  movie?._id ?? movie?.id ?? movie?.tmdbId;

const getShowCity = (show) =>
  show?.city || show?.location?.city || "";

const getShowCountry = (show) =>
  show?.country || show?.location?.country || "";

const getReleaseTimestamp = (movie) => {
  const releaseDate =
    movie?.release_date || movie?.releaseDate;

  if (!releaseDate) return NaN;

  const date = String(releaseDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  return new Date(`${date}T00:00:00`).getTime();
};

// ==========================================
// APP PROVIDER
// ==========================================

export const AppProvider = ({ children }) => {
  const navigate = useNavigate();

  // AUTHENTICATION

  const {
    user,
    isLoaded: isUserLoaded,
  } = useUser();

  const {
    getToken,
    isLoaded: isAuthLoaded,
    isSignedIn,
  } = useAuth();

  // ADMIN STATE

  const [isAdmin, setIsAdmin] = useState(false);
  const [isAdminLoading, setIsAdminLoading] =
    useState(true);

  const adminRequestRef = useRef(null);
  const authIdentityRef = useRef(null);

  // NOW SHOWING STATE

  const [shows, setShows] = useState([]);
  const [showsLoading, setShowsLoading] =
    useState(true);
  const [showsError, setShowsError] = useState("");

  // UPCOMING MOVIES STATE

  const [upcomingMovies, setUpcomingMovies] =
    useState([]);
  const [upcomingLoading, setUpcomingLoading] =
    useState(true);
  const [upcomingError, setUpcomingError] =
    useState("");

  // FAVORITES

  const [favoriteMovies, setFavoriteMovies] =
    useState([]);

  // LOCATION

  const [countries, setCountries] = useState([]);
  const [cities, setCities] = useState([]);

  const [loadingCountries, setLoadingCountries] =
    useState(false);
  const [loadingCities, setLoadingCities] =
    useState(false);
  const [locationError, setLocationError] =
    useState("");

  const [selectedLocation, setSelectedLocation] =
    useState(() => {
      try {
        const saved = localStorage.getItem(
          "quickshow-location"
        );

        if (saved) {
          const parsed = JSON.parse(saved);

          if (parsed?.city && parsed?.country) {
            return {
              city: parsed.city,
              country: parsed.country,
            };
          }
        }
      } catch (error) {
        console.error(
          "Could not load saved location:",
          error
        );
      }

      return DEFAULT_LOCATION;
    });

  // IMAGE BASE URL

  const image_base_url =
    import.meta.env.VITE_TMDB_IMAGE_BASE_URL ||
    "https://image.tmdb.org/t/p/w500";

  // ========================================
  // AUTH HEADERS
  // ========================================

  const getAuthHeaders = useCallback(async () => {
    if (!isAuthLoaded || !isSignedIn) {
      throw new Error(
        "Please sign in to continue."
      );
    }

    const token = await getToken();

    if (!token) {
      throw new Error(
        "No valid session token was returned. Please sign in again."
      );
    }

    return {
      Authorization: `Bearer ${token}`,
    };
  }, [getToken, isAuthLoaded, isSignedIn]);

  // ========================================
  // ADMIN AUTHORIZATION
  // ========================================

  const fetchIsAdmin = useCallback(async () => {
    if (!isAuthLoaded || !isUserLoaded) {
      return false;
    }

    const userId = isSignedIn
      ? user?.id
      : null;

    if (!userId) {
      setIsAdmin(false);
      setIsAdminLoading(false);
      return false;
    }

    if (
      adminRequestRef.current?.userId === userId
    ) {
      return adminRequestRef.current.promise;
    }

    const request = (async () => {
      try {
        const headers = await getAuthHeaders();

        const { data } = await axios.get(
          "/api/admin/is-admin",
          { headers }
        );

        const authorized =
          data?.success === true &&
          data?.isAdmin === true;

        if (authIdentityRef.current === userId) {
          setIsAdmin(authorized);
        }

        return authorized;
      } catch (error) {
        console.error(
          "Admin authorization check failed:",
          {
            status: error.response?.status,
            message:
              error.response?.data?.message ||
              error.message,
          }
        );

        if (authIdentityRef.current === userId) {
          setIsAdmin(false);
        }

        return false;
      } finally {
        if (authIdentityRef.current === userId) {
          setIsAdminLoading(false);
        }

        if (
          adminRequestRef.current?.userId ===
          userId
        ) {
          adminRequestRef.current = null;
        }
      }
    })();

    adminRequestRef.current = {
      userId,
      promise: request,
    };

    return request;
  }, [
    isAuthLoaded,
    isUserLoaded,
    isSignedIn,
    user?.id,
    getAuthHeaders,
  ]);

  const authUserId =
    isAuthLoaded &&
    isUserLoaded &&
    isSignedIn
      ? user?.id || null
      : null;

  useEffect(() => {
    if (!isAuthLoaded || !isUserLoaded) {
      return;
    }

    if (
      authIdentityRef.current === authUserId
    ) {
      return;
    }

    authIdentityRef.current = authUserId;

    setIsAdmin(false);
    setIsAdminLoading(Boolean(authUserId));
  }, [
    isAuthLoaded,
    isUserLoaded,
    authUserId,
  ]);

  // ========================================
  // FETCH COUNTRIES
  // ========================================

  const fetchCountries = useCallback(async () => {
    setLoadingCountries(true);
    setLocationError("");

    try {
      const results = await getCountriesData(
        "/countries/iso"
      );

      const names = results
        .map((item) => item?.name)
        .filter(Boolean);

      setCountries(
        [
          ...new Set([
            ...FALLBACK_COUNTRIES,
            ...names,
          ]),
        ].sort((a, b) => a.localeCompare(b))
      );
    } catch (error) {
      console.error("Country API error:", error);

      setCountries(FALLBACK_COUNTRIES);

      setLocationError(
        "Location service is temporarily unavailable. You can still choose a listed country."
      );
    } finally {
      setLoadingCountries(false);
    }
  }, []);

  // ========================================
  // FETCH CITIES
  // ========================================

  const fetchCities = useCallback(async (country) => {
    if (!country) {
      setCities([]);
      return;
    }

    setLoadingCities(true);
    setLocationError("");

    const fallback =
      country === "India"
        ? FALLBACK_INDIA_CITIES
        : [];

    setCities(fallback);

    try {
      const results = await getCountriesData(
        "/countries/cities",
        country
      );

      const names = results.filter(
        (city) =>
          typeof city === "string" &&
          city.trim()
      );

      setCities(
        [
          ...new Set([
            ...fallback,
            ...names,
          ]),
        ].sort((a, b) => a.localeCompare(b))
      );
    } catch (error) {
      console.error("City API error:", error);

      setLocationError(
        country === "India"
          ? "Live city list unavailable. You can select one of the common Indian cities."
          : "Could not load cities for this country. Please try again."
      );
    } finally {
      setLoadingCities(false);
    }
  }, []);

  // ========================================
  // UPDATE LOCATION
  // ========================================

  const updateLocation = useCallback(
    (city, country) => {
      if (!city || !country) return;

      const nextLocation = {
        city: city.trim(),
        country: country.trim(),
      };

      setSelectedLocation(nextLocation);

      try {
        localStorage.setItem(
          "quickshow-location",
          JSON.stringify(nextLocation)
        );
      } catch (error) {
        console.error(
          "Could not save location:",
          error
        );
      }
    },
    []
  );

  // ========================================
  // FETCH ADMIN-ADDED SHOWS
  // ========================================

  const fetchShows = useCallback(async () => {
    setShowsLoading(true);
    setShowsError("");

    try {
      const { data } = await axios.get(
        "/api/show/all"
      );

      if (!data?.success) {
        throw new Error(
          data?.message ||
          "Could not load shows."
        );
      }

      const records = Array.isArray(data.shows)
        ? data.shows
        : Array.isArray(data.data)
          ? data.data
          : [];

      const normalizedShows = records
        .map(normalizeShow)
        .filter(Boolean);

      setShows(normalizedShows);

      if (import.meta.env.DEV) {
        console.log(
          "[Quick Show] /api/show/all:",
          data
        );

        console.log(
          "[Quick Show] Total records:",
          normalizedShows.length
        );

        console.table(
          normalizedShows.map((record) => {
            const movie =
              getMovieFromRecord(record);

            return {
              movie:
                movie?.title ||
                "Missing movie",

              city:
                getShowCity(record) ||
                "Not provided",

              country:
                getShowCountry(record) ||
                "Not provided",

              showDateTime:
                record.showDateTime ||
                "Not provided",

              isListed: movie?.isListed,
            };
          })
        );
      }
    } catch (error) {
      const message =
        error.response?.data?.message ||
        error.message ||
        "Could not load shows.";

      console.error(
        "Fetch shows error:",
        message
      );

      setShowsError(message);

      // Preserve previously loaded shows during temporary network failures.
    } finally {
      setShowsLoading(false);
    }
  }, []);

  // ========================================
  // FILTER SHOWS BY CITY
  // ========================================

  const cityShows = useMemo(() => {
    const selectedCity = normalizeText(
      selectedLocation.city
    );

    const selectedCountry = normalizeText(
      selectedLocation.country
    );

    if (!selectedCity) {
      return [];
    }

    const now = Date.now();

    return shows.filter((record) => {
      const movie = getMovieFromRecord(record);

      if (!movie) return false;

      if (
        movie.isListed === false ||
        movie.isArchived === true
      ) {
        return false;
      }

      const showCity = normalizeText(
        getShowCity(record)
      );

      const showCountry = normalizeText(
        getShowCountry(record)
      );

      // Show only movies for the selected city.
      if (
        !showCity ||
        showCity !== selectedCity
      ) {
        return false;
      }

      if (
        showCountry &&
        showCountry !== selectedCountry
      ) {
        return false;
      }

      // Hide expired showtimes.
      if (record.showDateTime) {
        const timestamp = new Date(
          record.showDateTime
        ).getTime();

        if (
          !Number.isFinite(timestamp) ||
          timestamp <= now
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    shows,
    selectedLocation.city,
    selectedLocation.country,
  ]);

  // ========================================
  // UNIQUE NOW SHOWING MOVIES
  // ========================================

  const nowShowingMovies = useMemo(() => {
    const unique = new Map();

    for (const record of cityShows) {
      const movie = getMovieFromRecord(record);
      const movieId = getMovieId(movie);

      if (movieId == null) continue;

      const key = String(movieId);

      if (!unique.has(key)) {
        unique.set(key, movie);
      }
    }

    return [...unique.values()];
  }, [cityShows]);

  // ========================================
  // FETCH UPCOMING MOVIES
  // ========================================

  const fetchUpcomingMovies = useCallback(
    async () => {
      setUpcomingLoading(true);
      setUpcomingError("");

      try {
        const { data } = await axios.get(
          "/api/show/upcoming"
        );

        if (!data?.success) {
          throw new Error(
            data?.message ||
            "Could not load upcoming movies."
          );
        }

        const records = Array.isArray(data.movies)
          ? data.movies
          : Array.isArray(data.results)
            ? data.results
            : Array.isArray(data.upcomingMovies)
              ? data.upcomingMovies
              : [];

        // Include movies releasing today in the viewer's local date.
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const todayTimestamp = today.getTime();
        const unique = new Map();

        for (const item of records) {
          const movie = normalizeMovie(item);

          if (!movie) continue;

          if (
            movie.isListed === false ||
            movie.isArchived === true
          ) {
            continue;
          }

          const releaseTime =
            getReleaseTimestamp(movie);

          if (
            !Number.isFinite(releaseTime) ||
            releaseTime < todayTimestamp
          ) {
            continue;
          }

          const movieId = String(
            getMovieId(movie)
          );

          if (!unique.has(movieId)) {
            unique.set(movieId, movie);
          }
        }

        const sortedMovies = [
          ...unique.values(),
        ].sort(
          (a, b) =>
            getReleaseTimestamp(a) -
            getReleaseTimestamp(b)
        );

        setUpcomingMovies(sortedMovies);

        if (import.meta.env.DEV) {
          console.log(
            "[Quick Show] Upcoming movies:",
            sortedMovies.length
          );
        }
      } catch (error) {
        const message =
          error.response?.data?.message ||
          error.message ||
          "Could not load upcoming movies.";

        setUpcomingError(message);

        console.error(
          "[Quick Show] Upcoming movies error:",
          message
        );
      } finally {
        setUpcomingLoading(false);
      }
    },
    []
  );

  // ========================================
  // FETCH FAVORITES
  // ========================================

  const fetchFavoriteMovies = useCallback(
    async () => {
      if (!isAuthLoaded || !isUserLoaded) {
        return;
      }

      if (!isSignedIn || !user) {
        setFavoriteMovies([]);
        return;
      }

      try {
        const headers = await getAuthHeaders();

        const { data } = await axios.get(
          "/api/user/favorites",
          { headers }
        );

        if (data.success) {
          setFavoriteMovies(
            (data.movies || [])
              .map(normalizeMovie)
              .filter(Boolean)
          );
        } else {
          console.error(
            "Fetch favorites failed:",
            data.message || "Unknown error"
          );
        }
      } catch (error) {
        console.error(
          "Fetch favorites error:",
          {
            status: error.response?.status,
            message:
              error.response?.data?.message ||
              error.message,
          }
        );
      }
    },
    [
      isAuthLoaded,
      isUserLoaded,
      isSignedIn,
      user,
      getAuthHeaders,
    ]
  );

  // ========================================
  // INITIAL DATA LOADING
  // ========================================

  useEffect(() => {
    fetchCountries();
  }, [fetchCountries]);

  useEffect(() => {
    fetchCities(selectedLocation.country);
  }, [
    selectedLocation.country,
    fetchCities,
  ]);

  useEffect(() => {
    fetchShows();
  }, [fetchShows]);

  useEffect(() => {
    fetchUpcomingMovies();
  }, [fetchUpcomingMovies]);

  // Refresh showtimes and upcoming releases when the tab becomes active.
  useEffect(() => {
    let lastRefresh = 0;
    const refreshOnReturn = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastRefresh < 30000) return;
      lastRefresh = now;
      fetchShows();
      fetchUpcomingMovies();
    };

    window.addEventListener(
      "focus",
      refreshOnReturn
    );

    document.addEventListener(
      "visibilitychange",
      refreshOnReturn
    );

    return () => {
      window.removeEventListener(
        "focus",
        refreshOnReturn
      );

      document.removeEventListener(
        "visibilitychange",
        refreshOnReturn
      );
    };
  }, [fetchShows, fetchUpcomingMovies]);

  useEffect(() => {
    if (!isAuthLoaded || !isUserLoaded) {
      return;
    }

    if (isSignedIn && user) {
      fetchFavoriteMovies();
    } else {
      setFavoriteMovies([]);
    }
  }, [
    isAuthLoaded,
    isUserLoaded,
    isSignedIn,
    user?.id,
    fetchFavoriteMovies,
  ]);

  // ========================================
  // DEVELOPMENT DIAGNOSTICS
  // ========================================

  useEffect(() => {
    if (!import.meta.env.DEV || showsLoading) {
      return;
    }

    console.log(
      "[Quick Show] Selected location:",
      selectedLocation
    );

    console.log(
      "[Quick Show] Total shows:",
      shows.length
    );

    console.log(
      "[Quick Show] City shows:",
      cityShows.length
    );

    console.log(
      "[Quick Show] Now showing movies:",
      nowShowingMovies.length
    );

    if (showsError) {
      console.warn(
        "[Quick Show] Shows error:",
        showsError
      );
    }
  }, [
    shows,
    cityShows,
    nowShowingMovies,
    selectedLocation,
    showsLoading,
    showsError,
  ]);

  // ========================================
  // CONTEXT VALUES
  // ========================================

  const value = {
    // Axios
    axios,

    // Navigation
    navigate,

    // Authentication
    user,
    getToken,
    getAuthHeaders,

    // Admin
    isAdmin,
    isAdminLoading,
    fetchIsAdmin,

    // Now Showing
    shows,
    cityShows,
    nowShowingMovies,
    showsLoading,
    showsError,
    fetchShows,

    // Coming Soon
    upcomingMovies,
    upcomingLoading,
    upcomingError,
    fetchUpcomingMovies,

    // Favorites
    favoriteMovies,
    fetchFavoriteMovies,

    // Images
    image_base_url,

    // Location
    selectedLocation,
    updateLocation,
    countries,
    cities,
    loadingCountries,
    loadingCities,
    locationError,
    fetchCountries,
    fetchCities,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
    </AppContext.Provider>
  );
};

// ==========================================
// CUSTOM HOOK
// ==========================================

export const useAppContext = () => {
  const context = useContext(AppContext);

  if (!context) {
    throw new Error(
      "useAppContext must be used inside AppProvider."
    );
  }

  return context;
};

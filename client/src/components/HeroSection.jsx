import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Film,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAppContext } from "../context/AppContext";

const ROTATION_INTERVAL = 8000;
const MAX_HERO_MOVIES = 4;
const HISTORY_KEY = "quickshow-hero-previous-selection";
const TMDB_BASE = "https://image.tmdb.org/t/p";

const getMovieId = (movie) =>
  String(movie?._id ?? movie?.id ?? movie?.tmdbId ?? movie?.movieId ?? "");

const getIdentity = (movie) =>
  String(movie?.tmdbId ?? movie?.id ?? movie?._id ?? movie?.movieId ?? "");

const getBackdropUrl = (path, size = "original") => {
  if (!path || typeof path !== "string") return null;
  const value = path.trim();
  if (!value) return null;
  const match = value.match(
    /^https?:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)\/(.+)$/i
  );
  if (match) return `${TMDB_BASE}/${size}/${match[1]}`;
  if (/^https?:\/\//i.test(value)) return value;
  return `${TMDB_BASE}/${size}/${value.replace(/^\/+/, "")}`;
};

const getReleaseDate = (date) => {
  if (!date) return "Release date to be announced";
  const parsed = new Date(`${String(date).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return "Release date to be announced";
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const shuffle = (items) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

// Admin movies take exclusive priority. TMDB is used only when none are scheduled.
const chooseHeroMovies = (scheduled, upcoming) => {
  const pool = scheduled.length > 0 ? scheduled : upcoming;
  const category = scheduled.length > 0 ? "scheduled" : "upcoming";
  let previous = [];
  try {
    const history = JSON.parse(sessionStorage.getItem(`${HISTORY_KEY}-${category}`) || "[]");
    if (Array.isArray(history)) previous = history;
  } catch {
    // Session storage may be disabled.
  }

  const unseen = shuffle(pool.filter((item) => !previous.includes(getIdentity(item))));
  const seen = shuffle(pool.filter((item) => previous.includes(getIdentity(item))));
  const result = [...unseen, ...seen].slice(0, MAX_HERO_MOVIES);

  if (
    result.length > 1 &&
    result.length === previous.length &&
    result.every((item, index) => getIdentity(item) === previous[index])
  ) {
    result.push(result.shift());
  }

  try {
    sessionStorage.setItem(
      `${HISTORY_KEY}-${category}`,
      JSON.stringify(result.map(getIdentity))
    );
  } catch {
    // Session storage is optional.
  }
  return result;
};

const getShowDate = (show) => show?.showDateTime ?? show?.dateTime ?? show?.startTime;

const HeroSection = () => {
  const navigate = useNavigate();
  const {
    cityShows = [],
    shows = [],
    selectedLocation,
    showsLoading,
    showsError,
    axios,
  } = useAppContext();

  const city = selectedLocation?.city || "Mumbai";
  const [upcomingMovies, setUpcomingMovies] = useState([]);
  const [upcomingLoading, setUpcomingLoading] = useState(true);
  const [upcomingError, setUpcomingError] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedImages, setFailedImages] = useState({});
  const [selectedMovies, setSelectedMovies] = useState([]);

  const scheduledMovies = useMemo(() => {
    const unique = new Map();
    const now = Date.now();
    const selectedCity = city.trim().toLowerCase();
    // Use both sources: cityShows can be empty even when the admin has added shows.
    const records = [...(Array.isArray(cityShows) ? cityShows : []),
      ...(Array.isArray(shows) ? shows : [])];

    for (const show of records) {
      if (!show || typeof show !== "object") continue;
      const movie = show.movie && typeof show.movie === "object"
        ? show.movie
        : show;
      if (movie.isListed === false || movie.isArchived === true) continue;
      const showDate = getShowDate(show);
      // Only future, bookable shows count as admin-added movies.
      if (!showDate) continue;
      const time = new Date(showDate).getTime();
      if (!Number.isFinite(time) || time <= now) continue;
      if (show.city && selectedCity &&
          String(show.city).trim().toLowerCase() !== selectedCity) continue;
      const id = getIdentity(movie);
      if (!id || unique.has(id)) continue;
      unique.set(id, {
        ...movie,
        heroId: `scheduled-${id}`,
        isScheduled: true,
      });
    }
    return [...unique.values()];
  }, [cityShows, shows, city]);

  useEffect(() => {
    let active = true;
    const fetchUpcomingMovies = async () => {
      setUpcomingLoading(true);
      setUpcomingError("");
      try {
        const baseURL = (import.meta.env.VITE_BASE_URL || "").replace(/\/+$/, "");
        const endpoint = `${baseURL}/api/show/upcoming`;
        let data;
        if (axios && typeof axios.get === "function") {
          const response = await axios.get(endpoint);
          data = response.data;
        } else {
          const response = await fetch(endpoint);
          if (!response.ok) throw new Error(`Upcoming request failed: ${response.status}`);
          data = await response.json();
        }
        if (!data?.success) {
          throw new Error(data?.message || "Unable to load upcoming movies.");
        }
        if (!active) return;
        const unique = new Map();
        for (const movie of data.movies || []) {
          const id = getIdentity(movie);
          if (!id || unique.has(id)) continue;
          unique.set(id, {
            ...movie,
            heroId: `upcoming-${id}`,
            isScheduled: false,
          });
        }
        setUpcomingMovies([...unique.values()]);
      } catch (error) {
        console.error("Failed to fetch upcoming movies:", error);
        if (active) {
          setUpcomingError("Upcoming movies are temporarily unavailable.");
          setUpcomingMovies([]);
        }
      } finally {
        if (active) setUpcomingLoading(false);
      }
    };
    void fetchUpcomingMovies();
    return () => { active = false; };
  }, [axios]);

  // A portrait poster is not suitable as a full-width hero image.
  // Never allow upcoming entries to replace a scheduled version of a movie.
  const scheduledCandidates = useMemo(
    () => scheduledMovies.filter((item) => Boolean(item.backdrop_path || item.backdropPath || item.poster_path || item.posterPath)),
    [scheduledMovies]
  );
  const upcomingCandidates = useMemo(() => {
    const scheduledIds = new Set(scheduledMovies.map(getIdentity));
    return upcomingMovies.filter((item) =>
      Boolean(item.backdrop_path || item.backdropPath) &&
      !scheduledIds.has(getIdentity(item))
    );
  }, [upcomingMovies, scheduledMovies]);

  useEffect(() => {
    // Wait for scheduled shows before deciding whether TMDB is needed.
    if (showsLoading) return;
    if (scheduledCandidates.length === 0 && upcomingLoading) return;
    setSelectedMovies(chooseHeroMovies(scheduledCandidates, upcomingCandidates));
    setActiveIndex(0);
    setFailedImages({});
  }, [scheduledCandidates, upcomingCandidates, upcomingLoading, showsLoading, city]);

  const heroMovies = selectedMovies.filter((item) => !failedImages[item.heroId]);
  const movieCount = heroMovies.length;

  useEffect(() => {
    setActiveIndex((current) => (movieCount ? current % movieCount : 0));
  }, [movieCount]);

  useEffect(() => {
    if (movieCount <= 1) return undefined;
    const interval = setInterval(() => {
      setActiveIndex((current) => (current + 1) % movieCount);
    }, ROTATION_INTERVAL);
    return () => clearInterval(interval);
  }, [movieCount]);

  const previousMovie = () => {
    if (movieCount > 1) {
      setActiveIndex((current) => (current - 1 + movieCount) % movieCount);
    }
  };
  const nextMovie = () => {
    if (movieCount > 1) {
      setActiveIndex((current) => (current + 1) % movieCount);
    }
  };

  const movie = movieCount ? heroMovies[activeIndex % movieCount] : null;
  const isScheduled = Boolean(movie?.isScheduled);
  const hasLandscapeBackdrop = Boolean(movie?.backdrop_path || movie?.backdropPath);
  const backdrop = getBackdropUrl(movie?.backdrop_path || movie?.backdropPath || movie?.poster_path || movie?.posterPath);
  const isLoading = (showsLoading || (scheduledCandidates.length === 0 && upcomingLoading)) && movieCount === 0;

  const goTo = (path) => {
    navigate(path);
    window.scrollTo(0, 0);
  };

  const handlePrimaryAction = () => {
    if (isScheduled && movie) {
      goTo(`/movies/${encodeURIComponent(getMovieId(movie))}`);
    } else {
      goTo("/movies?tab=coming-soon");
    }
  };

  return (
    <section
      className="hero-section relative isolate flex min-h-[620px] w-full items-center overflow-hidden bg-[#09090b] pb-28 pt-24 sm:min-h-[660px] sm:pt-28 md:h-[85svh] md:min-h-[650px] md:max-h-[850px] md:pb-20 md:pt-24 lg:h-screen"
    >
      {/* Full-bleed landscape artwork, never a stretched portrait poster. */}
      {backdrop && (
        <img
          key={movie.heroId}
          src={backdrop}
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          onError={() => {
            setFailedImages((current) => ({ ...current, [movie.heroId]: true }));
          }}
          className={`pointer-events-none absolute inset-0 -z-10 h-full w-full ${hasLandscapeBackdrop ? "object-cover object-center" : "object-contain object-right opacity-70"}`}
        />
      )}

      {/* Readable text without hiding the entire right-hand artwork. */}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-black/95 via-black/65 to-black/20" />
      <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-[#09090b] via-transparent to-black/25" />

      <div className="relative z-10 flex w-full min-w-0 flex-col items-start gap-3 px-5 sm:gap-4 sm:px-8 md:px-16 lg:px-24 xl:px-36">
        {isLoading ? (
          <div className="flex w-full max-w-2xl animate-pulse flex-col gap-5" aria-label="Loading featured movies">
            <div className="h-7 w-40 rounded-full bg-white/15" />
            <div className="h-14 w-3/4 rounded-lg bg-white/15" />
            <div className="h-5 w-48 rounded-lg bg-white/10" />
            <div className="h-24 w-full rounded-lg bg-white/10" />
            <div className="h-12 w-40 rounded-full bg-white/15" />
          </div>
        ) : (
          <>
            <span className="max-w-full rounded-full border border-white/20 bg-black/30 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-100 backdrop-blur-md sm:px-4 sm:text-xs">
              {isScheduled ? `Now Showing in ${city}` : movie ? "Upcoming Movie" : "Quick Show"}
            </span>

            <h1 className="max-w-[650px] break-words text-[clamp(1.8rem,5vw,3.5rem)] font-extrabold leading-[1.12] tracking-tight text-white drop-shadow-lg">
              {movie?.title || "Discover Your Next Movie"}
            </h1>

            {movie ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-100 sm:gap-3 sm:text-sm">
                  {movie.release_date && (
                    <span className="flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-2.5 py-1.5 backdrop-blur-sm sm:px-3">
                      <CalendarDays className="h-4 w-4" />
                      {getReleaseDate(movie.release_date)}
                    </span>
                  )}
                  {movie.original_language === "hi" && (
                    <span className="rounded-full border border-white/15 bg-black/35 px-2.5 py-1.5 sm:px-3">Hindi</span>
                  )}
                  {isScheduled && movie.vote_average != null && Number.isFinite(Number(movie.vote_average)) && (
                    <span className="rounded-full border border-amber-300/20 bg-black/35 px-2.5 py-1.5 sm:px-3">
                      ⭐ {Number(movie.vote_average).toFixed(1)}/10
                    </span>
                  )}
                </div>
                <p className="max-w-xl overflow-hidden text-sm leading-6 text-gray-100 drop-shadow-md sm:leading-7 md:text-base [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:4]">
                  {movie.overview || (isScheduled ? `Book tickets for this movie in ${city}.` : "Discover this upcoming movie on Quick Show.")}
                </p>
              </>
            ) : (
              <p className="max-w-xl text-sm leading-7 text-gray-200">
                {showsError || upcomingError
                  ? "Movies are temporarily unavailable. Explore our movie collection."
                  : "Explore upcoming releases and discover your next cinema experience."}
              </p>
            )}

            <button
              type="button"
              onClick={movie ? handlePrimaryAction : () => goTo("/movies")}
              className="group mt-2 inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-black/20 transition-all duration-300 hover:bg-primary-dull hover:shadow-xl sm:px-7 sm:py-3.5"
            >
              {isScheduled ? "Book Tickets" : movie ? "Explore Upcoming" : "Explore Movies"}
              <ArrowRight className="h-5 w-5 shrink-0 transition-transform duration-300 group-hover:translate-x-1" />
            </button>

            {isScheduled && (
              <button
                type="button"
                onClick={() => goTo("/movies")}
                className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-white/85 transition hover:text-white"
              >
                <Film className="h-4 w-4 shrink-0" />
                View More Movies
              </button>
            )}
          </>
        )}
      </div>

      {movieCount > 1 && (
        <div className="absolute bottom-14 right-4 z-20 flex items-center gap-2 sm:bottom-12 sm:right-8 sm:gap-3 md:right-16 lg:right-24 xl:right-36">
          <button type="button" onClick={previousMovie} aria-label="Previous movie" className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/40 text-white backdrop-blur-md transition hover:bg-white/20 sm:h-11 sm:w-11">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="min-w-12 text-center text-xs font-medium text-white sm:text-sm">
            {activeIndex + 1} / {movieCount}
          </span>
          <button type="button" onClick={nextMovie} aria-label="Next movie" className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/40 text-white backdrop-blur-md transition hover:bg-white/20 sm:h-11 sm:w-11">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      )}

      {movieCount > 1 && (
        <div className="absolute bottom-5 left-1/2 z-20 flex max-w-[85vw] -translate-x-1/2 items-center gap-2 overflow-x-auto">
          {heroMovies.map((item, index) => (
            <button
              type="button"
              key={item.heroId}
              onClick={() => setActiveIndex(index)}
              aria-label={`Show ${item.title}`}
              aria-current={index === activeIndex ? "true" : undefined}
              className={`h-2 shrink-0 rounded-full transition-all duration-300 ${index === activeIndex ? "w-7 bg-white" : "w-2 bg-white/40 hover:bg-white/70"}`}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export default HeroSection;

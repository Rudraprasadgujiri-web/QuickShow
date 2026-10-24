
import React, { useMemo, useState } from "react";
import MovieCard from "../components/MovieCard";
import BlurCircle from "../components/BlurCircle";
import { useAppContext } from "../context/AppContext";
import {
  Clapperboard,
  CalendarDays,
  Film,
  ArrowRight,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

const getMovieId = (movie) =>
  movie?._id ?? movie?.id ?? movie?.tmdbId;

const getMovieFromItem = (item) => {
  if (!item || typeof item !== "object") {
    return null;
  }

  if (
    item.movie &&
    typeof item.movie === "object"
  ) {
    return item.movie;
  }

  return item;
};

const isVisibleMovie = (movie) =>
  movie &&
  typeof movie === "object" &&
  movie.isListed !== false &&
  movie.isArchived !== true &&
  Boolean(getMovieId(movie));

const getReleaseTime = (movie) => {
  const releaseDate =
    movie?.release_date ||
    movie?.releaseDate;

  if (!releaseDate) return NaN;

  return new Date(
    `${String(releaseDate).slice(0, 10)}T00:00:00`
  ).getTime();
};

const Movies = () => {
  const navigate = useNavigate();

  const {
    cityShows = [],
    shows = [],
    upcomingMovies = [],
    selectedLocation,
    image_base_url = "",
  } = useAppContext();

  const city = selectedLocation?.city || "your city";

  const [activeSection, setActiveSection] =
    useState("now");

  // ==========================================
  // NOW SHOWING MOVIES
  // ==========================================

  const nowShowingMovies = useMemo(() => {
    const uniqueMovies = new Map();
    const now = Date.now();
    const selectedCity = city.trim().toLowerCase();

    // Prefer city-specific shows when available.
    // Otherwise inspect the general show collection.
    const records =
      Array.isArray(cityShows) &&
      cityShows.length > 0
        ? cityShows
        : Array.isArray(shows)
          ? shows
          : [];

    for (const item of records) {
      if (!item || typeof item !== "object") {
        continue;
      }

      const movie = getMovieFromItem(item);

      if (!isVisibleMovie(movie)) {
        continue;
      }

      // If a record contains a scheduled show,
      // only display it when the show is upcoming.
      if (item.showDateTime) {
        const showTime = new Date(
          item.showDateTime
        ).getTime();

        if (
          !Number.isFinite(showTime) ||
          showTime <= now
        ) {
          continue;
        }

        if (
          item.city &&
          selectedCity &&
          item.city.trim().toLowerCase() !==
            selectedCity
        ) {
          continue;
        }
      }

      const movieId = String(getMovieId(movie));

      if (!uniqueMovies.has(movieId)) {
        uniqueMovies.set(movieId, movie);
      }
    }

    return [...uniqueMovies.values()];
  }, [cityShows, shows, city]);

  // ==========================================
  // COMING SOON MOVIES
  // ==========================================

  const comingSoonMovies = useMemo(() => {
    const uniqueMovies = new Map();
    const now = Date.now();

    // The upcomingMovies collection can be
    // supplied by AppContext from TMDB.
    const records = Array.isArray(upcomingMovies)
      ? upcomingMovies
      : [];

    for (const item of records) {
      const movie = getMovieFromItem(item);

      if (!isVisibleMovie(movie)) {
        continue;
      }

      const releaseTime = getReleaseTime(movie);

      if (
        !Number.isFinite(releaseTime) ||
        releaseTime <= now
      ) {
        continue;
      }

      const movieId = String(getMovieId(movie));

      // Avoid repeating a currently bookable movie.
      if (
        nowShowingMovies.some(
          (current) =>
            String(getMovieId(current)) === movieId
        )
      ) {
        continue;
      }

      if (!uniqueMovies.has(movieId)) {
        uniqueMovies.set(movieId, movie);
      }
    }

    return [...uniqueMovies.values()].sort(
      (a, b) =>
        getReleaseTime(a) - getReleaseTime(b)
    );
  }, [upcomingMovies, nowShowingMovies]);

  const handleUpcomingMovie = (movie) => {
    const movieId = getMovieId(movie);

    if (!movieId) return;

    // Upcoming movie details need a public
    // movie-details endpoint supporting TMDB IDs.
    // Until that endpoint exists, this card
    // remains informational.
    navigate(
      `/movies/${encodeURIComponent(
        String(movieId)
      )}`
    );
    window.scrollTo(0, 0);
  };

  const displayedMovies =
    activeSection === "now"
      ? nowShowingMovies
      : comingSoonMovies;

  return (
    <div
      className="
        relative min-h-[80vh]
        overflow-hidden
        px-5 pb-24 pt-32
        sm:px-8
        md:px-12
        lg:px-16
        xl:px-20
      "
    >
      <BlurCircle top="150px" left="0px" />
      <BlurCircle bottom="50px" right="50px" />

      <div className="relative z-10 mx-auto max-w-[1150px]">
        {/* PAGE HEADING */}

        <div className="mb-8">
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

        {/* ======================================
            MOVIE SECTION TABS
        ====================================== */}

        <div className="mb-9 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setActiveSection("now")}
            className={`flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition ${
              activeSection === "now"
                ? "bg-primary text-white"
                : "border border-white/15 bg-white/5 text-gray-300 hover:bg-white/10"
            }`}
          >
            <Clapperboard className="h-4 w-4" />
            Now Showing
            <span className="rounded-full bg-black/20 px-2 py-0.5 text-xs">
              {nowShowingMovies.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveSection("upcoming")
            }
            className={`flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition ${
              activeSection === "upcoming"
                ? "bg-primary text-white"
                : "border border-white/15 bg-white/5 text-gray-300 hover:bg-white/10"
            }`}
          >
            <CalendarDays className="h-4 w-4" />
            Coming Soon
            <span className="rounded-full bg-black/20 px-2 py-0.5 text-xs">
              {comingSoonMovies.length}
            </span>
          </button>
        </div>

        {/* SECTION TITLE */}

        <div className="mb-6">
          <h2 className="text-xl font-bold text-white sm:text-2xl">
            {activeSection === "now"
              ? `Now Showing in ${city}`
              : "Coming Soon"}
          </h2>

          <p className="mt-2 text-sm text-gray-400">
            {activeSection === "now"
              ? `Movies currently scheduled in ${city}.`
              : "Discover movies scheduled for future release."}
          </p>
        </div>

        {/* ======================================
            NOW SHOWING MOVIE CARDS
        ====================================== */}

        {activeSection === "now" &&
          displayedMovies.length > 0 && (
            <div
              className="
                grid grid-cols-2
                justify-items-center
                gap-x-3 gap-y-6
                sm:gap-x-4
                md:grid-cols-3
                lg:grid-cols-4
                lg:gap-x-5
                lg:gap-y-7
              "
            >
              {displayedMovies.map((movie) => (
                <MovieCard
                  key={String(getMovieId(movie))}
                  movie={movie}
                />
              ))}
            </div>
          )}

        {/* ======================================
            COMING SOON MOVIE CARDS
        ====================================== */}

        {activeSection === "upcoming" &&
          displayedMovies.length > 0 && (
            <div
              className="
                grid grid-cols-2
                gap-x-3 gap-y-7
                sm:gap-x-4
                md:grid-cols-3
                lg:grid-cols-4
                lg:gap-x-5
              "
            >
              {displayedMovies.map((movie) => {
                const movieId = getMovieId(movie);

                const poster = movie.poster_path
                  ? movie.poster_path.startsWith("http")
                    ? movie.poster_path
                    : `${image_base_url}${movie.poster_path}`
                  : "/placeholder.png";

                const releaseDate =
                  movie.release_date ||
                  movie.releaseDate;

                return (
                  <div
                    key={String(movieId)}
                    className="group min-w-0"
                  >
                    <div className="relative aspect-[2/3] overflow-hidden rounded-2xl border border-white/10 bg-[#17171d]">
                      <img
                        src={poster}
                        alt={`${movie.title} poster`}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.onerror =
                            null;
                          event.currentTarget.src =
                            "/placeholder.png";
                        }}
                      />

                      <div className="absolute left-3 top-3 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
                        Coming Soon
                      </div>
                    </div>

                    <div className="mt-4">
                      <h3 className="line-clamp-2 text-base font-semibold text-white">
                        {movie.title}
                      </h3>

                      <p className="mt-2 flex items-center gap-2 text-sm text-gray-400">
                        <CalendarDays className="h-4 w-4 text-primary" />

                        {new Date(
                          releaseDate
                        ).toLocaleDateString(
                          "en-IN",
                          {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          }
                        )}
                      </p>

                      <span className="mt-3 inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-4 py-2 text-xs font-semibold text-primary">
                        <Film className="h-4 w-4" />
                        Coming Soon
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

        {/* ======================================
            EMPTY STATES
        ====================================== */}

        {displayedMovies.length === 0 && (
          <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] px-6 text-center">
            {activeSection === "now" ? (
              <Clapperboard className="mb-5 h-12 w-12 text-gray-500" />
            ) : (
              <CalendarDays className="mb-5 h-12 w-12 text-gray-500" />
            )}

            <h2 className="text-lg font-semibold text-white">
              {activeSection === "now"
                ? `No movies available in ${city}`
                : "No upcoming movies available"}
            </h2>

            <p className="mt-3 max-w-md text-sm leading-6 text-gray-400">
              {activeSection === "now"
                ? "There are currently no upcoming movie shows scheduled in this city. Please select another city or check back later."
                : "Upcoming movie data is not available yet. Connect the TMDB upcoming movies endpoint to display future releases."}
            </p>
          </div>
        )}

        {/* ======================================
            BOTTOM NAVIGATION
        ====================================== */}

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

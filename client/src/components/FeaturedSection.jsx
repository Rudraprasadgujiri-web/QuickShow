
import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Clapperboard, CalendarDays } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAppContext } from "../context/AppContext";
import MovieCard from "./MovieCard";

const MAX_MOVIES = 4;
const STORAGE_KEY = "quickshow-home-upcoming-selection";

const getMovieId = (movie) =>
  String(movie?._id ?? movie?.id ?? movie?.tmdbId ?? "");

const shuffleMovies = (movies) => {
  const shuffled = [...movies];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [shuffled[i], shuffled[j]] = [
      shuffled[j],
      shuffled[i],
    ];
  }

  return shuffled;
};

const chooseUpcomingMovies = (movies) => {
  let previousIds = [];

  try {
    const stored = JSON.parse(
      sessionStorage.getItem(STORAGE_KEY) || "[]"
    );

    if (Array.isArray(stored)) {
      previousIds = stored.map(String);
    }
  } catch {
    previousIds = [];
  }

  const previousSet = new Set(previousIds);

  const freshMovies = shuffleMovies(
    movies.filter(
      (movie) => !previousSet.has(getMovieId(movie))
    )
  );

  const repeatedMovies = shuffleMovies(
    movies.filter((movie) =>
      previousSet.has(getMovieId(movie))
    )
  );

  const selected = [
    ...freshMovies,
    ...repeatedMovies,
  ].slice(0, MAX_MOVIES);

  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(selected.map(getMovieId))
    );
  } catch {
    // Browser storage may be unavailable.
  }

  return selected;
};

const FeaturedSection = () => {
  const navigate = useNavigate();

  const {
    cityShows = [],
    upcomingMovies = [],
    selectedLocation,
  } = useAppContext();

  const city = selectedLocation?.city || "Mumbai";

  // Get up to four unique movies with active shows.
  const featuredMovies = useMemo(() => {
    const uniqueMovies = new Map();
    const now = Date.now();

    for (const show of cityShows || []) {
      if (!show?.movie || typeof show.movie !== "object") {
        continue;
      }

      const showTime = new Date(show.showDateTime).getTime();

      if (!Number.isFinite(showTime) || showTime < now) {
        continue;
      }

      const movie = show.movie;
      const movieId = getMovieId(movie);

      if (!movieId) continue;

      if (!uniqueMovies.has(movieId)) {
        uniqueMovies.set(movieId, movie);
      }

      if (uniqueMovies.size === MAX_MOVIES) {
        break;
      }
    }

    return Array.from(uniqueMovies.values());
  }, [cityShows]);

  // Collect ALL unique future releases first.
  const allUpcomingMovies = useMemo(() => {
    const uniqueMovies = new Map();
    const now = Date.now();

    for (const movie of upcomingMovies || []) {
      if (!movie || typeof movie !== "object") {
        continue;
      }

      const movieId = getMovieId(movie);
      if (!movieId) continue;

      const releaseDate =
        movie.release_date ?? movie.releaseDate;

      if (releaseDate) {
        const releaseTime = new Date(releaseDate).getTime();

        if (
          Number.isFinite(releaseTime) &&
          releaseTime < now
        ) {
          continue;
        }
      }

      if (!uniqueMovies.has(movieId)) {
        uniqueMovies.set(movieId, movie);
      }
    }

    return Array.from(uniqueMovies.values());
  }, [upcomingMovies]);

  const [featuredUpcomingMovies, setFeaturedUpcomingMovies] =
    useState([]);

  // Randomize once when the upcoming list becomes available.
  // Avoid randomizing during ordinary component re-renders.
  useEffect(() => {
    if (allUpcomingMovies.length === 0) {
      setFeaturedUpcomingMovies([]);
      return;
    }

    setFeaturedUpcomingMovies(
      chooseUpcomingMovies(allUpcomingMovies)
    );
  }, [allUpcomingMovies]);

  const handleViewAll = () => {
    navigate("/movies");
    window.scrollTo(0, 0);
  };

  const handleViewAllUpcoming = () => {
    navigate("/movies?tab=coming-soon");
    window.scrollTo(0, 0);
  };

  return (
    <div className="w-full bg-[#09090b]">
      {/* NOW SHOWING */}
      <section
        className="
          w-full px-4 py-10
          sm:px-8 sm:py-12
          md:px-16 lg:px-24 xl:px-36
        "
      >
        <div
          className="
            mb-7 flex flex-wrap items-center
            justify-between gap-4 sm:mb-8
          "
        >
          <div>
            <p
              className="
                mb-2 text-xs font-semibold
                uppercase tracking-[0.2em]
                text-primary
              "
            >
              Quick Show
            </p>

            <h2
              className="
                text-xl font-bold text-white
                sm:text-2xl md:text-3xl
              "
            >
              Now Showing in {city}
            </h2>

            <p className="mt-2 text-sm text-gray-400">
              Discover movies playing near your selected city.
            </p>
          </div>

          {featuredMovies.length > 0 && (
            <button
              type="button"
              onClick={handleViewAll}
              className="
                flex min-h-11 items-center gap-2
                text-sm font-medium text-primary
                transition hover:opacity-80
              "
            >
              View All
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>

        {featuredMovies.length > 0 ? (
          <div
            className="
              grid grid-cols-2 gap-x-3 gap-y-6
              sm:gap-6 md:grid-cols-3 lg:grid-cols-4
            "
          >
            {featuredMovies.map((movie) => (
              <MovieCard
                key={getMovieId(movie)}
                movie={movie}
              />
            ))}
          </div>
        ) : (
          <div
            className="
              flex min-h-[260px] flex-col
              items-center justify-center rounded-2xl
              border border-white/10 bg-white/[0.03]
              px-6 py-10 text-center
            "
          >
            <Clapperboard
              className="mb-4 h-12 w-12 text-gray-500"
            />

            <h3 className="text-lg font-semibold text-white">
              No movies available in {city}
            </h3>

            <p
              className="
                mt-2 max-w-md text-sm
                leading-6 text-gray-400
              "
            >
              There are currently no upcoming movie shows
              scheduled in this city. Please choose another
              city or check back later.
            </p>
          </div>
        )}
      </section>

      {/* UPCOMING MOVIES */}
      <section
        className="
          w-full px-4 pb-14 pt-6
          sm:px-8 sm:pb-16
          md:px-16 lg:px-24 xl:px-36
        "
      >
        <div
          className="
            mb-7 flex flex-wrap items-center
            justify-between gap-4 sm:mb-8
          "
        >
          <div>
            <p
              className="
                mb-2 text-xs font-semibold
                uppercase tracking-[0.2em]
                text-primary
              "
            >
              Coming Soon
            </p>

            <h2
              className="
                text-xl font-bold text-white
                sm:text-2xl md:text-3xl
              "
            >
              Upcoming Movies
            </h2>

            <p className="mt-2 text-sm text-gray-400">
              Discover upcoming releases in cinemas.
            </p>
          </div>

          <button
            type="button"
            onClick={handleViewAllUpcoming}
            className="
              flex min-h-11 items-center gap-2
              text-sm font-medium text-primary
              transition hover:opacity-80
            "
          >
            View All
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        {featuredUpcomingMovies.length > 0 ? (
          <div
            className="
              grid grid-cols-2 gap-x-3 gap-y-6
              sm:gap-6 md:grid-cols-3 lg:grid-cols-4
            "
          >
            {featuredUpcomingMovies.map((movie) => (
              <MovieCard
                key={getMovieId(movie)}
                movie={movie}
                isComingSoon={true}
              />
            ))}
          </div>
        ) : (
          <div
            className="
              flex min-h-[200px] flex-col
              items-center justify-center rounded-2xl
              border border-white/10 bg-white/[0.03]
              px-6 py-10 text-center
            "
          >
            <CalendarDays
              className="mb-4 h-10 w-10 text-gray-500"
            />

            <h3 className="text-lg font-semibold text-white">
              No upcoming movies available
            </h3>

            <p className="mt-2 text-sm text-gray-400">
              Please check back for upcoming releases.
            </p>
          </div>
        )}
      </section>
    </div>
  );
};

export default FeaturedSection;

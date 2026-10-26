
import React, { useEffect, useState } from "react";
import { CalendarDays, Film } from "lucide-react";
import { useNavigate } from "react-router-dom";

const API_BASE = (
  import.meta.env.VITE_BASE_URL || ""
).replace(/\/+$/, "");

const MAX_UPCOMING_MOVIES = 4;
const STORAGE_KEY = "quickshow-previous-bollywood-movies";

const getMovieId = (movie) =>
  String(movie?.id ?? movie?._id ?? movie?.tmdbId ?? "");

const getPoster = (path) => {
  if (!path) return null;

  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  return `https://image.tmdb.org/t/p/w780/${String(
    path
  ).replace(/^\/+/, "")}`;
};

// Fisher-Yates shuffle.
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

// Choose up to four movies, preferring movies that
// were not displayed on the previous page refresh.
const selectRandomMovies = (movies) => {
  const uniqueMovies = Array.from(
    new Map(
      movies
        .filter((movie) => getMovieId(movie))
        .map((movie) => [getMovieId(movie), movie])
    ).values()
  );

  let previousIds = [];

  try {
    previousIds = JSON.parse(
      sessionStorage.getItem(STORAGE_KEY) || "[]"
    );

    if (!Array.isArray(previousIds)) {
      previousIds = [];
    }
  } catch {
    previousIds = [];
  }

  const previousSet = new Set(previousIds);

  const freshMovies = shuffleMovies(
    uniqueMovies.filter(
      (movie) => !previousSet.has(getMovieId(movie))
    )
  );

  const repeatedMovies = shuffleMovies(
    uniqueMovies.filter(
      (movie) => previousSet.has(getMovieId(movie))
    )
  );

  const selected = [
    ...freshMovies,
    ...repeatedMovies,
  ].slice(0, MAX_UPCOMING_MOVIES);

  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(selected.map(getMovieId))
    );
  } catch {
    // Continue normally if browser storage is unavailable.
  }

  return selected;
};

const UpcomingBollywoodSection = () => {
  const navigate = useNavigate();

  const [movies, setMovies] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const loadMovies = async () => {
      try {
        setLoading(true);

        const response = await fetch(
          `${API_BASE}/api/show/upcoming`
        );

        if (!response.ok) {
          throw new Error(
            "Unable to fetch upcoming movies"
          );
        }

        const data = await response.json();

        if (!active) return;

        const upcoming = Array.isArray(data.movies)
          ? data.movies
          : [];

        // Only Hindi-language upcoming movies.
        const hindiMovies = upcoming.filter(
          (movie) =>
            movie.original_language === "hi"
        );

        // Random selection on each homepage load.
        setMovies(selectRandomMovies(hindiMovies));
      } catch (error) {
        console.error(
          "Upcoming Bollywood movies error:",
          error
        );

        if (active) {
          setMovies([]);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadMovies();

    return () => {
      active = false;
    };
  }, []);

  const handleViewAll = () => {
    navigate("/releases");
    window.scrollTo(0, 0);
  };

  if (!loading && movies.length === 0) {
    return null;
  }

  return (
    <section
      className="
        bg-[#09090b]
        px-5 py-14 text-white
        sm:px-8 md:px-16
        lg:px-24 xl:px-36
      "
    >
      {/* Section heading */}
      <div
        className="
          mb-8 flex flex-wrap
          items-center justify-between gap-4
        "
      >
        <div>
          <h2
            className="
              text-2xl font-bold
              sm:text-3xl
            "
          >
            Upcoming{" "}
            <span className="text-[#f84565]">
              Bollywood Movies
            </span>
          </h2>

          <p className="mt-2 text-sm text-gray-400">
            Discover upcoming Hindi movies.
          </p>
        </div>

        <button
          type="button"
          onClick={handleViewAll}
          className="
            text-sm font-semibold
            text-[#f84565]
            transition hover:text-white
          "
        >
          View All
        </button>
      </div>

      {/* Loading skeleton */}
      {loading ? (
        <div
          className="
            grid grid-cols-2 gap-5
            sm:grid-cols-3 lg:grid-cols-4
          "
        >
          {Array.from({
            length: MAX_UPCOMING_MOVIES,
          }).map((_, index) => (
            <div
              key={index}
              className="
                aspect-[2/3]
                animate-pulse
                rounded-xl bg-white/10
              "
            />
          ))}
        </div>
      ) : (
        <div
          className="
            grid grid-cols-2 gap-5
            sm:grid-cols-3 lg:grid-cols-4
          "
        >
          {movies.map((movie) => (
            <article
              key={getMovieId(movie)}
              className="
                overflow-hidden rounded-xl
                border border-white/10
                bg-[#15151d]
                transition-all duration-300
                hover:-translate-y-1
                hover:border-[#f84565]/40
                hover:shadow-xl
              "
            >
              {/* Movie poster */}
              <div
                className="
                  relative aspect-[2/3]
                  overflow-hidden
                "
              >
                {getPoster(movie.poster_path) ? (
                  <img
                    src={getPoster(movie.poster_path)}
                    alt={movie.title}
                    loading="lazy"
                    className="
                      h-full w-full object-cover
                      transition-transform duration-500
                      hover:scale-105
                    "
                  />
                ) : (
                  <div
                    className="
                      flex h-full items-center
                      justify-center text-gray-400
                    "
                  >
                    <Film size={32} />
                  </div>
                )}

                <span
                  className="
                    absolute left-3 top-3
                    rounded-full bg-[#f84565]
                    px-3 py-1.5
                    text-xs font-semibold text-white
                  "
                >
                  Coming Soon
                </span>
              </div>

              {/* Movie information */}
              <div className="p-4">
                <h3
                  className="
                    truncate text-base font-semibold
                  "
                  title={movie.title}
                >
                  {movie.title}
                </h3>

                <p
                  className="
                    mt-2 flex items-center
                    gap-2 text-xs text-gray-400
                  "
                >
                  <CalendarDays size={14} />
                  {movie.release_date || "Date TBA"}
                </p>

                <p
                  className="
                    mt-3 text-xs text-[#f84565]
                  "
                >
                  Booking opens when shows are added
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};

export default UpcomingBollywoodSection;

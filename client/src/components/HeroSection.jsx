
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

const getMovieId = (movie) =>
  String(
    movie?._id ??
    movie?.id ??
    movie?.tmdbId ??
    movie?.title ??
    ""
  );

const getImageUrl = (path, size = "w1280") => {
  if (!path || typeof path !== "string") return null;

  if (/^https?:\/\//i.test(path)) return path;

  return `https://image.tmdb.org/t/p/${size}/${path.replace(/^\/+/, "")}`;
};

const getReleaseDate = (date) => {
  if (!date) return "Release date to be announced";

  const parsed = new Date(`${date.slice(0, 10)}T12:00:00`);

  if (Number.isNaN(parsed.getTime())) {
    return "Release date to be announced";
  }

  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const HeroSection = () => {
  const navigate = useNavigate();

  const {
    cityShows = [],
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

  // Get admin-scheduled movies for the selected city.
  const scheduledMovies = useMemo(() => {
    const unique = new Map();

    for (const show of cityShows) {
      const movie = show?.movie;

      if (!movie || typeof movie !== "object") continue;

      const id = getMovieId(movie);

      if (id && !unique.has(id)) {
        unique.set(id, {
          ...movie,
          heroId: `scheduled-${id}`,
          isScheduled: true,
        });
      }
    }

    return [...unique.values()];
  }, [cityShows]);

  // Fetch upcoming movies independently of admin shows.
  useEffect(() => {
    let active = true;

    const fetchUpcomingMovies = async () => {
      try {
        setUpcomingLoading(true);
        setUpcomingError("");

        const baseURL = (
          import.meta.env.VITE_BASE_URL || ""
        ).replace(/\/+$/, "");

        const endpoint = `${baseURL}/api/show/upcoming`;

        let data;

        if (axios && typeof axios.get === "function") {
          const response = await axios.get(endpoint);
          data = response.data;
        } else {
          const response = await fetch(endpoint);

          if (!response.ok) {
            throw new Error(
              `Upcoming movies request failed: ${response.status}`
            );
          }

          data = await response.json();
        }

        if (!data?.success) {
          throw new Error(
            data?.message || "Unable to load upcoming movies."
          );
        }

        if (!active) return;

        const unique = new Map();

        for (const movie of data.movies || []) {
          const id = getMovieId(movie);

          if (!id || unique.has(id)) continue;

          unique.set(id, {
            ...movie,
            heroId: `upcoming-${id}`,
            isScheduled: false,
          });
        }

        const allUpcoming = [...unique.values()];

        // Prefer Hindi-language movies.
        const hindiMovies = allUpcoming.filter(
          (movie) => movie.original_language === "hi"
        );

        const otherMovies = allUpcoming.filter(
          (movie) => movie.original_language !== "hi"
        );

        // Keep Hindi movies first, with other releases
        // available if TMDB returns too few Hindi films.
        setUpcomingMovies([
          ...hindiMovies,
          ...otherMovies,
        ]);
      } catch (error) {
        console.error(
          "Failed to fetch upcoming movies:",
          error
        );

        if (active) {
          setUpcomingError(
            "Upcoming movies are temporarily unavailable."
          );
        }
      } finally {
        if (active) setUpcomingLoading(false);
      }
    };

    fetchUpcomingMovies();

    return () => {
      active = false;
    };
  }, [axios]);

  // Combine scheduled and upcoming movies.
  // A scheduled movie should not appear twice.
  const heroMovies = useMemo(() => {
    const scheduledIds = new Set(
      scheduledMovies.map((movie) =>
        String(movie.tmdbId ?? movie.id ?? movie._id)
      )
    );

    const upcoming = upcomingMovies.filter(
      (movie) =>
        !scheduledIds.has(
          String(movie.tmdbId ?? movie.id ?? movie._id)
        )
    );

    return [...scheduledMovies, ...upcoming]
      .filter(
        (movie) =>
          movie.backdrop_path || movie.poster_path
      )
      .slice(0, 20);
  }, [scheduledMovies, upcomingMovies]);

  const movieCount = heroMovies.length;

  useEffect(() => {
    setActiveIndex(0);
  }, [city]);

  useEffect(() => {
    setActiveIndex((current) =>
      movieCount ? current % movieCount : 0
    );
  }, [movieCount]);

  useEffect(() => {
    if (movieCount <= 1) return;

    const interval = setInterval(() => {
      setActiveIndex(
        (current) => (current + 1) % movieCount
      );
    }, ROTATION_INTERVAL);

    return () => clearInterval(interval);
  }, [movieCount]);

  const previousMovie = () => {
    if (movieCount <= 1) return;

    setActiveIndex(
      (current) =>
        (current - 1 + movieCount) % movieCount
    );
  };

  const nextMovie = () => {
    if (movieCount <= 1) return;

    setActiveIndex(
      (current) => (current + 1) % movieCount
    );
  };

  const movie =
    movieCount > 0
      ? heroMovies[activeIndex % movieCount]
      : null;

  const isScheduled = Boolean(movie?.isScheduled);

  const backdropPath =
    movie?.backdrop_path || movie?.poster_path;

  const backdrop = getImageUrl(backdropPath);

  const imageFailed =
    movie && failedImages[movie.heroId];

  const isLoading =
    showsLoading &&
    upcomingLoading &&
    movieCount === 0;

  const goTo = (path) => {
    navigate(path);
    window.scrollTo(0, 0);
  };

  const handlePrimaryAction = () => {
    if (isScheduled && movie) {
      goTo(`/movies/${getMovieId(movie)}`);
    } else {
      goTo("/releases");
    }
  };

  return (
    <section
      className="
        hero-section relative flex
        h-[80svh] min-h-[560px]
        max-h-[850px] items-center
        overflow-hidden bg-[#09090b]
        sm:min-h-[600px] md:h-screen
      "
    >
      {/* Movie backdrop */}
      {backdrop && !imageFailed && (
        <img
          key={movie.heroId}
          src={backdrop}
          alt=""
          aria-hidden="true"
          width={1280}
          height={720}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          onError={() =>
            setFailedImages((current) => ({
              ...current,
              [movie.heroId]: true,
            }))
          }
          className="
            pointer-events-none absolute inset-0
            h-full w-full object-cover
            object-center
          "
        />
      )}

      {/* Dark cinematic gradients */}
      <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/20" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#09090b] via-transparent to-black/10" />

      {/* Soft background lighting */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_70%_30%,rgba(191,219,254,0.12),transparent_55%)]" />

      {/* Hero content */}
      <div
        className="
          relative z-10 flex w-full
          flex-col items-start gap-4
          px-5 pt-16
          sm:gap-5 sm:px-8
          md:px-16 lg:px-24 xl:px-36
        "
      >
        {isLoading ? (
          <div
            className="flex w-full max-w-2xl animate-pulse flex-col gap-5"
            aria-label="Loading featured movies"
          >
            <div className="h-7 w-44 rounded-full bg-white/15" />
            <div className="h-14 w-3/4 rounded-lg bg-white/15" />
            <div className="h-5 w-48 rounded-lg bg-white/10" />
            <div className="h-24 w-full rounded-lg bg-white/10" />
            <div className="h-12 w-40 rounded-full bg-white/15" />
          </div>
        ) : (
          <>
            {/* Movie status */}
            <span
              className="
                rounded-full border
                border-white/20 bg-white/10
                px-4 py-1.5 text-xs
                font-semibold uppercase
                tracking-[0.15em]
                text-gray-100 backdrop-blur-md
              "
            >
              {isScheduled
                ? `Now Showing in ${city}`
                : movie
                  ? "Upcoming Movie"
                  : "Quick Show"}
            </span>

            {/* Movie title */}
            <h1
              className="
                max-w-2xl text-3xl
                font-extrabold leading-tight
                tracking-tight text-white
                drop-shadow-lg
                sm:text-4xl md:text-5xl
                lg:text-6xl
              "
            >
              {movie?.title ||
                "Discover Your Next Movie"}
            </h1>

            {movie ? (
              <>
                {/* Movie details */}
                <div className="flex flex-wrap items-center gap-3 text-xs text-gray-100 sm:gap-4 sm:text-sm">
                  {movie.release_date && (
                    <span className="flex items-center gap-2 rounded-full border border-white/15 bg-black/25 px-3 py-1.5 backdrop-blur-sm">
                      <CalendarDays className="h-4 w-4" />
                      {getReleaseDate(movie.release_date)}
                    </span>
                  )}

                  {movie.original_language === "hi" && (
                    <span className="rounded-full border border-white/15 bg-black/25 px-3 py-1.5">
                      Hindi
                    </span>
                  )}

                  {isScheduled &&
                    movie.vote_average != null && (
                      <span className="rounded-full border border-amber-300/20 bg-black/25 px-3 py-1.5">
                        ⭐{" "}
                        {Number(
                          movie.vote_average
                        ).toFixed(1)}
                        /10
                      </span>
                    )}
                </div>

                {/* Movie description */}
                <p className="max-w-xl text-xs leading-6 text-gray-100 drop-shadow-md sm:text-sm sm:leading-7 md:text-base">
                  {movie.overview ||
                    (isScheduled
                      ? `Book tickets for this movie in ${city}.`
                      : "Discover this upcoming movie on Quick Show.")}
                </p>
              </>
            ) : (
              <p className="max-w-xl text-sm leading-7 text-gray-200">
                {showsError || upcomingError
                  ? "Movies are temporarily unavailable. Explore our movie collection."
                  : "Explore upcoming releases and discover your next cinema experience."}
              </p>
            )}

            {/* Primary button */}
            <button
              type="button"
              onClick={
                movie
                  ? handlePrimaryAction
                  : () => goTo("/movies")
              }
              className="
                group mt-1 flex cursor-pointer
                items-center gap-2 rounded-full
                bg-primary px-6 py-3
                text-xs font-semibold text-white
                shadow-lg shadow-black/20
                transition-all duration-300
                hover:-translate-y-0.5
                hover:bg-primary-dull
                hover:shadow-xl
                sm:px-7 sm:py-3.5 sm:text-sm
              "
            >
              {isScheduled
                ? "Book Tickets"
                : movie
                  ? "Explore Upcoming"
                  : "Explore Movies"}

              <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" />
            </button>

            {/* Secondary discovery button */}
            {isScheduled && (
              <button
                type="button"
                onClick={() => goTo("/releases")}
                className="flex items-center gap-2 text-sm font-medium text-white/85 transition hover:text-white"
              >
                <Film className="h-4 w-4" />
                View Upcoming Releases
              </button>
            )}
          </>
        )}
      </div>

      {/* Movie navigation */}
      {movieCount > 1 && (
        <div className="absolute bottom-12 right-5 z-20 flex items-center gap-3 sm:right-8 md:right-16 lg:right-24 xl:right-36">
          <button
            type="button"
            onClick={previousMovie}
            aria-label="Previous movie"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/35 text-white backdrop-blur-md transition hover:bg-white/20"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <span className="min-w-[48px] text-center text-sm font-medium text-white">
            {activeIndex + 1} / {movieCount}
          </span>

          <button
            type="button"
            onClick={nextMovie}
            aria-label="Next movie"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/35 text-white backdrop-blur-md transition hover:bg-white/20"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Navigation dots */}
      {movieCount > 1 && (
        <div className="absolute bottom-5 left-1/2 z-20 flex max-w-[80vw] -translate-x-1/2 items-center gap-2 overflow-x-auto">
          {heroMovies.map((item, index) => (
            <button
              type="button"
              key={item.heroId}
              onClick={() => setActiveIndex(index)}
              aria-label={`Show ${item.title}`}
              aria-current={
                index === activeIndex
                  ? "true"
                  : undefined
              }
              className={`h-2 shrink-0 rounded-full transition-all duration-300 ${
                index === activeIndex
                  ? "w-7 bg-white"
                  : "w-2 bg-white/40 hover:bg-white/70"
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export default HeroSection;

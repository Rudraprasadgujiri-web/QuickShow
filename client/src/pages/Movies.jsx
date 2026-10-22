
import React, { useMemo } from "react";
import MovieCard from "../components/MovieCard";
import BlurCircle from "../components/BlurCircle";
import { useAppContext } from "../context/AppContext";
import { Clapperboard } from "lucide-react";

const Movies = () => {
  const { cityShows, selectedLocation } = useAppContext();

  const city = selectedLocation?.city || "your city";

  const movies = useMemo(() => {
    const uniqueMovies = new Map();
    const now = Date.now();

    for (const item of cityShows || []) {
      if (!item || typeof item !== "object") {
        continue;
      }

      // Support both populated Show records
      // and direct Movie objects.
      const isShow = Boolean(
        item.showDateTime || item.movie !== undefined
      );

      const movie = isShow ? item.movie : item;

      if (!movie || typeof movie !== "object") {
        continue;
      }

      // Only filter by showtime when this item
      // actually represents a scheduled show.
      if (isShow) {
        const showTime = new Date(
          item.showDateTime
        ).getTime();

        if (!Number.isFinite(showTime) || showTime < now) {
          continue;
        }
      }

      // Exclude hidden or archived movies.
      if (
        movie.isListed === false ||
        movie.isArchived === true
      ) {
        continue;
      }

      const movieId =
        movie._id ??
        movie.id ??
        movie.tmdbId;

      if (!movieId) continue;

      // Group all languages, formats and showtimes
      // under one movie card.
      const key = String(movieId);

      if (!uniqueMovies.has(key)) {
        uniqueMovies.set(key, movie);
      }
    }

    return Array.from(uniqueMovies.values());
  }, [cityShows]);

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
        <div className="mb-8">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Quick Show
          </p>

          <h1 className="text-2xl font-bold text-white sm:text-3xl">
            Now Showing in {city}
          </h1>

          <p className="mt-2 text-sm text-gray-400">
            Explore movies currently scheduled in {city}.
          </p>
        </div>

        {movies.length > 0 ? (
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
            {movies.map((movie) => (
              <MovieCard
                key={String(
                  movie._id ??
                  movie.id ??
                  movie.tmdbId
                )}
                movie={movie}
              />
            ))}
          </div>
        ) : (
          <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] px-6 text-center">
            <Clapperboard className="mb-5 h-12 w-12 text-gray-500" />

            <h2 className="text-lg font-semibold text-white">
              No movies available in {city}
            </h2>

            <p className="mt-3 max-w-md text-sm leading-6 text-gray-400">
              There are currently no upcoming movie
              shows scheduled in this city.
              Please select another city or
              check back later.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Movies;

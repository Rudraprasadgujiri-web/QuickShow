
import React, { useMemo } from "react";
import MovieCard from "../components/MovieCard";
import BlurCircle from "../components/BlurCircle";
import { useAppContext } from "../context/AppContext";
import { Clapperboard } from "lucide-react";

const Movies = () => {
  const { cityShows, selectedLocation } = useAppContext();

  // Get unique movies with upcoming shows in the selected city
  const movies = useMemo(() => {
    const uniqueMovies = new Map();
    const now = Date.now();

    for (const show of cityShows || []) {
      if (!show.movie || typeof show.movie !== "object") {
        continue;
      }

      const showTime = new Date(show.showDateTime).getTime();

      // Skip expired or invalid showtimes
      if (!Number.isFinite(showTime) || showTime < now) {
        continue;
      }

      const movie = show.movie;

      const movieId =
        movie._id ??
        movie.id ??
        movie.tmdbId;

      if (!movieId) continue;

      const key = String(movieId);

      if (!uniqueMovies.has(key)) {
        uniqueMovies.set(key, movie);
      }
    }

    return Array.from(uniqueMovies.values());
  }, [cityShows]);

  return (
    <div
      className="relative my-40 mb-60 min-h-[80vh]
        overflow-hidden px-6 md:px-16
        lg:px-40 xl:px-44"
    >
      <BlurCircle top="150px" left="0px" />
      <BlurCircle bottom="50px" right="50px" />

      <div className="relative z-10">
        {/* Page heading */}
        <div className="mb-8">
          <p
            className="mb-2 text-xs font-semibold
              uppercase tracking-widest text-primary"
          >
            Quick Show
          </p>

          <h1
            className="text-2xl font-bold text-white
              sm:text-3xl"
          >
            Now Showing in {selectedLocation.city}
          </h1>

          <p className="mt-2 text-sm text-gray-400">
            Explore movies currently scheduled in{" "}
            {selectedLocation.city}.
          </p>
        </div>

        {/* Movie list */}
        {movies.length > 0 ? (
          <div
            className="grid grid-cols-2 gap-5
              sm:gap-6 md:grid-cols-3
              lg:grid-cols-4 xl:grid-cols-4"
          >
            {movies.map((movie) => (
              <MovieCard
                movie={movie}
                key={String(
                  movie._id ?? movie.id ?? movie.tmdbId
                )}
              />
            ))}
          </div>
        ) : (
          <div
            className="flex min-h-[400px]
              flex-col items-center
              justify-center rounded-2xl
              border border-white/10
              bg-white/[0.03] px-6 text-center"
          >
            <Clapperboard
              className="mb-5 h-14 w-14
                text-gray-500"
            />

            <h2
              className="text-xl font-semibold
                text-white"
            >
              No movies available in {selectedLocation.city}
            </h2>

            <p
              className="mt-3 max-w-md text-sm
                leading-6 text-gray-400"
            >
              There are currently no upcoming movie
              shows scheduled in this city.
              Please select another city or check back later.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Movies;

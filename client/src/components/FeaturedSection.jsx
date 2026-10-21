
import React, { useMemo } from "react";
import { ArrowRight, Clapperboard } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAppContext } from "../context/AppContext";
import MovieCard from "./MovieCard";

const FeaturedSection = () => {
  const navigate = useNavigate();

  const { cityShows, selectedLocation } = useAppContext();

  // Get unique movies with upcoming shows in the selected city
  const featuredMovies = useMemo(() => {
    const uniqueMovies = new Map();
    const now = Date.now();

    for (const show of cityShows || []) {
      if (!show.movie || typeof show.movie !== "object") {
        continue;
      }

      const showTime = new Date(show.showDateTime).getTime();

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

    return Array.from(uniqueMovies.values()).slice(0, 8);
  }, [cityShows]);

  const handleViewAll = () => {
    navigate("/movies");
    window.scrollTo(0, 0);
  };

  return (
    <section
      className="w-full bg-[#09090b] px-5
        py-12 sm:px-8 md:px-16
        lg:px-24 xl:px-36"
    >
      {/* Section heading */}
      <div
        className="mb-8 flex flex-wrap
          items-center justify-between gap-4"
      >
        <div>
          <p
            className="mb-2 text-xs font-semibold
              uppercase tracking-[0.2em]
              text-primary"
          >
            Quick Show
          </p>

          <h2
            className="text-2xl font-bold
              text-white sm:text-3xl"
          >
            Now Showing in {selectedLocation.city}
          </h2>

          <p className="mt-2 text-sm text-gray-400">
            Discover movies playing near your selected city.
          </p>
        </div>

        {featuredMovies.length > 0 && (
          <button
            type="button"
            onClick={handleViewAll}
            className="flex items-center gap-2
              text-sm font-medium text-primary
              transition hover:opacity-80"
          >
            View All
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Movie cards */}
      {featuredMovies.length > 0 ? (
        <div
          className="grid grid-cols-2 gap-4
            sm:gap-6 md:grid-cols-3
            lg:grid-cols-4 xl:grid-cols-4"
        >
          {featuredMovies.map((movie) => (
            <MovieCard
              key={String(
                movie._id ?? movie.id ?? movie.tmdbId
              )}
              movie={movie}
            />
          ))}
        </div>
      ) : (
        <div
          className="flex min-h-[260px]
            flex-col items-center
            justify-center rounded-2xl
            border border-white/10
            bg-white/[0.03] px-6 py-10
            text-center"
        >
          <Clapperboard
            className="mb-4 h-12 w-12
              text-gray-500"
          />

          <h3
            className="text-lg font-semibold
              text-white"
          >
            No movies available in {selectedLocation.city}
          </h3>

          <p
            className="mt-2 max-w-md
              text-sm leading-6 text-gray-400"
          >
            There are currently no upcoming movie
            shows scheduled in this city.
            Please choose another city or check back later.
          </p>
        </div>
      )}
    </section>
  );
};

export default FeaturedSection;

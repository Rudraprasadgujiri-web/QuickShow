
import React from "react";
import MovieCard from "../components/MovieCard";
import { useAppContext } from "../context/AppContext";
import { Heart, Film } from "lucide-react";
import { useNavigate } from "react-router-dom";

const Favorite = () => {
  const { favoriteMovies = [] } = useAppContext();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#09090b] text-white px-5 sm:px-8 md:px-16 lg:px-24 xl:px-36 pt-28 pb-20">

      {/* Section Heading */}
      <div className="mb-10">
        <div className="flex items-center gap-3">
          <Heart
            size={25}
            className="text-primary"
            fill="currentColor"
          />

          <h1 className="text-2xl sm:text-3xl font-semibold">
            My Favorites
          </h1>
        </div>

        <p className="mt-2 text-sm text-gray-400">
          Your favorite movies, all in one place.
        </p>
      </div>

      {/* Favorite Movies */}
      {favoriteMovies.length > 0 ? (
        <div className="flex flex-wrap gap-6 sm:gap-7 max-sm:justify-center">
          {favoriteMovies.map((movie) => (
            <MovieCard
              key={movie._id || movie.id || movie.tmdbId}
              movie={movie}
            />
          ))}
        </div>
      ) : (
        /* Empty Favorites */
        <div className="flex min-h-[55vh] flex-col items-center justify-center text-center">

          <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-white/5">
            <Film
              size={35}
              className="text-gray-500"
            />
          </div>

          <h2 className="text-xl font-semibold">
            No Favorite Movies Yet
          </h2>

          <p className="mt-3 max-w-md text-sm leading-6 text-gray-400">
            You haven't added any movies to your favorites.
            Explore movies and save the ones you like.
          </p>

          <button
            type="button"
            onClick={() => {
              navigate("/movies");
              window.scrollTo(0, 0);
            }}
            className="mt-6 rounded-full bg-primary px-6 py-3 text-sm font-medium text-white transition hover:bg-primary-dull"
          >
            Explore Movies
          </button>
        </div>
      )}
    </div>
  );
};

export default Favorite;

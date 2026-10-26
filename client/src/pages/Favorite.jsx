
import React, { useEffect } from "react";
import { Heart, Clapperboard, ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAppContext } from "../context/AppContext";
import MovieCard from "../components/MovieCard";
import BlurCircle from "../components/BlurCircle";

const Favorite = () => {
  const navigate = useNavigate();

  const {
    favoriteMovies = [],
    fetchFavoriteMovies,
    user,
  } = useAppContext();

  useEffect(() => {
    if (user && fetchFavoriteMovies) {
      fetchFavoriteMovies();
    }
  }, [user?.id, fetchFavoriteMovies]);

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
        <div className="mb-10">
          <div className="mb-3 flex items-center gap-3">
            <Heart
              className="h-8 w-8 fill-[#f43f68] text-[#f43f68]"
            />

            <h1 className="text-2xl font-bold text-white sm:text-3xl">
              My Favorites
            </h1>
          </div>

          <p className="text-sm text-gray-400">
            Your favorite movies, all in one place.
          </p>
        </div>

        {/* FAVORITE MOVIES */}
        {favoriteMovies.length > 0 ? (
          <div
            className="
              grid grid-cols-2
              gap-x-3 gap-y-8
              sm:gap-x-4
              md:grid-cols-3
              lg:grid-cols-4
              lg:gap-x-5
              lg:gap-y-9
            "
          >
            {favoriteMovies.map((movie) => {
              const movieData =
                movie.movie &&
                typeof movie.movie === "object"
                  ? movie.movie
                  : movie;

              const movieId =
                movieData._id ??
                movieData.id ??
                movieData.tmdbId;

              return (
                <div
                  key={String(movieId)}
                  className="relative min-w-0"
                >
                  {/* FAVORITE BADGE */}
                  <div
                    className="
                      pointer-events-none
                      absolute left-3 top-3 z-20
                      flex items-center gap-1.5
                      rounded-full bg-[#f43f68]
                      px-3 py-1.5
                      text-xs font-semibold text-white
                      shadow-lg
                    "
                  >
                    <Heart
                      size={13}
                      className="fill-white"
                    />
                    Favorite
                  </div>

                  {/* REUSE NORMAL MOVIE CARD */}
                  <MovieCard movie={movie} />
                </div>
              );
            })}
          </div>
        ) : (
          <div
            className="
              flex min-h-[350px]
              flex-col items-center justify-center
              rounded-2xl
              border border-white/10
              bg-white/[0.03]
              px-6 text-center
            "
          >
            <Clapperboard
              className="mb-5 h-12 w-12 text-gray-500"
            />

            <h2 className="text-lg font-semibold text-white">
              No Favorite Movies Yet
            </h2>

            <p
              className="
                mt-3 max-w-md
                text-sm leading-6 text-gray-400
              "
            >
              You haven't added any movies to your
              favorites yet. Explore movies and save
              your favorites here.
            </p>

            <button
              type="button"
              onClick={() => navigate("/movies")}
              className="
                mt-6 flex items-center gap-2
                rounded-full bg-[#f43f68]
                px-6 py-3
                text-sm font-semibold text-white
                transition hover:bg-[#e72f59]
              "
            >
              Explore Movies
              <ArrowRight size={17} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Favorite;


import React from "react";
import { StarIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAppContext } from "../context/AppContext";

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";

const MovieCard = ({ movie }) => {
  const navigate = useNavigate();
  const { image_base_url } = useAppContext();

  if (!movie) return null;

  // Supports both movie objects and populated show objects
  const movieData =
    movie.movie &&
    typeof movie.movie === "object"
      ? movie.movie
      : movie;

  const title =
    movieData.title ||
    movieData.original_title ||
    movieData.name ||
    "Untitled";

  // Prefer MongoDB ID for movie detail navigation
  const movieId =
    movieData._id ??
    movieData.id ??
    movieData.movieId ??
    (typeof movie.movie === "string"
      ? movie.movie
      : null);

  // Find the best available poster
  const posterPath =
    movieData.poster_path ||
    movieData.posterPath ||
    movieData.poster ||
    movieData.backdrop_path ||
    movieData.backdropPath;

  const imageBase = (
    image_base_url || TMDB_IMAGE_BASE
  ).replace(/\/+$/, "");

  const imageUrl = posterPath
    ? /^https?:\/\//i.test(posterPath)
      ? posterPath
      : `${imageBase}/${String(posterPath).replace(/^\/+/, "")}`
    : "/placeholder.png";

  // Movie rating
  const rawRating =
    movieData.vote_average ??
    movieData.voteAverage;

  const ratingValue =
    rawRating == null || rawRating === ""
      ? NaN
      : Number(rawRating);

  const rating = Number.isFinite(ratingValue)
    ? ratingValue.toFixed(1)
    : "N/A";

  const handleClick = () => {
    if (!movieId) {
      console.error("Movie ID is missing:", movie);
      return;
    }

    navigate(
      `/movies/${encodeURIComponent(String(movieId))}`
    );

    window.scrollTo(0, 0);
  };

  return (
    <div
      className="group relative aspect-[2/3] w-full
        max-w-[264px] overflow-hidden rounded-xl
        bg-gray-900 shadow-lg shadow-black/30
        transition-all duration-300
        hover:-translate-y-1 hover:shadow-xl"
    >
      {/* Movie poster */}
      <img
        src={imageUrl}
        alt={title}
        loading="lazy"
        onClick={handleClick}
        onError={(event) => {
          const img = event.currentTarget;

          if (!img.dataset.fallbackApplied) {
            img.dataset.fallbackApplied = "true";
            img.src = "/placeholder.png";
          }
        }}
        className="absolute left-0 top-0 block
          h-full w-full cursor-pointer
          object-cover object-center"
      />

      {/* Poster gradient */}
      <div
        className="pointer-events-none absolute inset-0
          bg-gradient-to-t from-black/95
          via-transparent to-black/10"
      />

      {/* Rating */}
      <div
        className="absolute right-3 top-3 flex
          items-center gap-1 rounded-full
          bg-black/70 px-2.5 py-1
          text-sm text-white"
      >
        <StarIcon
          className="h-4 w-4 fill-yellow-400
            text-yellow-400"
        />
        {rating}
      </div>

      {/* Movie details */}
      <div
        className="absolute inset-x-0 bottom-0
          z-10 p-4"
      >
        <h3
          className="truncate text-lg
            font-semibold text-white"
        >
          {title}
        </h3>

        <button
          type="button"
          onClick={handleClick}
          disabled={!movieId}
          className="mt-3 w-full rounded-lg
            bg-primary px-4 py-2.5
            text-sm font-medium text-white
            transition hover:bg-primary-dull
            disabled:cursor-not-allowed
            disabled:opacity-50"
        >
          Buy Tickets
        </button>
      </div>
    </div>
  );
};

export default MovieCard;

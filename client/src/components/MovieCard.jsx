
import React from "react";
import {
  Star,
  ThumbsUp,
  Users,
  CalendarDays,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAppContext } from "../context/AppContext";

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

// Format votes and likes
const formatCount = (value) => {
  if (value == null || value === "") return null;

  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    return null;
  }

  if (number >= 1000000) {
    return `${(number / 1000000).toFixed(1)}M`;
  }

  if (number >= 1000) {
    return `${(number / 1000).toFixed(1)}K`;
  }

  return String(Math.round(number));
};

const isAbsoluteUrl = (value) =>
  /^https?:\/\//i.test(value);

// HD movie poster URLs
const getPosterUrls = (posterPath, imageBaseUrl) => {
  if (!posterPath) {
    return {
      src: "/placeholder.png",
      srcSet: undefined,
    };
  }

  const path = String(posterPath).trim();

  if (isAbsoluteUrl(path)) {
    // Upgrade existing TMDB image URLs to HD.
    const tmdbMatch = path.match(
      /^https?:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)\/(.+)$/i
    );

    if (tmdbMatch) {
      const cleanPath = tmdbMatch[1];

      return {
        src: `${TMDB_IMAGE_BASE}/original/${cleanPath}`,
        srcSet: [
          `${TMDB_IMAGE_BASE}/w500/${cleanPath} 500w`,
          `${TMDB_IMAGE_BASE}/w780/${cleanPath} 780w`,
        ].join(", "),
      };
    }

    return {
      src: path,
      srcSet: undefined,
    };
  }

  const cleanPath = path.replace(/^\/+/, "");
  const configuredBase = String(
    imageBaseUrl || ""
  ).trim();

  // Prefer high-resolution TMDB poster images.
  if (
    !configuredBase ||
    /image\.tmdb\.org\/t\/p/i.test(configuredBase)
  ) {
    return {
      src: `${TMDB_IMAGE_BASE}/original/${cleanPath}`,
      srcSet: [
        `${TMDB_IMAGE_BASE}/w500/${cleanPath} 500w`,
        `${TMDB_IMAGE_BASE}/w780/${cleanPath} 780w`,
      ].join(", "),
    };
  }

  return {
    src: `${configuredBase.replace(/\/+$/, "")}/${cleanPath}`,
    srcSet: undefined,
  };
};

// Format release date
const formatReleaseDate = (date) => {
  if (!date) return "Date TBA";

  const parsed = new Date(
    `${String(date).slice(0, 10)}T12:00:00`
  );

  if (Number.isNaN(parsed.getTime())) {
    return "Date TBA";
  }

  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const MovieCard = ({
  movie,
  isComingSoon = false,
}) => {
  const navigate = useNavigate();
  const { image_base_url } = useAppContext();

  if (!movie) return null;

  const movieData =
    movie.movie && typeof movie.movie === "object"
      ? movie.movie
      : movie;

  const movieId =
    movieData._id ??
    movieData.id ??
    movieData.tmdbId ??
    movieData.movieId ??
    (typeof movie.movie === "string"
      ? movie.movie
      : null);

  const title =
    movieData.title ||
    movieData.original_title ||
    movieData.name ||
    "Untitled Movie";

  const posterPath =
    movieData.poster_path ||
    movieData.posterPath ||
    movieData.poster ||
    movieData.backdrop_path ||
    movieData.backdropPath;

  const {
    src: imageUrl,
    srcSet: posterSrcSet,
  } = getPosterUrls(posterPath, image_base_url);

  // Movie rating
  const rawRating =
    movieData.vote_average ??
    movieData.voteAverage;

  const ratingNumber = Number(rawRating);

  const rating =
    rawRating != null &&
    rawRating !== "" &&
    Number.isFinite(ratingNumber)
      ? ratingNumber.toFixed(1)
      : "N/A";

  // Votes and likes
  const votes = formatCount(
    movieData.vote_count ?? movieData.voteCount
  );

  const likes = formatCount(
    movieData.likesCount ?? movieData.likes_count
  );

  // Release date
  const releaseDate =
    movieData.release_date ||
    movieData.releaseDate;

  const year = releaseDate
    ? String(releaseDate).slice(0, 4)
    : "TBA";

  // Genres
  const genres = Array.isArray(movieData.genres)
    ? movieData.genres
        .slice(0, 2)
        .map((genre) =>
          typeof genre === "string"
            ? genre
            : genre?.name
        )
        .filter(Boolean)
        .join(" / ")
    : "";

  // Movie duration
  const runtime = Number(movieData.runtime);

  const duration =
    Number.isFinite(runtime) && runtime > 0
      ? `${Math.floor(runtime / 60)}h ${Math.floor(
          runtime % 60
        )}m`
      : "";

  // Movie language
  const language = String(
    movieData.original_language ||
      movieData.originalLanguage ||
      "N/A"
  ).toUpperCase();

  // Open movie details
  const openMovie = () => {
    if (!movieId || isComingSoon) return;

    navigate(
      `/movies/${encodeURIComponent(
        String(movieId)
      )}`
    );

    window.scrollTo(0, 0);
  };

  return (
    <article
      className="
        group flex h-full w-full min-w-0
        flex-col transition-transform
        duration-300 hover:-translate-y-1
      "
    >
      {/* FULL-COVER HD MOVIE POSTER */}
      <button
        type="button"
        onClick={openMovie}
        disabled={!movieId || isComingSoon}
        aria-label={`View ${title}`}
        className="
          relative block aspect-[2/3]
          w-full overflow-hidden
          rounded-xl bg-gray-900
          text-left
          shadow-lg shadow-black/30
          disabled:cursor-default
        "
      >
        <img
          src={imageUrl}
          srcSet={posterSrcSet}
          sizes="
            (max-width: 480px) 46vw,
            (max-width: 768px) 30vw,
            (max-width: 1280px) 22vw,
            300px
          "
          alt={`${title} poster`}
          width={780}
          height={1170}
          loading="lazy"
          decoding="async"
          onError={(event) => {
            const img = event.currentTarget;

            if (!img.dataset.fallbackApplied) {
              img.dataset.fallbackApplied = "true";
              img.removeAttribute("srcset");
              img.src = "/placeholder.png";
            }
          }}
          className="
            absolute inset-0
            h-full w-full
            object-cover object-center
            transition-transform duration-500
            group-hover:scale-105
          "
        />

        {/* COMING SOON BADGE */}
        {isComingSoon && (
          <span
            className="
              absolute left-3 top-3 z-10
              rounded-full bg-[#f43f68]
              px-3 py-1.5
              text-xs font-semibold text-white
              shadow-lg
            "
          >
            Coming Soon
          </span>
        )}

        {/* POSTER GRADIENT AND RATINGS */}
        <div
          className="
            pointer-events-none
            absolute inset-x-0 bottom-0
            flex min-h-10 items-end gap-3
            bg-gradient-to-t
            from-black/95 via-black/65
            to-transparent
            px-3 pb-3 pt-10
            text-xs text-white
          "
        >
          {likes !== null ? (
            <span className="flex items-center gap-1.5">
              <ThumbsUp
                size={15}
                className="
                  fill-emerald-500
                  text-emerald-500
                "
              />
              {likes} Likes
            </span>
          ) : votes !== null ? (
            <span className="flex items-center gap-1.5">
              <Users
                size={15}
                className="text-emerald-400"
              />
              {votes} Votes
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-gray-300">
              <ThumbsUp size={15} />
              Likes —
            </span>
          )}

          <span className="ml-auto flex items-center gap-1">
            <Star
              size={14}
              className="
                fill-pink-500
                text-pink-500
              "
            />
            {rating}
          </span>
        </div>
      </button>

      {/* MOVIE INFORMATION */}
      <div className="flex flex-1 flex-col px-0.5 pt-3">
        <h3
          title={title}
          className="
            line-clamp-2 text-sm
            font-semibold leading-5
            text-white
          "
        >
          {title}
        </h3>

        {isComingSoon ? (
          <p
            className="
              mt-2 flex items-center gap-2
              text-xs text-slate-400
            "
          >
            <CalendarDays
              size={14}
              className="text-[#f43f68]"
            />
            {formatReleaseDate(releaseDate)}
          </p>
        ) : (
          <>
            <p
              className="
                mt-1 line-clamp-1
                text-xs text-slate-400
              "
            >
              {[year, genres, duration]
                .filter(Boolean)
                .join(" · ")}
            </p>

            <p className="mt-1 text-[11px] text-slate-500">
              {language}
            </p>
          </>
        )}

        {/* TICKET BUTTON */}
        {isComingSoon ? (
          <span
            className="
              mt-auto self-start
              rounded-full
              border border-[#f43f68]/40
              bg-[#f43f68]/10
              px-4 py-2
              text-xs font-semibold
              text-[#f43f68]
            "
          >
            Coming Soon
          </span>
        ) : (
          <button
            type="button"
            onClick={openMovie}
            disabled={!movieId}
            className="
              mt-auto self-start
              rounded-full
              bg-[#f43f68]
              px-4 py-2
              text-xs font-semibold
              text-white
              transition hover:bg-[#e72f59]
              disabled:cursor-not-allowed
              disabled:opacity-50
            "
          >
            Buy Tickets
          </button>
        )}
      </div>
    </article>
  );
};

export default MovieCard;

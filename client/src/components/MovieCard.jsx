
import React from 'react';
import { StarIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import timeFormat from '../lib/timeFormat';
import { useAppContext } from '../context/AppContext';

const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';

const GENRE_NAMES = {
    28: 'Action',
    12: 'Adventure',
    16: 'Animation',
    35: 'Comedy',
    80: 'Crime',
    99: 'Documentary',
    18: 'Drama',
    10751: 'Family',
    14: 'Fantasy',
    36: 'History',
    27: 'Horror',
    10402: 'Music',
    9648: 'Mystery',
    10749: 'Romance',
    878: 'Sci-Fi',
    10770: 'TV Movie',
    53: 'Thriller',
    10752: 'War',
    37: 'Western',
};

const MovieCard = ({ movie }) => {
    const navigate = useNavigate();
    const { image_base_url } = useAppContext();

    if (!movie) return null;

    // The API may return a show with its movie nested inside.
    const movieData =
        typeof movie.movie === 'object' && movie.movie !== null
            ? movie.movie
            : movie;

    const title =
        movieData.title ||
        movieData.original_title ||
        movieData.name ||
        'Untitled';

    // Prefer the actual movie ID, not the show's MongoDB ID.
    const movieId =
        movieData._id ??
        movieData.id ??
        movieData.movieId ??
        (typeof movie.movie === 'string' ? movie.movie : null);

    const posterPath =
        movieData.poster_path ||
        movieData.posterPath ||
        movieData.poster ||
        movieData.backdrop_path ||
        movieData.backdropPath;

    const imageBase = (
        image_base_url || TMDB_IMAGE_BASE
    ).replace(/\/+$/, '');

    const imageUrl = posterPath
        ? posterPath.startsWith('http')
            ? posterPath
            : `${imageBase}/${posterPath.replace(/^\/+/, '')}`
        : '/placeholder.png';

    const releaseDate =
        movieData.release_date ||
        movieData.releaseDate ||
        movieData.release_date_time;

    const parsedDate = releaseDate
        ? new Date(releaseDate)
        : null;

    const releaseYear =
        parsedDate && !Number.isNaN(parsedDate.getTime())
            ? parsedDate.getFullYear()
            : 'N/A';

    const ratingValue = Number(
        movieData.vote_average ?? movieData.voteAverage
    );

    const rating = Number.isFinite(ratingValue)
        ? ratingValue.toFixed(1)
        : 'N/A';

    const runtimeValue = Number(movieData.runtime);

    const runtime =
        Number.isFinite(runtimeValue) && runtimeValue > 0
            ? timeFormat(runtimeValue)
            : null;

    const rawGenres =
        movieData.genres ||
        movieData.genre_ids ||
        movieData.genreIds ||
        [];

    const genres = Array.isArray(rawGenres)
        ? rawGenres
              .map((genre) => {
                  if (typeof genre === 'string') {
                      return genre;
                  }

                  if (typeof genre === 'number') {
                      return GENRE_NAMES[genre];
                  }

                  if (genre && typeof genre === 'object') {
                      return genre.name || GENRE_NAMES[genre.id];
                  }

                  return null;
              })
              .filter(Boolean)
        : [];

    const handleClick = () => {
        if (!movieId) {
            console.error('Movie ID is missing:', movie);
            return;
        }

        navigate(`/movies/${encodeURIComponent(String(movieId))}`);
        window.scrollTo(0, 0);
    };

    return (
        <div className="flex flex-col justify-between p-3 bg-gray-800 rounded-2xl hover:-translate-y-1 transition duration-300 w-66">
            <img
                onClick={handleClick}
                src={imageUrl}
                alt={title}
                onError={(event) => {
                    const img = event.currentTarget;

                    if (!img.dataset.fallbackApplied) {
                        img.dataset.fallbackApplied = 'true';
                        img.src = '/placeholder.png';
                    }
                }}
                className="rounded-lg h-52 w-full object-cover object-right-bottom cursor-pointer"
            />

            <p className="font-semibold mt-2 truncate" title={title}>
                {title}
            </p>

            <p className="text-sm text-gray-400 mt-2">
                {releaseYear}
                {' • '}
                {genres.slice(0, 2).join(' | ') || 'Genre unavailable'}
                {runtime ? ` • ${runtime}` : ''}
            </p>

            <div className="flex items-center justify-between mt-4 pb-3">
                <button
                    onClick={handleClick}
                    className="px-4 py-2 text-xs bg-primary hover:bg-primary-dull transition rounded-full font-medium cursor-pointer"
                >
                    Buy Tickets
                </button>

                <p className="flex items-center gap-1 text-sm text-gray-400 mt-1 pr-1">
                    <StarIcon className="w-4 h-4 text-primary fill-primary" />
                    {rating}
                </p>
            </div>
        </div>
    );
};

export default MovieCard;

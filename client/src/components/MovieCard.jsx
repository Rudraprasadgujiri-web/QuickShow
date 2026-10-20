
import React from 'react';
import { StarIcon, Ticket } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppContext } from '../context/AppContext';

const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';

const MovieCard = ({ movie }) => {
    const navigate = useNavigate();
    const { image_base_url } = useAppContext();

    if (!movie) return null;

    const movieData =
        typeof movie.movie === 'object' && movie.movie !== null
            ? movie.movie
            : movie;

    const title =
        movieData.title ||
        movieData.original_title ||
        movieData.name ||
        'Untitled';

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

    const ratingValue = Number(
        movieData.vote_average ?? movieData.voteAverage
    );

    const rating = Number.isFinite(ratingValue)
        ? ratingValue.toFixed(1)
        : 'N/A';

    const releaseDate =
        movieData.release_date || movieData.releaseDate;

    const parsedDate = releaseDate ? new Date(releaseDate) : null;

    const releaseYear =
        parsedDate && !Number.isNaN(parsedDate.getTime())
            ? parsedDate.getFullYear()
            : null;

    const handleClick = () => {
        if (!movieId) {
            console.error('Movie ID is missing:', movie);
            return;
        }

        navigate(`/movies/${encodeURIComponent(String(movieId))}`);
        window.scrollTo(0, 0);
    };

    return (
        <div
            className="group relative aspect-[2/3] w-full max-w-[264px]
                overflow-hidden rounded-2xl border border-white/10
                bg-gray-900 shadow-lg shadow-black/20
                transition-all duration-300 ease-out
                hover:-translate-y-2 hover:border-white/25
                hover:shadow-2xl hover:shadow-primary/20"
        >
            {/* Full-size movie poster */}
            <img
                src={imageUrl}
                alt={title}
                loading="lazy"
                onClick={handleClick}
                onError={(event) => {
                    const img = event.currentTarget;

                    if (!img.dataset.fallbackApplied) {
                        img.dataset.fallbackApplied = 'true';
                        img.src = '/placeholder.png';
                    }
                }}
                className="absolute inset-0 h-full w-full cursor-pointer
                    object-cover object-center
                    transition-transform duration-500 ease-out
                    group-hover:scale-105"
            />

            {/* Poster gradient */}
            <div
                className="pointer-events-none absolute inset-0
                    bg-gradient-to-t from-black via-black/35
                    to-black/5 opacity-90
                    transition-opacity duration-300
                    group-hover:opacity-100"
            />

            {/* Subtle highlight border */}
            <div
                className="pointer-events-none absolute inset-0
                    rounded-2xl ring-1 ring-inset ring-white/10"
            />

            {/* Rating badge */}
            <div
                className="absolute right-3 top-3 flex items-center gap-1.5
                    rounded-full border border-white/15
                    bg-black/55 px-3 py-1.5 text-sm font-semibold
                    text-white shadow-md backdrop-blur-md"
            >
                <StarIcon className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                {rating}
            </div>

            {/* Movie information */}
            <div className="absolute inset-x-0 bottom-0 z-10 p-4 sm:p-5">
                {releaseYear && (
                    <p className="mb-1 text-xs font-medium tracking-wide text-gray-300">
                        {releaseYear}
                    </p>
                )}

                <h3
                    title={title}
                    className="line-clamp-2 text-lg font-bold leading-snug
                        text-white drop-shadow-md sm:text-xl"
                >
                    {title}
                </h3>

                <button
                    onClick={handleClick}
                    className="mt-4 flex w-full items-center justify-center
                        gap-2 rounded-xl bg-primary px-4 py-3
                        text-sm font-semibold text-white
                        shadow-lg shadow-primary/20
                        transition-all duration-300
                        hover:bg-primary-dull hover:shadow-primary/40
                        active:scale-[0.98]"
                >
                    <Ticket className="h-4 w-4" />
                    Buy Tickets
                </button>
            </div>
        </div>
    );
};

export default MovieCard;

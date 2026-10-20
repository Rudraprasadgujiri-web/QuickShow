
import React from 'react'
import { StarIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import timeFormat from '../lib/timeFormat'
import { useAppContext } from '../context/AppContext'

const MovieCard = ({ movie }) => {
  const navigate = useNavigate()
  const { image_base_url } = useAppContext()

  if (!movie) return null

  const title = movie.title || movie.original_title || 'Untitled'

  // TMDB movies use "id"; database movies may use "_id".
  const movieId = movie._id || movie.id

  // Use poster_path for the poster; fall back to backdrop_path.
  const imagePath = movie.poster_path || movie.backdrop_path

  const imageUrl = imagePath
    ? imagePath.startsWith('http')
      ? imagePath
      : `${image_base_url}${imagePath}`
    : '/placeholder.png'

  const releaseYear = movie.release_date
    ? new Date(movie.release_date).getFullYear()
    : 'N/A'

  const ratingValue = Number(movie.vote_average)
  const rating = Number.isFinite(ratingValue)
    ? ratingValue.toFixed(1)
    : 'N/A'

  const runtimeValue = Number(movie.runtime)
  const runtime =
    Number.isFinite(runtimeValue) && runtimeValue > 0
      ? timeFormat(runtimeValue)
      : 'Runtime N/A'

  // Support both detailed genres and TMDB genre IDs.
  const genres = Array.isArray(movie.genres)
    ? movie.genres
        .map((genre) =>
          typeof genre === 'string' ? genre : genre?.name
        )
        .filter(Boolean)
    : []

  const handleClick = () => {
    if (!movieId) {
      console.error('Movie ID is missing:', movie)
      return
    }

    navigate(`/movies/${movieId}`)
    window.scrollTo(0, 0)
  }

  return (
    <div className="flex flex-col justify-between p-3 bg-gray-800 rounded-2xl hover:-translate-y-1 transition duration-300 w-66">
      <img
        onClick={handleClick}
        src={imageUrl}
        alt={title}
        onError={(e) => {
          e.currentTarget.onerror = null
          e.currentTarget.src = '/placeholder.png'
        }}
        className="rounded-lg h-52 w-full object-cover object-right-bottom cursor-pointer"
      />

      <p className="font-semibold mt-2 truncate">
        {title}
      </p>

      <p className="text-sm text-gray-400 mt-2">
        {releaseYear} •{' '}
        {genres.slice(0, 2).join(' | ') || 'Genre unavailable'}
        {' • '}
        {runtime}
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
  )
}

export default MovieCard

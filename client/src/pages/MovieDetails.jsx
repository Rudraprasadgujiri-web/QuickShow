
import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Heart, PlayCircleIcon, StarIcon, X } from 'lucide-react'
import BlurCircle from '../components/BlurCircle'
import timeFormat from '../lib/timeFormat'
import DateSelect from '../components/DateSelect'
import MovieCard from '../components/MovieCard'
import Loading from '../components/Loading'
import { useAppContext } from '../context/AppContext'
import toast from 'react-hot-toast'

const MovieDetails = () => {
  const navigate = useNavigate()
  const { id } = useParams()

  const [show, setShow] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showTrailer, setShowTrailer] = useState(false)

  const {
    shows = [],
    axios,
    getToken,
    user,
    fetchFavoriteMovies,
    favoriteMovies = [],
    image_base_url = '',
  } = useAppContext()

  const getShow = useCallback(async () => {
    if (!id) {
      setShow({ error: true })
      setLoading(false)
      return
    }

    setLoading(true)

    try {
      const { data } = await axios.get(
        `/api/show/${encodeURIComponent(id)}`
      )

      if (data.success && data.movie) {
        setShow(data)
      } else {
        setShow({ error: true })
        toast.error(
          data.message || 'Unable to load movie details'
        )
      }
    } catch (error) {
      console.error(
        'Error fetching movie details:',
        error.response?.data || error.message
      )

      setShow({ error: true })

      toast.error(
        error.response?.data?.message ||
          'Unable to load movie details'
      )
    } finally {
      setLoading(false)
    }
  }, [axios, id])

  const handleFavorite = async () => {
    try {
      if (!user) {
        toast.error('Please login to proceed')
        return
      }

      const token = await getToken()

      const { data } = await axios.post(
        '/api/user/update-favorite',
        { movieId: show?.movie?._id || id },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      if (data.success) {
        await fetchFavoriteMovies()
        toast.success(data.message)
      } else {
        toast.error(
          data.message || 'Unable to update favorites'
        )
      }
    } catch (error) {
      console.error(
        'Favorite error:',
        error.response?.data || error.message
      )
      toast.error('Unable to update favorites')
    }
  }

  useEffect(() => {
    getShow()
  }, [getShow])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowTrailer(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  if (loading) {
    return <Loading />
  }

  if (!show || show.error || !show.movie) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-white">
        <p>Unable to load movie details.</p>

        <button
          onClick={getShow}
          className="px-5 py-2 bg-primary rounded-md"
        >
          Try Again
        </button>

        <button
          onClick={() => navigate('/movies')}
          className="px-5 py-2 bg-gray-800 rounded-md"
        >
          Back to Movies
        </button>
      </div>
    )
  }

  const movie = show.movie
  const trailer = show.trailer || null

  const posterUrl = movie.poster_path
    ? movie.poster_path.startsWith('http')
      ? movie.poster_path
      : `${image_base_url}${movie.poster_path}`
    : '/placeholder.png'

  const runtime = Number(movie.runtime)

  const genres = Array.isArray(movie.genres)
    ? movie.genres
        .map((genre) =>
          typeof genre === 'string' ? genre : genre?.name
        )
        .filter(Boolean)
    : []

  const releaseYear = movie.release_date
    ? movie.release_date.split('-')[0]
    : 'N/A'

  const isFavorite = favoriteMovies.some(
    (item) =>
      String(item._id) === String(movie._id) ||
      String(item._id) === String(id)
  )

  const dateTime = show.dateTime || show.shows || []

  return (
    <>
      <div className="px-6 md:px-16 lg:px-40 pt-30 md:pt-50">
        <div className="flex flex-col md:flex-row gap-8 max-w-6xl mx-auto">
          <img
            src={posterUrl}
            alt={movie.title || 'Movie poster'}
            onError={(event) => {
              event.currentTarget.onerror = null
              event.currentTarget.src = '/placeholder.png'
            }}
            className="max-md:mx-auto rounded-xl h-104 max-w-70 object-cover"
          />

          <div className="relative flex flex-col gap-3">
            <BlurCircle top="-100px" left="-100px" />

            <p className="text-primary">
              {movie.original_language?.toUpperCase() || 'MOVIE'}
            </p>

            <h1 className="text-4xl font-semibold max-w-96 text-balance">
              {movie.title || 'Untitled'}
            </h1>

            <div className="flex items-center gap-2 text-gray-300">
              <StarIcon className="w-5 h-5 text-primary fill-primary" />
              {Number.isFinite(Number(movie.vote_average))
                ? Number(movie.vote_average).toFixed(1)
                : 'N/A'} User Rating
            </div>

            <p className="text-gray-400 mt-2 text-sm leading-tight max-w-xl">
              {movie.overview || 'No overview available.'}
            </p>

            <p>
              {Number.isFinite(runtime) && runtime > 0
                ? timeFormat(runtime)
                : 'Runtime N/A'}
              {' • '}
              {genres.join(', ') || 'Genre unavailable'}
              {' • '}
              {releaseYear}
            </p>

            <div className="flex items-center flex-wrap gap-4 mt-4">
              <button
                onClick={() => {
                  if (trailer?.key) {
                    setShowTrailer(true)
                  } else {
                    toast.error(
                      'Trailer not available for this movie'
                    )
                  }
                }}
                className="flex items-center gap-2 px-7 py-3 text-sm bg-gray-800 hover:bg-gray-900 transition rounded-md font-medium cursor-pointer active:scale-95"
              >
                <PlayCircleIcon className="w-5 h-5" />
                Watch Trailer
              </button>

              <a
                href="#dateSelect"
                className="px-10 py-3 text-sm bg-primary hover:bg-primary-dull transition rounded-md font-medium cursor-pointer active:scale-95"
              >
                Buy Tickets
              </a>

              <button
                onClick={handleFavorite}
                aria-label="Add to favorites"
                className="bg-gray-700 p-2.5 rounded-full transition cursor-pointer active:scale-95"
              >
                <Heart
                  className={`w-5 h-5 ${
                    isFavorite
                      ? 'fill-primary text-primary'
                      : ''
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        <p className="text-lg font-medium mt-20">
          Your Favorite Cast
        </p>

        <div className="overflow-x-auto no-scrollbar mt-8 pb-4">
          <div className="flex items-center gap-4 w-max px-4">
            {(movie.cast || movie.casts || [])
              .slice(0, 12)
              .map((cast, index) => (
                <div
                  key={cast.id || cast._id || index}
                  className="flex flex-col items-center text-center"
                >
                  <img
                    src={
                      cast.profile_path
                        ? `${image_base_url}${cast.profile_path}`
                        : 'https://placehold.co/80x80?text=Cast'
                    }
                    alt={cast.name || 'Cast member'}
                    className="rounded-full h-20 aspect-square object-cover"
                  />

                  <p className="font-medium text-xs mt-3">
                    {cast.name}
                  </p>
                </div>
              ))}
          </div>
        </div>

        <div id="dateSelect">
          <DateSelect
            dateTime={dateTime}
            id={movie._id || id}
          />
        </div>

        <p className="text-lg font-medium mt-20 mb-8">
          You May Also Like
        </p>

        <div className="flex flex-wrap max-sm:justify-center gap-8">
          {shows
            .filter(
              (item) =>
                String(item._id) !== String(movie._id) &&
                String(item._id) !== String(id)
            )
            .slice(0, 4)
            .map((movieItem) => (
              <MovieCard
                key={movieItem._id || movieItem.id}
                movie={movieItem}
              />
            ))}
        </div>

        <div className="flex justify-center mt-20">
          <button
            onClick={() => {
              navigate('/movies')
              window.scrollTo(0, 0)
            }}
            className="px-10 py-3 text-sm bg-primary hover:bg-primary-dull transition rounded-md font-medium cursor-pointer"
          >
            Show more
          </button>
        </div>
      </div>

      {showTrailer && trailer?.key && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setShowTrailer(false)}
        >
          <div
            className="relative w-full max-w-5xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              onClick={() => setShowTrailer(false)}
              aria-label="Close trailer"
              className="absolute -top-12 right-0 flex items-center gap-2 text-white hover:text-primary transition cursor-pointer"
            >
              <X className="w-6 h-6" />
              Close
            </button>

            <div className="aspect-video w-full overflow-hidden rounded-xl bg-black shadow-2xl">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${trailer.key}?autoplay=1&rel=0`}
                title={trailer.name || `${movie.title} Trailer`}
                className="h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>

            <p className="text-white text-center mt-3 text-sm">
              {trailer.name || `${movie.title} Official Trailer`}
            </p>
          </div>
        </div>
      )}
    </>
  )
}

export default MovieDetails

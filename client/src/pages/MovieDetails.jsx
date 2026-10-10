import React, { useEffect, useState } from 'react'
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
  const [showTrailer, setShowTrailer] = useState(false)

  const {
    shows,
    axios,
    getToken,
    user,
    fetchFavoriteMovies,
    favoriteMovies,
    image_base_url
  } = useAppContext()

  const getShow = async () => {
    try {
      setShow(null)

      const { data } = await axios.get(`/api/show/${id}`)

      if (data.success) {
        setShow(data)
      } else {
        toast.error(data.message || 'Unable to load movie details')
      }
    } catch (error) {
      console.error('Error fetching movie details:', error)
      toast.error('Unable to load movie details')
    }
  }

  const handleFavorite = async () => {
    try {
      if (!user) {
        return toast.error('Please login to proceed')
      }

      const { data } = await axios.post(
        '/api/user/update-favorite',
        { movieId: id },
        {
          headers: {
            Authorization: `Bearer ${await getToken()}`
          }
        }
      )

      if (data.success) {
        await fetchFavoriteMovies()
        toast.success(data.message)
      } else {
        toast.error(data.message || 'Unable to update favorites')
      }
    } catch (error) {
      console.error('Favorite error:', error)
      toast.error('Unable to update favorites')
    }
  }

  const handleWatchTrailer = () => {
    if (show?.trailer?.key) {
      setShowTrailer(true)
    } else {
      toast.error('Trailer not available for this movie')
    }
  }

  useEffect(() => {
    getShow()
  }, [id])

  // Close the trailer with the Escape key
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

  if (!show || !show.movie) {
    return <Loading />
  }

  const movie = show.movie

  return (
    <>
      <div className='px-6 md:px-16 lg:px-40 pt-30 md:pt-50'>

        {/* Movie Details */}
        <div className='flex flex-col md:flex-row gap-8 max-w-6xl mx-auto'>

          <img
            src={image_base_url + movie.poster_path}
            alt={movie.title}
            className='max-md:mx-auto rounded-xl h-104 max-w-70 object-cover'
          />

          <div className='relative flex flex-col gap-3'>
            <BlurCircle top="-100px" left="-100px" />

            <p className='text-primary'>
              {movie.original_language?.toUpperCase() || 'MOVIE'}
            </p>

            <h1 className='text-4xl font-semibold max-w-96 text-balance'>
              {movie.title}
            </h1>

            <div className='flex items-center gap-2 text-gray-300'>
              <StarIcon className="w-5 h-5 text-primary fill-primary" />
              {Number(movie.vote_average || 0).toFixed(1)} User Rating
            </div>

            <p className='text-gray-400 mt-2 text-sm leading-tight max-w-xl'>
              {movie.overview}
            </p>

            <p>
              {timeFormat(movie.runtime)}
              {' • '}
              {movie.genres?.map(genre => genre.name).join(', ')}
              {' • '}
              {movie.release_date?.split('-')[0]}
            </p>

            {/* Action Buttons */}
            <div className='flex items-center flex-wrap gap-4 mt-4'>

              <button
                onClick={handleWatchTrailer}
                className='flex items-center gap-2 px-7 py-3 text-sm bg-gray-800 hover:bg-gray-900 transition rounded-md font-medium cursor-pointer active:scale-95'
              >
                <PlayCircleIcon className="w-5 h-5" />
                Watch Trailer
              </button>

              <a
                href="#dateSelect"
                className='px-10 py-3 text-sm bg-primary hover:bg-primary-dull transition rounded-md font-medium cursor-pointer active:scale-95'
              >
                Buy Tickets
              </a>

              <button
                onClick={handleFavorite}
                aria-label="Add to favorites"
                className='bg-gray-700 p-2.5 rounded-full transition cursor-pointer active:scale-95'
              >
                <Heart
                  className={`w-5 h-5 ${
                    favoriteMovies.find(movie => movie._id === id)
                      ? 'fill-primary text-primary'
                      : ''
                  }`}
                />
              </button>

            </div>
          </div>
        </div>

        {/* Favorite Cast */}
        <p className='text-lg font-medium mt-20'>
          Your Favorite Cast
        </p>

        <div className='overflow-x-auto no-scrollbar mt-8 pb-4'>
          <div className='flex items-center gap-4 w-max px-4'>
            {movie.casts?.slice(0, 12).map((cast, index) => (
              <div
                key={cast.id || index}
                className='flex flex-col items-center text-center'
              >
                <img
                  src={
                    cast.profile_path
                      ? image_base_url + cast.profile_path
                      : 'https://placehold.co/80x80?text=Cast'
                  }
                  alt={cast.name}
                  className='rounded-full h-20 md:h-20 aspect-square object-cover'
                />

                <p className='font-medium text-xs mt-3'>
                  {cast.name}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Showtimes */}
        <div id="dateSelect">
          <DateSelect dateTime={show.dateTime} id={id} />
        </div>

        {/* Recommended Movies */}
        <p className='text-lg font-medium mt-20 mb-8'>
          You May Also Like
        </p>

        <div className='flex flex-wrap max-sm:justify-center gap-8'>
          {shows
            .filter(item => item._id !== id)
            .slice(0, 4)
            .map((movieItem) => (
              <MovieCard
                key={movieItem._id}
                movie={movieItem}
              />
            ))}
        </div>

        <div className='flex justify-center mt-20'>
          <button
            onClick={() => {
              navigate('/movies')
              window.scrollTo(0, 0)
            }}
            className='px-10 py-3 text-sm bg-primary hover:bg-primary-dull transition rounded-md font-medium cursor-pointer'
          >
            Show more
          </button>
        </div>

      </div>

      {/* Trailer Popup */}
      {showTrailer && show.trailer?.key && (
        <div
          className='fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4'
          onClick={() => setShowTrailer(false)}
        >
          <div
            className='relative w-full max-w-5xl'
            onClick={(event) => event.stopPropagation()}
          >

            <button
              onClick={() => setShowTrailer(false)}
              aria-label="Close trailer"
              className='absolute -top-12 right-0 flex items-center gap-2 text-white hover:text-primary transition cursor-pointer'
            >
              <X className='w-6 h-6' />
              Close
            </button>

            <div className='aspect-video w-full overflow-hidden rounded-xl bg-black shadow-2xl'>
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${show.trailer.key}?autoplay=1&rel=0`}
                title={show.trailer.name || `${movie.title} Trailer`}
                className='h-full w-full'
                allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
                referrerPolicy='strict-origin-when-cross-origin'
                allowFullScreen
              />
            </div>

            <p className='text-white text-center mt-3 text-sm'>
              {show.trailer.name || `${movie.title} Official Trailer`}
            </p>

          </div>
        </div>
      )}
    </>
  )
}

export default MovieDetails


import React, { useEffect, useState } from 'react'
import { ArrowRight, CalendarIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAppContext } from '../context/AppContext'

const CACHE_KEY = 'cinbook-now-playing-movies'
const LAST_MOVIE_KEY = 'cinbook-last-featured-id'
const CACHE_TIME = 10 * 60 * 1000 // 10 minutes

const HeroSection = () => {
  const navigate = useNavigate()
  const { axios, image_base_url } = useAppContext()

  // Read cached movies immediately, before the API request.
  const [movie, setMovie] = useState(() => {
    try {
      const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY))
      const movies = cached?.movies

      if (Array.isArray(movies) && movies.length > 0) {
        const lastId = sessionStorage.getItem(LAST_MOVIE_KEY)

        // Choose a different movie from the previous refresh when possible.
        const choices = movies.filter(
          item => String(item.id ?? item._id) !== lastId
        )

        const pool = choices.length > 0 ? choices : movies
        const selected = pool[Math.floor(Math.random() * pool.length)]

        sessionStorage.setItem(
          LAST_MOVIE_KEY,
          String(selected.id ?? selected._id)
        )

        return selected
      }
    } catch (error) {
      console.error('Could not read cached movies:', error)
    }

    return null
  })

  useEffect(() => {
    let cancelled = false

    const fetchMovies = async () => {
      try {
        const cached = JSON.parse(
          sessionStorage.getItem(CACHE_KEY) || 'null'
        )

        let movies = cached?.movies

        // Reuse the movie list if the cache is still fresh.
        if (
          !Array.isArray(movies) ||
          movies.length === 0 ||
          Date.now() - cached.savedAt > CACHE_TIME
        ) {
          const { data } = await axios.get('/api/show/now-playing')

          if (!data.success || !Array.isArray(data.movies) || !data.movies.length) {
            return
          }

          movies = data.movies

          sessionStorage.setItem(
            CACHE_KEY,
            JSON.stringify({
              movies,
              savedAt: Date.now(),
            })
          )
        }

        if (cancelled || !movies.length) return

        // If there was no cached movie, choose one after the API responds.
        if (!movie) {
          const previousId = sessionStorage.getItem(LAST_MOVIE_KEY)

          const choices = movies.filter(
            item => String(item.id ?? item._id) !== previousId
          )

          const pool = choices.length > 0 ? choices : movies
          const selected = pool[Math.floor(Math.random() * pool.length)]

          sessionStorage.setItem(
            LAST_MOVIE_KEY,
            String(selected.id ?? selected._id)
          )

          setMovie(selected)
        }
      } catch (error) {
        console.error('Failed to load featured movies:', error)
      }
    }

    fetchMovies()

    return () => {
      cancelled = true
    }
  }, [axios, movie])

  const title = movie?.title || 'Discover Amazing Movies'

  const backdrop = movie?.backdrop_path
    ? `${image_base_url}${movie.backdrop_path}`
    : '/backgroundImage.png'

  const year = movie?.release_date
    ? new Date(movie.release_date).getFullYear()
    : null

  return (
    <section
      className="relative flex min-h-[680px] h-screen max-h-[950px]
      items-center overflow-hidden bg-cover bg-center"
      style={{ backgroundImage: `url("${backdrop}")` }}
    >
      <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#09090b] via-transparent to-black/10" />

      <div className="relative z-10 flex w-full flex-col items-start gap-5 px-6 pt-20 md:px-16 lg:px-24 xl:px-36">

        <h1 className="max-w-2xl text-4xl font-bold leading-tight text-white sm:text-5xl md:text-6xl lg:text-7xl">
          {title}
        </h1>

        <div className="flex flex-wrap items-center gap-4 text-sm text-gray-300 sm:text-base">
          {year && (
            <span className="flex items-center gap-1.5">
              <CalendarIcon className="h-4 w-4" />
              {year}
            </span>
          )}

          {movie?.vote_average != null && (
            <span>
              ⭐ {Number(movie.vote_average).toFixed(1)}/10
            </span>
          )}
        </div>

        <p className="max-w-lg text-sm leading-7 text-gray-300 sm:text-base">
          {movie?.overview ||
            'Discover the latest movies, explore showtimes, and book your seats with CinBook.'}
        </p>

        <button
          onClick={() => navigate('/movies')}
          className="mt-2 flex cursor-pointer items-center gap-2 rounded-full bg-primary px-7 py-3.5 text-sm font-semibold text-white transition duration-300 hover:bg-primary-dull"
        >
          Explore Movies
          <ArrowRight className="h-5 w-5" />
        </button>
      </div>
    </section>
  )
}

export default HeroSection

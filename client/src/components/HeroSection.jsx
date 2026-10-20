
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

  const [movie, setMovie] = useState(() => {
    try {
      const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY))
      const movies = cached?.movies

      if (Array.isArray(movies) && movies.length > 0) {
        const lastId = sessionStorage.getItem(LAST_MOVIE_KEY)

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

        if (
          !Array.isArray(movies) ||
          movies.length === 0 ||
          Date.now() - cached.savedAt > CACHE_TIME
        ) {
          const { data } = await axios.get('/api/show/now-playing')

          if (
            !data.success ||
            !Array.isArray(data.movies) ||
            !data.movies.length
          ) {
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
      className="hero-section relative flex min-h-[560px] h-[80svh]
        max-h-[850px] items-center overflow-hidden bg-cover bg-center
        sm:min-h-[600px] md:h-screen"
      style={{ backgroundImage: `url("${backdrop}")` }}
    >
      {/* Brighter poster overlay */}
<div
  className="absolute inset-0 bg-gradient-to-r
    from-black/60 via-black/30 to-black/5"
/>

{/* Softer bottom fade */}
<div
  className="absolute inset-0 bg-gradient-to-t
    from-[#09090b] via-[#09090b]/15 to-transparent"
/>

{/* Gentle cinematic lighting */}
<div
  className="pointer-events-none absolute inset-0
    bg-[radial-gradient(ellipse_at_70%_30%,rgba(191,219,254,0.16),transparent_55%)]"
/>

      <div
        className="relative z-10 flex w-full flex-col items-start
          gap-4 px-5 pt-16 sm:gap-5 sm:px-8 md:px-16
          lg:px-24 xl:px-36"
      >
        {/* Section label */}
        <span
          className="rounded-full border border-white/20
            bg-white/10 px-3 py-1.5 text-[10px] font-semibold
            uppercase tracking-[0.18em] text-gray-100
            backdrop-blur-md sm:px-4 sm:text-xs"
        >
          Now Showing
        </span>

        {/* Movie title */}
        <h1
          className="max-w-2xl text-3xl font-extrabold
            leading-tight tracking-tight text-white drop-shadow-lg
            sm:text-4xl md:text-5xl lg:text-6xl"
        >
          {title}
        </h1>

        {/* Release year and rating */}
        <div
          className="flex flex-wrap items-center gap-3
            text-xs text-gray-100 sm:gap-4 sm:text-sm"
        >
          {year && (
            <span
              className="flex items-center gap-1.5 rounded-full
                border border-white/15 bg-black/25 px-3 py-1.5
                backdrop-blur-sm"
            >
              <CalendarIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              {year}
            </span>
          )}

          {movie?.vote_average != null && (
            <span
              className="rounded-full border border-amber-300/20
                bg-black/25 px-3 py-1.5 backdrop-blur-sm"
            >
              ⭐ {Number(movie.vote_average).toFixed(1)}/10
            </span>
          )}
        </div>

        {/* Movie description */}
        <p
          className="max-w-xl text-xs leading-6 text-gray-100
            drop-shadow-md sm:text-sm sm:leading-7 md:text-base"
        >
          {movie?.overview ||
            'Discover the latest movies, explore showtimes, and book your seats with Quick Show.'}
        </p>

        {/* Explore movies button */}
        <button
          onClick={() => {
            navigate('/movies')
            window.scrollTo(0, 0)
          }}
          className="group mt-1 flex cursor-pointer items-center
            gap-2 rounded-full bg-primary px-6 py-3 text-xs
            font-semibold text-white shadow-lg shadow-black/20
            transition-all duration-300 hover:-translate-y-0.5
            hover:bg-primary-dull hover:shadow-xl
            active:translate-y-0 sm:px-7 sm:py-3.5 sm:text-sm"
        >
          Explore Movies
          <ArrowRight
            className="h-4 w-4 transition-transform duration-300
              group-hover:translate-x-1 sm:h-5 sm:w-5"
          />
        </button>
      </div>
    </section>
  )
}

export default HeroSection

import React, { useEffect, useMemo, useState } from 'react'
import { ArrowRight, CalendarIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAppContext } from '../context/AppContext'

const getMovieId = (movie) => String(
  movie?._id ?? movie?.id ?? movie?.tmdbId ?? movie?.title ?? ''
)

const HeroSection = () => {
  const navigate = useNavigate()
  const {
    cityShows,
    selectedLocation,
    image_base_url,
    showsLoading,
    showsError,
  } = useAppContext()

  const [featuredMovieId, setFeaturedMovieId] = useState(null)

  const cityMovies = useMemo(() => {
    const unique = new Map()
    for (const show of cityShows) {
      if (show.movie && typeof show.movie === 'object') {
        unique.set(getMovieId(show.movie), show.movie)
      }
    }
    return [...unique.values()]
  }, [cityShows])

  useEffect(() => {
    if (showsLoading || cityMovies.length === 0) {
      setFeaturedMovieId(null)
      return
    }

    const cityKey = (selectedLocation.city || '')
      .trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const storageKey = `quickshow-featured-${cityKey}`
    let previousId = null

    try {
      previousId = sessionStorage.getItem(storageKey)
    } catch (error) {
      console.warn('Could not read featured movie:', error)
    }

    const choices = cityMovies.filter(item => getMovieId(item) !== previousId)
    const pool = choices.length ? choices : cityMovies
    const selected = pool[Math.floor(Math.random() * pool.length)]
    const id = getMovieId(selected)
    setFeaturedMovieId(id)

    try {
      sessionStorage.setItem(storageKey, id)
    } catch (error) {
      console.warn('Could not save featured movie:', error)
    }
  }, [cityMovies, selectedLocation.city, showsLoading])

  // Never display a movie that is not in the currently selected city's shows.
  const movie = !showsLoading
    ? cityMovies.find(item => getMovieId(item) === featuredMovieId) || null
    : null

  const title = showsLoading
    ? 'Loading movies...'
    : showsError
      ? 'Unable to load movies'
      : movie?.title || `No shows available in ${selectedLocation.city}`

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
      <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/30 to-black/5" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/15 to-transparent" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_70%_30%,rgba(191,219,254,0.16),transparent_55%)]" />

      <div className="relative z-10 flex w-full flex-col items-start
        gap-4 px-5 pt-16 sm:gap-5 sm:px-8 md:px-16 lg:px-24 xl:px-36"
      >
        <span className="rounded-full border border-white/20 bg-white/10
          px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em]
          text-gray-100 backdrop-blur-md sm:px-4 sm:text-xs"
        >
          Now Showing in {selectedLocation.city}
        </span>

        <h1 className="max-w-2xl text-3xl font-extrabold leading-tight
          tracking-tight text-white drop-shadow-lg sm:text-4xl
          md:text-5xl lg:text-6xl"
        >
          {title}
        </h1>

        {movie && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-xs
              text-gray-100 sm:gap-4 sm:text-sm"
            >
              {Number.isFinite(year) && (
                <span className="flex items-center gap-1.5 rounded-full
                  border border-white/15 bg-black/25 px-3 py-1.5 backdrop-blur-sm"
                >
                  <CalendarIcon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  {year}
                </span>
              )}
              {movie.vote_average != null && (
                <span className="rounded-full border border-amber-300/20
                  bg-black/25 px-3 py-1.5 backdrop-blur-sm"
                >
                  ⭐ {Number(movie.vote_average).toFixed(1)}/10
                </span>
              )}
            </div>

            <p className="max-w-xl text-xs leading-6 text-gray-100
              drop-shadow-md sm:text-sm sm:leading-7 md:text-base"
            >
              {movie.overview ||
                `Discover movies playing in ${selectedLocation.city} and book your seats with Quick Show.`}
            </p>
          </>
        )}

        {!movie && !showsLoading && showsError && (
          <p className="max-w-xl text-sm text-gray-200">
            Please check your connection and try again.
          </p>
        )}

        <button
          onClick={() => {
            navigate('/movies')
            window.scrollTo(0, 0)
          }}
          className="group mt-1 flex cursor-pointer items-center gap-2
            rounded-full bg-primary px-6 py-3 text-xs font-semibold text-white
            shadow-lg shadow-black/20 transition-all duration-300
            hover:-translate-y-0.5 hover:bg-primary-dull hover:shadow-xl
            active:translate-y-0 sm:px-7 sm:py-3.5 sm:text-sm"
        >
          Explore Movies
          <ArrowRight className="h-4 w-4 transition-transform duration-300
            group-hover:translate-x-1 sm:h-5 sm:w-5" />
        </button>
      </div>
    </section>
  )
}

export default HeroSection

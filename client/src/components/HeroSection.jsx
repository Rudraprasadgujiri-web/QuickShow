
import React, {
  useEffect,
  useMemo,
  useState,
} from 'react'

import {
  ArrowRight,
  CalendarIcon,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import { useAppContext } from '../context/AppContext'

const ROTATION_INTERVAL = 8000

const getMovieId = (movie) =>
  String(
    movie?._id ??
    movie?.id ??
    movie?.tmdbId ??
    movie?.title ??
    ''
  )

const HeroSection = () => {
  const navigate = useNavigate()

  const {
    cityShows = [],
    selectedLocation,
    image_base_url,
    showsLoading,
    showsError,
  } = useAppContext()

  const city = selectedLocation?.city || 'Mumbai'

  const [activeIndex, setActiveIndex] = useState(0)
  const [loadedImages, setLoadedImages] = useState({})
  const [failedImages, setFailedImages] = useState({})
  const [visibleBackdrop, setVisibleBackdrop] = useState(null)

  // Extract unique movies with valid backdrops.
  const cityMovies = useMemo(() => {
    const unique = new Map()

    for (const show of cityShows) {
      const movie = show?.movie

      if (!movie || typeof movie !== 'object') {
        continue
      }

      const id = getMovieId(movie)

      if (id && !unique.has(id)) {
        unique.set(id, movie)
      }
    }

    return [...unique.values()]
      .filter((movie) => movie?.backdrop_path)
      .sort((a, b) =>
        getMovieId(a).localeCompare(getMovieId(b))
      )
  }, [cityShows])

  const movieCount = cityMovies.length

  // Reset only when the selected city changes.
  useEffect(() => {
    setActiveIndex(0)
  }, [city])

  // Keep the index valid when movie count changes.
  useEffect(() => {
    if (movieCount === 0) {
      setActiveIndex(0)
      return
    }

    setActiveIndex((current) => current % movieCount)
  }, [movieCount])

  const movie =
    movieCount > 0
      ? cityMovies[activeIndex % movieCount]
      : null

  const backdrop =
    movie?.backdrop_path && image_base_url
      ? `${image_base_url}${movie.backdrop_path}`
      : null

  // Preload current and next movie posters.
  useEffect(() => {
    if (movieCount === 0 || !image_base_url) {
      return
    }

    let cancelled = false

    const currentIndex = activeIndex % movieCount

    const indices = [
      currentIndex,
      (currentIndex + 1) % movieCount,
    ]

    const images = indices.map((index) => {
      const movieItem = cityMovies[index]

      if (!movieItem?.backdrop_path) {
        return null
      }

      const url = `${image_base_url}${movieItem.backdrop_path}`

      const image = new Image()

      image.onload = () => {
        if (cancelled) return

        setLoadedImages((previous) => ({
          ...previous,
          [url]: true,
        }))
      }

      image.onerror = () => {
        if (cancelled) return

        setFailedImages((previous) => ({
          ...previous,
          [url]: true,
        }))
      }

      image.src = url

      if (image.complete && image.naturalWidth > 0) {
        setLoadedImages((previous) => ({
          ...previous,
          [url]: true,
        }))
      }

      return image
    })

    return () => {
      cancelled = true

      images.forEach((image) => {
        if (image) {
          image.onload = null
          image.onerror = null
        }
      })
    }
  }, [
    activeIndex,
    movieCount,
    cityMovies,
    image_base_url,
  ])

  // Keep the old backdrop visible until the new one loads.
  useEffect(() => {
    if (backdrop && loadedImages[backdrop]) {
      setVisibleBackdrop(backdrop)
    }
  }, [backdrop, loadedImages])

  // Automatically rotate every 8 seconds.
  useEffect(() => {
    if (movieCount <= 1) {
      return
    }

    const interval = setInterval(() => {
      setActiveIndex((current) =>
        (current + 1) % movieCount
      )
    }, ROTATION_INTERVAL)

    return () => clearInterval(interval)
  }, [movieCount])

  const previousMovie = () => {
    if (movieCount <= 1) return

    setActiveIndex((current) =>
      (current - 1 + movieCount) % movieCount
    )
  }

  const nextMovie = () => {
    if (movieCount <= 1) return

    setActiveIndex((current) =>
      (current + 1) % movieCount
    )
  }

  const goToMovie = (index) => {
    setActiveIndex(index)
  }

  const year = movie?.release_date
    ? new Date(movie.release_date).getFullYear()
    : null

  const isLoading =
    showsLoading && movieCount === 0

  return (
    <section
      className="
        hero-section
        relative
        flex
        min-h-[560px]
        h-[80svh]
        max-h-[850px]
        items-center
        overflow-hidden
        bg-[#09090b]
        sm:min-h-[600px]
        md:h-screen
      "
    >
      {/* Background poster */}
      {visibleBackdrop && (
        <div
          className="
            absolute
            inset-0
            bg-cover
            bg-center
            transition-opacity
            duration-700
          "
          style={{
            backgroundImage: `url("${visibleBackdrop}")`,
          }}
        />
      )}

      {/* Dark gradients */}
      <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/50 to-black/15" />

      <div className="absolute inset-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/15 to-transparent" />

      {/* Soft lighting */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_70%_30%,rgba(191,219,254,0.16),transparent_55%)]" />

      {/* Hero content */}
      <div
        className="
          relative
          z-10
          flex
          w-full
          flex-col
          items-start
          gap-4
          px-5
          pt-16
          sm:gap-5
          sm:px-8
          md:px-16
          lg:px-24
          xl:px-36
        "
      >
        {isLoading ? (
          <div
            className="flex w-full max-w-2xl animate-pulse flex-col gap-5"
            aria-label="Loading featured movie"
          >
            <div className="h-7 w-44 rounded-full bg-white/15" />
            <div className="h-14 w-3/4 rounded-lg bg-white/15" />
            <div className="h-5 w-48 rounded-lg bg-white/10" />
            <div className="h-24 w-full rounded-lg bg-white/10" />
            <div className="h-12 w-40 rounded-full bg-white/15" />
          </div>
        ) : (
          <>
            {/* City label */}
            <span
              className="
                rounded-full
                border
                border-white/20
                bg-white/10
                px-3
                py-1.5
                text-[10px]
                font-semibold
                uppercase
                tracking-[0.18em]
                text-gray-100
                backdrop-blur-md
                sm:px-4
                sm:text-xs
              "
            >
              Now Showing in {city}
            </span>

            {/* Movie title */}
            <h1
              className="
                max-w-2xl
                text-3xl
                font-extrabold
                leading-tight
                tracking-tight
                text-white
                drop-shadow-lg
                sm:text-4xl
                md:text-5xl
                lg:text-6xl
              "
            >
              {movie?.title ||
                (showsError
                  ? 'Unable to load movies'
                  : `No shows available in ${city}`)}
            </h1>

            {movie && (
              <>
                {/* Movie information */}
                <div className="flex flex-wrap items-center gap-3 text-xs text-gray-100 sm:gap-4 sm:text-sm">
                  {Number.isFinite(year) && (
                    <span className="flex items-center gap-1.5 rounded-full border border-white/15 bg-black/25 px-3 py-1.5 backdrop-blur-sm">
                      <CalendarIcon className="h-4 w-4" />
                      {year}
                    </span>
                  )}

                  {movie.vote_average != null && (
                    <span className="rounded-full border border-amber-300/20 bg-black/25 px-3 py-1.5 backdrop-blur-sm">
                      ⭐ {Number(movie.vote_average).toFixed(1)}/10
                    </span>
                  )}
                </div>

                {/* Overview */}
                <p className="max-w-xl text-xs leading-6 text-gray-100 drop-shadow-md sm:text-sm sm:leading-7 md:text-base">
                  {movie.overview ||
                    `Discover movies playing in ${city} and book your seats with Quick Show.`}
                </p>
              </>
            )}

            {!movie && showsError && (
              <p className="max-w-xl text-sm text-gray-200">
                Please check your connection and try again.
              </p>
            )}

            {/* Explore movies */}
            <button
              onClick={() => {
                navigate('/movies')
                window.scrollTo(0, 0)
              }}
              className="
                group
                mt-1
                flex
                cursor-pointer
                items-center
                gap-2
                rounded-full
                bg-primary
                px-6
                py-3
                text-xs
                font-semibold
                text-white
                shadow-lg
                shadow-black/20
                transition-all
                duration-300
                hover:-translate-y-0.5
                hover:bg-primary-dull
                hover:shadow-xl
                active:translate-y-0
                sm:px-7
                sm:py-3.5
                sm:text-sm
              "
            >
              Explore Movies

              <ArrowRight className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" />
            </button>
          </>
        )}
      </div>

      {/* Movie navigation */}
      {movieCount > 1 && (
        <div className="absolute bottom-12 right-5 z-20 flex items-center gap-3 sm:right-8 md:right-16 lg:right-24 xl:right-36">
          <button
            onClick={previousMovie}
            aria-label="Previous movie"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/35 text-white backdrop-blur-md transition hover:bg-white/20"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <span className="min-w-[48px] text-center text-sm font-medium text-white">
            {activeIndex + 1} / {movieCount}
          </span>

          <button
            onClick={nextMovie}
            aria-label="Next movie"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/35 text-white backdrop-blur-md transition hover:bg-white/20"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Navigation dots */}
      {movieCount > 1 && (
        <div className="absolute bottom-5 left-1/2 z-20 flex max-w-[80vw] -translate-x-1/2 items-center gap-2 overflow-x-auto">
          {cityMovies.map((item, index) => (
            <button
              key={getMovieId(item)}
              onClick={() => goToMovie(index)}
              aria-label={`Show ${item.title}`}
              aria-current={
                index === activeIndex
                  ? 'true'
                  : undefined
              }
              className={`h-2 shrink-0 rounded-full transition-all duration-300 ${
                index === activeIndex
                  ? 'w-7 bg-white'
                  : 'w-2 bg-white/40 hover:bg-white/70'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export default HeroSection

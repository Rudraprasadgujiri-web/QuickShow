
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Heart,
  PlayCircle,
  Star,
  X,
  CalendarDays,
  Clock3,
  Share2,
  Check,
  ArrowRight,
} from 'lucide-react'
import timeFormat from '../lib/timeFormat'
import DateSelect from '../components/DateSelect'
import MovieCard from '../components/MovieCard'
import Loading from '../components/Loading'
import { useAppContext } from '../context/AppContext'
import toast from 'react-hot-toast'

const LANGUAGE_NAMES = {
  hi: 'Hindi',
  en: 'English',
  mr: 'Marathi',
  ta: 'Tamil',
  te: 'Telugu',
  ml: 'Malayalam',
  kn: 'Kannada',
  bn: 'Bengali',
  pa: 'Punjabi',
  gu: 'Gujarati',
}

const normalizeLanguage = (value) => {
  if (!value || typeof value !== 'string') return ''
  return LANGUAGE_NAMES[value.toLowerCase()] || value.trim()
}

const getImageUrl = (path, base) => {
  if (!path) return '/placeholder.png'
  return path.startsWith('http') ? path : `${base}${path}`
}

const MovieDetails = () => {
  const navigate = useNavigate()
  const { id } = useParams()

  const [show, setShow] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showTrailer, setShowTrailer] = useState(false)
  const [showBookingModal, setShowBookingModal] = useState(false)
  const [selectedLanguage, setSelectedLanguage] = useState('')
  const [selectedFormat, setSelectedFormat] = useState('')

  const {
    shows = [],
    axios,
    getToken,
    user,
    fetchFavoriteMovies,
    favoriteMovies = [],
    image_base_url = '',
    selectedLocation,
  } = useAppContext()

  const city = selectedLocation?.city || 'Mumbai'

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
        toast.error(data.message || 'Unable to load movie details')
      }
    } catch (error) {
      console.error('Movie details error:', error)
      setShow({ error: true })
      toast.error(
        error.response?.data?.message ||
        'Unable to load movie details'
      )
    } finally {
      setLoading(false)
    }
  }, [axios, id])

  useEffect(() => {
    getShow()
  }, [getShow])

  useEffect(() => {
    const onEscape = (event) => {
      if (event.key === 'Escape') {
        setShowTrailer(false)
        setShowBookingModal(false)
      }
    }

    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [])

  useEffect(() => {
    if (!showTrailer && !showBookingModal) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [showTrailer, showBookingModal])

  const dateTime = useMemo(
    () => show?.dateTime || show?.shows || [],
    [show]
  )

  // Read only scheduled screenings in the selected city.
  const availableOptions = useMemo(() => {
    const records = Array.isArray(dateTime)
      ? dateTime
      : dateTime && typeof dateTime === 'object'
        ? Object.values(dateTime).flat()
        : []

    const now = Date.now()
    const screenings = records.filter((item) => {
      if (!item || typeof item !== 'object') return false
      if (item.showDateTime) {
        const timestamp = new Date(item.showDateTime).getTime()
        if (!Number.isFinite(timestamp) || timestamp < now) return false
      }
      if (item.city && String(item.city).trim().toLowerCase() !== city.trim().toLowerCase()) {
        return false
      }
      return true
    })

    const languages = [...new Set(
      screenings.map((item) => normalizeLanguage(item.language)).filter(Boolean)
    )]

    const formats = [...new Set(
      screenings
        .filter((item) =>
          !selectedLanguage || normalizeLanguage(item.language) === selectedLanguage
        )
        .map((item) => String(item.format || item.screenFormat || '2D').toUpperCase())
    )]

    return { languages, formats }
  }, [dateTime, city, selectedLanguage])

  // A movie may have many show records for different languages/formats.
  // Recommendations must show only one card per movie.
  const recommendedMovies = useMemo(() => {
    const unique = new Map()
    const now = Date.now()

    for (const item of shows || []) {
      if (!item || typeof item !== 'object') continue
      const candidate = item.movie && typeof item.movie === 'object'
        ? item.movie
        : item
      const movieId = candidate._id ?? candidate.id ?? candidate.tmdbId
      if (movieId == null) continue
      if (String(movieId) === String(id)) continue
      if (candidate.isListed === false || candidate.isArchived === true) continue

      if (item.showDateTime) {
        const time = new Date(item.showDateTime).getTime()
        if (!Number.isFinite(time) || time < now) continue
      }
      if (item.city && String(item.city).trim().toLowerCase() !== city.trim().toLowerCase()) {
        continue
      }

      const key = String(movieId)
      if (!unique.has(key)) unique.set(key, candidate)
    }

    return [...unique.values()].slice(0, 4)
  }, [shows, id, city])

  const movie = show?.movie
  const trailer = show?.trailer || null

  const posterUrl = getImageUrl(
    movie?.poster_path,
    image_base_url
  )

  const backdropUrl = movie?.backdrop_path
    ? getImageUrl(movie.backdrop_path, image_base_url)
    : null

  const genres = Array.isArray(movie?.genres)
    ? movie.genres
        .map((genre) =>
          typeof genre === 'string' ? genre : genre?.name
        )
        .filter(Boolean)
    : []

  const runtime = Number(movie?.runtime)

  const releaseYear = movie?.release_date
    ? movie.release_date.split('-')[0]
    : 'N/A'

  const rating = Number(movie?.vote_average)

  const isFavorite = favoriteMovies.some(
    (item) =>
      String(item._id) === String(movie?._id) ||
      String(item._id) === String(id)
  )

  const handleFavorite = async () => {
    if (!user) {
      toast.error('Please login to proceed')
      return
    }

    try {
      const token = await getToken()

      const { data } = await axios.post(
        '/api/user/update-favorite',
        { movieId: movie?._id || id },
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
        toast.error(data.message || 'Unable to update favorites')
      }
    } catch (error) {
      console.error('Favorite error:', error)
      toast.error('Unable to update favorites')
    }
  }

  const openBookingModal = () => {
    const languages = availableOptions.languages
    if (languages.length === 0) {
      toast.error('No upcoming showtimes available in this city')
      return
    }
    // Reset selection each time; formats are calculated for the chosen language.
    setSelectedLanguage(languages.length === 1 ? languages[0] : '')
    setSelectedFormat('')
    setShowBookingModal(true)
  }

  const continueBooking = () => {
    if (!selectedLanguage || !selectedFormat) {
      toast.error('Please select language and format')
      return
    }

    setShowBookingModal(false)

    document.getElementById('dateSelect')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })

    toast.success(
      `${selectedLanguage} • ${selectedFormat} selected`
    )
  }

  const handleShare = async () => {
    const url = window.location.href

    try {
      if (navigator.share) {
        await navigator.share({
          title: movie?.title || 'Quick Show',
          url,
        })
      } else {
        await navigator.clipboard.writeText(url)
        toast.success('Movie link copied')
      }
    } catch (error) {
      if (error.name !== 'AbortError') {
        toast.error('Unable to share movie')
      }
    }
  }

  if (loading) return <Loading />

  if (!show || show.error || !movie) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-5 text-white">
        <p>Unable to load movie details.</p>
        <button
          onClick={getShow}
          className="rounded-lg bg-primary px-6 py-3"
        >
          Try Again
        </button>
        <button
          onClick={() => navigate('/movies')}
          className="rounded-lg bg-gray-800 px-6 py-3"
        >
          Back to Movies
        </button>
      </div>
    )
  }

  const castMembers = movie.cast || movie.casts || []

  return (
    <>
      {/* MOVIE DETAILS HERO */}
      <section className="relative min-h-[620px] overflow-hidden bg-[#101014] pt-28 text-white md:pt-36">
        {backdropUrl && (
          <div
            className="absolute inset-0 bg-cover bg-center opacity-75"
            style={{
              backgroundImage: `url("${backdropUrl}")`,
            }}
          />
        )}

        <div className="absolute inset-0 bg-gradient-to-r from-[#101014] via-[#101014]/85 to-[#101014]/25" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#101014] via-transparent to-black/30" />

        <div className="relative z-10 mx-auto flex max-w-7xl flex-col gap-8 px-5 pb-16 sm:px-8 md:flex-row md:items-center md:gap-12 lg:px-12">
          {/* POSTER */}
          <div className="mx-auto w-52 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl md:mx-0 md:w-64 lg:w-72">
            <div className="relative">
              <img
                src={posterUrl}
                alt={`${movie.title} poster`}
                className="aspect-[2/3] w-full object-cover"
                onError={(event) => {
                  event.currentTarget.onerror = null
                  event.currentTarget.src = '/placeholder.png'
                }}
              />

              {trailer?.key && (
                <button
                  onClick={() => setShowTrailer(true)}
                  className="absolute bottom-0 flex w-full items-center justify-center gap-2 bg-black/75 px-3 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-black/90"
                >
                  <PlayCircle className="h-5 w-5" />
                  Watch Trailer
                </button>
              )}
            </div>
          </div>

          {/* MOVIE INFORMATION */}
          <div className="flex min-w-0 max-w-2xl flex-1 flex-col items-start gap-5">
            <div className="flex w-full flex-wrap items-start justify-between gap-3">
              <h1 className="max-w-xl text-3xl font-extrabold leading-tight sm:text-4xl lg:text-5xl">
                {movie.title}
              </h1>

              <button
                onClick={handleShare}
                className="flex items-center gap-2 rounded-lg border border-white/15 bg-black/40 px-4 py-2 text-sm text-gray-200 transition hover:bg-white/15"
              >
                <Share2 className="h-4 w-4" />
                Share
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/50 px-4 py-3">
                <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
                <span className="text-lg font-bold">
                  {Number.isFinite(rating)
                    ? `${rating.toFixed(1)}/10`
                    : 'N/A'}
                </span>
                <span className="text-xs text-gray-300">
                  TMDB Rating
                </span>
              </div>

              <button
                onClick={handleFavorite}
                aria-label={
                  isFavorite
                    ? 'Remove from favorites'
                    : 'Add to favorites'
                }
                className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/50 px-4 py-3 text-sm transition hover:bg-white/15"
              >
                <Heart
                  className={`h-5 w-5 ${
                    isFavorite
                      ? 'fill-primary text-primary'
                      : 'text-white'
                  }`}
                />
                {isFavorite ? 'Interested' : "I'm interested"}
              </button>
            </div>

            {/* FORMAT */}
            <div className="flex flex-wrap gap-2">
              {(availableOptions.formats.length
                ? availableOptions.formats
                : ['Format not listed']
              ).map((format) => (
                <span
                  key={format}
                  className="rounded-md border border-white/20 bg-white/15 px-3 py-1.5 text-xs font-semibold backdrop-blur-sm"
                >
                  {format}
                </span>
              ))}
            </div>

            {/* LANGUAGE */}
            <div className="flex flex-wrap gap-2">
              {(availableOptions.languages.length
                ? availableOptions.languages
                : [
                    normalizeLanguage(movie.original_language) ||
                    'Language not listed',
                  ]
              ).map((language) => (
                <span
                  key={language}
                  className="rounded-md border border-white/20 bg-white/15 px-3 py-1.5 text-xs font-semibold backdrop-blur-sm"
                >
                  {language}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-sm text-gray-200">
              <span className="flex items-center gap-1.5">
                <Clock3 className="h-4 w-4" />
                {Number.isFinite(runtime) && runtime > 0
                  ? timeFormat(runtime)
                  : 'Runtime N/A'}
              </span>

              <span>•</span>
              <span>{genres.join(', ') || 'Genre unavailable'}</span>

              <span>•</span>
              <span className="flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4" />
                {releaseYear}
              </span>
            </div>

            <p className="max-w-xl text-sm leading-7 text-gray-200 sm:text-base">
              {movie.overview || 'No overview available.'}
            </p>

            <p className="text-xs text-gray-300">
              Showing in {city}
            </p>

            <button
              onClick={openBookingModal}
              className="flex w-full max-w-xs items-center justify-center gap-2 rounded-xl bg-primary px-8 py-4 text-sm font-bold text-white shadow-lg shadow-black/20 transition hover:-translate-y-0.5 hover:bg-primary-dull sm:text-base"
            >
              Book Tickets
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      </section>

      {/* BELOW HERO */}
      <main className="mx-auto max-w-7xl px-5 pb-24 text-white sm:px-8 lg:px-12">
        <section className="pt-12">
          <h2 className="text-xl font-semibold">
            About the Movie
          </h2>
          <p className="mt-4 max-w-4xl text-sm leading-7 text-gray-400">
            {movie.overview || 'No overview available.'}
          </p>
        </section>

        {/* CAST */}
        <section className="pt-14">
          <h2 className="text-xl font-semibold">
            Your Favorite Cast
          </h2>

          {castMembers.length > 0 ? (
            <div className="no-scrollbar mt-6 flex gap-5 overflow-x-auto pb-4">
              {castMembers.slice(0, 12).map((cast, index) => (
                <div
                  key={cast.id || cast._id || index}
                  className="w-24 shrink-0 text-center"
                >
                  <img
                    src={
                      cast.profile_path
                        ? getImageUrl(
                            cast.profile_path,
                            image_base_url
                          )
                        : '/placeholder.png'
                    }
                    alt={cast.name || 'Cast member'}
                    className="mx-auto h-20 w-20 rounded-full object-cover"
                    onError={(event) => {
                      event.currentTarget.onerror = null
                      event.currentTarget.src = '/placeholder.png'
                    }}
                  />
                  <p className="mt-3 text-xs font-medium">
                    {cast.name}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-gray-400">
              Cast information is not available.
            </p>
          )}
        </section>

        {/* EXISTING DATE / THEATRE SELECTION */}
        <section
          id="dateSelect"
          className="scroll-mt-28 pt-14"
        >
         <DateSelect
  dateTime={dateTime}
  id={movie._id || movie.id || id}
  bookingLanguage={selectedLanguage}
  bookingFormat={selectedFormat}
  selectedCity={city}
/>
        </section>

        {/* RECOMMENDATIONS: unique movies, not duplicate language shows */}
        <section className="pt-16">
          <h2 className="mb-8 text-xl font-semibold">You May Also Like</h2>

          {recommendedMovies.length > 0 ? (
            <div className="grid grid-cols-2 justify-items-center gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-6">
              {recommendedMovies.map((movieItem) => (
                <MovieCard
                  key={String(movieItem._id ?? movieItem.id ?? movieItem.tmdbId)}
                  movie={movieItem}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-400">No other movies are currently available.</p>
          )}

          <div className="mt-14 flex justify-center">
            <button
              onClick={() => {
                navigate('/movies')
                window.scrollTo(0, 0)
              }}
              className="rounded-full bg-primary px-10 py-3 text-sm font-semibold transition hover:bg-primary-dull"
            >
              Show More Movies
            </button>
          </div>
        </section>
      </main>

      {/* LANGUAGE & FORMAT POPUP */}
      {showBookingModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowBookingModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Select language and format"
            className="w-full max-w-lg overflow-hidden rounded-2xl bg-white text-gray-900 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-5">
              <div>
                <p className="text-xs text-gray-500">
                  {movie.title}
                </p>
                <h2 className="mt-1 text-xl font-bold">
                  Select language and format
                </h2>
              </div>

              <button
                onClick={() => setShowBookingModal(false)}
                aria-label="Close selection"
                className="rounded-full p-1 text-gray-500 hover:bg-gray-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[65vh] space-y-6 overflow-y-auto px-6 py-6">
              <div>
                <h3 className="mb-3 text-sm font-bold">
                  Select Language
                </h3>

                <div className="flex flex-wrap gap-2">
                  {availableOptions.languages.length > 0 ? (
                    availableOptions.languages.map((language) => (
                      <button
                        key={language}
                        onClick={() => {
                          setSelectedLanguage(language)
                          const matching = availableOptions.languages.includes(language)
                            ? [...new Set(
                                (Array.isArray(dateTime) ? dateTime : Object.values(dateTime || {}).flat())
                                  .filter((entry) => entry && normalizeLanguage(entry.language) === language)
                                  .filter((entry) => !entry.city || String(entry.city).trim().toLowerCase() === city.trim().toLowerCase())
                                  .filter((entry) => !entry.showDateTime || new Date(entry.showDateTime).getTime() >= Date.now())
                                  .map((entry) => String(entry.format || entry.screenFormat || '2D').toUpperCase())
                              )]
                            : []
                          setSelectedFormat(matching.length === 1 ? matching[0] : '')
                        }}
                        className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                          selectedLanguage === language
                            ? 'border-rose-500 bg-rose-50 text-rose-600'
                            : 'border-gray-300 bg-white text-gray-600 hover:border-rose-300'
                        }`}
                      >
                        {language}
                      </button>
                    ))
                  ) : (
                    <p className="text-sm text-gray-500">
                      No scheduled languages are available.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <h3 className="mb-3 text-sm font-bold">
                  Select Format
                </h3>

                <div className="flex flex-wrap gap-2">
                  {availableOptions.formats.map((format) => (
                    <button
                      key={format}
                      onClick={() => setSelectedFormat(format)}
                      className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                        selectedFormat === format
                          ? 'border-rose-500 bg-rose-50 text-rose-600'
                          : 'border-gray-300 bg-white text-gray-600 hover:border-rose-300'
                      }`}
                    >
                      {format}
                    </button>
                  ))}
                </div>

                {availableOptions.formats.length === 0 && (
                  <p className="text-sm text-gray-500">
                    No scheduled formats are available.
                  </p>
                )}
              </div>
            </div>

            <div className="border-t border-gray-100 px-6 py-4">
              <button
                onClick={continueBooking}
                disabled={
                  !selectedLanguage || !selectedFormat
                }
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 font-semibold text-white transition hover:bg-primary-dull disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Check className="h-5 w-5" />
                Continue to Showtimes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TRAILER POPUP */}
      {showTrailer && trailer?.key && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setShowTrailer(false)}
        >
          <div
            className="relative w-full max-w-5xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              onClick={() => setShowTrailer(false)}
              aria-label="Close trailer"
              className="absolute -top-12 right-0 flex items-center gap-2 text-white transition hover:text-primary"
            >
              <X className="h-6 w-6" />
              Close
            </button>

            <div className="aspect-video overflow-hidden rounded-xl bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${trailer.key}?autoplay=1&rel=0`}
                title={
                  trailer.name || `${movie.title} Trailer`
                }
                className="h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default MovieDetails

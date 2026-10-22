
import React, { useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  Clock,
  Languages,
  MapPin,
  MonitorPlay,
  Ticket,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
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
  const text = String(value || '').trim()
  return LANGUAGE_NAMES[text.toLowerCase()] || text
}

const normalizeFormat = (value) =>
  String(value || '2D').trim().toUpperCase()

const getDateKey = (date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')

const DateSelect = ({
  dateTime = [],
  id,
  bookingLanguage = '',
  bookingFormat = '',
  selectedCity = '',
}) => {
  const navigate = useNavigate()

  const [selectedDate, setSelectedDate] = useState('')
  const [selectedLanguage, setSelectedLanguage] = useState('')
  const [selectedFormat, setSelectedFormat] = useState('')
  const [selectedShowId, setSelectedShowId] = useState('')

  const allShows = useMemo(() => {
    const normalizeShow = (item, fallbackDate = '') => {
      if (!item || typeof item !== 'object') return null

      const rawDate =
        item.showDateTime ||
        item.dateTime ||
        item.date ||
        fallbackDate

      const date = new Date(rawDate)

      if (Number.isNaN(date.getTime())) return null

      return {
        ...item,
        showId: String(item.showId || item._id || item.id || ''),
        dateKey: getDateKey(date),
        timestamp: date.getTime(),
        time:
          item.time ||
          date.toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          }),
        language: normalizeLanguage(item.language),
        format: normalizeFormat(
          item.format || item.screenFormat
        ),
        city: String(item.city || '').trim(),
        theatre: String(item.theatre || '').trim(),
      }
    }

    if (Array.isArray(dateTime)) {
      return dateTime.map((item) => normalizeShow(item)).filter(Boolean)
    }

    if (dateTime && typeof dateTime === 'object') {
      return Object.entries(dateTime).flatMap(([date, items]) =>
        (Array.isArray(items) ? items : [items])
          .map((item) => normalizeShow(item, date))
          .filter(Boolean)
      )
    }

    return []
  }, [dateTime])

  const upcomingShows = useMemo(() => {
    const city = selectedCity.trim().toLowerCase()

    return allShows.filter((item) => {
      if (item.timestamp <= Date.now()) return false

      if (city && item.city.toLowerCase() !== city) {
        return false
      }

      return true
    })
  }, [allShows, selectedCity])

  const languages = useMemo(
    () =>
      [...new Set(upcomingShows.map((item) => item.language))]
        .filter(Boolean)
        .sort(),
    [upcomingShows]
  )

  useEffect(() => {
    setSelectedLanguage(normalizeLanguage(bookingLanguage))
  }, [bookingLanguage])

  useEffect(() => {
    setSelectedFormat(
      bookingFormat ? normalizeFormat(bookingFormat) : ''
    )
  }, [bookingFormat])

  useEffect(() => {
    if (
      selectedLanguage &&
      !languages.includes(selectedLanguage)
    ) {
      setSelectedLanguage('')
    }
  }, [languages, selectedLanguage])

  const formats = useMemo(() => {
    const matchingShows = upcomingShows.filter(
      (item) =>
        !selectedLanguage ||
        item.language.toLowerCase() ===
          selectedLanguage.toLowerCase()
    )

    return [
      ...new Set(matchingShows.map((item) => item.format)),
    ].sort()
  }, [upcomingShows, selectedLanguage])

  useEffect(() => {
    if (selectedFormat && !formats.includes(selectedFormat)) {
      setSelectedFormat('')
    }
  }, [formats, selectedFormat])

  const filteredShows = useMemo(
    () =>
      upcomingShows.filter((item) => {
        const languageMatches =
          !selectedLanguage ||
          item.language.toLowerCase() ===
            selectedLanguage.toLowerCase()

        const formatMatches =
          !selectedFormat || item.format === selectedFormat

        return languageMatches && formatMatches
      }),
    [upcomingShows, selectedLanguage, selectedFormat]
  )

  const dates = useMemo(
    () =>
      [...new Set(filteredShows.map((item) => item.dateKey))]
        .sort(),
    [filteredShows]
  )

  useEffect(() => {
    setSelectedDate((current) =>
      dates.includes(current) ? current : dates[0] || ''
    )
  }, [dates])

  const selectedShows = useMemo(
    () =>
      filteredShows
        .filter((item) => item.dateKey === selectedDate)
        .sort((a, b) => a.timestamp - b.timestamp),
    [filteredShows, selectedDate]
  )

  useEffect(() => {
    setSelectedShowId((current) =>
      selectedShows.some((item) => item.showId === current)
        ? current
        : ''
    )
  }, [selectedShows])

  const selectedShow = selectedShows.find(
    (item) => item.showId && item.showId === selectedShowId
  )

  const handleBooking = () => {
    if (!id) {
      toast.error('Movie ID is missing')
      return
    }

    if (!selectedShow) {
      toast.error('Please select a theatre and showtime')
      return
    }

    const query = new URLSearchParams({
      showId: selectedShow.showId,
      language: selectedShow.language,
      format: selectedShow.format,
    })

    navigate(
      `/movies/${encodeURIComponent(String(id))}/${encodeURIComponent(selectedShow.dateKey)}?${query.toString()}`
    )

    window.scrollTo(0, 0)
  }

  return (
    <div className="py-8 text-white">
      <div className="rounded-2xl border border-white/10 bg-[#141419] p-5 shadow-xl sm:p-8">
        <div className="mb-8">
          <div className="flex items-center gap-3">
            <Ticket className="h-6 w-6 text-primary" />
            <h2 className="text-xl font-bold sm:text-2xl">
              Book Your Tickets
            </h2>
          </div>
          <p className="mt-2 text-sm text-gray-400">
            Choose your language, format, date and showtime.
          </p>
        </div>

        {/* LANGUAGE */}
        <div className="mb-7">
          <div className="mb-3 flex items-center gap-2">
            <Languages className="h-5 w-5 text-primary" />
            <h3 className="font-semibold">Language</h3>
          </div>

          <div className="flex flex-wrap gap-3">
            {languages.map((language) => (
              <button
                key={language}
                type="button"
                onClick={() => {
                  setSelectedLanguage(language)
                  setSelectedFormat('')
                  setSelectedShowId('')
                }}
                className={`rounded-full border px-5 py-2 text-sm transition ${
                  selectedLanguage === language
                    ? 'border-primary bg-primary text-white'
                    : 'border-white/20 bg-white/5 hover:border-primary'
                }`}
              >
                {language}
              </button>
            ))}
          </div>
        </div>

        {/* FORMAT */}
        <div className="mb-7">
          <div className="mb-3 flex items-center gap-2">
            <MonitorPlay className="h-5 w-5 text-primary" />
            <h3 className="font-semibold">Screening Format</h3>
          </div>

          <div className="flex flex-wrap gap-3">
            {formats.map((format) => (
              <button
                key={format}
                type="button"
                onClick={() => {
                  setSelectedFormat(format)
                  setSelectedShowId('')
                }}
                className={`rounded-full border px-5 py-2 text-sm transition ${
                  selectedFormat === format
                    ? 'border-primary bg-primary text-white'
                    : 'border-white/20 bg-white/5 hover:border-primary'
                }`}
              >
                {format}
              </button>
            ))}
          </div>
        </div>

        {/* DATE */}
        <div className="mb-8">
          <div className="mb-3 flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-primary" />
            <h3 className="font-semibold">Select Date</h3>
          </div>

          {dates.length === 0 ? (
            <p className="text-sm text-gray-400">
              No upcoming screenings match your selection.
            </p>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-2">
              {dates.map((date) => {
                const parsed = new Date(`${date}T00:00:00`)

                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => {
                      setSelectedDate(date)
                      setSelectedShowId('')
                    }}
                    className={`flex min-w-20 flex-col items-center rounded-xl border px-4 py-3 transition ${
                      selectedDate === date
                        ? 'border-primary bg-primary text-white'
                        : 'border-white/15 bg-white/5 hover:border-primary'
                    }`}
                  >
                    <span className="text-xs">
                      {parsed.toLocaleDateString('en-IN', {
                        weekday: 'short',
                      })}
                    </span>
                    <span className="text-xl font-bold">
                      {parsed.getDate()}
                    </span>
                    <span className="text-xs">
                      {parsed.toLocaleDateString('en-IN', {
                        month: 'short',
                      })}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* THEATRES AND SHOWTIMES */}
        <div>
          <div className="mb-4 flex items-center gap-2">
            <MapPin className="h-5 w-5 text-primary" />
            <h3 className="text-lg font-semibold">
              Available Theatres & Showtimes
            </h3>
          </div>

          {selectedShows.length === 0 ? (
            <p className="rounded-xl border border-white/10 bg-white/5 p-5 text-sm text-gray-400">
              No screenings available for the selected options.
              Try another language, format or date.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {selectedShows.map((item, index) => {
                const isSelected =
                  selectedShowId === item.showId &&
                  Boolean(item.showId)

                return (
                  <div
                    key={
                      item.showId ||
                      `${item.theatre}-${item.timestamp}-${index}`
                    }
                    className={`rounded-xl border p-5 transition ${
                      isSelected
                        ? 'border-primary bg-primary/10'
                        : 'border-white/10 bg-black/25'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <MapPin className="mt-1 h-5 w-5 shrink-0 text-primary" />
                      <div>
                        <h4 className="font-semibold">
                          {item.theatre || 'Theatre not specified'}
                        </h4>
                        <p className="text-sm text-gray-400">
                          {item.city || 'City not specified'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2 text-xs">
                      <span className="rounded-md bg-white/10 px-3 py-1.5">
                        {item.language || 'Language unavailable'}
                      </span>
                      <span className="rounded-md bg-white/10 px-3 py-1.5">
                        {item.format}
                      </span>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="flex items-center gap-2 text-sm font-semibold">
                          <Clock className="h-4 w-4 text-primary" />
                          {item.time}
                        </p>
                        {item.showPrice != null && (
                          <p className="mt-2 text-sm text-gray-400">
                            ₹{item.showPrice} per seat
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!item.showId}
                        onClick={() => setSelectedShowId(item.showId)}
                        className={`rounded-lg border px-4 py-2 text-sm font-semibold transition disabled:opacity-40 ${
                          isSelected
                            ? 'border-primary bg-primary text-white'
                            : 'border-primary text-primary hover:bg-primary hover:text-white'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Select'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* CONTINUE */}
        <div className="mt-8 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center">
          <div className="text-sm text-gray-400">
            {selectedShow ? (
              <p>
                {selectedShow.language} • {selectedShow.format}
                {' • '}
                {selectedShow.theatre} • {selectedShow.time}
              </p>
            ) : (
              <p>Select a showtime to continue.</p>
            )}
          </div>

          <button
            type="button"
            onClick={handleBooking}
            disabled={!selectedShow}
            className="flex items-center justify-center gap-2 rounded-xl bg-primary px-7 py-3 font-semibold text-white transition hover:bg-primary-dull disabled:cursor-not-allowed disabled:opacity-40"
          >
            Continue to Seats
            <Ticket className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  )
}

export default DateSelect

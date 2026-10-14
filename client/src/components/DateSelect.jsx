
import React, { useMemo, useState } from 'react'
import BlurCircle from './BlurCircle'
import { ChevronLeftIcon, ChevronRightIcon, MapPin, Languages, Clock } from 'lucide-react'
import toast from 'react-hot-toast'
import { useNavigate } from 'react-router-dom'

const DateSelect = ({ dateTime = {}, id }) => {
  const navigate = useNavigate()

  const [selected, setSelected] = useState(null)
  const [selectedLanguage, setSelectedLanguage] = useState('All languages')

  const dates = Object.keys(dateTime || {})

  // Get the languages available for this movie.
  const languages = useMemo(() => {
    const allShows = Object.values(dateTime || {}).flat()

    return [
      'All languages',
      ...new Set(
        allShows
          .map(show => show.language?.trim())
          .filter(Boolean)
      ),
    ]
  }, [dateTime])

  // Filter shows by the selected date and language.
  const selectedShows = selected && Array.isArray(dateTime[selected])
    ? dateTime[selected].filter(show =>
        selectedLanguage === 'All languages' ||
        show.language?.toLowerCase() === selectedLanguage.toLowerCase()
      )
    : []

  const onBookHandler = () => {
    if (!selected) {
      return toast('Please select a date')
    }

    if (selectedShows.length === 0) {
      return toast('No shows available for this language and date')
    }

    const languageQuery = selectedLanguage !== 'All languages'
      ? `?language=${encodeURIComponent(selectedLanguage)}`
      : ''

    navigate(`/movies/${id}/${selected}${languageQuery}`)
    window.scrollTo(0, 0)
  }

  return (
    <div id="dateSelect" className="pt-20">
      <div className="relative rounded-lg border border-primary/20 bg-primary/10 p-8">
        <BlurCircle top="-100px" left="-100px" />
        <BlurCircle top="100px" right="0px" />

        <div className="relative">
          <p className="text-lg font-semibold">Choose Your Language</p>

          <div className="mt-4 flex flex-wrap gap-3">
            {languages.map(language => (
              <button
                type="button"
                key={language}
                onClick={() => setSelectedLanguage(language)}
                className={`rounded-full border px-4 py-2 text-sm transition ${
                  selectedLanguage === language
                    ? 'border-primary bg-primary text-white'
                    : 'border-white/20 hover:border-primary'
                }`}
              >
                {language}
              </button>
            ))}
          </div>

          <p className="mt-8 text-lg font-semibold">Choose Date</p>

          {dates.length === 0 ? (
            <p className="mt-4 text-sm text-gray-400">
              No shows are available for this movie yet.
            </p>
          ) : (
            <div className="mt-5 flex flex-wrap items-center gap-4">
              <ChevronLeftIcon className="hidden md:block" size={24} />

              {dates.map(date => (
                <button
                  type="button"
                  key={date}
                  onClick={() => setSelected(date)}
                  className={`flex h-14 w-14 flex-col items-center justify-center rounded ${
                    selected === date
                      ? 'bg-primary text-white'
                      : 'border border-primary/70'
                  }`}
                >
                  <span>{new Date(date).getDate()}</span>
                  <span>
                    {new Date(date).toLocaleDateString('en-US', {
                      month: 'short',
                    })}
                  </span>
                </button>
              ))}

              <ChevronRightIcon className="hidden md:block" size={24} />
            </div>
          )}
        </div>

        {selected && (
          <div className="relative mt-8">
            <h3 className="text-lg font-semibold">
              Available Theatres and Showtimes
            </h3>

            {selectedShows.length === 0 ? (
              <p className="mt-3 text-sm text-gray-400">
                No shows are available for {selectedLanguage} on this date.
                Try another language or date.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                {selectedShows.map((item, index) => (
                  <div
                    key={item.showId || `${item.theatre}-${item.time}-${index}`}
                    className="rounded-lg border border-white/10 bg-black/30 p-4"
                  >
                    <div className="flex items-start gap-3">
                      <MapPin className="mt-1 h-5 w-5 shrink-0 text-primary" />

                      <div>
                        <p className="font-semibold">
                          {item.theatre || 'Theatre not specified'}
                        </p>
                        <p className="mt-1 text-sm text-gray-400">
                          {item.city || 'City not specified'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-3 text-sm text-gray-300">
                      <span className="flex items-center gap-2">
                        <Languages size={16} className="text-primary" />
                        {item.language || 'Language not specified'}
                      </span>

                      {item.time && (
                        <span className="flex items-center gap-2">
                          <Clock size={16} className="text-primary" />
                          {item.time}
                        </span>
                      )}
                    </div>

                    {item.showPrice != null && (
                      <p className="mt-3 text-sm">
                        Ticket price: ₹{item.showPrice}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="relative mt-8 flex justify-end">
          <button
            type="button"
            onClick={onBookHandler}
            disabled={!selected || selectedShows.length === 0}
            className="rounded bg-primary px-8 py-2 text-white transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Book Now
          </button>
        </div>
      </div>
    </div>
  )
}

export default DateSelect

import React, { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { assets } from '../assets/assets'
import Loading from '../components/Loading'
import { ArrowRightIcon, ClockIcon } from 'lucide-react'
import isoTimeFormat from '../lib/isoTimeFormat'
import BlurCircle from '../components/BlurCircle'
import toast from 'react-hot-toast'
import { useAppContext } from '../context/AppContext'

const SeatLayout = () => {
  const groupRows = [
    ['A', 'B'],
    ['C', 'D'],
    ['E', 'F'],
    ['G', 'H'],
    ['I', 'J'],
  ]

  const { id, date } = useParams()

  const [selectedSeats, setSelectedSeats] = useState([])
  const [selectedTime, setSelectedTime] = useState(null)
  const [show, setShow] = useState(null)
  const [occupiedSeats, setOccupiedSeats] = useState([])
  const [isBooking, setIsBooking] = useState(false)

  const { axios, getToken, user } = useAppContext()

  // Load movie/show information
  const getShow = useCallback(async () => {
    try {
      const { data } = await axios.get(`/api/show/${id}`)

      if (data.success) {
        setShow(data)
      } else {
        toast.error(data.message || 'Unable to load show')
      }
    } catch (error) {
      console.error(
        'Get show error:',
        error.response?.data || error.message
      )
      toast.error('Unable to load show information')
    }
  }, [axios, id])

  useEffect(() => {
    getShow()
  }, [getShow])

  // Refresh seat availability for the selected showtime
  const getOccupiedSeats = useCallback(async () => {
    if (!selectedTime?.showId) return

    try {
      const token = user ? await getToken() : null

      const { data } = await axios.get(
        `/api/booking/seats/${selectedTime.showId}`,
        token
          ? {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          : {}
      )

      if (data.success) {
        const confirmedSeats = data.confirmedSeats || []
        const heldSeats = data.heldSeats || []
        const myHeldSeats = data.myHeldSeats || []

        // Confirmed seats are always unavailable.
        // Other users' active holds are unavailable too.
        const unavailableSeats = [
          ...new Set([
            ...confirmedSeats,
            ...heldSeats.filter(
              seat => !myHeldSeats.includes(seat)
            ),
          ]),
        ]

        setOccupiedSeats(unavailableSeats)

        // Remove selections that are no longer available.
        setSelectedSeats(previous =>
          previous.filter(
            seat =>
              !unavailableSeats.includes(seat) ||
              myHeldSeats.includes(seat)
          )
        )
      } else {
        toast.error(
          data.message || 'Unable to load seat availability'
        )
      }
    } catch (error) {
      console.error(
        'Get occupied seats error:',
        error.response?.data || error.message
      )
      toast.error('Unable to load seat availability')
    }
  }, [axios, getToken, selectedTime, user])

  useEffect(() => {
    setSelectedSeats([])
    setOccupiedSeats([])

    if (selectedTime?.showId) {
      getOccupiedSeats()
    }
  }, [selectedTime, getOccupiedSeats])

  // Select or deselect a seat
  const handleSeatClick = seatId => {
    if (!selectedTime) {
      toast('Please select a showtime first')
      return
    }

    if (occupiedSeats.includes(seatId)) {
      toast.error('This seat is unavailable')
      return
    }

    setSelectedSeats(previous => {
      if (previous.includes(seatId)) {
        return previous.filter(seat => seat !== seatId)
      }

      if (previous.length >= 5) {
        toast.error('You can only select 5 seats')
        return previous
      }

      return [...previous, seatId]
    })
  }

  // Render one row of nine seats
  const renderSeats = (row, count = 9) => (
    <div key={row} className="flex gap-2 mt-2">
      <div className="flex flex-wrap items-center justify-center gap-2">
        {Array.from({ length: count }, (_, index) => {
          const seatId = `${row}${index + 1}`
          const isSelected = selectedSeats.includes(seatId)
          const isOccupied = occupiedSeats.includes(seatId)

          return (
            <button
              key={seatId}
              type="button"
              disabled={isOccupied || isBooking}
              onClick={() => handleSeatClick(seatId)}
              aria-label={`Seat ${seatId}${isOccupied ? ', unavailable' : ''}`}
              aria-pressed={isSelected}
              className={`h-8 w-8 rounded border border-primary/60
                ${
                  isSelected
                    ? 'bg-primary text-white'
                    : 'hover:bg-primary/20'
                }
                ${
                  isOccupied
                    ? 'opacity-40 cursor-not-allowed'
                    : 'cursor-pointer'
                }`}
            >
              {seatId}
            </button>
          )
        })}
      </div>
    </div>
  )

  // Hold seats first, then create the Stripe Checkout session
  const bookTickets = async () => {
    if (isBooking) return

    if (!user) {
      toast.error('Please log in to proceed')
      return
    }

    if (!selectedTime || selectedSeats.length === 0) {
      toast.error('Please select a showtime and seats')
      return
    }

    setIsBooking(true)

    try {
      const token = await getToken()

      if (!token) {
        throw new Error('Unable to authenticate. Please sign in again.')
      }

      const bookingDetails = {
        showId: selectedTime.showId,
        selectedSeats: [...selectedSeats],
      }

      const config = {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }

      // Step 1: Create/refresh the five-minute seat hold
      const holdResponse = await axios.post(
        '/api/booking/hold',
        bookingDetails,
        config
      )

      if (!holdResponse.data.success) {
        throw new Error(
          holdResponse.data.message || 'Unable to hold seats'
        )
      }

      // Step 2: Create the booking and Stripe Checkout session
      const { data } = await axios.post(
        '/api/booking/create',
        bookingDetails,
        config
      )

      if (!data.success || !data.url) {
        throw new Error(
          data.message || 'Unable to create checkout session'
        )
      }

      // Redirect to Stripe Checkout
      window.location.assign(data.url)
    } catch (error) {
      const message =
        error.response?.data?.message ||
        error.message ||
        'Booking failed. Please try again.'

      console.error(
        'Booking error:',
        error.response?.data || error.message
      )

      toast.error(message)

      // Refresh availability after a failed booking attempt
      await getOccupiedSeats()
    } finally {
      setIsBooking(false)
    }
  }

  if (!show) {
    return <Loading />
  }

  const showtimes = show.dateTime?.[date] || []

  return (
    <div className="flex flex-col md:flex-row px-6 md:px-16 lg:px-40 py-30 md:pt-50">
      {/* Available timings */}
      <div className="w-60 bg-primary/10 border border-primary/20 rounded-lg py-10 h-max md:sticky md:top-30">
        <p className="text-lg font-semibold px-6">
          Available Timings
        </p>

        <div className="mt-5 space-y-1">
          {showtimes.map(item => (
            <button
              key={`${item.showId}-${item.time}`}
              type="button"
              onClick={() => setSelectedTime(item)}
              className={`flex items-center gap-2 px-6 py-2 w-max rounded-r-md cursor-pointer transition ${
                selectedTime?.showId === item.showId
                  ? 'bg-primary text-white'
                  : 'hover:bg-primary/20'
              }`}
            >
              <ClockIcon className="w-4 h-4" />
              <span className="text-sm">
                {isoTimeFormat(item.time)}
              </span>
            </button>
          ))}

          {showtimes.length === 0 && (
            <p className="px-6 text-sm text-gray-400">
              No showtimes available for this date.
            </p>
          )}
        </div>
      </div>

      {/* Seat layout */}
      <div className="relative flex-1 flex flex-col items-center max-md:mt-16">
        <BlurCircle top="-100px" left="-100px" />
        <BlurCircle bottom="0" right="0" />

        <h1 className="text-2xl font-semibold mb-4">
          Select your seat
        </h1>

        <img src={assets.screenImage} alt="Cinema screen" />

        <p className="text-gray-400 text-sm mb-6">
          SCREEN SIDE
        </p>

        <div className="flex flex-col items-center mt-10 text-xs text-gray-300">
          <div className="grid grid-cols-2 md:grid-cols-1 gap-8 md:gap-2 mb-6">
            {groupRows[0].map(row => renderSeats(row))}
          </div>

          <div className="grid grid-cols-2 gap-11">
            {groupRows.slice(1).map((group, index) => (
              <div key={index}>
                {group.map(row => renderSeats(row))}
              </div>
            ))}
          </div>
        </div>

        <p className="mt-6 text-sm text-gray-400">
          Selected seats: {selectedSeats.length}
        </p>

        <button
          type="button"
          onClick={bookTickets}
          disabled={
            isBooking ||
            !selectedTime ||
            selectedSeats.length === 0
          }
          className="flex items-center gap-2 mt-8 px-10 py-3 text-sm bg-primary hover:bg-primary-dull transition rounded-full font-medium cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isBooking ? 'Processing...' : 'Proceed to Checkout'}

          {!isBooking && (
            <ArrowRightIcon
              strokeWidth={3}
              className="w-4 h-4"
            />
          )}
        </button>
      </div>
    </div>
  )
}

export default SeatLayout

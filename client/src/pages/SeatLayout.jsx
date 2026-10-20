
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { assets } from '../assets/assets';
import Loading from '../components/Loading';
import { ArrowRightIcon, ClockIcon, MapPin, Languages } from 'lucide-react';
import BlurCircle from '../components/BlurCircle';
import toast from 'react-hot-toast';
import { useAppContext } from '../context/AppContext';

const SeatLayout = () => {
    const groupRows = [
        ['A', 'B'],
        ['C', 'D'],
        ['E', 'F'],
        ['G', 'H'],
        ['I', 'J'],
    ];

    const { id, date } = useParams();
    const [searchParams] = useSearchParams();
    const requestedShowId = searchParams.get('showId');

    const [selectedSeats, setSelectedSeats] = useState([]);
    const [selectedTime, setSelectedTime] = useState(null);
    const [show, setShow] = useState(null);
    const [occupiedSeats, setOccupiedSeats] = useState([]);
    const [isBooking, setIsBooking] = useState(false);
    const [loading, setLoading] = useState(true);

    const { axios, getToken, user } = useAppContext();

    const getShow = useCallback(async () => {
        if (!id) {
            setShow(null);
            setLoading(false);
            return;
        }

        setLoading(true);

        try {
            const { data } = await axios.get(
                `/api/show/${encodeURIComponent(id)}`
            );

            if (data.success) {
                setShow(data);
            } else {
                setShow(null);
                toast.error(data.message || 'Unable to load show');
            }
        } catch (error) {
            console.error(
                'Get show error:',
                error.response?.data || error.message
            );
            setShow(null);
            toast.error(
                error.response?.data?.message ||
                    'Unable to load movie and show information'
            );
        } finally {
            setLoading(false);
        }
    }, [axios, id]);

    useEffect(() => {
        getShow();
    }, [getShow]);

    // Normalize showtimes from either supported response format.
    const showtimes = useMemo(() => {
        if (!show) return [];

        const source = show.dateTime ?? show.shows ?? [];
        let records = [];

        if (Array.isArray(source)) {
            records = source;
        } else if (source && typeof source === 'object') {
            const dateRecords = source[date];

            if (Array.isArray(dateRecords)) {
                records = dateRecords;
            } else if (dateRecords && typeof dateRecords === 'object') {
                records = [dateRecords];
            }
        }

        // Backend may return individual MongoDB show documents.
        return records
            .map((item) => {
                const rawDate = item.showDateTime || item.dateTime || item.date;
                const parsedDate = rawDate ? new Date(rawDate) : null;

                const dateKey = parsedDate && !Number.isNaN(parsedDate.getTime())
                    ? [
                        parsedDate.getFullYear(),
                        String(parsedDate.getMonth() + 1).padStart(2, '0'),
                        String(parsedDate.getDate()).padStart(2, '0'),
                    ].join('-')
                    : null;

                const rawTime = item.time || item.showTime;
                const time = rawTime || (
                    parsedDate && !Number.isNaN(parsedDate.getTime())
                        ? parsedDate.toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                        })
                        : ''
                );

                return {
                    ...item,
                    showId: item.showId || item._id || item.id,
                    dateKey: item.dateKey || dateKey || date,
                    time,
                };
            })
            .filter((item) => item.showId && item.dateKey === date);
    }, [show, date]);

    // Select the show specified by DateSelect, when present.
    useEffect(() => {
        if (!showtimes.length) {
            setSelectedTime(null);
            return;
        }

        const requested = requestedShowId
            ? showtimes.find(
                (item) => String(item.showId) === String(requestedShowId)
            )
            : null;

        setSelectedTime((previous) => {
            if (
                previous &&
                showtimes.some(
                    (item) => String(item.showId) === String(previous.showId)
                )
            ) {
                return previous;
            }

            return requested || null;
        });
    }, [showtimes, requestedShowId]);

    const getOccupiedSeats = useCallback(async () => {
        if (!selectedTime?.showId) return;

        try {
            const token = user ? await getToken() : null;

            const { data } = await axios.get(
                `/api/booking/seats/${encodeURIComponent(selectedTime.showId)}`,
                token
                    ? { headers: { Authorization: `Bearer ${token}` } }
                    : {}
            );

            if (!data.success) {
                toast.error(data.message || 'Unable to load seat availability');
                return;
            }

            const confirmedSeats = data.confirmedSeats || [];
            const heldSeats = data.heldSeats || [];
            const myHeldSeats = data.myHeldSeats || [];

            const unavailableSeats = [
                ...new Set([
                    ...confirmedSeats,
                    ...heldSeats.filter((seat) => !myHeldSeats.includes(seat)),
                ]),
            ];

            setOccupiedSeats(unavailableSeats);

            setSelectedSeats((previous) =>
                previous.filter(
                    (seat) =>
                        !unavailableSeats.includes(seat) ||
                        myHeldSeats.includes(seat)
                )
            );
        } catch (error) {
            console.error(
                'Get occupied seats error:',
                error.response?.data || error.message
            );
            toast.error('Unable to load seat availability');
        }
    }, [axios, getToken, selectedTime, user]);

    useEffect(() => {
        setSelectedSeats([]);
        setOccupiedSeats([]);

        if (selectedTime?.showId) {
            getOccupiedSeats();
        }
    }, [selectedTime?.showId, getOccupiedSeats]);

    const handleSeatClick = (seatId) => {
        if (!selectedTime) {
            toast('Please select a showtime first');
            return;
        }

        if (occupiedSeats.includes(seatId)) {
            toast.error('This seat is unavailable');
            return;
        }

        setSelectedSeats((previous) => {
            if (previous.includes(seatId)) {
                return previous.filter((seat) => seat !== seatId);
            }

            if (previous.length >= 5) {
                toast.error('You can only select 5 seats');
                return previous;
            }

            return [...previous, seatId];
        });
    };

    const renderSeats = (row, count = 9) => (
        <div key={row} className="mt-2 flex gap-2">
            <div className="flex flex-wrap items-center justify-center gap-2">
                {Array.from({ length: count }, (_, index) => {
                    const seatId = `${row}${index + 1}`;
                    const isSelected = selectedSeats.includes(seatId);
                    const isOccupied = occupiedSeats.includes(seatId);

                    return (
                        <button
                            key={seatId}
                            type="button"
                            disabled={isOccupied || isBooking || !selectedTime}
                            onClick={() => handleSeatClick(seatId)}
                            aria-label={`Seat ${seatId}${isOccupied ? ', unavailable' : ''}`}
                            aria-pressed={isSelected}
                            className={`h-8 w-8 rounded border border-primary/60 ${
                                isSelected
                                    ? 'bg-primary text-white'
                                    : 'hover:bg-primary/20'
                            } ${
                                isOccupied
                                    ? 'cursor-not-allowed opacity-40'
                                    : 'cursor-pointer'
                            }`}
                        >
                            {seatId}
                        </button>
                    );
                })}
            </div>
        </div>
    );

    const bookTickets = async () => {
        if (isBooking) return;

        if (!user) {
            toast.error('Please log in to proceed');
            return;
        }

        if (!selectedTime?.showId || selectedSeats.length === 0) {
            toast.error('Please select a showtime and seats');
            return;
        }

        setIsBooking(true);

        try {
            const token = await getToken();

            if (!token) {
                throw new Error('Unable to authenticate. Please sign in again.');
            }

            const bookingDetails = {
                showId: selectedTime.showId,
                selectedSeats: [...selectedSeats],
            };

            const config = {
                headers: { Authorization: `Bearer ${token}` },
            };

            const holdResponse = await axios.post(
                '/api/booking/hold',
                bookingDetails,
                config
            );

            if (!holdResponse.data.success) {
                throw new Error(
                    holdResponse.data.message || 'Unable to hold seats'
                );
            }

            const { data } = await axios.post(
                '/api/booking/create',
                bookingDetails,
                config
            );

            if (!data.success || !data.url) {
                throw new Error(
                    data.message || 'Unable to create checkout session'
                );
            }

            window.location.assign(data.url);
        } catch (error) {
            console.error(
                'Booking error:',
                error.response?.data || error.message
            );

            toast.error(
                error.response?.data?.message ||
                    error.message ||
                    'Booking failed. Please try again.'
            );

            await getOccupiedSeats();
        } finally {
            setIsBooking(false);
        }
    };

    if (loading) return <Loading />;

    if (!show) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center gap-4 text-white">
                <p>Unable to load movie details.</p>
                <button
                    type="button"
                    onClick={getShow}
                    className="rounded-md bg-primary px-5 py-2"
                >
                    Try Again
                </button>
            </div>
        );
    }

    return (
        <div className="flex flex-col px-6 py-30 md:flex-row md:px-16 md:pt-50 lg:px-40">
            <div className="h-max w-full rounded-lg border border-primary/20 bg-primary/10 py-8 md:sticky md:top-30 md:w-64">
                <p className="px-6 text-lg font-semibold">Available Timings</p>

                {selectedTime && (
                    <div className="mt-4 border-y border-white/10 px-6 py-3 text-sm text-gray-300">
                        <p className="flex items-center gap-2">
                            <MapPin size={16} className="text-primary" />
                            {selectedTime.theatre || 'Theatre not specified'}
                        </p>
                        <p className="mt-2 flex items-center gap-2">
                            <Languages size={16} className="text-primary" />
                            {selectedTime.language || 'Language not specified'}
                        </p>
                    </div>
                )}

                <div className="mt-4 space-y-1">
                    {showtimes.map((item) => (
                        <button
                            key={item.showId}
                            type="button"
                            onClick={() => {
                                setSelectedTime(item);
                                setSelectedSeats([]);
                            }}
                            className={`flex w-full items-center gap-2 px-6 py-2 text-left transition ${
                                selectedTime?.showId === item.showId
                                    ? 'bg-primary text-white'
                                    : 'hover:bg-primary/20'
                            }`}
                        >
                            <ClockIcon className="h-4 w-4" />
                            <span className="text-sm">
                                {item.time || 'Time unavailable'}
                            </span>
                            {item.showPrice != null && (
                                <span className="ml-auto text-xs">
                                    ₹{item.showPrice}
                                </span>
                            )}
                        </button>
                    ))}

                    {showtimes.length === 0 && (
                        <p className="px-6 text-sm text-gray-400">
                            No showtimes available for this date.
                        </p>
                    )}
                </div>
            </div>

            <div className="relative mt-16 flex flex-1 flex-col items-center md:mt-0">
                <BlurCircle top="-100px" left="-100px" />
                <BlurCircle bottom="0" right="0" />

                <h1 className="mb-4 text-2xl font-semibold">Select your seat</h1>

                <img src={assets.screenImage} alt="Cinema screen" />

                <p className="mb-6 text-sm text-gray-400">SCREEN SIDE</p>

                <div className="mt-10 flex flex-col items-center text-xs text-gray-300">
                    <div className="mb-6 grid grid-cols-2 gap-8 md:grid-cols-1 md:gap-2">
                        {groupRows[0].map((row) => renderSeats(row))}
                    </div>

                    <div className="grid grid-cols-2 gap-11">
                        {groupRows.slice(1).map((group, index) => (
                            <div key={index}>
                                {group.map((row) => renderSeats(row))}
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
                    className="mt-8 flex items-center gap-2 rounded-full bg-primary px-10 py-3 text-sm font-medium transition hover:bg-primary-dull active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {isBooking ? 'Processing...' : 'Proceed to Checkout'}
                    {!isBooking && (
                        <ArrowRightIcon strokeWidth={3} className="h-4 w-4" />
                    )}
                </button>
            </div>
        </div>
    );
};

export default SeatLayout;

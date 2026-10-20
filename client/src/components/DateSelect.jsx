
import React, { useMemo, useState, useEffect } from 'react';
import {
    ChevronLeftIcon,
    ChevronRightIcon,
    MapPin,
    Languages,
    Clock,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import BlurCircle from './BlurCircle';

const DateSelect = ({ dateTime = [], id }) => {
    const navigate = useNavigate();
    const location = useLocation();

    const [selected, setSelected] = useState('');
    const [selectedLanguage, setSelectedLanguage] = useState('All languages');

    // Convert backend show records into a consistent format.
    const allShows = useMemo(() => {
        if (Array.isArray(dateTime)) {
            return dateTime
                .map((item) => {
                    const rawDate = item.showDateTime || item.dateTime || item.date;
                    const parsedDate = rawDate ? new Date(rawDate) : null;

                    if (!parsedDate || Number.isNaN(parsedDate.getTime())) {
                        return null;
                    }

                    return {
                        ...item,
                        dateKey: [
                            parsedDate.getFullYear(),
                            String(parsedDate.getMonth() + 1).padStart(2, '0'),
                            String(parsedDate.getDate()).padStart(2, '0'),
                        ].join('-'),
                        time:
                            item.time ||
                            parsedDate.toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: true,
                            }),
                        showId: item.showId || item._id,
                    };
                })
                .filter(Boolean);
        }

        if (dateTime && typeof dateTime === 'object') {
            return Object.entries(dateTime).flatMap(([date, items]) => {
                const list = Array.isArray(items) ? items : [items];

                return list.map((item) => ({
                    ...item,
                    dateKey: date,
                    showId: item.showId || item._id,
                }));
            });
        }

        return [];
    }, [dateTime]);

    // Show only upcoming dates with available shows.
    const dates = useMemo(() => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        return [...new Set(allShows.map((item) => item.dateKey))]
            .filter((date) => {
                const parsed = new Date(`${date}T00:00:00`);
                return !Number.isNaN(parsed.getTime()) && parsed >= today;
            })
            .sort((a, b) => a.localeCompare(b));
    }, [allShows]);

    // Display languages that are actually scheduled.
    const languages = useMemo(() => {
        const available = [
            ...new Set(
                allShows
                    .map((item) => item.language?.trim())
                    .filter(Boolean)
            ),
        ].sort((a, b) => a.localeCompare(b));

        return ['All languages', ...available];
    }, [allShows]);

    // Keep selections valid when the movie data changes.
    useEffect(() => {
        setSelected((current) =>
            current && dates.includes(current) ? current : (dates[0] || '')
        );
    }, [dates]);

    useEffect(() => {
        if (!languages.includes(selectedLanguage)) {
            setSelectedLanguage('All languages');
        }
    }, [languages, selectedLanguage]);

    const selectedShows = useMemo(() => {
        return allShows
            .filter((item) => item.dateKey === selected)
            .filter(
                (item) =>
                    selectedLanguage === 'All languages' ||
                    item.language?.toLowerCase() === selectedLanguage.toLowerCase()
            )
            .sort((a, b) => String(a.time).localeCompare(String(b.time)));
    }, [allShows, selected, selectedLanguage]);

    const onBookHandler = () => {
        if (!id) {
            toast.error('Movie ID is missing. Please reload the movie page.');
            return;
        }

        if (!selected) {
            toast.error('No upcoming show dates are available.');
            return;
        }

        if (selectedShows.length === 0) {
            toast.error('No shows available for this language and date.');
            return;
        }

        // SeatLayout route expects /movies/:id/:date.
        // Pass the selected show ID and language in the query string.
        const chosenShow = selectedShows[0];
        const query = new URLSearchParams();

        if (selectedLanguage !== 'All languages') {
            query.set('language', selectedLanguage);
        }

        if (chosenShow.showId) {
            query.set('showId', chosenShow.showId);
        }

        const queryString = query.toString();

        navigate(
            `/movies/${encodeURIComponent(String(id))}/${encodeURIComponent(selected)}${
                queryString ? `?${queryString}` : ''
            }`
        );

        window.scrollTo(0, 0);
    };

    const formatDate = (date) => {
        const parsed = new Date(`${date}T00:00:00`);

        return {
            day: parsed.getDate(),
            month: parsed.toLocaleDateString('en-US', { month: 'short' }),
            weekday: parsed.toLocaleDateString('en-US', { weekday: 'short' }),
        };
    };

    return (
        <div id="dateSelect" className="pt-20">
            <div className="relative rounded-lg border border-primary/20 bg-primary/10 p-8">
                <BlurCircle top="-100px" left="-100px" />
                <BlurCircle top="100px" right="0px" />

                <div className="relative">
                    <p className="text-lg font-semibold">Choose Your Language</p>

                    <div className="mt-4 flex flex-wrap gap-3">
                        {languages.map((language) => (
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
                            No upcoming shows are available for this movie.
                        </p>
                    ) : (
                        <div className="mt-5 flex flex-wrap items-center gap-3">
                            <ChevronLeftIcon className="hidden md:block" size={20} />

                            {dates.map((date) => {
                                const formatted = formatDate(date);

                                return (
                                    <button
                                        type="button"
                                        key={date}
                                        onClick={() => setSelected(date)}
                                        className={`flex h-14 min-w-14 flex-col items-center justify-center rounded px-2 ${
                                            selected === date
                                                ? 'bg-primary text-white'
                                                : 'border border-primary/70'
                                        }`}
                                    >
                                        <span>{formatted.day}</span>
                                        <span>{formatted.month}</span>
                                    </button>
                                );
                            })}

                            <ChevronRightIcon className="hidden md:block" size={20} />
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
    );
};

export default DateSelect;

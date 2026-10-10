
import React, { useEffect, useState } from 'react';
import Loading from '../../components/Loading';
import Title from '../../components/admin/Title';
import { CheckIcon, DeleteIcon, StarIcon } from 'lucide-react';
import { kConverter } from '../../lib/kConverter';
import { useAppContext } from '../../context/AppContext';
import toast from 'react-hot-toast';

const AddShows = () => {
    const { axios, getToken, user, image_base_url } = useAppContext();

    const currency = import.meta.env.VITE_CURRENCY;

    const [nowPlayingMovies, setNowPlayingMovies] = useState([]);
    const [selectedMovie, setSelectedMovie] = useState(null);
    const [dateTimeSelection, setDateTimeSelection] = useState({});
    const [dateTimeInput, setDateTimeInput] = useState('');
    const [showPrice, setShowPrice] = useState('');
    const [addingShow, setAddingShow] = useState(false);
    const [loadingMovies, setLoadingMovies] = useState(true);

    // Fetch movies from the backend
    useEffect(() => {
        let cancelled = false;

        const fetchNowPlayingMovies = async () => {
            if (!user) {
                setNowPlayingMovies([]);
                setLoadingMovies(false);
                return;
            }

            setLoadingMovies(true);

            try {
                const token = await getToken();

                for (let attempt = 1; attempt <= 3; attempt++) {
                    try {
                        const { data } = await axios.get(
                            '/api/show/now-playing',
                            {
                                headers: {
                                    Authorization: `Bearer ${token}`,
                                },
                            }
                        );

                        if (cancelled) return;

                        if (data.success) {
                            setNowPlayingMovies(data.movies || []);
                        } else {
                            toast.error(
                                data.message || 'Unable to load movies.'
                            );
                        }

                        return;
                    } catch (error) {
                        const status = error.response?.status;

                        console.error(
                            `Movie request attempt ${attempt} failed:`,
                            error.response?.data || error.message
                        );

                        const retryable =
                            !status ||
                            [502, 503, 504].includes(status);

                        if (!retryable || attempt === 3) {
                            throw error;
                        }

                        await new Promise((resolve) =>
                            setTimeout(resolve, attempt * 1000)
                        );

                        if (cancelled) return;
                    }
                }
            } catch (error) {
                if (!cancelled) {
                    toast.error(
                        error.response?.data?.message ||
                        'Unable to load movies. Please try again.'
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoadingMovies(false);
                }
            }
        };

        fetchNowPlayingMovies();

        return () => {
            cancelled = true;
        };
    }, [user, axios, getToken]);
{nowPlayingMovies.map((movie) => (
    <div key={movie.id}>
        {/* Your existing movie card */}
    </div>
))}
    // Add a date and time
    const handleDateTimeAdd = () => {
        if (!dateTimeInput) {
            toast.error('Please select a date and time.');
            return;
        }

        const [date, time] = dateTimeInput.split('T');

        if (!date || !time) {
            toast.error('Invalid date or time.');
            return;
        }

        setDateTimeSelection((previous) => {
            const existingTimes = previous[date] || [];

            if (existingTimes.includes(time)) {
                toast.error('This time has already been selected.');
                return previous;
            }

            return {
                ...previous,
                [date]: [...existingTimes, time].sort(),
            };
        });

        setDateTimeInput('');
    };

    // Remove a selected show time
    const handleRemoveTime = (date, time) => {
        setDateTimeSelection((previous) => {
            const remainingTimes = (previous[date] || []).filter(
                (selectedTime) => selectedTime !== time
            );

            if (remainingTimes.length === 0) {
                const { [date]: removedDate, ...remainingDates } = previous;
                return remainingDates;
            }

            return {
                ...previous,
                [date]: remainingTimes,
            };
        });
    };

    // Submit selected movie and show details
    const handleSubmit = async () => {
        const price = Number(showPrice);

        if (!selectedMovie) {
            toast.error('Please select a movie.');
            return;
        }

        const hasShowTimes = Object.values(dateTimeSelection).some(
            (times) => times.length > 0
        );

        if (!hasShowTimes) {
            toast.error('Please select at least one show time.');
            return;
        }

        if (
            showPrice.trim() === '' ||
            !Number.isFinite(price) ||
            price <= 0
        ) {
            toast.error('Please enter a valid show price.');
            return;
        }

        try {
            setAddingShow(true);

            // Backend expects an array of objects containing date and times.
            const showsInput = Object.entries(dateTimeSelection).map(
                ([date, times]) => ({
                    date,
                    times,
                })
            );

            const payload = {
                movieId: selectedMovie,
                showsInput,
                showPrice: price,
            };

            const token = await getToken();

            const { data } = await axios.post(
                '/api/show/add',
                payload,
                {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                }
            );

            if (!data.success) {
                toast.error(data.message || 'Unable to add show.');
                return;
            }

            toast.success(data.message || 'Shows added successfully.');

            setSelectedMovie(null);
            setDateTimeSelection({});
            setDateTimeInput('');
            setShowPrice('');
        } catch (error) {
            console.error(
                'Add show request failed:',
                error.response?.data || error.message
            );

            toast.error(
                error.response?.data?.message ||
                'Unable to add show. Check the server logs.'
            );
        } finally {
            setAddingShow(false);
        }
    };

    // Loading screen
    if (loadingMovies) {
        return <Loading />;
    }

    // Empty movie list
    if (nowPlayingMovies.length === 0) {
        return (
            <div className="p-6">
                <Title text1="Add" text2="Shows" />

                <p className="mt-6 text-gray-400">
                    No movies are available right now.
                    Please check the server connection and try again.
                </p>

                <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="mt-4 rounded bg-primary px-5 py-2 text-white hover:bg-primary/80"
                >
                    Retry
                </button>
            </div>
        );
    }

    return (
        <>
            <Title text1="Add" text2="Shows" />

            <p className="mt-10 text-lg font-medium">
                Now Playing Movies
            </p>

            {/* Movie selection */}
            <div className="overflow-x-auto pb-4">
                <div className="group mt-4 flex w-max flex-wrap gap-4">
                    {nowPlayingMovies.map((movie) => (
                        <div
                            key={movie.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedMovie(movie.id)}
                            onKeyDown={(event) => {
                                if (
                                    event.key === 'Enter' ||
                                    event.key === ' '
                                ) {
                                    event.preventDefault();
                                    setSelectedMovie(movie.id);
                                }
                            }}
                            className={`relative max-w-40 cursor-pointer transition duration-300 hover:-translate-y-1 ${
                                selectedMovie !== null &&
                                selectedMovie !== movie.id
                                    ? 'opacity-50'
                                    : ''
                            }`}
                        >
                            <div className="relative overflow-hidden rounded-lg">
                                <img
                                    src={
                                        movie.poster_path
                                            ? `${image_base_url}${movie.poster_path}`
                                            : ''
                                    }
                                    alt={movie.title || 'Movie poster'}
                                    className="w-full object-cover brightness-90"
                                />

                                <div className="absolute bottom-0 left-0 flex w-full items-center justify-between bg-black/70 p-2 text-sm">
                                    <p className="flex items-center gap-1 text-gray-400">
                                        <StarIcon className="h-4 w-4 fill-primary text-primary" />
                                        {Number(
                                            movie.vote_average || 0
                                        ).toFixed(1)}
                                    </p>

                                    <p className="text-gray-300">
                                        {kConverter(movie.vote_count || 0)} Votes
                                    </p>
                                </div>
                            </div>

                            {selectedMovie === movie.id && (
                                <div className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded bg-primary">
                                    <CheckIcon
                                        className="h-4 w-4 text-white"
                                        strokeWidth={2.5}
                                    />
                                </div>
                            )}

                            <p className="truncate font-medium">
                                {movie.title}
                            </p>

                            <p className="text-sm text-gray-400">
                                {movie.release_date ||
                                    'Release date unavailable'}
                            </p>
                        </div>
                    ))}
                </div>
            </div>

            {/* Show price */}
            <div className="mt-8">
                <label className="mb-2 block text-sm font-medium">
                    Show Price
                </label>

                <div className="inline-flex items-center gap-2 rounded-md border border-gray-600 px-3 py-2">
                    <p className="text-sm text-gray-400">{currency}</p>

                    <input
                        min="0.01"
                        step="0.01"
                        type="number"
                        value={showPrice}
                        onChange={(event) =>
                            setShowPrice(event.target.value)
                        }
                        placeholder="Enter show price"
                        className="w-40 bg-transparent outline-none"
                    />
                </div>
            </div>

            {/* Date and time selection */}
            <div className="mt-6">
                <label className="mb-2 block text-sm font-medium">
                    Select Date and Time
                </label>

                <div className="inline-flex flex-wrap gap-3 rounded-lg border border-gray-600 p-2">
                    <input
                        type="datetime-local"
                        value={dateTimeInput}
                        onChange={(event) =>
                            setDateTimeInput(event.target.value)
                        }
                        className="rounded-md bg-transparent outline-none"
                    />

                    <button
                        type="button"
                        onClick={handleDateTimeAdd}
                        className="cursor-pointer rounded-lg bg-primary/80 px-3 py-2 text-sm text-white hover:bg-primary"
                    >
                        Add Time
                    </button>
                </div>
            </div>

            {/* Selected dates and times */}
            {Object.keys(dateTimeSelection).length > 0 && (
                <div className="mt-6">
                    <h2 className="mb-2">Selected Date-Time</h2>

                    <ul className="space-y-3">
                        {Object.entries(dateTimeSelection).map(
                            ([date, times]) => (
                                <li key={date}>
                                    <div className="font-medium">{date}</div>

                                    <div className="mt-1 flex flex-wrap gap-2 text-sm">
                                        {times.map((time) => (
                                            <div
                                                key={time}
                                                className="flex items-center rounded border border-primary px-2 py-1"
                                            >
                                                <span>{time}</span>

                                                <button
                                                    type="button"
                                                    aria-label={`Remove ${date} ${time}`}
                                                    onClick={() =>
                                                        handleRemoveTime(
                                                            date,
                                                            time
                                                        )
                                                    }
                                                    className="ml-2 text-red-500 hover:text-red-700"
                                                >
                                                    <DeleteIcon
                                                        width={15}
                                                        height={15}
                                                    />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </li>
                            )
                        )}
                    </ul>
                </div>
            )}

            {/* Submit */}
            <button
                type="button"
                onClick={handleSubmit}
                disabled={addingShow}
                className="mt-6 cursor-pointer rounded bg-primary px-8 py-2 text-white transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
                {addingShow ? 'Adding Show...' : 'Add Show'}
            </button>
        </>
    );
};

export default AddShows;

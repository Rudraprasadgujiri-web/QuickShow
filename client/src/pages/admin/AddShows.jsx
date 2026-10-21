
import React, { useEffect, useState } from "react";
import Loading from "../../components/Loading";
import Title from "../../components/admin/Title";
import {
    CheckIcon,
    DeleteIcon,
    StarIcon,
    Languages,
    Search,
    X,
} from "lucide-react";
import { kConverter } from "../../lib/kConverter";
import { useAppContext } from "../../context/AppContext";
import toast from "react-hot-toast";

const LANGUAGES = [
    "Hindi",
    "English",
    "Marathi",
    "Tamil",
    "Telugu",
    "Malayalam",
    "Kannada",
    "Bengali",
    "Punjabi",
    "Gujarati",
    "Other",
];

const AddShows = () => {
    const { axios, getToken, user, image_base_url } = useAppContext();

    const currency = import.meta.env.VITE_CURRENCY || "₹";

    const [nowPlayingMovies, setNowPlayingMovies] = useState([]);
    const [selectedMovie, setSelectedMovie] = useState(null);
    const [dateTimeSelection, setDateTimeSelection] = useState({});
    const [dateTimeInput, setDateTimeInput] = useState("");
    const [showPrice, setShowPrice] = useState("");
    const [city, setCity] = useState("");
    const [theatre, setTheatre] = useState("");
    const [selectedLanguages, setSelectedLanguages] = useState(["Hindi"]);
    const [customLanguage, setCustomLanguage] = useState("");
    const [addingShow, setAddingShow] = useState(false);
    const [loadingMovies, setLoadingMovies] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [movieQuery, setMovieQuery] = useState("");
    const [searchResults, setSearchResults] = useState([]);
    const [searchLoading, setSearchLoading] = useState(false);
    const [searchError, setSearchError] = useState("");
    const [searchPage, setSearchPage] = useState(1);
    const [totalSearchPages, setTotalSearchPages] = useState(1);


    // Fetch movies from the backend.
    useEffect(() => {
        let cancelled = false;

        const fetchNowPlayingMovies = async () => {
            if (!user) {
                setNowPlayingMovies([]);
                setLoadingMovies(false);
                return;
            }

            setLoadingMovies(true);
            setLoadError("");

            try {
                const token = await getToken();

                if (!token) {
                    throw new Error("Please log in again.");
                }

                const { data } = await axios.get("/api/show/now-playing", {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });

                if (!data?.success) {
                    throw new Error(
                        data?.message || "Unable to load movies."
                    );
                }

                const uniqueMovies = Array.from(
                    new Map(
                        (data.movies || [])
                            .filter((movie) => movie?.id != null)
                            .map((movie) => [String(movie.id), movie])
                    ).values()
                );

                if (!cancelled) {
                    setNowPlayingMovies(uniqueMovies);
                }
            } catch (error) {
                console.error(
                    "Fetch movies failed:",
                    error.response?.data || error.message
                );

                if (!cancelled) {
                    const message =
                        error.response?.data?.message ||
                        error.message ||
                        "Unable to load movies.";

                    setLoadError(message);
                    toast.error(message);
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

    // Debounced TMDB movie search. Requests are authenticated just like Now Playing.
    useEffect(() => {
        const query = movieQuery.trim();
        if (!user || query.length < 2) {
            setSearchResults([]);
            setSearchError("");
            setSearchLoading(false);
            setTotalSearchPages(1);
            return;
        }

        let cancelled = false;
        const timer = setTimeout(async () => {
            setSearchLoading(true);
            setSearchError("");
            try {
                const token = await getToken();
                if (!token) throw new Error("Please log in again.");
                const { data } = await axios.get("/api/show/search", {
                    params: { query, page: searchPage },
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (!data?.success) {
                    throw new Error(data?.message || "Movie search failed.");
                }
                if (!cancelled) {
                    setSearchResults(data.movies || []);
                    setTotalSearchPages(data.totalPages || 1);
                }
            } catch (error) {
                if (!cancelled) {
                    setSearchResults([]);
                    setSearchError(
                        error.response?.data?.message || error.message || "Movie search failed."
                    );
                }
            } finally {
                if (!cancelled) setSearchLoading(false);
            }
        }, 400);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [movieQuery, searchPage, user, axios, getToken]);

    const searching = movieQuery.trim().length >= 2;
    const displayedMovies = searching ? searchResults : nowPlayingMovies;

    // Toggle a language on or off.
    const toggleLanguage = (language) => {
        setSelectedLanguages((previous) =>
            previous.includes(language)
                ? previous.filter((item) => item !== language)
                : [...previous, language]
        );
    };

    // Add one future date/time.
    const handleDateTimeAdd = () => {
        if (!dateTimeInput) {
            toast.error("Please select a date and time.");
            return;
        }

        const [date, time] = dateTimeInput.split("T");

        if (
            !date ||
            !time ||
            !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
            !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
        ) {
            toast.error("Please select a valid date and time.");
            return;
        }

        const [year, month, day] = date.split("-").map(Number);
        const calendarDate = new Date(Date.UTC(year, month - 1, day));

        if (
            calendarDate.getUTCFullYear() !== year ||
            calendarDate.getUTCMonth() !== month - 1 ||
            calendarDate.getUTCDate() !== day
        ) {
            toast.error("Please select a valid calendar date.");
            return;
        }

        const selectedDateTime = new Date(`${date}T${time}:00`);

        if (
            Number.isNaN(selectedDateTime.getTime()) ||
            selectedDateTime <= new Date()
        ) {
            toast.error("Please select a future date and time.");
            return;
        }

        if (Object.keys(dateTimeSelection).length > 0) {
            const alreadyScheduled = Object.values(dateTimeSelection)
                .flat()
                .length;

            if (alreadyScheduled >= 100) {
                toast.error("You can add up to 100 showtimes at once.");
                return;
            }
        }

        if ((dateTimeSelection[date] || []).includes(time)) {
            toast.error("This time has already been selected.");
            return;
        }

        setDateTimeSelection((previous) => ({
            ...previous,
            [date]: [...(previous[date] || []), time].sort(),
        }));

        setDateTimeInput("");
    };

    // Remove a selected time.
    const handleRemoveTime = (date, time) => {
        setDateTimeSelection((previous) => {
            const remainingTimes = (previous[date] || []).filter(
                (selectedTime) => selectedTime !== time
            );

            if (remainingTimes.length === 0) {
                const updated = { ...previous };
                delete updated[date];
                return updated;
            }

            return {
                ...previous,
                [date]: remainingTimes,
            };
        });
    };

    // Validate the form and submit the showtimes.
    const handleSubmit = async () => {
        if (addingShow) return;

        const price = Number(showPrice);

        const finalLanguages = [
            ...new Set(
                selectedLanguages
                    .map((language) =>
                        language === "Other"
                            ? customLanguage.trim()
                            : language.trim()
                    )
                    .filter(Boolean)
            ),
        ];

        // Required field validation.
        if (selectedMovie === null || selectedMovie === undefined) {
            toast.error("Please select a movie.");
            return;
        }

        if (!city.trim()) {
            toast.error("Please enter a city.");
            return;
        }

        if (!theatre.trim()) {
            toast.error("Please enter a theatre name.");
            return;
        }

        if (finalLanguages.length === 0) {
            toast.error("Please select at least one language.");
            return;
        }

        if (
            selectedLanguages.includes("Other") &&
            !customLanguage.trim()
        ) {
            toast.error("Please enter the custom language name.");
            return;
        }

        if (finalLanguages.some((language) => language.length > 50)) {
            toast.error("Language names cannot exceed 50 characters.");
            return;
        }

        if (
            showPrice.trim() === "" ||
            !Number.isFinite(price) ||
            price <= 0
        ) {
            toast.error("Please enter a valid ticket price.");
            return;
        }

        // The backend accepts { date, time: [...] }.
        const showsInput = Object.entries(dateTimeSelection)
            .filter(
                ([date, times]) =>
                    Boolean(date) &&
                    Array.isArray(times) &&
                    times.length > 0
            )
            .map(([date, times]) => ({
                date,
                time: [...new Set(times)].sort(),
            }));

        if (
            showsInput.length === 0 ||
            showsInput.some(
                (show) =>
                    !/^\d{4}-\d{2}-\d{2}$/.test(show.date) ||
                    !Array.isArray(show.time) ||
                    show.time.length === 0 ||
                    show.time.some(
                        (time) =>
                            !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
                    )
            )
        ) {
            toast.error("Please select at least one valid showtime.");
            return;
        }

        // Confirm that all selected date/time entries are in the future.
        const hasPastShowtime = showsInput.some(({ date, time }) =>
            time.some(
                (item) => new Date(`${date}T${item}:00`) <= new Date()
            )
        );

        if (hasPastShowtime) {
            toast.error(
                "One or more showtimes are in the past. Please remove them."
            );
            return;
        }

        setAddingShow(true);

        try {
            const token = await getToken();

            if (!token) {
                toast.error(
                    "Your session has expired. Please log in again."
                );
                return;
            }

            // Send one request for each language.
            for (const selectedLanguage of finalLanguages) {
                const payload = {
                    movieId: Number(selectedMovie),
                    showsInput,
                    showPrice: price,
                    city: city.trim(),
                    theatre: theatre.trim(),
                    language: selectedLanguage,
                };

                console.log(
                    "Submitting show payload:",
                    JSON.stringify(payload, null, 2)
                );

                const { data } = await axios.post(
                    "/api/show/add",
                    payload,
                    {
                        headers: {
                            Authorization: `Bearer ${token}`,
                            "Content-Type": "application/json",
                        },
                    }
                );

                if (!data?.success) {
                    throw new Error(
                        data?.message ||
                            `Failed to add shows for ${selectedLanguage}.`
                    );
                }
            }

            toast.success(
                `Shows added successfully for ${finalLanguages.length} language(s).`
            );

            // Clear the schedule after successful submission.
            setDateTimeSelection({});
            setDateTimeInput("");
            setShowPrice("");
            setSelectedLanguages(["Hindi"]);
            setCustomLanguage("");
        } catch (error) {
            console.error(
                "Add show request failed:",
                error.response?.data || error.message
            );

            toast.error(
                error.response?.data?.message ||
                    error.message ||
                    "Unable to add shows. Check the backend logs."
            );
        } finally {
            setAddingShow(false);
        }
    };

    if (loadingMovies) {
        return <Loading />;
    }

    if (!user) {
        return (
            <div className="p-6">
                <Title text1="Add" text2="Shows" />
                <p className="mt-6 text-gray-400">
                    Please sign in to load movies and schedule shows.
                </p>
            </div>
        );
    }

    if (nowPlayingMovies.length === 0 && loadError) {
        return (
            <div className="p-6">
                <Title text1="Add" text2="Shows" />

                <p className="mt-6 text-gray-400">
                    {loadError ||
                        "No movies are available right now. Please check the server connection and try again."}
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
        <div className="pb-10">
            <Title text1="Add" text2="Shows" />

            <div className="mt-8 max-w-2xl">
                <label htmlFor="movie-search" className="mb-2 block text-sm font-medium">
                    Search Any Movie on TMDB
                </label>
                <div className="flex items-center gap-3 rounded-lg border border-gray-700 bg-white/5 px-4 py-3 focus-within:border-primary">
                    <Search className="h-5 w-5 shrink-0 text-gray-400" />
                    <input
                        id="movie-search"
                        type="search"
                        value={movieQuery}
                        onChange={(event) => {
                            setMovieQuery(event.target.value);
                            setSearchPage(1);
                        }}
                        maxLength={100}
                        placeholder="Search Hindi, Marathi, Hollywood movies..."
                        className="w-full bg-transparent text-sm outline-none"
                    />
                    {movieQuery && (
                        <button
                            type="button"
                            onClick={() => { setMovieQuery(""); setSearchPage(1); }}
                            aria-label="Clear movie search"
                            className="text-gray-400 hover:text-white"
                        >
                            <X size={18} />
                        </button>
                    )}
                </div>
                <p className="mt-2 text-xs text-gray-400">
                    Enter at least 2 characters. Select a result to schedule its shows.
                </p>
            </div>

            <p className="mt-8 text-lg font-medium">
                {searching ? `Search Results for “${movieQuery.trim()}”` : "Now Playing Movies"}
            </p>

            {searchLoading && <p className="mt-3 text-sm text-gray-400">Searching movies...</p>}
            {searchError && <p className="mt-3 text-sm text-red-400">{searchError}</p>}
            {!searchLoading && !searchError && displayedMovies.length === 0 && (
                <p className="mt-3 text-sm text-gray-400">
                    {searching ? "No matching movies found. Try another title." : "No now-playing movies found. Search for a movie above."}
                </p>
            )}

            {/* Movie selection */}
            <div className="overflow-x-auto pb-4">
                <div className="group mt-4 flex w-max flex-wrap gap-4">
                    {displayedMovies.map((movie) => (
                        <button
                            type="button"
                            key={movie.id}
                            aria-pressed={String(selectedMovie) === String(movie.id)}
                            onClick={() => setSelectedMovie(movie.id)}
                            className={`relative w-36 shrink-0 text-left transition duration-300 hover:-translate-y-1 sm:w-40 ${
                                selectedMovie !== null &&
                                String(selectedMovie) !== String(movie.id)
                                    ? "opacity-50"
                                    : ""
                            }`}
                        >
                            <div className="relative overflow-hidden rounded-lg">
                                <img
                                    src={
                                        movie.poster_path
                                            ? `${image_base_url}${movie.poster_path}`
                                            : "https://placehold.co/300x450?text=No+Poster"
                                    }
                                    alt={movie.title || "Movie poster"}
                                    loading="lazy"
                                    className={`aspect-[2/3] w-full rounded-lg object-cover brightness-90 ${
                                        String(selectedMovie) === String(movie.id)
                                            ? "ring-2 ring-primary"
                                            : ""
                                    }`}
                                />

                                <div className="absolute bottom-0 left-0 flex w-full items-center justify-between bg-black/75 p-2 text-xs">
                                    <span className="flex items-center gap-1 text-gray-300">
                                        <StarIcon className="h-3.5 w-3.5 fill-primary text-primary" />
                                        {Number(
                                            movie.vote_average || 0
                                        ).toFixed(1)}
                                    </span>

                                    <span className="text-gray-300">
                                        {kConverter(movie.vote_count || 0)} Votes
                                    </span>
                                </div>

                                {String(selectedMovie) === String(movie.id) && (
                                    <div className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-primary shadow-lg">
                                        <CheckIcon className="h-4 w-4 text-white" />
                                    </div>
                                )}
                            </div>

                            <p className="mt-2 truncate font-medium">
                                {movie.title}
                            </p>

                            <p className="text-sm text-gray-400">
                                {movie.release_date ||
                                    "Release date unavailable"}
                            </p>
                        </button>
                    ))}
                </div>
            </div>

            {searching && !searchLoading && totalSearchPages > 1 && (
                <div className="mt-3 flex items-center gap-3 text-sm">
                    <button
                        type="button"
                        disabled={searchPage <= 1}
                        onClick={() => setSearchPage((page) => page - 1)}
                        className="rounded-lg border border-gray-700 px-3 py-2 disabled:opacity-40"
                    >
                        Previous
                    </button>
                    <span>Page {searchPage} of {totalSearchPages}</span>
                    <button
                        type="button"
                        disabled={searchPage >= totalSearchPages}
                        onClick={() => setSearchPage((page) => page + 1)}
                        className="rounded-lg border border-gray-700 px-3 py-2 disabled:opacity-40"
                    >
                        Next
                    </button>
                </div>
            )}

            {selectedMovie !== null && (
                <p className="mt-3 text-sm text-green-400">
                    Selected TMDB movie ID: {selectedMovie}
                </p>
            )}

            {/* City */}
            <div className="mt-8 max-w-xl">
                <label
                    htmlFor="show-city"
                    className="mb-2 block text-sm font-medium"
                >
                    City
                </label>

                <input
                    id="show-city"
                    type="text"
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    placeholder="e.g. Mumbai"
                    maxLength={100}
                    autoComplete="address-level2"
                    className="w-full rounded-lg border border-gray-700 bg-white/5 px-4 py-3 text-sm outline-none transition focus:border-primary focus:ring-1 focus:ring-primary"
                />
            </div>

            {/* Theatre */}
            <div className="mt-5 max-w-xl">
                <label
                    htmlFor="show-theatre"
                    className="mb-2 block text-sm font-medium"
                >
                    Theatre / Cinema Name
                </label>

                <input
                    id="show-theatre"
                    type="text"
                    value={theatre}
                    onChange={(event) => setTheatre(event.target.value)}
                    placeholder="e.g. PVR Cinemas"
                    maxLength={150}
                    className="w-full rounded-lg border border-gray-700 bg-white/5 px-4 py-3 text-sm outline-none transition focus:border-primary focus:ring-1 focus:ring-primary"
                />
            </div>

            {/* Languages */}
            <div className="mt-8 max-w-3xl">
                <div className="mb-4">
                    <label className="block text-base font-semibold">
                        Show Languages
                    </label>

                    <p className="mt-1 text-sm text-gray-400">
                        Select all languages available for this movie.
                    </p>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {LANGUAGES.map((language) => {
                        const isSelected =
                            selectedLanguages.includes(language);

                        return (
                            <button
                                key={language}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => toggleLanguage(language)}
                                className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-medium transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary/60 ${
                                    isSelected
                                        ? "border-primary bg-primary text-white shadow-lg shadow-primary/20"
                                        : "border-gray-700 bg-white/[0.03] text-gray-300 hover:border-primary/70 hover:bg-primary/10 hover:text-white"
                                }`}
                            >
                                {isSelected ? (
                                    <CheckIcon className="h-4 w-4 shrink-0" />
                                ) : (
                                    <Languages className="h-4 w-4 shrink-0 opacity-70" />
                                )}
                                <span>{language}</span>
                            </button>
                        );
                    })}
                </div>

                {selectedLanguages.includes("Other") && (
                    <div className="mt-4 max-w-xl">
                        <label
                            htmlFor="custom-show-language"
                            className="mb-2 block text-sm font-medium"
                        >
                            Enter Language Name
                        </label>

                        <input
                            id="custom-show-language"
                            type="text"
                            value={customLanguage}
                            onChange={(event) =>
                                setCustomLanguage(event.target.value)
                            }
                            placeholder="e.g. Konkani"
                            maxLength={50}
                            className="w-full rounded-lg border border-gray-700 bg-white/5 px-4 py-3 text-sm outline-none transition focus:border-primary focus:ring-1 focus:ring-primary"
                        />
                    </div>
                )}

                <div className="mt-4 rounded-xl border border-primary/20 bg-primary/10 p-3">
                    <p className="text-sm text-gray-400">
                        Selected languages:
                    </p>

                    <p className="mt-1 font-semibold text-primary">
                        {selectedLanguages.length === 0
                            ? "None selected"
                            : selectedLanguages
                                  .map((language) =>
                                      language === "Other"
                                          ? customLanguage.trim() ||
                                            "Enter a language"
                                          : language
                                  )
                                  .join(", ")}
                    </p>
                </div>
            </div>

            {/* Ticket price */}
            <div className="mt-8">
                <label
                    htmlFor="show-price"
                    className="mb-2 block text-sm font-medium"
                >
                    Ticket Price
                </label>

                <div className="inline-flex items-center gap-2 rounded-lg border border-gray-700 bg-white/[0.03] px-4 py-3 focus-within:border-primary">
                    <span className="text-sm text-gray-400">
                        {currency}
                    </span>

                    <input
                        id="show-price"
                        min="0.01"
                        step="0.01"
                        type="number"
                        value={showPrice}
                        onChange={(event) =>
                            setShowPrice(event.target.value)
                        }
                        placeholder="Enter ticket price"
                        className="w-40 bg-transparent text-sm outline-none"
                    />
                </div>
            </div>

            {/* Date and time */}
            <div className="mt-8">
                <label
                    htmlFor="show-datetime"
                    className="mb-2 block text-sm font-medium"
                >
                    Select Date and Time
                </label>

                <div className="inline-flex flex-wrap gap-3 rounded-xl border border-gray-700 bg-white/[0.03] p-3">
                    <input
                        id="show-datetime"
                        type="datetime-local"
                        value={dateTimeInput}
                        onChange={(event) =>
                            setDateTimeInput(event.target.value)
                        }
                        className="rounded-md bg-transparent text-sm outline-none"
                    />

                    <button
                        type="button"
                        onClick={handleDateTimeAdd}
                        className="rounded-lg bg-primary/90 px-4 py-2 text-sm font-medium text-white transition hover:bg-primary"
                    >
                        Add Time
                    </button>
                </div>
            </div>

            {/* Selected showtimes */}
            {Object.keys(dateTimeSelection).length > 0 && (
                <div className="mt-6 max-w-2xl rounded-xl border border-gray-700 bg-white/[0.02] p-4">
                    <h2 className="font-semibold">
                        Selected Date-Time
                    </h2>

                    <ul className="mt-4 space-y-4">
                        {Object.entries(dateTimeSelection)
                            .sort(([dateA], [dateB]) =>
                                dateA.localeCompare(dateB)
                            )
                            .map(([date, times]) => (
                                <li key={date}>
                                    <p className="mb-2 text-sm font-medium">
                                        {date}
                                    </p>

                                    <div className="flex flex-wrap gap-2">
                                        {times.map((time) => (
                                            <div
                                                key={time}
                                                className="flex items-center gap-2 rounded-lg border border-primary/50 bg-primary/10 px-3 py-2 text-sm"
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
                                                    className="text-red-400 transition hover:text-red-300"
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
                            ))}
                    </ul>
                </div>
            )}

            {/* Submit */}
            <button
                type="button"
                onClick={handleSubmit}
                disabled={addingShow}
                className="mt-8 rounded-xl bg-primary px-8 py-3 font-medium text-white shadow-lg shadow-primary/10 transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
                {addingShow
                    ? "Adding Shows..."
                    : `Add Shows (${selectedLanguages.length} language${
                          selectedLanguages.length === 1 ? "" : "s"
                      })`}
            </button>
        </div>
    );
};

export default AddShows;

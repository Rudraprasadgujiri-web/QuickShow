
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
  Armchair,
  IndianRupee,
  MonitorPlay,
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

const FORMATS = ["2D", "3D", "IMAX", "4DX", "4K"];
const SPECIAL_FORMATS = ["Dolby Atmos", "Laser", "4K", "Dolby"];

const CATEGORY_CONFIG = [
  {
    name: "Economy",
    rows: ["A", "B"],
    description: "Front rows",
    color: "border-slate-400",
  },
  {
    name: "Regular",
    rows: ["C", "D"],
    description: "Standard viewing",
    color: "border-teal-500",
  },
  {
    name: "Premium",
    rows: ["E", "F", "G", "H"],
    description: "Preferred viewing",
    color: "border-amber-500",
  },
  {
    name: "Recliner",
    rows: ["I", "J"],
    description: "Rear rows",
    color: "border-violet-500",
  },
];

const initialPrices = {
  Economy: "",
  Regular: "",
  Premium: "",
  Recliner: "",
};

const emptyFormatPricing = () => ({
  basePrice: "",
  seatPrices: { ...initialPrices },
});

const formatINR = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);

const validPrice = (value) => {
  if (value === "" || value === null || value === undefined) {
    return false;
  }

  const price = Number(value);

  return (
    Number.isFinite(price) &&
    price >= 0.5 &&
    Number.isSafeInteger(Math.round(price * 100)) &&
    Math.abs(price * 100 - Math.round(price * 100)) < 0.000001
  );
};

const getISTDate = (date, time) =>
  new Date(`${date}T${time}:00+05:30`);

const AddShows = () => {
  const {
    axios,
    getToken,
    user,
    image_base_url,
  } = useAppContext();

  const [nowPlayingMovies, setNowPlayingMovies] = useState([]);
  const [selectedMovie, setSelectedMovie] = useState(null);

  const [dateTimeSelection, setDateTimeSelection] = useState({});
  const [dateTimeInput, setDateTimeInput] = useState("");

  const [formatPricing, setFormatPricing] = useState(() => ({
    "2D": emptyFormatPricing(),
  }));

  const [city, setCity] = useState("");
  const [theatre, setTheatre] = useState("");
  const [selectedFormats, setSelectedFormats] = useState(["2D"]);
  const [selectedSpecialFormats, setSelectedSpecialFormats] = useState([]);

  const toggleFormat = (format) => {
    setSelectedFormats((previous) =>
      previous.includes(format)
        ? previous.filter((item) => item !== format)
        : [...previous, format]
    );
    // Keep prices when a format is temporarily deselected.
    setFormatPricing((previous) => ({
      ...previous,
      [format]: previous[format] || emptyFormatPricing(),
    }));
  };

  const toggleSpecialFormat = (feature) => {
    setSelectedSpecialFormats((previous) =>
      previous.includes(feature)
        ? previous.filter((item) => item !== feature)
        : [...previous, feature]
    );
  };

  const [selectedLanguages, setSelectedLanguages] =
    useState(["Hindi"]);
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

  // Load currently playing movies.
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

        const { data } = await axios.get(
          "/api/show/now-playing",
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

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

  // Search movies from TMDB.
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

        if (!token) {
          throw new Error("Please log in again.");
        }

        const { data } = await axios.get(
          "/api/show/search",
          {
            params: {
              query,
              page: searchPage,
            },
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!data?.success) {
          throw new Error(
            data?.message || "Movie search failed."
          );
        }

        if (!cancelled) {
          setSearchResults(data.movies || []);
          setTotalSearchPages(data.totalPages || 1);
        }
      } catch (error) {
        if (!cancelled) {
          setSearchResults([]);
          setSearchError(
            error.response?.data?.message ||
              error.message ||
              "Movie search failed."
          );
        }
      } finally {
        if (!cancelled) {
          setSearchLoading(false);
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    movieQuery,
    searchPage,
    user,
    axios,
    getToken,
  ]);

  const searching = movieQuery.trim().length >= 2;

  const displayedMovies = searching
    ? searchResults
    : nowPlayingMovies;

  const toggleLanguage = (language) => {
    setSelectedLanguages((previous) =>
      previous.includes(language)
        ? previous.filter((item) => item !== language)
        : [...previous, language]
    );
  };

  // Each screening format has independent base and seat prices.
  const handleBasePriceChange = (format, value) => {
    setFormatPricing((previous) => {
      const current = previous[format] || emptyFormatPricing();
      const nextSeats = { ...current.seatPrices };
      for (const category of CATEGORY_CONFIG) {
        if (nextSeats[category.name] === "") {
          nextSeats[category.name] = value;
        }
      }
      return {
        ...previous,
        [format]: { basePrice: value, seatPrices: nextSeats },
      };
    });
  };

  const handleCategoryPriceChange = (format, name, value) => {
    setFormatPricing((previous) => {
      const current = previous[format] || emptyFormatPricing();
      return {
        ...previous,
        [format]: {
          ...current,
          seatPrices: { ...current.seatPrices, [name]: value },
        },
      };
    });
  };

  const applyBasePriceToAll = (format) => {
    const basePrice = formatPricing[format]?.basePrice;
    if (!validPrice(basePrice)) {
      toast.error(`Enter a valid ${format} base price first.`);
      return;
    }
    setFormatPricing((previous) => ({
      ...previous,
      [format]: {
        ...previous[format],
        seatPrices: Object.fromEntries(
          CATEGORY_CONFIG.map((category) => [category.name, basePrice])
        ),
      },
    }));
    toast.success(`${format} base price applied to all categories.`);
  };

  // Add a future showtime.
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
    const calendarDate = new Date(
      Date.UTC(year, month - 1, day)
    );

    if (
      calendarDate.getUTCFullYear() !== year ||
      calendarDate.getUTCMonth() !== month - 1 ||
      calendarDate.getUTCDate() !== day
    ) {
      toast.error("Please select a valid calendar date.");
      return;
    }

    const selectedDateTime = getISTDate(date, time);

    if (
      Number.isNaN(selectedDateTime.getTime()) ||
      selectedDateTime <= new Date()
    ) {
      toast.error("Please select a future date and time.");
      return;
    }

    const totalShowtimes = Object.values(
      dateTimeSelection
    ).flat().length;

    if (totalShowtimes >= 100) {
      toast.error("You can add up to 100 showtimes at once.");
      return;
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

  const handleRemoveTime = (date, time) => {
    setDateTimeSelection((previous) => {
      const remaining = (previous[date] || []).filter(
        (item) => item !== time
      );

      const updated = { ...previous };

      if (remaining.length === 0) {
        delete updated[date];
      } else {
        updated[date] = remaining;
      }

      return updated;
    });
  };

  const handleSubmit = async () => {
    if (addingShow) return;

    if (selectedMovie === null) {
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

    if (
      selectedLanguages.includes("Other") &&
      !customLanguage.trim()
    ) {
      toast.error("Please enter the custom language name.");
      return;
    }

    if (finalLanguages.length === 0) {
      toast.error("Please select at least one language.");
      return;
    }

    if (
      finalLanguages.some(
        (language) => language.length > 50
      )
    ) {
      toast.error("Language names cannot exceed 50 characters.");
      return;
    }

    for (const selectedFormat of selectedFormats) {
      const pricing = formatPricing[selectedFormat];
      if (!pricing || !validPrice(pricing.basePrice)) {
        toast.error(`Enter a valid base price for ${selectedFormat}.`);
        return;
      }
      const invalidCategory = CATEGORY_CONFIG.find(
        (category) => !validPrice(pricing.seatPrices[category.name])
      );
      if (invalidCategory) {
        toast.error(`Enter a valid ${selectedFormat} ${invalidCategory.name} price.`);
        return;
      }
    }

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

    const hasPastShowtime = showsInput.some(
      ({ date, time }) =>
        time.some(
          (item) => getISTDate(date, item) <= new Date()
        )
    );

    if (hasPastShowtime) {
      toast.error(
        "One or more showtimes are in the past. Please remove them."
      );
      return;
    }

    if (selectedFormats.length === 0) {
      toast.error("Please select at least one screening format.");
      return;
    }

    setAddingShow(true);

    let completedCombinations = 0;

    try {
      const token = await getToken();

      if (!token) {
        throw new Error(
          "Your session has expired. Please log in again."
        );
      }

      for (const selectedLanguage of finalLanguages) {
        for (const selectedFormat of selectedFormats) {
          const pricing = formatPricing[selectedFormat];
          const seatCategories = CATEGORY_CONFIG.map((category) => ({
            name: category.name,
            price: Number(pricing.seatPrices[category.name]),
            rows: [...category.rows],
          }));
          const payload = {
            movieId: Number(selectedMovie),
            showsInput,
            showPrice: Number(pricing.basePrice),
            currency: "INR",
            seatCategories,
            city: city.trim(),
            theatre: theatre.trim(),
            language: selectedLanguage,
            format: selectedFormat,
            specialFormats: [...selectedSpecialFormats],
          };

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
                `Failed to add ${selectedLanguage} ${selectedFormat} shows.`
            );
          }

          completedCombinations++;
        }
      }

      toast.success(
        `Shows added for ${completedCombinations} language-format combination(s).`
      );

      setDateTimeSelection({});
      setDateTimeInput("");
      setFormatPricing({ "2D": emptyFormatPricing() });
      setSelectedLanguages(["Hindi"]);
      setSelectedFormats(["2D"]);
      setSelectedSpecialFormats([]);
      setCustomLanguage("");
    } catch (error) {
      console.error(
        "Add show request failed:",
        error.response?.data || error.message
      );

      const message =
        error.response?.data?.message ||
        error.message ||
        "Unable to add shows. Check the backend logs.";

      toast.error(
        completedCombinations > 0
          ? `${completedCombinations} combination(s) were added before an error. ${message}`
          : message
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

  return (
    <div className="pb-10">
      <Title text1="Add" text2="Shows" />

      {/* Movie search */}
      <div className="mt-8 max-w-2xl">
        <label
          htmlFor="movie-search"
          className="mb-2 block text-sm font-medium"
        >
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
              onClick={() => {
                setMovieQuery("");
                setSearchPage(1);
              }}
              aria-label="Clear movie search"
              className="text-gray-400 hover:text-white"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <p className="mt-2 text-xs text-gray-400">
          Enter at least 2 characters to search for movies.
        </p>
      </div>

      <p className="mt-8 text-lg font-medium">
        {searching
          ? `Search Results for "${movieQuery.trim()}"`
          : "Now Playing Movies"}
      </p>

      {searchLoading && (
        <p className="mt-3 text-sm text-gray-400">
          Searching movies...
        </p>
      )}

      {searchError && (
        <p className="mt-3 text-sm text-red-400">
          {searchError}
        </p>
      )}

      {loadError && !searching && (
        <p className="mt-3 text-sm text-red-400">
          {loadError}
        </p>
      )}

      {!searchLoading &&
        !searchError &&
        displayedMovies.length === 0 && (
          <p className="mt-3 text-sm text-gray-400">
            {searching
              ? "No matching movies found."
              : "No now-playing movies found. Search above."}
          </p>
        )}

      {/* Movie selection */}
      <div className="overflow-x-auto pb-4">
        <div className="mt-4 flex w-max flex-wrap gap-4">
          {displayedMovies.map((movie) => {
            const isSelected =
              String(selectedMovie) === String(movie.id);

            return (
              <button
                type="button"
                key={movie.id}
                aria-pressed={isSelected}
                onClick={() => setSelectedMovie(movie.id)}
                className={`relative w-36 shrink-0 text-left transition duration-300 hover:-translate-y-1 sm:w-40 ${
                  selectedMovie !== null && !isSelected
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
                      isSelected ? "ring-2 ring-primary" : ""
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

                  {isSelected && (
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
            );
          })}
        </div>
      </div>

      {/* Search pagination */}
      {searching &&
        !searchLoading &&
        totalSearchPages > 1 && (
          <div className="mt-3 flex items-center gap-3 text-sm">
            <button
              type="button"
              disabled={searchPage <= 1}
              onClick={() =>
                setSearchPage((page) => page - 1)
              }
              className="rounded-lg border border-gray-700 px-3 py-2 disabled:opacity-40"
            >
              Previous
            </button>

            <span>
              Page {searchPage} of {totalSearchPages}
            </span>

            <button
              type="button"
              disabled={searchPage >= totalSearchPages}
              onClick={() =>
                setSearchPage((page) => page + 1)
              }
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
          className="w-full rounded-lg border border-gray-700 bg-white/5 px-4 py-3 text-sm outline-none focus:border-primary"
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
          onChange={(event) =>
            setTheatre(event.target.value)
          }
          placeholder="e.g. PVR Cinemas"
          maxLength={150}
          className="w-full rounded-lg border border-gray-700 bg-white/5 px-4 py-3 text-sm outline-none focus:border-primary"
        />
      </div>

      {/* Language selection */}
      <div className="mt-8 max-w-3xl">
        <label className="block text-base font-semibold">
          Show Languages
        </label>

        <p className="mt-1 text-sm text-gray-400">
          Select all languages available for this movie.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {LANGUAGES.map((language) => {
            const isSelected =
              selectedLanguages.includes(language);

            return (
              <button
                key={language}
                type="button"
                aria-pressed={isSelected}
                onClick={() => toggleLanguage(language)}
                className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-medium transition ${
                  isSelected
                    ? "border-primary bg-primary text-white"
                    : "border-gray-700 bg-white/[0.03] text-gray-300 hover:border-primary/70"
                }`}
              >
                {isSelected ? (
                  <CheckIcon className="h-4 w-4" />
                ) : (
                  <Languages className="h-4 w-4" />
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
              className="w-full rounded-lg border border-gray-700 bg-white/5 px-4 py-3 text-sm outline-none focus:border-primary"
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

      {/* Movie format */}
      <div className="mt-8 max-w-2xl">
        <div className="mb-3 flex items-center gap-2">
          <MonitorPlay className="h-5 w-5 text-primary" />
          <h2 className="font-semibold">
            Movie Screening Formats
          </h2>
        </div>

        <p className="mb-3 text-sm text-gray-400">
          Select one or more formats. Each selected format creates separate shows.
        </p>
        <div className="flex flex-wrap gap-3">
          {FORMATS.map((format) => (
            <button
              key={format}
              type="button"
              aria-pressed={selectedFormats.includes(format)}
              onClick={() => toggleFormat(format)}
              className={`rounded-xl border px-5 py-3 text-sm font-medium transition ${
                selectedFormats.includes(format)
                  ? "border-primary bg-primary text-white"
                  : "border-gray-700 bg-white/5 text-gray-300 hover:border-primary"
              }`}
            >
              {selectedFormats.includes(format) && (
                <CheckIcon className="mr-2 inline h-4 w-4" />
              )}
              {format}
            </button>
          ))}
        </div>
      </div>

      {/* Special presentation and sound features */}
      <div className="mt-8 max-w-2xl">
        <div className="mb-3 flex items-center gap-2">
          <MonitorPlay className="h-5 w-5 text-primary" />
          <h2 className="font-semibold">Special Formats & Features</h2>
        </div>
        <p className="mb-4 text-sm text-gray-400">
          Select only features supported by this theatre and screening.
          These apply to each selected language and screening format.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {SPECIAL_FORMATS.map((feature) => {
            const checked = selectedSpecialFormats.includes(feature);
            return (
              <label
                key={feature}
                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-3 text-sm transition ${
                  checked
                    ? "border-primary bg-primary/15 text-white"
                    : "border-gray-700 bg-white/5 text-gray-300 hover:border-primary/60"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleSpecialFormat(feature)}
                  className="h-4 w-4 accent-pink-500"
                />
                <span>{feature}</span>
              </label>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-gray-400">
          Selected: {selectedSpecialFormats.join(", ") || "None"}
        </p>
      </div>

      {/* Separate prices for every selected screening format */}
      <div className="mt-8 max-w-4xl space-y-6">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Armchair className="h-5 w-5 text-primary" />
            Screening Format & Seat Category Pricing
          </h2>
          <p className="mt-2 text-sm text-gray-400">
            Each format has its own ticket prices. The prices below apply to
            every selected language and showtime for that format.
          </p>
        </div>

        {selectedFormats.map((format) => {
          const pricing = formatPricing[format] || emptyFormatPricing();
          return (
            <div key={format} className="rounded-xl border border-gray-700 bg-white/[0.03] p-4 sm:p-5">
              <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold text-primary">
                <MonitorPlay className="h-5 w-5" /> {format} Screening
              </h3>

              <label htmlFor={`base-price-${format}`} className="mb-2 block text-sm font-medium">
                {format} Base Ticket Price (₹)
              </label>
              <div className="flex max-w-sm items-center gap-2 rounded-lg border border-gray-700 bg-black/20 px-3 py-2 focus-within:border-primary">
                <IndianRupee className="h-4 w-4 text-gray-400" />
                <input
                  id={`base-price-${format}`}
                  type="number"
                  min="0.50"
                  step="0.01"
                  value={pricing.basePrice}
                  onChange={(event) => handleBasePriceChange(format, event.target.value)}
                  placeholder="e.g. 200"
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => applyBasePriceToAll(format)}
                className="mt-3 rounded-lg border border-gray-600 px-4 py-2 text-xs font-medium text-gray-200 hover:border-primary"
              >
                Apply {format} Base Price to All Seats
              </button>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {CATEGORY_CONFIG.map((category) => (
                  <div key={category.name} className={`rounded-xl border ${category.color} bg-black/20 p-4`}>
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-semibold">{category.name}</h4>
                        <p className="mt-1 text-xs text-gray-400">{category.description}</p>
                      </div>
                      <span className="rounded-md bg-white/10 px-2 py-1 text-xs text-gray-300">
                        Rows {category.rows.join(", ")}
                      </span>
                    </div>
                    <label htmlFor={`price-${format}-${category.name}`} className="mb-2 block text-xs text-gray-300">
                      {format} {category.name} price (₹)
                    </label>
                    <input
                      id={`price-${format}-${category.name}`}
                      type="number"
                      min="0.50"
                      step="0.01"
                      value={pricing.seatPrices[category.name]}
                      onChange={(event) => handleCategoryPriceChange(format, category.name, event.target.value)}
                      placeholder="Enter price"
                      className="w-full rounded-lg border border-gray-700 bg-white/5 px-3 py-2 text-sm outline-none focus:border-primary"
                    />
                  </div>
                ))}
              </div>
              <div className="mt-5 rounded-lg border border-gray-700 bg-black/20 p-4">
                <p className="mb-3 text-sm font-semibold">{format} Pricing Summary</p>
                {CATEGORY_CONFIG.map((category) => (
                  <div key={category.name} className="flex justify-between gap-2 py-1 text-sm">
                    <span className="text-gray-300">{category.name}</span>
                    <span>
                      {validPrice(pricing.seatPrices[category.name])
                        ? formatINR(pricing.seatPrices[category.name])
                        : "Not set"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Date and time */}
      <div className="mt-8">
        <label
          htmlFor="show-datetime"
          className="mb-2 block text-sm font-medium"
        >
          Select Date and Time (IST)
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
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90"
          >
            Add Time
          </button>
        </div>
      </div>

      {/* Selected showtimes */}
      {Object.keys(dateTimeSelection).length > 0 && (
        <div className="mt-6 max-w-2xl rounded-xl border border-gray-700 bg-white/[0.02] p-4">
          <h2 className="font-semibold">
            Selected Date-Time (IST)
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
                            handleRemoveTime(date, time)
                          }
                          className="text-red-400 hover:text-red-300"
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

      {/* Final summary */}
      <div className="mt-8 max-w-3xl rounded-xl border border-gray-700 bg-white/[0.02] p-4">
        <h3 className="font-semibold">
          Show Configuration
        </h3>

        <div className="mt-3 grid gap-3 text-sm text-gray-300 sm:grid-cols-2">
          <p>
            Formats: <strong>{selectedFormats.join(", ") || "None"}</strong>
          </p>

          <p>
            Currency: <strong>INR (₹)</strong>
          </p>
          <p>
            Pricing: <strong>Separate prices for each screening format</strong>
          </p>

          <p>
            Special features: <strong>{selectedSpecialFormats.join(", ") || "None"}</strong>
          </p>

          <p>
            Languages:{" "}
            <strong>{selectedLanguages.length}</strong>
          </p>

          <p>
            Showtimes:{" "}
            <strong>
              {Object.values(dateTimeSelection).flat()
                .length}
            </strong>
          </p>
        </div>
      </div>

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

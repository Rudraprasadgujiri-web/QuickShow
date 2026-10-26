
import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import {
  Film,
  Plus,
  Search,
  Trash2,
  RefreshCw,
  Eye,
  EyeOff,
  LoaderCircle,
  Clapperboard,
  Star,
  AlertTriangle,
  X,
  CalendarDays,
  MapPin,
  Ticket,
} from "lucide-react";
import { useAppContext } from "../../context/AppContext";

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

const SPECIAL_FORMATS = [
  "Dolby Atmos",
  "Laser",
  "4K",
  "Dolby",
];

const CATEGORIES = [
  { name: "Economy", rows: ["A", "B"] },
  { name: "Regular", rows: ["C", "D"] },
  { name: "Premium", rows: ["E", "F", "G", "H"] },
  { name: "Recliner", rows: ["I", "J"] },
];

const initialForm = () => ({
  city: "Mumbai",
  theatre: "",
  language: "Hindi",
  customLanguage: "",
  format: "2D",
  basePrice: "200",
  seatPrices: {
    Economy: "200",
    Regular: "200",
    Premium: "200",
    Recliner: "200",
  },
  specialFormats: [],
  dateTime: "",
  showtimes: [],
});

const getMovieId = (movie) =>
  String(movie?._id ?? movie?.id ?? movie?.tmdbId ?? "");

/*
 * TMDB responses can use id, _id, or tmdbId.
 * MongoDB records in Quick Show may also use a
 * numeric TMDB ID stored as a string in _id.
 */
const getTmdbId = (movie) => {
  const candidates = [
    movie?.tmdbId,
    movie?.tmdb_id,
    movie?.id,
    movie?._id,
  ];

  for (const candidate of candidates) {
    if (
      candidate === null ||
      candidate === undefined ||
      candidate === ""
    ) {
      continue;
    }

    const numericId = Number(candidate);

    if (
      Number.isSafeInteger(numericId) &&
      numericId > 0
    ) {
      return numericId;
    }
  }

  return null;
};

const getErrorMessage = (error) =>
  error?.response?.data?.message ||
  error?.response?.data?.error ||
  error?.message ||
  "Something went wrong.";

const isValidPrice = (value) => {
  if (value === "" || value == null) return false;

  const price = Number(value);

  return (
    Number.isFinite(price) &&
    price >= 0.5 &&
    Number.isInteger(Math.round(price * 100))
      && Math.abs(price * 100 - Math.round(price * 100)) < 0.000001
  );
};

/*
 * datetime-local is entered as Indian Standard Time.
 * Send YYYY-MM-DD and HH:mm to the backend, which
 * already handles the scheduling timezone.
 */
const toIST = (value) => {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
  ) {
    return new Date(NaN);
  }

  return new Date(`${value}:00+05:30`);
};

const getMinISTDateTime = () => {
  const now = new Date(Date.now() + 60000);

  return new Date(
    now.getTime() + 5.5 * 60 * 60 * 1000
  )
    .toISOString()
    .slice(0, 16);
};

const getPoster = (movie, imageBaseUrl) => {
  const poster =
    movie?.poster_path ||
    movie?.posterPath ||
    movie?.posterUrl;

  if (!poster) return "";

  if (/^https?:\/\//i.test(poster)) {
    return poster;
  }

  const base = String(
    imageBaseUrl || "https://image.tmdb.org/t/p/w500"
  ).replace(/\/+$/, "");

  return `${base}/${String(poster).replace(/^\/+/, "")}`;
};

const formatDate = (value) => {
  if (!value) return "Release date unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Release date unavailable";
  }

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const formatRating = (value) => {
  const number = Number(value);

  return Number.isFinite(number)
    ? number.toFixed(1)
    : "N/A";
};

const formatCount = (value) => {
  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    return "Unavailable";
  }

  if (number >= 1000000) {
    return `${(number / 1000000).toFixed(1)}M+`;
  }

  if (number >= 1000) {
    return `${(number / 1000).toFixed(1)}K+`;
  }

  return String(Math.floor(number));
};

const inputClass =
  "mt-1 w-full rounded-lg border border-white/15 bg-[#202026] p-2.5 text-sm text-white outline-none focus:border-blue-500";

const ManageMovies = () => {
  const {
    axios: contextAxios,
    getToken,
    image_base_url,
    fetchShows,
  } = useAppContext();

  const api = contextAxios || axios;

  const [savedMovies, setSavedMovies] = useState([]);
  const [discoverMovies, setDiscoverMovies] = useState([]);

  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("saved");

  const [loading, setLoading] = useState(true);
  const [discoverLoading, setDiscoverLoading] =
    useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [actionMovie, setActionMovie] = useState("");

  const [quickMovie, setQuickMovie] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [savingShow, setSavingShow] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteConfirmation, setDeleteConfirmation] =
    useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteConflict, setDeleteConflict] =
    useState(false);

  /* ================= AUTHENTICATION ================= */

  const auth = async () => {
    const token = await getToken();

    if (!token) {
      throw new Error(
        "Please sign in as an administrator."
      );
    }

    return {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    };
  };

  /* ================= FETCH MOVIES ================= */

  const fetchSavedMovies = async (showLoader = true) => {
    if (showLoader) setLoading(true);

    try {
      const { data } = await api.get(
        "/api/admin/movies",
        await auth()
      );

      if (!data?.success) {
        throw new Error(
          data?.message || "Could not load saved movies."
        );
      }

      setSavedMovies(
        Array.isArray(data.movies) ? data.movies : []
      );

      return data.movies || [];
    } catch (error) {
      console.error("Fetch saved movies:", error);
      toast.error(getErrorMessage(error));
      return [];
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  const fetchDiscoverMovies = async () => {
    setDiscoverLoading(true);

    try {
      const { data } = await api.get(
        "/api/show/now-playing"
      );

      if (!data?.success) {
        throw new Error(
          data?.message || "Could not load discovery movies."
        );
      }

      setDiscoverMovies(
        Array.isArray(data.movies) ? data.movies : []
      );
    } catch (error) {
      console.error("Fetch discovery movies:", error);
      toast.error(getErrorMessage(error));
    } finally {
      setDiscoverLoading(false);
    }
  };

  useEffect(() => {
    fetchSavedMovies();
    fetchDiscoverMovies();
    // Initial page load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshMovies = async () => {
    setRefreshing(true);

    try {
      await Promise.all([
        fetchSavedMovies(false),
        fetchDiscoverMovies(),
      ]);

      if (typeof fetchShows === "function") {
        await fetchShows();
      }
    } finally {
      setRefreshing(false);
    }
  };

  /* ================= MOVIE IDENTIFICATION ================= */

  const savedIds = useMemo(
    () => new Set(savedMovies.map(getMovieId)),
    [savedMovies]
  );

  const savedTmdbIds = useMemo(
    () =>
      new Set(
        savedMovies
          .map(getTmdbId)
          .filter((id) => id != null)
      ),
    [savedMovies]
  );

  const findSavedMovie = (movie) => {
    const movieId = getMovieId(movie);
    const tmdbId = getTmdbId(movie);

    return savedMovies.find(
      (saved) =>
        getMovieId(saved) === movieId ||
        (tmdbId != null &&
          getTmdbId(saved) === tmdbId)
    );
  };

  const isSaved = (movie) =>
    savedIds.has(getMovieId(movie)) ||
    (getTmdbId(movie) != null &&
      savedTmdbIds.has(getTmdbId(movie)));

  const listedCount = savedMovies.filter(
    (movie) =>
      movie.isListed !== false &&
      movie.isArchived !== true
  ).length;

  const hiddenCount = savedMovies.filter(
    (movie) =>
      movie.isListed === false ||
      movie.isArchived === true
  ).length;

  const availableToAdd = discoverMovies.filter(
    (movie) => !isSaved(movie)
  ).length;

  /* ================= ADD / RESTORE MOVIE ================= */

  /*
   * IMPORTANT:
   * This endpoint restores visibility for existing
   * archived or hidden movie records, or creates
   * the movie if it is not yet in MongoDB.
   */
  const saveMovieToCatalogue = async (movie) => {
    const movieId = getTmdbId(movie);

    if (!movieId) {
      throw new Error(
        "A valid TMDB movie ID is required."
      );
    }

    const { data } = await api.post(
      "/api/admin/movies",
      {
        movieId: String(movieId),
      },
      await auth()
    );

    if (!data?.success) {
      throw new Error(
        data?.message || "Could not add or restore movie."
      );
    }

    return data;
  };

  const addMovie = async (movie) => {
    const id = getMovieId(movie);

    if (actionMovie) return;

    setActionMovie(id);

    try {
      const data = await saveMovieToCatalogue(movie);

      toast.success(
        data.message || "Movie added to catalogue."
      );

      await fetchSavedMovies(false);

      setActiveTab("saved");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setActionMovie("");
    }
  };

  /* ================= HIDE MOVIE ================= */

  const hideMovie = async (
    movie,
    skipConfirmation = false
  ) => {
    if (
      !skipConfirmation &&
      !window.confirm(
        `Hide "${movie.title}" from movie listings?`
      )
    ) {
      return;
    }

    const id = getMovieId(movie);
    setActionMovie(id);

    try {
      const { data } = await api.patch(
        `/api/admin/movies/${encodeURIComponent(id)}/remove`,
        {},
        await auth()
      );

      if (!data?.success) {
        throw new Error(
          data?.message || "Could not hide movie."
        );
      }

      toast.success(data.message || "Movie hidden.");

      await fetchSavedMovies(false);

      if (typeof fetchShows === "function") {
        await fetchShows();
      }

      if (skipConfirmation) {
        closeDelete();
      }
    } catch (error) {
      if (skipConfirmation) {
        setDeleteError(getErrorMessage(error));
      } else {
        toast.error(getErrorMessage(error));
      }
    } finally {
      setActionMovie("");
    }
  };

  /* ================= DELETE MOVIE ================= */

  const closeDelete = () => {
    setDeleteTarget(null);
    setDeleteConfirmation("");
    setDeleteError("");
    setDeleteConflict(false);
  };

  const deleteMovie = async () => {
    if (
      !deleteTarget ||
      deleteConfirmation !== "DELETE" ||
      deleteConflict ||
      actionMovie
    ) {
      return;
    }

    const id = getMovieId(deleteTarget);

    setActionMovie(id);
    setDeleteError("");

    try {
      const { data } = await api.delete(
        `/api/admin/movies/${encodeURIComponent(id)}/permanent`,
        await auth()
      );

      if (!data?.success) {
        throw new Error(
          data?.message || "Could not delete movie."
        );
      }

      toast.success(
        data.message ||
          (data.archived
            ? "Movie archived to preserve booking history."
            : "Movie deleted.")
      );

      closeDelete();

      await fetchSavedMovies(false);

      if (typeof fetchShows === "function") {
        await fetchShows();
      }
    } catch (error) {
      setDeleteError(getErrorMessage(error));

      setDeleteConflict(
        error?.response?.status === 409 ||
          error?.response?.data?.reason ===
            "ACTIVE_SHOWS"
      );
    } finally {
      setActionMovie("");
    }
  };

  /* ================= QUICK SCHEDULE ================= */

  const openQuickAdd = (movie) => {
    const tmdbId = getTmdbId(movie);

    if (!tmdbId) {
      toast.error(
        "This movie does not have a valid TMDB ID."
      );
      return;
    }

    setQuickMovie(movie);
    setForm(initialForm());
  };

  const closeQuickAdd = () => {
    if (savingShow) return;

    setQuickMovie(null);
    setForm(initialForm());
  };

  const updateForm = (name, value) => {
    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const updateSeatPrice = (name, value) => {
    setForm((previous) => ({
      ...previous,
      seatPrices: {
        ...previous.seatPrices,
        [name]: value,
      },
    }));
  };

  const updateBasePrice = (value) => {
    setForm((previous) => ({
      ...previous,
      basePrice: value,
      seatPrices: Object.fromEntries(
        CATEGORIES.map((category) => [
          category.name,
          value,
        ])
      ),
    }));
  };

  const toggleSpecialFormat = (feature, checked) => {
    setForm((previous) => ({
      ...previous,
      specialFormats: checked
        ? [
            ...new Set([
              ...previous.specialFormats,
              feature,
            ]),
          ]
        : previous.specialFormats.filter(
            (item) => item !== feature
          ),
    }));
  };

  const addTime = () => {
    const value = form.dateTime;

    if (
      !value ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    ) {
      toast.error("Select a valid date and time.");
      return;
    }

    const date = toIST(value);

    if (
      Number.isNaN(date.getTime()) ||
      date.getTime() <= Date.now()
    ) {
      toast.error(
        "Choose a future showtime in Indian Standard Time."
      );
      return;
    }

    if (form.showtimes.includes(value)) {
      toast.error("This showtime is already added.");
      return;
    }

    if (form.showtimes.length >= 100) {
      toast.error(
        "Maximum 100 showtimes per submission."
      );
      return;
    }

    setForm((previous) => ({
      ...previous,
      showtimes: [
        ...previous.showtimes,
        value,
      ].sort(),
      dateTime: "",
    }));
  };

  const removeTime = (value) => {
    setForm((previous) => ({
      ...previous,
      showtimes: previous.showtimes.filter(
        (item) => item !== value
      ),
    }));
  };

  /* ================= SUBMIT DISCOVER MOVIE ================= */

  const submitQuickAdd = async (event) => {
    event.preventDefault();

    if (!quickMovie || savingShow) return;

    const movieId = getTmdbId(quickMovie);

    if (!movieId) {
      toast.error("TMDB movie ID is missing.");
      return;
    }

    const city = form.city.trim();
    const theatre = form.theatre.trim();

    const language =
      form.language === "Other"
        ? form.customLanguage.trim()
        : form.language;

    if (!city || !theatre) {
      toast.error("Enter city and theatre.");
      return;
    }

    if (!language || language.length > 50) {
      toast.error("Enter a valid language.");
      return;
    }

    if (
      !isValidPrice(form.basePrice) ||
      CATEGORIES.some(
        (category) =>
          !isValidPrice(
            form.seatPrices[category.name]
          )
      )
    ) {
      toast.error(
        "Enter valid INR prices for the base ticket and every seat category."
      );
      return;
    }

    if (form.showtimes.length === 0) {
      toast.error("Add at least one showtime.");
      return;
    }

    if (
      form.showtimes.some((value) => {
        const time = toIST(value).getTime();

        return (
          !Number.isFinite(time) ||
          time <= Date.now()
        );
      })
    ) {
      toast.error(
        "Remove expired or invalid showtimes."
      );
      return;
    }

    // Group dates exactly as expected by /api/show/add.
    const grouped = {};

    for (const value of form.showtimes) {
      const [date, time] = value.split("T");

      if (!grouped[date]) {
        grouped[date] = [];
      }

      grouped[date].push(time);
    }

    const showsInput = Object.entries(grouped).map(
      ([date, times]) => ({
        date,
        time: [...new Set(times)].sort(),
      })
    );

    const payload = {
      movieId,
      showsInput,
      showPrice: Number(form.basePrice),
      currency: "INR",
      city,
      theatre,
      language,
      format: form.format,
      specialFormats: form.specialFormats,
      seatCategories: CATEGORIES.map((category) => ({
        name: category.name,
        rows: category.rows,
        price: Number(
          form.seatPrices[category.name]
        ),
      })),
    };

    setSavingShow(true);
    setActionMovie(getMovieId(quickMovie));

    let catalogueSaved = false;

    try {
      /*
       * STEP 1: Add or restore the movie.
       *
       * This is the missing step in the original
       * Discover Movies scheduling workflow.
       */
      const savedResult =
        await saveMovieToCatalogue(quickMovie);

      catalogueSaved = true;

      console.log(
        "[Quick Show] Movie added/restored:",
        savedResult
      );

      /*
       * STEP 2: Create scheduled show records.
       *
       * Same backend endpoint and payload format
       * used by the normal Add Shows page.
       */
      const { data } = await api.post(
        "/api/show/add",
        payload,
        await auth()
      );

      if (!data?.success) {
        throw new Error(
          data?.message ||
            "The movie was saved, but show scheduling failed."
        );
      }

      console.log(
        "[Quick Show] Shows created:",
        data
      );

      /*
       * STEP 3: Refresh admin and customer data.
       */
      await fetchSavedMovies(false);

      if (typeof fetchShows === "function") {
        try {
          await fetchShows();
        } catch (refreshError) {
          console.warn(
            "Customer show refresh failed:",
            refreshError
          );
        }
      }

      toast.success(
        "Movie added and showtimes scheduled successfully!"
      );

      setQuickMovie(null);
      setForm(initialForm());
      setActiveTab("saved");
      setSearch("");
    } catch (error) {
      console.error(
        "[Quick Show] Discover movie scheduling failed:",
        error?.response?.data || error
      );

      const message = getErrorMessage(error);

      if (catalogueSaved) {
        toast.error(
          `Movie saved to catalogue, but show scheduling failed: ${message}`,
          { duration: 7000 }
        );

        await fetchSavedMovies(false);
      } else {
        toast.error(message);
      }
    } finally {
      setSavingShow(false);
      setActionMovie("");
    }
  };

  /* ================= FILTERS ================= */

  const filteredMovies = useMemo(() => {
    const source =
      activeTab === "discover"
        ? discoverMovies
        : savedMovies;

    const query = search.trim().toLowerCase();

    return source.filter((movie) => {
      const matches =
        !query ||
        [
          movie.title,
          movie.original_title,
          movie.original_language,
        ]
          .filter(Boolean)
          .some((value) =>
            String(value)
              .toLowerCase()
              .includes(query)
          );

      if (!matches) return false;

      if (activeTab === "saved") {
        return (
          movie.isListed !== false &&
          movie.isArchived !== true
        );
      }

      if (activeTab === "hidden") {
        return (
          movie.isListed === false ||
          movie.isArchived === true
        );
      }

      return true;
    });
  }, [
    activeTab,
    discoverMovies,
    savedMovies,
    search,
  ]);

  const tabs = [
    {
      id: "saved",
      label: "Listed Movies",
      count: listedCount,
    },
    {
      id: "hidden",
      label: "Hidden Movies",
      count: hiddenCount,
    },
    {
      id: "discover",
      label: "Discover Movies",
      count: discoverMovies.length,
    },
    {
      id: "delete",
      label: "Delete Movies",
      count: savedMovies.length,
    },
  ];

  /* ================= RENDER ================= */

  return (
    <div className="min-h-screen bg-[#09090b] px-4 py-6 text-white sm:px-8 lg:px-10">
      <div className="mx-auto max-w-7xl">
        {/* HEADER */}

        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm text-gray-400">
              <Clapperboard size={17} />
              Admin Dashboard /
              <span className="text-white">
                Manage Movies
              </span>
            </div>

            <h1 className="text-3xl font-bold sm:text-4xl">
              Manage Movies
            </h1>

            <p className="mt-2 text-sm text-gray-400">
              Discover movies, schedule shows, and
              manage catalogue visibility.
            </p>
          </div>

          <button
            type="button"
            onClick={refreshMovies}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw
              size={17}
              className={
                refreshing ? "animate-spin" : ""
              }
            />
            Refresh
          </button>
        </div>

        {/* STATISTICS */}

        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            {
              title: "Listed Movies",
              count: listedCount,
              Icon: Film,
              color: "text-blue-400",
            },
            {
              title: "Hidden Movies",
              count: hiddenCount,
              Icon: EyeOff,
              color: "text-orange-400",
            },
            {
              title: "Available to Add",
              count: availableToAdd,
              Icon: Plus,
              color: "text-green-400",
            },
          ].map((stat) => (
            <div
              key={stat.title}
              className="rounded-xl border border-white/10 bg-[#121216] p-5"
            >
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm text-gray-400">
                  {stat.title}
                </p>

                <stat.Icon
                  size={22}
                  className={stat.color}
                />
              </div>

              <p className="text-3xl font-bold">
                {stat.count}
              </p>
            </div>
          ))}
        </div>

        {/* TABS AND SEARCH */}

        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setSearch("");
                }}
                className={`rounded-lg px-4 py-2.5 text-sm ${
                  activeTab === tab.id
                    ? "bg-blue-600 text-white"
                    : "border border-white/10 bg-white/[0.03] text-gray-400 hover:bg-white/10"
                }`}
              >
                {tab.label}

                <span className="ml-2 rounded-md bg-black/20 px-1.5 py-0.5 text-xs">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-[#121216] px-3 py-2.5 lg:max-w-sm">
            <Search
              size={18}
              className="text-gray-400"
            />

            <input
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              placeholder="Search movies..."
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
        </div>

        {/* MOVIE LIST */}

        {(loading && activeTab !== "discover") ||
        (activeTab === "discover" &&
          discoverLoading) ? (
          <div className="flex min-h-64 items-center justify-center gap-3 text-gray-400">
            <LoaderCircle className="animate-spin" />
            Loading movies...
          </div>
        ) : filteredMovies.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-xl border border-dashed border-white/15 text-gray-400">
            <Film size={42} />

            <p className="mt-3">
              No movies found.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {filteredMovies.map((movie) => {
              const id = getMovieId(movie);
              const savedMovie =
                findSavedMovie(movie);

              const saved = isSaved(movie);

              const hidden =
                (savedMovie || movie).isListed ===
                  false ||
                (savedMovie || movie).isArchived ===
                  true;

              const busy = actionMovie === id;
              const poster = getPoster(
                movie,
                image_base_url
              );

              return (
                <article
                  key={id}
                  className="overflow-hidden rounded-xl border border-white/10 bg-[#121216] transition hover:border-white/20"
                >
                  <div className="flex gap-4 p-4">
                    <div className="h-36 w-24 shrink-0 overflow-hidden rounded-lg bg-white/5">
                      {poster ? (
                        <img
                          src={poster}
                          alt={
                            movie.title ||
                            "Movie poster"
                          }
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-gray-500">
                          <Film />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <span
                        className={`inline-block rounded-full px-2 py-1 text-[10px] font-semibold uppercase ${
                          hidden
                            ? "bg-orange-500/15 text-orange-300"
                            : saved
                              ? "bg-green-500/15 text-green-300"
                              : "bg-blue-500/15 text-blue-300"
                        }`}
                      >
                        {hidden
                          ? "Hidden"
                          : saved
                            ? "Listed"
                            : "Discover"}
                      </span>

                      <h2 className="mt-2 line-clamp-2 font-semibold">
                        {movie.title ||
                          movie.original_title ||
                          "Untitled Movie"}
                      </h2>

                      <p className="mt-2 text-xs text-gray-400">
                        {formatDate(
                          movie.release_date ||
                            movie.releaseDate
                        )}
                      </p>

                      <p className="mt-2 flex items-center gap-1 text-sm text-yellow-400">
                        <Star size={14} />
                        {formatRating(
                          movie.vote_average ??
                            movie.voteAverage
                        )}
                        <span className="text-xs text-gray-500">
                          / 10
                        </span>
                      </p>

                      <p className="mt-2 text-xs text-gray-400">
                        {formatCount(
                          movie.vote_count ??
                            movie.voteCount
                        )}{" "}
                        votes
                      </p>

                      {movie.original_language && (
                        <p className="mt-2 text-xs uppercase text-gray-500">
                          Language:{" "}
                          {movie.original_language}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-white/10 p-3">
                    {activeTab === "delete" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTarget(movie);
                          setDeleteConfirmation("");
                          setDeleteError("");
                          setDeleteConflict(false);
                        }}
                        disabled={Boolean(actionMovie)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2.5 text-sm disabled:opacity-50"
                      >
                        <Trash2 size={16} />
                        Delete Permanently
                      </button>
                    ) : activeTab === "discover" ? (
                      <button
                        type="button"
                        onClick={() =>
                          openQuickAdd(movie)
                        }
                        disabled={Boolean(actionMovie)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2.5 text-sm hover:bg-blue-500 disabled:opacity-50"
                      >
                        <Plus size={17} />

                        {saved
                          ? "Add Another Show"
                          : "Add Movie & Shows"}
                      </button>
                    ) : hidden ? (
                      <button
                        type="button"
                        onClick={() =>
                          addMovie(movie)
                        }
                        disabled={Boolean(actionMovie)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600/15 px-3 py-2.5 text-sm text-green-300 disabled:opacity-50"
                      >
                        {busy ? (
                          <LoaderCircle
                            size={16}
                            className="animate-spin"
                          />
                        ) : (
                          <Eye size={16} />
                        )}

                        Restore Movie
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          hideMovie(movie)
                        }
                        disabled={Boolean(actionMovie)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-500/10 px-3 py-2.5 text-sm text-red-300 disabled:opacity-50"
                      >
                        {busy ? (
                          <LoaderCircle
                            size={16}
                            className="animate-spin"
                          />
                        ) : (
                          <EyeOff size={16} />
                        )}

                        Hide Movie
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <p className="mt-6 text-xs text-gray-500">
          A movie must be listed, not archived, and
          have a future scheduled show to appear
          under Now Showing on the customer website.
        </p>
      </div>

      {/* DISCOVER MOVIE SCHEDULING MODAL */}

      {quickMovie && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeQuickAdd();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-add-title"
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#17171b] p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="quick-add-title"
                  className="text-xl font-bold"
                >
                  Add Movie & Schedule Shows
                </h2>

                <p className="mt-1 text-xs text-gray-400">
                  Save the movie and schedule
                  screenings from Discover Movies.
                </p>
              </div>

              <button
                type="button"
                aria-label="Close"
                disabled={savingShow}
                onClick={closeQuickAdd}
                className="rounded-lg border border-white/15 p-2 disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            {/* SELECTED MOVIE */}

            <div className="mt-4 flex items-center gap-3 rounded-xl bg-white/5 p-3">
              {getPoster(
                quickMovie,
                image_base_url
              ) && (
                <img
                  src={getPoster(
                    quickMovie,
                    image_base_url
                  )}
                  alt=""
                  className="h-20 w-14 rounded object-cover"
                />
              )}

              <div>
                <p className="font-semibold">
                  {quickMovie.title ||
                    quickMovie.original_title}
                </p>

                <p className="text-xs text-gray-400">
                  TMDB ID:{" "}
                  {getTmdbId(quickMovie) ??
                    "Unavailable"}
                </p>
              </div>
            </div>

            <form
              onSubmit={submitQuickAdd}
              className="mt-4 space-y-4"
            >
              {/* CITY AND THEATRE */}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="flex items-center gap-1">
                    <MapPin size={14} />
                    City
                  </span>

                  <input
                    required
                    maxLength={100}
                    value={form.city}
                    onChange={(event) =>
                      updateForm(
                        "city",
                        event.target.value
                      )
                    }
                    placeholder="Mumbai"
                    className={inputClass}
                  />
                </label>

                <label className="text-sm">
                  Theatre
                  <input
                    required
                    maxLength={150}
                    value={form.theatre}
                    onChange={(event) =>
                      updateForm(
                        "theatre",
                        event.target.value
                      )
                    }
                    placeholder="PVR Cinemas"
                    className={inputClass}
                  />
                </label>

                <label className="text-sm">
                  Language
                  <select
                    value={form.language}
                    onChange={(event) =>
                      updateForm(
                        "language",
                        event.target.value
                      )
                    }
                    className={inputClass}
                  >
                    {LANGUAGES.map((language) => (
                      <option key={language}>
                        {language}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-sm">
                  Screening Format
                  <select
                    value={form.format}
                    onChange={(event) =>
                      updateForm(
                        "format",
                        event.target.value
                      )
                    }
                    className={inputClass}
                  >
                    {FORMATS.map((format) => (
                      <option key={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {form.language === "Other" && (
                <label className="block text-sm">
                  Custom Language
                  <input
                    required
                    maxLength={50}
                    value={form.customLanguage}
                    onChange={(event) =>
                      updateForm(
                        "customLanguage",
                        event.target.value
                      )
                    }
                    className={inputClass}
                  />
                </label>
              )}

              {/* TICKET PRICES */}

              <div className="rounded-xl border border-white/10 p-3">
                <label className="block text-sm">
                  <span className="flex items-center gap-2">
                    <Ticket size={15} />
                    Base Ticket Price (₹)
                  </span>

                  <input
                    type="number"
                    required
                    min="0.5"
                    step="0.01"
                    value={form.basePrice}
                    onChange={(event) =>
                      updateBasePrice(
                        event.target.value
                      )
                    }
                    className={inputClass}
                  />
                </label>

                <p className="mt-2 text-xs text-gray-400">
                  Changing the base price updates
                  every seat category. You can then
                  customize each price.
                </p>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  {CATEGORIES.map((category) => (
                    <label
                      key={category.name}
                      className="text-xs"
                    >
                      {category.name} (rows{" "}
                      {category.rows.join(", ")})
                      <input
                        type="number"
                        required
                        min="0.5"
                        step="0.01"
                        value={
                          form.seatPrices[
                            category.name
                          ]
                        }
                        onChange={(event) =>
                          updateSeatPrice(
                            category.name,
                            event.target.value
                          )
                        }
                        className={inputClass}
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* SPECIAL FORMATS */}

              <fieldset className="rounded-xl border border-white/10 p-3">
                <legend className="px-1 text-sm">
                  Special Features (Optional)
                </legend>

                <div className="flex flex-wrap gap-3">
                  {SPECIAL_FORMATS.map((feature) => (
                    <label
                      key={feature}
                      className="flex items-center gap-2 text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={form.specialFormats.includes(
                          feature
                        )}
                        onChange={(event) =>
                          toggleSpecialFormat(
                            feature,
                            event.target.checked
                          )
                        }
                      />

                      {feature}
                    </label>
                  ))}
                </div>
              </fieldset>

              {/* SHOW DATE AND TIME */}

              <div>
                <label className="flex items-center gap-2 text-sm">
                  <CalendarDays size={15} />
                  Show Date and Time (IST)
                </label>

                <div className="mt-1 flex flex-wrap gap-2">
                  <input
                    type="datetime-local"
                    min={getMinISTDateTime()}
                    value={form.dateTime}
                    onChange={(event) =>
                      updateForm(
                        "dateTime",
                        event.target.value
                      )
                    }
                    className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/30 p-2.5 text-sm"
                  />

                  <button
                    type="button"
                    onClick={addTime}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm"
                  >
                    Add Time
                  </button>
                </div>
              </div>

              {/* SELECTED SHOWTIMES */}

              {form.showtimes.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {form.showtimes.map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() =>
                        removeTime(value)
                      }
                      className="rounded-lg border border-blue-500/40 bg-blue-500/10 px-3 py-2 text-xs"
                    >
                      {value.replace("T", " ")}

                      <X
                        size={12}
                        className="ml-1 inline"
                      />
                    </button>
                  ))}
                </div>
              )}

              <p className="text-xs text-gray-400">
                {form.showtimes.length} showtime(s)
                selected. All times are interpreted
                as India Standard Time.
              </p>

              {/* SUBMIT */}

              <div className="flex justify-end gap-3 border-t border-white/10 pt-4">
                <button
                  type="button"
                  disabled={savingShow}
                  onClick={closeQuickAdd}
                  className="rounded-lg border border-white/20 px-4 py-2 text-sm disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={savingShow}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  {savingShow && (
                    <LoaderCircle
                      size={16}
                      className="animate-spin"
                    />
                  )}

                  {savingShow
                    ? "Saving Movie & Shows..."
                    : "Add Movie & Shows"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PERMANENT DELETE MODAL */}

      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-movie-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-red-500/30 bg-[#17171b] p-6 shadow-2xl"
          >
            <div className="mb-3 flex items-center gap-2">
              <AlertTriangle className="text-red-400" />

              <h2
                id="delete-movie-title"
                className="text-xl font-bold"
              >
                Permanently Delete Movie?
              </h2>
            </div>

            <p className="text-sm leading-6 text-gray-300">
              Delete{" "}
              <strong>
                {deleteTarget.title}
              </strong>{" "}
              from the database? Movies with
              upcoming shows cannot be deleted,
              and booking history must be preserved.
            </p>

            {deleteError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200"
              >
                <strong>
                  {deleteConflict
                    ? "Deletion Blocked (409 Conflict)"
                    : "Deletion Failed"}
                </strong>

                <p className="mt-2">
                  {deleteError}
                </p>

                {deleteConflict && (
                  <p className="mt-2">
                    Hide this movie instead to
                    preserve its shows and bookings.
                  </p>
                )}
              </div>
            )}

            <label
              htmlFor="confirm-movie-delete"
              className="mt-5 block text-sm"
            >
              Type <strong>DELETE</strong> to
              confirm
            </label>

            <input
              id="confirm-movie-delete"
              value={deleteConfirmation}
              disabled={deleteConflict}
              onChange={(event) =>
                setDeleteConfirmation(
                  event.target.value
                )
              }
              autoComplete="off"
              placeholder="DELETE"
              className="mt-2 w-full rounded-lg border border-white/20 bg-black/30 p-3 outline-none disabled:opacity-50"
            />

            <div className="mt-5 flex flex-wrap justify-end gap-3">
              {deleteConflict &&
                deleteTarget.isListed !==
                  false && (
                  <button
                    type="button"
                    onClick={() =>
                      hideMovie(
                        deleteTarget,
                        true
                      )
                    }
                    disabled={Boolean(actionMovie)}
                    className="rounded-lg bg-orange-600 px-4 py-2 text-sm disabled:opacity-50"
                  >
                    Hide Movie Instead
                  </button>
                )}

              <button
                type="button"
                onClick={closeDelete}
                disabled={Boolean(actionMovie)}
                className="rounded-lg border border-white/20 px-4 py-2 text-sm disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={deleteMovie}
                disabled={
                  deleteConfirmation !==
                    "DELETE" ||
                  Boolean(actionMovie) ||
                  deleteConflict
                }
                className="rounded-lg bg-red-700 px-4 py-2 text-sm disabled:opacity-40"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ManageMovies;

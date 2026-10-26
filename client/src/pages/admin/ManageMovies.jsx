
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
  ThumbsUp,
  Star,
  AlertTriangle,
} from "lucide-react";
import { useAppContext } from "../../context/AppContext";

const ManageMovies = () => {
  const { getToken, image_base_url } = useAppContext();

  const [savedMovies, setSavedMovies] = useState([]);
  const [discoverMovies, setDiscoverMovies] = useState([]);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("saved");

  const [loading, setLoading] = useState(true);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [actionMovie, setActionMovie] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteConflict, setDeleteConflict] = useState(false);

  const baseURL = import.meta.env.VITE_BASE_URL || "";

  // ==========================================
  // AUTHENTICATION
  // ==========================================

  const getAuthConfig = async () => {
    const token = await getToken();

    if (!token) {
      throw new Error("Please log in as an administrator.");
    }

    return {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    };
  };

  const getErrorMessage = (error) =>
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    "Something went wrong. Please try again.";

  // ==========================================
  // DELETE DIALOG HELPERS
  // ==========================================

  const closeDeleteDialog = () => {
    setDeleteTarget(null);
    setDeleteConfirmation("");
    setDeleteError("");
    setDeleteConflict(false);
  };

  const openDeleteDialog = (movie) => {
    setDeleteTarget(movie);
    setDeleteConfirmation("");
    setDeleteError("");
    setDeleteConflict(false);
  };

  // ==========================================
  // FETCH SAVED MOVIES
  // ==========================================

  const fetchSavedMovies = async (showLoader = true) => {
    if (showLoader) setLoading(true);

    try {
      const config = await getAuthConfig();

      const { data } = await axios.get(
        `${baseURL}/api/admin/movies`,
        config
      );

      if (!data.success) {
        throw new Error(
          data.message || "Could not load saved movies"
        );
      }

      setSavedMovies(data.movies || []);
    } catch (error) {
      console.error("Fetch saved movies error:", error);
      toast.error(getErrorMessage(error));
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  // ==========================================
  // FETCH DISCOVER MOVIES
  // ==========================================

  const fetchDiscoverMovies = async () => {
    setDiscoverLoading(true);

    try {
      const { data } = await axios.get(
        `${baseURL}/api/show/now-playing`
      );

      if (!data.success) {
        throw new Error(
          data.message || "Could not load available movies"
        );
      }

      setDiscoverMovies(data.movies || []);
    } catch (error) {
      console.error("Fetch discover movies error:", error);
      toast.error(getErrorMessage(error));
    } finally {
      setDiscoverLoading(false);
    }
  };

  useEffect(() => {
    fetchSavedMovies();
    fetchDiscoverMovies();

    // Initial load only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshMovies = async () => {
    setRefreshing(true);

    try {
      await Promise.all([
        fetchSavedMovies(false),
        fetchDiscoverMovies(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  // ==========================================
  // ADD OR RESTORE MOVIE
  // ==========================================

  const addMovie = async (movie) => {
    const movieId = movie?._id ?? movie?.id;

    if (!movieId) {
      toast.error("This movie does not have a valid ID.");
      return;
    }

    setActionMovie(String(movieId));

    try {
      const config = await getAuthConfig();

      const { data } = await axios.post(
        `${baseURL}/api/admin/movies`,
        { movieId: String(movieId) },
        config
      );

      if (!data.success) {
        throw new Error(
          data.message || "Could not add movie"
        );
      }

      toast.success(
        data.message || "Movie added successfully"
      );

      await fetchSavedMovies(false);
      setActiveTab("saved");
    } catch (error) {
      console.error("Add movie error:", error);
      toast.error(getErrorMessage(error));
    } finally {
      setActionMovie("");
    }
  };

  // ==========================================
  // HIDE MOVIE
  // ==========================================

  const hideMovie = async (
    movie,
    skipConfirmation = false
  ) => {
    const movieId = String(movie._id ?? movie.id);

    if (
      !skipConfirmation &&
      !window.confirm(
        `Hide "${movie.title}" from the movie listings?`
      )
    ) {
      return;
    }

    setActionMovie(movieId);

    try {
      const config = await getAuthConfig();

      const { data } = await axios.patch(
        `${baseURL}/api/admin/movies/${encodeURIComponent(
          movieId
        )}/remove`,
        {},
        config
      );

      if (!data.success) {
        throw new Error(
          data.message || "Could not hide movie"
        );
      }

      toast.success(
        data.message || "Movie hidden successfully"
      );

      await fetchSavedMovies(false);

      if (skipConfirmation) {
        closeDeleteDialog();
      }
    } catch (error) {
      console.error("Hide movie error:", error);

      const message = getErrorMessage(error);

      if (skipConfirmation) {
        setDeleteError(message);
      } else {
        toast.error(message);
      }
    } finally {
      setActionMovie("");
    }
  };

  // ==========================================
  // PERMANENTLY DELETE MOVIE
  // ==========================================

  const deleteMovie = async () => {
    if (
      !deleteTarget ||
      deleteConfirmation !== "DELETE" ||
      deleteConflict ||
      actionMovie
    ) {
      return;
    }

    const movieId = String(
      deleteTarget._id ?? deleteTarget.id
    );

    setDeleteError("");
    setDeleteConflict(false);
    setActionMovie(movieId);

    try {
      const config = await getAuthConfig();

      const { data } = await axios.delete(
        `${baseURL}/api/admin/movies/${encodeURIComponent(
          movieId
        )}/permanent`,
        config
      );

      if (!data.success) {
        throw new Error(
          data.message || "Could not delete movie"
        );
      }

      toast.success(
        data.message ||
          (data.archived
            ? "Movie archived to preserve booking history"
            : "Movie permanently deleted")
      );

      closeDeleteDialog();
      await fetchSavedMovies(false);
    } catch (error) {
      console.error("Delete movie error:", error);

      const message = getErrorMessage(error);

      const isConflict =
        error?.response?.status === 409 ||
        error?.response?.data?.reason ===
          "ACTIVE_SHOWS";

      setDeleteError(message);
      setDeleteConflict(isConflict);

      // Do not show a duplicate error toast.
      // The dialog already displays the error.
    } finally {
      setActionMovie("");
    }
  };

  // ==========================================
  // MOVIE HELPERS
  // ==========================================

  const getMovieId = (movie) =>
    String(movie?._id ?? movie?.id ?? "");

  const getPoster = (movie) => {
    const poster =
      movie.poster_path ||
      movie.posterPath ||
      movie.posterUrl;

    if (!poster) return "";

    if (/^https?:\/\//i.test(poster)) {
      return poster;
    }

    const base =
      image_base_url ||
      "https://image.tmdb.org/t/p/w500";

    return `${base.replace(/\/$/, "")}/${String(
      poster
    ).replace(/^\/+/, "")}`;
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

  const formatRating = (rating) => {
    const value = Number(rating);

    return Number.isFinite(value)
      ? value.toFixed(1)
      : "N/A";
  };

  const formatCount = (count) => {
    if (count == null) return "Unavailable";

    const value = Number(count);

    if (!Number.isFinite(value) || value < 0) {
      return "Unavailable";
    }

    if (value >= 1000000) {
      return `${(value / 1000000)
        .toFixed(1)
        .replace(/\.0$/, "")}M+`;
    }

    if (value >= 1000) {
      return `${(value / 1000)
        .toFixed(1)
        .replace(/\.0$/, "")}K+`;
    }

    return String(Math.floor(value));
  };

  // ==========================================
  // MOVIE COUNTS
  // ==========================================

  const savedIds = useMemo(
    () => new Set(savedMovies.map(getMovieId)),
    [savedMovies]
  );

  const listedCount = savedMovies.filter(
    (movie) => movie.isListed !== false
  ).length;

  const hiddenCount = savedMovies.filter(
    (movie) => movie.isListed === false
  ).length;

  const availableToAdd = discoverMovies.filter(
    (movie) => !savedIds.has(getMovieId(movie))
  ).length;

  // ==========================================
  // FILTER MOVIES
  // ==========================================

  const filteredMovies = useMemo(() => {
    const source =
      activeTab === "discover"
        ? discoverMovies
        : savedMovies;

    const query = search.trim().toLowerCase();

    return source.filter((movie) => {
      const matchesSearch =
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

      if (!matchesSearch) return false;

      if (activeTab === "saved") {
        return movie.isListed !== false;
      }

      if (activeTab === "hidden") {
        return movie.isListed === false;
      }

      return true;
    });
  }, [
    activeTab,
    savedMovies,
    discoverMovies,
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

  // ==========================================
  // PAGE UI
  // ==========================================

  return (
    <div className="min-h-screen bg-[#09090b] px-4 py-6 text-white sm:px-8 lg:px-10">
      <div className="mx-auto max-w-7xl">

        {/* HEADER */}

        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm text-gray-400">
              <Clapperboard size={17} />
              <span>Admin Dashboard</span>
              <span>/</span>
              <span className="text-white">
                Manage Movies
              </span>
            </div>

            <h1 className="text-3xl font-bold sm:text-4xl">
              Manage Movies
            </h1>

            <p className="mt-2 text-sm text-gray-400">
              Add movies to your catalogue and
              manage movie visibility.
            </p>
          </div>

          <button
            type="button"
            onClick={refreshMovies}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm transition hover:bg-white/10 disabled:opacity-50"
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
              description:
                "Available in the catalogue",
              Icon: Film,
              color: "text-blue-400",
            },
            {
              title: "Hidden Movies",
              count: hiddenCount,
              description:
                "Hidden without permanent deletion",
              Icon: EyeOff,
              color: "text-orange-400",
            },
            {
              title: "Available to Add",
              count: availableToAdd,
              description:
                "Movies from the discovery feed",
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

              <p className="mt-1 text-xs text-gray-500">
                {stat.description}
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
                className={`rounded-lg px-4 py-2.5 text-sm transition ${
                  activeTab === tab.id
                    ? "bg-blue-600 text-white"
                    : "border border-white/10 bg-white/[0.03] text-gray-400 hover:bg-white/10 hover:text-white"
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
              className="shrink-0 text-gray-400"
            />

            <input
              type="text"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              placeholder="Search movies..."
              className="w-full bg-transparent text-sm text-white outline-none placeholder:text-gray-500"
            />
          </div>
        </div>

        {/* LOADING AND EMPTY STATES */}

        {(loading && activeTab !== "discover") ||
        (activeTab === "discover" &&
          discoverLoading) ? (
          <div className="flex min-h-64 items-center justify-center gap-3 text-gray-400">
            <LoaderCircle
              className="animate-spin"
              size={24}
            />
            Loading movies...
          </div>
        ) : filteredMovies.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-xl border border-dashed border-white/15 px-4 text-center">
            <Film
              size={42}
              className="mb-4 text-gray-600"
            />

            <h2 className="text-lg font-semibold">
              No movies found
            </h2>

            <p className="mt-2 text-sm text-gray-500">
              {activeTab === "discover"
                ? "No movies available from the discovery feed."
                : "No movies match your search or selected tab."}
            </p>
          </div>
        ) : (
          /* MOVIE GRID */

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {filteredMovies.map((movie) => {
              const movieId = getMovieId(movie);
              const saved = savedIds.has(movieId);
              const hidden =
                movie.isListed === false;
              const busy =
                actionMovie === movieId;
              const poster = getPoster(movie);

              return (
                <article
                  key={movieId}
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
                        <div className="flex h-full flex-col items-center justify-center gap-2 text-gray-600">
                          <Film size={28} />
                          <span className="text-xs">
                            No poster
                          </span>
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

                      <h2 className="mt-2 line-clamp-2 text-base font-semibold">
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

                      <p className="mt-2 text-sm text-yellow-400">
                        ★{" "}
                        {formatRating(
                          movie.vote_average ??
                            movie.voteAverage
                        )}
                        <span className="ml-1 text-xs text-gray-500">
                          / 10
                        </span>
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span
                          className="inline-flex items-center gap-1 text-green-400"
                          title="Demo likes, not real user likes"
                        >
                          <ThumbsUp size={14} />
                          1K+ likes
                          <span className="text-gray-500">
                            (demo)
                          </span>
                        </span>

                        <span className="inline-flex items-center gap-1 text-rose-400">
                          <Star size={14} />
                          {formatRating(
                            movie.vote_average ??
                              movie.voteAverage
                          )}
                        </span>

                        <span className="text-gray-400">
                          {formatCount(
                            movie.vote_count ??
                              movie.voteCount
                          )}{" "}
                          votes
                        </span>
                      </div>

                      {movie.original_language && (
                        <p className="mt-2 text-xs uppercase text-gray-500">
                          Language:{" "}
                          {movie.original_language}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* MOVIE ACTIONS */}

                  <div className="border-t border-white/10 p-3">
                    {activeTab === "delete" ? (
                      <button
                        type="button"
                        onClick={() =>
                          openDeleteDialog(movie)
                        }
                        disabled={Boolean(actionMovie)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2.5 text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                      >
                        <Trash2 size={16} />
                        Delete Permanently
                      </button>
                    ) : activeTab === "discover" ? (
                      saved ? (
                        <button
                          type="button"
                          disabled
                          className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/5 px-3 py-2.5 text-sm text-gray-400"
                        >
                          <Film size={16} />
                          Already in catalogue
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            addMovie(movie)
                          }
                          disabled={Boolean(actionMovie)}
                          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2.5 text-sm font-medium hover:bg-blue-500 disabled:opacity-50"
                        >
                          {busy ? (
                            <LoaderCircle
                              size={17}
                              className="animate-spin"
                            />
                          ) : (
                            <Plus size={17} />
                          )}
                          Add Movie
                        </button>
                      )
                    ) : hidden ? (
                      <button
                        type="button"
                        onClick={() =>
                          addMovie(movie)
                        }
                        disabled={Boolean(actionMovie)}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600/15 px-3 py-2.5 text-sm font-medium text-green-300 hover:bg-green-600/25 disabled:opacity-50"
                      >
                        {busy ? (
                          <LoaderCircle
                            size={17}
                            className="animate-spin"
                          />
                        ) : (
                          <Eye size={17} />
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
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-500/10 px-3 py-2.5 text-sm font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                      >
                        {busy ? (
                          <LoaderCircle
                            size={17}
                            className="animate-spin"
                          />
                        ) : (
                          <EyeOff size={17} />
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

        {/* ==========================================
            PERMANENT DELETE DIALOG
        ========================================== */}

        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-movie-title"
              className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-red-500/30 bg-[#17171b] p-6 shadow-2xl"
            >
              <div className="mb-3 flex items-center gap-2">
                <AlertTriangle
                  size={22}
                  className="shrink-0 text-red-400"
                />

                <h2
                  id="delete-movie-title"
                  className="text-xl font-bold"
                >
                  Permanently delete movie?
                </h2>
              </div>

              <p className="text-sm leading-6 text-gray-300">
                Delete{" "}
                <strong>
                  {deleteTarget.title}
                </strong>{" "}
                from the database? This cannot be
                undone. Movies with upcoming shows
                cannot be deleted. Movies with booking
                history are preserved.
              </p>

              {/* 409 CONFLICT MESSAGE */}

              {deleteError && (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200"
                >
                  <p className="flex items-center gap-2 font-semibold">
                    <AlertTriangle size={16} />

                    {deleteConflict
                      ? "Deletion blocked (409 Conflict)"
                      : "Deletion failed"}
                  </p>

                  <p className="mt-2 leading-6">
                    {deleteError}
                  </p>

                  {deleteConflict && (
                    <p className="mt-3 text-xs text-gray-300">
                      This movie still has scheduled
                      shows. You can hide it without
                      deleting its shows or booking
                      history.
                    </p>
                  )}
                </div>
              )}

              {/* CONFIRMATION INPUT */}

              <label
                htmlFor="confirm-movie-delete"
                className="mt-5 block text-sm text-gray-300"
              >
                Type <strong>DELETE</strong> to confirm
              </label>

              <input
                id="confirm-movie-delete"
                type="text"
                autoComplete="off"
                value={deleteConfirmation}
                onChange={(event) =>
                  setDeleteConfirmation(
                    event.target.value
                  )
                }
                disabled={deleteConflict}
                placeholder={
                  deleteConflict
                    ? "Deletion blocked"
                    : "DELETE"
                }
                className="mt-2 w-full rounded-lg border border-white/20 bg-black/30 p-3 text-white outline-none focus:border-red-400 disabled:cursor-not-allowed disabled:opacity-50"
              />

              {/* DIALOG BUTTONS */}

              <div className="mt-5 flex flex-wrap justify-end gap-3">
                {deleteConflict &&
                  deleteTarget.isListed !== false && (
                    <button
                      type="button"
                      onClick={() =>
                        hideMovie(
                          deleteTarget,
                          true
                        )
                      }
                      disabled={Boolean(actionMovie)}
                      className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-orange-700 disabled:opacity-50"
                    >
                      {actionMovie
                        ? "Hiding..."
                        : "Hide Movie Instead"}
                    </button>
                  )}

                <button
                  type="button"
                  onClick={closeDeleteDialog}
                  disabled={Boolean(actionMovie)}
                  className="rounded-lg border border-white/20 px-4 py-2 text-sm transition hover:bg-white/10 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={deleteMovie}
                  disabled={
                    deleteConfirmation !== "DELETE" ||
                    Boolean(actionMovie) ||
                    deleteConflict
                  }
                  className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {actionMovie
                    ? "Processing..."
                    : deleteConflict
                      ? "Deletion Blocked"
                      : "Delete Permanently"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* FOOTER NOTE */}

        <p className="mt-6 text-xs text-gray-500">
          Hiding a movie preserves its database record,
          scheduled shows, and booking history.
          Customer-facing APIs must exclude hidden
          movies.
        </p>
      </div>
    </div>
  );
};

export default ManageMovies;

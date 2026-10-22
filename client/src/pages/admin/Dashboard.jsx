import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChartLineIcon,
  CircleDollarSignIcon,
  PlayCircleIcon,
  StarIcon,
  UsersIcon,
  RefreshCw,
} from "lucide-react";
import Loading from "../../components/Loading";
import Title from "../../components/admin/Title";
import BlurCircle from "../../components/BlurCircle";
import { dateFormat } from "../../lib/dateFormat";
import { useAppContext } from "../../context/AppContext";
import toast from "react-hot-toast";

const formatCurrency = (amount) =>
  `₹${(Number(amount) || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;

const formatRating = (rating) => {
  const value = Number(rating);
  return rating != null && Number.isFinite(value) ? value.toFixed(1) : "N/A";
};

const Dashboard = () => {
  const { axios, getToken, user, image_base_url } = useAppContext();
  const [dashboardData, setDashboardData] = useState({
    totalBookings: 0,
    totalRevenue: 0,
    activeShows: [],
    totalUser: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const uniqueActiveShows = useMemo(() => {
    const movies = new Map();
    const now = Date.now();

    for (const show of dashboardData.activeShows || []) {
      if (!show?.movie || typeof show.movie !== "object") continue;
      const showTime = new Date(show.showDateTime).getTime();
      if (!Number.isFinite(showTime) || showTime < now) continue;

      const movieId = show.movie._id ?? show.movie.tmdbId ?? show.movie.id;
      if (movieId == null) continue;

      const key = String(movieId);
      const previous = movies.get(key);
      if (!previous || showTime < new Date(previous.showDateTime).getTime()) {
        movies.set(key, show);
      }
    }

    return Array.from(movies.values()).sort(
      (a, b) => new Date(a.showDateTime) - new Date(b.showDateTime)
    );
  }, [dashboardData.activeShows]);

  const dashboardCards = [
    {
      title: "Total Bookings",
      value: dashboardData.totalBookings ?? 0,
      icon: ChartLineIcon,
    },
    {
      title: "Total Revenue",
      value: formatCurrency(dashboardData.totalRevenue),
      icon: CircleDollarSignIcon,
    },
    {
      title: "Active Shows",
      value: dashboardData.activeShows.length,
      icon: PlayCircleIcon,
    },
    {
      title: "Total Users",
      value: dashboardData.totalUser ?? 0,
      icon: UsersIcon,
    },
  ];

  const fetchDashboardData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const token = await getToken();
        if (!token) throw new Error("Please sign in as an admin.");

        const { data } = await axios.get("/api/admin/dashboard", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!data.success) {
          throw new Error(data.message || "Unable to load dashboard.");
        }

        const result = data.dashboardData || {};
        setDashboardData({
          totalBookings: result.totalBookings ?? 0,
          totalRevenue: result.totalRevenue ?? 0,
          activeShows: Array.isArray(result.activeShows) ? result.activeShows : [],
          totalUser: result.totalUser ?? 0,
        });
      } catch (error) {
        console.error("Dashboard fetch error:", error.response?.data || error);
        toast.error(
          error.response?.data?.message ||
            error.message ||
            "Unable to load dashboard."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [axios, getToken]
  );

  useEffect(() => {
    if (user) fetchDashboardData();
    else setLoading(false);
  }, [user?.id, fetchDashboardData]);

  const getPosterUrl = (movie) => {
    const poster = movie?.poster_path || movie?.posterPath || "";
    if (!poster) return "/placeholder.png";
    if (/^https?:\/\//i.test(poster)) return poster;
    const base = (image_base_url || "https://image.tmdb.org/t/p/w500").replace(/\/+$/, "");
    return `${base}/${String(poster).replace(/^\/+/, "")}`;
  };

  if (loading) return <Loading />;

  return (
    <>
      <Title text1="Admin" text2="Dashboard" />

      <div className="relative mt-6">
        <BlurCircle top="-100px" left="0" />
        <div className="relative z-10 grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {dashboardCards.map((card) => (
            <div
              key={card.title}
              className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/10 px-4 py-4"
            >
              <div className="min-w-0">
                <h3 className="text-xs text-gray-300 sm:text-sm">{card.title}</h3>
                <p className="mt-1 truncate text-lg font-semibold text-white sm:text-xl">
                  {card.value}
                </p>
              </div>
              <card.icon className="h-5 w-5 shrink-0 text-primary sm:h-6 sm:w-6" />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Active Movies</h2>
          <p className="mt-1 text-xs text-gray-400">
            {uniqueActiveShows.length} unique movies across {dashboardData.activeShows.length} scheduled shows
          </p>
        </div>
        <button
          type="button"
          onClick={() => fetchDashboardData(true)}
          disabled={refreshing}
          className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-gray-300 transition hover:bg-white/10 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {uniqueActiveShows.length ? (
        <div className="relative mt-5">
          <BlurCircle top="100px" left="-10%" />
          <div className="relative z-10 grid grid-cols-2 items-start gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {uniqueActiveShows.map((show) => {
              const movie = show.movie;
              const movieId = movie._id ?? movie.tmdbId ?? movie.id;
              return (
                <article
                  key={String(movieId)}
                  className="group flex min-w-0 w-full flex-col overflow-hidden rounded-xl transition duration-300 hover:-translate-y-1"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-gray-900">
                    <img
                      src={getPosterUrl(movie)}
                      alt={movie.title || "Movie poster"}
                      loading="lazy"
                      onError={(event) => {
                        const img = event.currentTarget;
                        if (!img.dataset.fallbackApplied) {
                          img.dataset.fallbackApplied = "true";
                          img.src = "/placeholder.png";
                        }
                      }}
                      className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex flex-1 flex-col px-1 py-3">
                    <h3 className="truncate text-sm font-semibold text-white" title={movie.title}>
                      {movie.title || "Untitled Movie"}
                    </h3>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">
                        {formatCurrency(show.showPrice)}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-gray-300">
                        <StarIcon className="h-3.5 w-3.5 fill-primary text-primary" />
                        {formatRating(movie.vote_average)}
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-1 text-[11px] text-gray-400">
                      {dateFormat(show.showDateTime)}
                    </p>
                    <p className="mt-1 truncate text-[11px] text-gray-500">
                      {show.city || "City not specified"}
                      {show.language ? ` · ${show.language}` : ""}
                      {show.format ? ` · ${show.format}` : ""}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] px-6 py-12 text-center">
          <PlayCircleIcon className="mx-auto mb-3 h-10 w-10 text-gray-500" />
          <h3 className="text-base font-semibold">No active movies</h3>
          <p className="mt-2 text-sm text-gray-400">
            Add upcoming shows from the admin panel to display movies here.
          </p>
        </div>
      )}
    </>
  );
};

export default Dashboard;

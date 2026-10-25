
import React, { useEffect, useState } from "react";
import { CalendarDays, Film } from "lucide-react";
import { useNavigate } from "react-router-dom";

const API_BASE = (
  import.meta.env.VITE_BASE_URL || ""
).replace(/\/+$/, "");

const getPoster = (path) => {
  if (!path) return null;

  if (/^https?:\/\//i.test(path)) return path;

  return `https://image.tmdb.org/t/p/w500/${String(path).replace(/^\/+/, "")}`;
};

const UpcomingBollywoodSection = () => {
  const navigate = useNavigate();

  const [movies, setMovies] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const loadMovies = async () => {
      try {
        const response = await fetch(
          `${API_BASE}/api/show/upcoming`
        );

        if (!response.ok) {
          throw new Error("Unable to fetch upcoming movies");
        }

        const data = await response.json();

        if (!active) return;

        const upcoming = Array.isArray(data.movies)
          ? data.movies
          : [];

        const hindiMovies = upcoming.filter(
          (movie) => movie.original_language === "hi"
        );

        setMovies(hindiMovies.slice(0, 8));
      } catch (error) {
        console.error(
          "Upcoming Bollywood movies error:",
          error
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    loadMovies();

    return () => {
      active = false;
    };
  }, []);

  if (!loading && movies.length === 0) {
    return null;
  }

  return (
    <section className="bg-[#09090b] px-5 py-14 text-white sm:px-8 md:px-16 lg:px-24 xl:px-36">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold sm:text-3xl">
            Upcoming{" "}
            <span className="text-[#f84565]">
              Bollywood Movies
            </span>
          </h2>

          <p className="mt-2 text-sm text-gray-400">
            Discover upcoming Hindi movies.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            navigate("/releases");
            window.scrollTo(0, 0);
          }}
          className="text-sm font-semibold text-[#f84565] transition hover:text-white"
        >
          View All
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="aspect-[2/3] animate-pulse rounded-xl bg-white/10"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
          {movies.map((movie) => (
            <article
              key={movie.id}
              className="overflow-hidden rounded-xl border border-white/10 bg-[#15151d]"
            >
              <div className="relative aspect-[2/3] overflow-hidden">
                {getPoster(movie.poster_path) ? (
                  <img
                    src={getPoster(movie.poster_path)}
                    alt={movie.title}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-gray-400">
                    <Film size={32} />
                  </div>
                )}

                <span className="absolute left-3 top-3 rounded-full bg-[#f84565] px-3 py-1.5 text-xs font-semibold text-white">
                  Coming Soon
                </span>
              </div>

              <div className="p-4">
                <h3 className="truncate text-base font-semibold">
                  {movie.title}
                </h3>

                <p className="mt-2 flex items-center gap-2 text-xs text-gray-400">
                  <CalendarDays size={14} />
                  {movie.release_date || "Date TBA"}
                </p>

                <p className="mt-3 text-xs text-[#f84565]">
                  Booking opens when shows are added
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};

export default UpcomingBollywoodSection;

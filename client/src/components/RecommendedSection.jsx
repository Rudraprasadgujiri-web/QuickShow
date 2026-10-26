
import React, { useEffect, useState } from "react";
import {
  Sparkles,
  Film,
  RefreshCw,
  ArrowRight,
} from "lucide-react";
import { useAuth } from "@clerk/clerk-react";
import { useNavigate } from "react-router-dom";
import { useAppContext } from "../context/AppContext";
import MovieCard from "./MovieCard";

// Maximum recommendations on the homepage
const MAX_RECOMMENDED_MOVIES = 5;

const RecommendedSection = () => {
  const navigate = useNavigate();

  const { axios, selectedLocation, user } = useAppContext();
  const { getToken, isLoaded } = useAuth();

  const city = selectedLocation?.city || "Mumbai";
  const userId = user?.id;

  const [movies, setMovies] = useState([]);
  const [personalized, setPersonalized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  // ==========================================
  // FETCH RECOMMENDED MOVIES
  // ==========================================

  useEffect(() => {
    if (!isLoaded) return;

    let cancelled = false;

    const fetchRecommendations = async () => {
      setLoading(true);
      setError("");

      try {
        // Get Clerk token for logged-in users.
        const token = userId ? await getToken() : null;

        // Fetch recommendations for selected city.
        const { data } = await axios.get(
          "/api/recommendations",
          {
            params: { city },
            ...(token
              ? {
                  headers: {
                    Authorization: `Bearer ${token}`,
                  },
                }
              : {}),
          }
        );

        if (cancelled) return;

        if (!data?.success) {
          throw new Error(
            data?.message ||
              "Unable to load recommendations"
          );
        }

        const recommendations = Array.isArray(data.movies)
          ? data.movies
          : [];

        // Remove duplicate movies while preserving
        // their original recommendation order.
        const seenIds = new Set();

        const uniqueMovies = recommendations.filter(
          (movie, index) => {
            if (!movie || typeof movie !== "object") {
              return false;
            }

            const movieData =
              movie.movie &&
              typeof movie.movie === "object"
                ? movie.movie
                : movie;

            const id =
              movieData._id ??
              movieData.id ??
              movieData.tmdbId ??
              movieData.movieId;

            // Keep entries without an ID instead of
            // accidentally grouping them together.
            if (id == null) return true;

            const key = String(id);

            if (seenIds.has(key)) {
              return false;
            }

            seenIds.add(key);
            return true;
          }
        );

        // IMPORTANT:
        // Show only 5 movies on the homepage.
        setMovies(
          uniqueMovies.slice(0, MAX_RECOMMENDED_MOVIES)
        );

        setPersonalized(Boolean(data.personalized));
      } catch (err) {
        if (cancelled) return;

        console.error(
          "Recommendation request failed:",
          err
        );

        setMovies([]);
        setPersonalized(false);

        setError(
          "Recommendations are unavailable right now."
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void fetchRecommendations();

    return () => {
      cancelled = true;
    };
  }, [
    axios,
    city,
    getToken,
    isLoaded,
    userId,
    retryCount,
  ]);

  // ==========================================
  // NAVIGATION
  // ==========================================

  const handleViewAll = () => {
    navigate("/movies");
    window.scrollTo(0, 0);
  };

  // ==========================================
  // COMPONENT UI
  // ==========================================

  return (
    <section
      id="recommended"
      aria-labelledby="recommended-heading"
      className="
        relative z-0 w-full
        bg-[#09090b]
        px-5 pb-14 pt-24
        sm:px-8 sm:pb-16 sm:pt-28
        md:px-16
        lg:px-24
        xl:px-36
      "
    >
      <div className="mx-auto w-full max-w-[1600px]">

        {/* ==================================
            SECTION HEADING
        ================================== */}

        <div
          className="
            mb-7 flex flex-wrap
            items-end justify-between gap-4
            sm:mb-9
          "
        >
          <div className="min-w-0">

            <div className="mb-2 flex items-center gap-3">

              <div
                className="
                  flex h-10 w-10 shrink-0
                  items-center justify-center
                  rounded-xl
                  border border-[#f43f68]/20
                  bg-[#f43f68]/10
                  text-[#f43f68]
                "
              >
                <Sparkles
                  size={20}
                  aria-hidden="true"
                />
              </div>

              <h2
                id="recommended-heading"
                className="
                  text-xl font-bold
                  tracking-tight text-white
                  sm:text-2xl
                  lg:text-[27px]
                "
              >
                Recommended For You
              </h2>

            </div>

            <p
              className="
                pl-0.5 text-xs
                text-slate-400
                sm:text-sm
              "
            >
              {personalized
                ? `Based on your favorites · ${city}`
                : `Popular picks showing in ${city}`}
            </p>

          </div>

          {!loading && !error && movies.length > 0 && (
            <span
              className="
                rounded-full
                border border-white/10
                bg-white/[0.04]
                px-3 py-1.5
                text-xs font-medium
                text-slate-300
              "
            >
              {movies.length}{" "}
              {movies.length === 1
                ? "Movie"
                : "Movies"}
            </span>
          )}

        </div>

        {/* ==================================
            LOADING SKELETON
        ================================== */}

        {loading ? (
          <div
            role="status"
            aria-label="Loading recommended movies"
            className="
              grid grid-cols-2
              gap-x-3 gap-y-7
              sm:grid-cols-3 sm:gap-x-4
              lg:grid-cols-4
              xl:grid-cols-5
            "
          >
            {Array.from({
              length: MAX_RECOMMENDED_MOVIES,
            }).map((_, index) => (
              <div
                key={index}
                className="animate-pulse"
              >
                <div
                  className="
                    aspect-[2/3] w-full
                    rounded-2xl
                    bg-white/[0.08]
                  "
                />

                <div
                  className="
                    mt-3 h-4 w-3/4
                    rounded bg-white/10
                  "
                />

                <div
                  className="
                    mt-2 h-3 w-1/2
                    rounded bg-white/[0.06]
                  "
                />

                <div
                  className="
                    mt-4 h-9 w-full
                    rounded-xl bg-white/10
                  "
                />
              </div>
            ))}
          </div>
        ) : error ? (

          /* ==================================
              ERROR STATE
          ================================== */

          <div
            role="status"
            className="
              flex flex-col items-center
              justify-center rounded-2xl
              border border-white/10
              bg-white/[0.03]
              px-6 py-12 text-center
            "
          >
            <Film
              size={32}
              className="mb-3 text-slate-500"
            />

            <p className="text-sm text-slate-300">
              {error}
            </p>

            <button
              type="button"
              onClick={() =>
                setRetryCount(
                  (count) => count + 1
                )
              }
              className="
                mt-5 inline-flex
                items-center gap-2
                rounded-full
                bg-[#f43f68]
                px-5 py-2.5
                text-sm font-semibold
                text-white
                transition-colors
                hover:bg-[#e7335d]
              "
            >
              <RefreshCw size={15} />
              Try Again
            </button>
          </div>
        ) : movies.length === 0 ? (

          /* ==================================
              EMPTY STATE
          ================================== */

          <div
            className="
              flex flex-col items-center
              rounded-2xl
              border border-white/10
              bg-white/[0.03]
              px-6 py-12 text-center
            "
          >
            <Film
              size={34}
              className="mb-4 text-slate-500"
            />

            <h3
              className="
                text-base font-semibold
                text-white
              "
            >
              No Recommendations Yet
            </h3>

            <p
              className="
                mt-2 max-w-md
                text-sm leading-6
                text-slate-400
              "
            >
              No upcoming movies are available for
              recommendations in {city} yet.
              Check back when new shows are added.
            </p>
          </div>
        ) : (

          /* ==================================
              RECOMMENDED MOVIE CARDS
          ================================== */

          <>
            <div
              className="
                grid grid-cols-2
                items-stretch
                gap-x-3 gap-y-8
                sm:grid-cols-3 sm:gap-x-4
                lg:grid-cols-4
                xl:grid-cols-5
                2xl:gap-x-5
              "
            >
              {movies.map((movie, index) => {
                const movieData =
                  movie.movie &&
                  typeof movie.movie === "object"
                    ? movie.movie
                    : movie;

                const movieKey =
                  movieData._id ??
                  movieData.id ??
                  movieData.tmdbId ??
                  movieData.movieId ??
                  `movie-${index}`;

                return (
                  <div
                    key={String(movieKey)}
                    className="
                      min-w-0
                      transition-transform
                      duration-300
                      hover:-translate-y-1
                    "
                  >
                    <MovieCard movie={movie} />
                  </div>
                );
              })}
            </div>

            {/* VIEW ALL MOVIES BUTTON */}

            <div
              className="
                mt-10 flex
                justify-center
                sm:mt-12
              "
            >
              <button
                type="button"
                onClick={handleViewAll}
                className="
                  group inline-flex
                  min-h-11 items-center
                  justify-center gap-2
                  rounded-full
                  border border-white/15
                  bg-white/[0.06]
                  px-7 py-3
                  text-sm font-semibold
                  text-white
                  transition-all duration-300
                  hover:border-[#f43f68]/50
                  hover:bg-[#f43f68]
                  hover:shadow-lg
                "
              >
                View All Movies

                <ArrowRight
                  size={18}
                  className="
                    transition-transform
                    duration-300
                    group-hover:translate-x-1
                  "
                />
              </button>
            </div>
          </>
        )}

      </div>
    </section>
  );
};

export default RecommendedSection;

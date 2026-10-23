
import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useAuth } from "@clerk/clerk-react";
import { useAppContext } from "../context/AppContext";
import MovieCard from "./MovieCard";

const RecommendedSection = () => {
  const { axios, selectedLocation, user } = useAppContext();
  const { getToken, isLoaded } = useAuth();

  const city = selectedLocation?.city || "Mumbai";
  const userId = user?.id;

  const [movies, setMovies] = useState([]);
  const [personalized, setPersonalized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isLoaded) return;

    let cancelled = false;

    const fetchRecommendations = async () => {
      setLoading(true);
      setError("");

      try {
        // Get Clerk token if user is logged in
        const token = userId ? await getToken() : null;

        // Fetch recommendations from backend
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
            data?.message || "Unable to load recommendations"
          );
        }

        setMovies(
          Array.isArray(data.movies) ? data.movies : []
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

    fetchRecommendations();

    return () => {
      cancelled = true;
    };
  }, [axios, city, getToken, isLoaded, userId]);

  return (
    <section
      className="px-5 py-10 sm:px-8 md:px-16 lg:px-24 xl:px-36"
      aria-labelledby="recommended-heading"
    >
      {/* Section heading */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Sparkles
          className="h-6 w-6 text-[#f43f68]"
          aria-hidden="true"
        />

        <div>
          <h2
            id="recommended-heading"
            className="text-xl font-semibold text-white sm:text-2xl"
          >
            Recommended For You
          </h2>

          <p className="mt-1 text-sm text-slate-400">
            {personalized
              ? `Based on your favorites · ${city}`
              : `Popular picks showing in ${city}`}
          </p>
        </div>
      </div>

      {/* Loading */}
      {loading ? (
        <p
          role="status"
          className="py-8 text-sm text-slate-400"
        >
          Finding movies for you...
        </p>
      ) : error ? (
        // Error message
        <p
          role="status"
          className="py-8 text-sm text-slate-400"
        >
          {error}
        </p>
      ) : movies.length === 0 ? (
        // No upcoming movies
        <div className="rounded-xl border border-white/10 bg-white/5 px-5 py-8">
          <p className="text-sm text-slate-300">
            No upcoming movies are available for
            recommendations in {city} yet.
            Check back when new shows are added.
          </p>
        </div>
      ) : (
        // Recommended movie cards
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {movies.map((movie) => (
            <MovieCard
              key={movie._id || movie.id}
              movie={movie}
            />
          ))}
        </div>
      )}
    </section>
  );
};

// IMPORTANT: Fixes the missing default export error
export default RecommendedSection;

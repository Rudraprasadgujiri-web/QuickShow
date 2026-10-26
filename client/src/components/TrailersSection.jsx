
import React, {
  useCallback,
  useEffect,
  useState,
} from "react";

import ReactPlayer from "react-player";

import {
  PlayCircleIcon,
  RefreshCw,
} from "lucide-react";

import BlurCircle from "./BlurCircle";
import { useAppContext } from "../context/AppContext";

// Configuration
const STORAGE_KEY = "quickshow-last-featured-trailer";
const MAX_VISIBLE_TRAILERS = 4;
const RECENT_DAYS = 60;

// Indian movie languages
const INDIAN_LANGUAGES = new Set([
  "hi", // Hindi
  "te", // Telugu
  "ta", // Tamil
  "ml", // Malayalam
  "kn", // Kannada
  "mr", // Marathi
  "bn", // Bengali
  "pa", // Punjabi
  "gu", // Gujarati
]);

// Prefer higher-resolution thumbnails when the source supports them.
// YouTube thumbnails can use maxresdefault, then fall back to hqdefault.
// TMDB images can use w1280 (backdrops) or original for other image sizes.
const getThumbnailCandidates = (trailer) => {
  const raw = String(trailer?.image || "").trim();
  if (!raw) return ["/placeholder.png"];

  const youtubeMatch = raw.match(
    /(?:img\.youtube\.com|i\.ytimg\.com)\/vi\/([^/?]+)\//i
  );

  if (youtubeMatch) {
    const id = youtubeMatch[1];
    return [
      `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`,
      `https://i.ytimg.com/vi/${id}/sddefault.jpg`,
      `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      raw,
      "/placeholder.png",
    ];
  }

  const tmdbMatch = raw.match(
    /^(https?:\/\/image\.tmdb\.org\/t\/p\/)\w+\/(.+)$/i
  );
  if (tmdbMatch) {
    return [
      `${tmdbMatch[1]}original/${tmdbMatch[2]}`,
      raw,
      "/placeholder.png",
    ];
  }

  if (raw.startsWith("/")) {
    return [
      `https://image.tmdb.org/t/p/original${raw}`,
      "/placeholder.png",
    ];
  }

  return [raw, "/placeholder.png"];
};

const TrailerThumbnail = ({ trailer }) => {
  const candidates = getThumbnailCandidates(trailer);
  const [imageIndex, setImageIndex] = useState(0);

  useEffect(() => {
    setImageIndex(0);
  }, [trailer.image]);

  return (
    <img
      src={candidates[imageIndex] || "/placeholder.png"}
      alt={`${trailer.title} trailer`}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        setImageIndex((current) =>
          Math.min(current + 1, candidates.length - 1)
        );
      }}
      className="h-full w-full object-cover object-center brightness-90 transition-all duration-300 group-hover:brightness-100"
    />
  );
};

// Format date
const formatDate = (date) =>
  date.toISOString().split("T")[0];

// Check last 60 days
const isRecentMovie = (trailer) => {
  if (!trailer.release_date) {
    return false;
  }

  const today = new Date();
  const startDate = new Date(today);

  startDate.setUTCDate(
    startDate.getUTCDate() - RECENT_DAYS
  );

  return (
    trailer.release_date >= formatDate(startDate) &&
    trailer.release_date <= formatDate(today)
  );
};

// Shuffle trailers randomly
const shuffleTrailers = (items) => {
  const shuffled = [...items];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [shuffled[i], shuffled[j]] = [
      shuffled[j],
      shuffled[i],
    ];
  }

  return shuffled;
};

// Select 3 Indian and 1 English trailer
const selectTrailers = (trailers) => {
  if (!trailers.length) {
    return [];
  }

  let previousUrl = null;

  try {
    previousUrl = sessionStorage.getItem(
      STORAGE_KEY
    );
  } catch (error) {
    console.warn(
      "Could not read trailer history:",
      error
    );
  }

  // Remove duplicate videos
  const uniqueTrailers = Array.from(
    new Map(
      trailers.map((trailer) => [
        trailer.videoUrl,
        trailer,
      ])
    ).values()
  );

  // Group trailers by language
  const indianTrailers = shuffleTrailers(
    uniqueTrailers.filter((trailer) =>
      INDIAN_LANGUAGES.has(trailer.language)
    )
  );

  const englishTrailers = shuffleTrailers(
    uniqueTrailers.filter(
      (trailer) =>
        trailer.language === "en"
    )
  );

  // Prefer 3 Indian and 1 English
  const selected = [
    ...indianTrailers.slice(0, 3),
    ...englishTrailers.slice(0, 1),
  ];

  // Fill missing slots
  const remaining = [
    ...indianTrailers.slice(3),
    ...englishTrailers.slice(1),
  ].filter(
    (trailer) =>
      !selected.some(
        (item) =>
          item.videoUrl === trailer.videoUrl
      )
  );

  selected.push(
    ...remaining.slice(
      0,
      MAX_VISIBLE_TRAILERS - selected.length
    )
  );

  if (!selected.length) {
    return [];
  }

  // Shuffle display order
  const shuffled = shuffleTrailers(selected);

  // Avoid previous featured trailer
  const featured =
    shuffled.find(
      (trailer) =>
        trailer.videoUrl !== previousUrl
    ) || shuffled[0];

  const finalSelection = [
    featured,
    ...shuffled.filter(
      (trailer) =>
        trailer.videoUrl !== featured.videoUrl
    ),
  ];

  // Save featured trailer
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      featured.videoUrl
    );
  } catch (error) {
    console.warn(
      "Could not save trailer history:",
      error
    );
  }

  return finalSelection;
};

const TrailersSection = () => {
  const { axios } = useAppContext();

  // State
  const [visibleTrailers, setVisibleTrailers] =
    useState([]);

  const [currentTrailer, setCurrentTrailer] =
    useState(null);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  // Fetch trailers
  const fetchTrailers = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const { data } = await axios.get(
        "/api/trailers"
      );

      if (!data.success) {
        throw new Error(
          data.message ||
          "Unable to load trailers."
        );
      }

      // Validate trailer data
      const validTrailers = (
        data.trailers || []
      ).filter(
        (trailer) =>
          trailer.id &&
          trailer.videoUrl &&
          trailer.image &&
          trailer.release_date
      );

      // Filter last 60 days
      const recentTrailers =
        validTrailers.filter(isRecentMovie);

      // Select 3 Indian + 1 English
      const selected =
        selectTrailers(recentTrailers);

      setVisibleTrailers(selected);

      setCurrentTrailer(
        selected[0] || null
      );
    } catch (err) {
      console.error(
        "Trailer loading error:",
        err
      );

      setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to load movie trailers."
      );

      setVisibleTrailers([]);
      setCurrentTrailer(null);
    } finally {
      setLoading(false);
    }
  }, [axios]);

  useEffect(() => {
    fetchTrailers();
  }, [fetchTrailers]);

  // Change current trailer
  const handleTrailerChange = (trailer) => {
    setCurrentTrailer(trailer);
  };

  return (
    <section
      className="
        relative overflow-hidden
        bg-[#09090b]
        px-6 py-20
        md:px-16
        lg:px-24
        xl:px-44
      "
    >
      {/* Heading */}
      <p
        className="
          mx-auto max-w-[960px]
          text-lg font-medium
          text-gray-300
        "
      >
        Latest Movie Trailers
      </p>

      {loading ? (
        // Loading
        <div
          className="
            mx-auto mt-6 flex
            aspect-video max-w-[960px]
            items-center justify-center
            rounded-xl bg-white/5
          "
        >
          <p className="animate-pulse text-gray-400">
            Loading latest trailers...
          </p>
        </div>
      ) : error ? (
        // Error
        <div
          className="
            mx-auto mt-6 flex
            max-w-[960px]
            flex-col items-center
            gap-4 rounded-xl
            border border-white/10
            p-10
          "
        >
          <p className="text-center text-gray-400">
            {error}
          </p>

          <button
            type="button"
            onClick={fetchTrailers}
            className="
              flex items-center gap-2
              rounded-lg bg-primary
              px-5 py-2 text-white
              hover:bg-primary-dull
            "
          >
            <RefreshCw size={16} />
            Try Again
          </button>
        </div>
      ) : currentTrailer ? (
        <>
          {/* Main trailer player */}
          <div
            className="
              relative mx-auto mt-6
              max-w-[960px]
            "
          >
            <BlurCircle
              top="-100px"
              right="-100px"
            />

            <div
              className="
                relative z-10
                aspect-video
                overflow-hidden
                rounded-lg bg-black
              "
            >
              <ReactPlayer
                key={currentTrailer.videoUrl}
                url={currentTrailer.videoUrl}
                controls={false}
                width="100%"
                height="100%"
                className="absolute inset-0"
              />
            </div>
          </div>

          {/* Four thumbnails */}
          <div
            className="
              mx-auto mt-8 grid
              max-w-3xl
              grid-cols-4
              gap-3 md:gap-8
            "
          >
            {visibleTrailers.map((trailer) => {
              const isActive =
                currentTrailer.videoUrl ===
                trailer.videoUrl;

              return (
                <button
                  type="button"
                  key={`${trailer.id}-${trailer.videoUrl}`}
                  onClick={() =>
                    handleTrailerChange(trailer)
                  }
                  aria-label={`Play ${trailer.title} trailer`}
                  aria-pressed={isActive}
                  className={`
                    group relative
                    aspect-video
                    cursor-pointer
                    overflow-hidden
                    rounded-lg
                    transition-all
                    duration-300
                    hover:-translate-y-1
                    ${
                      isActive
                        ? "ring-2 ring-primary"
                        : "opacity-75 hover:opacity-100"
                    }
                  `}
                >
                  <TrailerThumbnail trailer={trailer} />

                  <PlayCircleIcon
                    strokeWidth={1.6}
                    className="
                      absolute
                      left-1/2 top-1/2
                      h-6 w-6
                      -translate-x-1/2
                      -translate-y-1/2
                      text-white
                      drop-shadow-lg
                      md:h-10 md:w-10
                    "
                  />
                </button>
              );
            })}
          </div>
        </>
      ) : (
        // No trailers available
        <div
          className="
            mx-auto mt-6 flex
            min-h-[220px]
            max-w-[960px]
            items-center justify-center
            rounded-xl
            border border-white/10
          "
        >
          <p className="text-center text-gray-400">
            No recent movie trailers available
            from the last {RECENT_DAYS} days.
          </p>
        </div>
      )}
    </section>
  );
};

export default TrailersSection;

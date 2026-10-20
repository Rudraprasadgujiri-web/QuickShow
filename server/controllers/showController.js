
import mongoose from "mongoose";
import Movie from "../models/Movie.js";
import Show from "../models/Show.js";
import { inngest } from "../inngest/index.js";

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RETRIES = 3;

const delay = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms));

/* -------------------- TMDB REQUEST -------------------- */

const tmdbGet = async (path, params = {}) => {
    const token = process.env.TMDB_API_KEY?.trim();

    if (!token) {
        throw new Error("TMDB_API_KEY is missing.");
    }

    const url = new URL(`${TMDB_BASE_URL}${path}`);

    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null) {
            url.searchParams.set(key, String(value));
        }
    }

    let lastError;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            const response = await fetch(url, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: "application/json",
                },
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            });

            const data = await response.json().catch(() => ({}));

            if (!response.ok) {
                const error = new Error(
                    data.status_message ||
                    `TMDB returned HTTP ${response.status}`
                );

                error.status = response.status;
                throw error;
            }

            return data;
        } catch (error) {
            lastError = error;

            const retryable =
                !error.status ||
                error.status === 429 ||
                error.status >= 500;

            console.error("TMDB request failed:", {
                path,
                attempt,
                status: error.status ?? null,
                causeCode: error.cause?.code,
                message: error.message,
            });

            if (!retryable || attempt === MAX_RETRIES) {
                break;
            }

            await delay(1000 * attempt);
        }
    }

    throw lastError;
};

/* -------------------- ERROR HANDLER -------------------- */

const sendError = (res, message, error) => {
    console.error(message, {
        name: error?.name,
        code: error?.code,
        status: error?.status,
        causeCode: error?.cause?.code,
        details: error?.message,
    });

    let status = 500;

    if (error?.status === 404) {
        status = 404;
    } else if (error?.status === 429) {
        status = 503;
    } else if (
        error?.status >= 400 &&
        error?.status < 500
    ) {
        status = error.status;
    } else if (
        error?.name === "CastError" ||
        error?.name === "ValidationError"
    ) {
        status = 400;
    }

    return res.status(status).json({
        success: false,
        message,
        ...(process.env.NODE_ENV === "development"
            ? { details: error?.message }
            : {}),
    });
};

/* -------------------- FIND OR CREATE MOVIE -------------------- */

/*
 * Movie.js uses a String _id.
 * New movies are saved with their numeric TMDB ID converted to String.
 */
const getOrCreateTmdbMovie = async (tmdbId) => {
    const numericId = Number(tmdbId);

    if (!Number.isSafeInteger(numericId) || numericId <= 0) {
        const error = new Error("Invalid TMDB movie ID.");
        error.status = 400;
        throw error;
    }

    const movieId = String(numericId);

    // Find existing movie by its String _id.
    let movie = await Movie.findById(movieId);

    if (movie) {
        return movie;
    }

    // Retrieve the movie from TMDB.
    const details = await tmdbGet(`/movie/${numericId}`, {
        language: "en-US",
    });

    // Save using the String _id required by Movie.js.
    movie = await Movie.findOneAndUpdate(
        { _id: movieId },
        {
            $set: {
                title: details.title || "Untitled",
                overview: details.overview || "",
                poster_path: details.poster_path || "",
                backdrop_path: details.backdrop_path || "",
                release_date: details.release_date || "",
                original_language:
                    details.original_language || "",
                tagline: details.tagline || "",
                genres: details.genres || [],
                runtime: details.runtime || 0,
                vote_average: details.vote_average || 0,
                tmdbId: numericId,
            },
        },
        {
            new: true,
            upsert: true,
            runValidators: true,
            setDefaultsOnInsert: true,
        }
    );

    return movie;
};

/* -------------------- NOW PLAYING MOVIES -------------------- */

/**
 * GET /api/show/now-playing
 */
export const getNowPlayingMovies = async (req, res) => {
    try {
        const allMovies = [];
        const seen = new Set();

        for (let page = 1; page <= 3; page++) {
            const data = await tmdbGet("/movie/now_playing", {
                language: "en-US",
                region: "IN",
                page,
            });

            for (const movie of data.results || []) {
                if (!seen.has(movie.id)) {
                    seen.add(movie.id);
                    allMovies.push(movie);
                }
            }

            if (page >= (data.total_pages || 1)) {
                break;
            }
        }

        return res.json({
            success: true,
            count: allMovies.length,
            movies: allMovies,
        });
    } catch (error) {
        return sendError(
            res,
            "Failed to fetch now-playing movies.",
            error
        );
    }
};

/* -------------------- ADD SHOW -------------------- */

/**
 * POST /api/show/add
 *
 * Expected payload:
 * {
 *   movieId: "numeric TMDB ID",
 *   showsInput: [{ date: "YYYY-MM-DD", time: ["18:00", "21:00"] }],
 *   showPrice: 200,
 *   city: "Mumbai",
 *   theatre: "Theatre A",
 *   language: "Marathi"
 * }
 */
export const addShow = async (req, res) => {
    try {
        const {
            movieId,
            showsInput,
            showPrice,
            city,
            theatre,
            language,
        } = req.body || {};

        if (
            !/^\d+$/.test(String(movieId ?? "")) ||
            !Array.isArray(showsInput) ||
            showsInput.length === 0 ||
            !Number.isFinite(Number(showPrice)) ||
            Number(showPrice) < 0 ||
            typeof city !== "string" ||
            !city.trim() ||
            typeof theatre !== "string" ||
            !theatre.trim() ||
            typeof language !== "string" ||
            !language.trim()
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Provide a valid movieId, showtimes, price, city, theatre, and language.",
            });
        }

        const movie = await getOrCreateTmdbMovie(movieId);
        const documents = [];

        for (const item of showsInput) {
            const date =
                item?.date ||
                item?.showDateTime ||
                item?.dateTime;

            const times = Array.isArray(item?.time)
                ? item.time
                : Array.isArray(item?.times)
                    ? item.times
                    : [];

            if (
                typeof date !== "string" ||
                !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
                times.length === 0
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Each showtime entry must contain a valid date and a non-empty time array.",
                    received: {
                        date: date ?? null,
                        times,
                    },
                });
            }

            const [year, month, day] =
                date.split("-").map(Number);

            const calendarDate = new Date(
                Date.UTC(year, month - 1, day)
            );

            if (
                calendarDate.getUTCFullYear() !== year ||
                calendarDate.getUTCMonth() !== month - 1 ||
                calendarDate.getUTCDate() !== day
            ) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid calendar date: ${date}`,
                });
            }

            for (const time of times) {
                if (
                    typeof time !== "string" ||
                    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
                ) {
                    return res.status(400).json({
                        success: false,
                        message: `Invalid showtime: ${time}`,
                    });
                }

                // Interpret the scheduled time in the server's local timezone.
                const showDateTime = new Date(
                    `${date}T${time}:00`
                );

                if (
                    Number.isNaN(showDateTime.getTime()) ||
                    showDateTime <= new Date()
                ) {
                    return res.status(400).json({
                        success: false,
                        message:
                            `Show date and time must be in the future: ${date} ${time}`,
                    });
                }

                documents.push({
                    // Show.js defines movie as a String reference.
                    movie: String(movie._id),
                    showDateTime,
                    showPrice: Number(showPrice),
                    city: city.trim(),
                    theatre: theatre.trim(),
                    language: language.trim(),
                    occupiedSeats: {},
                    seatLocks: [],
                });
            }
        }

        const created = await Show.insertMany(documents);

        try {
            await inngest.send({
                name: "app/show.added",
                data: {
                    showIds: created.map(
                        (show) => show._id.toString()
                    ),
                },
            });
        } catch (error) {
            console.error(
                "Inngest notification failed:",
                error.message
            );
        }

        return res.status(201).json({
            success: true,
            message: "Shows added successfully.",
            count: created.length,
            shows: created,
        });
    } catch (error) {
        return sendError(
            res,
            "Failed to add shows.",
            error
        );
    }
};

/* -------------------- GET ALL UPCOMING SHOWS -------------------- */

/**
 * GET /api/show/all
 */
export const getShows = async (req, res) => {
    try {
        const shows = await Show.find({
            showDateTime: { $gte: new Date() },
        })
            .populate("movie")
            .sort({ showDateTime: 1 });

        const uniqueMovies = new Map();

        for (const show of shows) {
            if (show.movie) {
                uniqueMovies.set(
                    String(show.movie._id),
                    show.movie
                );
            }
        }

        return res.json({
            success: true,
            shows,
            movies: Array.from(uniqueMovies.values()),
        });
    } catch (error) {
        return sendError(
            res,
            "Failed to fetch shows.",
            error
        );
    }
};

/* -------------------- GET MOVIE DETAILS -------------------- */

/**
 * GET /api/show/:movieId
 *
 * Accepts:
 * - A String movie _id, including a numeric TMDB ID.
 * - A legacy 24-character ObjectId only if a matching movie
 *   document actually exists with that String _id.
 */
export const getShow = async (req, res) => {
    try {
        // The route is showRouter.get("/:movieId", getShow).
        const id = req.params.movieId;

        console.log("getShow called");
        console.log("Movie ID received:", id);

        if (
            typeof id !== "string" ||
            !id.trim() ||
            (!mongoose.isValidObjectId(id) && !/^\d+$/.test(id))
        ) {
            return res.status(400).json({
                success: false,
                message: "A valid movie ID is required.",
            });
        }

        // First, look up the exact String _id in Movie.js.
        let movie = await Movie.findById(id);

        /*
         * If a numeric TMDB ID is not in MongoDB yet,
         * fetch its details from TMDB and save it.
         */
        if (!movie && /^\d+$/.test(id)) {
            movie = await getOrCreateTmdbMovie(id);
        }

        if (!movie) {
            return res.status(404).json({
                success: false,
                message: "Movie not found.",
            });
        }

        // Show.movie is a String reference to Movie._id.
        const shows = await Show.find({
            movie: String(movie._id),
            showDateTime: { $gte: new Date() },
        }).sort({ showDateTime: 1 });

        let trailer = null;
        let cast = [];

        const tmdbId = Number(movie.tmdbId || movie._id);

        if (Number.isSafeInteger(tmdbId) && tmdbId > 0) {
            try {
                const [videos, credits] = await Promise.all([
                    tmdbGet(`/movie/${tmdbId}/videos`, {
                        language: "en-US",
                    }),
                    tmdbGet(`/movie/${tmdbId}/credits`, {
                        language: "en-US",
                    }),
                ]);

                const videosList = videos.results || [];

                trailer =
                    videosList.find(
                        (video) =>
                            video.site === "YouTube" &&
                            video.type === "Trailer" &&
                            video.official
                    ) ||
                    videosList.find(
                        (video) =>
                            video.site === "YouTube" &&
                            video.type === "Trailer"
                    ) ||
                    null;

                cast = (credits.cast || [])
                    .slice(0, 12)
                    .map((person) => ({
                        id: person.id,
                        name: person.name,
                        profile_path: person.profile_path,
                    }));
            } catch (error) {
                // Movie details can still be returned if TMDB
                // videos or credits are temporarily unavailable.
                console.warn(
                    "Trailer/cast lookup failed:",
                    error.message
                );
            }
        }

        const movieData = movie.toObject();

        return res.json({
            success: true,
            movie: {
                ...movieData,
                cast,
            },
            shows,
            dateTime: shows,
            trailer: trailer
                ? {
                    key: trailer.key,
                    name: trailer.name,
                }
                : null,
        });
    } catch (error) {
        return sendError(
            res,
            "Failed to fetch show details.",
            error
        );
    }
};

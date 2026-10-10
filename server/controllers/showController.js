
import https from "node:https";
import axios from "axios";
import Movie from "../models/Movie.js";
import Show from "../models/Show.js";
import { inngest } from "../inngest/index.js";

// ============================================
// TMDB API CONFIGURATION
// ============================================
const tmdb = axios.create({
    baseURL: "https://api.themoviedb.org/3",
    timeout: 45000,
    httpsAgent: new https.Agent({
        keepAlive: false,
        minVersion: "TLSv1.2",
    }),
    headers: {
        accept: "application/json",
        Authorization: `Bearer ${process.env.TMDB_API_KEY}`,
    },
});

// ============================================
// RETRY TEMPORARY TMDB NETWORK ERRORS
// ============================================
const sleep = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms));

const tmdbGet = async (url, config = {}) => {
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await tmdb.get(url, config);
        } catch (error) {
            const retryable =
                [
                    "ECONNRESET",
                    "ETIMEDOUT",
                    "ECONNABORTED",
                    "EAI_AGAIN",
                ].includes(error.code) ||
                [429, 500, 502, 503, 504].includes(
                    error.response?.status
                );

            if (!retryable || attempt === maxAttempts) {
                throw error;
            }

            console.warn(
                `TMDB request failed: ${url}. ` +
                `Attempt ${attempt}/${maxAttempts}. ` +
                `Retrying in ${attempt * 1000}ms.`
            );

            await sleep(attempt * 1000);
        }
    }
};

// ============================================
// COMMON ERROR HANDLER
// ============================================
const sendError = (res, error, fallbackMessage) => {
    console.error(fallbackMessage, {
        message: error.message,
        code: error.code,
        status: error.response?.status,
        url: error.config?.url,
        details: error.response?.data,
    });

    return res.status(error.response?.status || 500).json({
        success: false,
        message:
            error.response?.data?.status_message ||
            error.response?.data?.message ||
            fallbackMessage,
    });
};

// ============================================
// GET NOW-PLAYING MOVIES
// ============================================

export const getNowPlayingMovies = async (req, res) => {
    if (!process.env.TMDB_API_KEY) {
        return res.status(500).json({
            success: false,
            message: "TMDB API token is missing from the server environment.",
        });
    }

    try {
        const pages = [1, 2, 3, 4, 5];

        const responses = await Promise.all(
            pages.map((page) =>
                tmdbGet("/movie/now_playing", {
                    params: {
                        page,
                        region: "IN",
                    },
                })
            )
        );

        const movies = responses.flatMap(
            (response) => response.data.results || []
        );

        return res.json({
            success: true,
            movies,
        });
    } catch (error) {
        return sendError(
            res,
            error,
            "Unable to fetch movies from TMDB. Please try again."
        );
    }
};


// ============================================
// ADD A NEW SHOW
// ============================================
export const addShow = async (req, res) => {
    try {
        const { movieId, showsInput, showPrice } = req.body;

        // Validate request data
        if (
            movieId == null ||
            String(movieId).trim() === "" ||
            !Array.isArray(showsInput) ||
            showsInput.length === 0 ||
            showPrice == null ||
            !Number.isFinite(Number(showPrice)) ||
            Number(showPrice) <= 0
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "A movie, show timings, and a valid positive show price are required.",
            });
        }

        // Validate dates and times
        for (const show of showsInput) {
            if (
                !show.date ||
                !Array.isArray(show.times) ||
                show.times.length === 0
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Each selected date must have at least one showtime.",
                });
            }

            if (!/^\d{4}-\d{2}-\d{2}$/.test(show.date)) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid date: ${show.date}`,
                });
            }

            for (const time of show.times) {
                if (
                    typeof time !== "string" ||
                    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
                ) {
                    return res.status(400).json({
                        success: false,
                        message: `Invalid showtime: ${time}`,
                    });
                }
            }
        }

        console.log("Add show: finding movie", movieId);

        let movie = await Movie.findById(movieId);

        // Fetch and store movie details if not in MongoDB
        if (!movie) {
            if (!process.env.TMDB_API_KEY) {
                return res.status(500).json({
                    success: false,
                    message: "TMDB API token is missing from the server environment.",
                });
            }

            console.log("Add show: fetching movie details from TMDB");

            const [detailsResponse, creditsResponse] = await Promise.all([
                tmdbGet(`/movie/${movieId}`),
                tmdbGet(`/movie/${movieId}/credits`),
            ]);

            const data = detailsResponse.data;

            movie = await Movie.create({
                _id: data.id,
                title: data.title,
                overview: data.overview,
                poster_path: data.poster_path,
                backdrop_path: data.backdrop_path,
                genres: data.genres || [],
                casts: creditsResponse.data.cast || [],
                release_date: data.release_date,
                original_language: data.original_language,
                tagline: data.tagline || "",
                vote_average: data.vote_average,
                runtime: data.runtime,
            });
        }

        // Prepare showtime records
        const now = new Date();
        const showsToCreate = [];

        for (const show of showsInput) {
            for (const time of show.times) {
                const showDateTime = new Date(
                    `${show.date}T${time}:00`
                );

                if (
                    Number.isNaN(showDateTime.getTime()) ||
                    showDateTime.toISOString().slice(0, 10) !== show.date
                ) {
                    return res.status(400).json({
                        success: false,
                        message: `Invalid date or time: ${show.date} ${time}`,
                    });
                }

                if (showDateTime <= now) {
                    return res.status(400).json({
                        success: false,
                        message:
                            `Showtime must be in the future: ${show.date} ${time}`,
                    });
                }

                showsToCreate.push({
                    movie: movie._id,
                    showDateTime,
                    showPrice: Number(showPrice),
                    occupiedSeats: {},
                });
            }
        }

        if (showsToCreate.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Please select at least one showtime.",
            });
        }

        // Save showtimes
        console.log("Add show: saving shows to MongoDB");

        const savedShows = await Show.insertMany(showsToCreate);

        console.log(`Add show: saved ${savedShows.length} show(s)`);

        // Send Inngest event separately.
        // The shows are already saved if this request fails.
        try {
            console.log("Add show: sending Inngest event");

            await inngest.send({
                name: "app/show.added",
                data: {
                    movieTitle: movie.title,
                },
            });

            console.log("Add show: Inngest event sent");
        } catch (inngestError) {
            console.error(
                "Inngest event failed after shows were saved:",
                {
                    message: inngestError.message,
                    code: inngestError.code,
                    status: inngestError.status,
                }
            );
        }

        return res.status(201).json({
            success: true,
            message: "Shows added successfully.",
            count: savedShows.length,
        });
    } catch (error) {
        return sendError(res, error, "Unable to add show.");
    }
};

// ============================================
// GET ALL MOVIES WITH UPCOMING SHOWS
// ============================================
export const getShows = async (req, res) => {
    try {
        const shows = await Show.find({
            showDateTime: { $gte: new Date() },
        })
            .populate("movie")
            .sort({ showDateTime: 1 });

        const uniqueMovies = new Map();

        shows.forEach((show) => {
            if (show.movie) {
                uniqueMovies.set(
                    show.movie._id.toString(),
                    show.movie
                );
            }
        });

        return res.json({
            success: true,
            shows: Array.from(uniqueMovies.values()),
        });
    } catch (error) {
        return sendError(res, error, "Unable to fetch shows.");
    }
};

// ============================================
// GET MOVIE DETAILS, SHOWTIMES AND TRAILER
// ============================================
export const getShow = async (req, res) => {
    try {
        const { movieId } = req.params;

        let movie = await Movie.findById(movieId);

        if (!movie) {
            if (!process.env.TMDB_API_KEY) {
                return res.status(500).json({
                    success: false,
                    message: "TMDB API token is missing from the server environment.",
                });
            }

            try {
                const [detailsResponse, creditsResponse] = await Promise.all([
                    tmdbGet(`/movie/${movieId}`),
                    tmdbGet(`/movie/${movieId}/credits`),
                ]);

                const data = detailsResponse.data;

                movie = {
                    _id: String(data.id),
                    title: data.title,
                    overview: data.overview,
                    poster_path: data.poster_path,
                    backdrop_path: data.backdrop_path,
                    genres: data.genres || [],
                    casts: creditsResponse.data.cast || [],
                    release_date: data.release_date,
                    original_language: data.original_language,
                    tagline: data.tagline || "",
                    vote_average: data.vote_average,
                    runtime: data.runtime,
                };
            } catch (tmdbError) {
                console.error("TMDB movie details error:", {
                    message: tmdbError.message,
                    code: tmdbError.code,
                    status: tmdbError.response?.status,
                    url: tmdbError.config?.url,
                });

                return res.status(
                    tmdbError.response?.status === 404 ? 404 : 502
                ).json({
                    success: false,
                    message:
                        tmdbError.response?.status === 404
                            ? "Movie not found on TMDB."
                            : "Unable to fetch movie details from TMDB.",
                });
            }
        }

        // Get upcoming showtimes for this movie
        const shows = await Show.find({
            movie: movieId,
            showDateTime: { $gte: new Date() },
        }).sort({ showDateTime: 1 });

        const dateTime = {};

        shows.forEach((show) => {
            const date = show.showDateTime.toISOString().split("T")[0];

            if (!dateTime[date]) {
                dateTime[date] = [];
            }

            dateTime[date].push({
                time: show.showDateTime,
                showId: show._id,
            });
        });

        // Fetch trailer; don't fail the whole page if it is unavailable
        let trailer = null;

        try {
            const { data } = await tmdbGet(`/movie/${movieId}/videos`);

            trailer =
                data.results?.find(
                    (video) =>
                        video.site === "YouTube" &&
                        video.type === "Trailer" &&
                        video.official === true
                ) ||
                data.results?.find(
                    (video) =>
                        video.site === "YouTube" &&
                        video.type === "Trailer"
                ) ||
                null;
        } catch (error) {
            console.error("Trailer fetch error:", {
                message: error.message,
                code: error.code,
                url: error.config?.url,
            });
        }

        return res.json({
            success: true,
            movie,
            dateTime,
            trailer: trailer
                ? {
                    key: trailer.key,
                    name: trailer.name,
                }
                : null,
        });
    } catch (error) {
        return sendError(res, error, "Unable to fetch movie details.");
    }
};


import { clerkClient } from "@clerk/express";
import Movie from "../models/Movie.js";
import Show from "../models/Show.js";

const normalizeGenres = (genres = []) =>
  genres
    .map((genre) =>
      typeof genre === "string"
        ? genre.toLowerCase()
        : String(genre?.name || "").toLowerCase()
    )
    .filter(Boolean);

export const getRecommendations = async (req, res) => {
  try {
    const city = String(req.query.city || "").trim();

    if (!city) {
      return res.status(400).json({
        success: false,
        message: "City is required.",
      });
    }

    const userId = req.auth?.()?.userId;

    // Recommendations also work for guests.
    let favoriteIds = [];

    if (userId) {
      try {
        const user = await clerkClient.users.getUser(userId);

        favoriteIds = Array.isArray(user.privateMetadata?.favorites)
          ? user.privateMetadata.favorites.map(String)
          : [];
      } catch (error) {
        console.error("Unable to load recommendation preferences:", error);
      }
    }

    // Only recommend movies with future shows in this city.
    const availableShows = await Show.find({
      city: {
        $regex: `^${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
        $options: "i",
      },
      showDateTime: { $gte: new Date() },
    })
      .select("movie")
      .lean();

    const availableIds = [
      ...new Set(
        availableShows
          .map((show) => String(show.movie || ""))
          .filter(Boolean)
      ),
    ];

    if (!availableIds.length) {
      return res.json({
        success: true,
        movies: [],
        personalized: false,
      });
    }

    const movies = await Movie.find({
      _id: { $in: availableIds },
      isListed: { $ne: false },
      isArchived: { $ne: true },
    }).lean();

    const favoriteSet = new Set(favoriteIds);

    const favoriteMovies = favoriteIds.length
      ? await Movie.find({
          _id: { $in: favoriteIds },
        }).lean()
      : [];

    const preferredGenres = new Set(
      favoriteMovies.flatMap((movie) =>
        normalizeGenres(movie.genres)
      )
    );

    const preferredLanguages = new Set(
      favoriteMovies
        .map((movie) => movie.original_language)
        .filter(Boolean)
        .map((language) => language.toLowerCase())
    );

    const personalized = favoriteMovies.length > 0;

    const scoredMovies = movies
      .filter((movie) => !favoriteSet.has(String(movie._id)))
      .map((movie) => {
        const genres = normalizeGenres(movie.genres);

        const genreScore = genres.length
          ? genres.filter((genre) =>
              preferredGenres.has(genre)
            ).length / genres.length
          : 0;

        const languageScore = preferredLanguages.has(
          String(movie.original_language || "").toLowerCase()
        )
          ? 1
          : 0;

        const ratingScore = Math.min(
          Math.max(Number(movie.vote_average) || 0, 0) / 10,
          1
        );

        const popularityScore = Math.min(
          Math.log1p(Math.max(Number(movie.vote_count) || 0, 0)) /
            Math.log1p(10000),
          1
        );

        const score = personalized
          ? genreScore * 0.45 +
            languageScore * 0.25 +
            ratingScore * 0.2 +
            popularityScore * 0.1
          : ratingScore * 0.65 +
            popularityScore * 0.35;

        return { ...movie, recommendationScore: score };
      })
      .sort(
        (a, b) =>
          b.recommendationScore - a.recommendationScore
      )
      .slice(0, 12);

    return res.status(200).json({
      success: true,
      personalized,
      movies: scoredMovies,
    });
  } catch (error) {
    console.error("getRecommendations error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load movie recommendations.",
    });
  }
};


import { clerkClient } from "@clerk/express";
import Booking from "../models/Booking.js";
import Movie from "../models/Movie.js";

const getAuthenticatedUserId = (req) => {
    const auth = req.auth();
    return auth?.userId;
};

// Get bookings for the signed-in user
export const getUserBookings = async (req, res) => {
    try {
        const userId = getAuthenticatedUserId(req);

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Please sign in first.",
            });
        }

        const bookings = await Booking.find({ user: userId })
            .populate({
                path: "show",
                populate: { path: "movie" },
            })
            .sort({ createdAt: -1 });

        return res.json({
            success: true,
            bookings,
        });
    } catch (error) {
        console.error("getUserBookings error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to load bookings.",
        });
    }
};

// Add or remove a favorite movie
export const updateFavorite = async (req, res) => {
    try {
        const userId = getAuthenticatedUserId(req);
        const { movieId } = req.body;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Please sign in first.",
            });
        }

        if (!movieId) {
            return res.status(400).json({
                success: false,
                message: "Movie ID is required.",
            });
        }

        const movieExists = await Movie.exists({ _id: movieId });

        if (!movieExists) {
            return res.status(404).json({
                success: false,
                message: "Movie not found.",
            });
        }

        const user = await clerkClient.users.getUser(userId);
        const favorites = user.privateMetadata?.favorites ?? [];

        const updatedFavorites = favorites.includes(movieId)
            ? favorites.filter((id) => id !== movieId)
            : [...favorites, movieId];

        await clerkClient.users.updateUserMetadata(userId, {
            privateMetadata: {
                ...user.privateMetadata,
                favorites: updatedFavorites,
            },
        });

        return res.json({
            success: true,
            message: "Favorite movies updated.",
        });
    } catch (error) {
        console.error("updateFavorite error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to update favorite movies.",
        });
    }
};

// Get favorite movies
export const getFavorites = async (req, res) => {
    try {
        const userId = getAuthenticatedUserId(req);

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Please sign in first.",
            });
        }

        const user = await clerkClient.users.getUser(userId);
        const favorites = user.privateMetadata?.favorites ?? [];

        const movies = await Movie.find({
            _id: { $in: favorites },
        });

        return res.json({
            success: true,
            movies,
        });
    } catch (error) {
        console.error("getFavorites error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to load favorite movies.",
        });
    }
};

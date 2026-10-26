
import { clerkClient } from "@clerk/express";
import Booking from "../models/Booking.js";
import Movie from "../models/Movie.js";
import User from "../models/User.js";

// ==========================================
// GET AUTHENTICATED CLERK USER
// ==========================================

const getAuthenticatedUserId = (req) => {
  const auth = req.auth();
  return auth?.userId;
};

// ==========================================
// PROFILE PHOTO HELPERS
// ==========================================

const getGoogleProfilePhoto = (clerkUser) => {
  const googleAccount =
    clerkUser.externalAccounts?.find(
      (account) =>
        account.provider === "google" ||
        account.provider === "oauth_google"
    );

  return googleAccount?.imageUrl || "";
};

const buildProfileResponse = (
  clerkUser,
  databaseUser
) => {
  const customPhoto =
    databaseUser?.profilePhoto || "";

  const googlePhoto =
    getGoogleProfilePhoto(clerkUser);

  const fallbackPhoto =
    googlePhoto ||
    clerkUser.imageUrl ||
    databaseUser?.image ||
    "";

  return {
    userId: clerkUser.id,
    name:
      databaseUser?.name ||
      clerkUser.fullName ||
      clerkUser.firstName ||
      "Quick Show User",
    email:
      databaseUser?.email ||
      clerkUser.emailAddresses?.[0]
        ?.emailAddress ||
      "",
    profilePhoto: customPhoto,
    googlePhoto,
    image: fallbackPhoto,
    displayPhoto: customPhoto || fallbackPhoto,
    hasCustomPhoto: Boolean(customPhoto),
  };
};

// ==========================================
// GET USER PROFILE
// ==========================================

export const getUserProfile = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in first.",
      });
    }

    const [clerkUser, databaseUser] =
      await Promise.all([
        clerkClient.users.getUser(userId),
        User.findById(userId),
      ]);

    return res.status(200).json({
      success: true,
      profile: buildProfileResponse(
        clerkUser,
        databaseUser
      ),
    });
  } catch (error) {
    console.error(
      "getUserProfile error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Unable to load user profile.",
    });
  }
};

// ==========================================
// SAVE CUSTOM PROFILE PHOTO
// ==========================================
// The frontend first uploads the photo
// through Clerk's user.setProfileImage().
// Then it calls this endpoint to synchronize
// the resulting image URL with MongoDB.
//
// The server obtains the image URL directly
// from Clerk instead of trusting a URL
// supplied by the browser.
// ==========================================

export const updateProfilePhoto = async (
  req,
  res
) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in first.",
      });
    }

    const clerkUser =
      await clerkClient.users.getUser(userId);

    const imageUrl = clerkUser.imageUrl;

    if (!imageUrl) {
      return res.status(400).json({
        success: false,
        message:
          "No profile image is available in Clerk.",
      });
    }

    const name =
      clerkUser.fullName ||
      clerkUser.firstName ||
      "Quick Show User";

    const email =
      clerkUser.emailAddresses?.[0]
        ?.emailAddress;

    if (!email) {
      return res.status(400).json({
        success: false,
        message:
          "A verified account email is required.",
      });
    }

    const databaseUser =
      await User.findByIdAndUpdate(
        userId,
        {
          $set: {
            name,
            email,
            profilePhoto: imageUrl,
          },
          $setOnInsert: {
            image: "",
          },
        },
        {
          new: true,
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true,
        }
      );

    return res.status(200).json({
      success: true,
      message:
        "Profile photo updated successfully.",
      profile: buildProfileResponse(
        clerkUser,
        databaseUser
      ),
    });
  } catch (error) {
    console.error(
      "updateProfilePhoto error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to update profile photo.",
    });
  }
};

// ==========================================
// REMOVE CUSTOM PROFILE PHOTO
// ==========================================
// The frontend first calls:
// user.setProfileImage({ file: null })
//
// After Clerk removes the custom image,
// this endpoint clears the MongoDB override.
// ==========================================

export const removeProfilePhoto = async (
  req,
  res
) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in first.",
      });
    }

    const clerkUser =
      await clerkClient.users.getUser(userId);

    const databaseUser =
      await User.findByIdAndUpdate(
        userId,
        {
          $set: {
            profilePhoto: "",
          },
        },
        {
          new: true,
          runValidators: true,
        }
      );

    return res.status(200).json({
      success: true,
      message:
        "Custom profile photo removed.",
      profile: buildProfileResponse(
        clerkUser,
        databaseUser
      ),
    });
  } catch (error) {
    console.error(
      "removeProfilePhoto error:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to remove profile photo.",
    });
  }
};

// ==========================================
// GET USER BOOKINGS
// ==========================================

export const getUserBookings = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in first.",
      });
    }

    // Get all bookings belonging to the user.
    // Include QR token for eligible paid bookings.
    const bookings = await Booking.find({
      user: userId,
    })
      .select("+ticketToken")
      .populate({
        path: "show",
        populate: {
          path: "movie",
        },
      })
      .sort({ createdAt: -1 });

    const safeBookings = bookings.map((booking) => {
      const data = booking.toObject();

      // Support bookings created before the
      // cancellation feature was introduced.
      const cancellationStatus =
        data.cancellationStatus || "active";

      data.cancellationStatus =
        cancellationStatus;

      data.refundStatus =
        data.refundStatus || null;

      data.refundAmount =
        data.refundAmount ?? 0;

      // QR tickets are available only for
      // active, paid bookings.
      const canShowTicket =
        data.isPaid === true &&
        cancellationStatus === "active";

      // Never expose QR ticket tokens for:
      // - Unpaid bookings
      // - Refund-pending bookings
      // - Cancelled bookings
      if (!canShowTicket) {
        delete data.ticketToken;
        delete data.ticketIssuedAt;
      }

      // Never expose internal Stripe identifiers.
      delete data.paymentIntentId;
      delete data.refundId;

      return data;
    });

    return res.status(200).json({
      success: true,
      bookings: safeBookings,
    });
  } catch (error) {
    console.error(
      "getUserBookings error:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Unable to load bookings.",
    });
  }
};

// ==========================================
// ADD OR REMOVE FAVORITE MOVIE
// ==========================================

export const updateFavorite = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in first.",
      });
    }

    const { movieId } = req.body;

    if (!movieId) {
      return res.status(400).json({
        success: false,
        message: "Movie ID is required.",
      });
    }

    const movieExists = await Movie.exists({
      _id: movieId,
    });

    if (!movieExists) {
      return res.status(404).json({
        success: false,
        message: "Movie not found.",
      });
    }

    const user = await clerkClient.users.getUser(
      userId
    );

    const favorites =
      user.privateMetadata?.favorites ?? [];

    const updatedFavorites =
      favorites.includes(movieId)
        ? favorites.filter(
            (id) => id !== movieId
          )
        : [...favorites, movieId];

    await clerkClient.users.updateUserMetadata(
      userId,
      {
        privateMetadata: {
          ...user.privateMetadata,
          favorites: updatedFavorites,
        },
      }
    );

    return res.json({
      success: true,
      message: "Favorite movies updated.",
    });
  } catch (error) {
    console.error(
      "updateFavorite error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message: "Unable to update favorite movies.",
    });
  }
};

// ==========================================
// GET FAVORITE MOVIES
// ==========================================

export const getFavorites = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in first.",
      });
    }

    const user = await clerkClient.users.getUser(
      userId
    );

    const favorites =
      user.privateMetadata?.favorites ?? [];

    const movies = await Movie.find({
      _id: {
        $in: favorites,
      },
    });

    return res.json({
      success: true,
      movies,
    });
  } catch (error) {
    console.error(
      "getFavorites error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message: "Unable to load favorite movies.",
    });
  }
};

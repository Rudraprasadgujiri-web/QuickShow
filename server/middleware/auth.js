
import { clerkClient } from "@clerk/express";

export const protectAdmin = async (req, res, next) => {
  try {
    // ======================================
    // 1. VERIFY CLERK AUTHENTICATION
    // ======================================

    const auth =
      typeof req.auth === "function"
        ? req.auth()
        : null;

    const userId = auth?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please sign in first.",
      });
    }

    // ======================================
    // 2. FETCH USER FROM CLERK
    // ======================================

    const user = await clerkClient.users.getUser(
      userId
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User account not found.",
      });
    }

    // ======================================
    // 3. CHECK ADMIN ROLE
    // ======================================

    const isAdmin =
      user.privateMetadata?.role === "admin";

    if (!isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Admin access required.",
      });
    }

    // ======================================
    // 4. ALLOW ADMIN REQUEST
    // ======================================

    return next();
  } catch (error) {
    console.error(
      "protectAdmin error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message: "Unable to verify admin access.",
    });
  }
};

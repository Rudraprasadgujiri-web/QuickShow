
import dns from "node:dns";

dns.setServers(["8.8.8.8", "1.1.1.1"]);

import "dotenv/config";
import express from "express";
import cors from "cors";
import { clerkMiddleware } from "@clerk/express";

import connectDB from "./configs/db.js";

import trailerRouter from "./routes/trailerRoutes.js";
import showRouter from "./routes/showRoutes.js";
import bookingRouter from "./routes/bookingRoutes.js";
import adminRouter from "./routes/adminRoutes.js";
import userRouter from "./routes/userRoutes.js";
import recommendationRouter from "./routes/recommendationRoutes.js";
import { stripeWebhooks } from "./controllers/stripeWebhooks.js";

const app = express();

const port = process.env.PORT || 3000;

// ==========================================
// 1. ALLOWED FRONTEND ORIGINS
// ==========================================

const allowedOrigins = [
  "http://localhost:5173",
  "https://quick-show-d3be.vercel.app",
  "https://quick-show-two-pink.vercel.app",
  "https://quick-show-d3be-git-quick-show-rudra-d07b.vercel.app",
  "https://quick-show-76uynif6h-rudra-d07b.vercel.app",
];

// ==========================================
// 2. CORS CONFIGURATION
// ==========================================

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(
        new Error("Origin not allowed by CORS")
      );
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// ==========================================
// 3. HEALTH CHECK
// ==========================================

app.get("/api/health", (req, res) => {
  return res.status(200).json({
    success: true,
    message: "Quick Show server is running",
  });
});

// ==========================================
// 4. DATABASE CONNECTION MIDDLEWARE
// ==========================================

const ensureDB = async (req, res, next) => {
  try {
    await connectDB();
    return next();
  } catch (error) {
    console.error("Database unavailable:", {
      name: error.name,
      message: error.message,
      code: error.code,
      cause: error.cause?.message,
    });

    return res.status(503).json({
      success: false,
      message: "Database temporarily unavailable",
    });
  }
};

// ==========================================
// 5. STRIPE WEBHOOK
// ==========================================

// Keep Stripe webhook before express.json()
// so the webhook signature can be verified.

app.post(
  "/api/stripe/webhook",
  express.raw({
    type: "application/json",
  }),
  ensureDB,
  stripeWebhooks
);

// ==========================================
// 6. CLERK AUTHENTICATION
// ==========================================

app.use(clerkMiddleware());

// ==========================================
// 7. JSON BODY PARSER
// ==========================================

app.use(express.json());

// ==========================================
// 8. API ROUTES
// ==========================================

// Movie discovery, details and shows
app.use(
  "/api/show",
  ensureDB,
  showRouter
);

// Personalized movie recommendations
// Public access for guests, optional Clerk authentication
app.use(
  "/api/recommendations",
  ensureDB,
  recommendationRouter
);
// Seat booking and payments
app.use(
  "/api/booking",
  ensureDB,
  bookingRouter
);

// Admin dashboard, movie management,
// permanent deletion and QR ticket scanning
app.use(
  "/api/admin",
  ensureDB,
  adminRouter
);

// Customer profile, favorites and bookings
app.use(
  "/api/user",
  ensureDB,
  userRouter
);

// TMDB movie trailers
app.use(
  "/api/trailers",
  trailerRouter
);

// ==========================================
// 9. ROOT ROUTE
// ==========================================

app.get("/", (req, res) => {
  return res.status(200).send(
    "Quick Show server is running"
  );
});

// ==========================================
// 10. API 404 HANDLER
// ==========================================

// This helps identify requests that do not
// match any registered backend route.

app.use("/api", (req, res) => {
  return res.status(404).json({
    success: false,
    message: `API route not found: ${req.method} ${req.originalUrl}`,
  });
});

// ==========================================
// 11. START LOCAL DEVELOPMENT SERVER
// ==========================================

// Vercel imports this Express app directly.
// Start app.listen() only in local development.

if (!process.env.VERCEL) {
  connectDB()
    .then(() => {
      app.listen(port, () => {
        console.log(
          `Quick Show server listening on port ${port}`
        );

        console.log(
          `Health: http://localhost:${port}/api/health`
        );

        console.log(
          "Admin permanent delete route: DELETE /api/admin/movies/:movieId/permanent"
        );
      });
    })
    .catch((error) => {
      console.error("Failed to connect to MongoDB:", {
        name: error.name,
        message: error.message,
        code: error.code,
        cause: error.cause?.message,
      });

      process.exit(1);
    });
}

export default app;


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
import ticketRouter from "./routes/ticketRoutes.js";

import { stripeWebhooks } from "./controllers/stripeWebhooks.js";

const app = express();

const port = process.env.PORT || 3000;

/* ==========================================
   ALLOWED FRONTEND ORIGINS
========================================== */

const allowedOrigins = [
  "http://localhost:5173",
  "https://quick-show-d3be.vercel.app",
  "https://quick-show-two-pink.vercel.app",
  "https://quick-show-d3be-git-quick-show-rudra-d07b.vercel.app",
  "https://quick-show-76uynif6h-rudra-d07b.vercel.app",
];

/* ==========================================
   CORS CONFIGURATION
========================================== */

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

    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],

    allowedHeaders: [
      "Content-Type",
      "Authorization",
    ],
  })
);

/* ==========================================
   HEALTH CHECK
========================================== */

app.get("/api/health", (req, res) => {
  return res.status(200).json({
    success: true,
    message: "Quick Show server is running",
  });
});

/* ==========================================
   DATABASE CONNECTION MIDDLEWARE
========================================== */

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

/* ==========================================
   STRIPE WEBHOOK
========================================== */

// Stripe requires the raw request body.
// Keep this BEFORE express.json().

app.post(
  "/api/stripe/webhook",
  express.raw({
    type: "application/json",
  }),
  ensureDB,
  stripeWebhooks
);

/* ==========================================
   CLERK AUTHENTICATION
========================================== */

app.use(clerkMiddleware());

/* ==========================================
   JSON BODY PARSER
========================================== */

app.use(express.json());

/* ==========================================
   API ROUTES
========================================== */

// Movie discovery routes that use TMDB only.
// These do not need a MongoDB connection.
app.get(
  "/api/show/search",
  showRouter
);

app.get(
  "/api/show/now-playing",
  showRouter
);

app.get(
  "/api/show/upcoming",
  showRouter
);

// Movie details, admin show creation,
// and scheduled shows require MongoDB.
app.use(
  "/api/show",
  ensureDB,
  showRouter
);

// Personalized recommendations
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

// Admin dashboard and movie management
app.use(
  "/api/admin",
  ensureDB,
  adminRouter
);

// QR ticket verification and check-in
app.use(
  "/api/ticket",
  ensureDB,
  ticketRouter
);

// Customer profile and bookings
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

/* ==========================================
   ROOT ROUTE
========================================== */

app.get("/", (req, res) => {
  return res.status(200).send(
    "Quick Show server is running"
  );
});

/* ==========================================
   API 404 HANDLER
========================================== */

app.use("/api", (req, res) => {
  return res.status(404).json({
    success: false,
    message:
      `API route not found: ${req.method} ${req.originalUrl}`,
  });
});

/* ==========================================
   START LOCAL DEVELOPMENT SERVER
========================================== */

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
          `Upcoming movies: http://localhost:${port}/api/show/upcoming`
        );

        console.log(
          `Now playing: http://localhost:${port}/api/show/now-playing`
        );

        console.log(
          "Admin permanent delete route: DELETE /api/admin/movies/:movieId/permanent"
        );

        console.log(
          "Ticket verify route: POST /api/ticket/verify"
        );

        console.log(
          "Ticket check-in route: POST /api/ticket/check-in"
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

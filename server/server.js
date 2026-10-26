
import dns from "node:dns";

dns.setServers(["8.8.8.8", "1.1.1.1"]);

import "dotenv/config";
import express from "express";
import cors from "cors";
import { clerkMiddleware } from "@clerk/express";
import { serve } from "inngest/express";

import connectDB from "./configs/db.js";

// Inngest client and functions
import { inngest, functions } from "./inngest/index.js";

// Routes
import ticketRouter from "./routes/ticketRoutes.js";
import trailerRouter from "./routes/trailerRoutes.js";
import showRouter from "./routes/showRoutes.js";
import bookingRouter from "./routes/bookingRoutes.js";
import adminRouter from "./routes/adminRoutes.js";
import userRouter from "./routes/userRoutes.js";
import recommendationRouter from "./routes/recommendationRoutes.js";

// Stripe webhook
import { stripeWebhooks } from "./controllers/stripeWebhooks.js";

const app = express();
const port = process.env.PORT || 3000;

/* ==================== CORS ==================== */

const allowedOrigins = [
  "http://localhost:5173",
  "https://quick-show-d3be.vercel.app",
  "https://quick-show-two-pink.vercel.app",
  "https://quick-show-d3be-git-quick-show-rudra-d07b.vercel.app",
  "https://quick-show-76uynif6h-rudra-d07b.vercel.app",
];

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

/* ==================== HEALTH ==================== */

app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Quick Show server is running",
  });
});

/* ==================== DATABASE ==================== */

const ensureDB = async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error("Database unavailable:", error);

    return res.status(503).json({
      success: false,
      message: "Database temporarily unavailable",
    });
  }
};

/* ==================== STRIPE WEBHOOK ==================== */

// Stripe requires the raw request body.
// Keep this route BEFORE express.json().

app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  ensureDB,
  stripeWebhooks
);

/* ==================== INNGEST ==================== */

// FIX:
// Inngest requires the JSON request body for
// syncing and executing functions.
//
// Apply JSON parsing to the Inngest endpoint
// before passing requests to the Inngest SDK.
//
// This route must remain before Clerk middleware.

app.use(
  "/api/inngest",
  express.json({
    limit: "2mb",
  })
);

app.use(
  "/api/inngest",
  serve({
    client: inngest,
    functions,
  })
);

/* ==================== MIDDLEWARE ==================== */

// Clerk authentication middleware for other APIs.
app.use(clerkMiddleware());

// Parse JSON requests for remaining API routes.
app.use(express.json());

/* ==================== PUBLIC MOVIE DISCOVERY ==================== */

app.use(
  "/api/show",
  (req, res, next) => {
    const publicPaths = [
      "/search",
      "/now-playing",
      "/upcoming",
    ];

    if (
      req.method === "GET" &&
      publicPaths.includes(req.path)
    ) {
      return showRouter(req, res, next);
    }

    return next();
  }
);

/* ==================== API ROUTES ==================== */

// Scheduled movies and movie details
app.use(
  "/api/show",
  ensureDB,
  showRouter
);

// Recommendations
app.use(
  "/api/recommendations",
  ensureDB,
  recommendationRouter
);

// Bookings and payments
app.use(
  "/api/booking",
  ensureDB,
  bookingRouter
);

// Admin
app.use(
  "/api/admin",
  ensureDB,
  adminRouter
);

// QR verification and check-in
app.use(
  "/api/ticket",
  ensureDB,
  ticketRouter
);

// Users
app.use(
  "/api/user",
  ensureDB,
  userRouter
);

// Trailers
app.use(
  "/api/trailers",
  trailerRouter
);

/* ==================== ROOT ==================== */

app.get("/", (req, res) => {
  res.status(200).send(
    "Quick Show server is running"
  );
});

/* ==================== 404 ==================== */

app.use("/api", (req, res) => {
  return res.status(404).json({
    success: false,
    message:
      `API route not found: ${req.method} ${req.originalUrl}`,
  });
});

/* ==================== START SERVER ==================== */

// Start the Express listener only when running locally.
// Vercel handles serverless requests automatically.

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
          `Inngest: http://localhost:${port}/api/inngest`
        );

        console.log(
          `Upcoming: http://localhost:${port}/api/show/upcoming`
        );

        console.log(
          `Now Playing: http://localhost:${port}/api/show/now-playing`
        );

        console.log(
          "Ticket verify: POST /api/ticket/verify"
        );

        console.log(
          "Ticket check-in: POST /api/ticket/check-in"
        );
      });
    })
    .catch((error) => {
      console.error(
        "Failed to connect to MongoDB:",
        error
      );

      process.exit(1);
    });
}

export default app;

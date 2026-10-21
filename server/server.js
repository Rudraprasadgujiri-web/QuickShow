import dns from "node:dns";

dns.setServers(["8.8.8.8", "1.1.1.1"]);
import "dotenv/config";
import express from "express";
import cors from "cors";
import { clerkMiddleware } from "@clerk/express";
import trailerRouter from "./routes/trailerRoutes.js";
import connectDB from "./configs/db.js";

import showRouter from "./routes/showRoutes.js";
import bookingRouter from "./routes/bookingRoutes.js";
import adminRouter from "./routes/adminRoutes.js";
import userRouter from "./routes/userRoutes.js";

const app = express();
const port = process.env.PORT || 3000;


const allowedOrigins = [
  "http://localhost:5173",
  "https://quick-show-d3be.vercel.app",
  "https://quick-show-two-pink.vercel.app",
  "https://quick-show-d3be-git-quick-show-rudra-d07b.vercel.app",
  "https://quick-show-76uynif6h-rudra-d07b.vercel.app",
];


// CORS configuration
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Origin not allowed by CORS"));
    },
    credentials: true,
  })
);

// Health check: confirms that Express is responding.
// It does not independently verify MongoDB connectivity.
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Quick Show server is running",
  });
});

// Clerk authentication middleware
app.use(clerkMiddleware());

// Parse JSON request bodies.
// Keep any Stripe webhook that needs express.raw()
// registered before express.json().
app.use(express.json());

// Ensure MongoDB is connected before accessing database routes.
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

// API routes
app.use("/api/show", ensureDB, showRouter);
app.use("/api/booking", ensureDB, bookingRouter);
app.use("/api/admin", ensureDB, adminRouter);
app.use("/api/user", ensureDB, userRouter);
// TMDB movie trailers
app.use("/api/trailers", trailerRouter);

// Root route
app.get("/", (req, res) => {
  res.status(200).send("Quick Show server is running");
});

// Start the local development server.
// Vercel imports the Express app instead.
if (!process.env.VERCEL) {
  connectDB()
    .then(() => {
      app.listen(port, () => {
        console.log(`Server listening on port ${port}`);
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

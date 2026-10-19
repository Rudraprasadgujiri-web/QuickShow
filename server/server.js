
import dns from "node:dns";
import https from "node:https";
import express from "express";
import cors from "cors";
import "dotenv/config";

import connectDB from "./configs/db.js";
import { clerkMiddleware } from "@clerk/express";
import { serve } from "inngest/express";
import { inngest, functions } from "./inngest/index.js";

import showRouter from "./routes/showRoutes.js";
import bookingRouter from "./routes/bookingRoutes.js";
import adminRouter from "./routes/adminRoutes.js";
import userRouter from "./routes/userRoutes.js";
import { stripeWebhooks } from "./controllers/stripeWebhooks.js";

// Network configuration
dns.setServers(["8.8.8.8", "8.8.4.4"]);

https.globalAgent.options.minVersion = "TLSv1.2";
https.globalAgent.options.maxVersion = "TLSv1.2";

const app = express();
const port = process.env.PORT || 3000;

// Validate required Clerk configuration without logging secrets.
if (!process.env.CLERK_PUBLISHABLE_KEY) {
    console.warn("CLERK_PUBLISHABLE_KEY is missing.");
}

if (!process.env.CLERK_SECRET_KEY) {
    console.warn("CLERK_SECRET_KEY is missing.");
}

// Allowed frontend origins
const allowedOrigins = [
    "http://localhost:5173",
    "https://quick-show-d3be.vercel.app",
];

app.use(
    cors({
        origin: (origin, callback) => {
            if (
                !origin ||
                allowedOrigins.includes(origin) ||
                /^https:\/\/quick-show-d3be-[a-z0-9-]+-rudra-d07b\.vercel\.app$/.test(
                    origin
                )
            ) {
                return callback(null, true);
            }

            return callback(
                new Error("Not allowed by CORS: " + origin)
            );
        },
        credentials: true,
    })
);

// Stripe webhook requires the raw request body.
app.use(
    "/api/stripe",
    express.raw({ type: "application/json" }),
    stripeWebhooks
);

// Parse JSON for other API routes.
app.use(express.json());

// Register Clerk middleware before protected API routes.
app.use(clerkMiddleware());

// Basic route
app.get("/", (req, res) => {
    res.send("Server is Live!");
});

// Health check
app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "Server is Live!",
    });
});

// Inngest
app.use(
    "/api/inngest",
    serve({
        client: inngest,
        functions,
    })
);

// API routes
app.use("/api/show", showRouter);
app.use("/api/booking", bookingRouter);
app.use("/api/admin", adminRouter);
app.use("/api/user", userRouter);

// Start local server outside Vercel.
if (!process.env.VERCEL) {
    await connectDB();

    app.listen(port, () => {
        console.log(`Server listening at http://localhost:${port}`);
    });
}

// Vercel serverless export
export default app;

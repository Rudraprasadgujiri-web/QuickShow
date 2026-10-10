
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

// Network configuration — apply before making requests
dns.setServers(["8.8.8.8", "8.8.4.4"]);

https.globalAgent.options.minVersion = "TLSv1.2";
https.globalAgent.options.maxVersion = "TLSv1.2";

const app = express();
const port = process.env.PORT || 3000;

// Connect to MongoDB
await connectDB();


// STRIPE WEBHOOK
// IMPORTANT: Keep this BEFORE express.json()
// ===============================
app.use(
  '/api/stripe',
  express.raw({ type: 'application/json' }),
  stripeWebhooks
);

// ===============================
// MIDDLEWARE
// ===============================
app.use(express.json());


app.use(
  cors({
    origin: [
      'http://localhost:5173',
      'https://quick-show-d3be.vercel.app'
    ],
    credentials: true
  })
);

app.use(clerkMiddleware());

// ===============================
// BASIC ROUTE
// ===============================
app.get('/', (req, res) => {
  res.send('Server is Live!');
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'Server is Live!'
  });
});

// ===============================
// INNGEST
// ===============================
app.use(
  '/api/inngest',
  serve({
    client: inngest,
    functions
  })
);

// ===============================
// API ROUTES
// ===============================
app.use('/api/show', showRouter);

app.use('/api/booking', bookingRouter);

app.use('/api/admin', adminRouter);

app.use('/api/user', userRouter);

// ===============================
// LOCAL DEVELOPMENT
// ===============================
// Vercel does NOT need app.listen().
// This runs only when you start the server locally.
if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`Server listening at http://localhost:${port}`);
  });
}

// ===============================
// VERCEL EXPORT
// ===============================
export default app;

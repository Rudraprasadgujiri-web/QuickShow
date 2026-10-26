
import mongoose from "mongoose";

const cacheKey = "mongooseCache";

if (!globalThis[cacheKey]) {
  globalThis[cacheKey] = {
    connection: null,
    promise: null,
  };
}

const cached = globalThis[cacheKey];

const connectDB = async () => {
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    throw new Error(
      "MONGODB_URI is missing from environment variables"
    );
  }

  // Reuse an existing MongoDB connection.
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  // Clear stale connections.
  if (mongoose.connection.readyState === 0) {
    cached.connection = null;
    cached.promise = null;
  }

  // Reuse an in-progress connection attempt.
  if (!cached.promise) {
    cached.promise = mongoose
      .connect(mongoUri, {
        serverSelectionTimeoutMS: 15000,
        bufferCommands: false,
      })
      .then(() => {
        cached.connection = mongoose.connection;

        console.log("MongoDB connected successfully");

        return cached.connection;
      })
      .catch((error) => {
        cached.connection = null;
        cached.promise = null;

        console.error("MongoDB connection failed:", {
          name: error.name,
          message: error.message,
          code: error.code,
        });

        throw error;
      });
  }

  return cached.promise;
};

export default connectDB;

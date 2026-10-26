
import React, { useEffect, useState } from "react";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";

// Customer components
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import Loading from "./components/Loading";
import LoadingScreen from "./components/LoadingScreen";

// Customer pages
import Home from "./pages/Home";
import Movies from "./pages/Movies";
import MovieDetails from "./pages/MovieDetails";
import SeatLayout from "./pages/SeatLayout";
import MyBookings from "./pages/MyBookings";
import Favorite from "./pages/Favorite";
import Profile from "./pages/Profile.jsx";

// Admin pages
import Layout from "./pages/admin/Layout";
import Dashboard from "./pages/admin/Dashboard";
import AddShows from "./pages/admin/AddShows.jsx";
import ListShows from "./pages/admin/ListShows";
import ListBookings from "./pages/admin/ListBookings";
import ManageMovies from "./pages/admin/ManageMovies.jsx";
import ScanTickets from "./pages/admin/ScanTickets.jsx";

// Clerk authentication
import {
  SignIn,
  SignUp,
  useAuth,
} from "@clerk/clerk-react";

// Application context
import { useAppContext } from "./context/AppContext";

// Notifications
import { Toaster } from "react-hot-toast";

// Animation settings
const LOADER_DURATION = 4000;
const LOADER_FADE_DURATION = 1000;

// Authentication screen
const AuthScreen = ({
  mode = "sign-in",
  redirectUrl = "/",
}) => {
  const isSignUp = mode === "sign-up";

  return (
    <div className="min-h-screen bg-[#09090f] px-4 py-24 flex items-center justify-center">
      <div className="w-full max-w-md flex flex-col items-center">
        <h1 className="text-3xl font-bold text-white mb-2">
          Quick Show
        </h1>

        <p className="text-gray-400 text-sm text-center mb-3">
          {isSignUp
            ? "Create your account to book movie tickets."
            : "Welcome back! Sign in to continue."}
        </p>

        <p className="text-gray-500 text-xs text-center mb-8">
          {isSignUp
            ? "Register using your mobile number and verify it with an OTP."
            : "Use your mobile number and password, or another enabled sign-in method."}
        </p>

        <div className="w-full flex justify-center">
          {isSignUp ? (
            <SignUp
              routing="hash"
              signInUrl="/login"
              fallbackRedirectUrl={redirectUrl}
              appearance={{
                elements: {
                  card: {
                    boxShadow:
                      "0 12px 40px rgba(0, 0, 0, 0.25)",
                  },
                },
              }}
            />
          ) : (
            <SignIn
              routing="hash"
              signUpUrl="/sign-up"
              fallbackRedirectUrl={redirectUrl}
              appearance={{
                elements: {
                  card: {
                    boxShadow:
                      "0 12px 40px rgba(0, 0, 0, 0.25)",
                  },
                },
              }}
            />
          )}
        </div>

        <p className="mt-6 text-xs text-gray-500 text-center">
          Your account is securely protected by Clerk.
        </p>
      </div>
    </div>
  );
};

const App = () => {
  const location = useLocation();
  const { user } = useAppContext();
  const { isLoaded, isSignedIn } = useAuth();

  const isAdminRoute =
    location.pathname.startsWith("/admin");

  const [showLoader, setShowLoader] = useState(true);
  const [loaderExiting, setLoaderExiting] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => {
      setLoaderExiting(true);
    }, LOADER_DURATION);

    const removeTimer = setTimeout(() => {
      setShowLoader(false);
    }, LOADER_DURATION + LOADER_FADE_DURATION);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, []);

  const signedIn = isLoaded && isSignedIn;

  return (
    <>
      <Toaster position="top-right" />

      {/* Cinematic loading screen */}
      {showLoader && (
        <LoadingScreen
          message="Preparing your cinematic experience..."
          exiting={loaderExiting}
        />
      )}

      {/* Customer navigation */}
      {!isAdminRoute && <Navbar />}

      <Routes>
        {/* PUBLIC CUSTOMER ROUTES */}

        <Route path="/" element={<Home />} />

        <Route path="/movies" element={<Movies />} />

        <Route
          path="/movies/:id"
          element={<MovieDetails />}
        />

        <Route
          path="/movies/:id/:date"
          element={<SeatLayout />}
        />

        <Route
          path="/my-bookings"
          element={<MyBookings />}
        />

        <Route
          path="/favorite"
          element={<Favorite />}
        />

        {/* LOGIN */}

        <Route
          path="/login"
          element={
            !isLoaded ? (
              <Loading />
            ) : signedIn ? (
              <Navigate to="/" replace />
            ) : (
              <AuthScreen
                mode="sign-in"
                redirectUrl="/"
              />
            )
          }
        />

        {/* REGISTRATION */}

        <Route
          path="/sign-up"
          element={
            !isLoaded ? (
              <Loading />
            ) : signedIn ? (
              <Navigate to="/" replace />
            ) : (
              <AuthScreen
                mode="sign-up"
                redirectUrl="/"
              />
            )
          }
        />

        {/* USER PROFILE */}

        <Route
          path="/profile"
          element={
            !isLoaded ? (
              <Loading />
            ) : signedIn ? (
              user ? (
                <Profile />
              ) : (
                <Loading />
              )
            ) : (
              <AuthScreen
                mode="sign-in"
                redirectUrl="/profile"
              />
            )
          }
        />

        <Route
          path="/loading/:nextUrl"
          element={<Loading />}
        />

        {/* ADMIN ROUTES */}

        <Route
          path="/admin/*"
          element={
            !isLoaded ? (
              <Loading />
            ) : signedIn ? (
              <Layout />
            ) : (
              <AuthScreen
                mode="sign-in"
                redirectUrl="/admin"
              />
            )
          }
        >
          <Route index element={<Dashboard />} />

          <Route
            path="add-shows"
            element={<AddShows />}
          />

          <Route
            path="list-shows"
            element={<ListShows />}
          />

          <Route
            path="list-bookings"
            element={<ListBookings />}
          />

          <Route
            path="manage-movies"
            element={<ManageMovies />}
          />

          <Route
            path="scan-tickets"
            element={<ScanTickets />}
          />

          <Route
            path="profile"
            element={<Profile />}
          />
        </Route>
      </Routes>

      {/* Customer footer */}
      {!isAdminRoute && <Footer />}
    </>
  );
};

export default App;

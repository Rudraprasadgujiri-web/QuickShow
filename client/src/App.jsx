
import React, { useEffect, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";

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

// Admin pages
import Layout from "./pages/admin/Layout";
import Dashboard from "./pages/admin/Dashboard";
import AddShows from "./pages/admin/AddShows.jsx";
import ListShows from "./pages/admin/ListShows";
import ListBookings from "./pages/admin/ListBookings";
import ManageMovies from "./pages/admin/ManageMovies.jsx";
import ScanTickets from "./pages/admin/ScanTickets.jsx";

// Authentication and utilities
import { useAppContext } from "./context/AppContext";
import { SignIn } from "@clerk/clerk-react";
import { Toaster } from "react-hot-toast";

// Animation settings
const LOADER_DURATION = 4000;
const LOADER_FADE_DURATION = 1000;

// Total duration: 8 seconds

const App = () => {
  const location = useLocation();

  const isAdminRoute =
    location.pathname.startsWith("/admin");

  const { user } = useAppContext();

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
        {/* CUSTOMER ROUTES */}

        <Route path="/" element={<Home />} />
        <Route path="/movies" element={<Movies />} />
        <Route path="/movies/:id" element={<MovieDetails />} />
        <Route
          path="/movies/:id/:date"
          element={<SeatLayout />}
        />
        <Route
          path="/my-bookings"
          element={<MyBookings />}
        />
        <Route path="/favorite" element={<Favorite />} />
        <Route
          path="/loading/:nextUrl"
          element={<Loading />}
        />

        {/* ADMIN ROUTES */}

        <Route
          path="/admin/*"
          element={
            user ? (
              <Layout />
            ) : (
              <div className="flex min-h-screen items-center justify-center bg-black">
                <SignIn fallbackRedirectUrl="/admin" />
              </div>
            )
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="add-shows" element={<AddShows />} />
          <Route path="list-shows" element={<ListShows />} />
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
        </Route>
      </Routes>

      {/* Customer footer */}
      {!isAdminRoute && <Footer />}
    </>
  );
};

export default App;

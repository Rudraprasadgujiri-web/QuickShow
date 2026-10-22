
import React, { lazy, Suspense } from "react";
import { Route, Routes, useLocation } from "react-router-dom";

// Shared components
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import { useAppContext } from "./context/AppContext";
import { SignIn } from "@clerk/clerk-react";
import { Toaster } from "react-hot-toast";

// Lazy-loaded customer pages
const Home = lazy(() => import("./pages/Home"));
const Movies = lazy(() => import("./pages/Movies"));
const MovieDetails = lazy(() => import("./pages/MovieDetails"));
const SeatLayout = lazy(() => import("./pages/SeatLayout"));
const MyBookings = lazy(() => import("./pages/MyBookings"));
const Favorite = lazy(() => import("./pages/Favorite"));
const Loading = lazy(() => import("./components/Loading"));

// Lazy-loaded admin pages
const Layout = lazy(() => import("./pages/admin/Layout"));
const Dashboard = lazy(() => import("./pages/admin/Dashboard"));
const AddShows = lazy(() => import("./pages/admin/AddShows.jsx"));
const ListShows = lazy(() => import("./pages/admin/ListShows"));
const ListBookings = lazy(() => import("./pages/admin/ListBookings"));
const ManageMovies = lazy(() => import("./pages/admin/ManageMovies.jsx"));
const ScanTickets = lazy(() => import("./pages/admin/ScanTickets.jsx"));

// Lightweight fallback while downloading page chunks
const PageLoader = () => (
  <div
    role="status"
    aria-live="polite"
    className="flex min-h-[60vh] items-center justify-center bg-[#09090b]"
  >
    <div className="flex flex-col items-center gap-3">
      <div className="h-9 w-9 animate-spin rounded-full border-4 border-white/15 border-t-[#f43f68]" />
      <p className="text-sm text-gray-300">
        Loading Quick Show...
      </p>
    </div>
  </div>
);

const App = () => {
  const location = useLocation();
  const { user } = useAppContext();

  const isAdminRoute =
    location.pathname === "/admin" ||
    location.pathname.startsWith("/admin/");

  return (
    <>
      <Toaster position="top-right" />

      {!isAdminRoute && <Navbar />}

      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Customer routes */}
          <Route path="/" element={<Home />} />
          <Route path="/movies" element={<Movies />} />
          <Route path="/movies/:id" element={<MovieDetails />} />
          <Route path="/movies/:id/:date" element={<SeatLayout />} />
          <Route path="/my-bookings" element={<MyBookings />} />
          <Route path="/favorite" element={<Favorite />} />
          <Route path="/loading/:nextUrl" element={<Loading />} />

          {/* Admin routes */}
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
            <Route path="list-bookings" element={<ListBookings />} />
            <Route path="manage-movies" element={<ManageMovies />} />
            <Route path="scan-tickets" element={<ScanTickets />} />
          </Route>
        </Routes>
      </Suspense>

      {!isAdminRoute && <Footer />}
    </>
  );
};

export default App;

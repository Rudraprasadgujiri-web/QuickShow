
import React from 'react';
import Navbar from './components/Navbar';
import { Route, Routes, useLocation } from 'react-router-dom';

import Home from './pages/Home';
import Movies from './pages/Movies';
import MovieDetails from './pages/MovieDetails';
import SeatLayout from './pages/SeatLayout';
import MyBookings from './pages/MyBookings';
import Favorite from './pages/Favorite';

import { Toaster } from 'react-hot-toast';
import Footer from './components/Footer';

import Layout from './pages/admin/Layout';
import Dashboard from './pages/admin/Dashboard';
import AddShows from './pages/admin/AddShows.jsx';
import ListShows from './pages/admin/ListShows';
import ListBookings from './pages/admin/ListBookings';
import ManageMovies from './pages/admin/ManageMovies.jsx';

import { useAppContext } from './context/AppContext';
import { SignIn } from '@clerk/clerk-react';
import Loading from './components/Loading';

const App = () => {
    const location = useLocation();
    const isAdminRoute = location.pathname.startsWith('/admin');

    const { user } = useAppContext();

    return (
        <>
            <Toaster position="top-right" />

            {!isAdminRoute && <Navbar />}

            <Routes>
                {/* Customer pages */}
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
                    path="/loading/:nextUrl"
                    element={<Loading />}
                />

                <Route
                    path="/favorite"
                    element={<Favorite />}
                />

                {/* Admin pages */}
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
                </Route>
            </Routes>

            {!isAdminRoute && <Footer />}
        </>
    );
};

export default App;

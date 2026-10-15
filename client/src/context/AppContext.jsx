import {
    createContext,
    useContext,
    useCallback,
    useEffect,
    useState,
} from "react";

import axios from "axios";
import { useAuth, useUser } from "@clerk/clerk-react";
import { useLocation, useNavigate } from "react-router-dom";

// --------------------------------------------------
// Axios configuration
// --------------------------------------------------

axios.defaults.baseURL = import.meta.env.VITE_BASE_URL;

export const AppContext = createContext(null);

export const DEFAULT_LOCATION = {
    city: "Mumbai",
    country: "India",
};

export const COUNTRIES_API =
    "https://countriesnow.space/api/v0.1";

// --------------------------------------------------
// App Provider
// --------------------------------------------------

export const AppProvider = ({ children }) => {
    // Admin state
    const [isAdmin, setIsAdmin] = useState(false);
    const [isAdminLoading, setIsAdminLoading] = useState(true);

    // Movie and favorite state
    const [shows, setShows] = useState([]);
    const [favoriteMovies, setFavoriteMovies] = useState([]);

    // Country and city state
    const [countries, setCountries] = useState([]);
    const [cities, setCities] = useState([]);
    const [loadingCountries, setLoadingCountries] = useState(false);
    const [loadingCities, setLoadingCities] = useState(false);
    const [locationError, setLocationError] = useState("");

    // Load the saved location
    const [selectedLocation, setSelectedLocation] = useState(() => {
        try {
            const saved = localStorage.getItem("quickshow-location");

            if (saved) {
                const parsed = JSON.parse(saved);

                if (parsed?.city && parsed?.country) {
                    return {
                        city: parsed.city,
                        country: parsed.country,
                    };
                }
            }
        } catch (error) {
            console.error("Could not load saved location:", error);
        }

        return DEFAULT_LOCATION;
    });

    // Clerk authentication state
    const { user, isLoaded: isUserLoaded } = useUser();

    const {
        getToken,
        isLoaded: isAuthLoaded,
        isSignedIn,
    } = useAuth();

    const location = useLocation();
    const navigate = useNavigate();

    const image_base_url = import.meta.env.VITE_TMDB_IMAGE_BASE_URL;

    // --------------------------------------------------
    // Authentication headers
    // --------------------------------------------------

    const getAuthHeaders = useCallback(async () => {
        if (!isAuthLoaded || !isSignedIn) {
            throw new Error("Please sign in to continue.");
        }

        const token = await getToken();

        if (!token) {
            throw new Error(
                "No valid session token was returned. Please sign in again."
            );
        }

        return {
            Authorization: `Bearer ${token}`,
        };
    }, [getToken, isAuthLoaded, isSignedIn]);

    // --------------------------------------------------
    // Check admin authorization
    //
    // Called by the admin Layout component only.
    // --------------------------------------------------

    const fetchIsAdmin = useCallback(async () => {
        if (!isAuthLoaded || !isUserLoaded) {
            return false;
        }

        if (!isSignedIn || !user) {
            setIsAdmin(false);
            setIsAdminLoading(false);
            return false;
        }

        setIsAdminLoading(true);

        try {
            const headers = await getAuthHeaders();

            const response = await axios.get("/api/admin/is-admin", {
                headers,
            });

            const data = response.data;

            // Must match the backend response.
            const adminStatus =
                data?.success === true &&
                data?.isAdmin === true;

            setIsAdmin(adminStatus);

            return adminStatus;
        } catch (error) {
            console.error("Admin authorization check failed:", {
                status: error.response?.status,
                message:
                    error.response?.data?.message || error.message,
            });

            setIsAdmin(false);

            return false;
        } finally {
            setIsAdminLoading(false);
        }
    }, [
        isAuthLoaded,
        isUserLoaded,
        isSignedIn,
        user,
        getAuthHeaders,
    ]);

    // Reset admin state when the signed-in account changes.
    useEffect(() => {
        if (!isAuthLoaded || !isUserLoaded) {
            setIsAdminLoading(true);
            return;
        }

        setIsAdmin(false);
        setIsAdminLoading(Boolean(isSignedIn && user));
    }, [
        isAuthLoaded,
        isUserLoaded,
        isSignedIn,
        user?.id,
        user,
    ]);

    // --------------------------------------------------
    // Fetch countries
    // --------------------------------------------------

    const fetchCountries = useCallback(async () => {
        setLoadingCountries(true);
        setLocationError("");

        try {
            const { data } = await axios.get(
                `${COUNTRIES_API}/countries/iso`
            );

            if (data.error) {
                throw new Error(
                    data.msg || "Could not load countries."
                );
            }

            const names = (data.data || [])
                .map((item) => item.name)
                .filter(Boolean)
                .sort((a, b) => a.localeCompare(b));

            setCountries(names);
        } catch (error) {
            console.error("Country API error:", error.message);

            setLocationError(
                "Could not load countries. Please try again."
            );
        } finally {
            setLoadingCountries(false);
        }
    }, []);

    // --------------------------------------------------
    // Fetch cities
    // --------------------------------------------------

    const fetchCities = useCallback(async (country) => {
        if (!country) {
            setCities([]);
            return;
        }

        setLoadingCities(true);
        setLocationError("");

        try {
            const { data } = await axios.post(
                `${COUNTRIES_API}/countries/cities`,
                { country }
            );

            if (data.error) {
                throw new Error(
                    data.msg || "Could not load cities."
                );
            }

            const names = (data.data || [])
                .filter(Boolean)
                .sort((a, b) => a.localeCompare(b));

            setCities(names);
        } catch (error) {
            console.error("City API error:", error.message);

            setCities([]);
            setLocationError(
                "Could not load cities. Please try again."
            );
        } finally {
            setLoadingCities(false);
        }
    }, []);

    // --------------------------------------------------
    // Update selected location
    // --------------------------------------------------

    const updateLocation = useCallback((city, country) => {
        if (!city || !country) return;

        const nextLocation = { city, country };

        setSelectedLocation(nextLocation);

        try {
            localStorage.setItem(
                "quickshow-location",
                JSON.stringify(nextLocation)
            );
        } catch (error) {
            console.error("Could not save location:", error);
        }
    }, []);

    // --------------------------------------------------
    // Fetch public shows
    // --------------------------------------------------

    const fetchShows = useCallback(async () => {
        try {
            const { data } = await axios.get("/api/show/all");

            if (data.success) {
                setShows(data.shows || []);
            } else {
                console.error(
                    "Fetch shows failed:",
                    data.message || "Unknown error"
                );
            }
        } catch (error) {
            console.error("Fetch shows error:", {
                status: error.response?.status,
                message:
                    error.response?.data?.message || error.message,
            });
        }
    }, []);

    // --------------------------------------------------
    // Fetch user's favorite movies
    // --------------------------------------------------

    const fetchFavoriteMovies = useCallback(async () => {
        if (!isAuthLoaded || !isUserLoaded) {
            return;
        }

        if (!isSignedIn || !user) {
            setFavoriteMovies([]);
            return;
        }

        try {
            const headers = await getAuthHeaders();

            const { data } = await axios.get(
                "/api/user/favorites",
                { headers }
            );

            if (data.success) {
                setFavoriteMovies(data.movies || []);
            } else {
                console.error(
                    "Fetch favorites failed:",
                    data.message || "Unknown error"
                );
            }
        } catch (error) {
            console.error("Fetch favorites error:", {
                status: error.response?.status,
                message:
                    error.response?.data?.message || error.message,
            });
        }
    }, [
        isAuthLoaded,
        isUserLoaded,
        isSignedIn,
        user,
        getAuthHeaders,
    ]);

    // --------------------------------------------------
    // Initial data loading
    // --------------------------------------------------

    useEffect(() => {
        fetchCountries();
    }, [fetchCountries]);

    useEffect(() => {
        fetchCities(selectedLocation.country);
    }, [selectedLocation.country, fetchCities]);

    useEffect(() => {
        fetchShows();
    }, [fetchShows]);

    // Load favorites when authentication becomes available.
    // Admin authorization is checked by Layout.jsx only.
    useEffect(() => {
        if (!isAuthLoaded || !isUserLoaded) {
            return;
        }

        if (isSignedIn && user) {
            fetchFavoriteMovies();
        } else {
            setFavoriteMovies([]);
        }
    }, [
        isAuthLoaded,
        isUserLoaded,
        isSignedIn,
        user?.id,
        fetchFavoriteMovies,
    ]);

    // --------------------------------------------------
    // Context values
    // --------------------------------------------------

    const value = {
        axios,

        // Authentication
        user,
        getToken,
        getAuthHeaders,
        navigate,

        // Admin
        isAdmin,
        isAdminLoading,
        fetchIsAdmin,

        // Shows and favorites
        shows,
        favoriteMovies,
        fetchFavoriteMovies,
        image_base_url,

        // Location
        selectedLocation,
        updateLocation,
        countries,
        cities,
        loadingCountries,
        loadingCities,
        locationError,
        fetchCities,
    };

    return (
        <AppContext.Provider value={value}>
            {children}
        </AppContext.Provider>
    );
};

// --------------------------------------------------
// Custom context hook
// --------------------------------------------------

export const useAppContext = () => {
    const context = useContext(AppContext);

    if (!context) {
        throw new Error(
            "useAppContext must be used inside AppProvider."
        );
    }

    return context;
};
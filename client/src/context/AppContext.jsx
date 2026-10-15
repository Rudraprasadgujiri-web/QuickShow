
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
import toast from "react-hot-toast";

axios.defaults.baseURL = import.meta.env.VITE_BASE_URL;

export const AppContext = createContext();

export const DEFAULT_LOCATION = {
    city: "Mumbai",
    country: "India",
};

export const COUNTRIES_API =
    "https://countriesnow.space/api/v0.1";

export const AppProvider = ({ children }) => {
    const [isAdmin, setIsAdmin] = useState(false);
    const [shows, setShows] = useState([]);
    const [favoriteMovies, setFavoriteMovies] = useState([]);

    const [countries, setCountries] = useState([]);
    const [cities, setCities] = useState([]);
    const [loadingCountries, setLoadingCountries] = useState(false);
    const [loadingCities, setLoadingCities] = useState(false);
    const [locationError, setLocationError] = useState("");

    const [selectedLocation, setSelectedLocation] = useState(() => {
        try {
            const saved = localStorage.getItem("quickshow-location");

            if (saved) {
                const savedLocation = JSON.parse(saved);

                if (savedLocation?.city && savedLocation?.country) {
                    return {
                        city: savedLocation.city,
                        country: savedLocation.country,
                    };
                }
            }
        } catch (error) {
            console.error("Could not load saved location:", error);
        }

        return DEFAULT_LOCATION;
    });

    const image_base_url = import.meta.env.VITE_TMDB_IMAGE_BASE_URL;

    const { user, isLoaded: isUserLoaded } = useUser();
    const {
        getToken,
        isLoaded: isAuthLoaded,
        isSignedIn,
    } = useAuth();

    const location = useLocation();
    const navigate = useNavigate();

    // Fetch available countries.
    const fetchCountries = useCallback(async () => {
        setLoadingCountries(true);
        setLocationError("");

        try {
            const { data } = await axios.get(
                `${COUNTRIES_API}/countries/iso`
            );

            if (data.error) {
                throw new Error(data.msg || "Could not load countries.");
            }

            const countryNames = (data.data || [])
                .map((item) => item.name)
                .filter(Boolean)
                .sort((a, b) => a.localeCompare(b));

            setCountries(countryNames);
        } catch (error) {
            console.error("Country API error:", error.message);
            setLocationError(
                "Could not load countries. Please try again."
            );
        } finally {
            setLoadingCountries(false);
        }
    }, []);

    // Fetch cities for a country.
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
                throw new Error(data.msg || "Could not load cities.");
            }

            const cityNames = (data.data || [])
                .filter(Boolean)
                .sort((a, b) => a.localeCompare(b));

            setCities(cityNames);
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

    // Update and persist the selected city and country.
    const updateLocation = useCallback((city, country) => {
        if (!city || !country) return;

        const newLocation = { city, country };

        setSelectedLocation(newLocation);

        try {
            localStorage.setItem(
                "quickshow-location",
                JSON.stringify(newLocation)
            );
        } catch (error) {
            console.error("Could not save location:", error);
        }
    }, []);

    // Get the current Clerk session token.
    const getAuthHeaders = useCallback(async () => {
        const token = await getToken();

        if (!token) {
            throw new Error(
                "No Clerk session token is available. Please sign in again."
            );
        }

        return {
            Authorization: `Bearer ${token}`,
        };
    }, [getToken]);

    // Check whether the signed-in user is an administrator.
    const fetchIsAdmin = useCallback(async () => {
        if (!isAuthLoaded || !isUserLoaded || !isSignedIn || !user) {
            setIsAdmin(false);
            return;
        }

        try {
            const headers = await getAuthHeaders();

            const { data } = await axios.get(
                "/api/admin/is-admin",
                { headers }
            );

            const adminStatus =
                data.success === true && data.isAdmin === true;

            setIsAdmin(adminStatus);

            if (!adminStatus && location.pathname.startsWith("/admin")) {
                navigate("/");
                toast.error(
                    "You are not authorized to access the admin dashboard."
                );
            }
        } catch (error) {
            const status = error.response?.status;

            console.error("Admin status check failed:", {
                status,
                message:
                    error.response?.data?.message || error.message,
            });

            setIsAdmin(false);

            if (status === 401) {
                toast.error("Your session has expired. Please sign in again.");
            }
        }
    }, [
        getAuthHeaders,
        isAuthLoaded,
        isUserLoaded,
        isSignedIn,
        user,
        location.pathname,
        navigate,
    ]);

    // Fetch public movie/show data.
    const fetchShows = useCallback(async () => {
        try {
            const { data } = await axios.get("/api/show/all");

            if (data.success) {
                setShows(data.shows || []);
            } else {
                console.error("Fetch shows failed:", data.message);
            }
        } catch (error) {
            console.error(
                "Fetch shows error:",
                error.response?.data?.message || error.message
            );
        }
    }, []);

    // Fetch favorite movies for the signed-in user.
    const fetchFavoriteMovies = useCallback(async () => {
        if (!isAuthLoaded || !isUserLoaded || !isSignedIn || !user) {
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
                    data.message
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
        getAuthHeaders,
        isAuthLoaded,
        isUserLoaded,
        isSignedIn,
        user,
    ]);

    // Load countries once.
    useEffect(() => {
        fetchCountries();
    }, [fetchCountries]);

    // Load cities whenever the selected country changes.
    useEffect(() => {
        fetchCities(selectedLocation.country);
    }, [selectedLocation.country, fetchCities]);

    // Load shows once.
    useEffect(() => {
        fetchShows();
    }, [fetchShows]);

    // Load authenticated data only after Clerk finishes loading.
    useEffect(() => {
        if (!isAuthLoaded || !isUserLoaded) return;

        if (isSignedIn && user) {
            fetchIsAdmin();
            fetchFavoriteMovies();
        } else {
            setIsAdmin(false);
            setFavoriteMovies([]);
        }
    }, [
        isAuthLoaded,
        isUserLoaded,
        isSignedIn,
        user,
        fetchIsAdmin,
        fetchFavoriteMovies,
    ]);

    const value = {
        axios,
        fetchIsAdmin,
        user,
        getToken,
        navigate,
        isAdmin,
        shows,
        favoriteMovies,
        fetchFavoriteMovies,
        image_base_url,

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

export const useAppContext = () => useContext(AppContext);


import { createContext, useContext, useEffect, useState } from "react";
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

export const COUNTRIES_API = "https://countriesnow.space/api/v0.1";

export const AppProvider = ({ children }) => {
    const [isAdmin, setIsAdmin] = useState(false);
    const [shows, setShows] = useState([]);
    const [favoriteMovies, setFavoriteMovies] = useState([]);

    // Global country and city data
    const [countries, setCountries] = useState([]);
    const [cities, setCities] = useState([]);
    const [loadingCountries, setLoadingCountries] = useState(false);
    const [loadingCities, setLoadingCities] = useState(false);
    const [locationError, setLocationError] = useState("");

    // Restore the saved location or default to Mumbai, India.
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

    const { user } = useUser();
    const { getToken } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();

    // Fetch available countries from the API.
    const fetchCountries = async () => {
        setLoadingCountries(true);
        setLocationError("");

        try {
            const { data } = await axios.get(
                `${COUNTRIES_API}/countries/iso`
            );

            if (data.error) {
                throw new Error(data.msg || "Could not load countries");
            }

            const countryNames = (data.data || [])
                .map((item) => item.name)
                .filter(Boolean)
                .sort((a, b) => a.localeCompare(b));

            setCountries(countryNames);
        } catch (error) {
            console.error("Country API error:", error);
            setLocationError("Could not load countries. Please try again.");
        } finally {
            setLoadingCountries(false);
        }
    };

    // Fetch cities belonging to the selected country.
    const fetchCities = async (country) => {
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
                throw new Error(data.msg || "Could not load cities");
            }

            const cityNames = (data.data || [])
                .filter(Boolean)
                .sort((a, b) => a.localeCompare(b));

            setCities(cityNames);
        } catch (error) {
            console.error("City API error:", error);
            setCities([]);
            setLocationError("Could not load cities. Please try again.");
        } finally {
            setLoadingCities(false);
        }
    };

    const testClerkToken = async () => {
    try {
        const token = await getToken();

        if (token) {
            console.log("Clerk token retrieved successfully");
            await navigator.clipboard.writeText(token);
            console.log("Token copied to clipboard.");
        } else {
            console.log("No token available. Please log in first.");
        }
    } catch (error) {
        console.error("Unable to get Clerk token:", error);
    }
};
    // Update and persist the selected city and country.
    const updateLocation = (city, country) => {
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
    };

    const fetchIsAdmin = async () => {
        try {
            const { data } = await axios.get("/api/admin/is-admin", {
                headers: {
                    Authorization: `Bearer ${await getToken()}`,
                },
            });

            setIsAdmin(data.isAdmin);

            if (
                !data.isAdmin &&
                location.pathname.startsWith("/admin")
            ) {
                navigate("/");
                toast.error(
                    "You are not authorized to access admin dashboard"
                );
            }
        } catch (error) {
            console.error(error);
        }
    };

    const fetchShows = async () => {
        try {
            const { data } = await axios.get("/api/show/all");

            if (data.success) {
                setShows(data.shows);
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            console.error("Fetch shows error:", error);
        }
    };

    const fetchFavoriteMovies = async () => {
        try {
            const { data } = await axios.get("/api/user/favorites", {
                headers: {
                    Authorization: `Bearer ${await getToken()}`,
                },
            });

            if (data.success) {
                setFavoriteMovies(data.movies);
            } else {
                toast.error(data.message);
            }
        } catch (error) {
            console.error("Fetch favorites error:", error);
        }
    };

    // Load countries when the application starts.
    useEffect(() => {
        fetchCountries();
    }, []);

    // Load cities for the saved/default country.
    useEffect(() => {
        fetchCities(selectedLocation.country);
    }, []);

    useEffect(() => {
        fetchShows();
    }, []);

    useEffect(() => {
        if (user) {
            fetchIsAdmin();
            fetchFavoriteMovies();
        }
    }, [user]);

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

        // Location data and functions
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

        {/* Temporary button for API testing */}
        <button
            type="button"
            onClick={testClerkToken}
            style={{
                position: "fixed",
                bottom: "16px",
                right: "16px",
                zIndex: 9999,
                padding: "10px 16px",
                backgroundColor: "#2563eb",
                color: "#ffffff",
                border: "none",
                borderRadius: "6px",
                cursor: "pointer",
            }}
        >
            Get Test Token
        </button>
    </AppContext.Provider>
);
}

export const useAppContext = () => useContext(AppContext);

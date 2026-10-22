
import {
    createContext,
    useContext,
    useCallback,
    useEffect,
    useMemo,
    useState,
} from "react";

import axios from "axios";
import { useAuth, useUser } from "@clerk/clerk-react";
import { useNavigate } from "react-router-dom";

axios.defaults.baseURL = import.meta.env.VITE_BASE_URL;

export const AppContext = createContext(null);

export const DEFAULT_LOCATION = {
    city: "Mumbai",
    country: "India",
};

export const COUNTRIES_API =
    "https://countriesnow.space/api/v0.1";

const FALLBACK_COUNTRIES = ["India", "United States", "United Kingdom", "Canada", "Australia"];
const FALLBACK_INDIA_CITIES = ["Mumbai", "Pune", "Navi Mumbai", "Thane", "Delhi", "New Delhi", "Bengaluru", "Hyderabad", "Chennai", "Kolkata", "Ahmedabad", "Jaipur", "Surat", "Nagpur", "Nashik", "Lucknow", "Indore", "Chandigarh", "Bhopal", "Patna", "Kochi", "Goa"];

const getCountriesData = async (path, country) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(`${COUNTRIES_API}${path}`, {
            method: country ? "POST" : "GET",
            headers: country ? { "Content-Type": "application/json" } : undefined,
            body: country ? JSON.stringify({ country }) : undefined,
            signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Location service returned ${response.status}`);
        const data = await response.json();
        if (data.error || !Array.isArray(data.data)) {
            throw new Error(data.msg || "Invalid location service response");
        }
        return data.data;
    } finally {
        clearTimeout(timer);
    }
};

const normalizeMovie = (movie) => {
    if (!movie || typeof movie !== "object") return null;

    return {
        ...movie,
        _id: movie._id ?? movie.id ?? movie.tmdbId,
        tmdbId: movie.tmdbId ?? (
            typeof movie.id === "number" ? movie.id : undefined
        ),
        title:
            movie.title ||
            movie.original_title ||
            movie.name ||
            "Untitled",
        poster_path: movie.poster_path || null,
        backdrop_path: movie.backdrop_path || null,
        genres: Array.isArray(movie.genres) ? movie.genres : [],
        vote_average: movie.vote_average ?? movie.voteAverage ?? null,
        vote_count: movie.vote_count ?? movie.voteCount ?? 0,
        release_date: movie.release_date || "",
    };
};

const normalizeShow = (show) => {
    if (!show || typeof show !== "object") return show;

    return {
        ...show,
        movie: normalizeMovie(show.movie),
    };
};

const normalizeText = (value) =>
    typeof value === "string"
        ? value.trim().toLowerCase()
        : "";

export const AppProvider = ({ children }) => {
    const [isAdmin, setIsAdmin] = useState(false);
    const [isAdminLoading, setIsAdminLoading] = useState(true);

    const [shows, setShows] = useState([]);
    const [showsLoading, setShowsLoading] = useState(true);
    const [showsError, setShowsError] = useState("");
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

    const { user, isLoaded: isUserLoaded } = useUser();

    const {
        getToken,
        isLoaded: isAuthLoaded,
        isSignedIn,
    } = useAuth();

    const navigate = useNavigate();

    const image_base_url =
        import.meta.env.VITE_TMDB_IMAGE_BASE_URL ||
        "https://image.tmdb.org/t/p/w500";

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

        return { Authorization: `Bearer ${token}` };
    }, [getToken, isAuthLoaded, isSignedIn]);

    const fetchIsAdmin = useCallback(async () => {
        if (!isAuthLoaded || !isUserLoaded) return false;

        if (!isSignedIn || !user) {
            setIsAdmin(false);
            setIsAdminLoading(false);
            return false;
        }

        setIsAdminLoading(true);

        try {
            const headers = await getAuthHeaders();

            const { data } = await axios.get(
                "/api/admin/is-admin",
                { headers }
            );

            const adminStatus =
                data?.success === true && data?.isAdmin === true;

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

    useEffect(() => {
        if (!isAuthLoaded || !isUserLoaded) {
            setIsAdminLoading(true);
            return;
        }

        setIsAdmin(false);
        setIsAdminLoading(Boolean(isSignedIn && user));
    }, [isAuthLoaded, isUserLoaded, isSignedIn, user]);

    const fetchCountries = useCallback(async () => {
        setLoadingCountries(true);
        setLocationError("");
        try {
            const results = await getCountriesData("/countries/iso");
            const names = results.map((item) => item?.name).filter(Boolean);
            setCountries([...new Set([...FALLBACK_COUNTRIES, ...names])].sort((a, b) => a.localeCompare(b)));
        } catch (error) {
            console.error("Country API error:", error);
            setCountries(FALLBACK_COUNTRIES);
            setLocationError("Location service is temporarily unavailable. You can still choose a listed country.");
        } finally {
            setLoadingCountries(false);
        }
    }, []);

    const fetchCities = useCallback(async (country) => {
        if (!country) {
            setCities([]);
            return;
        }
        setLoadingCities(true);
        setLocationError("");
        // Clear previous country's cities before loading new ones.
        setCities(country === "India" ? FALLBACK_INDIA_CITIES : []);
        try {
            const results = await getCountriesData("/countries/cities", country);
            const names = results.filter((city) => typeof city === "string" && city.trim());
            const fallback = country === "India" ? FALLBACK_INDIA_CITIES : [];
            setCities([...new Set([...fallback, ...names])].sort((a, b) => a.localeCompare(b)));
        } catch (error) {
            console.error("City API error:", error);
            setLocationError(country === "India"
                ? "Live city list unavailable. You can select one of the common Indian cities."
                : "Could not load cities for this country. Please try again.");
        } finally {
            setLoadingCities(false);
        }
    }, []);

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

    const fetchShows = useCallback(async () => {
        setShowsLoading(true);
        setShowsError("");

        try {
            const { data } = await axios.get("/api/show/all");

            if (!data?.success) {
                throw new Error(data?.message || "Could not load shows.");
            }

            const normalizedShows = (data.shows || [])
                .map(normalizeShow)
                .filter(Boolean);

            if (import.meta.env.DEV) {
                console.log("[Quick Show] /api/show/all:", data);
                console.log("[Quick Show] Total shows:", normalizedShows.length);
                console.table(
                    normalizedShows.map((show) => ({
                        movie: show.movie?.title || "Missing movie",
                        city: show.city || show.location?.city || "Missing city",
                        country: show.country || show.location?.country || "Not provided",
                        showDateTime: show.showDateTime,
                        isListed: show.movie?.isListed,
                    }))
                );
            }

            setShows(normalizedShows);
        } catch (error) {
            const message =
                error.response?.data?.message ||
                error.message ||
                "Could not load shows.";
            console.error("Fetch shows error:", message);
            setShowsError(message);
            // Keep the last successfully loaded shows on a refresh failure.
        } finally {
            setShowsLoading(false);
        }
    }, []);

    // Show records for the currently selected city and country.
    // The country check is applied when a show contains country data.
    const cityShows = useMemo(() => {
        const selectedCity = normalizeText(selectedLocation.city);
        const selectedCountry = normalizeText(selectedLocation.country);

        if (!selectedCity) return [];

        return shows.filter((show) => {
            const showCity = normalizeText(
                show.city || show.location?.city
            );

            const showCountry = normalizeText(
                show.country || show.location?.country
            );

            if (!showCity || showCity !== selectedCity) {
                return false;
            }

            // Existing show records may only store city.
            // If country is stored, require it to match as well.
            if (showCountry && showCountry !== selectedCountry) {
                return false;
            }

            return true;
        });
    }, [shows, selectedLocation.city, selectedLocation.country]);

    useEffect(() => {
        if (!import.meta.env.DEV || showsLoading) return;
        console.log("[Quick Show] Selected city:", selectedLocation.city);
        console.log("[Quick Show] Shows in selected city:", cityShows.length);
    }, [cityShows, selectedLocation.city, showsLoading]);

    const fetchFavoriteMovies = useCallback(async () => {
        if (!isAuthLoaded || !isUserLoaded) return;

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
                setFavoriteMovies(
                    (data.movies || [])
                        .map(normalizeMovie)
                        .filter(Boolean)
                );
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

    useEffect(() => {
        fetchCountries();
    }, [fetchCountries]);

    useEffect(() => {
        fetchCities(selectedLocation.country);
    }, [selectedLocation.country, fetchCities]);

    useEffect(() => {
        fetchShows();
    }, [fetchShows]);

    useEffect(() => {
        if (!isAuthLoaded || !isUserLoaded) return;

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

    const value = {
        axios,
        user,
        getToken,
        getAuthHeaders,
        navigate,
        isAdmin,
        isAdminLoading,
        fetchIsAdmin,
        shows,
        cityShows,
        showsLoading,
        showsError,
        favoriteMovies,
        fetchFavoriteMovies,
        fetchShows,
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

export const useAppContext = () => {
    const context = useContext(AppContext);

    if (!context) {
        throw new Error(
            "useAppContext must be used inside AppProvider."
        );
    }

    return context;
};

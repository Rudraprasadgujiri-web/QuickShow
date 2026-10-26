
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { assets } from "../assets/assets";

import {
  MenuIcon,
  SearchIcon,
  TicketPlus,
  XIcon,
  MapPin,
  ChevronDown,
  LayoutDashboard,
  Camera,
} from "lucide-react";

import {
  useAuth,
  useClerk,
  UserButton,
  useUser,
} from "@clerk/clerk-react";

import { useAppContext } from "../context/AppContext";

const Navbar = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [citySearch, setCitySearch] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [movieSearch, setMovieSearch] = useState("");

  const { user, isLoaded: userLoaded } = useUser();
  const { getToken } = useAuth();
  const { openSignIn } = useClerk();
  const navigate = useNavigate();

  const {
    selectedLocation,
    updateLocation,
    countries,
    cities,
    loadingCountries,
    loadingCities,
    locationError,
    fetchCities,
  } = useAppContext();

  const baseUrl = (
    import.meta.env.VITE_BASE_URL || ""
  ).replace(/\/$/, "");

  const [selectedCountry, setSelectedCountry] = useState(
    selectedLocation?.country || "India"
  );

  const [selectedCity, setSelectedCity] = useState(
    selectedLocation?.city || "Mumbai"
  );

  // ==========================================
  // CHECK ADMIN ACCESS
  // ==========================================

  useEffect(() => {
    let active = true;

    const checkAdmin = async () => {
      setIsAdmin(false);

      if (!userLoaded || !user?.id || !baseUrl) {
        return;
      }

      try {
        const token = await getToken();

        if (!token) return;

        const response = await fetch(
          `${baseUrl}/api/admin/is-admin`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!response.ok) return;

        const data = await response.json();

        if (active) {
          setIsAdmin(
            data.isAdmin === true ||
            data.isAdmin === "admin"
          );
        }
      } catch (error) {
        console.error(
          "Unable to check admin access:",
          error
        );
      }
    };

    void checkAdmin();

    return () => {
      active = false;
    };
  }, [userLoaded, user?.id, getToken, baseUrl]);

  // ==========================================
  // LOCATION SELECTOR
  // ==========================================

  const openLocationSelector = () => {
    const country =
      selectedLocation?.country || "India";

    setSelectedCountry(country);
    setSelectedCity(
      selectedLocation?.city || "Mumbai"
    );
    setCitySearch("");
    setLocationOpen(true);

    void fetchCities(country);
  };

  const handleCountryChange = (country) => {
    setSelectedCountry(country);
    setSelectedCity("");
    setCitySearch("");

    void fetchCities(country);
  };

  const handleSaveLocation = () => {
    if (!selectedCountry || !selectedCity) return;

    updateLocation(selectedCity, selectedCountry);
    setLocationOpen(false);
  };

  useEffect(() => {
    if (!locationOpen) return;

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setLocationOpen(false);
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, [locationOpen]);

  // ==========================================
  // NAVIGATION HELPERS
  // ==========================================

  const closeMenu = () => {
    window.scrollTo(0, 0);
    setIsOpen(false);
  };

  const openProtectedPage = (path) => {
    closeMenu();

    if (!user) {
      openSignIn();
      return;
    }

    navigate(path);
  };

  // ==========================================
  // PROFILE NAVIGATION
  // ==========================================

  const openProfile = () => {
    openProtectedPage("/profile");
  };

  // ==========================================
  // CITY FILTER
  // ==========================================

  const countryList = Array.isArray(countries)
    ? countries
    : [];

  const cityList = Array.isArray(cities)
    ? cities
    : [];

  const filteredCities = cityList.filter(
    (city) =>
      typeof city === "string" &&
      city
        .toLowerCase()
        .includes(citySearch.trim().toLowerCase())
  );

  const navLinkClass =
    "text-white/90 hover:text-primary transition-colors duration-200 whitespace-nowrap";

  // ==========================================
  // MOVIE SEARCH
  // ==========================================

  const handleMovieSearch = (event) => {
    event.preventDefault();

    const query = movieSearch.trim();

    if (!query) return;

    const upcoming =
      /\b(upcoming|coming soon|future releases?)\b/i.test(
        query
      );

    const now =
      /\b(now showing|currently showing|bookable)\b/i.test(
        query
      );

    const params = new URLSearchParams({
      q: query,
    });

    if (upcoming && !now) {
      params.set("tab", "coming-soon");
    }

    setSearchOpen(false);
    setMovieSearch("");

    navigate(`/movies?${params.toString()}`);
    window.scrollTo(0, 0);
  };

  // ==========================================
  // MAIN NAVBAR
  // ==========================================

  return (
    <>
      <div
        className="
          fixed top-0 left-0 z-50
          w-full
          flex items-center justify-between
          px-4 sm:px-6 md:px-10 lg:px-16 xl:px-24
          py-5 gap-3
        "
      >
        {/* QUICK SHOW LOGO */}

        <Link
          to="/"
          className="shrink-0 max-md:flex-1"
          onClick={closeMenu}
        >
          <img
            src={assets.logo}
            alt="QuickShow"
            className="w-28 sm:w-32 lg:w-36 h-auto"
          />
        </Link>

        {/* CENTER NAVIGATION */}

        <div
          className={`
            max-md:absolute
            max-md:top-0
            max-md:left-0
            max-md:font-medium
            max-md:text-lg
            z-50

            flex flex-col md:flex-row
            items-center
            max-md:justify-center

            gap-6 lg:gap-7

            md:px-5 lg:px-7
            py-3

            max-md:h-screen
            md:rounded-full

            backdrop-blur
            bg-black/70
            md:bg-white/10
            md:border
            border-gray-300/20

            overflow-hidden
            transition-[width]
            duration-300

            ${
              isOpen
                ? "max-md:w-full"
                : "max-md:w-0"
            }
          `}
        >
          {/* MOBILE CLOSE BUTTON */}

          <button
            type="button"
            className="
              md:hidden
              absolute top-6 right-6
              text-white
            "
            onClick={() => setIsOpen(false)}
            aria-label="Close navigation"
          >
            <XIcon className="w-6 h-6" />
          </button>

          {/* HOME */}

          <Link
            onClick={closeMenu}
            to="/"
            className={navLinkClass}
          >
            Home
          </Link>

          {/* MOVIES */}

          <Link
            onClick={closeMenu}
            to="/movies"
            className={navLinkClass}
          >
            Movies
          </Link>

          {/* FAVORITES */}

          <button
            type="button"
            onClick={() =>
              openProtectedPage("/favorite")
            }
            className={`${navLinkClass} cursor-pointer`}
          >
            Favorites
          </button>

          {/* MY BOOKINGS */}

          <button
            type="button"
            onClick={() =>
              openProtectedPage("/my-bookings")
            }
            className={`${navLinkClass} cursor-pointer`}
          >
            My Bookings
          </button>

          {/* MOBILE PROFILE LINK */}

          {user && (
            <button
              type="button"
              onClick={openProfile}
              className={`
                md:hidden
                flex items-center gap-2
                ${navLinkClass}
              `}
            >
              <Camera className="h-4 w-4" />
              My Profile
            </button>
          )}

          {/* MOBILE ADMIN DASHBOARD */}

          {user && isAdmin && (
            <Link
              to="/admin"
              onClick={closeMenu}
              className="
                md:hidden
                flex items-center justify-center
                gap-2
                px-5 py-2.5
                rounded-full
                bg-primary
                hover:bg-primary-dull
                text-white
                text-sm
                font-medium
                transition
              "
            >
              <LayoutDashboard className="w-4 h-4" />
              Admin Dashboard
            </Link>
          )}
        </div>

        {/* RIGHT CORNER CONTROLS */}

        <div
          className="
            flex items-center
            gap-3 lg:gap-5
            shrink-0
          "
        >
          {/* LOCATION */}

          <button
            type="button"
            onClick={openLocationSelector}
            aria-expanded={locationOpen}
            aria-haspopup="dialog"
            aria-label="Choose location"
            className="
              relative z-[60]
              flex items-center gap-2
              text-sm
              hover:text-primary
              transition
              cursor-pointer
            "
          >
            <MapPin className="w-5 h-5 shrink-0" />

            <span className="hidden sm:block text-left">
              <span className="block font-medium">
                {selectedLocation?.city || "Mumbai"}
              </span>

              <span className="block text-xs text-gray-400">
                {selectedLocation?.country || "India"}
              </span>
            </span>

            <ChevronDown className="w-4 h-4" />
          </button>

          {/* MOVIE SEARCH */}

          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              setSearchOpen(true);
            }}
            aria-label="Search movies"
            title="Search movies"
            className="
              flex items-center justify-center
              text-white
              hover:text-primary
              transition
            "
          >
            <SearchIcon className="h-5 w-5" />
          </button>

          {/* ADMIN DASHBOARD */}

          {user && isAdmin && (
            <Link
              to="/admin"
              onClick={closeMenu}
              className="
                hidden md:flex
                items-center justify-center
                gap-2
                px-4 py-2
                rounded-full
                bg-primary
                hover:bg-primary-dull
                text-white
                text-sm
                font-medium
                whitespace-nowrap
                shadow-md
                shadow-primary/20
                transition-all
                duration-200
              "
              title="Open Admin Dashboard"
            >
              <LayoutDashboard className="w-4 h-4" />

              <span className="hidden xl:inline">
                Admin Dashboard
              </span>

              <span className="xl:hidden">
                Admin
              </span>
            </Link>
          )}

          {/* LOGIN OR PROFILE */}

          {!user ? (
            <button
              type="button"
              onClick={() => openSignIn()}
              className="
                px-4 py-1
                sm:px-7 sm:py-2
                bg-primary
                hover:bg-primary-dull
                transition
                rounded-full
                font-medium
                cursor-pointer
              "
            >
              Login
            </button>
          ) : (
            <UserButton
              appearance={{
                elements: {
                  avatarBox: {
                    width: "38px",
                    height: "38px",
                    borderRadius: "50%",
                  },
                },
              }}
            >
              <UserButton.MenuItems>
                {/* PROFILE PHOTO MANAGEMENT */}

                <UserButton.Action
                  label="Manage Profile Photo"
                  labelIcon={<Camera size={15} />}
                  onClick={openProfile}
                />

                {/* MY BOOKINGS */}

                <UserButton.Action
                  label="My Bookings"
                  labelIcon={<TicketPlus width={15} />}
                  onClick={() =>
                    navigate("/my-bookings")
                  }
                />
              </UserButton.MenuItems>
            </UserButton>
          )}
        </div>

        {/* MOBILE MENU BUTTON */}

        <button
          type="button"
          className="
            max-md:ml-2
            md:hidden
            cursor-pointer
            shrink-0
          "
          onClick={() =>
            setIsOpen((previous) => !previous)
          }
          aria-label="Toggle navigation"
          aria-expanded={isOpen}
        >
          <MenuIcon className="w-7 h-7" />
        </button>
      </div>

      {/* ======================================
          MOVIE SEARCH DIALOG
      ====================================== */}

      {searchOpen && (
        <div
          className="
            fixed inset-0 z-[9999]
            flex items-start justify-center
            bg-black/75 px-4 pt-24
          "
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSearchOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Search movies"
            className="
              w-full max-w-xl
              rounded-2xl
              border border-white/15
              bg-[#151515]
              p-5 text-white shadow-2xl
            "
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                Search Quick Show
              </h2>

              <button
                type="button"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleMovieSearch}
              className="flex gap-2"
            >
              <input
                autoFocus
                value={movieSearch}
                onChange={(event) =>
                  setMovieSearch(event.target.value)
                }
                placeholder="Hindi horror movies, Marathi comedy, Pushpa..."
                aria-label="Movie name, language or genre"
                className="
                  min-w-0 flex-1
                  rounded-lg
                  border border-white/20
                  bg-[#222]
                  px-3 py-3
                  text-sm
                  outline-none
                  focus:border-primary
                "
              />

              <button
                type="submit"
                disabled={!movieSearch.trim()}
                className="
                  rounded-lg
                  bg-primary
                  px-4 py-2
                  font-semibold
                  disabled:opacity-50
                "
              >
                Search
              </button>
            </form>

            <p className="mt-3 text-xs text-gray-400">
              Try: Hindi horror movies, Marathi comedy movies,
              upcoming Telugu movies.
            </p>
          </div>
        </div>
      )}

      {/* ======================================
          LOCATION SELECTOR MODAL
      ====================================== */}

      {locationOpen && (
        <div
          className="
            fixed inset-0
            z-[9999]
            flex items-center justify-center
            bg-black/70
            p-4
          "
          onClick={() => setLocationOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="location-title"
            className="
              w-full max-w-md
              rounded-xl
              border border-white/15
              bg-[#151515]
              p-6
              text-white
              shadow-xl
            "
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            {/* MODAL HEADER */}

            <div className="mb-5 flex items-center justify-between">
              <h2
                id="location-title"
                className="text-xl font-semibold"
              >
                Choose your location
              </h2>

              <button
                type="button"
                onClick={() => setLocationOpen(false)}
                aria-label="Close location selector"
                className="rounded p-1 hover:bg-white/10"
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            {/* COUNTRY */}

            <label
              htmlFor="location-country"
              className="mb-2 block text-sm text-gray-300"
            >
              Country
            </label>

            <select
              id="location-country"
              value={selectedCountry}
              onChange={(event) =>
                handleCountryChange(event.target.value)
              }
              disabled={loadingCountries}
              className="
                mb-2 w-full
                rounded-lg
                border border-white/20
                bg-[#222]
                p-3 text-white
              "
            >
              {!countryList.includes(selectedCountry) &&
                selectedCountry && (
                  <option value={selectedCountry}>
                    {selectedCountry}
                  </option>
                )}

              {countryList.map((country) => (
                <option
                  key={country}
                  value={country}
                >
                  {country}
                </option>
              ))}
            </select>

            {loadingCountries && (
              <p className="mb-3 text-sm text-gray-400">
                Loading countries...
              </p>
            )}

            {/* CITY SEARCH */}

            <label
              htmlFor="location-city-search"
              className="mb-2 block text-sm text-gray-300"
            >
              Search city
            </label>

            <input
              id="location-city-search"
              type="text"
              value={citySearch}
              onChange={(event) =>
                setCitySearch(event.target.value)
              }
              placeholder="Type a city name..."
              className="
                mb-3 w-full
                rounded-lg
                border border-white/20
                bg-[#222]
                p-3 text-white
              "
            />

            {/* CITY */}

            <label
              htmlFor="location-city"
              className="mb-2 block text-sm text-gray-300"
            >
              City
            </label>

            <select
              id="location-city"
              value={selectedCity}
              onChange={(event) =>
                setSelectedCity(event.target.value)
              }
              disabled={
                loadingCities && cityList.length === 0
              }
              className="
                mb-4 w-full
                rounded-lg
                border border-white/20
                bg-[#222]
                p-3 text-white
              "
            >
              <option value="">
                {loadingCities
                  ? "Loading cities..."
                  : "Select a city"}
              </option>

              {selectedCity &&
                !cityList.includes(selectedCity) && (
                  <option value={selectedCity}>
                    {selectedCity}
                  </option>
                )}

              {filteredCities.map((city) => (
                <option
                  key={city}
                  value={city}
                >
                  {city}
                </option>
              ))}
            </select>

            {/* LOCATION ERROR */}

            {locationError && (
              <p className="mb-4 text-sm text-red-400">
                {locationError}
              </p>
            )}

            {/* MODAL BUTTONS */}

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setLocationOpen(false)}
                className="
                  rounded-lg
                  border border-white/20
                  px-4 py-2
                  hover:bg-white/10
                "
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSaveLocation}
                disabled={
                  !selectedCountry ||
                  !selectedCity ||
                  (loadingCities &&
                    cityList.length === 0)
                }
                className="
                  rounded-lg
                  bg-primary
                  px-5 py-2
                  font-medium
                  hover:bg-primary-dull
                  disabled:cursor-not-allowed
                  disabled:opacity-50
                "
              >
                Save location
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Navbar;

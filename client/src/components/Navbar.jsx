
import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { assets } from '../assets/assets'
import {
    MenuIcon,
    SearchIcon,
    TicketPlus,
    XIcon,
    MapPin,
    ChevronDown
} from 'lucide-react'
import { useClerk, UserButton, useUser } from '@clerk/clerk-react'
import { useAppContext } from '../context/AppContext'

const Navbar = () => {
    const [isOpen, setIsOpen] = useState(false)
    const [locationOpen, setLocationOpen] = useState(false)
    const [citySearch, setCitySearch] = useState('')

    const { user } = useUser()
    const { openSignIn } = useClerk()
    const navigate = useNavigate()

    const {
        favoriteMovies,
        selectedLocation,
        updateLocation,
        countries,
        cities,
        loadingCountries,
        loadingCities,
        locationError,
        fetchCities
    } = useAppContext()

    const [selectedCountry, setSelectedCountry] = useState(
        selectedLocation?.country || "India"
    )
    const [selectedCity, setSelectedCity] = useState(
        selectedLocation?.city || "Mumbai"
    )

    const openLocationSelector = async () => {
        setSelectedCountry(selectedLocation.country)
        setSelectedCity(selectedLocation.city)
        setCitySearch('')
        setLocationOpen(true)

        // The dialog opens immediately; fetching must not block it.
        void fetchCities(selectedLocation.country)
    }

    const handleCountryChange = async (country) => {
        setSelectedCountry(country)
        setSelectedCity('')
        setCitySearch('')

        void fetchCities(country)
    }

    const handleSaveLocation = () => {
        if (!selectedCountry || !selectedCity) return

        updateLocation(selectedCity, selectedCountry)
        setLocationOpen(false)
    }

    useEffect(() => {
        if (!locationOpen) return;
        const handleEscape = (event) => {
            if (event.key === "Escape") setLocationOpen(false);
        };
        window.addEventListener("keydown", handleEscape);
        return () => window.removeEventListener("keydown", handleEscape);
    }, [locationOpen]);

    const closeMenu = () => {
        window.scrollTo(0, 0)
        setIsOpen(false)
    }

    const filteredCities = (Array.isArray(cities) ? cities : []).filter((city) =>
        typeof city === "string" && city.toLowerCase().includes(citySearch.trim().toLowerCase())
    )

    return (
        <>
            <div className="fixed top-0 left-0 z-50 w-full flex items-center justify-between px-6 md:px-16 lg:px-36 py-5">
                <Link to="/" className="max-md:flex-1" onClick={closeMenu}>
                    <img
                        src={assets.logo}
                        alt="QuickShow"
                        className="w-36 h-auto"
                    />
                </Link>

                <div className={`max-md:absolute max-md:top-0 max-md:left-0 max-md:font-medium max-md:text-lg z-50 flex flex-col md:flex-row items-center max-md:justify-center gap-8 min-md:px-8 py-3 max-md:h-screen min-md:rounded-full backdrop-blur bg-black/70 md:bg-white/10 md:border border-gray-300/20 overflow-hidden transition-[width] duration-300 ${isOpen ? 'max-md:w-full' : 'max-md:w-0'}`}>
                    <XIcon
                        className="md:hidden absolute top-6 right-6 w-6 h-6 cursor-pointer"
                        onClick={() => setIsOpen(false)}
                    />

                    <Link onClick={closeMenu} to="/">Home</Link>
                    <Link onClick={closeMenu} to="/movies">Movies</Link>
                    <Link onClick={closeMenu} to="/">Theaters</Link>
                    <Link onClick={closeMenu} to="/">Releases</Link>

                    {favoriteMovies.length > 0 && (
                        <Link onClick={closeMenu} to="/favorite">
                            Favorites
                        </Link>
                    )}
                </div>

                <div className="flex items-center gap-4 md:gap-8">
                    <button
                        type="button"
                        onClick={openLocationSelector}
                        aria-expanded={locationOpen}
                        aria-haspopup="dialog"
                        className="relative z-[60] flex items-center gap-2 text-sm hover:text-primary transition cursor-pointer"
                        aria-label="Choose location"
                    >
                        <MapPin className="w-5 h-5 shrink-0" />

                        <span className="hidden sm:block text-left">
                            <span className="block font-medium">
                                {selectedLocation.city}
                            </span>
                            <span className="block text-xs text-gray-400">
                                {selectedLocation.country}
                            </span>
                        </span>

                        <ChevronDown className="w-4 h-4" />
                    </button>

                    <SearchIcon className="max-md:hidden w-6 h-6 cursor-pointer" />

                    {!user ? (
                        <button
                            onClick={openSignIn}
                            className="px-4 py-1 sm:px-7 sm:py-2 bg-primary hover:bg-primary-dull transition rounded-full font-medium cursor-pointer"
                        >
                            Login
                        </button>
                    ) : (
                        <UserButton>
                            <UserButton.MenuItems>
                                <UserButton.Action
                                    label="My Bookings"
                                    labelIcon={<TicketPlus width={15} />}
                                    onClick={() => navigate('/my-bookings')}
                                />
                            </UserButton.MenuItems>
                        </UserButton>
                    )}
                </div>

                <MenuIcon
                    className="max-md:ml-4 md:hidden w-8 h-8 cursor-pointer"
                    onClick={() => setIsOpen(!isOpen)}
                />
            </div>

            {locationOpen && (
                <div
                    className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4"
                    onClick={() => setLocationOpen(false)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="location-title"
                        className="w-full max-w-md rounded-xl border border-white/15 bg-[#151515] p-6 text-white shadow-xl"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="mb-5 flex items-center justify-between">
                            <h2
                                id="location-title"
                                className="text-xl font-semibold"
                            >
                                Choose your location
                            </h2>

                            <button
                                onClick={() => setLocationOpen(false)}
                                aria-label="Close location selector"
                                className="rounded p-1 hover:bg-white/10"
                            >
                                <XIcon className="h-5 w-5" />
                            </button>
                        </div>

                        <label
                            htmlFor="location-country"
                            className="mb-2 block text-sm text-gray-300"
                        >
                            Country
                        </label>

                        <select
                            id="location-country"
                            value={selectedCountry}
                            onChange={(e) =>
                                handleCountryChange(e.target.value)
                            }
                            disabled={loadingCountries}
                            className="mb-2 w-full rounded-lg border border-white/20 bg-[#222] p-3 text-white"
                        >
                            {!countries.includes(selectedCountry) &&
                                selectedCountry && (
                                    <option value={selectedCountry}>
                                        {selectedCountry}
                                    </option>
                                )}

                            {countries.map((country) => (
                                <option key={country} value={country}>
                                    {country}
                                </option>
                            ))}
                        </select>

                        {loadingCountries && (
                            <p className="mb-3 text-sm text-gray-400">
                                Loading countries...
                            </p>
                        )}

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
                            onChange={(e) => setCitySearch(e.target.value)}
                            placeholder="Type a city name..."
                            className="mb-3 w-full rounded-lg border border-white/20 bg-[#222] p-3 text-white"
                        />

                        <label
                            htmlFor="location-city"
                            className="mb-2 block text-sm text-gray-300"
                        >
                            City
                        </label>

                        <select
                            id="location-city"
                            value={selectedCity}
                            onChange={(e) => setSelectedCity(e.target.value)}
                            disabled={loadingCities && cities.length === 0}
                            className="mb-4 w-full rounded-lg border border-white/20 bg-[#222] p-3 text-white"
                        >
                            <option value="">
                                {loadingCities
                                    ? 'Loading cities...'
                                    : 'Select a city'}
                            </option>

                            {selectedCity &&
                                !cities.includes(selectedCity) && (
                                    <option value={selectedCity}>
                                        {selectedCity}
                                    </option>
                                )}

                            {filteredCities.map((city) => (
                                <option key={city} value={city}>
                                    {city}
                                </option>
                            ))}
                        </select>

                        {locationError && (
                            <p className="mb-4 text-sm text-red-400">
                                {locationError}
                            </p>
                        )}

                        <div className="flex justify-end gap-3">
                            <button
                                onClick={() => setLocationOpen(false)}
                                className="rounded-lg border border-white/20 px-4 py-2 hover:bg-white/10"
                            >
                                Cancel
                            </button>

                            <button
                                onClick={handleSaveLocation}
                                disabled={
                                    !selectedCountry ||
                                    !selectedCity ||
                                    (loadingCities && cities.length === 0)
                                }
                                className="rounded-lg bg-primary px-5 py-2 font-medium hover:bg-primary-dull disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                Save location
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}

export default Navbar

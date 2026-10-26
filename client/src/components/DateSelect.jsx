
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  CalendarDays,
  Clock,
  Languages,
  MapPin,
  MonitorPlay,
  Ticket,
  Search,
  SlidersHorizontal,
  RotateCcw,
  ChevronDown,
  CheckCircle2,
} from "lucide-react";

const LANGUAGE_NAMES = {
  hi: "Hindi",
  en: "English",
  mr: "Marathi",
  ta: "Tamil",
  te: "Telugu",
  ml: "Malayalam",
  kn: "Kannada",
  bn: "Bengali",
  pa: "Punjabi",
  gu: "Gujarati",
};

const SPECIAL_FORMATS = [
  "Dolby Atmos",
  "Laser",
  "4K",
  "Dolby",
];

const normalize = (value) =>
  String(value ?? "").trim().toLowerCase();

const normalizeLanguage = (value) => {
  const text = String(value || "").trim();
  return LANGUAGE_NAMES[text.toLowerCase()] || text;
};

const normalizeFormat = (value) =>
  String(value || "2D").trim().toUpperCase();

const getDateKey = (date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

const readSpecialFormats = (item) => {
  const raw =
    item.specialFormats ??
    item.special_features ??
    item.features ??
    item.amenities ??
    [];

  return (
    Array.isArray(raw)
      ? raw
      : typeof raw === "string"
        ? raw.split(",")
        : []
  )
    .map((feature) =>
      typeof feature === "string" ? feature : feature?.name
    )
    .filter(Boolean)
    .map((feature) => String(feature).trim());
};

const formatPrice = (price) => {
  const amount = Number(price);

  if (!Number.isFinite(amount) || amount < 0) {
    return "Price unavailable";
  }

  return `₹${amount.toLocaleString("en-IN")}`;
};

const formatTime = (timestamp) =>
  new Date(timestamp).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

const DateSelect = ({
  dateTime = [],
  id,
  selectedCity = "",
}) => {
  const navigate = useNavigate();

  const [selectedDate, setSelectedDate] = useState("");
  const [selectedLanguage, setSelectedLanguage] = useState("");
  const [selectedFormat, setSelectedFormat] = useState("");
  const [selectedShowId, setSelectedShowId] = useState("");

  const [priceRange, setPriceRange] = useState("all");
  const [specialFormats, setSpecialFormats] = useState([]);
  const [preferredTime, setPreferredTime] = useState("any");
  const [sortBy, setSortBy] = useState("earliest");
  const [theatreFilter, setTheatreFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [openSpecialFormats, setOpenSpecialFormats] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  // Refresh time-sensitive show availability when the page regains focus.
  const [currentTime, setCurrentTime] = useState(Date.now());

  useEffect(() => {
    const refresh = () => setCurrentTime(Date.now());

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);

    const interval = window.setInterval(refresh, 60000);

    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(interval);
    };
  }, []);

  const resetFilters = () => {
    setPriceRange("all");
    setSpecialFormats([]);
    setPreferredTime("any");
    setSortBy("earliest");
    setTheatreFilter("all");
    setSearchTerm("");
    setSelectedShowId("");
    setOpenSpecialFormats(false);
  };

  const toggleSpecialFormat = (feature) => {
    setSpecialFormats((current) =>
      current.includes(feature)
        ? current.filter((item) => item !== feature)
        : [...current, feature]
    );
    setSelectedShowId("");
  };

  // Normalize the show data without inventing theatre or price details.
  const allShows = useMemo(() => {
    const normalizeShow = (item, fallbackDate = "") => {
      if (!item || typeof item !== "object") return null;

      const rawDate =
        item.showDateTime ||
        item.dateTime ||
        item.date ||
        fallbackDate;

      const parsedDate = new Date(rawDate);

      if (!Number.isFinite(parsedDate.getTime())) return null;

      return {
        ...item,
        showId: String(item.showId || item._id || item.id || ""),
        dateKey: getDateKey(parsedDate),
        timestamp: parsedDate.getTime(),
        time: formatTime(parsedDate.getTime()),
        language: normalizeLanguage(item.language),
        format: normalizeFormat(item.format || item.screenFormat),
        city: String(item.city || item.location?.city || "").trim(),
        theatre: String(item.theatre || "").trim(),
        specialFormats: readSpecialFormats(item),
      };
    };

    if (Array.isArray(dateTime)) {
      return dateTime.map((item) => normalizeShow(item)).filter(Boolean);
    }

    if (dateTime && typeof dateTime === "object") {
      return Object.entries(dateTime).flatMap(([date, items]) =>
        (Array.isArray(items) ? items : [items])
          .map((item) => normalizeShow(item, date))
          .filter(Boolean)
      );
    }

    return [];
  }, [dateTime]);

  // Only future shows for the selected city.
  const upcomingShows = useMemo(() => {
    const city = normalize(selectedCity);

    return allShows.filter((item) => {
      if (item.timestamp <= currentTime) return false;

      if (city && normalize(item.city) !== city) {
        return false;
      }

      return true;
    });
  }, [allShows, selectedCity, currentTime]);

  const languages = useMemo(
    () =>
      [...new Set(upcomingShows.map((item) => item.language))]
        .filter(Boolean)
        .sort(),
    [upcomingShows]
  );

  const formats = useMemo(
    () =>
      [
        ...new Set(
          upcomingShows
            .filter(
              (item) =>
                !selectedLanguage ||
                item.language === selectedLanguage
            )
            .map((item) => item.format)
        ),
      ].sort(),
    [upcomingShows, selectedLanguage]
  );

  const theatreOptions = useMemo(
    () =>
      [...new Set(upcomingShows.map((item) => item.theatre))]
        .filter(Boolean)
        .sort(),
    [upcomingShows]
  );

  useEffect(() => {
    if (
      selectedLanguage &&
      !languages.includes(selectedLanguage)
    ) {
      setSelectedLanguage("");
      setSelectedFormat("");
      setSelectedShowId("");
    }
  }, [languages, selectedLanguage]);

  useEffect(() => {
    if (selectedFormat && !formats.includes(selectedFormat)) {
      setSelectedFormat("");
      setSelectedShowId("");
    }
  }, [formats, selectedFormat]);

  const filteredShows = useMemo(() => {
    return upcomingShows.filter((item) => {
      if (
        selectedLanguage &&
        item.language !== selectedLanguage
      ) {
        return false;
      }

      if (selectedFormat && item.format !== selectedFormat) {
        return false;
      }

      const price = Number(item.showPrice);

      if (priceRange !== "all") {
        if (
          item.showPrice == null ||
          !Number.isFinite(price)
        ) {
          return false;
        }

        if (priceRange === "under200" && price >= 200) {
          return false;
        }

        if (
          priceRange === "200to400" &&
          (price < 200 || price > 400)
        ) {
          return false;
        }

        if (priceRange === "over400" && price <= 400) {
          return false;
        }
      }

      const hour = new Date(item.timestamp).getHours();

      const timeMatches =
        preferredTime === "any" ||
        (preferredTime === "morning" &&
          hour >= 5 &&
          hour < 12) ||
        (preferredTime === "afternoon" &&
          hour >= 12 &&
          hour < 17) ||
        (preferredTime === "evening" &&
          hour >= 17 &&
          hour < 21) ||
        (preferredTime === "night" &&
          (hour >= 21 || hour < 5));

      if (!timeMatches) return false;

      const features = item.specialFormats.map(normalize);

      if (
        specialFormats.length > 0 &&
        !specialFormats.every((feature) =>
          features.includes(normalize(feature))
        )
      ) {
        return false;
      }

      if (
        theatreFilter !== "all" &&
        item.theatre !== theatreFilter
      ) {
        return false;
      }

      if (searchTerm.trim()) {
        const searchable = [
          item.theatre,
          item.city,
          item.language,
          item.format,
          item.time,
        ]
          .join(" ")
          .toLowerCase();

        if (!searchable.includes(normalize(searchTerm))) {
          return false;
        }
      }

      return true;
    });
  }, [
    upcomingShows,
    selectedLanguage,
    selectedFormat,
    priceRange,
    specialFormats,
    preferredTime,
    theatreFilter,
    searchTerm,
  ]);

  const dates = useMemo(
    () =>
      [...new Set(filteredShows.map((item) => item.dateKey))]
        .sort(),
    [filteredShows]
  );

  useEffect(() => {
    setSelectedDate((current) =>
      dates.includes(current) ? current : dates[0] || ""
    );
  }, [dates]);

  const selectedShows = useMemo(() => {
    const matches = filteredShows.filter(
      (item) => item.dateKey === selectedDate
    );

    return [...matches].sort((a, b) => {
      if (sortBy === "price-low") {
        return (
          Number(a.showPrice ?? Infinity) -
          Number(b.showPrice ?? Infinity)
        );
      }

      if (sortBy === "price-high") {
        return (
          Number(b.showPrice ?? -Infinity) -
          Number(a.showPrice ?? -Infinity)
        );
      }

      return a.timestamp - b.timestamp;
    });
  }, [filteredShows, selectedDate, sortBy]);

  // Group multiple showtimes under the same theatre.
  const theatreGroups = useMemo(() => {
    const groups = new Map();

    for (const show of selectedShows) {
      const theatreName = show.theatre || "Theatre not specified";
      const key = normalize(theatreName);

      if (!groups.has(key)) {
        groups.set(key, {
          theatre: theatreName,
          city: show.city,
          shows: [],
        });
      }

      groups.get(key).shows.push(show);
    }

    return [...groups.values()];
  }, [selectedShows]);

  useEffect(() => {
    setSelectedShowId((current) =>
      selectedShows.some((item) => item.showId === current)
        ? current
        : ""
    );
  }, [selectedShows]);

  const selectedShow = selectedShows.find(
    (item) => item.showId && item.showId === selectedShowId
  );

  const handleBooking = () => {
    if (!id) {
      toast.error("Movie ID is missing");
      return;
    }

    if (!selectedShow?.showId) {
      toast.error("Please select a theatre and showtime");
      return;
    }

    if (selectedShow.timestamp <= Date.now()) {
      toast.error("This showtime has expired");
      setSelectedShowId("");
      setCurrentTime(Date.now());
      return;
    }

    const query = new URLSearchParams({
      showId: selectedShow.showId,
      language: selectedShow.language,
      format: selectedShow.format,
    });

    navigate(
      `/movies/${encodeURIComponent(String(id))}/${encodeURIComponent(
        selectedShow.dateKey
      )}?${query.toString()}`
    );

    window.scrollTo(0, 0);
  };

  const selectClass = "w-full rounded-lg border border-white/15 bg-[#141419] px-3 py-2.5 text-sm text-white outline-none focus:border-primary";

  return (
    <div className="py-8 text-white">
      <div className="rounded-2xl border border-white/10 bg-[#141419] p-5 shadow-xl sm:p-8">
        <div className="mb-7">
          <div className="flex items-center gap-3">
            <Ticket className="h-6 w-6 text-primary" />
            <h2 className="text-xl font-bold sm:text-2xl">
              Book Your Tickets
            </h2>
          </div>

          <p className="mt-2 text-sm text-gray-400">
            Choose your date, theatre, language, format and showtime.
          </p>

          {selectedCity && (
            <p className="mt-3 flex items-center gap-2 text-xs text-gray-400">
              <MapPin className="h-4 w-4 text-primary" />
              Showing in {selectedCity}
            </p>
          )}
        </div>

        {/* FILTERS */}

        <div className="mb-7 rounded-xl border border-white/10 bg-[#1d2330] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowFilters((current) => !current)}
              aria-expanded={showFilters}
              className="flex items-center gap-2 text-sm font-semibold"
            >
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              Filter Showtimes
              <ChevronDown
                className={`h-4 w-4 transition-transform ${
                  showFilters ? "rotate-180" : ""
                }`}
              />
            </button>

            <button
              type="button"
              onClick={resetFilters}
              className="flex items-center gap-2 text-xs text-pink-400 hover:text-pink-300"
            >
              <RotateCcw className="h-4 w-4" />
              Reset Filters
            </button>
          </div>

          {showFilters && (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-2 text-xs text-gray-400">
                Price Range
                <select
                  value={priceRange}
                  onChange={(event) => setPriceRange(event.target.value)}
                  className={selectClass}
                >
                  <option value="all">All Prices</option>
                  <option value="under200">Under ₹200</option>
                  <option value="200to400">₹200–₹400</option>
                  <option value="over400">Above ₹400</option>
                </select>
              </label>

              <label className="flex flex-col gap-2 text-xs text-gray-400">
                Preferred Time
                <select
                  value={preferredTime}
                  onChange={(event) => setPreferredTime(event.target.value)}
                  className={selectClass}
                >
                  <option value="any">Any Time</option>
                  <option value="morning">Morning (5 AM–12 PM)</option>
                  <option value="afternoon">Afternoon (12–5 PM)</option>
                  <option value="evening">Evening (5–9 PM)</option>
                  <option value="night">Night (9 PM–5 AM)</option>
                </select>
              </label>

              <label className="flex flex-col gap-2 text-xs text-gray-400">
                Sort By
                <select
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value)}
                  className={selectClass}
                >
                  <option value="earliest">Earliest Show</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                </select>
              </label>

              <label className="flex flex-col gap-2 text-xs text-gray-400">
                Theatre
                <select
                  value={theatreFilter}
                  onChange={(event) => setTheatreFilter(event.target.value)}
                  className={selectClass}
                >
                  <option value="all">All Theatres</option>
                  {theatreOptions.map((theatre) => (
                    <option key={theatre} value={theatre}>
                      {theatre}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-2 text-xs text-gray-400 sm:col-span-2">
                Search Theatre or Show
                <span className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#141419] px-3">
                  <Search className="h-4 w-4 text-gray-400" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Search theatres, cities, languages..."
                    className="w-full bg-transparent py-2.5 text-sm text-white outline-none"
                  />
                </span>
              </label>

              <div className="sm:col-span-2">
                <p className="mb-2 text-xs text-gray-400">
                  Special Formats
                </p>
                <div className="flex flex-wrap gap-2">
                  {SPECIAL_FORMATS.map((feature) => (
                    <button
                      key={feature}
                      type="button"
                      onClick={() => toggleSpecialFormat(feature)}
                      aria-pressed={specialFormats.includes(feature)}
                      className={`rounded-lg border px-3 py-2 text-xs transition ${
                        specialFormats.includes(feature)
                          ? "border-primary bg-primary text-white"
                          : "border-white/15 bg-[#141419] text-gray-300 hover:border-primary"
                      }`}
                    >
                      {feature}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <p className="mt-4 text-xs text-gray-400">
            {filteredShows.length} upcoming{" "}
            {filteredShows.length === 1 ? "show" : "shows"} match
            your selection.
          </p>
        </div>

        {/* LANGUAGE */}

        <div className="mb-7">
          <h3 className="mb-3 flex items-center gap-2 font-semibold">
            <Languages className="h-5 w-5 text-primary" />
            Language
          </h3>

          <div className="flex flex-wrap gap-2">
            {languages.length === 0 ? (
              <p className="text-sm text-gray-400">
                No languages available for scheduled shows in this city.
              </p>
            ) : (
              languages.map((language) => (
                <button
                  key={language}
                  type="button"
                  aria-pressed={selectedLanguage === language}
                  onClick={() => {
                    setSelectedLanguage((current) =>
                      current === language ? "" : language
                    );
                    setSelectedFormat("");
                    setSelectedShowId("");
                  }}
                  className={`rounded-full border px-5 py-2 text-sm transition ${
                    selectedLanguage === language
                      ? "border-primary bg-primary text-white"
                      : "border-white/20 bg-white/5 hover:border-primary"
                  }`}
                >
                  {language}
                </button>
              ))
            )}
          </div>
        </div>

        {/* SCREENING FORMAT */}

        <div className="mb-7">
          <h3 className="mb-3 flex items-center gap-2 font-semibold">
            <MonitorPlay className="h-5 w-5 text-primary" />
            Screening Format
          </h3>

          <div className="flex flex-wrap gap-2">
            {formats.map((format) => (
              <button
                key={format}
                type="button"
                aria-pressed={selectedFormat === format}
                onClick={() => {
                  setSelectedFormat((current) =>
                    current === format ? "" : format
                  );
                  setSelectedShowId("");
                }}
                className={`rounded-full border px-5 py-2 text-sm transition ${
                  selectedFormat === format
                    ? "border-primary bg-primary text-white"
                    : "border-white/20 bg-white/5 hover:border-primary"
                }`}
              >
                {format}
              </button>
            ))}
          </div>
        </div>

        {/* DATE SELECTOR */}

        <div className="mb-8">
          <h3 className="mb-4 flex items-center gap-2 font-semibold">
            <CalendarDays className="h-5 w-5 text-primary" />
            Select Date
          </h3>

          {dates.length === 0 ? (
            <p className="text-sm text-gray-400">
              No upcoming screenings match your selection.
            </p>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-2">
              {dates.map((date) => {
                const parsed = new Date(`${date}T00:00:00`);
                const selected = selectedDate === date;

                return (
                  <button
                    key={date}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectedDate(date);
                      setSelectedShowId("");
                    }}
                    className={`flex min-w-20 flex-col items-center rounded-xl border px-4 py-3 transition ${
                      selected
                        ? "border-primary bg-primary text-white"
                        : "border-white/15 bg-white/5 hover:border-primary"
                    }`}
                  >
                    <span className="text-xs">
                      {parsed.toLocaleDateString("en-IN", {
                        weekday: "short",
                      })}
                    </span>
                    <span className="text-xl font-bold">
                      {parsed.getDate()}
                    </span>
                    <span className="text-xs">
                      {parsed.toLocaleDateString("en-IN", {
                        month: "short",
                      })}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* THEATRE GROUPS */}

        <div>
          <h3 className="mb-5 flex items-center gap-2 text-lg font-semibold">
            <MapPin className="h-5 w-5 text-primary" />
            Available Theatres & Showtimes
          </h3>

          {theatreGroups.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-sm text-gray-400">
              No screenings available for this date or filter selection.
              Try another date, language, format or theatre.
            </div>
          ) : (
            <div className="space-y-4">
              {theatreGroups.map((group) => (
                <div
                  key={normalize(group.theatre)}
                  className="rounded-2xl border border-white/10 bg-black/25 p-5 sm:p-6"
                >
                  <div className="mb-5 flex items-start gap-3 border-b border-white/10 pb-4">
                    <MapPin className="mt-1 h-5 w-5 shrink-0 text-primary" />
                    <div>
                      <h4 className="text-base font-semibold">
                        {group.theatre}
                      </h4>
                      <p className="mt-1 text-xs text-gray-400">
                        {group.city || selectedCity || "City not specified"}
                      </p>
                      <p className="mt-2 text-xs text-gray-500">
                        {group.shows.length}{" "}
                        {group.shows.length === 1
                          ? "showtime"
                          : "showtimes"}{" "}
                        available
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    {group.shows.map((item, index) => {
                      const isSelected =
                        Boolean(item.showId) &&
                        selectedShowId === item.showId;

                      return (
                        <button
                          key={
                            item.showId ||
                            `${item.timestamp}-${index}`
                          }
                          type="button"
                          disabled={!item.showId}
                          aria-pressed={isSelected}
                          onClick={() =>
                            setSelectedShowId(item.showId)
                          }
                          className={`min-w-[132px] rounded-xl border px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                            isSelected
                              ? "border-primary bg-primary/15"
                              : "border-white/15 bg-white/5 hover:border-primary hover:bg-white/10"
                          }`}
                        >
                          <span className="flex items-center gap-2 text-sm font-semibold">
                            <Clock className="h-4 w-4 text-primary" />
                            {item.time}
                          </span>

                          <span className="mt-2 block text-xs text-gray-300">
                            {item.language || "Language N/A"} •{" "}
                            {item.format}
                          </span>

                          <span className="mt-2 block text-sm font-semibold text-pink-400">
                            {formatPrice(item.showPrice)}
                          </span>

                          {item.specialFormats.length > 0 && (
                            <span className="mt-2 block text-[11px] text-gray-400">
                              {item.specialFormats.join(", ")}
                            </span>
                          )}

                          {isSelected && (
                            <span className="mt-2 flex items-center gap-1 text-xs font-semibold text-primary">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Selected
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* BOOKING SUMMARY */}

        <div className="mt-8 flex flex-col gap-5 border-t border-white/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {selectedShow ? (
              <>
                <p className="text-sm font-semibold text-white">
                  {selectedShow.theatre || "Selected Theatre"}
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  {selectedShow.dateKey} • {selectedShow.time} •{" "}
                  {selectedShow.language} • {selectedShow.format}
                </p>
                <p className="mt-2 text-sm font-semibold text-primary">
                  {formatPrice(selectedShow.showPrice)} per seat
                </p>
              </>
            ) : (
              <p className="text-sm text-gray-400">
                Select a showtime to continue to seat selection.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleBooking}
            disabled={!selectedShow}
            className="flex items-center justify-center gap-2 rounded-xl bg-primary px-7 py-3 font-semibold text-white transition hover:bg-primary-dull disabled:cursor-not-allowed disabled:opacity-40"
          >
            Continue to Seats
            <Ticket className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default DateSelect;

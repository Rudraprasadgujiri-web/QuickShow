
import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  CalendarDays,
  Clock,
  Languages,
  MapPin,
  MonitorPlay,
  Ticket,
  ChevronDown,
  Search,
  SlidersHorizontal,
  RotateCcw,
} from "lucide-react";

import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

// ==========================================
// LANGUAGE HELPERS
// ==========================================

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

const normalizeLanguage = (value) => {
  const text = String(value || "").trim();

  return (
    LANGUAGE_NAMES[text.toLowerCase()] ||
    text
  );
};

const normalizeFormat = (value) =>
  String(value || "2D").trim().toUpperCase();

const SPECIAL_FORMATS = [
  "Dolby Atmos",
  "Laser",
  "4K",
  "Dolby",
];

const normalizeFeature = (value) =>
  String(value || "").trim().toLowerCase();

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
      typeof feature === "string"
        ? feature
        : feature?.name
    )
    .filter(Boolean)
    .map((feature) => String(feature).trim());
};

const getDateKey = (date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

// ==========================================
// DATE SELECT COMPONENT
// ==========================================

const DateSelect = ({
  dateTime = [],
  id,
  selectedCity = "",
}) => {
  const navigate = useNavigate();

  const [selectedDate, setSelectedDate] =
    useState("");

  const [selectedLanguage, setSelectedLanguage] =
    useState("");

  const [selectedFormat, setSelectedFormat] =
    useState("");

  const [selectedShowId, setSelectedShowId] =
    useState("");

  const [priceRange, setPriceRange] =
    useState("all");

  const [specialFormats, setSpecialFormats] =
    useState([]);

  const [preferredTime, setPreferredTime] =
    useState("any");

  const [sortBy, setSortBy] =
    useState("earliest");

  const [theatreFilter, setTheatreFilter] =
    useState("all");

  const [searchTerm, setSearchTerm] =
    useState("");

  const [
    openSpecialFormats,
    setOpenSpecialFormats,
  ] = useState(false);

  // ==========================================
  // RESET FILTERS
  // ==========================================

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

  const toggleSpecialFormat = (name) => {
    setSpecialFormats((current) =>
      current.includes(name)
        ? current.filter(
            (value) => value !== name
          )
        : [...current, name]
    );

    setSelectedShowId("");
  };

  // ==========================================
  // NORMALIZE SHOW DATA
  // ==========================================

  const allShows = useMemo(() => {
    const normalizeShow = (
      item,
      fallbackDate = ""
    ) => {
      if (
        !item ||
        typeof item !== "object"
      ) {
        return null;
      }

      const rawDate =
        item.showDateTime ||
        item.dateTime ||
        item.date ||
        fallbackDate;

      const date = new Date(rawDate);

      if (
        Number.isNaN(date.getTime())
      ) {
        return null;
      }

      return {
        ...item,

        showId: String(
          item.showId ||
            item._id ||
            item.id ||
            ""
        ),

        dateKey: getDateKey(date),

        timestamp: date.getTime(),

        time:
          item.time ||
          date.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          }),

        language: normalizeLanguage(
          item.language
        ),

        format: normalizeFormat(
          item.format ||
            item.screenFormat
        ),

        city: String(
          item.city || ""
        ).trim(),

        theatre: String(
          item.theatre || ""
        ).trim(),

        specialFormats:
          readSpecialFormats(item),
      };
    };

    if (Array.isArray(dateTime)) {
      return dateTime
        .map((item) =>
          normalizeShow(item)
        )
        .filter(Boolean);
    }

    if (
      dateTime &&
      typeof dateTime === "object"
    ) {
      return Object.entries(
        dateTime
      ).flatMap(([date, items]) =>
        (
          Array.isArray(items)
            ? items
            : [items]
        )
          .map((item) =>
            normalizeShow(item, date)
          )
          .filter(Boolean)
      );
    }

    return [];
  }, [dateTime]);

  // ==========================================
  // UPCOMING SHOWS IN SELECTED CITY
  // ==========================================

  const upcomingShows = useMemo(() => {
    const city = selectedCity
      .trim()
      .toLowerCase();

    return allShows.filter((item) => {
      if (
        item.timestamp <= Date.now()
      ) {
        return false;
      }

      if (
        city &&
        item.city.toLowerCase() !== city
      ) {
        return false;
      }

      return true;
    });
  }, [allShows, selectedCity]);

  // ==========================================
  // AVAILABLE LANGUAGES
  // ==========================================

  const languages = useMemo(
    () =>
      [
        ...new Set(
          upcomingShows.map(
            (item) => item.language
          )
        ),
      ]
        .filter(Boolean)
        .sort(),
    [upcomingShows]
  );

  useEffect(() => {
    if (
      selectedLanguage &&
      !languages.includes(
        selectedLanguage
      )
    ) {
      setSelectedLanguage("");
      setSelectedFormat("");
      setSelectedShowId("");
    }
  }, [languages, selectedLanguage]);

  // ==========================================
  // AVAILABLE FORMATS
  // ==========================================

  const formats = useMemo(() => {
    const matchingShows =
      upcomingShows.filter(
        (item) =>
          !selectedLanguage ||
          item.language.toLowerCase() ===
            selectedLanguage.toLowerCase()
      );

    return [
      ...new Set(
        matchingShows.map(
          (item) => item.format
        )
      ),
    ].sort();
  }, [upcomingShows, selectedLanguage]);

  useEffect(() => {
    if (
      selectedFormat &&
      !formats.includes(
        selectedFormat
      )
    ) {
      setSelectedFormat("");
      setSelectedShowId("");
    }
  }, [formats, selectedFormat]);

  // ==========================================
  // FILTER SHOWTIMES
  // ==========================================

  const filteredShows = useMemo(() => {
    return upcomingShows.filter(
      (item) => {
        const languageMatches =
          !selectedLanguage ||
          item.language.toLowerCase() ===
            selectedLanguage.toLowerCase();

        const formatMatches =
          !selectedFormat ||
          item.format === selectedFormat;

        const price = Number(
          item.showPrice
        );

        const priceMatches =
          priceRange === "all" ||
          (
            Number.isFinite(price) &&
            item.showPrice != null &&
            (
              (
                priceRange === "under200" &&
                price < 200
              ) ||
              (
                priceRange === "200to400" &&
                price >= 200 &&
                price <= 400
              ) ||
              (
                priceRange === "over400" &&
                price > 400
              )
            )
          );

        const hour = new Date(
          item.timestamp
        ).getHours();

        const timeMatches =
          preferredTime === "any" ||
          (
            preferredTime === "morning" &&
            hour >= 5 &&
            hour < 12
          ) ||
          (
            preferredTime === "afternoon" &&
            hour >= 12 &&
            hour < 17
          ) ||
          (
            preferredTime === "evening" &&
            hour >= 17 &&
            hour < 21
          ) ||
          (
            preferredTime === "night" &&
            (
              hour >= 21 ||
              hour < 5
            )
          );

        const features =
          item.specialFormats.map(
            normalizeFeature
          );

        const specialMatches =
          specialFormats.length === 0 ||
          specialFormats.every(
            (feature) =>
              features.includes(
                normalizeFeature(feature)
              )
          );

        const theatreMatches =
          theatreFilter === "all" ||
          item.theatre === theatreFilter;

        const searchMatches =
          !searchTerm.trim() ||
          [
            item.theatre,
            item.city,
            item.language,
            item.format,
          ]
            .join(" ")
            .toLowerCase()
            .includes(
              searchTerm
                .trim()
                .toLowerCase()
            );

        return (
          languageMatches &&
          formatMatches &&
          priceMatches &&
          timeMatches &&
          specialMatches &&
          theatreMatches &&
          searchMatches
        );
      }
    );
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

  // ==========================================
  // THEATRE OPTIONS
  // ==========================================

  const theatreOptions = useMemo(
    () =>
      [
        ...new Set(
          upcomingShows
            .map(
              (item) => item.theatre
            )
            .filter(Boolean)
        ),
      ].sort(),
    [upcomingShows]
  );

  // ==========================================
  // AVAILABLE DATES
  // ==========================================

  const dates = useMemo(
    () =>
      [
        ...new Set(
          filteredShows.map(
            (item) => item.dateKey
          )
        ),
      ].sort(),
    [filteredShows]
  );

  useEffect(() => {
    setSelectedDate((current) =>
      dates.includes(current)
        ? current
        : dates[0] || ""
    );
  }, [dates]);

  // ==========================================
  // SHOWS FOR SELECTED DATE
  // ==========================================

  const selectedShows = useMemo(
    () =>
      filteredShows
        .filter(
          (item) =>
            item.dateKey ===
            selectedDate
        )
        .sort((a, b) => {
          if (
            sortBy === "price-low"
          ) {
            return (
              Number(
                a.showPrice ?? Infinity
              ) -
              Number(
                b.showPrice ?? Infinity
              )
            );
          }

          if (
            sortBy === "price-high"
          ) {
            return (
              Number(
                b.showPrice ?? -Infinity
              ) -
              Number(
                a.showPrice ?? -Infinity
              )
            );
          }

          return (
            a.timestamp - b.timestamp
          );
        }),
    [
      filteredShows,
      selectedDate,
      sortBy,
    ]
  );

  useEffect(() => {
    setSelectedShowId((current) =>
      selectedShows.some(
        (item) =>
          item.showId === current
      )
        ? current
        : ""
    );
  }, [selectedShows]);

  const selectedShow =
    selectedShows.find(
      (item) =>
        item.showId &&
        item.showId ===
          selectedShowId
    );

  // ==========================================
  // CONTINUE TO SEAT SELECTION
  // ==========================================

  const handleBooking = () => {
    if (!id) {
      toast.error(
        "Movie ID is missing"
      );
      return;
    }

    if (!selectedShow) {
      toast.error(
        "Please select a theatre and showtime"
      );
      return;
    }

    const query =
      new URLSearchParams({
        showId:
          selectedShow.showId,
        language:
          selectedShow.language,
        format:
          selectedShow.format,
      });

    navigate(
      `/movies/${encodeURIComponent(
        String(id)
      )}/${encodeURIComponent(
        selectedShow.dateKey
      )}?${query.toString()}`
    );

    window.scrollTo(0, 0);
  };

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <div className="py-8 text-white">
      <div className="rounded-2xl border border-white/10 bg-[#141419] p-5 shadow-xl sm:p-8">

        {/* BOOKING HEADING */}

        <div className="mb-8">
          <div className="flex items-center gap-3">
            <Ticket className="h-6 w-6 text-primary" />

            <h2 className="text-xl font-bold sm:text-2xl">
              Book Your Tickets
            </h2>
          </div>

          <p className="mt-2 text-sm text-gray-400">
            Choose your language,
            screening format, date,
            theatre and showtime.
          </p>

          {selectedCity && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-400">
              <MapPin className="h-3.5 w-3.5 text-primary" />
              Showing in {selectedCity}
            </p>
          )}
        </div>

        {/* ======================================
            FILTER SHOWTIMES
        ====================================== */}

        <div className="mb-7 rounded-xl border border-white/10 bg-[#1d293c] p-3 sm:p-4">

          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              Filter Showtimes
            </h3>

            <button
              type="button"
              onClick={resetFilters}
              className="flex items-center gap-1 text-xs text-pink-400 hover:text-pink-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">

            {/* PRICE RANGE */}

            <label className="flex flex-col gap-1 text-xs text-gray-400">
              Price Range

              <select
                value={priceRange}
                onChange={(event) => {
                  setPriceRange(
                    event.target.value
                  );
                  setSelectedShowId("");
                }}
                className="w-full rounded-lg border border-white/15 bg-[#141419] px-3 py-2.5 text-sm text-white"
              >
                <option value="all">
                  All prices
                </option>

                <option value="under200">
                  Under ₹200
                </option>

                <option value="200to400">
                  ₹200–₹400
                </option>

                <option value="over400">
                  Above ₹400
                </option>
              </select>
            </label>

            {/* SPECIAL FORMATS */}

            <div className="relative">
              <span className="mb-1 block text-xs text-gray-400">
                Special Formats
              </span>

              <button
                type="button"
                aria-expanded={
                  openSpecialFormats
                }
                onClick={() =>
                  setOpenSpecialFormats(
                    (current) => !current
                  )
                }
                className="flex w-full items-center justify-between rounded-lg border border-white/15 bg-[#141419] px-3 py-2.5 text-left text-sm"
              >
                {specialFormats.length
                  ? `${specialFormats.length} selected`
                  : "All special formats"}

                <ChevronDown
                  className={`h-4 w-4 transition ${
                    openSpecialFormats
                      ? "rotate-180"
                      : ""
                  }`}
                />
              </button>

              {openSpecialFormats && (
                <div className="absolute left-0 top-full z-30 mt-1 w-full min-w-[190px] rounded-lg border border-white/15 bg-[#222c40] p-2 shadow-2xl">
                  {SPECIAL_FORMATS.map(
                    (feature) => (
                      <label
                        key={feature}
                        className="flex cursor-pointer items-center justify-between gap-4 rounded-md px-2 py-2 text-sm hover:bg-white/5"
                      >
                        <span>
                          {feature}
                        </span>

                        <input
                          type="checkbox"
                          checked={
                            specialFormats.includes(
                              feature
                            )
                          }
                          onChange={() =>
                            toggleSpecialFormat(
                              feature
                            )
                          }
                          className="h-4 w-4 accent-pink-500"
                        />
                      </label>
                    )
                  )}

                  <p className="px-2 pb-1 pt-2 text-[11px] text-gray-400">
                    Only shows tagged with
                    selected features will
                    appear.
                  </p>
                </div>
              )}
            </div>

            {/* PREFERRED TIME */}

            <label className="flex flex-col gap-1 text-xs text-gray-400">
              Preferred Time

              <select
                value={preferredTime}
                onChange={(event) => {
                  setPreferredTime(
                    event.target.value
                  );
                  setSelectedShowId("");
                }}
                className="w-full rounded-lg border border-white/15 bg-[#141419] px-3 py-2.5 text-sm text-white"
              >
                <option value="any">
                  Any time
                </option>

                <option value="morning">
                  Morning (5 AM–12 PM)
                </option>

                <option value="afternoon">
                  Afternoon (12–5 PM)
                </option>

                <option value="evening">
                  Evening (5–9 PM)
                </option>

                <option value="night">
                  Night (9 PM–5 AM)
                </option>
              </select>
            </label>

            {/* SORT BY */}

            <label className="flex flex-col gap-1 text-xs text-gray-400">
              Sort By

              <select
                value={sortBy}
                onChange={(event) =>
                  setSortBy(
                    event.target.value
                  )
                }
                className="w-full rounded-lg border border-white/15 bg-[#141419] px-3 py-2.5 text-sm text-white"
              >
                <option value="earliest">
                  Earliest show
                </option>

                <option value="price-low">
                  Price: Low to High
                </option>

                <option value="price-high">
                  Price: High to Low
                </option>
              </select>
            </label>

            {/* THEATRE FILTER */}

            <label className="flex flex-col gap-1 text-xs text-gray-400">
              Other Filters · Theatre

              <select
                value={theatreFilter}
                onChange={(event) => {
                  setTheatreFilter(
                    event.target.value
                  );
                  setSelectedShowId("");
                }}
                className="w-full rounded-lg border border-white/15 bg-[#141419] px-3 py-2.5 text-sm text-white"
              >
                <option value="all">
                  All theatres
                </option>

                {theatreOptions.map(
                  (theatre) => (
                    <option
                      key={theatre}
                      value={theatre}
                    >
                      {theatre}
                    </option>
                  )
                )}
              </select>
            </label>

            {/* SEARCH */}

            <label className="flex flex-col gap-1 text-xs text-gray-400 sm:col-span-2 lg:col-span-3">
              Search theatre or show

              <span className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#141419] px-3">
                <Search className="h-4 w-4 text-gray-400" />

                <input
                  type="search"
                  value={searchTerm}
                  onChange={(event) => {
                    setSearchTerm(
                      event.target.value
                    );
                    setSelectedShowId("");
                  }}
                  placeholder="Search theatres, cities, languages..."
                  className="w-full bg-transparent py-2.5 text-sm text-white outline-none placeholder:text-gray-500"
                />
              </span>
            </label>
          </div>

          <p className="mt-3 text-xs text-gray-400">
            {filteredShows.length} upcoming{" "}
            {filteredShows.length === 1
              ? "show"
              : "shows"}{" "}
            match your filters
          </p>
        </div>

        {/* ======================================
            LANGUAGE SELECTION
        ====================================== */}

        <div className="mb-7">
          <div className="mb-3 flex items-center gap-2">
            <Languages className="h-5 w-5 text-primary" />

            <h3 className="font-semibold">
              Language
            </h3>
          </div>

          {languages.length === 0 ? (
            <p className="text-sm text-gray-400">
              No upcoming languages
              available in this city.
            </p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {languages.map(
                (language) => (
                  <button
                    key={language}
                    type="button"
                    aria-pressed={
                      selectedLanguage ===
                      language
                    }
                    onClick={() => {
                      setSelectedLanguage(
                        (current) =>
                          current === language
                            ? ""
                            : language
                      );

                      setSelectedFormat("");
                      setSelectedShowId("");
                    }}
                    className={`rounded-full border px-5 py-2 text-sm transition ${
                      selectedLanguage ===
                      language
                        ? "border-primary bg-primary text-white"
                        : "border-white/20 bg-white/5 hover:border-primary"
                    }`}
                  >
                    {language}
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {/* ======================================
            SCREENING FORMAT
        ====================================== */}

        <div className="mb-7">
          <div className="mb-3 flex items-center gap-2">
            <MonitorPlay className="h-5 w-5 text-primary" />

            <h3 className="font-semibold">
              Screening Format
            </h3>
          </div>

          <div className="flex flex-wrap gap-3">
            {formats.map(
              (format) => (
                <button
                  key={format}
                  type="button"
                  aria-pressed={
                    selectedFormat ===
                    format
                  }
                  onClick={() => {
                    setSelectedFormat(
                      (current) =>
                        current === format
                          ? ""
                          : format
                    );

                    setSelectedShowId("");
                  }}
                  className={`rounded-full border px-5 py-2 text-sm transition ${
                    selectedFormat ===
                    format
                      ? "border-primary bg-primary text-white"
                      : "border-white/20 bg-white/5 hover:border-primary"
                  }`}
                >
                  {format}
                </button>
              )
            )}
          </div>
        </div>

        {/* ======================================
            SELECT DATE
        ====================================== */}

        <div className="mb-8">
          <div className="mb-3 flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-primary" />

            <h3 className="font-semibold">
              Select Date
            </h3>
          </div>

          {dates.length === 0 ? (
            <p className="text-sm text-gray-400">
              No upcoming screenings
              match your selection.
            </p>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-2">
              {dates.map((date) => {
                const parsed = new Date(
                  `${date}T00:00:00`
                );

                return (
                  <button
                    key={date}
                    type="button"
                    aria-pressed={
                      selectedDate === date
                    }
                    onClick={() => {
                      setSelectedDate(date);
                      setSelectedShowId("");
                    }}
                    className={`flex min-w-20 flex-col items-center rounded-xl border px-4 py-3 transition ${
                      selectedDate === date
                        ? "border-primary bg-primary text-white"
                        : "border-white/15 bg-white/5 hover:border-primary"
                    }`}
                  >
                    <span className="text-xs">
                      {parsed.toLocaleDateString(
                        "en-IN",
                        {
                          weekday: "short",
                        }
                      )}
                    </span>

                    <span className="text-xl font-bold">
                      {parsed.getDate()}
                    </span>

                    <span className="text-xs">
                      {parsed.toLocaleDateString(
                        "en-IN",
                        {
                          month: "short",
                        }
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* ======================================
            THEATRES AND SHOWTIMES
        ====================================== */}

        <div>
          <div className="mb-4 flex items-center gap-2">
            <MapPin className="h-5 w-5 text-primary" />

            <h3 className="text-lg font-semibold">
              Available Theatres & Showtimes
            </h3>
          </div>

          {selectedShows.length === 0 ? (
            <p className="rounded-xl border border-white/10 bg-white/5 p-5 text-sm text-gray-400">
              No screenings available
              for the selected options.
              Try another language,
              format or date.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {selectedShows.map(
                (item, index) => {
                  const isSelected =
                    selectedShowId ===
                      item.showId &&
                    Boolean(item.showId);

                  return (
                    <div
                      key={
                        item.showId ||
                        `${item.theatre}-${item.timestamp}-${index}`
                      }
                      className={`rounded-xl border p-5 transition ${
                        isSelected
                          ? "border-primary bg-primary/10"
                          : "border-white/10 bg-black/25"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <MapPin className="mt-1 h-5 w-5 shrink-0 text-primary" />

                        <div>
                          <h4 className="font-semibold">
                            {item.theatre ||
                              "Theatre not specified"}
                          </h4>

                          <p className="text-sm text-gray-400">
                            {item.city ||
                              "City not specified"}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2 text-xs">
                        <span className="rounded-md bg-white/10 px-3 py-1.5">
                          {item.language ||
                            "Language unavailable"}
                        </span>

                        <span className="rounded-md bg-white/10 px-3 py-1.5">
                          {item.format}
                        </span>

                        {item.specialFormats.map(
                          (feature) => (
                            <span
                              key={feature}
                              className="rounded-md bg-pink-500/10 px-3 py-1.5 text-pink-300"
                            >
                              {feature}
                            </span>
                          )
                        )}
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-3">
                        <div>
                          <p className="flex items-center gap-2 text-sm font-semibold">
                            <Clock className="h-4 w-4 text-primary" />

                            {item.time}
                          </p>

                          {item.showPrice != null && (
                            <p className="mt-2 text-sm text-gray-400">
                              ₹{item.showPrice} per seat
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={!item.showId}
                          onClick={() =>
                            setSelectedShowId(
                              item.showId
                            )
                          }
                          className={`rounded-lg border px-4 py-2 text-sm font-semibold transition disabled:opacity-40 ${
                            isSelected
                              ? "border-primary bg-primary text-white"
                              : "border-primary text-primary hover:bg-primary hover:text-white"
                          }`}
                        >
                          {isSelected
                            ? "Selected"
                            : "Select"}
                        </button>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          )}
        </div>

        {/* ======================================
            CONTINUE TO SEATS
        ====================================== */}

        <div className="mt-8 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center">

          <div className="text-sm text-gray-400">
            {selectedShow ? (
              <p>
                {selectedShow.language}
                {" • "}
                {selectedShow.format}
                {" • "}
                {selectedShow.theatre}
                {" • "}
                {selectedShow.time}
              </p>
            ) : (
              <p>
                Select a showtime to continue.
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

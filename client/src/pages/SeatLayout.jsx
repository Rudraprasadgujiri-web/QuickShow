
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useParams, useSearchParams } from "react-router-dom";
import { assets } from "../assets/assets";
import Loading from "../components/Loading";
import {
  ArrowRightIcon,
  ClockIcon,
  MapPin,
  Languages,
  MonitorPlay,
  RefreshCw,
  CalendarDays,
  Ticket,
} from "lucide-react";
import BlurCircle from "../components/BlurCircle";
import toast from "react-hot-toast";
import { useAppContext } from "../context/AppContext";

const groupRows = [
  ["A", "B"],
  ["C", "D"],
  ["E", "F"],
  ["G", "H"],
  ["I", "J"],
];

const CATEGORY_ROWS = {
  Economy: ["A", "B"],
  Regular: ["C", "D"],
  Premium: ["E", "F", "G", "H"],
  Recliner: ["I", "J"],
};

const CATEGORY_COLORS = {
  Economy: "border-sky-500",
  Regular: "border-teal-500",
  Premium: "border-amber-500",
  Recliner: "border-violet-500",
};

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
  return LANGUAGE_NAMES[text.toLowerCase()] || text;
};

const formatINR = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);

// Format dates using Indian Standard Time.
const getDateKey = (value) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type) => parts.find((part) => part.type === type)?.value || "";
  return `${read("year")}-${read("month")}-${read("day")}`;
};

const getTimeLabel = (value) => {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

// Read the category configuration stored in MongoDB.
// Older shows without seatCategories use showPrice.
const getCategories = (screening) => {
  if (!screening) return [];

  const configured = Array.isArray(screening.seatCategories)
    ? screening.seatCategories
    : [];

  const fallbackPrice = Number(screening.showPrice);

  return Object.entries(CATEGORY_ROWS).map(([name, rows]) => {
    const category = configured.find(
      (item) =>
        String(item?.name || "").toLowerCase() ===
        name.toLowerCase()
    );

    const price =
      category?.price !== undefined &&
      category?.price !== null
        ? Number(category.price)
        : fallbackPrice;

    return {
      name,
      rows: Array.isArray(category?.rows) && category.rows.length
        ? category.rows
        : rows,
      price: Number.isFinite(price) ? price : null,
    };
  });
};

const getSeatDetails = (seatId, categories) => {
  const row = seatId.charAt(0);

  const category = categories.find((item) =>
    item.rows.includes(row)
  );

  return {
    seatId,
    category: category?.name || "Standard",
    price: category?.price ?? null,
  };
};

const SeatLayout = () => {
  const { id, date } = useParams();
  const [searchParams] = useSearchParams();

  const requestedShowId = searchParams.get("showId");
  const requestedLanguage = searchParams.get("language");
  const requestedFormat = searchParams.get("format");

  const { axios, getToken, user } = useAppContext();

  const [show, setShow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedTime, setSelectedTime] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [occupiedSeats, setOccupiedSeats] = useState([]);
  const [confirmedSeats, setConfirmedSeats] = useState([]);
  const [heldSeats, setHeldSeats] = useState([]);
  const [availabilityError, setAvailabilityError] = useState(false);
  const [availabilityReady, setAvailabilityReady] = useState(false);
  const availabilityRequest = useRef(0);
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [isBooking, setIsBooking] = useState(false);
  const [seatsLoading, setSeatsLoading] = useState(false);

  // FETCH MOVIE AND SHOWS
  const getShow = useCallback(async () => {
    if (!id) {
      setShow(null);
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const { data } = await axios.get(
        `/api/show/${encodeURIComponent(id)}`
      );

      if (data.success) {
        setShow(data);
      } else {
        setShow(null);
        toast.error(data.message || "Unable to load show");
      }
    } catch (error) {
      console.error("Get show error:", error);

      setShow(null);

      toast.error(
        error.response?.data?.message ||
          "Unable to load movie and show information"
      );
    } finally {
      setLoading(false);
    }
  }, [axios, id]);

  useEffect(() => {
    getShow();
  }, [getShow]);

  useEffect(() => {
    const refreshClock = () => setCurrentTime(Date.now());
    const interval = window.setInterval(refreshClock, 30000);
    window.addEventListener("focus", refreshClock);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshClock);
    };
  }, []);

  // NORMALIZE SHOWTIMES
  const showtimes = useMemo(() => {
    if (!show) return [];

    const source = show.dateTime ?? show.shows ?? [];
    let records = [];

    if (Array.isArray(source)) {
      records = source.map((item) => ({
        item,
        fallbackDate: "",
      }));
    } else if (source && typeof source === "object") {
      records = Object.entries(source).flatMap(
        ([dateKey, items]) =>
          (Array.isArray(items) ? items : [items]).map(
            (item) => ({
              item,
              fallbackDate: dateKey,
            })
          )
      );
    }

    return records
      .map(({ item, fallbackDate }) => {
        if (!item || typeof item !== "object") {
          return null;
        }

        const rawDate =
          item.showDateTime ||
          item.dateTime ||
          item.date ||
          fallbackDate;

        const parsedDate = new Date(rawDate);

        const validDate = !Number.isNaN(
          parsedDate.getTime()
        );

        const dateKey =
          item.dateKey ||
          (validDate ? getDateKey(parsedDate) : fallbackDate);

        const time =
          item.time ||
          item.showTime ||
          (validDate ? getTimeLabel(parsedDate) : "");

        return {
          ...item,
          showId: String(
            item.showId || item._id || item.id || ""
          ),
          dateKey,
          time,
          language: normalizeLanguage(item.language),
          format: String(
            item.format || item.screenFormat || "2D"
          ).toUpperCase(),
          timestamp: validDate
            ? parsedDate.getTime()
            : null,
        };
      })
      .filter(
        (item) =>
          item &&
          item.showId &&
          item.dateKey === date &&
          (item.timestamp === null ||
            item.timestamp > currentTime)
      )
      .sort(
        (a, b) =>
          (a.timestamp || 0) - (b.timestamp || 0)
      );
  }, [show, date, currentTime]);

  // FILTER BY SCREENING, LANGUAGE AND FORMAT
  const availableShowtimes = useMemo(() => {
    return showtimes.filter((item) => {
      const matchesId =
        !requestedShowId ||
        item.showId === String(requestedShowId);

      const matchesLanguage =
        !requestedLanguage ||
        item.language.toLowerCase() ===
          normalizeLanguage(requestedLanguage).toLowerCase();

      const matchesFormat =
        !requestedFormat ||
        item.format === requestedFormat.toUpperCase();

      return (
        matchesId &&
        matchesLanguage &&
        matchesFormat
      );
    });
  }, [
    showtimes,
    requestedShowId,
    requestedLanguage,
    requestedFormat,
  ]);

  // SELECT THE EXACT SCREENING
  useEffect(() => {
    if (!availableShowtimes.length) {
      setSelectedTime(null);
      return;
    }

    if (requestedShowId) {
      const requested = availableShowtimes.find(
        (item) =>
          item.showId === String(requestedShowId)
      );

      setSelectedTime(requested || null);
      return;
    }

    setSelectedTime(null);
  }, [availableShowtimes, requestedShowId]);

  // CATEGORY PRICES FOR THE SELECTED SCREENING
  const seatCategories = useMemo(
    () => getCategories(selectedTime),
    [selectedTime]
  );

  const selectedSeatDetails = useMemo(
    () =>
      selectedSeats.map((seatId) =>
        getSeatDetails(seatId, seatCategories)
      ),
    [selectedSeats, seatCategories]
  );

  // Calculate money in paise to avoid floating-point errors.
  const totalPaise = useMemo(
    () =>
      selectedSeatDetails.reduce(
        (sum, seat) =>
          sum + Math.round(Number(seat.price || 0) * 100),
        0
      ),
    [selectedSeatDetails]
  );

  const ticketTotal = totalPaise / 100;

  const hasInvalidPrice = selectedSeatDetails.some(
    (seat) =>
      seat.price === null ||
      !Number.isFinite(seat.price) ||
      seat.price < 0.5
  );

  // FETCH OCCUPIED AND HELD SEATS
  const getOccupiedSeats = useCallback(async ({ silent = false } = {}) => {
    if (!selectedTime?.showId) return;
    const requestId = ++availabilityRequest.current;
    if (!silent) setSeatsLoading(true);

    try {
      const token = user ? await getToken() : null;
      const config = token
        ? { headers: { Authorization: `Bearer ${token}` } }
        : {};
      const { data } = await axios.get(
        `/api/booking/seats/${encodeURIComponent(selectedTime.showId)}`,
        config
      );
      if (requestId !== availabilityRequest.current) return;
      if (!data.success) throw new Error(data.message || "Unable to load seats");

      const booked = Array.isArray(data.confirmedSeats)
        ? data.confirmedSeats : Array.isArray(data.occupiedSeats)
          ? data.occupiedSeats : [];
      const held = Array.isArray(data.heldSeats) ? data.heldSeats : [];
      const mine = Array.isArray(data.myHeldSeats) ? data.myHeldSeats : [];
      const otherHolds = held.filter((seat) => !mine.includes(seat));
      const unavailable = [...new Set([...booked, ...otherHolds])];
      setConfirmedSeats(booked);
      setHeldSeats(otherHolds);
      setOccupiedSeats(unavailable);
      setSelectedSeats((previous) => previous.filter((seat) => !unavailable.includes(seat)));
      setAvailabilityError(false);
      setAvailabilityReady(true);
    } catch (error) {
      if (requestId !== availabilityRequest.current) return;
      console.error("Seat availability error:", error);
      setAvailabilityError(true);
      setAvailabilityReady(false);
      setSelectedSeats([]);
      if (!silent) toast.error(error.response?.data?.message || error.message || "Unable to load seat availability");
    } finally {
      if (requestId === availabilityRequest.current) setSeatsLoading(false);
    }
  }, [axios, getToken, selectedTime?.showId, user]);

  useEffect(() => {
    availabilityRequest.current += 1;
    setSelectedSeats([]);
    setOccupiedSeats([]);
    setConfirmedSeats([]);
    setHeldSeats([]);
    setAvailabilityError(false);
    setAvailabilityReady(false);
    if (!selectedTime?.showId) return;
    getOccupiedSeats();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        getOccupiedSeats({ silent: true });
      }
    }, 20000);
    const onFocus = () => getOccupiedSeats({ silent: true });
    window.addEventListener("focus", onFocus);
    return () => {
      availabilityRequest.current += 1;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [selectedTime?.showId, getOccupiedSeats]);

  // SELECT OR DESELECT SEAT
  const handleSeatClick = (seatId) => {
    if (!selectedTime) {
      toast.error("Please select a showtime first");
      return;
    }

    if (!availabilityReady || availabilityError || seatsLoading || isBooking) {
      toast.error("Seat availability is updating. Please wait.");
      return;
    }

    if (occupiedSeats.includes(seatId)) {
      toast.error("This seat is unavailable");
      return;
    }

    setSelectedSeats((previous) => {
      if (previous.includes(seatId)) {
        return previous.filter(
          (seat) => seat !== seatId
        );
      }

      if (previous.length >= 5) {
        toast.error("You can only select 5 seats");
        return previous;
      }

      return [...previous, seatId];
    });
  };

  // RENDER SEAT BUTTONS WITH CATEGORY COLORS
  const renderSeats = (row, count = 9) => (
    <div key={row} className="mt-2 flex gap-2">
      <div className="flex flex-wrap items-center justify-center gap-2">
        {Array.from({ length: count }, (_, index) => {
          const seatId = `${row}${index + 1}`;

          const isSelected = selectedSeats.includes(seatId);
          const isOccupied = occupiedSeats.includes(seatId);
          const isBooked = confirmedSeats.includes(seatId);
          const isHeld = heldSeats.includes(seatId);

          const seat = getSeatDetails(
            seatId,
            seatCategories
          );

          const categoryColor =
            CATEGORY_COLORS[seat.category] ||
            "border-primary/60";

          return (
            <button
              key={seatId}
              type="button"
              disabled={
                isOccupied ||
                !availabilityReady ||
                availabilityError ||
                isBooking ||
                seatsLoading ||
                !selectedTime
              }
              onClick={() => handleSeatClick(seatId)}
              aria-label={`Seat ${seatId}, ${
                seat.category
              }, ${
                seat.price === null
                  ? "price unavailable"
                  : formatINR(seat.price)
              }${isBooked ? ", booked" : isHeld ? ", temporarily held" : isOccupied ? ", unavailable" : ""}`}
              title={`${seat.category} - ${
                seat.price === null
                  ? "Price unavailable"
                  : formatINR(seat.price)
              }`}
              aria-pressed={isSelected}
              className={`h-8 w-8 rounded border-2 text-[11px] transition ${
                isOccupied
                  ? "cursor-not-allowed border-gray-700 bg-gray-700 opacity-40"
                  : isSelected
                    ? "border-primary bg-primary text-white"
                    : `${categoryColor} cursor-pointer hover:bg-primary/20`
              }`}
            >
              {seatId}
            </button>
          );
        })}
      </div>
    </div>
  );

  // HOLD SEATS AND CREATE BOOKING
  const bookTickets = async () => {
    if (isBooking || seatsLoading || !availabilityReady || availabilityError) return;

    if (!user) {
      toast.error("Please log in to proceed");
      return;
    }

    if (!selectedTime?.showId) {
      toast.error("Please select a showtime");
      return;
    }

    if (selectedSeats.length === 0) {
      toast.error("Please select at least one seat");
      return;
    }

    if (hasInvalidPrice) {
      toast.error(
        "Ticket pricing is unavailable. Please try another show."
      );
      return;
    }

    if (selectedTime.timestamp !== null && selectedTime.timestamp <= Date.now()) {
      toast.error("This showtime has expired. Please select another show.");
      return;
    }

    setIsBooking(true);

    try {
      const token = await getToken();

      if (!token) {
        throw new Error(
          "Unable to authenticate. Please sign in again."
        );
      }

      const bookingDetails = {
        showId: selectedTime.showId,
        selectedSeats: [...selectedSeats],
      };

      const config = {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      };

      // Hold seats for five minutes.
      const holdResponse = await axios.post(
        "/api/booking/hold",
        bookingDetails,
        config
      );

      if (!holdResponse.data.success) {
        throw new Error(
          holdResponse.data.message ||
            "Unable to hold seats"
        );
      }

      // Backend independently calculates INR prices.
      const { data } = await axios.post(
        "/api/booking/create",
        bookingDetails,
        config
      );

      if (!data.success || !data.url) {
        throw new Error(
          data.message ||
            "Unable to create checkout session"
        );
      }

      window.location.assign(data.url);
    } catch (error) {
      console.error(
        "Booking error:",
        error.response?.data || error.message
      );

      toast.error(
        error.response?.data?.message ||
          error.message ||
          "Booking failed. Please try again."
      );

      await getOccupiedSeats();
    } finally {
      setIsBooking(false);
    }
  };

  if (loading) return <Loading />;

  if (!show) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-5 text-white">
        <p>Unable to load movie details.</p>

        <button
          type="button"
          onClick={getShow}
          className="rounded-md bg-primary px-5 py-2"
        >
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-10 px-6 pb-20 pt-32 text-white md:flex-row md:px-16 md:pt-40 lg:px-40">
      {/* SHOWTIME SIDEBAR */}
      <div className="h-max w-full rounded-xl border border-primary/20 bg-primary/10 py-8 md:sticky md:top-28 md:w-72 md:shrink-0">
        <h2 className="px-6 text-lg font-semibold">
          Selected Showtime
        </h2>

        {selectedTime && (
          <div className="mt-4 space-y-3 border-y border-white/10 px-6 py-4 text-sm text-gray-300">
            <p className="flex items-center gap-2">
              <MapPin size={16} className="text-primary" />
              {selectedTime.theatre ||
                "Theatre not specified"}
            </p>

            {selectedTime.city && (
              <p className="pl-6 text-xs text-gray-400">
                {selectedTime.city}
              </p>
            )}

            <p className="flex items-center gap-2">
              <Languages size={16} className="text-primary" />
              {selectedTime.language ||
                "Language not specified"}
            </p>

            <p className="flex items-center gap-2">
              <MonitorPlay size={16} className="text-primary" />
              {selectedTime.format}
            </p>

            <p className="text-xs text-gray-400">
              Date: {selectedTime.dateKey}
            </p>
          </div>
        )}

        <div className="mt-4 space-y-1">
          {availableShowtimes.map((item) => {
            const prices = getCategories(item)
              .map((category) => category.price)
              .filter(
                (price) =>
                  price !== null && price >= 0
              );

            const lowestPrice = prices.length
              ? Math.min(...prices)
              : null;

            return (
              <button
                key={item.showId}
                type="button"
                onClick={() => {
                  setSelectedTime(item);
                  setSelectedSeats([]);
                }}
                className={`flex w-full items-center gap-2 px-6 py-3 text-left transition ${
                  selectedTime?.showId === item.showId
                    ? "bg-primary text-white"
                    : "hover:bg-primary/20"
                }`}
              >
                <ClockIcon className="h-4 w-4" />

                <span className="text-sm">
                  {item.time || "Time unavailable"}
                </span>

                {lowestPrice !== null && (
                  <span className="ml-auto text-xs">
                    From {formatINR(lowestPrice)}
                  </span>
                )}
              </button>
            );
          })}

          {availableShowtimes.length === 0 && (
            <p className="px-6 py-3 text-sm text-gray-400">
              No matching showtime available. Please return
              to Movie Details and select another screening.
            </p>
          )}

          {!requestedShowId &&
            availableShowtimes.length > 0 && (
              <p className="px-6 pt-3 text-xs text-gray-400">
                Select a showtime to continue.
              </p>
            )}
        </div>
      </div>

      {/* SEAT SELECTION */}
      <div className="relative flex min-w-0 flex-1 flex-col items-center">
        <BlurCircle top="-100px" left="-100px" />
        <BlurCircle bottom="0" right="0" />

        <h1 className="mb-2 text-2xl font-semibold">
          Select Your Seats
        </h1>
        <p className="mb-5 text-center text-xs text-gray-400">
          Choose up to 5 seats. Availability refreshes automatically every 20 seconds.
        </p>
        {selectedTime && (
          <div className="mb-5 flex flex-wrap items-center justify-center gap-3 text-xs text-gray-300">
            <span className="flex items-center gap-1"><CalendarDays size={14} />{selectedTime.dateKey}</span>
            <span className="flex items-center gap-1"><ClockIcon size={14} />{selectedTime.time}</span>
            <span className="flex items-center gap-1"><MapPin size={14} />{selectedTime.theatre || "Theatre not specified"}</span>
          </div>
        )}
        {selectedTime && (
          <div className="mb-5 flex items-center gap-3">
            <button type="button" onClick={() => getOccupiedSeats()} disabled={seatsLoading || isBooking}
              className="flex items-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-xs disabled:opacity-50">
              <RefreshCw size={14} className={seatsLoading ? "animate-spin" : ""} /> Refresh seats
            </button>
            {availabilityError && <span className="text-xs text-amber-300">Availability unavailable — retry to select seats.</span>}
          </div>
        )}

        <img
          src={assets.screenImage}
          alt="Cinema screen"
          className="max-w-full"
        />

        <p className="mb-6 text-sm text-gray-400">
          SCREEN SIDE
        </p>

        {/* CATEGORY PRICING DISPLAY */}
        {selectedTime && (
          <div className="mb-6 grid w-full max-w-xl grid-cols-2 gap-3 sm:grid-cols-4">
            {seatCategories.map((category) => (
              <div
                key={category.name}
                className={`rounded-xl border-2 ${
                  CATEGORY_COLORS[category.name]
                } bg-white/[0.03] p-3 text-center`}
              >
                <p className="text-sm font-semibold">
                  {category.name}
                </p>

                <p className="mt-1 text-lg font-bold text-white">
                  {category.price === null
                    ? "N/A"
                    : formatINR(category.price)}
                </p>

                <p className="mt-1 text-xs text-gray-400">
                  Rows {category.rows.join(", ")}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 flex flex-col items-center text-xs text-gray-300">
          <div className="mb-6 grid grid-cols-2 gap-8 md:grid-cols-1 md:gap-2">
            {groupRows[0].map((row) => renderSeats(row))}
          </div>

          <div className="grid grid-cols-2 gap-11">
            {groupRows.slice(1).map((group, index) => (
              <div key={index}>
                {group.map((row) => renderSeats(row))}
              </div>
            ))}
          </div>
        </div>

        {/* SEAT LEGEND */}
        <div className="mt-8 flex flex-wrap justify-center gap-5 text-xs text-gray-400">
          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded border border-primary/60" />
            Available
          </div>

          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded bg-primary" />
            Selected
          </div>

          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded bg-gray-700" />
            Booked
          </div>
          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded border border-amber-500 bg-amber-500/30" />
            Temporarily held
          </div>
        </div>

        {/* BOOKING SUMMARY */}
        <div className="mt-8 w-full max-w-md rounded-xl border border-white/10 bg-white/5 p-5">
          <h3 className="mb-4 flex items-center gap-2 font-semibold"><Ticket size={17} className="text-primary" />
            Booking Summary
          </h3>

          <div className="space-y-3 text-sm text-gray-300">
            <div className="flex justify-between gap-4">
              <span>Selected Seats</span>
              <span>{selectedSeats.length}</span>
            </div>

            <div className="flex justify-between gap-4">
              <span>Seat Numbers</span>
              <span className="text-right">
                {selectedSeats.length
                  ? selectedSeats.join(", ")
                  : "None"}
              </span>
            </div>

            {selectedSeatDetails.length > 0 && (
              <div className="space-y-2 border-t border-white/10 pt-3">
                <p className="font-medium text-white">
                  Seat-wise Pricing
                </p>

                {selectedSeatDetails.map((seat) => (
                  <div
                    key={seat.seatId}
                    className="flex justify-between gap-3"
                  >
                    <span>
                      {seat.seatId} — {seat.category}
                    </span>

                    <span>
                      {seat.price === null
                        ? "N/A"
                        : formatINR(seat.price)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-between gap-4 border-t border-white/10 pt-3 font-semibold text-white">
              <span>Ticket Subtotal</span>
              <span>
                {hasInvalidPrice
                  ? "Price unavailable"
                  : formatINR(ticketTotal)}
              </span>
            </div>
          </div>

          <p className="mt-3 text-xs text-gray-500">
            Prices are in Indian rupees. Any additional
            checkout charges are displayed by the payment
            provider.
          </p>
        </div>

        {/* CHECKOUT BUTTON */}
        <button
          type="button"
          onClick={bookTickets}
          disabled={
            isBooking ||
            seatsLoading ||
            !selectedTime ||
            selectedSeats.length === 0 ||
            hasInvalidPrice
          }
          className="mt-8 flex items-center gap-2 rounded-full bg-primary px-10 py-3 text-sm font-medium transition hover:bg-primary-dull active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isBooking
            ? "Processing..."
            : seatsLoading
              ? "Loading Seats..."
              : `Proceed to Checkout — ${formatINR(ticketTotal)}`}

          {!isBooking && !seatsLoading && (
            <ArrowRightIcon
              strokeWidth={3}
              className="h-4 w-4"
            />
          )}
        </button>
      </div>
    </div>
  );
};

export default SeatLayout;


import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import toast from "react-hot-toast";
import { QRCodeSVG } from "qrcode.react";

import Loading from "../components/Loading";
import BlurCircle from "../components/BlurCircle";
import timeFormat from "../lib/timeFormat";
import { dateFormat } from "../lib/dateFormat";
import { useAppContext } from "../context/AppContext";

const CUTOFF_MS = 2 * 60 * 60 * 1000;

// Format prices in Indian rupees
const formatINR = (amount) => {
  const value = Number(amount);

  if (!Number.isFinite(value)) {
    return "₹0";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
};

const MyBookings = () => {
  const {
    axios,
    getToken,
    user,
    image_base_url,
  } = useAppContext();

  const [bookings, setBookings] = useState([]);
  const [selectedTicketId, setSelectedTicketId] =
    useState(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [payingBookingId, setPayingBookingId] =
    useState(null);

  const [cancellingBookingId, setCancellingBookingId] =
    useState(null);

  const [confirmCancellationId, setConfirmCancellationId] =
    useState(null);

  const [now, setNow] = useState(Date.now());

  const mountedRef = useRef(true);
  const fetchingRef = useRef(false);
  const previousPaidRef = useRef(new Set());
  const hasLoadedRef = useRef(false);

  // ==========================================
  // FETCH CUSTOMER BOOKINGS
  // ==========================================

  const getMyBookings = useCallback(
    async ({ silent = false } = {}) => {
      if (!user) {
        if (mountedRef.current) {
          setBookings([]);
          setIsLoading(false);
          setIsRefreshing(false);
        }
        return;
      }

      if (fetchingRef.current) return;

      fetchingRef.current = true;

      if (!silent && mountedRef.current) {
        setIsRefreshing(true);
      }

      try {
        const token = await getToken();

        if (!token) {
          throw new Error(
            "Your session has expired. Please sign in again."
          );
        }

        const { data } = await axios.get(
          "/api/user/bookings",
          {
            params: {
              _refresh: Date.now(),
            },
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!data?.success) {
          throw new Error(
            data?.message || "Unable to load bookings."
          );
        }

        const latestBookings = Array.isArray(data.bookings)
          ? data.bookings
          : [];

        if (!mountedRef.current) return;

        const paidIds = new Set(
          latestBookings
            .filter((booking) => booking.isPaid === true)
            .map((booking) => String(booking._id))
        );

        if (hasLoadedRef.current) {
          const newlyPaid = latestBookings.filter(
            (booking) =>
              booking.isPaid === true &&
              !previousPaidRef.current.has(
                String(booking._id)
              )
          );

          if (newlyPaid.length > 0) {
            toast.success(
              newlyPaid.length === 1
                ? "Payment confirmed successfully!"
                : `${newlyPaid.length} payments confirmed!`
            );
          }
        }

        previousPaidRef.current = paidIds;
        hasLoadedRef.current = true;

        setBookings(latestBookings);
      } catch (error) {
        console.error(
          "Get bookings error:",
          error.response?.data || error.message
        );

        if (!silent && mountedRef.current) {
          toast.error(
            error.response?.data?.message ||
              error.message ||
              "Unable to load bookings."
          );
        }
      } finally {
        fetchingRef.current = false;

        if (mountedRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [axios, getToken, user]
  );

  // ==========================================
  // INITIAL LOAD
  // ==========================================

  useEffect(() => {
    mountedRef.current = true;
    hasLoadedRef.current = false;
    previousPaidRef.current = new Set();

    if (user) {
      setIsLoading(true);
      getMyBookings();
    } else {
      setBookings([]);
      setIsLoading(false);
    }

    return () => {
      mountedRef.current = false;
    };
  }, [user, getMyBookings]);

  // ==========================================
  // AUTOMATIC REFRESH EVERY 3 SECONDS
  // ==========================================

  useEffect(() => {
    if (!user) return;

    const refreshInterval = window.setInterval(() => {
      setNow(Date.now());

      if (document.visibilityState === "visible") {
        getMyBookings({ silent: true });
      }
    }, 3000);

    return () => {
      window.clearInterval(refreshInterval);
    };
  }, [user, getMyBookings]);

  // Refresh when customer returns to the tab
  useEffect(() => {
    if (!user) return;

    const refresh = () => {
      if (document.visibilityState === "visible") {
        setNow(Date.now());
        getMyBookings({ silent: true });
      }
    };

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener(
        "visibilitychange",
        refresh
      );
    };
  }, [user, getMyBookings]);

  // ==========================================
  // RETRY PAYMENT
  // ==========================================

  const handlePayNow = async (bookingId) => {
    if (payingBookingId) return;

    try {
      setPayingBookingId(bookingId);

      const token = await getToken();

      if (!token) {
        throw new Error(
          "Please sign in again to continue."
        );
      }

      const { data } = await axios.post(
        `/api/booking/checkout/${bookingId}`,
        {},
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (data?.success && data?.url) {
        window.location.assign(data.url);
        return;
      }

      if (data?.isPaid === true) {
        toast.success("This booking is already paid.");
        await getMyBookings();
        return;
      }

      toast.error(
        data?.message || "Unable to start payment."
      );
    } catch (error) {
      console.error(
        "Pay Now error:",
        error.response?.data || error.message
      );

      toast.error(
        error.response?.data?.message ||
          error.message ||
          "Unable to start checkout."
      );

      if (error.response?.status === 409) {
        await getMyBookings();
      }
    } finally {
      if (mountedRef.current) {
        setPayingBookingId(null);
      }
    }
  };

  // ==========================================
  // CANCEL TICKET AND REQUEST STRIPE REFUND
  // ==========================================

  const handleCancelTicket = async (bookingId) => {
    if (cancellingBookingId) return;

    setCancellingBookingId(bookingId);

    try {
      const token = await getToken();

      if (!token) {
        throw new Error(
          "Please sign in again to continue."
        );
      }

      const { data } = await axios.post(
        `/api/booking/cancel/${bookingId}`,
        {},
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!data?.success) {
        throw new Error(
          data?.message ||
            "Cancellation could not be completed."
        );
      }

      setSelectedTicketId(null);
      setConfirmCancellationId(null);

      if (data.refundStatus === "succeeded") {
        toast.success(
          "Ticket cancelled. Full refund confirmed."
        );
      } else {
        toast.success(
          data.message ||
            "Refund request is processing."
        );
      }

      await getMyBookings({ silent: true });
    } catch (error) {
      console.error(
        "Cancel Ticket error:",
        error.response?.data || error.message
      );

      toast.error(
        error.response?.data?.message ||
          error.message ||
          "Cancellation failed. Please check your booking status."
      );

      await getMyBookings({ silent: true });
    } finally {
      if (mountedRef.current) {
        setCancellingBookingId(null);
      }
    }
  };

  // ==========================================
  // SELECTED BOOKING AND QR TICKET
  // ==========================================

  const cancellationBooking = bookings.find(
    (booking) =>
      String(booking._id) === confirmCancellationId
  );

  const selectedTicket = bookings.find(
    (booking) =>
      String(booking._id) === selectedTicketId
  );

  const ticketAvailable =
    selectedTicket?.isPaid === true &&
    (selectedTicket?.cancellationStatus || "active") ===
      "active" &&
    typeof selectedTicket?.ticketToken === "string" &&
    selectedTicket.ticketToken.length > 0;

  // Close popup with Escape
  useEffect(() => {
    if (!selectedTicketId && !confirmCancellationId) {
      return;
    }

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setSelectedTicketId(null);

        if (!cancellingBookingId) {
          setConfirmCancellationId(null);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    selectedTicketId,
    confirmCancellationId,
    cancellingBookingId,
  ]);

  if (isLoading) {
    return <Loading />;
  }

  return (
    <div className="relative min-h-[80vh] px-6 pb-16 pt-30 md:px-16 md:pt-40 lg:px-40">
      <BlurCircle top="100px" left="100px" />

      <div>
        <BlurCircle bottom="0px" left="600px" />
      </div>

      <div className="relative z-10">
        {/* PAGE HEADER */}

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg font-semibold">
            My Bookings
          </h1>

          {user && (
            <button
              type="button"
              onClick={() => getMyBookings()}
              disabled={isRefreshing}
              className="rounded-lg border border-white/20 px-4 py-2 text-sm text-gray-300 transition hover:border-primary hover:text-white disabled:opacity-50"
            >
              {isRefreshing
                ? "Refreshing..."
                : "Refresh Status"}
            </button>
          )}
        </div>

        {!user ? (
          <p className="text-gray-400">
            Please sign in to view your bookings.
          </p>
        ) : bookings.length === 0 ? (
          <p className="text-gray-400">
            You have no bookings yet.
          </p>
        ) : (
          bookings.map((item) => {
            const bookingId = String(item._id);

            const isPaid = item.isPaid === true;

            const isPaying =
              payingBookingId === bookingId;

            const cancellationStatus =
              item.cancellationStatus || "active";

            const isActive =
              cancellationStatus === "active";

            const refundNeedsReview =
              ["failed", "canceled", "requires_action"].includes(
                item.refundStatus
              );

            const showDate = item.show?.showDateTime
              ? new Date(item.show.showDateTime)
              : null;

            const hasValidShowDate =
              showDate &&
              !Number.isNaN(showDate.getTime());

            const showTime = hasValidShowDate
              ? showDate.getTime()
              : 0;

            const isExpired =
              hasValidShowDate &&
              showTime <= now;

            const canPay =
              !isPaid &&
              isActive &&
              hasValidShowDate &&
              !isExpired;

            // Cancel only before the 2-hour cutoff.
            const canCancel =
              isPaid &&
              isActive &&
              !item.isCheckedIn &&
              hasValidShowDate &&
              now < showTime - CUTOFF_MS;

            return (
              <div
                key={bookingId}
                className="mt-4 flex max-w-3xl flex-col justify-between rounded-lg border border-primary/20 bg-primary/8 p-2 md:flex-row"
              >
                {/* MOVIE DETAILS */}

                <div className="flex flex-col md:flex-row">
                  <img
                    src={
                      item.show?.movie?.poster_path
                        ? image_base_url +
                          item.show.movie.poster_path
                        : ""
                    }
                    alt={
                      item.show?.movie?.title ||
                      "Movie poster"
                    }
                    className="aspect-video h-auto rounded object-cover object-bottom md:max-w-45"
                  />

                  <div className="flex flex-col p-4">
                    <p className="text-lg font-semibold">
                      {item.show?.movie?.title ||
                        "Movie"}
                    </p>

                    <p className="text-sm text-gray-400">
                      {timeFormat(
                        item.show?.movie?.runtime || 0
                      )}
                    </p>

                    <p className="mt-auto text-sm text-gray-400">
                      {item.show?.showDateTime
                        ? dateFormat(
                            item.show.showDateTime
                          )
                        : "Show date unavailable"}
                    </p>

                    {(item.show?.language ||
                      item.show?.format) && (
                      <p className="mt-2 text-xs text-gray-400">
                        {[
                          item.show.language,
                          item.show.format,
                        ]
                          .filter(Boolean)
                          .join(" • ")}
                      </p>
                    )}

                    {item.show?.theatre && (
                      <p className="mt-1 text-xs text-gray-400">
                        {item.show.theatre}
                        {item.show.city
                          ? `, ${item.show.city}`
                          : ""}
                      </p>
                    )}
                  </div>
                </div>

                {/* BOOKING INFORMATION */}

                <div className="flex flex-col justify-between p-4 md:items-end md:text-right">
                  <div className="flex flex-wrap items-center gap-4">
                    <p className="mb-3 text-2xl font-semibold">
                      {formatINR(item.amount)}
                    </p>

                    {cancellationStatus === "cancelled" ? (
                      <span className="mb-3 rounded-full border border-gray-500/30 bg-gray-500/10 px-3 py-1.5 text-sm font-semibold text-gray-300">
                        Cancelled & Refunded
                      </span>
                    ) : cancellationStatus ===
                      "refund_pending" ? (
                      <span className="mb-3 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-sm font-semibold text-amber-300">
                        {refundNeedsReview
                          ? "Refund Requires Review"
                          : "Refund Processing"}
                      </span>
                    ) : isPaid ? (
                      <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-green-500/30 bg-green-500/10 px-3 py-1.5 text-sm font-semibold text-green-400">
                        <span className="h-2 w-2 rounded-full bg-green-400" />
                        Paid
                      </span>
                    ) : canPay ? (
                      <button
                        type="button"
                        onClick={() =>
                          handlePayNow(bookingId)
                        }
                        disabled={Boolean(payingBookingId)}
                        className="mb-3 cursor-pointer rounded-full bg-primary px-4 py-1.5 text-sm font-medium transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isPaying
                          ? "Loading..."
                          : "Pay Now"}
                      </button>
                    ) : (
                      <span className="mb-3 rounded-full border border-gray-600 px-3 py-1.5 text-sm text-gray-400">
                        {isExpired
                          ? "Expired — Unpaid"
                          : "Payment Unavailable"}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 text-sm">
                    <p>
                      <span className="text-gray-400">
                        Total Tickets:
                      </span>{" "}
                      {item.bookedSeats?.length || 0}
                    </p>

                    <p>
                      <span className="text-gray-400">
                        Seat Number:
                      </span>{" "}
                      {item.bookedSeats?.join(", ") ||
                        "N/A"}
                    </p>

                    <p className="text-xs text-gray-400">
                      Payment Status:{" "}
                      <span
                        className={
                          isPaid && isActive
                            ? "font-semibold text-green-400"
                            : "text-yellow-400"
                        }
                      >
                        {cancellationStatus === "cancelled"
                          ? "Refunded"
                          : cancellationStatus ===
                              "refund_pending"
                          ? refundNeedsReview
                            ? "Refund requires review"
                            : "Refund processing"
                          : isPaid
                          ? "Confirmed"
                          : "Awaiting confirmation"}
                      </span>
                    </p>

                    {/* QR TICKET BUTTON */}

                    {isPaid &&
                      isActive &&
                      item.ticketToken && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedTicketId(bookingId)
                          }
                          className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                        >
                          View QR Ticket
                        </button>
                      )}

                    {isPaid &&
                      isActive &&
                      !item.ticketToken && (
                        <p className="mt-2 text-xs text-amber-300">
                          Ticket is being prepared. Try
                          Refresh Status.
                        </p>
                      )}

                    {/* CANCEL TICKET BUTTON */}

                    {canCancel && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmCancellationId(
                            bookingId
                          )
                        }
                        disabled={Boolean(
                          cancellingBookingId
                        )}
                        className="mt-3 block rounded-lg border border-red-400/60 px-4 py-2 text-sm font-semibold text-red-300 transition hover:bg-red-500/10 disabled:opacity-50"
                      >
                        Cancel Ticket
                      </button>
                    )}

                    {isPaid && isActive && !canCancel && (
                      <div className="mt-3 space-y-1">
                        <span className="inline-block rounded-lg border border-gray-600/60 bg-gray-800/40 px-4 py-2 text-sm font-medium text-gray-300">
                          {item.isCheckedIn
                            ? "Already Checked In"
                            : !hasValidShowDate
                            ? "Cancellation Unavailable"
                            : "Cancellation Closed"}
                        </span>
                        <p className="text-xs text-gray-400">
                          {item.isCheckedIn
                            ? "Checked-in tickets cannot be cancelled."
                            : !hasValidShowDate
                            ? "The show date is unavailable. Contact support for assistance."
                            : "Cancellation closes 2 hours before showtime."}
                        </p>
                      </div>
                    )}

                    {/* REFUND STATUS */}

                    {cancellationStatus ===
                      "refund_pending" && (
                      <p className="mt-2 text-xs text-amber-300">
                        {refundNeedsReview
                          ? "Your refund needs support review. Do not submit another payment."
                          : "Your refund is being processed. Refresh to check the status."}
                      </p>
                    )}

                    {cancellationStatus ===
                      "cancelled" && (
                      <p className="mt-2 text-xs text-gray-300">
                        Refund:{" "}
                        {formatINR(
                          item.refundAmount ||
                            item.amount
                        )}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ====================================
          CANCELLATION CONFIRMATION POPUP
         ==================================== */}

      {cancellationBooking && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !cancellingBookingId
            ) {
              setConfirmCancellationId(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-ticket-title"
            className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 text-white shadow-2xl"
          >
            <h2
              id="cancel-ticket-title"
              className="text-xl font-bold"
            >
              Cancel this ticket?
            </h2>

            <p className="mt-3 text-sm text-gray-300">
              {cancellationBooking.show?.movie?.title ||
                "Movie"}
              {" — "}
              Seats:{" "}
              {cancellationBooking.bookedSeats?.join(
                ", "
              ) || "N/A"}
            </p>

            <p className="mt-2 text-sm text-gray-300">
              A full refund of{" "}
              {formatINR(cancellationBooking.amount)}{" "}
              will be requested through Stripe.
              Refund processing time depends on the
              payment method.
            </p>

            <p className="mt-2 text-xs text-amber-300">
              Cancellations are accepted only more
              than 2 hours before showtime.
            </p>

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() =>
                  setConfirmCancellationId(null)
                }
                disabled={Boolean(
                  cancellingBookingId
                )}
                className="rounded-lg border border-white/20 px-4 py-2 text-sm disabled:opacity-50"
              >
                Keep Ticket
              </button>

              <button
                type="button"
                onClick={() =>
                  handleCancelTicket(
                    String(cancellationBooking._id)
                  )
                }
                disabled={Boolean(
                  cancellingBookingId
                )}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50"
              >
                {cancellingBookingId
                  ? "Processing..."
                  : "Confirm Cancellation"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================
          QR E-TICKET POPUP
         ==================================== */}

      {ticketAvailable && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget
            ) {
              setSelectedTicketId(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Quick Show QR ticket"
            className="w-full max-w-md rounded-2xl bg-slate-900 p-6 text-white shadow-2xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-pink-400">
                  Quick Show
                </p>

                <h2 className="text-xl font-bold">
                  Your E-Ticket
                </h2>
              </div>

              <button
                type="button"
                onClick={() =>
                  setSelectedTicketId(null)
                }
                aria-label="Close ticket"
                className="rounded-lg border border-white/20 px-3 py-1 hover:bg-white/10"
              >
                ✕
              </button>
            </div>

            <p className="text-lg font-semibold">
              {selectedTicket.show?.movie?.title ||
                "Movie"}
            </p>

            <p className="mt-1 text-sm text-gray-300">
              {[
                selectedTicket.show?.theatre,
                selectedTicket.show?.city,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>

            <p className="mt-1 text-sm text-gray-300">
              {selectedTicket.show?.showDateTime
                ? dateFormat(
                    selectedTicket.show.showDateTime
                  )
                : "Show date unavailable"}
            </p>

            <p className="mt-1 text-sm text-gray-300">
              {[
                selectedTicket.show?.language,
                selectedTicket.show?.format,
              ]
                .filter(Boolean)
                .join(" • ")}
            </p>

            {/* QR CODE */}

            <div className="my-5 flex justify-center">
              <div className="rounded-xl bg-white p-4">
                <QRCodeSVG
                  value={selectedTicket.ticketToken}
                  size={210}
                  level="H"
                  marginSize={2}
                  title="Quick Show ticket QR code"
                />
              </div>
            </div>

            <div className="flex justify-between gap-4 text-sm">
              <span>
                Seats:{" "}
                <strong>
                  {selectedTicket.bookedSeats?.join(
                    ", "
                  ) || "N/A"}
                </strong>
              </span>

              <span>
                {formatINR(selectedTicket.amount)}
              </span>
            </div>

            <p className="mt-3 text-center text-sm font-medium text-green-400">
              {selectedTicket.isCheckedIn
                ? "Already checked in"
                : "Paid • Confirmed"}
            </p>

            <p className="mt-2 text-center text-xs text-gray-400">
              Show this QR code to authorized theatre
              staff. Keep your ticket private.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default MyBookings;

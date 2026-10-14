
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import Loading from "../components/Loading";
import BlurCircle from "../components/BlurCircle";
import timeFormat from "../lib/timeFormat";
import { dateFormat } from "../lib/dateFormat";
import { useAppContext } from "../context/AppContext";

const MyBookings = () => {
  const currency = import.meta.env.VITE_CURRENCY;
  const { axios, getToken, user, image_base_url } = useAppContext();

  const [bookings, setBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [payingBookingId, setPayingBookingId] = useState(null);

  // Fetch the current user's bookings
  const getMyBookings = async () => {
    try {
      const token = await getToken();

      const { data } = await axios.get("/api/user/bookings", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (data.success) {
        setBookings(data.bookings || []);
      }
    } catch (error) {
      console.error("Get bookings error:", error.response?.data || error.message);
      toast.error("Unable to load bookings.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      getMyBookings();
    } else {
      setIsLoading(false);
    }
  }, [user]);

  // Create a fresh checkout session for an existing booking
  const handlePayNow = async (bookingId) => {
    if (payingBookingId) return;

    try {
      setPayingBookingId(bookingId);

      const token = await getToken();

      const { data } = await axios.post(
        `/api/booking/checkout/${bookingId}`,
        {},
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (data.success && data.url) {
        window.location.href = data.url;
        return;
      }

      toast.error(data.message || "Unable to start payment.");
    } catch (error) {
      console.error(
        "Pay Now error:",
  JSON.stringify(error.response?.data || error.message, null, 2)
      );

      const message =
        error.response?.data?.message ||
        "Unable to start checkout. Please try again.";

      toast.error(message);

      // Refresh booking status after a conflict
      if (error.response?.status === 409) {
        await getMyBookings();
      }
    } finally {
      setPayingBookingId(null);
    }
  };

  if (isLoading) {
    return <Loading />;
  }

  return (
    <div className="relative px-6 md:px-16 lg:px-40 pt-30 md:pt-40 min-h-[80vh]">
      <BlurCircle top="100px" left="100px" />

      <div>
        <BlurCircle bottom="0px" left="600px" />
      </div>

      <h1 className="text-lg font-semibold mb-4">My Bookings</h1>

      {!user ? (
        <p className="text-gray-400">
          Please sign in to view your bookings.
        </p>
      ) : bookings.length === 0 ? (
        <p className="text-gray-400">You have no bookings yet.</p>
      ) : (
        bookings.map((item) => {
          const bookingId = item._id;
          const isPaying = payingBookingId === bookingId;

          return (
            <div
              key={bookingId}
              className="flex flex-col md:flex-row justify-between bg-primary/8 border border-primary/20 rounded-lg mt-4 p-2 max-w-3xl"
            >
              <div className="flex flex-col md:flex-row">
                <img
                  src={
                    item.show?.movie?.poster_path
                      ? image_base_url + item.show.movie.poster_path
                      : ""
                  }
                  alt={item.show?.movie?.title || "Movie poster"}
                  className="md:max-w-45 aspect-video h-auto object-cover object-bottom rounded"
                />

                <div className="flex flex-col p-4">
                  <p className="text-lg font-semibold">
                    {item.show?.movie?.title || "Movie"}
                  </p>

                  <p className="text-gray-400 text-sm">
                    {timeFormat(item.show?.movie?.runtime || 0)}
                  </p>

                  <p className="text-gray-400 text-sm mt-auto">
                    {item.show?.showDateTime
                      ? dateFormat(item.show.showDateTime)
                      : "Show date unavailable"}
                  </p>
                </div>
              </div>

              <div className="flex flex-col md:items-end md:text-right justify-between p-4">
                <div className="flex items-center gap-4">
                  <p className="text-2xl font-semibold mb-3">
                    {currency}
                    {item.amount}
                  </p>

                  {!item.isPaid && (
                    <button
                      type="button"
                      onClick={() => handlePayNow(bookingId)}
                      disabled={Boolean(payingBookingId)}
                      className="bg-primary px-4 py-1.5 mb-3 text-sm rounded-full font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isPaying ? "Loading..." : "Pay Now"}
                    </button>
                  )}

                  {item.isPaid && (
                    <span className="text-green-500 text-sm mb-3">
                      Paid
                    </span>
                  )}
                </div>

                <div className="text-sm">
                  <p>
                    <span className="text-gray-400">Total Tickets:</span>{" "}
                    {item.bookedSeats?.length || 0}
                  </p>

                  <p>
                    <span className="text-gray-400">Seat Number:</span>{" "}
                    {item.bookedSeats?.join(", ") || "N/A"}
                  </p>
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};

export default MyBookings;

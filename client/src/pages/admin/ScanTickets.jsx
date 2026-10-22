
import React, { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import {
  ScanLine,
  Camera,
  CameraOff,
  CheckCircle2,
  AlertCircle,
  TicketCheck,
} from "lucide-react";
import toast from "react-hot-toast";
import { useAppContext } from "../../context/AppContext";

const SCANNER_ID = "quickshow-qr-reader";

// Extract a valid ticket token from the QR code.
const extractToken = (value) => {
  const raw = String(value || "").trim();

  if (/^[a-f0-9]{64}$/i.test(raw)) {
    return raw;
  }

  return "";
};

const ScanTickets = () => {
  const { axios, getToken } = useAppContext();

  const scannerRef = useRef(null);
  const startingRef = useRef(false);
  const processingRef = useRef(false);
  const mountedRef = useRef(false);

  const [scanning, setScanning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [ticketInput, setTicketInput] = useState("");
  const [ticket, setTicket] = useState(null);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");

  // Stop camera and release resources.
  const stopScanner = async () => {
    const scanner = scannerRef.current;

    if (!scanner) return;

    scannerRef.current = null;

    try {
      if (scanner.isScanning) {
        await scanner.stop();
      }

      await scanner.clear();
    } catch (error) {
      console.warn("Scanner cleanup:", error);
    }

    if (mountedRef.current) {
      setScanning(false);
    }
  };

  // Verify the QR ticket against the backend.
  const verifyTicket = async (rawValue) => {
    if (processingRef.current) return;

    const ticketToken = extractToken(rawValue);

    if (!ticketToken) {
      setTicket(null);
      setMessage("Invalid QR ticket format.");
      setMessageType("error");
      toast.error("Invalid QR ticket format");
      return;
    }

    processingRef.current = true;
    setLoading(true);
    setTicket(null);
    setMessage("");
    setMessageType("");

    try {
      const token = await getToken();

      if (!token) {
        throw new Error("Please sign in as an admin.");
      }

      const { data } = await axios.post(
        "/api/admin/tickets/verify",
        { ticketToken },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!data.success) {
        throw new Error(
          data.message || "Ticket verification failed"
        );
      }

      const verifiedTicket =
        data.ticket || data.booking || data.data;

      if (!verifiedTicket) {
        throw new Error(
          "Ticket details were not returned by the server."
        );
      }

      setTicket({
        ...verifiedTicket,
        ticketToken,
      });

      setTicketInput(ticketToken);

      if (verifiedTicket.isCheckedIn) {
        setMessage("This ticket has already been checked in.");
        setMessageType("warning");
        toast("Ticket already checked in");
      } else {
        setMessage("Ticket verified successfully");
        setMessageType("success");
        toast.success("Ticket verified");
      }
    } catch (error) {
      const errorMessage =
        error.response?.data?.message ||
        error.message ||
        "Ticket verification failed";

      setTicket(null);
      setMessage(errorMessage);
      setMessageType("error");
      toast.error(errorMessage);
    } finally {
      processingRef.current = false;
      setLoading(false);
    }
  };

  // Start the QR camera scanner.
  const startScanner = async () => {
    if (startingRef.current || scannerRef.current) {
      return;
    }

    startingRef.current = true;

    const scanner = new Html5Qrcode(SCANNER_ID, {
      verbose: false,
    });

    scannerRef.current = scanner;

    try {
      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: {
            width: 230,
            height: 230,
          },
        },
        (decodedText) => {
          if (processingRef.current) return;

          const ticketToken = extractToken(decodedText);

          if (!ticketToken) return;

          // Prevent multiple scans of the same QR code.
          processingRef.current = true;

          void stopScanner().then(() => {
            processingRef.current = false;
            void verifyTicket(ticketToken);
          });
        },
        () => {}
      );

      if (scannerRef.current !== scanner) {
        if (scanner.isScanning) {
          await scanner.stop();
        }
        await scanner.clear();
        return;
      }

      if (mountedRef.current) {
        setScanning(true);
      }
    } catch (error) {
      console.error("Camera error:", error);

      toast.error(
        "Unable to open camera. Check camera permissions."
      );

      if (scannerRef.current === scanner) {
        await stopScanner();
      }
    } finally {
      startingRef.current = false;
    }
  };

  // Check in a verified customer.
  const checkInTicket = async () => {
    if (!ticket || loading || ticket.isCheckedIn) {
      return;
    }

    setLoading(true);

    try {
      const token = await getToken();

      if (!token) {
        throw new Error("Admin authentication required.");
      }

      const { data } = await axios.post(
        "/api/admin/tickets/check-in",
        {
          ticketToken: ticket.ticketToken,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!data.success) {
        throw new Error(
          data.message || "Check-in failed"
        );
      }

      setTicket((previous) => ({
        ...previous,
        isCheckedIn: true,
        checkedInAt:
          data.checkedInAt || new Date().toISOString(),
      }));

      setMessage("Customer checked in successfully!");
      setMessageType("success");

      toast.success("Ticket checked in!");
    } catch (error) {
      const errorMessage =
        error.response?.data?.message ||
        error.message ||
        "Check-in failed";

      setMessage(errorMessage);
      setMessageType("error");
      toast.error(errorMessage);

      // Refresh ticket status after a conflict.
      if (error.response?.status === 409) {
        await verifyTicketAfterConflict();
      }
    } finally {
      setLoading(false);
    }
  };

  // Refresh status if the ticket was already checked in.
  const verifyTicketAfterConflict = async () => {
    try {
      const token = await getToken();

      const { data } = await axios.post(
        "/api/admin/tickets/verify",
        {
          ticketToken: ticket.ticketToken,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (data.success && data.ticket) {
        setTicket((previous) => ({
          ...previous,
          ...data.ticket,
        }));

        if (data.ticket.isCheckedIn) {
          setMessage(
            "This ticket has already been checked in."
          );
          setMessageType("warning");
        }
      }
    } catch (error) {
      console.error("Ticket refresh error:", error);
    }
  };

  // Release camera when leaving the page.
  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      void stopScanner();
    };
  }, []);

  // Support movie titles returned as strings or objects.
  const movie =
    (typeof ticket?.movie === "string" &&
      ticket.movie) ||
    ticket?.movie?.title ||
    ticket?.show?.movie?.title ||
    ticket?.movieTitle ||
    "Movie details unavailable";

  const show = ticket?.show || {};

  const theatre =
    show.theatre || ticket?.theatre || "N/A";

  const city =
    show.city || ticket?.city || "N/A";

  const seats =
    ticket?.bookedSeats || ticket?.seats || [];

  const showDateTime =
    ticket?.showDateTime || show.showDateTime;

  const formattedDate = showDateTime
    ? new Date(showDateTime).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "N/A";

  return (
    <div className="max-w-3xl space-y-6 text-white">
      {/* Page title */}
      <div>
        <h1 className="flex items-center gap-3 text-2xl font-semibold">
          <ScanLine className="text-primary" />
          Scan Tickets
        </h1>

        <p className="mt-2 text-sm text-gray-400">
          Verify paid Quick Show tickets and check in customers.
        </p>
      </div>

      {/* Camera scanner */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-5">
        <h2 className="mb-4 font-semibold">
          QR Code Scanner
        </h2>

        <div
          id={SCANNER_ID}
          className="mx-auto max-w-md overflow-hidden rounded-lg"
        />

        <button
          type="button"
          onClick={
            scanning ? stopScanner : startScanner
          }
          disabled={loading}
          className="mt-4 flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-medium disabled:opacity-50"
        >
          {scanning ? (
            <>
              <CameraOff size={18} />
              Stop Camera
            </>
          ) : (
            <>
              <Camera size={18} />
              Start Camera
            </>
          )}
        </button>

        <p className="mt-3 text-xs text-gray-400">
          Camera access requires HTTPS or localhost and
          browser permission.
        </p>
      </div>

      {/* Manual verification */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-5">
        <h2 className="mb-3 font-semibold">
          Manual Ticket Verification
        </h2>

        <input
          type="text"
          value={ticketInput}
          onChange={(event) => {
            setTicketInput(event.target.value);
            setTicket(null);
            setMessage("");
          }}
          placeholder="Paste ticket token"
          autoComplete="off"
          className="w-full rounded-lg border border-white/20 bg-black/30 px-4 py-3 text-sm outline-none focus:border-primary"
        />

        <button
          type="button"
          onClick={() => verifyTicket(ticketInput)}
          disabled={loading || !ticketInput.trim()}
          className="mt-3 rounded-lg bg-primary px-5 py-3 text-sm font-medium disabled:opacity-50"
        >
          {loading
            ? "Processing..."
            : "Verify Ticket"}
        </button>
      </div>

      {/* Verification result */}
      {message && (
        <div
          className={`flex items-center gap-2 rounded-lg border p-4 text-sm ${
            messageType === "success"
              ? "border-green-500/30 bg-green-500/10"
              : messageType === "warning"
              ? "border-yellow-500/30 bg-yellow-500/10"
              : "border-red-500/30 bg-red-500/10"
          }`}
        >
          {messageType === "success" ? (
            <CheckCircle2 className="text-green-400" />
          ) : (
            <AlertCircle
              className={
                messageType === "warning"
                  ? "text-yellow-400"
                  : "text-red-400"
              }
            />
          )}

          <span>{message}</span>
        </div>
      )}

      {/* Verified ticket details */}
      {ticket && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-5">
          <h2 className="mb-4 text-lg font-semibold">
            Verified Ticket
          </h2>

          <div className="space-y-3 text-sm">
            <p>
              <span className="text-gray-400">
                Movie:{" "}
              </span>
              {movie}
            </p>

            <p>
              <span className="text-gray-400">
                Theatre:{" "}
              </span>
              {theatre}
            </p>

            <p>
              <span className="text-gray-400">
                City:{" "}
              </span>
              {city}
            </p>

            <p>
              <span className="text-gray-400">
                Showtime:{" "}
              </span>
              {formattedDate}
            </p>

            <p>
              <span className="text-gray-400">
                Seats:{" "}
              </span>
              {Array.isArray(seats)
                ? seats.join(", ") || "N/A"
                : "N/A"}
            </p>

            <p>
              <span className="text-gray-400">
                Status:{" "}
              </span>

              {ticket.isCheckedIn
                ? "Already checked in"
                : "Verified — not checked in"}
            </p>

            {ticket.isCheckedIn &&
              ticket.checkedInAt && (
                <p>
                  <span className="text-gray-400">
                    Checked In At:{" "}
                  </span>

                  {new Date(
                    ticket.checkedInAt
                  ).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
              )}
          </div>

          {/* Check-in button */}
          <button
            type="button"
            onClick={checkInTicket}
            disabled={loading || ticket.isCheckedIn}
            className="mt-6 flex items-center gap-2 rounded-lg bg-primary px-5 py-3 font-medium disabled:cursor-not-allowed disabled:opacity-50"
          >
            <TicketCheck size={18} />

            {ticket.isCheckedIn
              ? "Already Checked In"
              : loading
              ? "Checking In..."
              : "Confirm Check-In"}
          </button>
        </div>
      )}
    </div>
  );
};

export default ScanTickets;

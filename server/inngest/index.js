
import { Inngest } from "inngest";
import QRCode from "qrcode";

import User from "../models/User.js";
import Booking from "../models/Booking.js";
import Show from "../models/Show.js";
import sendEmail from "../configs/nodeMailer.js";

// ==========================================
// INNGEST CLIENT
// ==========================================

export const inngest = new Inngest({
  id: "movie-ticket-booking",
});

// ==========================================
// HELPER FUNCTIONS
// ==========================================

const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char]
  );

const formatDate = (date) =>
  new Date(date).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

const formatTime = (date) =>
  new Date(date).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

const formatPrice = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(Number(amount) || 0);

// ==========================================
// 1. CREATE USER
// ==========================================

const syncUserCreation = inngest.createFunction(
  {
    id: "sync-user-from-clerk",
    triggers: {
      event: "clerk/user.created",
    },
  },
  async ({ event }) => {
    const {
      id,
      first_name,
      last_name,
      email_addresses,
      image_url,
    } = event.data;

    const userData = {
      _id: id,
      email: email_addresses?.[0]?.email_address,
      name: `${first_name || ""} ${last_name || ""}`.trim(),
      image: image_url,
    };

    await User.findByIdAndUpdate(
      id,
      userData,
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    return {
      success: true,
      message: "User created successfully",
    };
  }
);

// ==========================================
// 2. DELETE USER
// ==========================================

const syncUserDeletion = inngest.createFunction(
  {
    id: "delete-user-with-clerk",
    triggers: {
      event: "clerk/user.deleted",
    },
  },
  async ({ event }) => {
    const { id } = event.data;

    await User.findByIdAndDelete(id);

    return {
      success: true,
      message: "User deleted successfully",
    };
  }
);

// ==========================================
// 3. UPDATE USER
// ==========================================

const syncUserUpdation = inngest.createFunction(
  {
    id: "update-user-from-clerk",
    triggers: {
      event: "clerk/user.updated",
    },
  },
  async ({ event }) => {
    const {
      id,
      first_name,
      last_name,
      email_addresses,
      image_url,
    } = event.data;

    const userData = {
      _id: id,
      email: email_addresses?.[0]?.email_address,
      name: `${first_name || ""} ${last_name || ""}`.trim(),
      image: image_url,
    };

    await User.findByIdAndUpdate(
      id,
      userData,
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    return {
      success: true,
      message: "User updated successfully",
    };
  }
);

// ==========================================
// 4. RELEASE UNPAID BOOKINGS
// ==========================================

const releaseSeatsAndDeleteBooking =
  inngest.createFunction(
    {
      id: "release-seats-delete-booking",
      triggers: {
        event: "app/checkpayment",
      },
    },
    async ({ event, step }) => {
      const tenMinutesLater = new Date(
        Date.now() + 10 * 60 * 1000
      );

      await step.sleepUntil(
        "wait-for-10-minutes",
        tenMinutesLater
      );

      await step.run(
        "check-payment-status",
        async () => {
          const bookingId = event.data.bookingId;

          const booking = await Booking.findById(
            bookingId
          );

          if (!booking || booking.isPaid) {
            return;
          }

          // Do not delete bookings while a
          // checkout payment may still complete.
          // The current booking controller can
          // create longer Stripe checkout sessions.
          if (booking.paymentLink) {
            return;
          }

          const deletedBooking =
            await Booking.findOneAndDelete({
              _id: bookingId,
              isPaid: false,
              paymentLink: {
                $in: ["", null],
              },
            });

          if (!deletedBooking) {
            return;
          }

          const bookingIdString =
            deletedBooking._id.toString();

          // Only release seats actually owned
          // by this booking.
          for (const seat of
            deletedBooking.bookedSeats || []) {
            if (!/^[A-J][1-9]$/.test(seat)) {
              continue;
            }

            await Show.updateOne(
              {
                _id: deletedBooking.show,
                [`occupiedSeats.${seat}`]:
                  bookingIdString,
              },
              {
                $unset: {
                  [`occupiedSeats.${seat}`]: "",
                },
              }
            );
          }
        }
      );

      return {
        success: true,
        message: "Payment status checked",
      };
    }
  );

// ==========================================
// 5. BOOKING CONFIRMATION EMAIL WITH QR
// ==========================================

const sendBookingConfirmationEmail =
  inngest.createFunction(
    {
      id: "send-booking-confirmation-email",
      triggers: {
        event: "app/show.booked",
      },
    },
    async ({ event, step }) => {
      const { bookingId } = event.data;

      return await step.run(
        "send-booking-email-with-qr",
        async () => {
          const booking = await Booking.findById(
            bookingId
          )
            .select("+ticketToken")
            .populate({
              path: "show",
              populate: {
                path: "movie",
                model: "Movie",
              },
            })
            .populate("user");

          if (
            !booking ||
            !booking.user ||
            !booking.show ||
            !booking.show.movie
          ) {
            return {
              success: false,
              message:
                "Booking information not found",
            };
          }

          // Send a ticket only for an active
          // booking with confirmed payment.
          if (
            !booking.isPaid ||
            (booking.cancellationStatus ||
              "active") !== "active"
          ) {
            return {
              success: false,
              message:
                "Booking is not active and paid",
            };
          }

          if (!booking.ticketToken) {
            throw new Error(
              "QR ticket token is missing."
            );
          }

          if (!booking.user.email) {
            return {
              success: false,
              message:
                "Customer email address not found",
            };
          }

          const movie = booking.show.movie;
          const show = booking.show;

          const customerName = escapeHtml(
            booking.user.name || "Customer"
          );

          const movieTitle = escapeHtml(
            movie.title || "Movie"
          );

          const theatre = escapeHtml(
            show.theatre || "Not specified"
          );

          const city = escapeHtml(
            show.city || "Not specified"
          );

          const language = escapeHtml(
            show.language || "Not specified"
          );

          const seats = escapeHtml(
            (booking.bookedSeats || []).join(", ")
          );

          const bookingReference =
            booking._id.toString();

          const showDate = formatDate(
            show.showDateTime
          );

          const showTime = formatTime(
            show.showDateTime
          );

          const amount = formatPrice(
            booking.amount
          );

          // Generate the same QR token that
          // the admin scanner verifies.
          const qrCodeBuffer =
            await QRCode.toBuffer(
              booking.ticketToken,
              {
                type: "png",
                width: 300,
                margin: 2,
                errorCorrectionLevel: "H",
                color: {
                  dark: "#000000",
                  light: "#FFFFFF",
                },
              }
            );

          const emailHtml = `
            <!DOCTYPE html>
            <html lang="en">
              <head>
                <meta charset="UTF-8" />
                <meta
                  name="viewport"
                  content="width=device-width, initial-scale=1"
                />
              </head>

              <body style="
                margin: 0;
                padding: 20px;
                background-color: #f5f5f5;
                font-family: Arial, sans-serif;
                color: #222222;
              ">

                <div style="
                  max-width: 600px;
                  margin: 0 auto;
                  background-color: #ffffff;
                  border-radius: 12px;
                  overflow: hidden;
                ">

                  <div style="
                    background-color: #f84565;
                    padding: 24px;
                    text-align: center;
                    color: white;
                  ">
                    <h1 style="
                      margin: 0;
                      font-size: 28px;
                    ">
                      QUICK SHOW
                    </h1>

                    <p style="
                      margin: 8px 0 0;
                      font-size: 15px;
                    ">
                      Movie Ticket Booking
                    </p>
                  </div>

                  <div style="padding: 24px;">

                    <h2 style="
                      color: #16803d;
                      text-align: center;
                    ">
                      Booking Confirmed!
                    </h2>

                    <p>
                      Hi <strong>${customerName}</strong>,
                    </p>

                    <p>
                      Your payment was successful!
                      Your movie ticket is confirmed.
                    </p>

                    <h2 style="
                      color: #f84565;
                      text-align: center;
                    ">
                      ${movieTitle}
                    </h2>

                    <table style="
                      width: 100%;
                      border-collapse: collapse;
                      font-size: 14px;
                    ">

                      <tr>
                        <td style="padding: 10px;">
                          <strong>Booking ID</strong>
                        </td>
                        <td style="padding: 10px;">
                          ${bookingReference}
                        </td>
                      </tr>

                      <tr style="background: #f8f8f8;">
                        <td style="padding: 10px;">
                          <strong>Theatre</strong>
                        </td>
                        <td style="padding: 10px;">
                          ${theatre}
                        </td>
                      </tr>

                      <tr>
                        <td style="padding: 10px;">
                          <strong>City</strong>
                        </td>
                        <td style="padding: 10px;">
                          ${city}
                        </td>
                      </tr>

                      <tr style="background: #f8f8f8;">
                        <td style="padding: 10px;">
                          <strong>Date</strong>
                        </td>
                        <td style="padding: 10px;">
                          ${showDate}
                        </td>
                      </tr>

                      <tr>
                        <td style="padding: 10px;">
                          <strong>Time</strong>
                        </td>
                        <td style="padding: 10px;">
                          ${showTime}
                        </td>
                      </tr>

                      <tr style="background: #f8f8f8;">
                        <td style="padding: 10px;">
                          <strong>Language</strong>
                        </td>
                        <td style="padding: 10px;">
                          ${language}
                        </td>
                      </tr>

                      <tr>
                        <td style="padding: 10px;">
                          <strong>Seats</strong>
                        </td>
                        <td style="padding: 10px;">
                          ${seats}
                        </td>
                      </tr>

                      <tr style="background: #f8f8f8;">
                        <td style="padding: 10px;">
                          <strong>Amount Paid</strong>
                        </td>
                        <td style="
                          padding: 10px;
                          color: #16803d;
                          font-weight: bold;
                        ">
                          ${amount}
                        </td>
                      </tr>

                    </table>

                    <div style="
                      text-align: center;
                      margin-top: 28px;
                      padding: 20px;
                      background-color: #fafafa;
                      border-radius: 10px;
                    ">

                      <h3 style="
                        margin-top: 0;
                      ">
                        Your QR Movie Ticket
                      </h3>

                      <img
                        src="cid:quickshow-ticket-qr"
                        alt="Quick Show QR Ticket"
                        width="220"
                        height="220"
                        style="
                          display: block;
                          margin: 0 auto;
                        "
                      />

                      <p style="
                        font-size: 13px;
                        color: #555555;
                      ">
                        Show this QR code at the
                        theatre entrance.
                      </p>

                      <p style="
                        font-size: 12px;
                        color: #777777;
                      ">
                        Valid for one check-in only.
                      </p>

                    </div>

                    <div style="
                      margin-top: 20px;
                      padding: 14px;
                      background-color: #fff3f5;
                      border-radius: 8px;
                      font-size: 13px;
                    ">
                      <strong>Important:</strong>
                      <p>
                        Check-in opens 60 minutes
                        before showtime and closes
                        30 minutes after showtime.
                      </p>
                      <p>
                        Keep this QR ticket private.
                        You can also access your
                        ticket from My Bookings.
                      </p>
                    </div>

                    <p style="
                      margin-top: 24px;
                    ">
                      Enjoy your movie!
                    </p>

                    <p>
                      Thanks for booking with us.
                      <br />
                      <strong>Quick Show Team</strong>
                    </p>

                  </div>

                  <div style="
                    background-color: #222222;
                    padding: 16px;
                    text-align: center;
                    color: #ffffff;
                    font-size: 12px;
                  ">
                    © 2026 Quick Show.
                    All rights reserved.
                  </div>

                </div>

              </body>
            </html>
          `;

          await sendEmail({
            to: booking.user.email,
            subject:
              `Quick Show - Booking Confirmed: ${movie.title}`,
            body: emailHtml,
            attachments: [
              {
                filename:
                  "quickshow-ticket.png",
                content: qrCodeBuffer,
                cid: "quickshow-ticket-qr",
                contentType: "image/png",
              },
            ],
          });

          return {
            success: true,
            message:
              "Booking confirmation email with QR sent",
            bookingId,
          };
        }
      );
    }
  );

// ==========================================
// 6. SHOW REMINDERS
// ==========================================

const sendShowReminders =
  inngest.createFunction(
    {
      id: "send-show-reminders",
      triggers: {
        cron: "0 */8 * * *",
      },
    },
    async ({ step }) => {
      const now = new Date();

      const in8Hours = new Date(
        now.getTime() + 8 * 60 * 60 * 1000
      );

      const windowStart = new Date(
        in8Hours.getTime() - 10 * 60 * 1000
      );

      const reminderTasks = await step.run(
        "prepare-reminder-tasks",
        async () => {
          const shows = await Show.find({
            showDateTime: {
              $gte: windowStart,
              $lte: in8Hours,
            },
          }).populate("movie");

          const tasks = [];

          for (const show of shows) {
            if (!show.movie) {
              continue;
            }

            // Find confirmed bookings instead of
            // reading seat owner IDs.
            const bookings = await Booking.find({
              show: show._id,
              isPaid: true,
              cancellationStatus: "active",
            }).populate("user");

            for (const booking of bookings) {
              if (!booking.user?.email) {
                continue;
              }

              tasks.push({
                bookingId:
                  booking._id.toString(),
                userEmail:
                  booking.user.email,
                userName:
                  booking.user.name || "Customer",
                movieTitle:
                  show.movie.title,
                showTime:
                  show.showDateTime,
              });
            }
          }

          return tasks;
        }
      );

      if (reminderTasks.length === 0) {
        return {
          sent: 0,
          message:
            "No reminders to send.",
        };
      }

      const results = await step.run(
        "send-all-reminders",
        async () => {
          return await Promise.allSettled(
            reminderTasks.map(
              async (task) => {
                const booking =
                  await Booking.findById(
                    task.bookingId
                  );

                if (
                  !booking?.isPaid ||
                  booking.cancellationStatus !==
                    "active"
                ) {
                  return {
                    skipped: true,
                  };
                }

                await sendEmail({
                  to: task.userEmail,
                  subject:
                    `Reminder: Your movie "${task.movieTitle}" starts soon!`,
                  body: `
                    <div style="
                      font-family: Arial, sans-serif;
                      padding: 20px;
                    ">
                      <h2>
                        Hello ${escapeHtml(task.userName)},
                      </h2>

                      <p>
                        Your movie
                        <strong>
                          ${escapeHtml(task.movieTitle)}
                        </strong>
                        is scheduled for:
                      </p>

                      <p>
                        <strong>Date:</strong>
                        ${formatDate(task.showTime)}
                      </p>

                      <p>
                        <strong>Time:</strong>
                        ${formatTime(task.showTime)}
                      </p>

                      <p>
                        Your show starts in
                        approximately 8 hours.
                      </p>

                      <p>
                        Please keep your Quick Show
                        QR ticket ready.
                      </p>

                      <p>
                        Enjoy the show!
                        <br />
                        Quick Show Team
                      </p>
                    </div>
                  `,
                });

                return {
                  sent: true,
                };
              }
            )
          );
        }
      );

      const sent = results.filter(
        (result) =>
          result.status === "fulfilled" &&
          result.value?.sent === true
      ).length;

      const failed = results.filter(
        (result) =>
          result.status === "rejected"
      ).length;

      return {
        sent,
        failed,
        message:
          `Sent ${sent} reminder(s), ${failed} failed.`,
      };
    }
  );

// ==========================================
// 7. NEW SHOW NOTIFICATIONS
// ==========================================

const sendNewShowNotifications =
  inngest.createFunction(
    {
      id: "send-new-show-notifications",
      triggers: {
        event: "app/show.added",
      },
    },
    async ({ event }) => {
      const { movieTitle } = event.data;

      const users = await User.find({});

      for (const user of users) {
        if (!user.email) {
          continue;
        }

        const subject =
          `New Show Added: ${movieTitle}`;

        const body = `
          <div style="
            font-family: Arial, sans-serif;
            padding: 20px;
          ">

            <h2>
              Hi ${escapeHtml(user.name || "Customer")},
            </h2>

            <p>
              We've just added a new show
              to Quick Show!
            </p>

            <h3 style="color: #F84565;">
              ${escapeHtml(movieTitle)}
            </h3>

            <p>
              Visit our website to check
              the available showtimes.
            </p>

            <p>
              Thanks,
              <br />
              Quick Show Team
            </p>

          </div>
        `;

        await sendEmail({
          to: user.email,
          subject,
          body,
        });
      }

      return {
        success: true,
        message:
          "New show notifications sent.",
      };
    }
  );

// ==========================================
// EXPORT ALL INNGEST FUNCTIONS
// ==========================================

export const functions = [
  syncUserCreation,
  syncUserDeletion,
  syncUserUpdation,
  releaseSeatsAndDeleteBooking,
  sendBookingConfirmationEmail,
  sendShowReminders,
  sendNewShowNotifications,
];

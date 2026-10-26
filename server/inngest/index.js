
import { Inngest } from "inngest";
import QRCode from "qrcode";
import { randomUUID } from "node:crypto";

import connectDB from "../configs/db.js";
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
// HELPERS
// ==========================================

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);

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
    await connectDB();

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

    await User.findByIdAndUpdate(id, userData, {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    });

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
    await connectDB();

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
    await connectDB();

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

    await User.findByIdAndUpdate(id, userData, {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    });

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
          await connectDB();

          const bookingId = event.data.bookingId;

          const booking = await Booking.findById(
            bookingId
          );

          if (!booking || booking.isPaid) {
            return;
          }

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

      // Prevent automatic duplicate sends when
      // provider acceptance is uncertain.
      retries: 0,

      triggers: {
        event: "app/show.booked",
      },
    },
    async ({ event, step }) => {
      const { bookingId } = event.data;

      return await step.run(
        "send-booking-email-with-qr",
        async () => {
          await connectDB();

          if (!bookingId) {
            return {
              success: false,
              message: "Booking ID is missing",
            };
          }

          const booking = await Booking.findById(
            bookingId
          )
            .select(
              "+ticketToken +confirmationEmailAttemptId"
            )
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
              message: "Booking information not found",
            };
          }

          if (
            booking.confirmationEmailStatus === "sent" ||
            booking.confirmationEmailSentAt
          ) {
            return {
              success: true,
              skipped: true,
              message: "Booking confirmation already sent",
            };
          }

          if (
            !booking.isPaid ||
            (booking.cancellationStatus || "active") !==
              "active"
          ) {
            return {
              success: false,
              message: "Booking is not active and paid",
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
              message: "Customer email address not found",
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

          const bookingReference = escapeHtml(
            booking._id.toString()
          );

          const showDate = formatDate(
            show.showDateTime
          );

          const showTime = formatTime(
            show.showDateTime
          );

          const amount = formatPrice(
            booking.amount
          );

          // Generate QR from the secure ticket
          // token. Never expose customer data.
          const qrCodeBuffer = await QRCode.toBuffer(
            booking.ticketToken,
            {
              type: "png",
              width: 400,
              margin: 3,
              errorCorrectionLevel: "H",
              color: {
                dark: "#000000",
                light: "#FFFFFF",
              },
            }
          );

          if (
            !Buffer.isBuffer(qrCodeBuffer) ||
            qrCodeBuffer.length === 0
          ) {
            throw new Error(
              "QR code image generation failed."
            );
          }

          const emailHtml = `
            <!DOCTYPE html>
            <html lang="en">
              <head>
                <meta charset="UTF-8" />
                <meta
                  name="viewport"
                  content="width=device-width, initial-scale=1"
                />
                <title>Quick Show Ticket</title>
              </head>

              <body style="
                margin:0;
                padding:20px;
                background:#f5f5f5;
                font-family:Arial,Helvetica,sans-serif;
                color:#222222;
              ">

                <div style="
                  max-width:600px;
                  margin:0 auto;
                  background:#ffffff;
                  border-radius:12px;
                  overflow:hidden;
                ">

                  <div style="
                    background:#f84565;
                    padding:28px 20px;
                    text-align:center;
                    color:#ffffff;
                  ">
                    <h1 style="
                      margin:0;
                      font-size:30px;
                      letter-spacing:1px;
                    ">
                      QUICK SHOW
                    </h1>

                    <p style="
                      margin:8px 0 0;
                      font-size:14px;
                    ">
                      Your Movie. Your Moment.
                    </p>
                  </div>

                  <div style="padding:24px;">

                    <h2 style="
                      color:#16803d;
                      text-align:center;
                      margin:0 0 22px;
                    ">
                      Booking Confirmed!
                    </h2>

                    <p>
                      Hi <strong>${customerName}</strong>,
                    </p>

                    <p style="line-height:1.6;">
                      Your payment was successful!
                      Your movie ticket is confirmed.
                    </p>

                    <h2 style="
                      color:#f84565;
                      text-align:center;
                      margin:24px 0;
                    ">
                      ${movieTitle}
                    </h2>

                    <table
                      role="presentation"
                      style="
                        width:100%;
                        border-collapse:collapse;
                        font-size:14px;
                      "
                    >

                      <tr>
                        <td style="padding:12px;">
                          <strong>Booking ID</strong>
                        </td>
                        <td style="
                          padding:12px;
                          overflow-wrap:anywhere;
                        ">
                          ${bookingReference}
                        </td>
                      </tr>

                      <tr style="background:#f8f8f8;">
                        <td style="padding:12px;">
                          <strong>Theatre</strong>
                        </td>
                        <td style="padding:12px;">
                          ${theatre}
                        </td>
                      </tr>

                      <tr>
                        <td style="padding:12px;">
                          <strong>City</strong>
                        </td>
                        <td style="padding:12px;">
                          ${city}
                        </td>
                      </tr>

                      <tr style="background:#f8f8f8;">
                        <td style="padding:12px;">
                          <strong>Date</strong>
                        </td>
                        <td style="padding:12px;">
                          ${showDate}
                        </td>
                      </tr>

                      <tr>
                        <td style="padding:12px;">
                          <strong>Time</strong>
                        </td>
                        <td style="padding:12px;">
                          ${showTime}
                        </td>
                      </tr>

                      <tr style="background:#f8f8f8;">
                        <td style="padding:12px;">
                          <strong>Language</strong>
                        </td>
                        <td style="padding:12px;">
                          ${language}
                        </td>
                      </tr>

                      <tr>
                        <td style="padding:12px;">
                          <strong>Seats</strong>
                        </td>
                        <td style="padding:12px;">
                          ${seats}
                        </td>
                      </tr>

                      <tr style="background:#f8f8f8;">
                        <td style="padding:12px;">
                          <strong>Amount Paid</strong>
                        </td>
                        <td style="
                          padding:12px;
                          color:#16803d;
                          font-weight:bold;
                        ">
                          ${amount}
                        </td>
                      </tr>

                    </table>

                    <!--
                      Do not use data:image/png;base64
                      or cid: images here. Brevo receives
                      the QR as a PNG attachment.
                    -->

                    <div style="
                      margin-top:28px;
                      padding:26px 18px;
                      text-align:center;
                      background:#fafafa;
                      border:1px solid #eeeeee;
                      border-radius:12px;
                    ">

                      <div style="
                        width:56px;
                        height:56px;
                        line-height:56px;
                        margin:0 auto 16px;
                        background:#fff0f4;
                        border-radius:14px;
                        color:#f84565;
                        font-size:28px;
                        font-weight:bold;
                      ">
                        QR
                      </div>

                      <h3 style="
                        margin:0 0 12px;
                        font-size:20px;
                      ">
                        Your QR Movie Ticket
                      </h3>

                      <p style="
                        font-size:14px;
                        line-height:1.7;
                        color:#444444;
                        margin:0 0 18px;
                      ">
                        Your unique QR ticket is
                        attached to this email.
                      </p>

                      <div style="
                        display:inline-block;
                        padding:12px 18px;
                        background:#ffffff;
                        border:1px solid #f5b6c6;
                        border-radius:8px;
                        color:#d91c55;
                        font-size:14px;
                        font-weight:bold;
                        overflow-wrap:anywhere;
                      ">
                        quickshow-ticket.png
                      </div>

                      <p style="
                        margin:20px 0 0;
                        font-size:13px;
                        color:#555555;
                        line-height:1.7;
                      ">
                        Open the attached PNG file
                        to view your QR code.
                        Show it at the theatre
                        entrance for verification.
                      </p>

                      <p style="
                        margin:12px 0 0;
                        font-size:12px;
                        color:#777777;
                      ">
                        Valid for one check-in only.
                        Keep your ticket private.
                      </p>
                    </div>

                    <div style="
                      margin-top:20px;
                      padding:16px;
                      background:#fff3f5;
                      border-radius:8px;
                      font-size:13px;
                      line-height:1.7;
                    ">
                      <strong>Important:</strong>

                      <p style="margin:10px 0;">
                        Check-in opens 60 minutes
                        before showtime and closes
                        30 minutes after showtime.
                      </p>

                      <p style="margin:10px 0 0;">
                        You can also access your
                        ticket from My Bookings.
                      </p>
                    </div>

                    <p style="margin-top:24px;">
                      Enjoy your movie!
                    </p>

                    <p>
                      Thanks for booking with us.
                      <strong>Quick Show Team</strong>
                    </p>

                  </div>

                  <div style="
                    background:#222222;
                    padding:16px;
                    text-align:center;
                    color:#ffffff;
                    font-size:12px;
                  ">
                    © 2026 Quick Show.
                    All rights reserved.
                  </div>

                </div>
              </body>
            </html>
          `;

          // ==================================
          // ATOMIC EMAIL CLAIM
          // ==================================

          const attemptId = randomUUID();

          const claimed =
            await Booking.findOneAndUpdate(
              {
                _id: bookingId,
                isPaid: true,
                cancellationStatus: "active",
                confirmationEmailSentAt: null,
                $or: [
                  {
                    confirmationEmailStatus:
                      "pending",
                  },
                  {
                    confirmationEmailStatus: {
                      $exists: false,
                    },
                  },
                ],
              },
              {
                $set: {
                  confirmationEmailStatus:
                    "sending",
                  confirmationEmailClaimedAt:
                    new Date(),
                  confirmationEmailAttemptId:
                    attemptId,
                },
              },
              { new: true }
            );

          if (!claimed) {
            return {
              success: true,
              skipped: true,
              message:
                "Email already sent or another attempt requires review",
            };
          }

          // ==================================
          // SEND EMAIL THROUGH BREVO
          // ==================================

          let emailResult;

          try {
            emailResult = await sendEmail({
              to: booking.user.email,

              subject:
                `Quick Show - Booking Confirmed: ${movie.title}`,

              body: emailHtml,

              attachments: [
                {
                  filename: "quickshow-ticket.png",
                  content: qrCodeBuffer,
                  contentType: "image/png",
                },
              ],
            });
          } catch (error) {
            console.error(
              "Quick Show confirmation requires review:",
              {
                bookingId: String(bookingId),
                attemptId,
                error: error.message,
              }
            );

            // Do not automatically retry.
            // Brevo may already have accepted
            // the email before a network failure.
            throw error;
          }

          // ==================================
          // SAVE EMAIL ACCEPTANCE STATUS
          // ==================================

          const recorded =
            await Booking.updateOne(
              {
                _id: bookingId,
                confirmationEmailStatus:
                  "sending",
                confirmationEmailAttemptId:
                  attemptId,
              },
              {
                $set: {
                  confirmationEmailStatus:
                    "sent",
                  confirmationEmailSentAt:
                    new Date(),
                  confirmationEmailMessageId:
                    emailResult.messageId || null,
                },
                $unset: {
                  confirmationEmailAttemptId:
                    "",
                },
              }
            );

          if (recorded.modifiedCount !== 1) {
            throw new Error(
              "Brevo accepted the email, but MongoDB could not record its status. Manual review is required."
            );
          }

          return {
            success: true,
            message:
              "Booking confirmation accepted by Brevo",
            bookingId,
            messageId:
              emailResult.messageId || null,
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
          await connectDB();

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
                  booking.user.name ||
                  "Customer",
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
          message: "No reminders to send.",
        };
      }

      const results = await step.run(
        "send-all-reminders",
        async () => {
          await connectDB();

          return await Promise.allSettled(
            reminderTasks.map(
              async (task) => {
                const booking =
                  await Booking.findById(
                    task.bookingId
                  );

                if (
                  !booking?.isPaid ||
                  (booking.cancellationStatus ||
                    "active") !== "active"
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
                      font-family:Arial,sans-serif;
                      padding:20px;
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
      await connectDB();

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
            font-family:Arial,sans-serif;
            padding:20px;
          ">

            <h2>
              Hi ${escapeHtml(user.name || "Customer")},
            </h2>

            <p>
              We've just added a new show
              to Quick Show!
            </p>

            <h3 style="color:#F84565;">
              ${escapeHtml(movieTitle)}
            </h3>

            <p>
              Visit our website to check
              the available showtimes.
            </p>

            <p>
              Thanks,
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
        message: "New show notifications sent.",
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

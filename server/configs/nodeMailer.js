
import nodemailer from "nodemailer";

// Brevo SMTP configuration
const transporter = nodemailer.createTransport({
  host: "smtp-relay.brevo.com",
  port: 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// Send email with optional QR code attachment
const sendEmail = async ({
  to,
  subject,
  body,
  attachments = [],
}) => {
  if (!to) {
    throw new Error("Recipient email address is required.");
  }

  const response = await transporter.sendMail({
    from: process.env.SENDER_EMAIL,
    to,
    subject,
    html: body,
    attachments,
  });

  return response;
};

export default sendEmail;

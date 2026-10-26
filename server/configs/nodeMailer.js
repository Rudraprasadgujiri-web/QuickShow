
const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

const toBase64 = (content) => {
  if (Buffer.isBuffer(content)) {
    return content.toString("base64");
  }

  if (content instanceof Uint8Array) {
    return Buffer.from(content).toString("base64");
  }

  if (typeof content === "string") {
    return Buffer.from(content, "utf8").toString("base64");
  }

  throw new Error("Unsupported email attachment content.");
};

const sendEmail = async ({
  to,
  subject,
  body,
  attachments = [],
}) => {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.SENDER_EMAIL?.trim();

  if (!apiKey) {
    throw new Error(
      "BREVO_API_KEY is missing from environment variables."
    );
  }

  if (!senderEmail) {
    throw new Error(
      "SENDER_EMAIL is missing from environment variables."
    );
  }

  if (!to || !subject || !body) {
    throw new Error(
      "Email recipient, subject and body are required."
    );
  }

  let htmlContent = String(body);
  const apiAttachments = [];

  for (const attachment of attachments) {
    if (!attachment?.filename || !attachment?.content) {
      throw new Error(
        "Each email attachment requires a filename and content."
      );
    }

    const base64Content = toBase64(attachment.content);

    apiAttachments.push({
      name: attachment.filename,
      content: base64Content,
    });

    // Brevo API does not provide Nodemailer's
    // CID attachment mechanism.
    // Embed the generated QR PNG as a data URI
    // while also attaching it as a PNG file.
    if (
      attachment.cid &&
      attachment.contentType === "image/png"
    ) {
      const cidReference = `cid:${attachment.cid}`;
      const dataUri = `data:image/png;base64,${base64Content}`;

      htmlContent = htmlContent.replaceAll(
        cidReference,
        dataUri
      );
    }
  }

  const payload = {
    sender: {
      name: "Quick Show",
      email: senderEmail,
    },
    to: Array.isArray(to)
      ? to.map((recipient) =>
          typeof recipient === "string"
            ? { email: recipient }
            : recipient
        )
      : [{ email: to }],
    subject,
    htmlContent,
  };

  if (apiAttachments.length > 0) {
    payload.attachment = apiAttachments;
  }

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, 20000);

  try {
    const response = await fetch(BREVO_API_URL, {
      method: "POST",
      headers: {
        "api-key": apiKey,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const responseText = await response.text();

    let result;

    try {
      result = JSON.parse(responseText);
    } catch {
      result = { message: responseText };
    }

    if (!response.ok) {
      throw new Error(
        `Brevo API error (${response.status}): ${
          result.message || "Unable to send email"
        }`
      );
    }

    console.log(
      "Quick Show email accepted by Brevo:",
      result.messageId || "No message ID returned"
    );

    return {
      success: true,
      messageId: result.messageId || null,
    };
  } catch (error) {
    console.error(
      "Quick Show email sending failed:",
      error.message
    );

    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

export default sendEmail;

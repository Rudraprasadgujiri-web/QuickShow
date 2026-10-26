
const BREVO_API_URL =
  "https://api.brevo.com/v3/smtp/email";

const EMAIL_TIMEOUT_MS = 20000;

/* ================= BASE64 ATTACHMENTS ================= */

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

  throw new Error(
    "Unsupported email attachment content."
  );
};

/* ================= HTML ESCAPING ================= */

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

/* ================= EMAIL VALIDATION ================= */

const normalizeRecipients = (to) => {
  const recipients = Array.isArray(to) ? to : [to];

  if (recipients.length === 0) {
    throw new Error(
      "At least one email recipient is required."
    );
  }

  return recipients.map((recipient) => {
    if (typeof recipient === "string") {
      const email = recipient.trim();

      if (!email) {
        throw new Error(
          "Email recipient cannot be empty."
        );
      }

      return { email };
    }

    if (
      recipient &&
      typeof recipient === "object" &&
      typeof recipient.email === "string" &&
      recipient.email.trim()
    ) {
      return {
        ...recipient,
        email: recipient.email.trim(),
      };
    }

    throw new Error(
      "Invalid email recipient."
    );
  });
};

/* ================= IMAGE URL VALIDATION ================= */

const validateInlineImageUrl = (url) => {
  if (!url) return null;

  try {
    const parsedUrl = new URL(url);

    if (parsedUrl.protocol !== "https:") {
      throw new Error(
        "Inline email images require HTTPS."
      );
    }

    if (parsedUrl.username || parsedUrl.password) {
      throw new Error(
        "Inline image URLs cannot contain credentials."
      );
    }

    return parsedUrl.toString();
  } catch (error) {
    throw new Error(
      `Invalid inline image URL: ${error.message}`
    );
  }
};

/* ================= CID IMAGE REPLACEMENT ================= */

const replaceCidImage = (
  htmlContent,
  cid,
  filename,
  inlineImageUrl = null
) => {
  if (!cid) return htmlContent;

  const normalizedCid = String(cid)
    .trim()
    .replace(/^<|>$/g, "")
    .toLowerCase();

  const safeFilename = escapeHtml(filename);

  const notice = `
    <div style="
      text-align:center;
      padding:20px;
      background:#ffffff;
      border:1px solid #eeeeee;
      border-radius:8px;
      color:#333333;
      margin:15px 0;
    ">
      <p style="
        font-size:16px;
        font-weight:bold;
        margin:0 0 10px;
      ">
        Your QR Ticket Is Attached
      </p>

      <p style="
        font-size:14px;
        line-height:1.6;
        margin:0;
      ">
        Open the attached
        <strong>${safeFilename}</strong>
        image to view your QR code.
        Show it at the theatre entrance.
      </p>
    </div>
  `;

  const validatedUrl = inlineImageUrl
    ? validateInlineImageUrl(inlineImageUrl)
    : null;

  return htmlContent.replace(
    /<img\b[^>]*>/gi,
    (imageTag) => {
      const srcMatch = imageTag.match(
        /\bsrc\s*=\s*(["'])(.*?)\1/i
      );

      if (!srcMatch) return imageTag;

      const src = srcMatch[2]
        .trim()
        .toLowerCase();

      if (src !== `cid:${normalizedCid}`) {
        return imageTag;
      }

      if (!validatedUrl) {
        return notice;
      }

      const safeUrl = escapeHtml(validatedUrl);

      return imageTag.replace(
        srcMatch[0],
        `src="${safeUrl}"`
      );
    }
  );
};

/* ================= SEND EMAIL ================= */

const sendEmail = async ({
  to,
  subject,
  body,
  attachments = [],
}) => {
  const apiKey =
    process.env.BREVO_API_KEY?.trim();

  const senderEmail =
    process.env.SENDER_EMAIL?.trim();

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

  if (!Array.isArray(attachments)) {
    throw new Error(
      "Email attachments must be an array."
    );
  }

  const recipients = normalizeRecipients(to);

  let htmlContent = String(body);

  const apiAttachments = [];

  /* ================= PROCESS ATTACHMENTS ================= */

  for (const attachment of attachments) {
    if (
      !attachment ||
      !attachment.filename ||
      attachment.content === undefined ||
      attachment.content === null
    ) {
      throw new Error(
        "Each attachment requires a filename and content."
      );
    }

    const base64Content = toBase64(
      attachment.content
    );

    apiAttachments.push({
      name: String(attachment.filename),
      content: base64Content,
    });

    if (attachment.cid) {
      htmlContent = replaceCidImage(
        htmlContent,
        attachment.cid,
        attachment.filename,
        attachment.inlineImageUrl || null
      );
    }
  }

  /* ================= BREVO PAYLOAD ================= */

  const payload = {
    sender: {
      name: "Quick Show",
      email: senderEmail,
    },
    to: recipients,
    subject: String(subject),
    htmlContent,
  };

  if (apiAttachments.length > 0) {
    payload.attachment = apiAttachments;
  }

  /* ================= REQUEST TIMEOUT ================= */

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, EMAIL_TIMEOUT_MS);

  try {
    const response = await fetch(
      BREVO_API_URL,
      {
        method: "POST",
        headers: {
          "api-key": apiKey,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }
    );

    const responseText =
      await response.text();

    let result;

    try {
      result = responseText
        ? JSON.parse(responseText)
        : {};
    } catch {
      result = {
        message: responseText,
      };
    }

    /* ================= BREVO ERRORS ================= */

    if (!response.ok) {
      const message =
        result?.message ||
        "Unable to send email.";

      if (
        response.status === 401 &&
        /unrecognised ip|unrecognized ip|authorised ip|authorized ip/i.test(
          message
        )
      ) {
        console.error(
          "Brevo rejected the server IP. Check authorized IP settings in your Brevo account."
        );

        const error = new Error(
          `Brevo IP authorization failed: ${message}`
        );

        error.statusCode = 401;
        error.code = "BREVO_IP_NOT_AUTHORIZED";

        throw error;
      }

      const error = new Error(
        `Brevo API error (${response.status}): ${message}`
      );

      error.statusCode = response.status;
      error.code = "BREVO_API_ERROR";

      throw error;
    }

    /* ================= SUCCESS ================= */

    console.log(
      "Quick Show email accepted by Brevo:",
      result.messageId ||
        "No message ID returned"
    );

    return {
      success: true,
      messageId: result.messageId || null,
    };
  } catch (error) {
    if (error.name === "AbortError") {
      const timeoutError = new Error(
        "Brevo email request timed out after 20 seconds."
      );

      timeoutError.code =
        "BREVO_REQUEST_TIMEOUT";

      console.error(
        "Quick Show email sending failed:",
        timeoutError.message
      );

      throw timeoutError;
    }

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

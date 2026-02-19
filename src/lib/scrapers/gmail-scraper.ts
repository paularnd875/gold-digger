import { createGmailClient } from "@/lib/auth/gmail-oauth";

export interface NormalizedEmail {
  messageId: string;
  internalId: string;
  from: { email: string; name: string };
  to: { email: string; name: string }[];
  cc: { email: string; name: string }[];
  subject: string;
  bodyText: string;
  bodyPreview: string;
  bodyType: "text" | "html";
  sentDate: Date;
  receivedDate: Date;
  hasAttachments: boolean;
}

export interface FetchOptions {
  maxEmails?: number | null;
  onProgress?: (count: number, message: string) => void;
}

export async function fetchEmails(
  accessToken: string,
  startDate: Date,
  endDate: Date = new Date(),
  options: FetchOptions = {}
): Promise<NormalizedEmail[]> {
  const { maxEmails = null, onProgress } = options;
  const gmail = createGmailClient(accessToken);
  const emails: NormalizedEmail[] = [];

  const afterTimestamp = Math.floor(startDate.getTime() / 1000);
  const beforeTimestamp = Math.floor(endDate.getTime() / 1000);
  const query = `after:${afterTimestamp} before:${beforeTimestamp}`;

  const periodDays = Math.ceil(
    (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (onProgress) onProgress(0, `Demarrage recuperation sur ${periodDays} jours...`);

  // 1. Fetch message IDs
  let messageIds: string[] = [];
  let pageToken: string | null | undefined = undefined;
  let pageCount = 0;

  do {
    pageCount++;
    await new Promise((r) => setTimeout(r, 0)); // Yield event loop
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const listResponse: any = await gmail.users.messages.list({
      userId: "me",
      q: query,
      maxResults: 500,
      pageToken: pageToken || undefined,
    });

    if (listResponse.data.messages) {
      messageIds.push(...listResponse.data.messages.map((m: { id: string }) => m.id));
    }

    pageToken = listResponse.data.nextPageToken || undefined;

    if (pageCount % 5 === 0 && onProgress) {
      onProgress(messageIds.length, `Liste page ${pageCount}: ${messageIds.length} IDs trouves...`);
    }

    if (maxEmails !== null && messageIds.length >= maxEmails) {
      messageIds = messageIds.slice(0, maxEmails);
      break;
    }
  } while (pageToken);

  // 2. Fetch each message details
  const totalMessages = messageIds.length;
  for (let i = 0; i < totalMessages; i++) {
    try {
      if (i % 50 === 0 && onProgress) {
        const percent = Math.round((i / totalMessages) * 100);
        onProgress(i, `Telechargement: ${i}/${totalMessages} (${percent}%)`);
      }

      // Yield event loop every 10 messages so the server can handle other requests
      if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0));

      const message = await gmail.users.messages.get({
        userId: "me",
        id: messageIds[i],
        format: "full",
      });

      const normalized = normalizeEmail(message.data);
      if (normalized) emails.push(normalized);
    } catch (error) {
      console.error(`Error fetching message ${messageIds[i]}:`, error);
    }
  }

  if (onProgress)
    onProgress(emails.length, `Termine: ${emails.length} emails`);

  return emails;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeEmail(gmailMessage: any): NormalizedEmail | null {
  try {
    const headers = gmailMessage.payload.headers;
    const getHeader = (name: string): string => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const header = headers.find(
        (h: any) => h.name.toLowerCase() === name.toLowerCase()
      );
      return header ? header.value : "";
    };

    const parseRecipients = (
      headerValue: string
    ): { email: string; name: string }[] => {
      if (!headerValue) return [];

      const recipients: { email: string; name: string }[] = [];
      const parts = headerValue.split(",").map((s: string) => s.trim());
      const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;

      for (const part of parts) {
        const emailMatch = part.match(emailRegex);
        if (emailMatch) {
          const email = emailMatch[1].trim().toLowerCase().replace(/\s+/g, "");
          const nameMatch = part.match(/^"?([^"<]*)"?\s*<?/);
          const name = nameMatch?.[1]?.trim() || "";
          recipients.push({ name, email });
        }
      }

      return recipients;
    };

    // Parse sender
    const fromHeader = getHeader("from");
    const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;
    const fromEmailMatch = fromHeader.match(emailRegex);

    let from: { email: string; name: string };
    if (fromEmailMatch) {
      const email = fromEmailMatch[1].trim().toLowerCase().replace(/\s+/g, "");
      const nameMatch = fromHeader.match(/^"?([^"<]*)"?\s*<?/);
      const name = nameMatch?.[1]?.trim() || "";
      from = { name, email };
    } else {
      from = { name: "", email: fromHeader.toLowerCase().replace(/\s+/g, "") };
    }

    const bodyData = extractBody(gmailMessage.payload);
    const date = new Date(parseInt(gmailMessage.internalDate));

    return {
      messageId: getHeader("message-id") || gmailMessage.id,
      internalId: gmailMessage.id,
      from,
      to: parseRecipients(getHeader("to")),
      cc: parseRecipients(getHeader("cc")),
      subject: getHeader("subject") || "(no subject)",
      bodyText: bodyData.text,
      bodyPreview: gmailMessage.snippet || "",
      bodyType: bodyData.isHtml ? "html" : "text",
      sentDate: date,
      receivedDate: date,
      hasAttachments: checkHasAttachments(gmailMessage.payload),
    };
  } catch (error) {
    console.error("Error normalizing email:", error);
    return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractBody(payload: any): { text: string; isHtml: boolean } {
  if (payload.body?.data) {
    return {
      text: Buffer.from(payload.body.data, "base64").toString("utf-8"),
      isHtml: payload.mimeType === "text/html",
    };
  }

  if (payload.parts) {
    const htmlPart = findPart(payload.parts, "text/html");
    const textPart = findPart(payload.parts, "text/plain");

    if (htmlPart?.body?.data) {
      return {
        text: Buffer.from(htmlPart.body.data, "base64").toString("utf-8"),
        isHtml: true,
      };
    }
    if (textPart?.body?.data) {
      return {
        text: Buffer.from(textPart.body.data, "base64").toString("utf-8"),
        isHtml: false,
      };
    }
  }

  return { text: "", isHtml: false };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function findPart(parts: any[], mimeType: string): any | null {
  for (const part of parts) {
    if (part.mimeType === mimeType) return part;
    if (part.parts) {
      const found = findPart(part.parts, mimeType);
      if (found) return found;
    }
  }
  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function checkHasAttachments(payload: any): boolean {
  if (payload.parts) {
    for (const part of payload.parts) {
      if (part.filename && part.filename.length > 0) return true;
      if (part.parts && checkHasAttachments(part)) return true;
    }
  }
  return false;
}

export function extractTextFromHtml(html: string): string {
  if (!html) return "";
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

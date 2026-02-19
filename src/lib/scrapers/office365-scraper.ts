import { createGraphClient } from "@/lib/auth/microsoft-oauth";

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
  const client = createGraphClient(accessToken);
  const emails: NormalizedEmail[] = [];

  const startISO = startDate.toISOString();
  const endISO = endDate.toISOString();

  const periodDays = Math.ceil(
    (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (onProgress) onProgress(0, `Demarrage recuperation sur ${periodDays} jours...`);

  let request = client
    .api("/me/messages")
    .select([
      "id",
      "internetMessageId",
      "from",
      "toRecipients",
      "ccRecipients",
      "subject",
      "bodyPreview",
      "body",
      "receivedDateTime",
      "sentDateTime",
      "hasAttachments",
    ])
    .filter(`receivedDateTime ge ${startISO} and receivedDateTime le ${endISO}`)
    .orderby("receivedDateTime desc")
    .top(999);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let response: any = await request.get();
  emails.push(...response.value.map(normalizeEmail));

  let pageCount = 1;
  while (response["@odata.nextLink"]) {
    if (maxEmails !== null && emails.length >= maxEmails) break;

    pageCount++;
    const progressMsg = `Page ${pageCount}: ${emails.length} emails recuperes...`;
    if (onProgress) onProgress(emails.length, progressMsg);

    response = await client.api(response["@odata.nextLink"]).get();

    if (maxEmails !== null) {
      const remaining = maxEmails - emails.length;
      emails.push(...response.value.slice(0, remaining).map(normalizeEmail));
    } else {
      emails.push(...response.value.map(normalizeEmail));
    }
  }

  if (onProgress)
    onProgress(emails.length, `Termine: ${emails.length} emails`);

  return emails;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeEmail(graphEmail: any): NormalizedEmail {
  return {
    messageId: graphEmail.internetMessageId || graphEmail.id,
    internalId: graphEmail.id,
    from: {
      email: graphEmail.from?.emailAddress?.address?.toLowerCase() || "",
      name: graphEmail.from?.emailAddress?.name || "",
    },
    to: (graphEmail.toRecipients || []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (r: any) => ({
        email: r.emailAddress?.address?.toLowerCase() || "",
        name: r.emailAddress?.name || "",
      })
    ),
    cc: (graphEmail.ccRecipients || []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (r: any) => ({
        email: r.emailAddress?.address?.toLowerCase() || "",
        name: r.emailAddress?.name || "",
      })
    ),
    subject: graphEmail.subject || "(no subject)",
    bodyText: graphEmail.body?.content || "",
    bodyPreview: graphEmail.bodyPreview || "",
    bodyType: graphEmail.body?.contentType === "html" ? "html" : "text",
    sentDate: new Date(
      graphEmail.sentDateTime || graphEmail.receivedDateTime
    ),
    receivedDate: new Date(graphEmail.receivedDateTime),
    hasAttachments: graphEmail.hasAttachments || false,
  };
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

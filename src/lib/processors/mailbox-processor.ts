import { prisma } from "@/lib/prisma";
import { refreshAccessToken as refreshMicrosoft } from "@/lib/auth/microsoft-oauth";
import { refreshAccessToken as refreshGoogle } from "@/lib/auth/gmail-oauth";
import { fetchEmails as fetchOffice365 } from "@/lib/scrapers/office365-scraper";
import { fetchEmails as fetchGmail } from "@/lib/scrapers/gmail-scraper";
import { shouldKeepContact, extractUserDomain } from "@/lib/filters/contact-filter";
import { splitFullName, extractSignatureBlock } from "@/lib/parsers/ai-contact-parser";
import type { NormalizedEmail } from "@/lib/scrapers/office365-scraper";

export type ProgressEvent = {
  step: string;
  message: string;
  progress?: number; // 0-100
  total?: number;
  current?: number;
};

interface AggregatedContact {
  email: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  source: string;
  messageIds: string[];
  emailsSent: number;
  emailsReceived: number;
  firstDate?: Date;
  lastDate?: Date;
}

/**
 * PHASE 1 — Sync: fetch emails, extract contacts, save to DB.
 * NO classification. Zero AI classification tokens.
 * Signature extraction uses GPT-4o-mini (cheap) for job/company info only.
 */
export async function syncMailbox(
  mailboxId: string,
  onProgress: (event: ProgressEvent) => void
): Promise<{ contactsExtracted: number; emailsFetched: number }> {
  // ─── STEP 1: Load mailbox & ensure fresh token ───
  onProgress({ step: "init", message: "Chargement de la mailbox..." });

  const mailbox = await prisma.mailboxConnection.findUniqueOrThrow({
    where: { id: mailboxId },
  });

  const accessToken = await ensureFreshToken(mailbox);
  const userDomain = extractUserDomain(mailbox.emailAddress);

  // ─── STEP 2: Fetch emails ───
  onProgress({ step: "fetch", message: "Recuperation des emails..." });

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - mailbox.syncPeriodDays);
  const endDate = new Date();

  let emails: NormalizedEmail[];

  if (mailbox.provider === "microsoft") {
    emails = await fetchOffice365(accessToken, startDate, endDate, {
      onProgress: (count, msg) =>
        onProgress({ step: "fetch", message: msg, current: count }),
    });
  } else {
    emails = await fetchGmail(accessToken, startDate, endDate, {
      onProgress: (count, msg) =>
        onProgress({ step: "fetch", message: msg, current: count }),
    });
  }

  onProgress({
    step: "fetch",
    message: `${emails.length} emails recuperes`,
    current: emails.length,
  });

  // ─── STEP 3: Pre-process emails ───
  onProgress({
    step: "preprocess",
    message: "Pre-traitement des emails...",
    total: emails.length,
  });

  const allContacts = new Map<string, AggregatedContact>();
  const userEmail = mailbox.emailAddress.toLowerCase();

  for (let i = 0; i < emails.length; i++) {
    const email = emails[i];

    // Yield event loop so server stays responsive
    if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0));

    if (i % 50 === 0) {
      onProgress({
        step: "preprocess",
        message: `Traitement email ${i + 1}/${emails.length}`,
        progress: Math.round(((i + 1) / emails.length) * 100),
        current: i + 1,
        total: emails.length,
      });
    }

    const isSent = email.from.email === userEmail;
    const direction = isSent ? "sent" : "received";

    // Extract signature block from full body (regex, zero tokens)
    const signatureBlock = email.bodyText
      ? extractSignatureBlock(email.bodyText, email.bodyType === "html")
      : null;

    // Store email metadata
    try {
      await prisma.emailMetadata.upsert({
        where: {
          mailboxId_messageId: { mailboxId, messageId: email.messageId },
        },
        update: { processed: true, signatureBlock: signatureBlock || undefined },
        create: {
          mailboxId,
          messageId: email.messageId,
          fromEmail: email.from.email,
          fromName: email.from.name,
          toEmails: email.to,
          ccEmails: email.cc,
          subject: email.subject,
          bodyPreview: (email.bodyPreview || "").slice(0, 200),
          signatureBlock,
          direction,
          sentDate: email.sentDate,
          receivedAt: email.receivedDate,
          processed: true,
        },
      });
    } catch {
      // Ignore duplicate key errors
    }

    // Extract contacts
    const contactsInEmail: { email: string; name: string }[] = [];
    if (isSent) {
      contactsInEmail.push(...email.to, ...email.cc);
    } else {
      contactsInEmail.push(email.from);
    }

    // Aggregate
    for (const contact of contactsInEmail) {
      if (!contact.email) continue;
      const emailAddr = contact.email.toLowerCase();
      if (!userDomain || !shouldKeepContact(emailAddr, userDomain)) continue;

      if (!allContacts.has(emailAddr)) {
        allContacts.set(emailAddr, {
          email: emailAddr,
          fullName: contact.name || undefined,
          source: "header",
          messageIds: [],
          emailsSent: 0,
          emailsReceived: 0,
        });
      }

      const agg = allContacts.get(emailAddr)!;
      agg.messageIds.push(email.messageId);

      if (isSent) agg.emailsSent++;
      else agg.emailsReceived++;

      if (!agg.fullName && contact.name) {
        agg.fullName = contact.name;
      }

      const emailDate = email.sentDate || email.receivedDate;
      if (!agg.firstDate || emailDate < agg.firstDate) agg.firstDate = emailDate;
      if (!agg.lastDate || emailDate > agg.lastDate) agg.lastDate = emailDate;
    }
  }

  // ─── STEP 4: Save contacts (NO AI, zero tokens) ───
  onProgress({
    step: "save",
    message: `Sauvegarde de ${allContacts.size} contacts...`,
    total: allContacts.size,
  });

  let savedCount = 0;
  for (const [emailAddr, agg] of allContacts) {
    try {
      if (agg.fullName && (!agg.firstName || !agg.lastName)) {
        const { firstName, lastName } = splitFullName(agg.fullName);
        if (!agg.firstName) agg.firstName = firstName || undefined;
        if (!agg.lastName) agg.lastName = lastName || undefined;
      }

      await prisma.contact.upsert({
        where: {
          mailboxId_emailAddress: { mailboxId, emailAddress: emailAddr },
        },
        update: {
          firstName: agg.firstName,
          lastName: agg.lastName,
          fullName: agg.fullName,
          source: agg.source,
          sourceMessageIds: agg.messageIds,
        },
        create: {
          mailboxId,
          emailAddress: emailAddr,
          firstName: agg.firstName,
          lastName: agg.lastName,
          fullName: agg.fullName,
          source: agg.source,
          sourceMessageIds: agg.messageIds,
        },
      });
    } catch (error) {
      console.error(`Error saving contact ${emailAddr}:`, error);
    }

    savedCount++;
    if (savedCount % 20 === 0) {
      onProgress({
        step: "save",
        message: `Sauvegarde: ${savedCount}/${allContacts.size}`,
        progress: Math.round((savedCount / allContacts.size) * 100),
      });
    }
  }

  // ─── Finalize ───
  await prisma.mailboxConnection.update({
    where: { id: mailboxId },
    data: { lastSync: new Date() },
  });

  onProgress({
    step: "done",
    message: `Sync terminee ! ${allContacts.size} contacts extraits, ${emails.length} emails traites. Aucun token de classification consomme.`,
    progress: 100,
  });

  return {
    contactsExtracted: allContacts.size,
    emailsFetched: emails.length,
  };
}

/**
 * Ensure we have a valid access token, refreshing if needed
 */
async function ensureFreshToken(
  mailbox: { id: string; provider: string; accessToken: string | null; refreshToken: string | null; tokenExpiresAt: Date | null }
): Promise<string> {
  if (!mailbox.accessToken || !mailbox.refreshToken) {
    throw new Error("Mailbox has no tokens — re-authenticate");
  }

  const expiresAt = mailbox.tokenExpiresAt?.getTime() || 0;
  const fiveMinutes = 5 * 60 * 1000;

  if (Date.now() + fiveMinutes < expiresAt) {
    return mailbox.accessToken;
  }

  const refreshFn =
    mailbox.provider === "microsoft" ? refreshMicrosoft : refreshGoogle;

  const tokens = await refreshFn(mailbox.refreshToken);

  await prisma.mailboxConnection.update({
    where: { id: mailbox.id },
    data: {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      tokenExpiresAt: tokens.expiresAt,
    },
  });

  return tokens.accessToken;
}

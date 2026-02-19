import { prisma } from "@/lib/prisma";
import {
  classifyContact,
  type ClassificationMethod,
  type ContactProfile,
  type ContactStats,
  type EmailSample,
} from "@/lib/classifiers/ai-classifier";
import { parseSignatureWithAI } from "@/lib/parsers/ai-contact-parser";
import type { ProgressEvent } from "./mailbox-processor";

/**
 * PHASE 2 — Classify: run AI classification on unclassified contacts.
 * Triggered manually by the user AFTER reviewing extracted contacts.
 * Uses the mailbox's businessContext to adapt the AI prompts.
 */
export async function classifyMailboxContacts(
  mailboxId: string,
  onProgress: (event: ProgressEvent) => void,
  force = false
): Promise<{ classified: number; skipped: number }> {
  const mailbox = await prisma.mailboxConnection.findUniqueOrThrow({
    where: { id: mailboxId },
  });

  // Get all contacts for this mailbox, with their existing classification
  const contacts = await prisma.contact.findMany({
    where: { mailboxId },
    include: { classification: true },
  });

  // Filter to contacts that need classification
  const toClassify = force
    ? contacts // Force: reclassify everything (except human-confirmed)
        .filter((c) => !c.classification || c.classification.reviewStatus !== "confirmed")
    : contacts.filter((c) => {
        if (!c.classification) return true; // Never classified
        const cl = c.classification;
        if (cl.reviewStatus === "skipped") return true;
        if (
          cl.reviewStatus === "pending" &&
          cl.aiConfidence < 0.95 &&
          c.sourceMessageIds.length > cl.totalEmails * 1.3
        )
          return true;
        return false; // Confirmed/corrected by human or high-confidence
      });

  // ─── STEP 1: Signature enrichment (GPT-4o-mini) — only for missing phone/jobTitle/company ───
  // Uses signatureBlock (extracted at sync time from end of email body, citations stripped)
  // NEVER touches name fields — headers are authoritative for identity.
  const needsEnrichment = toClassify.filter(
    (c) => !c.jobTitle && !c.company && !c.phoneNumber
  );

  if (needsEnrichment.length > 0) {
    onProgress({
      step: "enrich",
      message: `Enrichissement signatures pour ${needsEnrichment.length} contacts...`,
      total: needsEnrichment.length,
    });

    let enrichCount = 0;
    for (const contact of needsEnrichment) {
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Find an email FROM this contact that has a signatureBlock
      const emailWithSig = await prisma.emailMetadata.findFirst({
        where: {
          mailboxId,
          fromEmail: contact.emailAddress,
          signatureBlock: { not: null },
        },
        orderBy: { sentDate: "desc" },
      });

      if (emailWithSig?.signatureBlock) {
        try {
          const parsed = await parseSignatureWithAI(
            emailWithSig.signatureBlock,
            contact.emailAddress
          );
          if (parsed) {
            // Only update phone/jobTitle/company/website/linkedin — NEVER name
            const updates: Record<string, string> = {};
            if (parsed.phone && !contact.phoneNumber) updates.phoneNumber = parsed.phone;
            if (parsed.mobile && !contact.mobileNumber) updates.mobileNumber = parsed.mobile;
            if (parsed.jobTitle && !contact.jobTitle) updates.jobTitle = parsed.jobTitle;
            if (parsed.company && !contact.company) updates.company = parsed.company;
            if (parsed.website && !contact.website) updates.website = parsed.website;
            if (parsed.linkedin && !contact.linkedin) updates.linkedin = parsed.linkedin;

            if (Object.keys(updates).length > 0) {
              await prisma.contact.update({
                where: { id: contact.id },
                data: updates,
              });
              // Update local object for classification
              if (updates.company) contact.company = updates.company;
              if (updates.jobTitle) contact.jobTitle = updates.jobTitle;
            }
          }
        } catch (error) {
          console.error(`Signature enrichment error for ${contact.emailAddress}:`, error);
        }
      }

      enrichCount++;
      if (enrichCount % 10 === 0) {
        onProgress({
          step: "enrich",
          message: `Enrichissement: ${enrichCount}/${needsEnrichment.length}`,
          progress: Math.round((enrichCount / needsEnrichment.length) * 100),
        });
      }
    }
  }

  // ─── STEP 2: AI Classification ───
  onProgress({
    step: "classify",
    message: `Classification de ${toClassify.length} contacts (${contacts.length - toClassify.length} deja stables)...`,
    total: toClassify.length,
  });

  let classifiedCount = 0;
  let skippedCount = contacts.length - toClassify.length;
  const methodCounts: Record<ClassificationMethod, number> = {
    rules: 0,
    "gpt-mini": 0,
    "claude-sonnet": 0,
  };

  for (const contact of toClassify) {
    // Yield event loop so the server stays responsive during long classification runs
    await new Promise((resolve) => setTimeout(resolve, 0));

    try {
      // Fetch email samples for this contact from EmailMetadata
      const emailMeta = await prisma.emailMetadata.findMany({
        where: {
          mailboxId,
          OR: [
            { fromEmail: contact.emailAddress },
            // Can't easily search JSON toEmails, so just use fromEmail
          ],
        },
        orderBy: { sentDate: "desc" },
        take: 10,
      });

      const emailSamples: EmailSample[] = emailMeta.map((em) => ({
        date: (em.sentDate || em.receivedAt || em.createdAt).toLocaleDateString("fr-FR"),
        direction: (em.direction === "sent" ? "sent" : "received") as "sent" | "received",
        subject: em.subject || "",
        preview: (em.bodyPreview || "").slice(0, 200),
      }));

      const totalEmails = contact.sourceMessageIds.length;
      const sentCount = emailMeta.filter((e) => e.direction === "sent").length;

      const profile: ContactProfile = {
        email: contact.emailAddress,
        fullName: contact.fullName || undefined,
        company: contact.company || undefined,
        jobTitle: contact.jobTitle || undefined,
      };

      const stats: ContactStats = {
        totalEmails,
        emailsSent: sentCount,
        emailsReceived: totalEmails - sentCount,
        firstInteraction: emailMeta.at(-1)?.sentDate?.toLocaleDateString("fr-FR"),
        lastInteraction: emailMeta[0]?.sentDate?.toLocaleDateString("fr-FR"),
      };

      const classification = await classifyContact(
        profile,
        stats,
        emailSamples,
        mailboxId,
        mailbox.businessContext || undefined
      );
      methodCounts[classification.method]++;

      await prisma.contactClassification.upsert({
        where: { mailboxId_contactId: { mailboxId, contactId: contact.id } },
        update: {
          relationshipType: classification.relationshipType,
          aiConfidence: classification.confidence,
          aiReasoning: classification.reasoning,
          aiTags: classification.tags,
          aiSignals: classification.signals,
          isAdverse: classification.isAdverse,
          totalEmails,
          emailsSent: sentCount,
          emailsReceived: totalEmails - sentCount,
        },
        create: {
          mailboxId,
          contactId: contact.id,
          relationshipType: classification.relationshipType,
          aiConfidence: classification.confidence,
          aiReasoning: classification.reasoning,
          aiTags: classification.tags,
          aiSignals: classification.signals,
          isAdverse: classification.isAdverse,
          totalEmails,
          emailsSent: sentCount,
          emailsReceived: totalEmails - sentCount,
        },
      });

      if (classification.isAdverse) {
        onProgress({
          step: "classify",
          message: `ADVERSAIRE detecte: ${contact.fullName || contact.emailAddress}`,
        });
      }
    } catch (error) {
      console.error(`Classification error for ${contact.emailAddress}:`, error);
    }

    classifiedCount++;
    if (classifiedCount % 5 === 0) {
      onProgress({
        step: "classify",
        message: `Classification: ${classifiedCount}/${toClassify.length}`,
        progress: Math.round((classifiedCount / toClassify.length) * 100),
        current: classifiedCount,
        total: toClassify.length,
      });
    }
  }

  onProgress({
    step: "done",
    message: `Classification terminee ! ${classifiedCount} classifies (${methodCounts.rules} regles, ${methodCounts["gpt-mini"]} GPT-mini, ${methodCounts["claude-sonnet"]} Sonnet), ${skippedCount} stables.`,
    progress: 100,
  });

  return { classified: classifiedCount, skipped: skippedCount };
}

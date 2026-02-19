import { NextRequest, NextResponse } from "next/server";
import { checkAdminFromRequest } from "@/lib/auth/admin";
import { prisma } from "@/lib/prisma";
import { storeFeedback } from "@/lib/classifiers/few-shot-store";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ mailboxId: string }> }
) {
  // TODO: re-enable auth check once login flow is wired properly
  // if (!checkAdminFromRequest(request)) {
  //   return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // }

  const { mailboxId } = await params;

  // Get next contact to review (lowest confidence first)
  const classification = await prisma.contactClassification.findFirst({
    where: {
      mailboxId,
      reviewStatus: "pending",
    },
    orderBy: { aiConfidence: "asc" },
    include: { contact: true },
  });

  if (!classification) {
    const reviewed = await prisma.contactClassification.count({
      where: { mailboxId, reviewStatus: { not: "pending" } },
    });
    return NextResponse.json({ contact: null, remaining: 0, reviewed });
  }

  // Get recent email subjects for this contact (from emails they sent)
  const recentEmails = await prisma.emailMetadata.findMany({
    where: {
      mailboxId,
      fromEmail: classification.contact.emailAddress,
    },
    orderBy: { sentDate: "desc" },
    take: 10,
    select: { subject: true },
  });

  const remaining = await prisma.contactClassification.count({
    where: { mailboxId, reviewStatus: "pending" },
  });

  const reviewed = await prisma.contactClassification.count({
    where: { mailboxId, reviewStatus: { not: "pending" } },
  });

  return NextResponse.json({
    contact: {
      id: classification.id,
      contactId: classification.contactId,
      emailAddress: classification.contact.emailAddress,
      fullName: classification.contact.fullName,
      company: classification.contact.company,
      jobTitle: classification.contact.jobTitle,
      relationshipType: classification.relationshipType,
      aiConfidence: classification.aiConfidence,
      aiReasoning: classification.aiReasoning,
      aiTags: classification.aiTags,
      isAdverse: classification.isAdverse,
      totalEmails: classification.totalEmails,
      emailsSent: classification.emailsSent,
      emailsReceived: classification.emailsReceived,
      recentSubjects: recentEmails
        .map((e) => e.subject)
        .filter(Boolean) as string[],
    },
    remaining,
    reviewed,
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ mailboxId: string }> }
) {
  // TODO: re-enable auth check
  // if (!checkAdminFromRequest(request)) {
  //   return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // }

  const { mailboxId } = await params;
  const body = await request.json();
  const { contactId, action, correctedType, correctedTags, note } = body;

  if (!contactId || !action) {
    return NextResponse.json(
      { error: "contactId and action required" },
      { status: 400 }
    );
  }

  const classification = await prisma.contactClassification.findFirst({
    where: { contactId, mailboxId },
    include: { contact: true },
  });

  if (!classification) {
    return NextResponse.json(
      { error: "Classification not found" },
      { status: 404 }
    );
  }

  if (action === "skip") {
    await prisma.contactClassification.update({
      where: { id: classification.id },
      data: { reviewStatus: "skipped" },
    });
    return NextResponse.json({ ok: true });
  }

  const isCorrection =
    action === "correct" &&
    correctedType &&
    correctedType !== classification.relationshipType;

  await prisma.contactClassification.update({
    where: { id: classification.id },
    data: {
      reviewStatus: isCorrection ? "corrected" : "confirmed",
      humanType: isCorrection ? correctedType : classification.relationshipType,
      humanTags: correctedTags || [],
      humanNote: note || null,
      reviewedAt: new Date(),
    },
  });

  // Store feedback for few-shot learning if it's a correction
  if (isCorrection) {
    const recentEmails = await prisma.emailMetadata.findMany({
      where: { mailboxId, fromEmail: classification.contact.emailAddress },
      take: 5,
      select: { subject: true },
    });

    await storeFeedback({
      mailboxId,
      contactEmail: classification.contact.emailAddress,
      contactName: classification.contact.fullName || undefined,
      aiPredictedType: classification.relationshipType,
      humanCorrectedType: correctedType,
      humanNote: note,
      emailSampleSubjects: recentEmails
        .map((e) => e.subject)
        .filter(Boolean) as string[],
      emailCount: classification.totalEmails,
    });
  }

  return NextResponse.json({ ok: true, corrected: isCorrection });
}

import { prisma } from "@/lib/prisma";

/**
 * Store a human correction as feedback for few-shot learning
 */
export async function storeFeedback(params: {
  mailboxId: string;
  contactEmail: string;
  contactName?: string;
  aiPredictedType: string;
  humanCorrectedType: string;
  humanNote?: string;
  emailSampleSubjects?: string[];
  emailCount?: number;
}): Promise<void> {
  await prisma.classificationFeedback.create({
    data: {
      mailboxId: params.mailboxId,
      contactEmail: params.contactEmail,
      contactName: params.contactName,
      aiPredictedType: params.aiPredictedType,
      humanCorrectedType: params.humanCorrectedType,
      humanNote: params.humanNote,
      emailSampleSubjects: params.emailSampleSubjects || [],
      emailCount: params.emailCount,
    },
  });
}

/**
 * Retrieve few-shot examples for prompt injection.
 * Returns formatted text ready to insert into the classifier prompt.
 */
export async function getFewShotExamples(
  mailboxId: string,
  limit: number = 5
): Promise<string> {
  const feedbacks = await prisma.classificationFeedback.findMany({
    where: { mailboxId },
    orderBy: { createdAt: "desc" },
    take: limit * 2, // Fetch more, then deduplicate by type
  });

  if (feedbacks.length === 0) return "";

  // Deduplicate: max 2 examples per corrected type
  const typeCounts = new Map<string, number>();
  const selected = feedbacks.filter((f) => {
    const count = typeCounts.get(f.humanCorrectedType) || 0;
    if (count >= 2) return false;
    typeCounts.set(f.humanCorrectedType, count + 1);
    return true;
  }).slice(0, limit);

  const examples = selected.map((f, i) => {
    const subjects = f.emailSampleSubjects.length > 0
      ? `\n  Sujets: ${f.emailSampleSubjects.slice(0, 3).join(", ")}`
      : "";

    return `Exemple ${i + 1}:
  Contact: ${f.contactName || f.contactEmail} (${f.contactEmail})
  IA avait predit: ${f.aiPredictedType}
  Correction humaine: ${f.humanCorrectedType}${subjects}${f.humanNote ? `\n  Note: ${f.humanNote}` : ""}`;
  });

  return examples.join("\n\n");
}

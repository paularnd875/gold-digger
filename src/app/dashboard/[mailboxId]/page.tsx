export const dynamic = "force-dynamic";

import AdminLayout from "@/components/AdminLayout";
import ContactTable from "@/components/ContactTable";
import ClassifyButton from "@/components/ClassifyButton";
import BusinessContextForm from "@/components/BusinessContextForm";
import { prisma } from "@/lib/prisma";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ mailboxId: string }>;
}) {
  const { mailboxId } = await params;

  const contacts = await prisma.contact.findMany({
    where: { mailboxId },
    include: { classification: true },
    orderBy: { updatedAt: "desc" },
  });

  const mailbox = await prisma.mailboxConnection.findUnique({
    where: { id: mailboxId },
  });

  const unclassifiedCount = contacts.filter((c) => !c.classification).length;

  const formattedContacts = contacts.map((c) => ({
    id: c.id,
    emailAddress: c.emailAddress,
    fullName: c.fullName,
    company: c.company,
    jobTitle: c.jobTitle,
    classification: c.classification
      ? {
          relationshipType: c.classification.relationshipType,
          aiConfidence: c.classification.aiConfidence,
          aiTags: c.classification.aiTags,
          isAdverse: c.classification.isAdverse,
          totalEmails: c.classification.totalEmails,
          reviewStatus: c.classification.reviewStatus,
          lastInteraction:
            c.classification.lastInteraction?.toISOString() || null,
        }
      : null,
  }));

  return (
    <AdminLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#1a1a1a]">Dashboard</h1>
            <p className="text-sm text-[#666] mt-0.5">
              {mailbox?.emailAddress} &middot; {contacts.length} contacts
              {unclassifiedCount > 0 && ` · ${unclassifiedCount} non classifies`}
              {mailbox?.lastSync &&
                ` · Sync ${new Date(mailbox.lastSync).toLocaleDateString("fr-FR")}`}
            </p>
          </div>
          <div className="flex gap-2">
            <ClassifyButton mailboxId={mailboxId} unclassifiedCount={unclassifiedCount} totalCount={contacts.length} />
            <a
              href={`/review/${mailboxId}`}
              className="px-4 py-2 bg-amber-500 text-white rounded-lg text-sm font-medium hover:bg-amber-600 transition-colors"
            >
              Review
            </a>
            <a
              href={`/process/${mailboxId}`}
              className="px-4 py-2 bg-[#f5f5f5] text-[#666] rounded-lg text-sm font-medium hover:bg-[#eee] transition-colors"
            >
              Re-sync
            </a>
          </div>
        </div>

        <BusinessContextForm
          mailboxId={mailboxId}
          currentContext={mailbox?.businessContext || ""}
        />

        <ContactTable contacts={formattedContacts} mailboxId={mailboxId} />
      </div>
    </AdminLayout>
  );
}

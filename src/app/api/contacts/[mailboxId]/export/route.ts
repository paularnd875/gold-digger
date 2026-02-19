import { NextRequest, NextResponse } from "next/server";
import { checkAdminFromRequest } from "@/lib/auth/admin";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ mailboxId: string }> }
) {
  if (!checkAdminFromRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { mailboxId } = await params;

  const contacts = await prisma.contact.findMany({
    where: { mailboxId },
    include: { classification: true },
    orderBy: { updatedAt: "desc" },
  });

  const headers = [
    "Email",
    "Prenom",
    "Nom",
    "Nom complet",
    "Entreprise",
    "Poste",
    "Telephone",
    "Mobile",
    "Site web",
    "LinkedIn",
    "Type relation",
    "Confiance IA",
    "Tags IA",
    "Adversaire",
    "Total emails",
    "Emails envoyes",
    "Emails recus",
    "Premiere interaction",
    "Derniere interaction",
    "Status review",
    "Type corrige",
    "Note humaine",
  ];

  const rows = contacts.map((c) => {
    const cl = c.classification;
    return [
      c.emailAddress,
      c.firstName || "",
      c.lastName || "",
      c.fullName || "",
      c.company || "",
      c.jobTitle || "",
      c.phoneNumber || "",
      c.mobileNumber || "",
      c.website || "",
      c.linkedin || "",
      cl?.relationshipType || "",
      cl ? Math.round(cl.aiConfidence * 100) + "%" : "",
      cl?.aiTags.join("; ") || "",
      cl?.isAdverse ? "OUI" : "NON",
      cl?.totalEmails?.toString() || "0",
      cl?.emailsSent?.toString() || "0",
      cl?.emailsReceived?.toString() || "0",
      cl?.firstInteraction?.toISOString().split("T")[0] || "",
      cl?.lastInteraction?.toISOString().split("T")[0] || "",
      cl?.reviewStatus || "pending",
      cl?.humanType || "",
      cl?.humanNote || "",
    ];
  });

  const escapeCsv = (val: string) => {
    if (val.includes(",") || val.includes('"') || val.includes("\n")) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const csv = [
    headers.join(","),
    ...rows.map((row) => row.map(escapeCsv).join(",")),
  ].join("\n");

  const mailbox = await prisma.mailboxConnection.findUnique({
    where: { id: mailboxId },
  });

  const filename = `gold-digger-${mailbox?.emailAddress || mailboxId}-${new Date().toISOString().split("T")[0]}.csv`;

  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

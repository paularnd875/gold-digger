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

  return NextResponse.json({ contacts });
}

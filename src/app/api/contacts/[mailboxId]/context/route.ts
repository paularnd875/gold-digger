import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ mailboxId: string }> }
) {
  const { mailboxId } = await params;
  const { businessContext } = await request.json();

  await prisma.mailboxConnection.update({
    where: { id: mailboxId },
    data: { businessContext: businessContext || null },
  });

  return NextResponse.json({ ok: true });
}

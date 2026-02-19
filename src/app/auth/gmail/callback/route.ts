import { NextRequest, NextResponse } from "next/server";
import { getTokenFromCode, getUserInfo } from "@/lib/auth/gmail-oauth";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");

  // Read period + context from cookies (set on homepage before OAuth)
  const periodDays = parseInt(request.cookies.get("gd-period")?.value || "30");
  const businessContext = decodeURIComponent(
    request.cookies.get("gd-business-context")?.value || ""
  );

  if (!code) {
    return NextResponse.json(
      { error: "Authorization code missing" },
      { status: 400 }
    );
  }

  try {
    const tokens = await getTokenFromCode(code);
    const userInfo = await getUserInfo(tokens.accessToken);

    const mailbox = await prisma.mailboxConnection.upsert({
      where: {
        id:
          (
            await prisma.mailboxConnection.findFirst({
              where: {
                emailAddress: userInfo.email,
                provider: "google",
              },
            })
          )?.id || "new",
      },
      update: {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        tokenExpiresAt: tokens.expiresAt,
        status: "active",
        syncPeriodDays: periodDays,
        ...(businessContext ? { businessContext } : {}),
      },
      create: {
        provider: "google",
        emailAddress: userInfo.email,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        tokenExpiresAt: tokens.expiresAt,
        syncPeriodDays: periodDays,
        businessContext: businessContext || null,
      },
    });

    // Clear the cookie
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const response = NextResponse.redirect(`${appUrl}/process/${mailbox.id}`);
    response.cookies.delete("gd-business-context");
    response.cookies.delete("gd-period");
    return response;
  } catch (error) {
    console.error("Gmail OAuth callback error:", error);
    return NextResponse.json(
      { error: "OAuth callback failed" },
      { status: 500 }
    );
  }
}

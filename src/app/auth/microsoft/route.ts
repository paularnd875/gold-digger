import { NextResponse } from "next/server";
import { getAuthorizationUrl } from "@/lib/auth/microsoft-oauth";

export async function GET() {
  const url = getAuthorizationUrl();
  return NextResponse.redirect(url);
}

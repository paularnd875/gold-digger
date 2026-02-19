import { cookies } from "next/headers";
import { NextRequest } from "next/server";

const COOKIE_NAME = "gold-digger-admin";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function getAdminPassword(): string {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) throw new Error("ADMIN_PASSWORD not set");
  return pw;
}

function makeToken(password: string): string {
  return Buffer.from(`admin:${password}:${Date.now()}`).toString("base64");
}

function verifyToken(token: string): boolean {
  try {
    const decoded = Buffer.from(token, "base64").toString("utf-8");
    const parts = decoded.split(":");
    return parts[0] === "admin" && parts[1] === getAdminPassword();
  } catch {
    return false;
  }
}

export async function login(password: string): Promise<boolean> {
  if (password !== getAdminPassword()) return false;

  const token = makeToken(password);
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: COOKIE_MAX_AGE,
    path: "/",
  });

  return true;
}

export async function isAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return false;
  return verifyToken(token);
}

export function checkAdminFromRequest(request: NextRequest): boolean {
  const cookieHeader = request.cookies.get(COOKIE_NAME)?.value;
  if (!cookieHeader) return false;
  return verifyToken(cookieHeader);
}

export async function logout(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

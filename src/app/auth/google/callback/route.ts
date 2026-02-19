// Re-export the Gmail callback at the old path (/auth/google/callback)
// to match the redirect URI already registered in Google Cloud Console
export { GET } from "@/app/auth/gmail/callback/route";

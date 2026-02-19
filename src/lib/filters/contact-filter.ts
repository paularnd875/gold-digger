/**
 * Contact filter — lightened version for Gold Digger v2
 * Excludes automated/system emails but keeps generic addresses
 * that could be real contacts in a law firm context.
 */

const AUTOMATED_EMAIL_PATTERNS = [
  /no-?reply/i,
  /noreply/i,
  /do-not-reply/i,
  /donotreply/i,
  /notifications?@/i,
  /notify@/i,
  /bot@/i,
  /automated?@/i,
  /mailer@/i,
  /daemon@/i,
  /postmaster@/i,
  /newsletter@/i,
  /marketing@/i,
  /bounce@/i,
  /feedback@/i,
];

const AUTOMATED_DOMAINS = [
  "google.com",
  "docs.google.com",
  "drive.google.com",
  "calendar.google.com",
  "vercel.com",
  "github.com",
  "gitlab.com",
  "atlassian.net",
  "slack.com",
  "trello.com",
  "asana.com",
  "notion.so",
  "airtable.com",
  "typeform.com",
  "mailchimp.com",
  "sendgrid.net",
  "amazonses.com",
  "postmarkapp.com",
];

function getDomain(email: string): string | null {
  const match = email.match(/@(.+)$/);
  return match ? match[1].toLowerCase() : null;
}

export function isAutomatedEmail(email: string): boolean {
  if (!email) return true;

  const emailLower = email.toLowerCase();

  for (const pattern of AUTOMATED_EMAIL_PATTERNS) {
    if (pattern.test(emailLower)) return true;
  }

  const domain = getDomain(emailLower);
  if (domain) {
    for (const autoDomain of AUTOMATED_DOMAINS) {
      if (domain === autoDomain || domain.endsWith("." + autoDomain))
        return true;
    }
  }

  return false;
}

export function isInternalEmail(email: string, userDomain: string): boolean {
  if (!email || !userDomain) return false;
  return getDomain(email) === userDomain;
}

export function extractUserDomain(userEmail: string): string | null {
  return getDomain(userEmail);
}

export function shouldKeepContact(
  contactEmail: string,
  userDomain: string
): boolean {
  if (!contactEmail) return false;
  if (isAutomatedEmail(contactEmail)) return false;
  if (isInternalEmail(contactEmail, userDomain)) return false;
  return true;
}

export function normalizeEmailAddress(email: string): string | null {
  if (!email) return null;
  return email.toLowerCase().trim();
}

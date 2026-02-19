import OpenAI from "openai";

let _openai: OpenAI | null = null;
function getOpenAI(): OpenAI {
  if (!_openai) _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return _openai;
}

export interface ParsedSignature {
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  jobTitle: string | null;
  company: string | null;
  website: string | null;
  linkedin: string | null;
  confidence: number;
  source: string;
}

export async function parseSignatureWithAI(
  signature: string,
  fromEmail?: string
): Promise<ParsedSignature | null> {
  if (!signature || signature.length < 10) return null;

  try {
    const prompt = `Tu es un expert en extraction d'informations de contact depuis des signatures d'emails professionnels.

Analyse cet extrait d'email et extrait UNIQUEMENT les informations de contact de L'EXPEDITEUR.

IMPORTANT:
- L'expediteur est la personne a l'adresse ${fromEmail || "inconnue"}
- IGNORE toute signature ou information d'une AUTRE personne (citations, transferts, reponses)
- Si le texte contient des citations (lignes commencant par ">", "Le ... a ecrit :", "On ... wrote:"), IGNORE-les completement
- Ne retourne QUE les infos qui correspondent a l'expediteur

EXTRAIT D'EMAIL:
${signature}

Retourne un JSON avec cette structure exacte (mets null si l'info n'est pas presente) :
{
  "firstName": "prenom",
  "lastName": "nom de famille",
  "fullName": "nom complet",
  "email": "email@exemple.com",
  "phone": "numero de telephone",
  "mobile": "telephone mobile si different",
  "jobTitle": "poste/titre professionnel",
  "company": "nom de l'entreprise/cabinet",
  "website": "site web si present",
  "linkedin": "profil LinkedIn si present"
}

REGLES IMPORTANTES TELEPHONE :
- Cherche les numeros francais : 06, 07, 01-05, +33
- Mobile = 06 ou 07, Fixe = 01-05
- Format international prefere : +33 X XX XX XX XX
- Si plusieurs numeros, mets le fixe dans "phone" et le mobile dans "mobile"

AUTRES REGLES :
- Normalise les noms en Title Case
- Detecte les titres honorifiques : Maitre, Me, Dr, Pr
- Ne retourne QUE le JSON, sans commentaire ni markdown`;

    const response = await getOpenAI().chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "Tu es un expert en extraction d'informations structurees. Tu retournes UNIQUEMENT du JSON valide, sans commentaire.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.1,
      max_tokens: 500,
      response_format: { type: "json_object" },
    });

    const result = response.choices[0].message.content;
    if (!result) return null;

    const parsed = JSON.parse(result);

    let confidence = 0;
    if (parsed.email) confidence += 0.3;
    if (parsed.phone || parsed.mobile) confidence += 0.2;
    if (parsed.firstName && parsed.lastName) confidence += 0.3;
    if (parsed.jobTitle) confidence += 0.1;
    if (parsed.company) confidence += 0.1;

    return {
      ...parsed,
      confidence: Math.min(confidence, 1.0),
      source: "ai-signature",
    };
  } catch (error) {
    console.error("Erreur parsing signature IA:", error);
    return null;
  }
}

/**
 * Extract the signature portion from an email body using regex heuristics.
 * Zero tokens — runs at sync time when we have the full body.
 *
 * Strategy:
 *   1. Convert HTML to text if needed
 *   2. Strip quoted content (reply chains, forwarded messages)
 *   3. Look for explicit signature delimiters (-- , ___, etc.)
 *   4. If no delimiter, take the last ~500 chars of the cleaned body
 *   5. Return null if nothing useful found
 */
export function extractSignatureBlock(
  body: string,
  isHtml: boolean
): string | null {
  if (!body || body.length < 20) return null;

  // Step 1: Convert HTML to plain text
  let text = isHtml ? htmlToText(body) : body;

  // Step 2: Strip quoted content (reply chains)
  text = stripQuotedContent(text);

  if (text.trim().length < 10) return null;

  // Step 3: Look for explicit signature delimiters
  const lines = text.split("\n");

  // Common signature delimiters (from bottom, find the last one)
  const delimiterPatterns = [
    /^--\s*$/,           // Standard "-- " delimiter (RFC 3676)
    /^_{3,}\s*$/,        // ___________
    /^-{3,}\s*$/,        // -----------
    /^={3,}\s*$/,        // ===========
    /^Cordialement/i,
    /^Bien cordialement/i,
    /^Cdlt/i,
    /^Best regards/i,
    /^Kind regards/i,
    /^Regards/i,
    /^Sent from my/i,
    /^Envoy[eé] depuis/i,
  ];

  // Scan from bottom to find the signature start
  let sigStartIndex = -1;
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 30); i--) {
    const line = lines[i].trim();
    for (const pattern of delimiterPatterns) {
      if (pattern.test(line)) {
        sigStartIndex = i;
        break;
      }
    }
    if (sigStartIndex !== -1) break;
  }

  let signatureText: string;

  if (sigStartIndex !== -1) {
    // Found a delimiter — take everything from there
    signatureText = lines.slice(sigStartIndex).join("\n").trim();
  } else {
    // No delimiter — take the last ~500 chars as a best guess
    // But only if there are phone numbers or URLs (signature signals)
    const tail = text.slice(-500).trim();
    const hasSignatureSignals =
      /(?:\+33|0[1-9])[\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2}/.test(tail) ||
      /linkedin\.com/i.test(tail) ||
      /www\./i.test(tail) ||
      /https?:\/\//i.test(tail);

    if (!hasSignatureSignals) return null;
    signatureText = tail;
  }

  // Cap at 500 chars
  if (signatureText.length > 500) {
    signatureText = signatureText.slice(0, 500);
  }

  return signatureText.length >= 10 ? signatureText : null;
}

/**
 * Strip quoted/forwarded content from email text.
 */
function stripQuotedContent(text: string): string {
  const lines = text.split("\n");
  const cleanLines: string[] = [];
  let inQuote = false;

  for (const line of lines) {
    const trimmed = line.trim();

    // Detect start of quoted block
    if (
      /^le\s+.+\s+a\s+[eé]crit\s*:/i.test(trimmed) ||
      /^on\s+.+wrote\s*:/i.test(trimmed) ||
      /^-{5,}\s*(forwarded|original|message)/i.test(trimmed) ||
      /^>{2,}/.test(trimmed) ||
      /^de\s*:.*@/i.test(trimmed) && /^envoy[eé]\s*:/i.test(lines[lines.indexOf(line) + 1]?.trim() || "")
    ) {
      inQuote = true;
      continue;
    }

    // Skip lines that are quoted (starting with >)
    if (trimmed.startsWith(">")) {
      inQuote = true;
      continue;
    }

    // If we were in a quote and hit a non-quoted line, stay in quote
    // (quoted blocks usually extend to the end)
    if (inQuote) continue;

    cleanLines.push(line);
  }

  return cleanLines.join("\n");
}

/**
 * Basic HTML to text conversion for signature extraction.
 */
function htmlToText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractPhoneFromText(text: string): string[] | null {
  if (!text) return null;

  const patterns = [
    /(?:(?:\+33|0033)\s?[67]|0[67])(?:[\s.-]?\d{2}){4}/g,
    /(?:(?:\+33|0033)\s?[1-59]|0[1-59])(?:[\s.-]?\d{2}){4}/g,
    /\+33\s?[1-9](?:[\s.-]?\d{2}){4}/g,
  ];

  const phones: string[] = [];

  for (const pattern of patterns) {
    const matches = text.matchAll(pattern);
    for (const match of matches) {
      let phone = match[0].replace(/\s+/g, " ").trim();

      if (phone.startsWith("0") && !phone.startsWith("00")) {
        phone = "+33 " + phone.substring(1);
      } else if (phone.startsWith("0033")) {
        phone = "+33 " + phone.substring(4);
      }

      if (!phones.includes(phone)) phones.push(phone);
    }
  }

  return phones.length > 0 ? phones : null;
}

export function splitFullName(
  fullName: string
): { firstName: string | null; lastName: string | null } {
  if (!fullName) return { firstName: null, lastName: null };

  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0) return { firstName: null, lastName: null };
  if (parts.length === 1) return { firstName: parts[0], lastName: null };

  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

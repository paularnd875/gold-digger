import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { getFewShotExamples } from "./few-shot-store";

let _anthropic: Anthropic | null = null;
let _openai: OpenAI | null = null;
function getAnthropic(): Anthropic {
  if (!_anthropic) _anthropic = new Anthropic();
  return _anthropic;
}
function getOpenAI(): OpenAI {
  if (!_openai) _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return _openai;
}

// ─── Rule-based patterns for zero-token classification ───

const INSTITUTIONAL_DOMAINS = [
  /tribunal/i, /greffe/i, /justice\.fr$/i, /justice\.gouv\.fr$/i,
  /cour-de-cassation/i, /conseil-etat/i, /cour-des-comptes/i,
  /avocat-conseil\.fr$/i, /cnb\.avocat\.fr$/i, /ordre-avocats/i,
  /barreau/i, /mediateur/i,
];

const INSTITUTIONAL_EMAILS = [
  /^greffe@/i, /^president@.*tribunal/i, /^secretariat@.*tribunal/i,
];

const SUPPLIER_DOMAINS = [
  /^lexisnexis\./i, /^dalloz\./i, /^wolterskluwer\./i, /^editions-francis-lefebvre\./i,
  /^legalplace\./i, /^docusign\./i, /^yousign\./i,
  /^hubspot\./i, /^salesforce\./i, /^zoho\./i,
];

export const RELATIONSHIP_TYPES = {
  CLIENT: "Client actif avec dossiers en cours, echanges reguliers",
  ANCIEN_CLIENT: "Ancien client, dossiers termines, relation dormante",
  PROSPECT: "Premier contact, demande de devis/RDV, pas encore client",
  PARTENAIRE:
    "Confrere avocat, correspondant, collaboration entre cabinets, mediateur",
  ADVERSAIRE:
    "Avocat de la partie adverse, defense opposee, contentieux, partie adverse directe",
  INSTITUTIONNEL:
    "Tribunal, greffe, magistrat, administration judiciaire, ordre professionnel",
  FOURNISSEUR: "Prestataire de services, fournisseur, commercial, editeur",
  AUTRE: "Ne correspond a aucune categorie professionnelle identifiable",
} as const;

export type RelationshipType = keyof typeof RELATIONSHIP_TYPES;

export interface ClassificationResult {
  relationshipType: RelationshipType;
  confidence: number;
  reasoning: string;
  tags: string[];
  signals: string[];
  isAdverse: boolean;
}

export interface ContactProfile {
  email: string;
  fullName?: string;
  company?: string;
  jobTitle?: string;
}

export interface EmailSample {
  date: string;
  direction: "sent" | "received";
  subject: string;
  preview: string;
}

export interface ContactStats {
  totalEmails: number;
  emailsSent: number;
  emailsReceived: number;
  firstInteraction?: string;
  lastInteraction?: string;
}

function buildSystemPrompt(businessContext?: string): string {
  const ctx = businessContext || "une entreprise";
  return `Tu es un expert en analyse de relations professionnelles pour ${ctx}.

Tu dois classifier la relation entre cette organisation et un contact en analysant les informations disponibles.

IMPORTANT:
- Analyse le contexte des echanges pour determiner la nature de la relation
- Analyse le TON des emails : formel vs amical, collaboratif vs contentieux
- Retourne UNIQUEMENT du JSON valide, sans commentaire ni markdown`;
}

// Keep a default for backward compat
const SYSTEM_PROMPT = buildSystemPrompt();

function buildClassificationPrompt(
  profile: ContactProfile,
  stats: ContactStats,
  emailSamples: EmailSample[],
  fewShotExamples: string
): string {
  const typesDescription = Object.entries(RELATIONSHIP_TYPES)
    .map(([type, desc]) => `- "${type}": ${desc}`)
    .join("\n");

  const emailsText =
    emailSamples.length > 0
      ? emailSamples
          .map(
            (e, i) =>
              `[${i + 1}] ${e.date} | ${e.direction === "sent" ? "ENVOYE" : "RECU"} | Sujet: ${e.subject}\n    Extrait: ${e.preview}`
          )
          .join("\n\n")
      : "(Pas d'echantillon disponible)";

  return `=== INFORMATIONS DU CONTACT ===
Nom: ${profile.fullName || "Inconnu"}
Email: ${profile.email}
Entreprise: ${profile.company || "Non renseignee"}
Poste: ${profile.jobTitle || "Non renseigne"}

=== STATISTIQUES ===
Total emails echanges: ${stats.totalEmails}
Emails envoyes par nous: ${stats.emailsSent}
Emails recus: ${stats.emailsReceived}
Premier contact: ${stats.firstInteraction || "N/A"}
Dernier contact: ${stats.lastInteraction || "N/A"}

=== ECHANTILLON D'EMAILS (${emailSamples.length} sur ${stats.totalEmails}) ===

${emailsText}

${fewShotExamples ? `=== EXEMPLES DE CLASSIFICATIONS CORRIGEES PAR L'HUMAIN ===\n${fewShotExamples}\n` : ""}

=== TYPES DE RELATION POSSIBLES ===
${typesDescription}

=== INDICES IMPORTANTS ===

Pour ADVERSAIRE (critique !) :
- Mentions de "votre client", "la partie adverse", "en defense de"
- Ton formel/contentieux, mise en demeure, sommation
- References a des procedures, audiences, conclusions adverses

Pour CLIENT :
- "Votre dossier", "notre affaire", "votre situation"
- Demandes de conseils, questions sur la procedure
- Echanges sur des rendez-vous, honoraires, conventions

Pour PARTENAIRE :
- "Cher confrere", "collaboration", "recommandation"
- Echanges equilibres (autant envoye que recu)

=== TA REPONSE (JSON uniquement) ===

{
  "relationship_type": "TYPE",
  "confidence": 0.0-1.0,
  "reasoning": "Explication en 1-2 phrases",
  "tags": ["tag1", "tag2"],
  "signals": ["signal detecte 1", "signal detecte 2"],
  "is_adverse": false
}`;
}

function buildLitePrompt(profile: ContactProfile): string {
  return `Classifie ce contact pour un cabinet d'avocats. Peu d'informations disponibles.

Nom: ${profile.fullName || "Inconnu"}
Email: ${profile.email}
Entreprise: ${profile.company || "Non renseignee"}
Poste: ${profile.jobTitle || "Non renseigne"}

Types possibles: CLIENT, ANCIEN_CLIENT, PROSPECT, PARTENAIRE, ADVERSAIRE, INSTITUTIONNEL, FOURNISSEUR, AUTRE

Reponds en JSON:
{
  "relationship_type": "TYPE",
  "confidence": 0.0-1.0,
  "reasoning": "courte explication",
  "tags": [],
  "signals": [],
  "is_adverse": false
}`;
}

function parseClassificationResult(text: string): ClassificationResult {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error("Failed to parse classification JSON from AI response");
  }

  const parsed = JSON.parse(jsonMatch[0]);

  const validTypes = Object.keys(RELATIONSHIP_TYPES);
  const type = (parsed.relationship_type || "AUTRE").toUpperCase();

  return {
    relationshipType: (validTypes.includes(type) ? type : "AUTRE") as RelationshipType,
    confidence: Math.min(Math.max(parsed.confidence || 0.5, 0), 1),
    reasoning: parsed.reasoning || "",
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
    signals: Array.isArray(parsed.signals) ? parsed.signals : [],
    isAdverse: parsed.is_adverse === true,
  };
}

/**
 * Rule-based classification for obvious cases — zero tokens consumed.
 * Returns null if no rule matches (needs AI).
 */
export function classifyWithRules(
  profile: ContactProfile,
  stats: ContactStats
): ClassificationResult | null {
  const email = profile.email.toLowerCase();
  const domain = email.split("@")[1] || "";

  // ─── INSTITUTIONNEL: tribunal, greffe, justice.fr ───
  for (const pattern of INSTITUTIONAL_DOMAINS) {
    if (pattern.test(domain)) {
      return {
        relationshipType: "INSTITUTIONNEL",
        confidence: 0.9,
        reasoning: `Domaine institutionnel detecte: ${domain}`,
        tags: ["institution", "justice"],
        signals: [`Domaine: ${domain}`],
        isAdverse: false,
      };
    }
  }
  for (const pattern of INSTITUTIONAL_EMAILS) {
    if (pattern.test(email)) {
      return {
        relationshipType: "INSTITUTIONNEL",
        confidence: 0.85,
        reasoning: `Adresse email institutionnelle: ${email}`,
        tags: ["institution"],
        signals: [`Email: ${email}`],
        isAdverse: false,
      };
    }
  }

  // ─── FOURNISSEUR: editeurs juridiques, SaaS connus ───
  for (const pattern of SUPPLIER_DOMAINS) {
    if (pattern.test(domain)) {
      return {
        relationshipType: "FOURNISSEUR",
        confidence: 0.85,
        reasoning: `Fournisseur/editeur connu: ${domain}`,
        tags: ["fournisseur", "editeur"],
        signals: [`Domaine: ${domain}`],
        isAdverse: false,
      };
    }
  }

  // ─── AUTRE: contacts fantomes — 0 emails, aucune info utile ───
  if (
    stats.totalEmails === 0 &&
    !profile.fullName &&
    !profile.company &&
    !profile.jobTitle
  ) {
    return {
      relationshipType: "AUTRE",
      confidence: 0.3,
      reasoning: "Contact sans information ni echange — classification impossible",
      tags: [],
      signals: [],
      isAdverse: false,
    };
  }

  return null; // No rule matched — needs AI
}

/**
 * Full classification with Claude Sonnet — for contacts with 5+ emails
 */
export async function classifyWithClaude(
  profile: ContactProfile,
  stats: ContactStats,
  emailSamples: EmailSample[],
  mailboxId: string,
  businessContext?: string
): Promise<ClassificationResult> {
  const fewShotExamples = await getFewShotExamples(mailboxId, 5);

  // Cap at 10 samples with 200-char previews to limit token usage
  const trimmedSamples = emailSamples.slice(0, 10).map((s) => ({
    ...s,
    preview: s.preview.slice(0, 200),
  }));

  const prompt = buildClassificationPrompt(
    profile,
    stats,
    trimmedSamples,
    fewShotExamples
  );

  const response = await getAnthropic().messages.create({
    model: "claude-sonnet-4-5-20250929",
    max_tokens: 500,
    temperature: 0.1,
    system: buildSystemPrompt(businessContext),
    messages: [{ role: "user", content: prompt }],
  });

  const content = response.content[0];
  const text = content.type === "text" ? content.text : "";
  return parseClassificationResult(text);
}

/**
 * Lite classification with GPT-4o-mini — for contacts with 1-4 emails
 */
export async function classifyWithGPTMini(
  profile: ContactProfile,
  businessContext?: string
): Promise<ClassificationResult> {
  const prompt = buildLitePrompt(profile);

  const response = await getOpenAI().chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      { role: "system", content: buildSystemPrompt(businessContext) },
      { role: "user", content: prompt },
    ],
    temperature: 0.1,
    max_tokens: 400,
    response_format: { type: "json_object" },
  });

  const text = response.choices[0].message.content || "{}";
  return parseClassificationResult(text);
}

/**
 * Route to the cheapest sufficient model:
 *   1. Rules (0 tokens) — obvious institutional, supplier, ghost contacts
 *   2. GPT-4o-mini (~$0.15/M) — 1-4 emails or low-info contacts
 *   3. Claude Sonnet (~$3/M) — 5+ emails, full contextual analysis
 *
 * Returns { result, method } so caller can track token savings.
 */
export type ClassificationMethod = "rules" | "gpt-mini" | "claude-sonnet";

export async function classifyContact(
  profile: ContactProfile,
  stats: ContactStats,
  emailSamples: EmailSample[],
  mailboxId: string,
  businessContext?: string
): Promise<ClassificationResult & { method: ClassificationMethod }> {
  // Tier 1: Rule-based (zero tokens)
  const rulesResult = classifyWithRules(profile, stats);
  if (rulesResult) {
    return { ...rulesResult, method: "rules" };
  }

  // Tier 2: GPT-4o-mini for sparse contacts (1-4 emails)
  if (stats.totalEmails < 5) {
    const result = await classifyWithGPTMini(profile, businessContext);
    return { ...result, method: "gpt-mini" };
  }

  // Tier 3: Claude Sonnet for rich contacts (5+ emails)
  const result = await classifyWithClaude(profile, stats, emailSamples, mailboxId, businessContext);
  return { ...result, method: "claude-sonnet" };
}

/**
 * Batch classify contacts with rate limiting
 */
export async function batchClassify(
  contacts: {
    profile: ContactProfile;
    stats: ContactStats;
    emailSamples: EmailSample[];
  }[],
  mailboxId: string,
  options: { batchSize?: number; delayMs?: number } = {}
): Promise<Map<string, ClassificationResult>> {
  const { batchSize = 5, delayMs = 300 } = options;
  const results = new Map<string, ClassificationResult>();

  for (let i = 0; i < contacts.length; i += batchSize) {
    const batch = contacts.slice(i, i + batchSize);

    const batchResults = await Promise.all(
      batch.map(async ({ profile, stats, emailSamples }) => {
        try {
          const result = await classifyContact(
            profile,
            stats,
            emailSamples,
            mailboxId
          );
          return { email: profile.email, result };
        } catch (error) {
          console.error(
            `Classification error for ${profile.email}:`,
            error
          );
          return {
            email: profile.email,
            result: {
              relationshipType: "AUTRE" as RelationshipType,
              confidence: 0,
              reasoning: "Classification failed",
              tags: [],
              signals: [],
              isAdverse: false,
            },
          };
        }
      })
    );

    for (const { email, result } of batchResults) {
      results.set(email, result);
    }

    // Rate limiting between batches
    if (i + batchSize < contacts.length) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  return results;
}

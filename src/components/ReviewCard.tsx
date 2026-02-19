"use client";

import { useState, useEffect, useCallback } from "react";

const TYPES = [
  { key: "1", value: "CLIENT", label: "Client", color: "bg-blue-50 text-blue-700 border-blue-200" },
  { key: "2", value: "ANCIEN_CLIENT", label: "Ancien client", color: "bg-gray-50 text-gray-600 border-gray-200" },
  { key: "3", value: "PROSPECT", label: "Prospect", color: "bg-green-50 text-green-700 border-green-200" },
  { key: "4", value: "PARTENAIRE", label: "Partenaire", color: "bg-purple-50 text-purple-700 border-purple-200" },
  { key: "5", value: "ADVERSAIRE", label: "Adversaire", color: "bg-red-50 text-red-700 border-red-200" },
  { key: "6", value: "INSTITUTIONNEL", label: "Institutionnel", color: "bg-amber-50 text-amber-700 border-amber-200" },
  { key: "7", value: "FOURNISSEUR", label: "Fournisseur", color: "bg-orange-50 text-orange-700 border-orange-200" },
  { key: "8", value: "AUTRE", label: "Autre", color: "bg-gray-50 text-gray-500 border-gray-200" },
] as const;

interface ReviewContact {
  id: string;
  contactId: string;
  emailAddress: string;
  fullName: string | null;
  company: string | null;
  jobTitle: string | null;
  relationshipType: string;
  aiConfidence: number;
  aiReasoning: string | null;
  aiTags: string[];
  isAdverse: boolean;
  totalEmails: number;
  emailsSent: number;
  emailsReceived: number;
  recentSubjects: string[];
}

export default function ReviewCard({ mailboxId }: { mailboxId: string }) {
  const [contact, setContact] = useState<ReviewContact | null>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState("");
  const [total, setTotal] = useState(0);
  const [reviewed, setReviewed] = useState(0);
  const [history, setHistory] = useState<ReviewContact[]>([]);
  const [animatingOut, setAnimatingOut] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const fetchNext = useCallback(async () => {
    setLoading(true);
    setNote("");
    try {
      const res = await fetch(`/api/contacts/${mailboxId}/review`);
      const data = await res.json();
      setContact(data.contact || null);
      setTotal(data.remaining || 0);
      setReviewed(data.reviewed || 0);
    } catch {
      setContact(null);
    }
    setLoading(false);
  }, [mailboxId]);

  useEffect(() => {
    fetchNext();
  }, [fetchNext]);

  const submit = useCallback(
    async (action: "confirm" | "correct" | "skip", correctedType?: string) => {
      if (!contact) return;

      setAnimatingOut(true);

      if (action !== "skip") {
        await fetch(`/api/contacts/${mailboxId}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contactId: contact.contactId,
            action,
            correctedType: correctedType || contact.relationshipType,
            note: note || undefined,
          }),
        });
      }

      setTimeout(() => {
        setHistory((prev) => [contact, ...prev]);
        setAnimatingOut(false);
        fetchNext();
      }, 200);
    },
    [contact, mailboxId, note, fetchNext]
  );

  const goBack = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[0];
    setHistory((h) => h.slice(1));
    setContact(prev);
    setNote("");
  }, [history]);

  // Keyboard shortcuts
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (!contact) return;

      const key = e.key.toUpperCase();

      // Enter = confirm AI suggestion
      if (e.key === "Enter") {
        submit("confirm");
        return;
      }

      // 1-8 = correct to specific type
      const typeMatch = TYPES.find((t) => t.key === key);
      if (typeMatch) {
        submit("correct", typeMatch.value);
        return;
      }

      if (key === "S") {
        submit("skip");
        return;
      }
      if (key === "Z") {
        goBack();
        return;
      }
    }

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [contact, submit, goBack]);

  const progressPercent =
    total + reviewed > 0 ? Math.round((reviewed / (total + reviewed)) * 100) : 0;

  // Empty state
  if (!loading && !contact && total === 0) {
    const allDone = reviewed > 0;
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
        <div className={`h-20 w-20 rounded-full flex items-center justify-center mb-6 ${allDone ? "bg-green-50" : "bg-amber-50"}`}>
          <span className="text-3xl">{allDone ? "\u2713" : "!"}</span>
        </div>
        <h2 className="text-xl font-bold text-[#1a1a1a] mb-2">
          {allDone
            ? "Toutes les reviews sont terminees !"
            : "Aucune classification a reviewer"}
        </h2>
        <p className="text-sm text-[#666] mb-1">
          {allDone
            ? `${reviewed} contacts revus au total`
            : "Lance d'abord la classification depuis le dashboard, puis reviens ici pour confirmer ou corriger les resultats."}
        </p>
        <a
          href={`/dashboard/${mailboxId}`}
          className="mt-4 px-4 py-2 bg-[#1a1a1a] text-white rounded-lg text-sm font-medium hover:bg-[#333] transition-colors"
        >
          {allDone ? "Voir le dashboard" : "Retour au dashboard"}
        </a>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Header */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h1 className="text-2xl font-bold text-[#1a1a1a]">Review Contacts</h1>
            <p className="text-sm text-[#666] mt-0.5">
              Confirme ou corrige la classification IA
            </p>
          </div>
          <button
            onClick={() => setShowShortcuts(!showShortcuts)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#999] hover:text-[#666] rounded-lg hover:bg-[#f5f5f5] transition-colors"
          >
            Raccourcis
          </button>
        </div>

        {/* Progress */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-2 bg-[#f0f0f0] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1a1a1a] rounded-full transition-all duration-500 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="text-xs font-medium text-[#666] tabular-nums whitespace-nowrap">
            {reviewed} revus &middot; {total} restants
          </span>
        </div>
      </div>

      {/* Shortcuts overlay */}
      {showShortcuts && (
        <div className="bg-[#1a1a1a] text-white rounded-xl p-4 text-xs space-y-2">
          <div className="flex justify-between">
            <span className="text-[#999]">Confirmer</span>
            <kbd className="px-1.5 py-0.5 bg-[#333] rounded font-mono">Enter</kbd>
          </div>
          <div className="flex justify-between">
            <span className="text-[#999]">Corriger type</span>
            <span>
              <kbd className="px-1.5 py-0.5 bg-[#333] rounded font-mono">1</kbd>
              -
              <kbd className="px-1.5 py-0.5 bg-[#333] rounded font-mono">8</kbd>
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#999]">Actions</span>
            <span>
              <kbd className="px-1.5 py-0.5 bg-[#333] rounded font-mono">S</kbd>
              {" Skip "}
              <kbd className="px-1.5 py-0.5 bg-[#333] rounded font-mono">Z</kbd>
              {" Retour"}
            </span>
          </div>
        </div>
      )}

      {/* Contact card */}
      {loading ? (
        <div className="bg-white rounded-xl border border-[#e5e5e5] p-8">
          <div className="animate-pulse space-y-3">
            <div className="h-4 bg-[#f0f0f0] rounded w-1/4" />
            <div className="h-5 bg-[#f0f0f0] rounded w-3/4" />
            <div className="h-3 bg-[#f0f0f0] rounded w-full" />
            <div className="h-3 bg-[#f0f0f0] rounded w-2/3" />
          </div>
        </div>
      ) : contact ? (
        <div
          className={`bg-white rounded-xl border border-[#e5e5e5] overflow-hidden transition-all duration-200 ${
            animatingOut
              ? "opacity-0 translate-x-8 scale-[0.98]"
              : "opacity-100 translate-x-0 scale-100"
          }`}
        >
          {/* Contact info */}
          <div className="px-5 pt-5 pb-3">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-lg font-semibold text-[#1a1a1a]">
                  {contact.fullName || contact.emailAddress}
                </p>
                {contact.fullName && (
                  <p className="text-xs text-[#999]">{contact.emailAddress}</p>
                )}
                {(contact.company || contact.jobTitle) && (
                  <p className="text-xs text-[#666] mt-1">
                    {[contact.jobTitle, contact.company]
                      .filter(Boolean)
                      .join(" — ")}
                  </p>
                )}
              </div>
              <div className="text-right">
                <span className="text-xs text-[#999]">
                  {contact.totalEmails} emails
                </span>
                <br />
                <span className="text-[10px] text-[#ccc]">
                  {contact.emailsSent} envoyes / {contact.emailsReceived} recus
                </span>
              </div>
            </div>
          </div>

          {/* AI classification */}
          <div className="px-5 pb-3">
            <div className="flex items-center gap-2 mb-2">
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  TYPES.find((t) => t.value === contact.relationshipType)
                    ?.color || "bg-gray-50 text-gray-500 border-gray-200"
                }`}
              >
                {contact.isAdverse && "!! "}
                {contact.relationshipType}
              </span>
              <span className="text-xs text-[#999]">
                Confiance: {Math.round(contact.aiConfidence * 100)}%
              </span>
            </div>

            {contact.aiReasoning && (
              <p className="text-xs text-[#666] italic mb-2">
                &ldquo;{contact.aiReasoning}&rdquo;
              </p>
            )}

            {contact.aiTags.length > 0 && (
              <div className="flex gap-1 flex-wrap mb-2">
                {contact.aiTags.map((tag) => (
                  <span
                    key={tag}
                    className="px-1.5 py-0.5 bg-[#f5f5f5] text-[#666] rounded text-[10px]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Recent email subjects */}
          {contact.recentSubjects.length > 0 && (
            <div className="px-5 pb-3">
              <p className="text-[10px] text-[#999] uppercase tracking-wider font-semibold mb-1">
                Sujets recents
              </p>
              <div className="space-y-0.5">
                {contact.recentSubjects.slice(0, 5).map((subject, i) => (
                  <p key={i} className="text-xs text-[#666] truncate">
                    {subject}
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-[#f0f0f0]" />

          {/* Note for AI */}
          <div className="px-5 pt-3">
            <p className="text-[11px] text-[#999] mb-1.5">
              Note pour l&apos;IA (optionnel)
            </p>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex: Notaire partenaire regulier, toujours prioritaire."
              rows={2}
              className="w-full px-3 py-2 text-xs bg-[#fafafa] border border-[#e5e5e5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1a1a1a] focus:bg-white text-[#1a1a1a] placeholder:text-[#ccc] resize-none transition-colors"
            />
          </div>

          {/* Actions */}
          <div className="px-5 py-4 space-y-3">
            {/* Confirm */}
            <button
              onClick={() => submit("confirm")}
              className="w-full py-2.5 bg-[#1a1a1a] text-white rounded-xl text-sm font-medium hover:bg-[#333] transition-colors active:scale-[0.98]"
            >
              <kbd className="px-1.5 py-0.5 bg-white/20 rounded font-mono text-xs mr-2">
                Enter
              </kbd>
              Confirmer: {contact.relationshipType}
            </button>

            {/* Type correction buttons */}
            <div className="grid grid-cols-4 gap-2">
              {TYPES.map((type) => (
                <button
                  key={type.value}
                  onClick={() => submit("correct", type.value)}
                  className={`px-2 py-2 rounded-xl text-xs font-medium transition-all active:scale-95 border ${type.color} hover:opacity-80`}
                >
                  <span className="opacity-40 font-mono mr-1">
                    {type.key}
                  </span>
                  {type.label}
                </button>
              ))}
            </div>

            {/* Skip + Back */}
            <div className="flex items-center gap-3">
              {history.length > 0 && (
                <button
                  onClick={goBack}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 text-xs text-[#999] hover:text-[#666] transition-colors"
                >
                  Retour
                  <kbd className="ml-1 px-1 py-0.5 bg-[#f5f5f5] rounded text-[10px] font-mono">
                    Z
                  </kbd>
                </button>
              )}
              <button
                onClick={() => submit("skip")}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs text-[#999] hover:text-[#666] transition-colors"
              >
                Passer
                <kbd className="ml-1 px-1 py-0.5 bg-[#f5f5f5] rounded text-[10px] font-mono">
                  S
                </kbd>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

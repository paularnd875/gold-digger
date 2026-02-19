"use client";

import { useState } from "react";

export default function BusinessContextForm({
  mailboxId,
  currentContext,
}: {
  mailboxId: string;
  currentContext: string;
}) {
  const [context, setContext] = useState(currentContext);
  const [saved, setSaved] = useState(false);
  const [open, setOpen] = useState(!currentContext);

  async function handleSave() {
    const res = await fetch(`/api/contacts/${mailboxId}/context`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessContext: context }),
    });
    if (res.ok) {
      setSaved(true);
      setOpen(false);
      setTimeout(() => setSaved(false), 2000);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-[#e5e5e5] p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-[#1a1a1a]">
            Contexte metier
          </p>
          <p className="text-xs text-[#999] mt-0.5">
            {currentContext
              ? currentContext
              : "Non configure — l'IA ne saura pas quel type d'activite analyser"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {saved && (
            <span className="text-xs text-green-600">Sauvegarde !</span>
          )}
          <button
            onClick={() => setOpen(!open)}
            className="text-xs text-[#666] hover:text-[#1a1a1a] transition-colors"
          >
            {open ? "Fermer" : "Modifier"}
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-3 space-y-2">
          <textarea
            value={context}
            onChange={(e) => setContext(e.target.value)}
            placeholder="Ex: Cabinet d'avocats specialise en droit des affaires et contentieux commercial"
            className="w-full px-3 py-2 bg-[#fafafa] border border-[#e5e5e5] rounded-lg text-sm text-[#1a1a1a] placeholder:text-[#ccc] focus:outline-none focus:ring-2 focus:ring-[#1a1a1a] resize-none"
            rows={2}
          />
          <button
            onClick={handleSave}
            className="px-4 py-1.5 bg-[#1a1a1a] text-white rounded-lg text-xs font-medium hover:bg-[#333] transition-colors"
          >
            Sauvegarder
          </button>
        </div>
      )}
    </div>
  );
}

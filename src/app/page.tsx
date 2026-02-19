"use client";

import { useState } from "react";
import AdminLayout from "@/components/AdminLayout";

export default function HomePage() {
  const [provider, setProvider] = useState<"microsoft" | "google" | null>(null);
  const [period, setPeriod] = useState(30);
  const [businessContext, setBusinessContext] = useState("");

  function startOAuth() {
    if (!provider) return;
    // Store context + period in cookies before OAuth redirect — callback will read them
    document.cookie = `gd-business-context=${encodeURIComponent(businessContext)}; path=/; max-age=600`;
    document.cookie = `gd-period=${period}; path=/; max-age=600`;
    const route = provider === "microsoft" ? "/auth/microsoft" : "/auth/gmail";
    window.location.href = route;
  }

  return (
    <AdminLayout>
      <div className="max-w-lg mx-auto mt-12">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-[#1a1a1a] mb-2">
            Gold Digger
          </h1>
          <p className="text-sm text-[#666]">
            Intelligence contacts automatisee.
            <br />
            Connecte ta boite mail, on s&apos;occupe du reste.
          </p>
        </div>

        <div className="bg-white rounded-xl border border-[#e5e5e5] p-6 space-y-6">
          {/* Business context */}
          <div>
            <p className="text-xs text-[#999] uppercase tracking-wider font-semibold mb-3">
              1. Decris ton activite
            </p>
            <textarea
              value={businessContext}
              onChange={(e) => setBusinessContext(e.target.value)}
              placeholder="Ex: Cabinet d'avocats specialise en droit des affaires et contentieux commercial a Paris"
              className="w-full px-3 py-2.5 bg-[#fafafa] border border-[#e5e5e5] rounded-lg text-sm text-[#1a1a1a] placeholder:text-[#ccc] focus:outline-none focus:ring-2 focus:ring-[#1a1a1a] resize-none"
              rows={2}
            />
            <p className="text-[10px] text-[#bbb] mt-1">
              Ce contexte sera utilise par l&apos;IA pour classifier tes contacts. Plus c&apos;est precis, mieux c&apos;est.
            </p>
          </div>

          {/* Provider selection */}
          <div>
            <p className="text-xs text-[#999] uppercase tracking-wider font-semibold mb-3">
              2. Choisis ton provider
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setProvider("microsoft")}
                className={`p-4 rounded-xl border-2 transition-all ${
                  provider === "microsoft"
                    ? "border-[#1a1a1a] bg-[#fafafa]"
                    : "border-[#e5e5e5] hover:border-[#ccc]"
                }`}
              >
                <p className="text-sm font-semibold text-[#1a1a1a]">
                  Office 365
                </p>
                <p className="text-xs text-[#999] mt-0.5">
                  Microsoft Outlook
                </p>
              </button>
              <button
                onClick={() => setProvider("google")}
                className={`p-4 rounded-xl border-2 transition-all ${
                  provider === "google"
                    ? "border-[#1a1a1a] bg-[#fafafa]"
                    : "border-[#e5e5e5] hover:border-[#ccc]"
                }`}
              >
                <p className="text-sm font-semibold text-[#1a1a1a]">Gmail</p>
                <p className="text-xs text-[#999] mt-0.5">Google Workspace</p>
              </button>
            </div>
          </div>

          {/* Period selection */}
          <div>
            <p className="text-xs text-[#999] uppercase tracking-wider font-semibold mb-3">
              3. Periode d&apos;analyse
            </p>
            <div className="flex gap-2">
              {[7, 14, 30, 60, 90, 180].map((days) => (
                <button
                  key={days}
                  onClick={() => setPeriod(days)}
                  className={`flex-1 py-2 rounded-lg text-xs font-medium transition-colors ${
                    period === days
                      ? "bg-[#1a1a1a] text-white"
                      : "bg-[#f5f5f5] text-[#666] hover:bg-[#eee]"
                  }`}
                >
                  {days}j
                </button>
              ))}
            </div>
          </div>

          {/* Submit */}
          <button
            onClick={startOAuth}
            disabled={!provider || !businessContext.trim()}
            className="w-full py-3 bg-amber-500 text-white rounded-xl text-sm font-semibold hover:bg-amber-600 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            Connecter la boite mail
          </button>

          {!businessContext.trim() && (
            <p className="text-xs text-amber-600 text-center -mt-3">
              Remplis le contexte metier avant de continuer
            </p>
          )}
        </div>

        {/* Existing mailboxes */}
        <div className="mt-6 text-center">
          <a
            href="/admin"
            className="text-xs text-[#999] hover:text-[#666] underline"
          >
            Gerer les mailboxes existantes
          </a>
        </div>
      </div>
    </AdminLayout>
  );
}

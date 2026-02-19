"use client";

import { useState } from "react";

interface ContactRow {
  id: string;
  emailAddress: string;
  fullName: string | null;
  company: string | null;
  jobTitle: string | null;
  classification: {
    relationshipType: string;
    aiConfidence: number;
    aiTags: string[];
    isAdverse: boolean;
    totalEmails: number;
    reviewStatus: string;
    lastInteraction: string | null;
  } | null;
}

const TYPE_COLORS: Record<string, string> = {
  CLIENT: "bg-blue-50 text-blue-700 border-blue-200",
  ANCIEN_CLIENT: "bg-gray-50 text-gray-600 border-gray-200",
  PROSPECT: "bg-green-50 text-green-700 border-green-200",
  PARTENAIRE: "bg-purple-50 text-purple-700 border-purple-200",
  ADVERSAIRE: "bg-red-50 text-red-700 border-red-200",
  INSTITUTIONNEL: "bg-amber-50 text-amber-700 border-amber-200",
  FOURNISSEUR: "bg-orange-50 text-orange-700 border-orange-200",
  AUTRE: "bg-gray-50 text-gray-500 border-gray-200",
};

const REVIEW_BADGES: Record<string, string> = {
  pending: "bg-yellow-50 text-yellow-600",
  confirmed: "bg-green-50 text-green-600",
  corrected: "bg-blue-50 text-blue-600",
  skipped: "bg-gray-50 text-gray-500",
};

export default function ContactTable({
  contacts,
  mailboxId,
}: {
  contacts: ContactRow[];
  mailboxId: string;
}) {
  const [filter, setFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"name" | "emails" | "confidence">(
    "emails"
  );

  const filtered = contacts
    .filter((c) => {
      const search = filter.toLowerCase();
      const matchesSearch =
        !search ||
        c.emailAddress.toLowerCase().includes(search) ||
        c.fullName?.toLowerCase().includes(search) ||
        c.company?.toLowerCase().includes(search);

      const matchesType =
        typeFilter === "all" ||
        c.classification?.relationshipType === typeFilter;

      return matchesSearch && matchesType;
    })
    .sort((a, b) => {
      if (sortBy === "emails") {
        return (
          (b.classification?.totalEmails || 0) -
          (a.classification?.totalEmails || 0)
        );
      }
      if (sortBy === "confidence") {
        return (
          (b.classification?.aiConfidence || 0) -
          (a.classification?.aiConfidence || 0)
        );
      }
      return (a.fullName || a.emailAddress).localeCompare(
        b.fullName || b.emailAddress
      );
    });

  const typeCounts = contacts.reduce(
    (acc, c) => {
      const type = c.classification?.relationshipType || "AUTRE";
      acc[type] = (acc[type] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Rechercher un contact..."
          className="px-3 py-2 bg-white border border-[#e5e5e5] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1a1a1a] text-[#1a1a1a] placeholder:text-[#ccc] w-64"
        />

        <div className="flex gap-1 flex-wrap">
          <button
            onClick={() => setTypeFilter("all")}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              typeFilter === "all"
                ? "bg-[#1a1a1a] text-white"
                : "bg-[#f5f5f5] text-[#666] hover:bg-[#eee]"
            }`}
          >
            Tous ({contacts.length})
          </button>
          {Object.entries(typeCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([type, count]) => (
              <button
                key={type}
                onClick={() => setTypeFilter(type)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  typeFilter === type
                    ? "bg-[#1a1a1a] text-white"
                    : "bg-[#f5f5f5] text-[#666] hover:bg-[#eee]"
                }`}
              >
                {type} ({count})
              </button>
            ))}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-[#999]">Trier:</span>
          {(["emails", "confidence", "name"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setSortBy(s)}
              className={`px-2 py-1 rounded text-xs ${
                sortBy === s
                  ? "bg-[#1a1a1a] text-white"
                  : "text-[#999] hover:text-[#666]"
              }`}
            >
              {s === "emails" ? "Emails" : s === "confidence" ? "Confiance" : "Nom"}
            </button>
          ))}

          <a
            href={`/api/contacts/${mailboxId}/export`}
            className="ml-2 px-3 py-1.5 bg-[#f5f5f5] text-[#666] rounded-lg text-xs hover:bg-[#eee] transition-colors"
          >
            Export CSV
          </a>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-[#e5e5e5] overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#f0f0f0]">
              <th className="text-left px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                Contact
              </th>
              <th className="text-left px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                Type
              </th>
              <th className="text-left px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                Tags
              </th>
              <th className="text-center px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                Emails
              </th>
              <th className="text-center px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                Confiance
              </th>
              <th className="text-center px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                Review
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f5f5f5]">
            {filtered.map((contact) => (
              <tr key={contact.id} className="hover:bg-[#fafafa] transition-colors">
                <td className="px-4 py-3">
                  <div>
                    <p className="font-medium text-[#1a1a1a]">
                      {contact.fullName || contact.emailAddress}
                    </p>
                    {contact.fullName && (
                      <p className="text-xs text-[#999]">{contact.emailAddress}</p>
                    )}
                    {(contact.company || contact.jobTitle) && (
                      <p className="text-xs text-[#999] mt-0.5">
                        {[contact.jobTitle, contact.company]
                          .filter(Boolean)
                          .join(" — ")}
                      </p>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3">
                  {contact.classification && (
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${
                        TYPE_COLORS[contact.classification.relationshipType] ||
                        TYPE_COLORS.AUTRE
                      }`}
                    >
                      {contact.classification.isAdverse && "!! "}
                      {contact.classification.relationshipType}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-1 flex-wrap">
                    {contact.classification?.aiTags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 bg-[#f5f5f5] text-[#666] rounded text-[10px]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="text-xs tabular-nums text-[#666]">
                    {contact.classification?.totalEmails || 0}
                  </span>
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="text-xs tabular-nums text-[#666]">
                    {Math.round(
                      (contact.classification?.aiConfidence || 0) * 100
                    )}
                    %
                  </span>
                </td>
                <td className="px-4 py-3 text-center">
                  {contact.classification && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        REVIEW_BADGES[contact.classification.reviewStatus] ||
                        REVIEW_BADGES.pending
                      }`}
                    >
                      {contact.classification.reviewStatus}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {filtered.length === 0 && (
          <div className="px-4 py-12 text-center text-sm text-[#999]">
            Aucun contact trouve
          </div>
        )}
      </div>
    </div>
  );
}

export const dynamic = "force-dynamic";

import AdminLayout from "@/components/AdminLayout";
import { prisma } from "@/lib/prisma";

export default async function AdminPage() {
  const mailboxes = await prisma.mailboxConnection.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: {
        select: {
          contacts: true,
          emailMetadata: true,
          contactClassifications: true,
          classificationFeedback: true,
        },
      },
    },
  });

  const stats = {
    totalMailboxes: mailboxes.length,
    totalContacts: mailboxes.reduce((s, m) => s + m._count.contacts, 0),
    totalEmails: mailboxes.reduce((s, m) => s + m._count.emailMetadata, 0),
    totalClassifications: mailboxes.reduce(
      (s, m) => s + m._count.contactClassifications,
      0
    ),
    totalFeedback: mailboxes.reduce(
      (s, m) => s + m._count.classificationFeedback,
      0
    ),
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#1a1a1a]">Admin</h1>
          <p className="text-sm text-[#666] mt-0.5">
            Vue d&apos;ensemble de toutes les mailboxes
          </p>
        </div>

        {/* Global stats */}
        <div className="grid grid-cols-5 gap-3">
          {[
            { label: "Mailboxes", value: stats.totalMailboxes },
            { label: "Contacts", value: stats.totalContacts },
            { label: "Emails", value: stats.totalEmails },
            { label: "Classifications", value: stats.totalClassifications },
            { label: "Feedbacks", value: stats.totalFeedback },
          ].map(({ label, value }) => (
            <div
              key={label}
              className="bg-white rounded-xl border border-[#e5e5e5] p-4 text-center"
            >
              <p className="text-2xl font-bold text-[#1a1a1a] tabular-nums">
                {value}
              </p>
              <p className="text-xs text-[#999] mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        {/* Mailboxes list */}
        <div className="bg-white rounded-xl border border-[#e5e5e5] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#f0f0f0]">
                <th className="text-left px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                  Mailbox
                </th>
                <th className="text-left px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                  Provider
                </th>
                <th className="text-center px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                  Contacts
                </th>
                <th className="text-center px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                  Emails
                </th>
                <th className="text-center px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                  Status
                </th>
                <th className="text-center px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                  Dernier sync
                </th>
                <th className="text-right px-4 py-3 text-xs font-medium text-[#999] uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f5f5f5]">
              {mailboxes.map((m) => (
                <tr key={m.id} className="hover:bg-[#fafafa]">
                  <td className="px-4 py-3 font-medium text-[#1a1a1a]">
                    {m.emailAddress}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 bg-[#f5f5f5] rounded text-xs text-[#666]">
                      {m.provider}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center tabular-nums text-[#666]">
                    {m._count.contacts}
                  </td>
                  <td className="px-4 py-3 text-center tabular-nums text-[#666]">
                    {m._count.emailMetadata}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        m.status === "active"
                          ? "bg-green-50 text-green-600"
                          : m.status === "error"
                            ? "bg-red-50 text-red-600"
                            : "bg-gray-50 text-gray-500"
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center text-xs text-[#999]">
                    {m.lastSync
                      ? new Date(m.lastSync).toLocaleDateString("fr-FR")
                      : "Jamais"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex gap-2 justify-end">
                      <a
                        href={`/dashboard/${m.id}`}
                        className="px-2.5 py-1 bg-[#f5f5f5] rounded-lg text-xs text-[#666] hover:bg-[#eee] transition-colors"
                      >
                        Dashboard
                      </a>
                      <a
                        href={`/review/${m.id}`}
                        className="px-2.5 py-1 bg-amber-50 rounded-lg text-xs text-amber-600 hover:bg-amber-100 transition-colors"
                      >
                        Review
                      </a>
                      <a
                        href={`/process/${m.id}`}
                        className="px-2.5 py-1 bg-[#1a1a1a] rounded-lg text-xs text-white hover:bg-[#333] transition-colors"
                      >
                        Re-sync
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {mailboxes.length === 0 && (
            <div className="px-4 py-12 text-center text-sm text-[#999]">
              Aucune mailbox connectee.{" "}
              <a href="/" className="text-[#1a1a1a] underline">
                Connecter une boite mail
              </a>
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

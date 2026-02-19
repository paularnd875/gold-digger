"use client";

import { use } from "react";
import AdminLayout from "@/components/AdminLayout";
import ProcessingLog from "@/components/ProcessingLog";

export default function ProcessPage({
  params,
}: {
  params: Promise<{ mailboxId: string }>;
}) {
  const { mailboxId } = use(params);

  return (
    <AdminLayout>
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[#1a1a1a]">Traitement</h1>
          <p className="text-sm text-[#666] mt-0.5">
            Extraction et classification des contacts en cours...
          </p>
        </div>

        <ProcessingLog mailboxId={mailboxId} />
      </div>
    </AdminLayout>
  );
}

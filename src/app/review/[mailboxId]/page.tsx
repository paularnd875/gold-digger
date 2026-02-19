"use client";

import { use } from "react";
import AdminLayout from "@/components/AdminLayout";
import ReviewCard from "@/components/ReviewCard";

export default function ReviewPage({
  params,
}: {
  params: Promise<{ mailboxId: string }>;
}) {
  const { mailboxId } = use(params);

  return (
    <AdminLayout>
      <ReviewCard mailboxId={mailboxId} />
    </AdminLayout>
  );
}

"use client";

import { useState } from "react";

export default function ClassifyButton({
  mailboxId,
  unclassifiedCount,
  totalCount,
}: {
  mailboxId: string;
  unclassifiedCount: number;
  totalCount: number;
}) {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");

  async function handleClassify(force: boolean) {
    if (running) return;
    setRunning(true);
    setStatus("Demarrage...");

    try {
      const url = force
        ? `/api/classify/${mailboxId}?force=true`
        : `/api/classify/${mailboxId}`;
      const response = await fetch(url);
      const reader = response.body?.getReader();
      if (!reader) throw new Error("No stream");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const event = JSON.parse(line.slice(6));
              setStatus(event.message);
              if (event.step === "complete" || event.step === "done") {
                setStatus("Termine ! Rechargement...");
                // Small delay so user sees the message, then hard reload
                await new Promise((r) => setTimeout(r, 1000));
                window.location.href = window.location.href;
                return;
              }
            } catch {
              // ignore parse errors
            }
          }
        }
      }
    } catch (error) {
      setStatus(`Erreur: ${error instanceof Error ? error.message : "Unknown"}`);
    } finally {
      setRunning(false);
    }
  }

  const allClassified = unclassifiedCount === 0;

  return (
    <div className="flex items-center gap-2">
      {status && (
        <span className="text-xs text-[#999] max-w-[300px] truncate">
          {status}
        </span>
      )}
      {allClassified ? (
        <button
          onClick={() => handleClassify(true)}
          disabled={running}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            running
              ? "bg-purple-100 text-purple-400 cursor-wait"
              : "bg-purple-100 text-purple-600 hover:bg-purple-200"
          }`}
        >
          {running ? "Classification..." : `Re-classifier (${totalCount})`}
        </button>
      ) : (
        <button
          onClick={() => handleClassify(false)}
          disabled={running}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            running
              ? "bg-purple-100 text-purple-400 cursor-wait"
              : "bg-purple-600 text-white hover:bg-purple-700"
          }`}
        >
          {running ? "Classification..." : `Classifier (${unclassifiedCount})`}
        </button>
      )}
    </div>
  );
}

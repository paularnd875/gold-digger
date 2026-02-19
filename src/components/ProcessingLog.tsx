"use client";

import { useState, useEffect, useRef } from "react";

interface ProgressEvent {
  step: string;
  message: string;
  progress?: number;
  total?: number;
  current?: number;
}

export default function ProcessingLog({ mailboxId }: { mailboxId: string }) {
  const [events, setEvents] = useState<ProgressEvent[]>([]);
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">(
    "idle"
  );
  const [progress, setProgress] = useState(0);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setStatus("running");

    const eventSource = new EventSource(`/api/process/${mailboxId}`);

    eventSource.onmessage = (event) => {
      const data: ProgressEvent = JSON.parse(event.data);
      setEvents((prev) => [...prev, data]);

      if (data.progress !== undefined) setProgress(data.progress);

      if (data.step === "complete" || data.step === "done") {
        setStatus("done");
        eventSource.close();
      }
      if (data.step === "error") {
        setStatus("error");
        eventSource.close();
      }
    };

    eventSource.onerror = () => {
      setStatus("error");
      eventSource.close();
    };

    return () => eventSource.close();
  }, [mailboxId]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [events]);

  const stepIcons: Record<string, string> = {
    init: "...",
    fetch: ">>>",
    preprocess: "---",
    signatures: "***",
    classify: "###",
    finalize: "===",
    complete: "[OK]",
    done: "[OK]",
    error: "[!!]",
  };

  return (
    <div className="space-y-4">
      {/* Progress bar */}
      <div className="flex items-center gap-3">
        <div className="flex-1 h-2 bg-[#f0f0f0] rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ease-out ${
              status === "error" ? "bg-red-500" : status === "done" ? "bg-green-500" : "bg-[#1a1a1a]"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <span className="text-xs font-medium text-[#666] tabular-nums whitespace-nowrap">
          {progress}%
        </span>
      </div>

      {/* Status badge */}
      <div className="flex items-center gap-2">
        {status === "running" && (
          <span className="flex items-center gap-1.5 text-xs text-amber-600">
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
            Traitement en cours...
          </span>
        )}
        {status === "done" && (
          <span className="flex items-center gap-1.5 text-xs text-green-600">
            <span className="h-2 w-2 rounded-full bg-green-500" />
            Termine !
          </span>
        )}
        {status === "error" && (
          <span className="flex items-center gap-1.5 text-xs text-red-600">
            <span className="h-2 w-2 rounded-full bg-red-500" />
            Erreur
          </span>
        )}
      </div>

      {/* Log output */}
      <div
        ref={logRef}
        className="bg-[#1a1a1a] rounded-xl p-4 h-96 overflow-y-auto font-mono text-xs"
      >
        {events.map((event, i) => (
          <div key={i} className="flex gap-2 mb-1">
            <span className="text-amber-400 shrink-0">
              {stepIcons[event.step] || "   "}
            </span>
            <span
              className={
                event.step === "error"
                  ? "text-red-400"
                  : event.step === "complete" || event.step === "done"
                    ? "text-green-400"
                    : "text-[#ccc]"
              }
            >
              {event.message}
            </span>
          </div>
        ))}
        {status === "running" && (
          <div className="flex gap-2 mt-1">
            <span className="text-amber-400 animate-pulse">{">>>"}</span>
            <span className="text-[#666]">En attente...</span>
          </div>
        )}
      </div>

      {/* Actions */}
      {status === "done" && (
        <div className="flex gap-3">
          <a
            href={`/dashboard/${mailboxId}`}
            className="flex-1 py-2.5 bg-[#1a1a1a] text-white rounded-lg text-sm font-medium text-center hover:bg-[#333] transition-colors"
          >
            Voir les contacts
          </a>
          <a
            href={`/review/${mailboxId}`}
            className="flex-1 py-2.5 bg-amber-500 text-white rounded-lg text-sm font-medium text-center hover:bg-amber-600 transition-colors"
          >
            Review contacts
          </a>
        </div>
      )}
    </div>
  );
}

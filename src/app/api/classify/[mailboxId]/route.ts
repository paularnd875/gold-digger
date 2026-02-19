import { NextRequest } from "next/server";
import { classifyMailboxContacts } from "@/lib/processors/classification-processor";
import type { ProgressEvent } from "@/lib/processors/mailbox-processor";

export const maxDuration = 300;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ mailboxId: string }> }
) {
  const { mailboxId } = await params;
  const force = request.nextUrl.searchParams.get("force") === "true";

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      function sendEvent(event: ProgressEvent) {
        const data = JSON.stringify(event);
        controller.enqueue(encoder.encode(`data: ${data}\n\n`));
      }

      try {
        const result = await classifyMailboxContacts(mailboxId, sendEvent, force);
        sendEvent({
          step: "complete",
          message: `Classification terminee: ${result.classified} classifies, ${result.skipped} stables.`,
          progress: 100,
        });
      } catch (error) {
        sendEvent({
          step: "error",
          message: error instanceof Error ? error.message : "Unknown error",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}

import { NextRequest } from "next/server";
import { syncMailbox, type ProgressEvent } from "@/lib/processors/mailbox-processor";

export const maxDuration = 300; // 5 minutes for Railway/Vercel

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ mailboxId: string }> }
) {
  const { mailboxId } = await params;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      function sendEvent(event: ProgressEvent) {
        const data = JSON.stringify(event);
        controller.enqueue(encoder.encode(`data: ${data}\n\n`));
      }

      try {
        const result = await syncMailbox(mailboxId, sendEvent);
        sendEvent({
          step: "complete",
          message: `Sync terminee: ${result.contactsExtracted} contacts, ${result.emailsFetched} emails. Rendez-vous sur le dashboard pour classifier.`,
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

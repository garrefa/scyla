// Live updates: sends every card on connect and again each time a card file changes.
import fs from "node:fs";
import { cardsDir, readCards } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const enc = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    start(c) {
      const push = (s: string) => {
        try {
          c.enqueue(enc.encode(s));
        } catch {
          stop();
        }
      };
      const send = () => push(`data: ${JSON.stringify(readCards())}\n\n`);
      fs.mkdirSync(cardsDir(), { recursive: true });
      let timer: NodeJS.Timeout | undefined;
      // the CLI writes a .tmp file and renames it; wait for the burst to settle, then send once
      const watcher = fs.watch(cardsDir(), () => {
        clearTimeout(timer);
        timer = setTimeout(send, 150);
      });
      const beat = setInterval(() => push(": ping\n\n"), 25_000);
      stop = () => {
        watcher.close();
        clearInterval(beat);
        clearTimeout(timer);
        try {
          c.close();
        } catch {}
      };
      req.signal.addEventListener("abort", stop);
      send();
    },
    cancel() {
      stop();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

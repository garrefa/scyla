import { validLayout } from "../../../lib/layout";
import { MAX_BODY, keyOk, readLayout, saveLayout } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// open to read, so a device without the key shows the same row
export function GET() {
  return json(200, { items: validLayout(readLayout()) });
}

export async function POST(req: Request) {
  if (!keyOk(req.headers.get("x-dashboard-key"))) return json(403, { error: "wrong key" });
  const text = await req.text();
  if (text.length > MAX_BODY) return json(413, { error: "too big" });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { error: "not JSON" });
  }
  const items = validLayout((body as { items?: unknown })?.items);
  if (!items) return json(400, { error: "not a layout" });
  saveLayout(items);
  return json(200, { items });
}

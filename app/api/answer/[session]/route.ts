import { MAX_BODY, NAME, cardExists, keyOk, readCapped, saveAnswer } from "../../../../lib/store";

export const runtime = "nodejs";

const json = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request, { params }: { params: Promise<{ session: string }> }) {
  const { session } = await params;
  if (!NAME.test(session) || !cardExists(session)) return json(404, { error: "no such session" });
  if (!keyOk(req.headers.get("x-dashboard-key"))) return json(403, { error: "wrong key" });
  const text = await readCapped(req, MAX_BODY);
  if (text === null) return json(413, { error: "too large" });
  if (!text.trim()) return json(400, { error: "empty" });
  saveAnswer(session, text.trim());
  return json(200, { ok: true });
}

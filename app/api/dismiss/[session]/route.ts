import { NAME, cardExists, dismiss, keyOk } from "../../../../lib/store";

export const runtime = "nodejs";

const json = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request, { params }: { params: Promise<{ session: string }> }) {
  const { session } = await params;
  if (!NAME.test(session) || !cardExists(session)) return json(404, { error: "no such session" });
  if (!keyOk(req.headers.get("x-dashboard-key"))) return json(403, { error: "wrong key" });
  if (!dismiss(session)) return json(409, { error: "only done or ready cards can be dismissed" });
  return json(200, { ok: true });
}

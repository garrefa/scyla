import { sessionProcs } from "../../../../lib/procs";
import { NAME, keyOk, readCards } from "../../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// what the card's session is running now; command lines are private, so the key is needed
export async function GET(req: Request, { params }: { params: Promise<{ session: string }> }) {
  const { session } = await params;
  if (!keyOk(req.headers.get("x-dashboard-key"))) return json(403, { error: "wrong key" });
  const card = NAME.test(session) ? readCards().find((c) => c.session === session) : undefined;
  if (!card) return json(404, { error: "no such session" });
  try {
    return json(200, { procs: (card.app?.id && (await sessionProcs(card.app.id))) || [] });
  } catch (e) {
    console.error(`procs ${session}: ${e instanceof Error ? e.message : e}`);
    return json(500, { error: "could not read the processes" });
  }
}

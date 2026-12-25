import { recentSessions } from "../../../lib/sessions";
import { keyOk } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Claude and Codex sessions active in the last 7 days, archived ones left out; titles are private, so the key is needed
export async function GET(req: Request) {
  if (!keyOk(req.headers.get("x-dashboard-key"))) return Response.json({ error: "wrong key" }, { status: 403 });
  return Response.json({ sessions: recentSessions() }, { headers: { "Cache-Control": "no-store" } });
}

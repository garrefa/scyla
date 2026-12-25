import { machine } from "../../../lib/procs";
import { recentSessions } from "../../../lib/sessions";
import { keyOk } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// the machine widget: the 5 sessions using the most CPU, memory, disk and network, over the last minutes; titles are private, so the key is needed
export async function GET(req: Request) {
  if (!keyOk(req.headers.get("x-dashboard-key"))) return json(403, { error: "wrong key" });
  try {
    return json(200, await machine(() => new Map(recentSessions().map((x) => [x.id, x.title]))));
  } catch (e) {
    console.error(`machine: ${e instanceof Error ? e.message : e}`);
    return json(500, { error: "could not read the processes" });
  }
}

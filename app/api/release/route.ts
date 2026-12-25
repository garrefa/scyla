import { REF, REPO, active, dispatch, latest } from "../../../lib/release";
import { keyOk } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  if (!keyOk(req.headers.get("x-dashboard-key"))) return json(403, { error: "wrong key" });
  try {
    return json(200, { repo: REPO, ref: REF, ...(await latest()) });
  } catch (e) {
    return json(502, { error: `GitLab: ${(e as Error).message.slice(0, 300)}` });
  }
}

// starts a release; refused while one is queued or running (the workflow allows one per branch)
export async function POST(req: Request) {
  if (!keyOk(req.headers.get("x-dashboard-key"))) return json(403, { error: "wrong key" });
  try {
    if (active((await latest())?.run)) return json(409, { error: "a release is already running" });
    await dispatch();
    return json(202, { ok: true });
  } catch (e) {
    return json(502, { error: `GitLab: ${(e as Error).message.slice(0, 300)}` });
  }
}

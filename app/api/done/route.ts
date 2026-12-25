import { doneCount, keyOk, resetDone } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  return json(200, doneCount());
}

// resets the count to zero
export async function POST(req: Request) {
  if (!keyOk(req.headers.get("x-dashboard-key"))) return json(403, { error: "wrong key" });
  resetDone();
  return json(200, doneCount());
}

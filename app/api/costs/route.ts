import { costs } from "../../../lib/costs";
import { keyOk } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!keyOk(req.headers.get("x-dashboard-key"))) return Response.json({ error: "wrong key" }, { status: 403 });
  return Response.json({ costs: await costs(new URL(req.url).searchParams.has("fresh")) }, { headers: { "Cache-Control": "no-store" } });
}

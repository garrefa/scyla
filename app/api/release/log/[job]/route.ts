import { jobLog } from "../../../../../lib/release";
import { keyOk } from "../../../../../lib/store";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ job: string }> }) {
  const { job } = await params;
  const h = { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" };
  if (!/^\d{1,20}$/.test(job)) return new Response("no such job", { status: 404, headers: h });
  if (!keyOk(req.headers.get("x-dashboard-key"))) return new Response("wrong key", { status: 403, headers: h });
  try {
    return new Response(await jobLog(Number(job)), { headers: h });
  } catch {
    return new Response("No log for this job yet.", { status: 404, headers: h });
  }
}

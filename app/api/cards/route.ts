import { readCards } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(readCards(), { headers: { "Cache-Control": "no-store" } });
}

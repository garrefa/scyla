import { parentsOf } from "../../../lib/parents";
import { readCards } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// the page asks only while cards are grouped by parent, so Linear is never called otherwise
export async function GET() {
  return Response.json(await parentsOf(readCards().map((c) => c.issue ?? "")), { headers: { "Cache-Control": "no-store" } });
}

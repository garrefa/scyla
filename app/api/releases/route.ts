import { WORKSPACE, unreleased } from "../../../lib/release";
import { prStates } from "../../../lib/releases";
import { readCards } from "../../../lib/store";
import { stuckWork } from "../../../lib/stuck";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// the state of every PR on a card, and everything merged but not released, whether or not a card links to it
export async function GET() {
  const cards = readCards();
  const urls = cards.flatMap((c) => (c.links ?? []).map((l) => l.url));
  const [states, list, stuck] = await Promise.all([prStates(urls), unreleased(), stuckWork(cards)]);
  return Response.json({ states, workspace: WORKSPACE, unreleased: list, stuck }, { headers: { "Cache-Control": "no-store" } });
}

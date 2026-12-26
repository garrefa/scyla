import { WORKSPACE, unreleased } from "../../../lib/release";
import { prStates } from "../../../lib/releases";
import { flowDb } from "../../../lib/flowdb";
import { sessionInfo } from "../../../lib/sessioninfo";
import { readCards } from "../../../lib/store";
import { stuckWork } from "../../../lib/stuck";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// the state of every PR on a card, everything merged but not released (whether or not a card links to it), and what each card's session is doing
export async function GET() {
  const cards = readCards();
  const urls = cards.flatMap((c) => (c.links ?? []).map((l) => l.url));
  const [states, list, stuck] = await Promise.all([prStates(urls), unreleased(), stuckWork(cards)]);
  let db = null;
  try {
    db = flowDb();
  } catch {} // no Flow database: no PR counts from session logs
  return Response.json({ states, workspace: WORKSPACE, unreleased: list, stuck, info: sessionInfo(cards, db, undefined, undefined, undefined, states) }, { headers: { "Cache-Control": "no-store" } });
}

import { averages, blockedView, issueList, issueView, load, queueView } from "../../../lib/flow";
import { flowDb, iso } from "../../../lib/flowdb";
import { sync, syncState } from "../../../lib/flowsync";
import { dismissedDir, readCards } from "../../../lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const SIZES = ["all", "simple", "medium", "complex"];

/** A date from the page (2026-12-23 or a full time) as the database writes it; null when it isn't one. */
const time = (v: string | null) => (v && !Number.isNaN(Date.parse(v)) ? iso(v) : null);

// answers from the database at once; GitLab and the session logs are read in the background, at most every 2 minutes
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, db = flowDb();
  void sync(db);
  const view = q.get("view") ?? "queue", state = syncState(db);
  if (view === "queue") return json(200, { state, ...queueView(load(db), db) });
  if (view === "issues") return json(200, { state, issues: issueList(load(db)) });
  if (view === "issue") {
    const issue = issueView(load(db), db, q.get("id") ?? "", [...readCards(), ...readCards(dismissedDir())]);
    return issue ? json(200, { state, issue }) : json(404, { error: "Nothing is recorded for this issue yet." });
  }
  const from = time(q.get("from")), to = time(q.get("to")), size = q.get("size") ?? "all";
  if (!from || !to || from >= to || Date.parse(to) - Date.parse(from) > 1100 * 864e5) return json(400, { error: "Choose a first day before the last day, at most 3 years apart." });
  if (view === "averages" && SIZES.includes(size)) return json(200, { state, ...averages(load(db), from, to, size) });
  if (view === "blocked") return json(200, { state, ...blockedView(db, from, to) });
  return json(404, { error: "unknown view" });
}

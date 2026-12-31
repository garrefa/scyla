// The Linear parent of each card's issue, and the order of a column when its cards are grouped by parent.
import type { Card } from "./store";

export type Parent = { issue: string; title: string };
export type Parents = Record<string, Parent>; // sub-issue code -> its parent

/** One line of a column: a card, or a heading for a parent that has no card in this column. */
export type Row = { depth: number; card?: Card; parent?: Parent };

/** Each parent's cards with its sub-issues' cards under them. `cards` is in display order, and a group stands where its first card was. */
export function groupCards(cards: Card[], parents: Parents): Row[] {
  const byIssue = new Map<string, Card[]>();
  for (const c of cards) {
    const k = c.issue || `card:${c.session}`; // a card without an issue stands alone
    byIssue.set(k, [...(byIssue.get(k) ?? []), c]);
  }
  const top = (issue: string) => {
    const seen = new Set<string>();
    for (;;) {
      seen.add(issue);
      const up = byIssue.has(issue) ? parents[issue]?.issue : undefined;
      if (!up || seen.has(up)) return issue; // answers cached at different times can form a loop
      issue = up;
    }
  };
  const rows: Row[] = [];
  const done = new Set<string>();
  const add = (issue: string, depth: number) => {
    if (done.has(issue)) return;
    done.add(issue);
    const subs = [...byIssue.keys()].filter((k) => parents[k]?.issue === issue);
    const own = byIssue.get(issue);
    if (own) rows.push(...own.map((card) => ({ depth, card })));
    else rows.push({ depth, parent: parents[subs[0]] });
    for (const s of subs) add(s, depth + 1);
  };
  for (const k of byIssue.keys()) add(top(k), 0);
  return rows;
}

const CODE = /^[A-Z][A-Z0-9]*-\d+$/;
const FRESH = 5 * 60_000;
const cache = new Map<string, { parent: Parent | null; at: number }>();
// shortcut: one page of 250 issues, Linear's maximum; read more pages if a board ever holds more
const QUERY = "query($ids: [ID!]) { issues(filter: { id: { in: $ids } }, first: 250, includeArchived: true) { nodes { identifier parent { identifier title } } } }";

type Ask = (ids: string[]) => Promise<{ identifier: string; parent: { identifier: string; title: string } | null }[]>;

const linear: Ask = async (ids) => {
  const key = process.env.LINEAR_API_KEY;
  if (!key) throw new Error("LINEAR_API_KEY is not set for the server");
  const r = await fetch(process.env.DASHBOARD_LINEAR || "https://api.linear.app/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: key },
    body: JSON.stringify({ query: QUERY, variables: { ids } }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok || body?.errors || !body?.data) throw new Error(`Linear answered ${r.status}${body?.errors?.[0]?.message ? `: ${body.errors[0].message}` : ""}`);
  return body.data.issues.nodes;
};

/** Parents of these issues, each reused for 5 minutes. When Linear fails, the last known ones and the reason. */
export async function parentsOf(issues: string[], ask: Ask = linear, now = Date.now()): Promise<{ parents: Parents; error?: string }> {
  const ids = [...new Set(issues.filter((i) => CODE.test(i)))];
  const old = ids.filter((i) => !(now - (cache.get(i)?.at ?? 0) < FRESH));
  let error: string | undefined;
  if (old.length) {
    try {
      const got = new Map((await ask(old)).map((n) => [n.identifier, n.parent]));
      for (const i of old) {
        const p = got.get(i);
        cache.set(i, { parent: p ? { issue: p.identifier, title: p.title } : null, at: now });
      }
    } catch (e) {
      error = (e as Error).message;
    }
  }
  return { parents: Object.fromEntries(ids.flatMap((i) => (cache.get(i)?.parent ? [[i, cache.get(i)!.parent!]] : []))), error };
}

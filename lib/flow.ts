// What the Flow page shows, worked out from data/flow.db: the merge queue, each issue's timeline, averages over a period, and blocked calls.
import { type Db, iso } from "./flowdb.ts";
import { REF } from "./release.ts";
import STEPS from "./steps.json" with { type: "json" };
import type { Card } from "./store.ts";

export type StepInfo = { id: string; name: string; phase: string; auto?: boolean; human?: boolean };
export const steps = STEPS as StepInfo[];

export type Ci = { id: number; status: string; at: string; ended: string | null; sec: number | null; job: string | null; job_sec: number | null };
export type Pr = {
  n: number; title: string; state: string; draft: boolean; status: string; target: string; url: string; created: string; merged: string | null;
  issues: string[]; parts: number[]; branch: string; events: { kind: string; at: string }[]; ci: Ci[];
};
export type Result = "running" | "done" | "failed" | "skipped" | "canceled";
/** One run of one step. `ms` is null when only the moment is known. `source` is the same for one pipeline that several issues share. */
export type Run = { issue: string; step: string; run: number; at: string; ms: number | null; result: Result; note: string; pr: number | null; source: string };
type Push = { branch: string; at: string; ended: string; cli: string; rebase: string | null; checked: number };
type Agent = { id: string; issue: string; step: string; at: string; ended: string; note: string; cli: string };
export type Session = { app: string; title: string };
type Step = { issue: string; step: string; run: number; started: string; ended: string | null; result: Result | null; note: string; pr: number | null; app: string; title: string; cli: string };

const ms = (a: string, b: string) => Date.parse(b) - Date.parse(a);
export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y), h = s.length >> 1;
  return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null;
}

export type Flow = { prs: Map<number, Pr>; groupOf: Map<number, Pr>; steps: Map<string, Step[]>; queued: Step[]; sizes: Map<string, string>; issues: Map<string, Pr[]>; releases: { at: string; ended: string }[]; pushes: Map<string, Push[]>; agents: Map<string, Agent[]>; sessions: Map<string, Session> };

/** Everything in memory once per request. shortcut: thousands of rows read in milliseconds; query by period when it grows to hundreds of thousands. */
export function load(db: Db): Flow {
  const prs = new Map<number, Pr>();
  for (const r of db.prepare("select * from pr order by created, n").all() as any[])
    prs.set(r.n, { ...r, draft: !!r.draft, issues: JSON.parse(r.issues), parts: JSON.parse(r.parts), events: [], ci: [] });
  for (const e of db.prepare("select * from pr_event order by at").all() as any[]) prs.get(e.pr)?.events.push({ kind: e.kind, at: e.at });
  for (const c of db.prepare("select * from ci_run order by at").all() as any[]) prs.get(c.pr)?.ci.push({ ...c });
  const groupOf = new Map<number, Pr>();
  // a closed group that never merged doesn't hold its parts any more
  for (const g of prs.values()) if (g.state !== "closed") for (const n of g.parts) if (n !== g.n) groupOf.set(n, g);
  const byIssue = new Map<string, Step[]>();
  for (const s of db.prepare("select * from step_run order by started, id").all() as any[]) byIssue.set(s.issue, [...(byIssue.get(s.issue) ?? []), { ...s }]);
  const group = <T>(rows: any[], key: string) => rows.reduce((m: Map<string, T[]>, r) => m.set(r[key], [...(m.get(r[key]) ?? []), { ...r }]), new Map<string, T[]>());
  const agents = group<Agent>(db.prepare("select * from agent_run order by at").all(), "issue");
  const pushes = group<Push>(db.prepare("select * from push order by at").all(), "branch");
  const sessions = new Map((db.prepare("select * from session").all() as any[]).map((s) => [s.cli, { app: s.app, title: s.title }]));
  const issues = new Map<string, Pr[]>([...byIssue.keys(), ...agents.keys()].map((i) => [i, []]));
  const link = (issue: string, p: Pr) => {
    const list = issues.get(issue) ?? [];
    if (!list.includes(p)) issues.set(issue, [...list, p]);
  };
  for (const p of prs.values()) {
    for (const i of p.issues) link(i, p);
    const g = groupOf.get(p.n);
    if (g) for (const i of p.issues) link(i, g);
  }
  // a step can name a pull request whose title doesn't have the issue
  for (const [i, list] of byIssue) for (const s of list) if (s.pr && prs.has(s.pr)) link(i, prs.get(s.pr)!);
  const sizes = new Map((db.prepare("select * from issue").all() as any[]).map((r) => [r.id, r.size]));
  return { prs, groupOf, steps: byIssue, queued: [...byIssue.values()].flat().filter((s) => s.step === "queue" && s.pr !== null), sizes, issues, releases: db.prepare("select at, ended from release order by at").all() as any[], pushes, agents, sessions };
}

/** When a pull request became ready to merge: the recorded start of its queue step, else the last time it left draft. Null while it isn't ready. */
export function readyAt(f: Flow, p: Pr): string | null {
  const before = (t: string) => !p.merged || t <= p.merged;
  const members = [p.n, ...p.parts];
  const queued = f.queued.filter((s) => members.includes(s.pr!) && before(s.started));
  if (queued.length) return queued.map((s) => s.started).sort()[0];
  const last = p.events.filter((e) => (e.kind === "ready" || e.kind === "draft") && before(e.at)).at(-1);
  if (last) return last.kind === "ready" ? last.at : null;
  return p.draft ? null : p.created;
}

const MIN = 60_000;
const RESULT: Record<string, Result> = { success: "done", failed: "failed", canceled: "canceled" };

/** The runs GitLab knows for one pull request, without run numbers. */
function runsOf(f: Flow, p: Pr) {
  const out: Omit<Run, "issue" | "run">[] = [];
  const add = (step: string, at: string, len: number | null = null, result: Result = "done", note = "", source = `${step}-${p.n}-${at}`) => out.push({ step, at, ms: len, result, note, pr: p.n, source });
  const pushes = p.branch ? (f.pushes.get(p.branch) ?? []) : [];
  if (!p.parts.length) {
    const first = pushes.find((x) => x.at <= p.created && ms(x.at, p.created) < 30 * MIN); // the push that came before it, with its checks
    add("draft", first?.at ?? p.created, first ? ms(first.at, p.created) : null);
  }
  for (const x of pushes) if (x.checked) add("docs-check", x.at, ms(x.at, x.ended));
  const ready = readyAt(f, p);
  if (ready && p.state !== "closed") add("queue", ready, p.merged ? ms(ready, p.merged) : null, p.merged ? "done" : "running");
  for (const c of p.ci) add("pipeline", c.at, c.sec === null ? null : c.sec * 1000, RESULT[c.status] ?? "running", c.job ? `Slowest job: ${c.job.replace(/:.*/, "")}, ${Math.round((c.job_sec ?? 0) / 60)} min` : "", `ci-${c.id}`);
  let asked: string | null = null;
  for (const e of p.events) {
    if (e.kind === "rebase") {
      const x = pushes.find((y) => y.rebase && y.rebase <= e.at && ms(y.at, e.at) > -MIN && ms(y.ended, e.at) < 2 * MIN);
      add("rebase", x?.rebase ?? e.at, x ? ms(x.rebase!, e.at) : null);
    }
    if (e.kind === "ready") {
      const c = p.ci.find((y) => ms(e.at, y.at) >= 0 && ms(e.at, y.at) < 15 * MIN); // ready for the merge once its pipeline has started
      add("ready", e.at, c ? ms(e.at, c.at) : null);
    }
    if (e.kind === "ready" || e.kind === "ask") asked ??= e.at;
    if ((e.kind === "finding" || e.kind === "approved") && asked) {
      add("coderabbit", asked, ms(asked, e.at), e.kind === "finding" ? "failed" : "done", e.kind === "finding" ? "Findings to fix or answer" : "Approved");
      asked = null;
    }
  }
  if (asked && p.state === "opened") add("coderabbit", asked, null, "running");
  if (p.merged) {
    // from the last thing the merge waited for: ready, the pipeline or the approval
    const last = [ready, ...p.ci.map((c) => (c.status === "success" ? c.ended : null)), ...p.events.map((e) => (e.kind === "approved" ? e.at : null))].filter((t) => t !== null).filter((t) => t <= p.merged!).sort().at(-1);
    add("merge", last ?? p.merged, last ? ms(last, p.merged) : null);
    // vekt0r's stage moves only forward, so the first release that starts after a merge holds it
    const r = p.target === REF ? f.releases.find((x) => x.at >= p.merged!) : undefined;
    if (r) add("release", r.at, ms(r.at, r.ended));
  }
  return out;
}

/** Every run of an issue in time order, numbered per step. Recorded steps win over what GitLab and the logs say about the same step. */
export function timeline(f: Flow, issue: string): Run[] {
  const prs = f.issues.get(issue) ?? [], recorded = f.steps.get(issue) ?? [];
  const has = new Set(recorded.map((s) => s.step));
  const out: Omit<Run, "run">[] = recorded.map((s) => {
    const p = s.pr ? f.prs.get(s.pr) : undefined;
    const merged = p?.merged ?? (p && f.groupOf.get(p.n)?.merged);
    const ended = s.ended ?? (s.step === "queue" && merged && merged >= s.started ? merged : null); // the merge ends the wait
    return { issue, step: s.step, at: s.started, ms: ended && ended !== s.started ? ms(s.started, ended) : null, result: s.result ?? (ended ? "done" : "running"), note: s.note, pr: s.pr, source: `${issue}-${s.step}-${s.run}` };
  });
  const seen = new Set<string>();
  for (const p of prs) for (const r of runsOf(f, p)) if (!has.has(r.step) && !seen.has(r.source)) {
    seen.add(r.source);
    out.push({ issue, ...r });
  }
  // a subagent's own log times its step, unless the session recorded the same work
  for (const a of f.agents.get(issue) ?? []) if (!recorded.some((s) => s.step === a.step && s.started <= a.ended && (s.ended ?? "9") >= a.at))
    out.push({ issue, step: a.step, at: a.at, ms: ms(a.at, a.ended), result: "done", note: a.note, pr: null, source: a.id });
  const n: Record<string, number> = {};
  return out.sort((a, b) => a.at.localeCompare(b.at)).map((r) => ({ ...r, run: (n[r.step] = (n[r.step] ?? 0) + 1) }));
}

export type Summary = { id: string; title: string; size: string | null; start: string; ready: string | null; merged: string | null; stands: string; running: boolean; rebases: number; fixes: number | null; ci: number; ciRuns: number; prs: number[] };

export function summary(f: Flow, id: string, runs = timeline(f, id)): Summary | null {
  const prs = f.issues.get(id);
  if (!prs || !runs.length) return null;
  const count = (step: string) => runs.filter((r) => r.step === step).length;
  const landed = prs.filter((p) => p.merged).sort((a, b) => a.merged!.localeCompare(b.merged!)).at(-1);
  const open = prs.some((p) => p.state === "opened" && !(f.groupOf.get(p.n)?.merged));
  const merged = landed && !open ? landed.merged : null;
  const ready = merged ? readyAt(f, landed!) : (prs.map((p) => (p.state === "opened" ? readyAt(f, f.groupOf.get(p.n) ?? p) : null)).filter(Boolean).sort().at(-1) ?? null);
  const active = runs.filter((r) => r.result === "running").at(-1);
  const last = active ?? runs.at(-1)!;
  const own = prs.find((p) => p.issues.length === 1 && p.issues[0] === id) ?? prs[0];
  const ci = runs.filter((r) => r.step === "pipeline");
  return {
    id, title: (own?.title ?? f.steps.get(id)?.find((s) => s.title)?.title ?? "").replace(/^[^:]{1,80}: /, ""), size: f.sizes.get(id) ?? null,
    start: runs[0].at, ready, merged, running: !!active, stands: steps.find((s) => s.id === last.step)?.name ?? last.step,
    rebases: count("rebase"), fixes: f.steps.has(id) || f.agents.has(id) ? count("fix") : null, ci: ci.reduce((a, r) => a + (r.ms ?? 0), 0), ciRuns: ci.length, prs: prs.map((p) => p.n),
  };
}

const speed = (s: Summary) => ({ ready: s.ready ? Math.max(0, ms(s.start, s.ready)) : null, merged: s.ready && s.merged ? ms(s.ready, s.merged) : null });
const summaries = (f: Flow) => [...f.issues.keys()].map((i) => summary(f, i)).filter((s) => s !== null);

export function issueList(f: Flow) {
  // an issue known only from a subagent's log is from before GitLab: it counts in the averages, but where it stands is unknown
  return summaries(f).filter((s) => s.prs.length || f.steps.has(s.id)).map((s) => ({ ...s, ...{ toReady: speed(s).ready, toMerged: speed(s).merged } })).sort((a, b) => Number(!!a.merged) - Number(!!b.merged) || (b.merged ?? b.start).localeCompare(a.merged ?? a.start));
}

export function issueView(f: Flow, db: Db, id: string, cards: Card[], now = Date.now()) {
  const runs = timeline(f, id), s = summary(f, id, runs);
  if (!s) return null;
  const end = s.merged ?? iso(now);
  const sessions = new Map<string, { app: string; title: string; prs: Set<number>; blocked: number }>();
  const session = (app: string, title: string) => sessions.get(app) ?? sessions.set(app, { app, title, prs: new Set(), blocked: 0 }).get(app)!;
  const logs = new Map<string, string>();
  for (const r of f.steps.get(id) ?? []) if (r.app) {
    const x = session(r.app, r.title);
    if (r.pr) x.prs.add(r.pr);
    if (r.cli) logs.set(r.cli, r.app);
  }
  const worked = [...(f.agents.get(id) ?? []).map((a) => ({ cli: a.cli, pr: 0 })), ...s.prs.flatMap((n) => (f.pushes.get(f.prs.get(n)!.branch) ?? []).map((x) => ({ cli: x.cli, pr: n })))];
  for (const w of worked) {
    const known = f.sessions.get(w.cli);
    if (!known) continue;
    const x = session(known.app, known.title);
    if (w.pr) x.prs.add(w.pr);
    logs.set(w.cli, known.app);
  }
  for (const c of cards) if (c.app?.id) {
    const urls = new Set((c.links ?? []).map((l) => l.url));
    const linked: number[] = s.prs.filter((n) => urls.has(f.prs.get(n)!.url));
    if (c.issue === id || linked.length) {
      const x = session(c.app.id, c.app.title);
      for (const n of linked) x.prs.add(n);
    }
  }
  const blocked = [...logs].flatMap(([cli, app]) => (db.prepare("select at, by, tool, reason from blocked where cli = ? and at between ? and ? order by at").all(cli, s.start, end) as any[]).map((b) => ({ ...b, app })));
  for (const b of blocked) sessions.get(b.app)!.blocked++;
  return {
    ...s, ...{ toReady: speed(s).ready, toMerged: speed(s).merged }, runs, blocked,
    prs: s.prs.map((n) => f.prs.get(n)!).map((p) => ({ n: p.n, title: p.title, url: p.url, state: p.state, draft: p.draft, merged: p.merged, parts: p.parts, group: f.groupOf.get(p.n)?.n ?? null, ci: p.ci })),
    sessions: [...sessions.values()].map((x) => ({ ...x, prs: [...x.prs].sort((a, b) => a - b) })),
  };
}

const PRIORITY = ["high", "normal", "low"];

/** The session that works on a pull request: the last one that pushed its branch, else the last one that recorded a step for it. */
export function sessionOf(f: Flow, p: Pr): Session | null {
  const pushed = p.branch ? f.pushes.get(p.branch)?.map((x) => f.sessions.get(x.cli)).filter((s) => s !== undefined).at(-1) : undefined;
  const step = [...f.steps.values()].flat().filter((s) => s.pr === p.n && s.app).sort((a, b) => a.started.localeCompare(b.started)).at(-1);
  return pushed ?? (step ? { app: step.app, title: step.title } : null);
}

export function queueView(f: Flow, db: Db, now = Date.now()) {
  const saved = new Map((db.prepare("select * from queue").all() as any[]).map((q) => [q.pr, q]));
  const brief = (p: Pr) => ({ n: p.n, title: p.title, url: p.url, issues: p.issues, draft: p.draft, status: p.status });
  const open = [...f.prs.values()].filter((p) => p.state === "opened" && f.groupOf.get(p.n)?.state !== "opened");
  const groups = open.filter((p) => p.target === REF).map((p) => {
    const q = saved.get(p.n), ready = readyAt(f, p);
    return { ...brief(p), parts: p.parts.flatMap((n) => (f.prs.has(n) ? [brief(f.prs.get(n)!)] : [])), priority: (q?.priority ?? "normal") as string, place: (q?.place ?? null) as number | null, ready, session: sessionOf(f, p) };
  });
  // priority first, then the orchestrator's order, then the one that has been ready longest
  groups.sort((a, b) => PRIORITY.indexOf(a.priority) - PRIORITY.indexOf(b.priority) || (a.place ?? 1e9) - (b.place ?? 1e9) || (a.ready ?? "9").localeCompare(b.ready ?? "9") || a.n - b.n);
  const parked = groups.filter((g) => g.priority === "parked");
  const month = iso(now - 30 * 864e5);
  const merged = [...f.prs.values()].filter((p) => p.merged).sort((a, b) => b.merged!.localeCompare(a.merged!)).map((p) => ({ n: p.n, title: p.title, url: p.url, parts: p.parts.length, merged: p.merged!, wait: readyAt(f, p) ? ms(readyAt(f, p)!, p.merged!) : null, ciRuns: p.ci.length, ci: p.ci.reduce((a, c) => a + (c.sec ?? 0) * 1000, 0) }));
  const waits = merged.filter((m) => m.merged >= month && m.wait !== null).map((m) => m.wait!);
  return { groups: groups.filter((g) => g.priority !== "parked"), parked, chained: open.filter((p) => p.target !== REF).length, average: mean(waits), median: median(waits), merged: merged.filter((m) => m.merged >= month) };
}

type StepStats = { id: string; average: number | null; median: number | null; perIssue: number | null; issues: number; runs: number; change: number | null };

/** Averages for runs that started in [from, to). One pipeline that several issues share counts once for time, and once per issue for "runs per issue". */
export function averages(f: Flow, from: string, to: string, size = "all") {
  const ids = [...f.issues.keys()].filter((i) => size === "all" || f.sizes.get(i) === size);
  const all = ids.flatMap((i) => timeline(f, i));
  const span = ms(from, to), before = iso(Date.parse(from) - span);
  const within = (a: string, b: string) => all.filter((r) => r.at >= a && r.at < b && r.result !== "skipped" && r.result !== "canceled");
  const now = within(from, to), prior = within(before, from);
  const times = (runs: Run[], step: string) => [...new Map(runs.filter((r) => r.step === step && r.ms !== null).map((r) => [r.source, r.ms!])).values()];
  const stats: StepStats[] = steps.map(({ id }) => {
    const mine = now.filter((r) => r.step === id), t = times(now, id), was = mean(times(prior, id)), issues = new Set(mine.map((r) => r.issue)).size;
    return { id, average: mean(t), median: median(t), perIssue: issues ? mine.length / issues : null, issues, runs: new Set(mine.map((r) => r.source)).size, change: was && t.length ? mean(t)! / was - 1 : null };
  });
  const day = 864e5, bucket = span > 21 * day ? 7 * day : day;
  const series = Array.from({ length: Math.ceil(span / bucket) }, (_, i) => {
    const a = iso(Date.parse(from) + i * bucket), b = iso(Math.min(Date.parse(to), Date.parse(from) + (i + 1) * bucket)), runs = now.filter((r) => r.at >= a && r.at < b);
    return { at: a, steps: Object.fromEntries(steps.flatMap(({ id }) => { const t = times(runs, id); return t.length ? [[id, [mean(t), median(t), t.length]]] : []; })) as Record<string, number[]> };
  });
  const done = ids.map((i) => summary(f, i)).filter((s) => s !== null).filter((s) => s.merged && s.merged >= from && s.merged < to);
  const num = (pick: (s: Summary) => number | null) => { const v = done.map(pick).filter((x) => x !== null); return { average: mean(v), median: median(v), n: v.length }; };
  return { from, to, bucket: bucket === day ? "day" : "week", stats, series, speed: { issues: done.length, toReady: num((s) => speed(s).ready), toMerged: num((s) => speed(s).merged), rebases: num((s) => s.rebases), fixes: num((s) => s.fixes) } };
}

export function blockedView(db: Db, from: string, to: string) {
  const args = [from, to] as const;
  return {
    by: db.prepare("select by, count(*) n from blocked where at >= ? and at < ? group by by order by n desc").all(...args),
    rows: db.prepare("select by, tool, reason, count(*) n, max(at) last from blocked where at >= ? and at < ? group by by, tool, reason order by n desc, last desc limit 100").all(...args),
    latest: db.prepare("select at, by, tool, reason, coalesce((select title from session s where s.cli = blocked.cli), '') session from blocked where at >= ? and at < ? order by at desc limit 20").all(...args),
  };
}

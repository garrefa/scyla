"use client";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { averages, blockedView, issueList, issueView, queueView, Result, StepInfo } from "../../lib/flow";
import STEPS from "../../lib/steps.json";
import { copyText } from "../../lib/copy";
import { appOf } from "../../lib/links";
import { Icon, Nav, ThemeSwitch } from "../parts";
import { menu } from "../../menu/items";

const steps = STEPS as StepInfo[];
const stepOf = (id: string) => steps.find((s) => s.id === id);
const PHASES = [...new Set(steps.map((s) => s.phase))];
type State = { at: string | null; reading: boolean; failed: boolean };
type Queue = ReturnType<typeof queueView>;
type Issues = { issues: ReturnType<typeof issueList> };
type Issue = { issue: NonNullable<ReturnType<typeof issueView>> };
type Averages = ReturnType<typeof averages>;
type Blocked = { by: { by: string; n: number }[]; rows: { by: string; tool: string; reason: string; n: number; last: string }[]; latest: { at: string; by: string; tool: string; reason: string; session: string }[] } & Partial<ReturnType<typeof blockedView>>;

function dur(ms: number | null | undefined) {
  if (ms === null || ms === undefined) return "–";
  const m = Math.round(ms / 60_000);
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${(m / 1440).toFixed(1)} d`;
}
const hm = (t: string) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const day = (t: string) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const when = (t: string) => `${day(t)} ${hm(t)}`;
const one = (n: number | null) => (n === null ? "–" : n.toFixed(1));
const many = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const MARK = { ok: "check", warn: "warning", bad: "error", info: "clock", off: "clock", human: "person" } as const;
const St = ({ kind, children }: { kind: keyof typeof MARK; children: ReactNode }) => (
  <span className={`st ${kind}`}>
    <Icon name={MARK[kind]} />
    {children}
  </span>
);
const Pull = ({ n, url }: { n: number; url: string }) => (
  <a href={url} target="_blank" rel="noopener noreferrer">
    PR#{n}
  </a>
);
const IssueLinks = ({ ids }: { ids: string[] }) => ids.map((id, i) => <Fragment key={id}>{i > 0 && ", "}<a href={`#issues/${id}`}>{id}</a></Fragment>);
const Stat = ({ value, label }: { value: ReactNode; label: string }) => (
  <div className="fact">
    <b>{value}</b>
    <span>{label}</span>
  </div>
);
const Table = ({ head, children, label }: { head: (string | [string])[]; children: ReactNode; label: string }) => (
  <div className="table" tabIndex={0} role="region" aria-label={label}>
    <table>
      <thead>
        <tr>{head.map((h) => (typeof h === "string" ? <th key={h}>{h}</th> : <th key={h[0]} className="right">{h[0]}</th>))}</tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

/** Opens the session in the Claude or Codex app. Its link can't carry a message, so Nudge copies one for the owner to paste there. */
function SessionLinks({ app, about }: { app: string; about: string }) {
  const [said, setSaid] = useState("");
  const runner = appOf(app);
  if (!runner) return null;
  const { name, href } = runner;
  const nudge = `Where does ${about} stand? If something blocks it, fix it and continue. If you need something from me, put it on a dashboard card.`;
  return (
    <div className="session">
      <a className="open" href={href} aria-label={`Open the session of ${about} in ${name}`}>Open in {name}</a>
      <a className="open" href={href} aria-label={`Nudge the session of ${about}: copies a message and opens it in ${name}`} onClick={() => void copyText(nudge).then((ok) => setSaid(ok ? "Message copied. Paste it in the session." : "Could not copy the message."))}>Nudge</a>
      <span className="small-text" role="status">{said}</span>
    </div>
  );
}

/** One view's data: read at once, then every 30 seconds while the page is in front. A new address drops the old answer. */
function useView<T>(query: string | null, seen: (s: State) => void) {
  const [got, setGot] = useState<{ query: string; data?: T; error?: string } | null>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    if (query === null) return;
    try {
      const r = await fetch(`/api/flow?${query}`, { signal }), d = await r.json();
      if (signal?.aborted) return;
      if (d.state) seen(d.state);
      setGot(r.ok ? { query, data: d } : { query, error: d.error });
    } catch {
      if (!signal?.aborted) setGot((g) => (g?.query === query && g.data ? g : { query, error: "Could not reach the dashboard. It tries again every 30 seconds." }));
    }
  }, [query, seen]);
  useEffect(() => {
    const stop = new AbortController();
    load(stop.signal);
    const t = setInterval(() => !document.hidden && load(stop.signal), 30_000);
    return () => {
      stop.abort();
      clearInterval(t);
    };
  }, [load]);
  const mine = got?.query === query ? got : null;
  return { data: mine?.data, error: mine?.error };
}
// the loading shape (APP-GUIDE "Loading skeleton"): a row of facts and three rows, like most tabs
const Wait = ({ error }: { error?: string }) =>
  error ? (
    <p className="err" role="alert">{error}</p>
  ) : (
    <div className="part skel" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <div className="facts-row" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="fact"><b><i className="bone" style={{ width: "3.5rem" }} /></b><span><i className="bone small" style={{ width: "7rem" }} /></span></div>
        ))}
      </div>
      <div className="items" aria-hidden="true">
        {[55, 40, 48].map((w, i) => (
          <div key={i} className="item"><div className="main"><i className="bone" style={{ width: `${w}%` }} /><i className="bone small" style={{ width: `${w - 20}%` }} /></div></div>
        ))}
      </div>
    </div>
  );

const STATUS: Record<string, [keyof typeof MARK, string]> = {
  need_rebase: ["warn", "Needs a rebase"], conflict: ["bad", "Merge conflict"], mergeable: ["ok", "Can merge"], ci_must_pass: ["warn", "Pipeline must pass"], ci_still_running: ["info", "Pipeline runs"],
  discussions_not_resolved: ["warn", "Open threads"], not_approved: ["warn", "Waits for approval"], security_policy_violations: ["warn", "Waits for approval"], draft_status: ["off", "Draft"], requested_changes: ["warn", "Changes requested"],
};
const Status = ({ id }: { id: string }) => {
  const [kind, words] = STATUS[id] ?? ["off", "Not checked yet"];
  return <St kind={kind}>{words}</St>;
};

type Merged = Queue["merged"][number];
const MERGED: [keyof Merged, string][] = [["parts", "Parts"], ["wait", "Ready to merged"], ["ciRuns", "CI runs"], ["ci", "CI time"], ["merged", "Merged"]];

function LastMerged({ rows }: { rows: Merged[] }) {
  const [by, setBy] = useState<keyof Merged>("merged");
  const [down, setDown] = useState(true);
  const [all, setAll] = useState(false);
  const none = (p: Merged) => p[by] === null || (by === "parts" && !p.parts);
  const sorted = [...rows].sort((a, b) => Number(none(a)) - Number(none(b)) || (a[by]! < b[by]! ? 1 : a[by]! > b[by]! ? -1 : 0) * (down ? 1 : -1)); // a missing value stays last both ways
  return (
    <section className="part" aria-labelledby="merged">
      <h2 id="merged">Merged in the last 30 days</h2>
      {rows.length === 0 ? <p className="empty">Nothing merged in the last 30 days.</p> : (
        <div className="table" tabIndex={0} role="region" aria-label="Merged in the last 30 days">
          <table>
            <thead>
              <tr>
                <th>Pull request</th>
                {MERGED.map(([id, name]) => (
                  <th key={id} className="right" aria-sort={by === id ? (down ? "descending" : "ascending") : undefined}>
                    <button type="button" className={`sort${by === id ? (down ? " on" : " on up") : ""}`} onClick={() => (by === id ? setDown(!down) : (setBy(id), setDown(true)))}>
                      {name}
                      <Icon name="chevron" />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(all ? sorted : sorted.slice(0, 15)).map((p) => (
                <tr key={p.n}>
                  <td><Pull n={p.n} url={p.url} /> {p.title}</td>
                  <td className="right">{p.parts || "–"}</td>
                  <td className="right">{dur(p.wait)}</td>
                  <td className="right">{p.ciRuns}</td>
                  <td className="right">{dur(p.ciRuns ? p.ci : null)}</td>
                  <td className="right">{when(p.merged)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!all && rows.length > 15 && <button type="button" className="btn quiet start" onClick={() => setAll(true)}>Show all {rows.length}</button>}
    </section>
  );
}

/** One pull request in the queue. Without a place it is parked: it has no number and no wait. */
function QueueRow({ g, place }: { g: Queue["groups"][number]; place?: number }) {
  return (
    <li className="item">
      {place && <span className="place">{place}</span>}
      <div className="main">
        <strong>{g.title}</strong>
        <span className="small-text">
          <Pull n={g.n} url={g.url} /> · {g.parts.length ? `group of ${g.parts.length}` : g.issues.length ? <IssueLinks ids={g.issues} /> : "no issue"}
          {place && g.priority !== "normal" && ` · ${g.priority} priority`}
        </span>
        {g.parts.length > 0 && (
          <ul className="small-text">
            {g.parts.map((p) => (
              <li key={p.n}>
                <Pull n={p.n} url={p.url} /> · {p.issues.length > 0 && <><IssueLinks ids={p.issues} /> · </>}{p.title}
              </li>
            ))}
          </ul>
        )}
        {place ? <Status id={g.status} /> : <St kind="off">Parked</St>}
      </div>
      {place && (
        <div className="side">
          <b>{g.ready ? dur(Date.now() - Date.parse(g.ready)) : "–"}</b>
          <span className="small-text">{g.ready ? "waiting" : "not ready yet"}</span>
        </div>
      )}
      {g.session && <SessionLinks app={g.session.app} about={`PR#${g.n}`} />}
    </li>
  );
}

function QueueView({ seen }: { seen: (s: State) => void }) {
  const { data, error } = useView<Queue>("view=queue", seen);
  if (!data) return <Wait error={error} />;
  return (
    <>
      <div className="facts-row">
        <Stat value={data.groups.length} label="in the queue" />
        <Stat value={data.groups.filter((g) => g.ready).length} label="ready to merge" />
        <Stat value={dur(data.median)} label="median wait, last 30 days" />
        <Stat value={dur(data.average)} label="average wait, last 30 days" />
      </div>
      <section className="part" aria-labelledby="next">
        <h2 id="next">Next to merge</h2>
        {data.groups.length === 0 && <p className="empty">The queue is empty. An open pull request into stage shows here.</p>}
        <ol className="items">
          {data.groups.map((g, i) => (
            <QueueRow key={g.n} g={g} place={i + 1} />
          ))}
        </ol>
        {data.chained > 0 && <p className="small-text">{many(data.chained, "more pull request")} wait for another branch first, so {data.chained === 1 ? "it isn't" : "they aren't"} in the queue.</p>}
      </section>
      {data.parked.length > 0 && (
        <section className="part" aria-labelledby="parked">
          <h2 id="parked">Parked</h2>
          <ul className="items">
            {data.parked.map((g) => <QueueRow key={g.n} g={g} />)}
          </ul>
        </section>
      )}
      <LastMerged rows={data.merged} />
    </>
  );
}

const Stands = ({ i }: { i: { merged: string | null; running: boolean; stands: string } }) => <St kind={i.merged ? "ok" : i.running ? "info" : "off"}>{i.stands}</St>;

function IssuesView({ seen }: { seen: (s: State) => void }) {
  const { data, error } = useView<Issues>("view=issues", seen);
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  if (!data) return <Wait error={error} />;
  const hits = data.issues.filter((i) => `${i.id} ${i.title}`.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <>
      <div className="fields">
        <label>
          Find an issue
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} autoComplete="off" />
        </label>
      </div>
      {hits.length === 0 ? (
        <p className="empty">{data.issues.length ? "No issue matches. Clear the search to see all of them." : "No issue yet. Issues show here once GitLab is read or a session records a step."}</p>
      ) : (
        <Table label="Issues" head={["Issue", "Stands at", ["Start to ready"], ["Ready to merged"], ["Rebases"], ["Fix rounds"], ["CI runs"], ["CI time"]]}>
          {(all ? hits : hits.slice(0, 50)).map((i) => (
            <tr key={i.id}>
              <td>
                <a className="open" id={`i-${i.id}`} href={`#issues/${i.id}`}>{i.id}</a>
                <span className="small-text block-text">{i.title}</span>
              </td>
              <td><Stands i={i} /></td>
              <td className="right">{dur(i.toReady)}</td>
              <td className="right">{dur(i.toMerged)}</td>
              <td className="right">{i.rebases}</td>
              <td className="right">{i.fixes ?? "–"}</td>
              <td className="right">{i.ciRuns}</td>
              <td className="right">{dur(i.ciRuns ? i.ci : null)}</td>
            </tr>
          ))}
        </Table>
      )}
      {!all && hits.length > 50 && <button type="button" className="btn quiet start" onClick={() => setAll(true)}>Show all {hits.length}</button>}
    </>
  );
}

const RESULT: Record<Result, [keyof typeof MARK, string]> = { running: ["info", "Running"], done: ["ok", "Done"], failed: ["warn", "Found problems"], skipped: ["off", "Skipped"], canceled: ["off", "Canceled"] };

function IssueView({ id, seen, back }: { id: string; seen: (s: State) => void; back: () => void }) {
  const { data, error } = useView<Issue>(`view=issue&id=${encodeURIComponent(id)}`, seen);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const x = data?.issue;
  const from = x ? Date.parse(x.runs[0].at) : 0;
  const to = x ? Math.max(x.merged ? 0 : Date.now(), ...x.runs.map((r) => Date.parse(r.at) + (r.ms ?? 0))) : 0;
  const width = Math.max(1, to - from);
  const at = x ? PHASES.indexOf(steps.find((s) => s.name === x.stands)?.phase ?? "") : 0;
  let d = "";
  return (
    <>
      <button type="button" className="btn quiet start" onClick={back}>Back to all issues</button>
      <section className="part">
        <h2 tabIndex={-1} ref={title}>{id}{x?.title && `: ${x.title}`}</h2>
        {x && (
          <ol className="phases" aria-label="Phases">
            {PHASES.map((p, i) => (
              <li key={p} className={i < at ? "past" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
                {i < at && <Icon name="check" />}
                {p}
                {i === at && ` · ${x.stands}`}
              </li>
            ))}
          </ol>
        )}
      </section>
      {!x ? <Wait error={error} /> : (
        <>
          <div className="facts-row">
            <Stat value={dur(x.toReady)} label="start to ready to merge" />
            <Stat value={dur(x.toMerged)} label="ready to merged" />
            <Stat value={x.rebases} label={x.rebases === 1 ? "rebase" : "rebases"} />
            <Stat value={x.fixes ?? "–"} label={x.fixes === null ? "fix rounds, not recorded" : "fix rounds"} />
            <Stat value={dur(x.ciRuns ? x.ci : null)} label={`CI time in ${many(x.ciRuns, "run")}`} />
          </div>
          <section className="part" aria-labelledby="timeline">
            <h2 id="timeline">Timeline</h2>
            {x.fixes === null && <p className="small-text">No session recorded its steps for this issue, so only GitLab&apos;s steps show.</p>}
            <ol className="timeline">
              {x.runs.map((r) => {
                const s = stepOf(r.step), date = day(r.at), first = date !== d, [kind, words] = RESULT[r.result];
                d = date;
                const len = r.result === "running" ? Date.now() - Date.parse(r.at) : r.ms;
                return (
                  <li key={`${r.step}-${r.run}-${r.source}`}>
                    {first && <h3>{date}</h3>}
                    <div className="run">
                      <time dateTime={r.at}>{hm(r.at)}</time>
                      <span className="what">
                        <b>{s?.name ?? r.step}</b>
                        {r.run > 1 && <span className="tag">run {r.run}</span>}
                        {s?.human && <St kind="human">Your decision</St>}
                        <span className="small-text block-text">
                          {s?.phase}
                          {r.pr !== null && ` · PR#${r.pr}`}
                          {r.note && ` · ${r.note}`}
                        </span>
                      </span>
                      <span className="track" aria-hidden="true">
                        <i className={s?.human ? "human" : ""} style={{ left: `${Math.min(99, ((Date.parse(r.at) - from) / width) * 100)}%`, width: `${((len ?? 0) / width) * 100}%` }} />
                      </span>
                      <span className="len">{dur(len)}</span>
                      <St kind={kind}>{words}</St>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
          <section className="part" aria-labelledby="prs">
            <h2 id="prs">Pull requests</h2>
            {x.prs.length === 0 && <p className="empty">No pull request yet. It shows here once its title names {id}.</p>}
            <ul className="items">
              {x.prs.map((p) => (
                <li key={p.n} className="item stack">
                  <div className="main">
                    <strong>{p.title}</strong>
                    <span className="small-text">
                      <Pull n={p.n} url={p.url} /> · {p.merged ? `merged ${when(p.merged)}` : p.group ? `part of PR#${p.group}` : p.draft ? "draft" : p.state === "opened" ? "open" : p.state}
                      {p.parts.length > 0 && ` · group of ${p.parts.length}`}
                    </span>
                  </div>
                  {p.ci.length > 0 && (
                    <Table label={`CI runs of PR#${p.n}`} head={["CI run", "Result", ["Time"], "Slowest job"]}>
                      {p.ci.map((c) => (
                        <tr key={c.id}>
                          <td>{when(c.at)}</td>
                          <td>{c.status === "success" ? <St kind="ok">Passed</St> : c.status === "failed" ? <St kind="bad">Failed</St> : c.status === "canceled" ? <St kind="off">Canceled</St> : <St kind="info">Running</St>}</td>
                          <td className="right">{dur(c.sec === null ? null : c.sec * 1000)}</td>
                          <td>{c.job ? `${c.job.replace(/:.*/, "")}, ${dur((c.job_sec ?? 0) * 1000)}` : "–"}</td>
                        </tr>
                      ))}
                    </Table>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section className="part" aria-labelledby="sessions">
            <h2 id="sessions">Sessions</h2>
            {x.sessions.length === 0 && <p className="empty">No session yet. A session shows here once it records a step or links a pull request on its card.</p>}
            <ul className="items">
              {x.sessions.map((s) => (
                <li key={s.app} className="item">
                  <div className="main">
                    <strong>{s.title || "Session without a title"}</strong>
                    <span className="small-text">{[s.prs.map((n) => `PR#${n}`).join(", "), many(s.blocked, "blocked call")].filter(Boolean).join(" · ")}</span>
                  </div>
                  <SessionLinks app={s.app} about={id} />
                </li>
              ))}
            </ul>
          </section>
          {x.blocked.length > 0 && (
            <section className="part" aria-labelledby="stopped">
              <h2 id="stopped">Blocked calls</h2>
              <Table label="Blocked calls" head={["Time", "Tool", "Blocked by", "Reason"]}>
                {x.blocked.map((b, i) => <tr key={i}><td>{when(b.at)}</td><td>{b.tool}</td><td><By who={b.by} /></td><td>{b.reason || "–"}</td></tr>)}
              </Table>
            </section>
          )}
        </>
      )}
    </>
  );
}

const By = ({ who }: { who: string }) => (who === "You" ? <St kind="human">You</St> : <>{who}</>);

const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Whole days of this device's own calendar, both ends included; null when the dates can't be used. */
function range(days: string, a: string, b: string) {
  const end = new Date(), start = new Date();
  if (days !== "own") {
    start.setDate(end.getDate() - Number(days) + 1);
    [a, b] = [local(start), local(end)];
  }
  const from = new Date(`${a}T00:00:00`), to = new Date(`${b}T00:00:00`);
  if (Number.isNaN(+from) || Number.isNaN(+to) || from > to) return null;
  to.setDate(to.getDate() + 1);
  return `from=${from.toISOString()}&to=${to.toISOString()}`;
}
function usePeriod() {
  const [days, setDays] = useState("28");
  const [a, setA] = useState(() => local(new Date(Date.now() - 27 * 864e5)));
  const [b, setB] = useState(() => local(new Date()));
  const query = range(days, a, b);
  const fields = (
    <>
      <label>
        Period
        <select value={days} onChange={(e) => setDays(e.target.value)}>
          <option value="7">Last 7 days</option>
          <option value="28">Last 4 weeks</option>
          <option value="84">Last 12 weeks</option>
          <option value="own">Choose dates</option>
        </select>
      </label>
      {days === "own" && (
        <>
          <label>First day<input type="date" value={a} max={b} onChange={(e) => setA(e.target.value)} aria-invalid={!query} aria-describedby={query ? undefined : "dates"} /></label>
          <label>Last day<input type="date" value={b} min={a} onChange={(e) => setB(e.target.value)} aria-invalid={!query} aria-describedby={query ? undefined : "dates"} /></label>
          {!query && <p className="err" id="dates" role="alert"><Icon name="error" /> Choose a first day that isn&apos;t after the last day.</p>}
        </>
      )}
    </>
  );
  return { query, fields };
}

function Graph({ data, step }: { data: Averages; step: string }) {
  const points = data.series.flatMap((s, i) => (s.steps[step] ? [{ i, at: s.at, avg: s.steps[step][0], med: s.steps[step][1], n: s.steps[step][2] }] : []));
  const name = stepOf(step)!.name;
  if (!points.length) return <p className="empty">No timed run of this step in this period. Its time counts from when sessions record it with <code>dashboard step</code>.</p>;
  const W = 760, H = 220, last = Math.max(1, data.series.length - 1), max = Math.max(...points.map((p) => Math.max(p.avg, p.med))) * 1.15;
  const X = (i: number) => 72 + (i * (W - 96)) / last, Y = (v: number) => 10 + (H - 44) * (1 - v / max);
  const line = (pick: (p: (typeof points)[0]) => number) => points.map((p, k) => `${k ? "L" : "M"}${X(p.i).toFixed(1)} ${Y(pick(p)).toFixed(1)}`).join("");
  const ticks = [...new Set([0, 1, 2, 3].map((k) => Math.round((k * (data.series.length - 1)) / 3)))];
  return (
    <figure className="graph">
      <figcaption>
        <span><i className="g1" />Average</span>
        <span><i className="g2" />Median, dashed</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name}: average and median time by ${data.bucket}. The numbers are in the table below the graph.`}>
        {[0, 0.5, 1].map((k) => (
          <g key={k}>
            <line x1="72" x2={W - 24} y1={Y(max * k)} y2={Y(max * k)} />
            <text x="0" y={Y(max * k) + 4}>{dur(max * k)}</text>
          </g>
        ))}
        {ticks.map((i) => <text key={i} x={X(i)} y={H - 6} textAnchor="middle">{day(data.series[i].at)}</text>)}
        <path className="g1" d={line((p) => p.avg)} />
        <path className="g2" d={line((p) => p.med)} />
        {points.map((p) => (
          <g key={p.i}>
            <circle className="g1" cx={X(p.i)} cy={Y(p.avg)} r="4" />
            <circle className="g2" cx={X(p.i)} cy={Y(p.med)} r="3" />
          </g>
        ))}
      </svg>
      <details className="fold">
        <summary>Numbers by {data.bucket}<Icon name="chevron" /></summary>
        <div className="fold-body">
          <Table label={`${name} by ${data.bucket}`} head={[data.bucket === "day" ? "Day" : "Week from", ["Average"], ["Median"], ["Runs"]]}>
            {points.map((p) => <tr key={p.i}><td>{day(p.at)}</td><td className="right">{dur(p.avg)}</td><td className="right">{dur(p.med)}</td><td className="right">{p.n}</td></tr>)}
          </Table>
        </div>
      </details>
    </figure>
  );
}

function AveragesView({ seen }: { seen: (s: State) => void }) {
  const { query, fields } = usePeriod();
  const [size, setSize] = useState("all");
  const [step, setStep] = useState("pipeline");
  const { data, error } = useView<Averages>(query && `view=averages&size=${size}&${query}`, seen);
  const speed = data && ([["Start to ready to merge", data.speed.toReady, dur], ["Ready to merged", data.speed.toMerged, dur], ["Rebases per issue", data.speed.rebases, one], ["Fix rounds per issue", data.speed.fixes, one]] as const);
  return (
    <>
      <div className="fields">
        {fields}
        <label>
          Task size
          <select value={size} onChange={(e) => setSize(e.target.value)}>
            <option value="all">All sizes</option>
            <option value="simple">Simple</option>
            <option value="medium">Medium</option>
            <option value="complex">Complex</option>
          </select>
        </label>
      </div>
      {!data || !speed ? query && <Wait error={error} /> : (
        <>
          <section className="part" aria-labelledby="speed">
            <h2 id="speed">Merged issues</h2>
            <Table label="Merged issues" head={["", ["Average"], ["Median"], ["Issues"]]}>
              {speed.map(([name, v, show]) => <tr key={name}><td>{name}</td><td className="right">{show(v.average)}</td><td className="right">{show(v.median)}</td><td className="right">{v.n}</td></tr>)}
            </Table>
          </section>
          <section className="part" aria-labelledby="graph">
            <h2 id="graph">{stepOf(step)!.name}, by {data.bucket}</h2>
            <Graph data={data} step={step} />
          </section>
          <section className="part" aria-labelledby="every">
            <h2 id="every">Every step</h2>
            <Table label="Every step" head={["Step", ["Average time"], ["Median"], ["Runs per issue"], ["Runs"], ["Issues"], ["Against the period before"]]}>
              {data.stats.map((s) => (
                <tr key={s.id}>
                  <td>
                    <button type="button" className="link" aria-pressed={s.id === step} onClick={() => setStep(s.id)}>{stepOf(s.id)!.name}</button>
                    {stepOf(s.id)!.human && <St kind="human">Waits for you</St>}
                  </td>
                  <td className="right">{dur(s.average)}</td>
                  <td className="right">{dur(s.median)}</td>
                  <td className="right">{one(s.perIssue)}</td>
                  <td className="right">{s.runs}</td>
                  <td className="right">{s.issues}</td>
                  <td className="right">{s.change === null ? "–" : Math.abs(s.change) < 0.005 ? "Same" : `${Math.round(Math.abs(s.change) * 100)}% ${s.change > 0 ? "slower" : "faster"}`}</td>
                </tr>
              ))}
            </Table>
          </section>
        </>
      )}
    </>
  );
}

function BlockedCalls({ seen }: { seen: (s: State) => void }) {
  const { query, fields } = usePeriod();
  const [who, setWho] = useState("all");
  const { data, error } = useView<Blocked>(query && `view=blocked&${query}`, seen);
  const rows = data?.rows.filter((r) => who === "all" || r.by === who) ?? [];
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <>
      <div className="fields">
        {fields}
        <label>
          Blocked by
          <select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="all">Everyone</option>
            {["Auto mode", "Hook", "Safety check", "You"].map((w) => <option key={w}>{w}</option>)}
          </select>
        </label>
      </div>
      {!data ? query && <Wait error={error} /> : (
        <>
          <div className="facts-row">
            <Stat value={data.by.reduce((a, b) => a + b.n, 0)} label="blocked calls" />
            {data.by.map((b) => <Stat key={b.by} value={b.n} label={`by ${b.by === "You" ? "you" : b.by.toLowerCase()}`} />)}
          </div>
          <section className="part" aria-labelledby="most">
            <h2 id="most">Most blocked</h2>
            {rows.length === 0 ? <p className="empty">No blocked call in this period. Choose a longer one to see more.</p> : (
              <Table label="Most blocked" head={["Tool", "Blocked by", "Reason", "Share", ["Times"], ["Last"]]}>
                {rows.map((r) => (
                  <tr key={`${r.by}|${r.tool}|${r.reason}`}>
                    <td>{r.tool}</td>
                    <td><By who={r.by} /></td>
                    <td>{r.reason || "–"}</td>
                    <td className="share"><span className="track" aria-hidden="true"><i style={{ left: 0, width: `${(r.n / max) * 100}%` }} /></span></td>
                    <td className="right">{r.n}</td>
                    <td className="right">{when(r.last)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </section>
          {who === "all" && data.latest.length > 0 && (
            <section className="part" aria-labelledby="latest">
              <h2 id="latest">Latest</h2>
              <Table label="Latest blocked calls" head={["Time", "Tool", "Blocked by", "Reason", "Session"]}>
                {data.latest.map((b, i) => <tr key={i}><td>{when(b.at)}</td><td>{b.tool}</td><td><By who={b.by} /></td><td>{b.reason || "–"}</td><td>{b.session || "–"}</td></tr>)}
              </Table>
            </section>
          )}
        </>
      )}
    </>
  );
}

const TABS = [["queue", "Merge queue"], ["issues", "Issues"], ["averages", "Averages"], ["blocked", "Blocked calls"]] as const;
type Tab = (typeof TABS)[number][0];

export default function Flow() {
  const [tab, setTab] = useState<Tab | null>(null); // null until the address is read
  const [issue, setIssue] = useState("");
  const [state, setState] = useState<State | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const read = () => {
      const [t, id = ""] = location.hash.slice(1).split("/");
      setTab(TABS.some(([x]) => x === t) ? (t as Tab) : "queue");
      setIssue(t === "issues" && /^[A-Z][A-Z0-9]*-\d+$/.test(id) ? id : "");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const go = (hash: string) => (location.hash = hash);
  function back() {
    const id = issue;
    go("issues");
    let tries = 0; // the list is read again; then the focus returns to the issue it left
    const t = setInterval(() => {
      const b = document.getElementById(`i-${id}`);
      if (b || ++tries > 20) clearInterval(t);
      b?.focus();
    }, 100);
  }
  const state_ = !state ? "Connecting…" : state.failed ? "GitLab didn't answer" : state.reading && !state.at ? "Reading GitLab…" : state.at ? `Updated ${when(state.at)}` : "Waiting for GitLab";
  return (
    <>
      <header className="top">
        <a className="brand" href="/"><img className="logo" src="/brand/header.png" alt="Scylla" width={75} height={44} /></a>
        <Nav menu={menu} />
        <span className={`status ${!state ? "" : state.failed ? "lost" : state.at ? "live" : ""}`} role="status"><i aria-hidden="true" />{state_}</span>
        <ThemeSwitch />
      </header>
      <main className="page flowpage">
        <h1>Where every issue stands</h1>
        <div className="tabs" role="tablist" aria-label="Metrics" ref={tabs}>
          {TABS.map(([id, name], i) => (
            <button
              key={id} type="button" role="tab" id={`t-${id}`} aria-controls="panel" aria-selected={tab === id} tabIndex={tab === id || (!tab && !i) ? 0 : -1}
              onClick={() => go(id)}
              onKeyDown={(e) => {
                const to = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i + TABS.length - 1) % TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
                if (to === undefined) return;
                e.preventDefault();
                go(TABS[to][0]);
                (tabs.current?.children[to] as HTMLElement).focus();
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="panel" role="tabpanel" id="panel" aria-labelledby={`t-${tab ?? "queue"}`}>
          {tab === "queue" && <QueueView seen={setState} />}
          {tab === "issues" && (issue ? <IssueView key={issue} id={issue} seen={setState} back={back} /> : <IssuesView seen={setState} />)}
          {tab === "averages" && <AveragesView seen={setState} />}
          {tab === "blocked" && <BlockedCalls seen={setState} />}
        </div>
      </main>
    </>
  );
}

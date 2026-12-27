import { useEffect, useState } from "react";
import "./machine.css";
import type { Machine as View, Measure, Top } from "../../lib/procs";
import { bytes } from "../../app/cardparts";
import { appOf } from "../../lib/links";
import type { Card } from "../../lib/store";
import type { WidgetProps } from "../types";

const PANELS: { m: Measure; title: string; total: (v: View, n: number) => string; one: (v: View, n: number) => string }[] = [
  { m: "cpu", title: "CPU", total: (v, n) => `${n.toFixed(0)}% · ${((n * v.cores) / 100).toFixed(1)} of ${v.cores} cores`, one: (v, n) => `${(n / v.cores).toFixed(1)}% · ${(n / 100).toFixed(1)} cores` }, // each session as a share of the whole machine, like the total, so they add up to it
  { m: "mem", title: "Memory", total: (v, n) => `${bytes(n)} of ${bytes(v.memTotal)}`, one: (_, n) => bytes(n) },
  { m: "disk", title: "Disk", total: (_, n) => `${bytes(n)}/s`, one: (_, n) => `${bytes(n)}/s` },
  { m: "net", title: "Network", total: (_, n) => `${bytes(n)}/s`, one: (_, n) => `${bytes(n)}/s` },
];
const W = 200, H = 56;

/** One line per process; a gap where a sample has no number for it. */
function line(series: (number | null)[], max: number) {
  const dx = W / Math.max(series.length - 1, 1);
  let d = "", pen = false;
  series.forEach((v, i) => {
    if (v === null) return void (pen = false);
    d += `${pen ? "L" : "M"}${(i * dx).toFixed(1)},${(H - (v / max) * H).toFixed(1)}`;
    pen = true;
  });
  return d;
}

function Panel({ view, p, cards }: { view: View; p: (typeof PANELS)[number]; cards: Card[] }) {
  const top: Top[] = view.top[p.m];
  if (!top.length)
    return (
      <div className="mpanel" data-motion="fade">
        <h3>{p.title}</h3>
        <p className="merr">No session is using any now.</p>
      </div>
    );
  const max = Math.max(1, ...top.flatMap((t) => t.series.map((v) => v ?? 0)));
  const now = view.totals[p.m].at(-1) ?? 0;
  return (
    <div className="mpanel" data-motion="fade">
      <h3>
        {p.title} <span>{p.total(view, now)}</span>
      </h3>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {top.map((t, i) => (
          <path key={t.id} d={line(t.series, max)} style={{ stroke: `var(--oh-graph-${i + 1})` }} />
        ))}
      </svg>
      <ol aria-label={`Top 5 sessions by ${p.title.toLowerCase()}`}>
        {top.map((t, i) => {
          // a session with a card opens that card's window (its processes); one without opens its app
          const card = cards.find((c) => c.app?.id === t.id);
          return (
            <li key={t.id}>
              <a href={card ? `/#card=${card.session}` : appOf(t.id)?.href} title={card ? `Open the card ${card.title || card.session}` : `Open ${t.name} in ${appOf(t.id)?.name ?? "its app"}`}>
                <i style={{ background: `var(--oh-graph-${i + 1})` }} aria-hidden="true" />
                <span className="mname">{t.name}</span>
                <span className="mval">{p.one(view, t.now)}</span>
              </a>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The panel's shape while the first answer is on its way (APP-GUIDE "Loading skeleton"). */
function PanelBones({ title }: { title: string }) {
  return (
    <div className="mpanel skel" aria-busy="true">
      <span className="sr-only">Loading {title.toLowerCase()} by session…</span>
      <h3>
        {title} <i className="bone small" style={{ width: "3rem" }} />
      </h3>
      <i className="bone graph" />
      <ol aria-hidden="true">
        {[9, 7, 8, 6, 7].map((w, i) => (
          <li key={i}>
            <span><i className="bone small" style={{ width: 8 }} /><i className="bone small" style={{ width: `${w}rem` }} /><i className="bone small" style={{ width: "2.5rem" }} /></span>
          </li>
        ))}
      </ol>
    </div>
  );
}

type Feed = { view: View | null; err: string };
// one request every 3 seconds for all four boxes, however many are shown
let feed: Feed = { view: null, err: "" };
const subs = new Set<(f: Feed) => void>();
let timer = 0;
function subscribe(apiKey: string, fn: (f: Feed) => void) {
  subs.add(fn);
  fn(feed);
  if (subs.size === 1) {
    const load = () =>
      fetch("/api/machine", { headers: { "X-Dashboard-Key": apiKey } })
        .then(async (r) => (feed = r.ok ? { view: await r.json(), err: "" } : { ...feed, err: "Could not read the sessions." }))
        .catch(() => (feed = { ...feed, err: "Could not reach the dashboard." }))
        .then(() => subs.forEach((f) => f(feed)));
    load();
    timer = window.setInterval(load, 3000);
  }
  return () => {
    subs.delete(fn);
    if (!subs.size) clearInterval(timer);
  };
}

/** One measure: the Claude and Codex sessions using the most of it now, its top 5 over the last minutes. Needs the key. */
function usage(m: Measure) {
  const p = PANELS.find((x) => x.m === m)!;
  return function Usage({ apiKey, cards }: WidgetProps) {
    const [f, setF] = useState<Feed>(feed);
    useEffect(() => (apiKey ? subscribe(apiKey, setF) : undefined), [apiKey]);
    if (!apiKey) return null;
    return (
      <section className="stat machine" aria-label={`Top 5 sessions by ${p.title.toLowerCase()}`}>
        {f.err && <p className="merr" role="alert">{f.err}</p>}
        {f.view ? <Panel view={f.view} p={p} cards={cards} /> : <PanelBones title={p.title} />}
      </section>
    );
  };
}

export const Cpu = Object.assign(usage("cpu"), { id: "cpu", title: "CPU", span: 2 });
export const Memory = Object.assign(usage("mem"), { id: "memory", title: "Memory", span: 2 });
export const Disk = Object.assign(usage("disk"), { id: "disk", title: "Disk", span: 2 });
export const Network = Object.assign(usage("net"), { id: "network", title: "Network", span: 2 });

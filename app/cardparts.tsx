"use client";
// The card window, the process view on the back of a working card, and the hold-to-reset done counter.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Proc } from "../lib/procs";
import { sortProcs, type SortKey } from "../lib/procsort";
import { Icon } from "./parts";

/** A card's body in a window that almost fills the page. Escape or the close button closes it. */
export function CardModal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className="modal card-modal" aria-label={title} onClose={onClose} data-motion="fade">
      <div className="modal-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={() => ref.current?.close()} aria-label="Close" title="Close">
          <Icon name="x" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function bytes(n: number | null): string {
  if (n === null) return "–";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) (n /= 1024), i++;
  return `${i ? n.toFixed(n < 10 ? 1 : 0) : Math.round(n)} ${u[i]}`;
}

const sum = (ps: Proc[], k: "read" | "written" | "netIn" | "netOut") => (ps.some((p) => p[k] !== null) ? ps.reduce((t, p) => t + (p[k] ?? 0), 0) : null);
const SHOWN = 12;

/** In an open working card: what its session runs now, read every 2 seconds. Disk and network are totals since each process started. */
export function ProcView({ session, apiKey }: { session: string; apiKey: string }) {
  const [procs, setProcs] = useState<Proc[] | null>(null);
  const [err, setErr] = useState("");
  const [order, setOrder] = useState<SortKey | null>(null);
  useEffect(() => {
    let off = false;
    const load = () =>
      fetch(`/api/procs/${session}`, { headers: { "X-Dashboard-Key": apiKey } })
        .then(async (r) => {
          if (off) return;
          if (!r.ok) return setErr(r.status === 403 ? "Wrong or missing key." : "Could not read the processes.");
          setErr("");
          setProcs((await r.json()).procs);
        })
        .catch(() => !off && setErr("Could not reach the dashboard."));
    load();
    const t = setInterval(load, 2000);
    return () => {
      off = true;
      clearInterval(t);
    };
  }, [session, apiKey]);
  const cpu = procs?.reduce((t, p) => t + p.cpu, 0) ?? 0;
  const mem = procs?.reduce((t, p) => t + p.mem, 0) ?? 0;
  const totals = procs?.length
    ? ([
        ["cpu", "CPU", `${cpu.toFixed(1)}%`],
        ["mem", "Memory", bytes(mem)],
        ["read", "Disk read", bytes(sum(procs, "read"))],
        ["written", "Disk written", bytes(sum(procs, "written"))],
        ["netIn", "Network in", bytes(sum(procs, "netIn"))],
        ["netOut", "Network out", bytes(sum(procs, "netOut"))],
      ] as const)
    : [];
  return (
    <section className="procs" aria-label="Processes">
      <h3>{procs ? (procs.length ? `${procs.length} process${procs.length === 1 ? "" : "es"} running` : "Nothing running") : "Reading processes…"}</h3>
      {err && <p className="warn" role="alert"><Icon name="warning" />{err}</p>}
      {!procs && !err && <div className="skeleton" aria-hidden="true" />}
      {!!procs?.length && (
        <>
          <div className="stats" aria-label="Totals. Select one to sort the processes by it, low to high">
            {totals.map(([key, label, value]) => (
              <button key={key} type="button" className="stat" aria-pressed={order === key} title={order === key ? "Back to the normal order" : `Sort by ${label.toLowerCase()}, low to high`} onClick={() => setOrder(order === key ? null : key)}>
                <b>{value}</b>
                <span>{label}{order === key && <Icon name="up" />}</span>
              </button>
            ))}
          </div>
          <ul className="ptiles">
            {sortProcs(procs, order).slice(0, SHOWN).map((p) => (
              <li key={p.pid} className="ptile" title={p.command}>
                <div className="ptile-head">
                  <b>{p.name || p.command.split(" ")[0]}</b>
                  <span>pid {p.pid}</span>
                </div>
                <dl className="pfacts">
                  <div><dt>CPU</dt><dd>{p.cpu.toFixed(1)}%</dd></div>
                  <div><dt>Memory</dt><dd>{bytes(p.mem)}</dd></div>
                  <div><dt>Disk read / written</dt><dd>{bytes(p.read)} / {bytes(p.written)}</dd></div>
                  <div><dt>Network in / out</dt><dd>{bytes(p.netIn)} / {bytes(p.netOut)}</dd></div>
                </dl>
              </li>
            ))}
          </ul>
          {procs.length > SHOWN && <p className="meta"><span>and {procs.length - SHOWN} more</span></p>}
        </>
      )}
    </section>
  );
}

/** The done count, as a hold-to-confirm button (APP-GUIDE "Hold-to-confirm button"): held for `time`, it resets the count. */
type HoldProps = { label: string; title: string; busy: string; done: string; failed: string; time?: number; action: () => Promise<boolean> };
export function HoldButton({ label, title, busy, done, failed, time = 1500, action }: HoldProps) {
  const [state, setState] = useState<"idle" | "holding" | "busy">("idle");
  const [said, setSaid] = useState("");
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const start = () => {
    if (state !== "idle") return false;
    setState("holding");
    setSaid("Keep holding…");
    timer.current = window.setTimeout(async () => {
      timer.current = 0;
      setState("busy");
      setSaid(busy);
      const ok = await action().catch(() => false);
      setState("idle");
      setSaid(ok ? done : failed);
    }, time);
    return true;
  };
  const stop = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = 0;
    setState("idle");
    setSaid("Cancelled. Hold the button until it fills.");
  };
  const isKey = (e: KeyboardEvent) => e.key === " " || e.key === "Enter";
  return (
    <>
      <button
        type="button"
        className="btn quiet hold"
        style={{ ["--hold-time" as string]: `${time}ms` }}
        data-holding={state === "holding" ? "" : undefined}
        aria-busy={state === "busy" || undefined}
        aria-disabled={state === "busy" || undefined}
        aria-describedby="hold-reset-note hold-reset-status"
        title={title}
        onPointerDown={(e: PointerEvent<HTMLButtonElement>) => e.button === 0 && start() && e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onBlur={stop}
        onKeyDown={(e) => {
          if (!isKey(e)) return;
          e.preventDefault();
          if (!e.repeat) start();
        }}
        onKeyUp={(e) => {
          if (!isKey(e)) return;
          e.preventDefault();
          stop();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="hold-fill" aria-hidden="true" />
        <span className="hold-label">
          {state === "busy" ? (
            <>
              <svg data-slot="spinner" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg> {busy}
            </>
          ) : state === "holding" ? "Keep holding…" : label}
        </span>
      </button>
      <span className="sr-only" id="hold-reset-note">{title}</span>
      <span className="sr-only" role="status" id="hold-reset-status">{said}</span>
    </>
  );
}

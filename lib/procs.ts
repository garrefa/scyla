// The processes a Claude session or Codex thread is running now, with CPU, memory, disk and network for each. No admin rights needed for your own processes.
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { CODEX_ID } from "./links.ts";
import { linuxSnap } from "./procs-linux.ts";
import { redact, sessionIdOf, type Proc, type Run, type Snap } from "./procs-snap.ts";
import { winSnap } from "./procs-win.ts";

export type { Proc, Run };
export { redact };

const run: Run = (file, args) =>
  new Promise((ok, fail) => execFile(file, args, { timeout: 10_000, maxBuffer: 64 * 1024 * 1024 }, (e, out) => (e ? fail(e) : ok(out))));

const PYTHON = process.env.DASHBOARD_PYTHON || "/usr/bin/python3";
// proc_pid_rusage(RUSAGE_INFO_V2): after the 16-byte uuid, u64 fields; 7 is phys_footprint (Activity Monitor's Memory), 16 and 17 are disk bytes read and written
const RUSAGE = `import ctypes,json,sys
l=ctypes.CDLL("/usr/lib/libproc.dylib");o={}
for p in sys.argv[1:]:
  b=(ctypes.c_uint64*40)()
  if l.proc_pid_rusage(int(p),2,ctypes.byref(b))==0:o[p]=[b[2+7],b[2+16],b[2+17]]
print(json.dumps(o))`;

const mac = (exec: Run) => process.platform === "darwin" || exec !== run;

/** The pids whose environment names this session, from `ps -E` output (the command line, then the environment). Nothing else of the environment is kept. */
export function rootsOf(psEnv: string, id: string): Set<number> {
  const name = CODEX_ID.test(id) ? "CODEX_THREAD_ID" : "CLAUDE_CODE_HOST_SESSION_ID";
  const mark = new RegExp(`(?:^|\\s)${name}=${id.replace(/[-]/g, "\\-")}(?:\\s|$)`);
  const out = new Set<number>();
  for (const line of psEnv.split("\n")) {
    const m = line.match(/^\s*(\d+)\s/);
    if (m && mark.test(line)) out.add(Number(m[1]));
  }
  return out;
}

function kids(pick: Set<number>, parent: Map<number, number>) {
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, ppid] of parent) if (!pick.has(pid) && pick.has(ppid)) pick.add(pid), (grew = true);
  }
}

function ofSession(snap: Snap, id: string): Proc[] {
  const pick = new Set([...snap.sessions].flatMap(([pid, s]) => (s === id ? [pid] : [])));
  kids(pick, new Map(snap.procs.map((p) => [p.pid, p.ppid])));
  return snap.procs.filter((p) => pick.has(p.pid)).sort((a, b) => b.cpu - a.cpu || b.mem - a.mem);
}

/** Every process of the session: the ones that name it and all they started. Null for an id that isn't a session. */
export async function sessionProcs(id: string, exec: Run = run): Promise<Proc[] | null> {
  if (!CODEX_ID.test(id) && !/^local_[0-9a-f-]{36}$/.test(id)) return null;
  if (!mac(exec)) return ofSession(await snap(exec), id);
  const [table, names, env] = await Promise.all([
    exec("/bin/ps", ["-axww", "-o", "pid=,ppid=,%cpu=,rss=,args="]),
    exec("/bin/ps", ["-ax", "-o", "pid=,comm="]),
    exec("/bin/ps", ["-E", "-axww", "-o", "pid=,command="]), // holds tokens: only matched here, never returned
  ]);
  const rows = psRows(table);
  const pick = rootsOf(env, id);
  kids(pick, new Map([...rows].map(([pid, r]) => [pid, r.ppid])));
  pick.forEach((p) => rows.has(p) || pick.delete(p));
  if (!pick.size) return [];
  return (await measure([...pick], rows, names, exec)).sort((a, b) => b.cpu - a.cpu || b.mem - a.mem);
}

type Row = { ppid: number; cpu: number; rss: number; args: string };
function psRows(table: string): Map<number, Row> {
  const rows = new Map<number, Row>();
  for (const l of table.split("\n")) {
    const m = l.match(/^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(.*)$/);
    if (m) rows.set(Number(m[1]), { ppid: Number(m[2]), cpu: Number(m[3]), rss: Number(m[4]) * 1024, args: m[5] });
  }
  return rows;
}

/** CPU and memory from ps, footprint and disk bytes from proc_pid_rusage, network bytes from nettop, for these pids. */
async function measure(pids: number[], rows: Map<number, Row>, names: string, exec: Run): Promise<Proc[]> {
  const comm = new Map(names.split("\n").flatMap((l) => {
    const m = l.match(/^\s*(\d+)\s+(.*)$/);
    return m ? [[Number(m[1]), path.basename(m[2])] as const] : [];
  }));
  const [usage, net] = await Promise.all([
    exec(PYTHON, ["-I", "-c", RUSAGE, ...pids.map(String)]).then((o) => JSON.parse(o) as Record<string, number[]>).catch(() => ({}) as Record<string, number[]>),
    exec("/usr/bin/nettop", ["-P", "-L", "1", "-x", "-n", "-J", "bytes_in,bytes_out"]).catch(() => ""), // -n: no name lookups, which take seconds
  ]);
  const bytes = new Map<number, [number, number]>();
  for (const l of net.split("\n")) {
    const m = l.match(/\.(\d+),(\d+),(\d+),/);
    if (m) bytes.set(Number(m[1]), [Number(m[2]), Number(m[3])]);
  }
  return pids.map((pid) => {
    const r = rows.get(pid)!, u = (usage as Record<string, number[]>)[pid], n = bytes.get(pid);
    return { pid, ppid: r.ppid, name: comm.get(pid) ?? "", command: redact(r.args), cpu: r.cpu, mem: u ? u[0] : r.rss, read: u ? u[1] : null, written: u ? u[2] : null, netIn: n ? n[0] : null, netOut: n ? n[1] : null };
  });
}

async function darwinSnap(exec: Run): Promise<Snap> {
  const [table, names, env] = await Promise.all([
    exec("/bin/ps", ["-axww", "-o", "pid=,ppid=,%cpu=,rss=,args="]),
    exec("/bin/ps", ["-ax", "-o", "pid=,comm="]),
    exec("/bin/ps", ["-E", "-axww", "-o", "pid=,command="]),
  ]);
  const rows = psRows(table);
  const procs = await measure([...rows.keys()], rows, names, exec);
  const sessions = new Map<number, string>();
  for (const line of env.split("\n")) {
    const pid = line.match(/^\s*(\d+)\s/), id = sessionIdOf(line);
    if (pid && id) sessions.set(Number(pid[1]), id);
  }
  return { procs, sessions };
}

async function snap(exec: Run): Promise<Snap> {
  if (mac(exec)) return darwinSnap(exec);
  if (process.platform === "linux") return linuxSnap();
  if (process.platform === "win32") return winSnap(exec);
  throw new Error(`usage graphs are not supported on ${process.platform}`);
}

/** Every process on the machine, measured. Processes of other users have no disk numbers. */
export async function allProcs(exec: Run = run): Promise<Proc[]> {
  if (!mac(exec)) return (await snap(exec)).procs;
  const [table, names] = await Promise.all([exec("/bin/ps", ["-axww", "-o", "pid=,ppid=,%cpu=,rss=,args="]), exec("/bin/ps", ["-ax", "-o", "pid=,comm="])]);
  const rows = psRows(table);
  return measure([...rows.keys()], rows, names, exec);
}

// ---- the machine widget: the sessions that use the most CPU, memory, disk and network, over the last few minutes

export const MEASURES = ["cpu", "mem", "disk", "net"] as const;
export type Measure = (typeof MEASURES)[number];
type Values = Record<Measure, Map<string, number>>;
/** One reading per pid: CPU %, memory bytes, disk and network bytes per second against the previous reading (none on the first, or when unknown). */
export type Reading = { at: number; raw: Map<number, Proc>; values: Values };
/** One sample of the widget: the readings added up per session. */
export type Sample = { at: number; values: Values };
export type Top = { id: string; name: string; now: number; series: (number | null)[] };
export type Machine = { times: number[]; cores: number; memTotal: number; totals: Record<Measure, number[]>; top: Record<Measure, Top[]> };

const empty = (): Values => ({ cpu: new Map(), mem: new Map(), disk: new Map(), net: new Map() });
const ioOf = (p: Proc | undefined, a: "read" | "netIn", b: "written" | "netOut") => (p && p[a] !== null && p[b] !== null ? p[a]! + p[b]! : null);

/** Turns a fresh measurement into a reading, with disk and network as rates against the previous one. */
export function toReading(procs: Proc[], at: number, prev?: Reading): Reading {
  const r: Reading = { at, raw: new Map(), values: empty() };
  const dt = prev ? (at - prev.at) / 1000 : 0;
  for (const p of procs) {
    const k = String(p.pid);
    r.raw.set(p.pid, p);
    r.values.cpu.set(k, p.cpu);
    r.values.mem.set(k, p.mem);
    const old = prev?.raw.get(p.pid);
    for (const [m, a, b] of [["disk", "read", "written"], ["net", "netIn", "netOut"]] as const) {
      const now = ioOf(p, a, b), then = ioOf(old, a, b);
      if (dt > 0 && now !== null && then !== null && now >= then) r.values[m].set(k, (now - then) / dt);
    }
  }
  return r;
}

/** Which session each pid belongs to: the session id in its own environment, else its parent's. Nothing else of the environment is kept. */
export function owners(psEnv: string, procs: Proc[]): Map<number, string> {
  const own = new Map<number, string>();
  for (const line of psEnv.split("\n")) {
    const pid = line.match(/^\s*(\d+)\s/), id = sessionIdOf(line);
    if (pid && id) own.set(Number(pid[1]), id);
  }
  return ownersOf(own, procs);
}

function ownersOf(own: Map<number, string>, procs: Proc[]): Map<number, string> {
  const parent = new Map(procs.map((p) => [p.pid, p.ppid]));
  const find = (pid: number, depth = 0): string | undefined => own.get(pid) ?? (depth < 64 && parent.has(pid) ? find(parent.get(pid)!, depth + 1) : undefined);
  return new Map(procs.flatMap((p) => { const o = find(p.pid); return o ? [[p.pid, o] as const] : []; }));
}

/** A reading added up per session; processes of no session are left out. */
export function bySession(r: Reading, owner: Map<number, string>): Sample {
  const values = empty();
  for (const m of MEASURES)
    for (const [pid, v] of r.values[m]) {
      const id = owner.get(Number(pid));
      if (id) values[m].set(id, (values[m].get(id) ?? 0) + v);
    }
  return { at: r.at, values };
}

/** The view the widget draws: the sessions' totals over time, and for each measure the 5 biggest sessions now with their history. */
export function summarize(samples: Sample[], cores: number, memTotal: number, titles: Map<string, string>): Machine {
  const last = samples[samples.length - 1];
  const sum = (m: Map<string, number>) => [...m.values()].reduce((t, v) => t + v, 0);
  const totals = Object.fromEntries(MEASURES.map((m) => [m, samples.map((s) => (m === "cpu" ? sum(s.values.cpu) / cores : sum(s.values[m])))])) as Record<Measure, number[]>;
  const top = Object.fromEntries(
    MEASURES.map((m) => [
      m,
      [...(last?.values[m] ?? new Map<string, number>())]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([id, now]) => ({ id, name: titles.get(id) || `${CODEX_ID.test(id) ? "Codex" : "Claude"} session`, now, series: samples.map((s) => s.values[m].get(id) ?? null) })),
    ]),
  ) as Record<Measure, Top[]>;
  return { times: samples.map((s) => s.at), cores, memTotal, totals, top };
}

const KEEP = 3 * 60_000; // history shown: the last 3 minutes the page was open
let samples: Sample[] = [];
let reading: Reading | undefined;
let pending: Promise<Machine> | null = null;
let lastView: Machine | null = null;

/** Samples the machine at most every 2 seconds, however many pages ask, and keeps 3 minutes of history in memory. */
export function machine(titles: () => Map<string, string>, exec: Run = run): Promise<Machine> {
  if (lastView && reading && Date.now() - reading.at < 2000) return Promise.resolve(lastView);
  pending ??= snap(exec) // the environment holds tokens: only the session id is matched
    .then((got) => {
      const at = Date.now();
      reading = toReading(got.procs, at, reading && at - reading.at < 30_000 ? reading : undefined);
      samples = [...samples.filter((s) => at - s.at < KEEP), bySession(reading, ownersOf(got.sessions, got.procs))];
      return (lastView = summarize(samples, os.cpus().length, os.totalmem(), titles()));
    })
    .finally(() => (pending = null));
  return pending;
}

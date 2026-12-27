// Windows process snapshot. A short Python helper reads the process list; this file turns it into Proc rows.
import path from "node:path";
import { redact, type Proc, type Run, type Snap } from "./procs-snap.ts";

export type { Snap };
export type WinRow = { pid: number; ppid: number; name: string; command: string; cpuTime: number; mem: number; read: number | null; written: number | null; claude: string | null; codex: string | null };

const CLAUDE = /^local_[0-9a-f-]{36}$/;
const CODEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Tick = { time: number; at: number };
let prev = new Map<number, Tick>();
let last: { at: number; snap: Snap } | undefined;

export function sessionOf(row: WinRow): string | undefined {
  if (row.codex && CODEX.test(row.codex)) return row.codex;
  if (row.claude && CLAUDE.test(row.claude)) return row.claude;
  return undefined;
}

export function rowsToSnap(rows: WinRow[], at: number): Snap {
  const sessions = new Map<number, string>();
  const next = new Map<number, Tick>();
  const procs = rows.map((row) => {
    const id = sessionOf(row);
    if (id) sessions.set(row.pid, id);
    const old = prev.get(row.pid);
    const cpu = old && at > old.at && row.cpuTime >= old.time ? (100 * (row.cpuTime - old.time)) / ((at - old.at) / 1000) : 0;
    next.set(row.pid, { time: row.cpuTime, at });
    return {
      pid: row.pid,
      ppid: row.ppid,
      name: row.name,
      command: redact(row.command || row.name),
      cpu,
      mem: row.mem,
      read: row.read,
      written: row.written,
      netIn: null,
      netOut: null,
    } satisfies Proc;
  });
  prev = next;
  return { procs, sessions };
}

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function helper(exec: Run): Promise<WinRow[]> {
  const script = path.join(process.cwd(), "lib", "procs_win.py");
  const bins = process.env.DASHBOARD_PYTHON ? [process.env.DASHBOARD_PYTHON] : ["python3", "python"];
  let last: unknown;
  for (const bin of bins) {
    try {
      return JSON.parse(await exec(bin, ["-I", script])) as WinRow[];
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("could not read Windows processes");
}

export async function winSnap(exec: Run): Promise<Snap> {
  if (last && Date.now() - last.at < 200) return last.snap;
  if (!prev.size) {
    rowsToSnap(await helper(exec), Date.now());
    await sleep(150);
  }
  const snap = rowsToSnap(await helper(exec), Date.now());
  last = { at: Date.now(), snap };
  return snap;
}

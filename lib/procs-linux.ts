// Linux process snapshot from /proc. No admin rights needed for this user's processes.
import fs from "node:fs";
import { redact, sessionIdOf, type Proc, type Snap } from "./procs-snap.ts";

export type { Snap };

const PAGE = 4096;
const HZ = 100; // USER_HZ on Linux

type Tick = { ticks: number; at: number };
let prev = new Map<number, Tick>();
let last: { at: number; snap: Snap } | undefined;

/** pid, name, ppid, utime, stime and rss pages from one /proc/<pid>/stat line. */
export function parseStat(text: string): { pid: number; name: string; ppid: number; ticks: number; rssPages: number } | null {
  const open = text.indexOf("("), close = text.lastIndexOf(")");
  if (open < 0 || close < open) return null;
  const pid = Number(text.slice(0, open).trim());
  const rest = text.slice(close + 2).trim().split(/\s+/);
  // rest[0] is state; fields after the command name: 1 ppid, 11 utime, 12 stime, 21 rss
  if (!pid || rest.length < 22) return null;
  return { pid, name: text.slice(open + 1, close), ppid: Number(rest[1]), ticks: Number(rest[11]) + Number(rest[12]), rssPages: Number(rest[21]) };
}

function read(file: string): string | null {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

function commandOf(pid: number, name: string): string {
  const raw = read(`/proc/${pid}/cmdline`);
  if (!raw) return name;
  const args = raw.replace(/\0+$/, "").split("\0").filter(Boolean).join(" ");
  return args || name;
}

function diskOf(pid: number): { read: number; written: number } | null {
  const io = read(`/proc/${pid}/io`);
  if (!io) return null;
  const r = io.match(/^read_bytes:\s+(\d+)/m), w = io.match(/^write_bytes:\s+(\d+)/m);
  return r && w ? { read: Number(r[1]), written: Number(w[1]) } : null;
}

function memOf(pid: number, rssPages: number): number {
  const status = read(`/proc/${pid}/status`);
  const kb = status?.match(/^VmRSS:\s+(\d+)/m);
  return kb ? Number(kb[1]) * 1024 : rssPages * PAGE;
}

function cpuOf(pid: number, ticks: number, at: number): number {
  const old = prev.get(pid);
  if (!old || at <= old.at || ticks < old.ticks) return 0;
  return (100 * (ticks - old.ticks)) / HZ / ((at - old.at) / 1000);
}

function listPids(): number[] {
  return fs.readdirSync("/proc").flatMap((n) => (/^\d+$/.test(n) ? [Number(n)] : []));
}

function readOne(pid: number, at: number, sessions: Map<number, string>): { proc: Proc; tick: Tick } | null {
  const stat = parseStat(read(`/proc/${pid}/stat`) ?? "");
  if (!stat) return null;
  const env = read(`/proc/${pid}/environ`);
  const id = env ? sessionIdOf(env.replace(/\0/g, " ")) : undefined;
  if (id) sessions.set(pid, id);
  const disk = diskOf(pid);
  return {
    tick: { ticks: stat.ticks, at },
    proc: {
      pid,
      ppid: stat.ppid,
      name: stat.name,
      command: redact(commandOf(pid, stat.name)),
      cpu: cpuOf(pid, stat.ticks, at),
      mem: memOf(pid, stat.rssPages),
      read: disk ? disk.read : null,
      written: disk ? disk.written : null,
      netIn: null,
      netOut: null,
    },
  };
}

function capture(at: number): Snap {
  const sessions = new Map<number, string>();
  const next = new Map<number, Tick>();
  const procs: Proc[] = [];
  for (const pid of listPids()) {
    const row = readOne(pid, at, sessions);
    if (!row) continue;
    next.set(pid, row.tick);
    procs.push(row.proc);
  }
  prev = next;
  return { procs, sessions };
}

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Every process this user can see. The first call waits a moment so CPU is a recent share, not zero. */
export async function linuxSnap(): Promise<Snap> {
  if (last && Date.now() - last.at < 200) return last.snap;
  if (!prev.size) {
    capture(Date.now());
    await sleep(150);
  }
  const snap = capture(Date.now());
  last = { at: Date.now(), snap };
  return snap;
}

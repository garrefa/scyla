// The processes a Claude session or Codex thread is running now, with CPU, memory, disk and network for each. macOS only; no admin rights needed for your own processes.
import { execFile } from "node:child_process";
import path from "node:path";
import { CODEX_ID } from "./links.ts";

export type Proc = { pid: number; ppid: number; name: string; command: string; cpu: number; mem: number; read: number | null; written: number | null; netIn: number | null; netOut: number | null };
export type Run = (file: string, args: string[]) => Promise<string>;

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

/** Hides what looks like a secret in a command line, and keeps it short. */
export function redact(command: string): string {
  return command
    .replace(/((?:token|key|secret|password|passwd|auth|bearer)[\w-]*[=:\s]+)\S+/gi, "$1•••")
    .replace(/\b[A-Za-z0-9_\-+/]{32,}={0,2}/g, "•••")
    .slice(0, 300);
}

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

/** Every process of the session: the ones that name it and all they started. Null for an id that isn't a session. */
export async function sessionProcs(id: string, exec: Run = run): Promise<Proc[] | null> {
  if (!CODEX_ID.test(id) && !/^local_[0-9a-f-]{36}$/.test(id)) return null;
  const [table, names, env] = await Promise.all([
    exec("/bin/ps", ["-axww", "-o", "pid=,ppid=,%cpu=,rss=,args="]),
    exec("/bin/ps", ["-ax", "-o", "pid=,comm="]),
    exec("/bin/ps", ["-E", "-axww", "-o", "pid=,command="]), // holds tokens: only matched here, never returned
  ]);
  const rows = new Map<number, { ppid: number; cpu: number; rss: number; args: string }>();
  for (const l of table.split("\n")) {
    const m = l.match(/^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(.*)$/);
    if (m) rows.set(Number(m[1]), { ppid: Number(m[2]), cpu: Number(m[3]), rss: Number(m[4]) * 1024, args: m[5] });
  }
  const comm = new Map(names.split("\n").flatMap((l) => {
    const m = l.match(/^\s*(\d+)\s+(.*)$/);
    return m ? [[Number(m[1]), path.basename(m[2])] as const] : [];
  }));
  const pick = rootsOf(env, id);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, r] of rows) if (!pick.has(pid) && pick.has(r.ppid)) pick.add(pid), (grew = true);
  }
  pick.forEach((p) => rows.has(p) || pick.delete(p));
  if (!pick.size) return [];
  const pids = [...pick];
  const [usage, net] = await Promise.all([
    exec(PYTHON, ["-I", "-c", RUSAGE, ...pids.map(String)]).then((o) => JSON.parse(o) as Record<string, number[]>).catch(() => ({}) as Record<string, number[]>),
    exec("/usr/bin/nettop", ["-P", "-L", "1", "-x", "-n", "-J", "bytes_in,bytes_out"]).catch(() => ""), // -n: no name lookups, which take seconds
  ]);
  const bytes = new Map<number, [number, number]>();
  for (const l of net.split("\n")) {
    const m = l.match(/\.(\d+),(\d+),(\d+),/);
    if (m) bytes.set(Number(m[1]), [Number(m[2]), Number(m[3])]);
  }
  return pids
    .map((pid) => {
      const r = rows.get(pid)!, u = (usage as Record<string, number[]>)[pid], n = bytes.get(pid);
      return { pid, ppid: r.ppid, name: comm.get(pid) ?? "", command: redact(r.args), cpu: r.cpu, mem: u ? u[0] : r.rss, read: u ? u[1] : null, written: u ? u[2] : null, netIn: n ? n[0] : null, netOut: n ? n[1] : null };
    })
    .sort((a, b) => b.cpu - a.cpu || b.mem - a.mem);
}

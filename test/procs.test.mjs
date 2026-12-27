import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { bySession, machine, owners, redact, rootsOf, sessionProcs, summarize, toReading } from "../lib/procs.ts";
import { parseStat } from "../lib/procs-linux.ts";
import { rowsToSnap } from "../lib/procs-win.ts";

const APP = "local_00000000-0000-4000-8000-000000000001";
const OTHER = "local_00000000-0000-4000-8000-000000000002";
const CODEX = "01a2ae7c-0000-7000-8000-000000000001";

test("command lines lose what looks like a secret", () => {
  assert.equal(redact("curl -H token=abc123 x"), "curl -H token=••• x");
  assert.equal(redact("tool --api-key sk-1 --password hunter2"), "tool --api-key ••• --password •••");
  assert.equal(redact("git push " + "a".repeat(40)), "git push •••");
  assert.equal(redact("ab ".repeat(200)).length, 300);
});

test("roots: the processes whose environment names the session, exactly", () => {
  const env = [
    ` 10 claude --args-from-env HOME=/h CLAUDE_CODE_HOST_SESSION_ID=${APP} CLAUDE_CODE_OAUTH_TOKEN=secret`,
    ` 11 claude --args-from-env CLAUDE_CODE_HOST_SESSION_ID=${APP}9`,
    ` 12 claude CLAUDE_CODE_HOST_SESSION_ID=${OTHER}`,
    ` 13 zsh CODEX_THREAD_ID=${CODEX}`,
  ].join("\n");
  assert.deepEqual([...rootsOf(env, APP)], [10]);
  assert.deepEqual([...rootsOf(env, CODEX)], [13]);
});

test("a session's processes, with CPU, memory, disk and network", async () => {
  const out = {
    "/bin/ps -axww -o pid=,ppid=,%cpu=,rss=,args=": ["   10     1  5.0  1000 claude --args-from-env", "   20    10  1.5   200 /bin/zsh -c npm test token=abc", "   30    20 40.0  3000 node build.js", "   40     1  9.0   100 other"].join("\n"),
    "/bin/ps -ax -o pid=,comm=": ["   10 /Applications/x/claude", "   20 /bin/zsh", "   30 /usr/local/bin/node", "   40 other"].join("\n"),
    "/bin/ps -E -axww -o pid=,command=": [` 10 claude CLAUDE_CODE_HOST_SESSION_ID=${APP} TOKEN=t`, " 40 other"].join("\n"),
    "/usr/bin/nettop": ",bytes_in,bytes_out,\nclaude.10,500,900,\nnode.30,7,8,\n",
  };
  const calls = [];
  const exec = async (file, args) => {
    calls.push(file);
    if (file.endsWith("python3")) return JSON.stringify({ 10: [5_000_000, 100, 200], 30: [9_000_000, 300, 400] });
    return out[file === "/usr/bin/nettop" ? file : [file, ...args].join(" ")] ?? "";
  };
  const procs = await sessionProcs(APP, exec);
  assert.deepEqual(procs.map((p) => p.pid), [30, 10, 20]); // busiest first; 40 isn't the session's
  assert.deepEqual(procs[0], { pid: 30, ppid: 20, name: "node", command: "node build.js", cpu: 40, mem: 9_000_000, read: 300, written: 400, netIn: 7, netOut: 8 });
  assert.equal(procs[2].command, "/bin/zsh -c npm test token=•••");
  assert.deepEqual([procs[2].mem, procs[2].read, procs[2].netIn], [200 * 1024, null, null]); // no disk numbers: falls back to ps memory
  assert.ok(!JSON.stringify(procs).includes("TOKEN=t"));
  assert.equal(await sessionProcs("not-a-session", exec), null);
  assert.deepEqual(await sessionProcs(OTHER, exec), []);
});

test("machine: rates per process, added up per session, and the top 5 sessions of each measure with their history", () => {
  const p = (pid, ppid, cpu, mem, io) => ({ pid, ppid, name: `p${pid}`, command: "", cpu, mem, read: io, written: io === null ? null : 0, netIn: io, netOut: io === null ? null : 0 });
  const a = toReading([p(10, 1, 10, 100, 0), p(11, 10, 5, 50, 1000)], 0);
  assert.equal(a.values.disk.size, 0); // no rates on the first reading
  const procs = [p(10, 1, 20, 100, 2000), p(11, 10, 5, 50, 500), p(12, 11, 1, 10, null), p(20, 1, 3, 30, null), p(30, 1, 50, 999, null)];
  const b = toReading(procs, 2000, a);
  assert.deepEqual([...b.values.disk], [["10", 1000]]); // 2000 bytes in 2 s; pid 11 went backwards (a new process), 12 has no numbers

  const env = [` 10 claude CLAUDE_CODE_HOST_SESSION_ID=${APP} CLAUDE_CODE_OAUTH_TOKEN=secret`, ` 20 zsh CODEX_THREAD_ID=${CODEX}`, " 30 other HOME=/h"].join("\n");
  const own = owners(env, procs);
  assert.deepEqual([...own], [[10, APP], [11, APP], [12, APP], [20, CODEX]]); // children belong to their parent's session; 30 to none
  assert.ok(![...own.values()].some((v) => v.includes("secret")));

  const v = summarize([bySession(a, own), bySession(b, own)], 4, 1e9, new Map([[APP, "Build the app"]]));
  assert.deepEqual(v.times, [0, 2000]);
  assert.deepEqual(v.totals.cpu, [15 / 4, (20 + 5 + 1 + 3) / 4]); // pid 30 is no session's
  assert.deepEqual(v.top.cpu, [
    { id: APP, name: "Build the app", now: 26, series: [15, 26] },
    { id: CODEX, name: "Codex session", now: 3, series: [null, 3] },
  ]);
  assert.deepEqual(v.top.disk.map((t) => [t.id, t.now]), [[APP, 1000]]);
});

test("linux stat lines keep pid, parent, name and cpu ticks", () => {
  const row = parseStat("42 (node helper) S 7 1 1 0 -1 4194304 100 0 0 0 12 8 0 0 20 0 1 0 99 1000 50");
  assert.deepEqual(row, { pid: 42, name: "node helper", ppid: 7, ticks: 20, rssPages: 50 });
  assert.equal(parseStat("not a stat line"), null);
});

test("windows rows become a snapshot with a session id and no other environment", () => {
  const snap = rowsToSnap([
    { pid: 10, ppid: 1, name: "claude.exe", command: "claude.exe --token secretvalue", cpuTime: 1, mem: 1000, read: 4, written: 5, claude: APP, codex: null },
    { pid: 11, ppid: 10, name: "node.exe", command: "node.exe build.js", cpuTime: 0.2, mem: 500, read: 1, written: 1, claude: null, codex: null },
  ], 1000);
  assert.equal(snap.sessions.get(10), APP);
  assert.equal(snap.sessions.has(11), false);
  assert.equal(snap.procs[0].command, "claude.exe --token •••");
  assert.deepEqual([snap.procs[0].read, snap.procs[0].written, snap.procs[0].netIn], [4, 5, null]);
});

test("linux reads this process and a session child from /proc", { skip: process.platform !== "linux" }, async () => {
  const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 4000)"], {
    env: { ...process.env, CLAUDE_CODE_HOST_SESSION_ID: APP, CLAUDE_CODE_OAUTH_TOKEN: "secret-token-value" },
    stdio: "ignore",
  });
  try {
    await new Promise((ok) => setTimeout(ok, 200));
    const procs = await sessionProcs(APP);
    assert.ok(procs?.some((p) => p.pid === child.pid));
    const mine = procs.find((p) => p.pid === child.pid);
    assert.ok(mine.mem > 0);
    assert.ok(mine.read !== null && mine.written !== null);
    assert.ok(!JSON.stringify(procs).includes("secret-token-value"));
    const view = await machine(() => new Map([[APP, "Linux session"]]));
    assert.ok(view.times.length >= 1);
    assert.ok(view.top.mem.some((t) => t.id === APP && t.name === "Linux session"));
  } finally {
    child.kill();
  }
});

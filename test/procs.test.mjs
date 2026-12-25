import assert from "node:assert/strict";
import { test } from "node:test";
import { redact, rootsOf, sessionProcs } from "../lib/procs.ts";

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

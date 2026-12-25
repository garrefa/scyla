import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { codexActivity, lastActivity, prProblems, stuckWork } from "../lib/stuck.ts";
import { codexState, tid } from "./codex-state.mjs";

const open = (more) => ({ state: "opened", has_conflicts: false, head_pipeline: { status: "success" }, ...more });

test("open merge request problems", () => {
  assert.deepEqual(prProblems(open()), []);
  assert.deepEqual(prProblems(open({ has_conflicts: true, head_pipeline: { status: "failed" } })), ["has a failed check", "has a merge conflict"]);
  assert.deepEqual(prProblems(open({ head_pipeline: null })), []);
  assert.deepEqual(prProblems({ state: "merged", has_conflicts: true }), []);
});

test("cards: PR reasons, and idle only for working cards past 15 minutes", async () => {
  const now = 100 * 60_000;
  const links = [{ label: "PR", url: "https://gitlab.com/o/r/-/merge_requests/7" }, { label: "Page", url: "../x.html" }];
  const cards = [
    { session: "quiet", status: "working", app: { id: "a" }, links },
    { session: "busy", status: "working", app: { id: "b" } },
    { session: "waiting", status: "waiting", app: { id: "a" } },
    { session: "noapp", status: "working" },
  ];
  const got = await stuckWork(cards, async () => open({ has_conflicts: true }), (id) => (id === "a" ? now - 16 * 60_000 : now - 15 * 60_000), now);
  assert.deepEqual(got, { quiet: ["PR#7 has a merge conflict", "Session idle 16 min"] });
});

test("last activity: the newest of the app record, the transcript and subagent files", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "stuck-"));
  const id = "local_00000000-0000-0000-0000-000000000000";
  const cli = "11111111-1111-1111-1111-111111111111";
  const store = path.join(home, "Library/Application Support/Claude/claude-code-sessions/a/b");
  const sub = path.join(home, ".claude/projects/p", cli, "subagents");
  fs.mkdirSync(store, { recursive: true });
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(store, `${id}.json`), JSON.stringify({ lastActivityAt: 1000, cliSessionId: cli }));
  for (const [f, t] of [[path.join(sub, "..", "..", `${cli}.jsonl`), 2], [path.join(sub, "agent.jsonl"), 3]]) {
    fs.writeFileSync(f, "");
    fs.utimesSync(f, t, t);
  }
  fs.utimesSync(sub, 1, 1);
  assert.equal(lastActivity(id, home), 3000);
  assert.equal(lastActivity("../x", home), null);
  assert.equal(lastActivity(id.replace(/0/g, "2"), home), null);
  fs.rmSync(home, { recursive: true });
});

test("last activity of a Codex thread: the newest of its row, its log and the threads it spawned", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "stuck-"));
  const log = path.join(home, "rollout.jsonl"), childLog = path.join(home, "child.jsonl");
  for (const [f, t] of [[log, 2], [childLog, 5]]) {
    fs.writeFileSync(f, "");
    fs.utimesSync(f, t, t);
  }
  fs.mkdirSync(path.join(home, ".codex"));
  codexState([{ id: tid(1), at: 1000, log }, { id: tid(2), at: 4000, log: childLog, parent: tid(1) }, { id: tid(3), at: 9000 }], path.join(home, ".codex"));
  assert.equal(lastActivity(tid(1), home), 5000, "the child's log is newest");
  fs.rmSync(childLog);
  assert.equal(lastActivity(tid(1), home), 4000, "a pruned log leaves the row's time");
  assert.equal(lastActivity(tid(9), home), null, "a thread Codex doesn't know");
  assert.equal(codexActivity(tid(1), null), null, "no Codex here");
  fs.rmSync(home, { recursive: true });
});

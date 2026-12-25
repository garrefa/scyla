import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { averages, blockedView, issueList, issueView, load, queueView, timeline } from "../lib/flow.ts";
import { openDb } from "../lib/flowdb.ts";
import { blockOf, codexBlockOf, eventOf, issuesIn, partsIn, stepOfAgent, syncCodexLogs, syncGitlab, syncLogs, syncSessions } from "../lib/flowsync.ts";
import { codexState, tid } from "./codex-state.mjs";

const db = () => openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "flow-")), "flow.db"));
const at = (hm) => `2026-12-23T${hm}:00Z`;
const MIN = 60_000;

const step = (d, issue, name, run, from, to, more = {}) =>
  d.prepare("insert into step_run (issue, step, run, started, ended, result, note, pr, app, title, cli) values (?,?,?,?,?,?,?,?,?,?,?)")
    .run(issue, name, run, at(from), to && at(to), to ? (more.result ?? "done") : null, "", more.pr ?? null, more.app ?? "", more.title ?? "", more.cli ?? "");

const mr = (iid, more = {}) => ({ iid, title: `fix(ODD-${iid}): change ${iid}`, state: "opened", draft: false, detailed_merge_status: "mergeable", target_branch: "stage", web_url: `https://g/${iid}`, created_at: at("08:00"), updated_at: at("08:00"), merged_at: null, description: "", ...more });
const sys = (hm, body) => ({ system: true, body, created_at: at(hm), author: { username: "x" } });

/** A fake GitLab: `mrs` by number, with their notes and pipelines. */
const gitlab = (mrs, releases = []) => async (url) => {
  const [, n, what] = url.match(/merge_requests\/(\d+)\/(notes|pipelines)/) ?? [];
  if (n) return mrs.find((m) => m.mr.iid === Number(n))[what] ?? [];
  if (url.includes("name=release")) return releases;
  const run = url.match(/pipelines\/(\d+)(\/jobs)?/);
  if (run) {
    const p = mrs.flatMap((m) => m.pipelines ?? []).find((x) => x.id === Number(run[1]));
    return run[2] ? [{ name: "lint", duration: 10 }, { name: "e2e", duration: 90.4 }] : { ...p, finished_at: p.updated_at };
  }
  return mrs.map((m) => m.mr).filter((m) => !url.includes("state=opened") || m.state === "opened");
};

test("titles, group tables and notes", () => {
  assert.deepEqual(issuesIn("fix(ODD-743, ODD-761, ODD-283): merge"), ["ODD-743", "ODD-761"]);
  assert.deepEqual(partsIn("text !9\n| Part | What |\n|---|---|\n| !166 | see !170 |\n| !169 | b |"), [166, 169]);
  assert.deepEqual(partsIn(null), []);
  assert.equal(eventOf(sys("08:00", "added 27 commits\n\n<ul><li>a...b - 26 commits from branch <code>stage</code></li></ul>")), "rebase");
  assert.equal(eventOf(sys("08:00", "added 1 commit\n\n<ul><li>a - x</li></ul>")), "push");
  assert.equal(eventOf(sys("08:00", "marked this merge request as **ready**")), "ready");
  assert.equal(eventOf({ body: "@coderabbitai review" }), "ask");
  assert.equal(eventOf({ resolvable: true, body: "<!-- coderabbit-ai-generated:v1 --> **🟠 Major**" }), "finding");
  assert.equal(eventOf({ resolvable: true, body: "This is a Major point" }), null);
});

test("a merge group: its times, CI and release belong to each part's issue, and count once in averages", async () => {
  const d = db();
  await syncGitlab(d, gitlab([
    { mr: mr(1, { state: "closed" }), notes: [sys("08:01", "marked this merge request as **draft**"), sys("08:20", "added 3 commits - from branch <code>stage</code>")] },
    { mr: mr(2, { state: "closed" }) },
    {
      mr: mr(3, { title: "Draft: fix(ODD-1, ODD-2): merge two", state: "merged", created_at: at("09:00"), merged_at: at("09:30"), description: "| !1 | a |\n| !2 | b |" }),
      notes: [sys("09:05", "marked this merge request as **ready**"), { resolvable: true, created_at: at("09:15"), body: "coderabbit-ai-generated **Major**" }, { body: "@coderabbitai review", created_at: at("09:16") }, sys("09:20", "approved this merge request")],
      pipelines: [{ id: 50, source: "merge_request_event", status: "success", created_at: at("09:06"), updated_at: at("09:18"), duration: 720 }, { id: 52, source: "merge_request_event", status: "canceled", created_at: at("09:02"), updated_at: at("09:03"), duration: 60 }, { id: 51, source: "merge_request_event", status: "manual", created_at: at("09:01") }],
    },
  ], [{ id: 8, created_at: at("09:10"), updated_at: at("09:20") }, { id: 9, created_at: at("10:00"), updated_at: at("10:12") }]), Date.parse(at("11:00")));
  const f = load(d);
  const runs = timeline(f, "ODD-1").map((r) => [r.step, r.run, r.at.slice(11, 16), r.ms && r.ms / MIN, r.result]);
  assert.deepEqual(runs, [
    ["draft", 1, "08:00", null, "done"], ["rebase", 1, "08:20", null, "done"], ["pipeline", 1, "09:02", 1, "canceled"], ["queue", 1, "09:05", 25, "done"], ["ready", 1, "09:05", 1, "done"],
    ["coderabbit", 1, "09:05", 10, "failed"], ["pipeline", 2, "09:06", 12, "done"], ["coderabbit", 2, "09:16", 4, "done"],
    ["merge", 1, "09:20", 10, "done"], ["release", 1, "10:00", 12, "done"],
  ]);
  const one = issueList(f).find((i) => i.id === "ODD-1");
  assert.deepEqual([one.toReady / MIN, one.toMerged / MIN, one.rebases, one.fixes, one.ciRuns, one.prs], [65, 25, 1, null, 2, [1, 3]]);
  assert.equal(one.title, "change 1");
  const a = averages(f, at("00:00"), "2026-12-24T00:00:00Z"), ci = a.stats.find((s) => s.id === "pipeline");
  assert.deepEqual([ci.average / MIN, ci.runs, ci.issues, ci.perIssue], [12, 1, 2, 1]);
  const bot = a.stats.find((s) => s.id === "coderabbit");
  assert.deepEqual([bot.average / MIN, bot.perIssue], [7, 2]);
  assert.deepEqual([a.speed.issues, a.speed.toMerged.average / MIN, a.bucket], [2, 25, "day"]);
  assert.equal(load(d).prs.get(3).ci[1].job, "e2e");
});

test("recorded steps: several runs, size filter, change against the period before, and the merge ends the queue", async () => {
  const d = db();
  await syncGitlab(d, gitlab([{ mr: mr(7, { state: "merged", merged_at: at("12:00") }), notes: [sys("11:50", "marked this merge request as **ready**"), sys("11:00", "added 2 commits from branch <code>stage")] }]));
  step(d, "ODD-7", "code", 1, "08:00", "08:20", { app: "local_a", title: "ODD-7: work", cli: "c1", pr: 7 });
  step(d, "ODD-7", "code", 2, "09:00", "09:10", { result: "failed" });
  step(d, "ODD-7", "queue", 1, "11:10", null, { pr: 7 });
  step(d, "ODD-7", "rebase", 1, "10:58", "11:01");
  step(d, "ODD-7", "fix", 1, "09:30", "09:30");
  step(d, "ODD-8", "code", 1, "08:00", null);
  step(d, "ODD-8", "spec", 1, "07:00", "07:00", { result: "skipped" });
  d.prepare("insert into issue values ('ODD-7', 'medium')").run();
  d.prepare("insert into blocked values ('t1', ?, 'Hook', 'Bash', '', 'c1'), ('t2', ?, 'Hook', 'Bash', '', 'c1')").run(at("08:05"), at("12:30"));
  const f = load(d);
  const seven = issueList(f).find((i) => i.id === "ODD-7"), eight = issueList(f).find((i) => i.id === "ODD-8");
  assert.deepEqual([seven.toMerged / MIN, seven.rebases, seven.fixes, seven.size], [50, 1, 1, "medium"], "the recorded queue start and rebase win over GitLab's");
  assert.deepEqual([eight.stands, eight.running, eight.merged], ["Write the code", true, null]);
  const queue = timeline(f, "ODD-7").find((r) => r.step === "queue");
  assert.deepEqual([queue.ms / MIN, queue.result], [50, "done"]);
  const code = (from, to, size) => averages(f, from, to, size).stats.find((s) => s.id === "code");
  const day = [at("00:00"), "2026-12-24T00:00:00Z"];
  assert.deepEqual([code(...day).average / MIN, code(...day).median / MIN, code(...day).perIssue, code(...day).issues], [15, 15, 1.5, 2]);
  assert.equal(code(...day, "medium").issues, 1);
  assert.equal(code(...day, "complex").average, null);
  assert.equal(code(at("08:30"), at("09:30")).change, -0.5, "10 minutes against 20 the hour before");
  assert.equal(averages(f, ...day).stats.find((s) => s.id === "spec").runs, 0, "a skipped step didn't run");
  assert.equal(averages(f, ...day).stats.find((s) => s.id === "fix").average, null, "an end without a start has no length");
  const v = issueView(f, d, "ODD-7", [{ session: "x", app: { id: "local_b", title: "Other" }, links: [{ label: "PR", url: "https://g/7" }] }, { session: "y", issue: "ODD-9", app: { id: "local_c", title: "No" } }]);
  assert.deepEqual(v.sessions, [{ app: "local_a", title: "ODD-7: work", prs: [7], blocked: 1 }, { app: "local_b", title: "Other", prs: [7], blocked: 0 }]);
  assert.equal(issueView(f, d, "ODD-404", []), null);
});

test("the queue: priority first, then the orchestrator's places, then the longest wait; parts stay inside their group", async () => {
  const d = db();
  await syncGitlab(d, gitlab([
    { mr: mr(1, { created_at: at("08:00") }) }, { mr: mr(2, { created_at: at("07:00") }) }, { mr: mr(3, { draft: true }) }, { mr: mr(4, { target_branch: "other" }) },
    { mr: mr(5, { draft: true, description: "| !6 | a |" }) }, { mr: mr(6, { draft: true }) },
  ]));
  const queue = () => queueView(load(d), d), order = () => queue().groups.map((g) => g.n);
  assert.deepEqual(order(), [2, 1, 3, 5]);
  assert.equal(queue().chained, 1);
  assert.deepEqual(queue().groups[3].parts.map((p) => p.n), [6]);
  d.prepare("insert into queue (pr, place, priority) values (5, 1, 'normal'), (3, 2, 'high'), (2, 3, 'normal'), (1, 4, 'high')").run();
  assert.deepEqual(order(), [3, 1, 5, 2]);
  d.prepare("update queue set priority = 'parked' where pr = 3").run();
  assert.deepEqual(order(), [1, 5, 2]);
  assert.deepEqual(queue().parked.map((g) => g.n), [3]);
});

test("session logs: subagents, pushes and rebases give steps their times and each pull request its session", async () => {
  assert.deepEqual(["Build ODD-7 page", "Fix the ODD-7 review findings", "Fix the ODD-7 login", "Write ODD-7 internal docs"].map((x) => stepOfAgent("builder", x)), ["code", "fix", "code", "docs"]);
  assert.deepEqual([stepOfAgent("review", "x"), stepOfAgent("general-purpose", "Run oh-browser-check"), stepOfAgent("general-purpose", "Find files")], ["review", "browser", null]);
  const d = db(), root = fs.mkdtempSync(path.join(os.tmpdir(), "logs-")), store = fs.mkdtempSync(path.join(os.tmpdir(), "app-"));
  const app = "local_00000000-0000-0000-0000-000000000001", sub = path.join(root, "-x-vekt0r", "c1", "subagents");
  fs.mkdirSync(path.join(store, "a", "b"), { recursive: true });
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(store, "a", "b", `${app}.json`), JSON.stringify({ cliSessionId: "c1", title: "ODD-7: the page" }));
  const line = (o) => JSON.stringify(o) + "\n";
  const agent = (id, meta, from, to) => {
    fs.writeFileSync(path.join(sub, `${id}.meta.json`), JSON.stringify(meta));
    fs.writeFileSync(path.join(sub, `${id}.jsonl`), line({ timestamp: at(from) }) + line({ timestamp: at(to) }));
  };
  agent("agent-1", { agentType: "builder", description: "Build ODD-7 and ODD-8", finished: true }, "08:00", "08:30");
  agent("agent-2", { agentType: "review", description: "Review the diff", finished: true }, "08:40", "08:50"); // its issue comes from the session's title
  agent("agent-3", { agentType: "review", description: "Review ODD-7" }, "08:55", "08:56"); // still running
  const bash = (id, command, from, to, content) => line({ timestamp: at(from), message: { content: [{ type: "tool_use", id, name: "Bash", input: { command } }] } }) + line({ timestamp: at(to), message: { content: [{ type: "tool_result", tool_use_id: id, content }] } });
  const pushed = (b) => `pre-push docs check: ok\nTo gitlab.com:oddh/vekt0r.git\n + abc...def ${b} -> ${b} (forced update)`;
  fs.writeFileSync(path.join(root, "-x-vekt0r", "c1.jsonl"),
    bash("b1", "git push -u origin feat/x", "09:00", "09:06", "To gitlab.com:oddh/vekt0r.git\n * [new branch]  feat/x -> feat/x") + bash("b2", "git fetch && git rebase origin/stage", "09:20", "09:21", "ok") +
    bash("b3", "git push --force-with-lease", "09:25", "09:30", pushed("feat/x")) + bash("b4", "git push", "09:40", "09:41", "To gitlab.com:oddh/vekt0r.git\n ! [rejected] feat/x -> feat/x"));
  await syncSessions(d, store, null);
  await syncLogs(d, root, "vekt0r");
  await syncGitlab(d, gitlab([{ mr: mr(7, { source_branch: "feat/x", created_at: at("09:07"), draft: true }), notes: [sys("09:07", "marked this merge request as **draft**"), sys("09:30", "added 3 commits from branch <code>stage")] }]));
  const f = load(d);
  assert.deepEqual(timeline(f, "ODD-7").map((r) => [r.step, r.at.slice(11, 16), r.ms / MIN]), [["code", "08:00", 30], ["review", "08:40", 10], ["draft", "09:00", 7], ["rebase", "09:20", 10], ["docs-check", "09:25", 5]]);
  assert.deepEqual(timeline(f, "ODD-8").map((r) => r.step), ["code"]);
  assert.deepEqual(issueList(f).map((i) => i.id), ["ODD-7"], "an issue known only from a log isn't listed");
  assert.deepEqual(queueView(f, d).groups[0].session, { app, title: "ODD-7: the page" });
  assert.deepEqual(issueView(f, d, "ODD-7", []).sessions, [{ app, title: "ODD-7: the page", prs: [7], blocked: 0 }]);
  step(d, "ODD-7", "code", 1, "07:55", "08:35");
  assert.equal(timeline(load(d), "ODD-7").filter((r) => r.step === "code").length, 1, "a recorded step wins over the log of the same work");
});

test("a later read updates open merge requests and unfinished pipelines, and asks for nothing twice", async () => {
  const d = db(), calls = [];
  const p = { id: 60, source: "merge_request_event", status: "running", created_at: at("08:10"), updated_at: at("08:10") };
  const m = { mr: mr(1), pipelines: [p] }, api = gitlab([m]), spy = (u) => (calls.push(u), api(u));
  await syncGitlab(d, spy);
  assert.equal(load(d).prs.get(1).ci[0].ended, null);
  Object.assign(p, { status: "failed", updated_at: at("08:30"), duration: 100 });
  await syncGitlab(d, spy);
  assert.deepEqual([load(d).prs.get(1).ci.length, load(d).prs.get(1).ci[0].status, load(d).prs.get(1).ci[0].sec], [1, "failed", 100]);
  calls.length = 0;
  await syncGitlab(d, spy);
  assert.ok(!calls.some((u) => /pipelines\/60/.test(u)), "a finished pipeline is read once");
  assert.ok(calls[0].includes("updated_after="));
});

test("blocked calls: who and why, never the call itself; a longer log adds only what is new", async () => {
  assert.deepEqual(blockOf("Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Undermining Oversight]. If"), { by: "Auto mode", reason: "Undermining Oversight" });
  assert.equal(blockOf("Exit code 1\nPreToolUse:Bash hook error in a log"), null);
  const d = db(), root = fs.mkdtempSync(path.join(os.tmpdir(), "logs-")), dir = path.join(root, "-x-vekt0r", "s1", "subagents");
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, "-x-other"));
  const line = (o) => JSON.stringify(o) + "\n";
  const pair = (id, text) => line({ timestamp: at("08:00"), message: { content: [{ type: "tool_use", id, name: "mcp__a__archive_session", input: { secret: "s3cret" } }] } }) + line({ timestamp: at("08:00"), message: { content: [{ type: "tool_result", tool_use_id: id, is_error: true, content: [{ type: "text", text }] }] } });
  const hook = "PreToolUse:Bash hook error: s3cret";
  fs.writeFileSync(path.join(dir, "agent.jsonl"), pair("t1", hook) + pair("t2", "Exit code 1") + "{broken");
  fs.writeFileSync(path.join(root, "-x-other", "s.jsonl"), pair("t9", hook));
  await syncLogs(d, root, "vekt0r");
  const rows = () => d.prepare("select * from blocked").all().map((r) => ({ ...r }));
  assert.deepEqual(rows(), [{ id: "t1", at: at("08:00"), by: "Hook", tool: "archive_session", reason: "", cli: "s1" }]);
  fs.writeFileSync(path.join(dir, "agent.jsonl"), pair("t1", hook) + pair("t2", "Exit code 1") + pair("t3", "The user doesn't want to proceed with this"));
  await syncLogs(d, root, "vekt0r");
  assert.deepEqual(rows().map((r) => [r.id, r.by]), [["t1", "Hook"], ["t3", "You"]]);
  const v = blockedView(d, at("00:00"), "2026-12-24T00:00:00Z");
  assert.equal(v.rows.length, 2);
  assert.ok(!JSON.stringify([rows(), v]).includes("s3cret"));
});

test("Codex logs: pushes, rebases and blocked calls, with each thread's session; a longer log adds only what is new", async () => {
  assert.deepEqual(codexBlockOf("Script completed\nexec command rejected by user"), { by: "You", reason: "" });
  assert.deepEqual(codexBlockOf("Command blocked by PreToolUse hook: no"), { by: "Hook", reason: "" });
  assert.equal(codexBlockOf("touch: x: Operation not permitted"), null, "a sandbox denial is an ordinary error");
  const d = db(), dir = fs.mkdtempSync(path.join(os.tmpdir(), "rollouts-"));
  const log = path.join(dir, "main.jsonl"), other = path.join(dir, "other.jsonl"), old = path.join(dir, "old.jsonl");
  const line = (o) => JSON.stringify(o) + "\n";
  // today's shape: Codex's exec script calls the tool, and the output is a list of texts
  const run = (id, cmd, from, to, out) =>
    line({ timestamp: at(from), type: "response_item", payload: { type: "custom_tool_call", call_id: id, name: "exec", input: `const r = await tools.exec_command({cmd:${JSON.stringify(cmd)},workdir:"/w"}); text(r.output)` } }) +
    line({ timestamp: at(to), type: "response_item", payload: { type: "custom_tool_call_output", call_id: id, output: [{ type: "input_text", text: "Script completed\nOutput:\n" }, { type: "input_text", text: out }] } });
  const meta = line({ timestamp: at("08:59"), type: "session_meta", payload: { id: tid(1), cwd: "/r/vekt0r" } });
  const first = meta + run("c1", "git push -u origin feat/y", "09:00", "09:05", "To gitlab.com:oddh/vekt0r.git\n * [new branch]      HEAD -> feat/y\n") +
    run("c2", "git rebase origin/stage", "09:20", "09:21", "Successfully rebased") + "{broken";
  fs.writeFileSync(log, first);
  fs.writeFileSync(other, run("o1", "rm -rf x", "09:00", "09:00", "exec command rejected by user"));
  // an older Codex: function_call with JSON arguments, and the shell's output wrapped in JSON
  fs.writeFileSync(old, line({ timestamp: at("10:00"), type: "response_item", payload: { type: "function_call", call_id: "f1", name: "shell", arguments: JSON.stringify({ command: ["git", "push"] }) } }) +
    line({ timestamp: at("10:01"), type: "response_item", payload: { type: "function_call_output", call_id: "f1", output: JSON.stringify({ output: "To gitlab.com:oddh/vekt0r.git\n + a...b feat/z -> feat/z (forced update)\n" }) } }));
  const state = codexState([
    { id: tid(1), title: "first prompt", name: "ODD-9: codex work", cwd: "/r/vekt0r/.claude/worktrees/w", log },
    { id: tid(2), title: "spawned", cwd: "/r/vekt0r", log: old, parent: tid(1) },
    { id: tid(3), title: "elsewhere", cwd: "/r/other", log: other },
  ]);
  await syncSessions(d, "/nonexistent", state);
  await syncCodexLogs(d, state, "vekt0r");
  const pushes = () => d.prepare("select branch, at, ended, cli, rebase from push order by at").all().map((r) => ({ ...r }));
  assert.deepEqual(pushes(), [
    { branch: "feat/y", at: at("09:00"), ended: at("09:05"), cli: tid(1), rebase: null },
    { branch: "feat/z", at: at("10:00"), ended: at("10:01"), cli: tid(2), rebase: null },
  ]);
  assert.deepEqual({ ...d.prepare("select * from session where cli = ?").get(tid(2)) }, { cli: tid(2), app: tid(1), title: "ODD-9: codex work" }, "a spawned thread belongs to its parent");
  assert.equal(d.prepare("select count(*) as n from blocked").get().n, 0, "a thread in another repository isn't read");
  fs.writeFileSync(log, first.replace("{broken", "") + run("c3", "git push --force-with-lease", "09:25", "09:30", "To gitlab.com:oddh/vekt0r.git\n + a...b HEAD -> feat/y (forced update)\n") +
    run("c4", "git reset --hard", "09:40", "09:40", "Command blocked by PreToolUse hook: no resets"));
  await syncCodexLogs(d, state, "vekt0r");
  await syncCodexLogs(d, state, "vekt0r");
  assert.deepEqual(pushes().map((p) => [p.branch, p.at, p.rebase]), [["feat/y", at("09:00"), null], ["feat/y", at("09:25"), at("09:20")], ["feat/z", at("10:00"), null]]);
  assert.deepEqual(d.prepare("select id, by, tool, cli from blocked").all().map((r) => ({ ...r })), [{ id: "c4", by: "Hook", tool: "exec_command", cli: tid(1) }]);
});

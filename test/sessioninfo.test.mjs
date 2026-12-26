import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { openDb } from "../lib/flowdb.ts";
import { sessionInfo } from "../lib/sessioninfo.ts";
import { codexState, tid } from "./codex-state.mjs";

const app = (n) => `local_00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const cli = (n) => `11111111-0000-4000-8000-${String(n).padStart(12, "0")}`;
const MR = (n) => `https://gitlab.com/oddh/vekt0r/-/merge_requests/${n}`;

test("each card's session: working (subagents too), sessions and agents it started, its PRs, its project", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "home-"));
  const store = path.join(home, "Library/Application Support/Claude/claude-code-sessions/acct/org");
  fs.mkdirSync(store, { recursive: true });
  const record = (n, more) => fs.writeFileSync(path.join(store, `${app(n)}.json`), JSON.stringify({ sessionId: app(n), cliSessionId: cli(n), ...more }));
  const repo = path.join(home, "work/oh-repo"), tree = path.join(repo, ".claude/worktrees/w1");
  fs.mkdirSync(path.join(repo, ".git/worktrees/w1"), { recursive: true });
  fs.mkdirSync(tree, { recursive: true });
  fs.writeFileSync(path.join(tree, ".git"), `gitdir: ${repo}/.git/worktrees/w1\n`);
  record(1, { turnOpenAt: 5, cwd: tree, originCwd: repo });
  record(5, { cwd: path.join(tree, "sub/dir") }); // idle itself, but a spawned session works
  record(6, { spawnedFrom: { sessionId: app(5) }, turnOpenAt: 9 });
  record(7, { cwd: path.join(home, "plain") }); // idle; its subagent wrote just now
  record(8, {}); // idle; its subagent wrote long ago
  record(9, { cwd: home, originCwd: home }); // a coordinator outside any repository
  record(10, { spawnedFrom: { sessionId: app(9) }, cwd: path.join(tree, "a"), originCwd: repo });
  record(11, { spawnedFrom: { sessionId: app(9) }, cwd: tree });
  record(12, { spawnedFrom: { sessionId: app(9) }, cwd: path.join(home, "plain") });
  record(13, { spawnedFrom: { sessionId: app(9) }, isArchived: true }); // finished: not counted
  record(2, { spawnedFrom: { sessionId: app(1) } });
  record(3, { spawnedFrom: { sessionId: app(1) }, turnOpenAt: 5, isArchived: true });
  fs.writeFileSync(path.join(store, "broken.json"), "{");
  const subs = path.join(home, ".claude/projects/-x", cli(1), "subagents");
  fs.mkdirSync(subs, { recursive: true });
  for (const f of ["agent-a.jsonl", "agent-a.meta.json", "agent-b.jsonl", "agent-b.prefix.json"]) fs.writeFileSync(path.join(subs, f), "");
  const now = Date.now();
  for (const [n, age] of [[7, 1000], [8, 600_000]]) {
    const dir = path.join(home, ".claude/projects/-x", cli(n), "subagents");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "agent-z.jsonl"), "");
    fs.utimesSync(path.join(dir, "agent-z.jsonl"), new Date(now - age), new Date(now - age));
  }

  const db = openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "flow-")), "flow.db"));
  const pr = (n, branch, state = "opened", draft = 0) => db.prepare("insert into pr values (?, 't', ?, ?, 's', 'main', ?, 'c', null, '[]', '[]', ?)").run(n, state, draft, MR(n), branch);
  pr(7, "b7");
  pr(8, "b8");
  pr(12, "b12", "merged");
  pr(13, "b13", "opened", 1); // a draft is open
  db.prepare("insert into session values (?, ?, 't')").run(cli(1), app(1));
  db.prepare("insert into push values ('p1', 'b7', 'a', 'e', ?, null, 0)").run(cli(1));
  db.prepare("insert into push values ('p2', 'b8', 'a', 'e', 'someone-else', null, 0)").run();
  db.prepare("insert into push values ('p3', 'b12', 'a', 'e', ?, null, 0)").run(cli(1));
  db.prepare("insert into push values ('p4', 'b13', 'a', 'e', ?, null, 0)").run(cli(1));
  // GitLab's answers for linked PRs: 9 merged, 10 open and only linked, 11 unknown and only linked
  const states = { [MR(9)]: "released", [MR(10)]: "open", [MR(11)]: "unknown" };

  const codex = codexState([{ id: tid(1), at: now - 30_000, cwd: tree }, { id: tid(2), parent: tid(1) }, { id: tid(4), parent: tid(1), at: now - 5000 }, { id: tid(5), parent: tid(1), at: now - 5000, archived: true }, { id: tid(3), at: now - 600_000 }]);
  const cards = [
    { session: "lead", app: { id: app(1), title: "" }, links: [{ label: "", url: MR(7) + "/" }, { label: "", url: MR(9) }, { label: "", url: MR(10) }, { label: "", url: MR(11) }, { label: "", url: "https://x.org" }] },
    { session: "child", app: { id: app(2), title: "" } },
    { session: "gone", app: { id: app(3), title: "" } },
    { session: "unknown", app: { id: app(4), title: "" } },
    { session: "codex", app: { id: tid(1), title: "" } },
    { session: "quiet", app: { id: tid(3), title: "" } },
    { session: "parent-idle", app: { id: app(5), title: "" } },
    { session: "agent-busy", app: { id: app(7), title: "" } },
    { session: "agent-old", app: { id: app(8), title: "" } },
    { session: "coordinator", app: { id: app(9), title: "" } },
    { session: "no-app" },
  ];
  assert.deepEqual(sessionInfo(cards, db, home, codex, now, states), {
    lead: { working: true, sessions: 1, agents: 2, prs: 6, open: 3, project: "oh-repo" }, // PRs 7, 12, 13 pushed (7 also linked), 9, 10, 11 linked; open: 7, the draft 13, and 10 by GitLab; 12 and 9 merged, 11 unknown
    child: { working: false, sessions: 0, agents: 0, prs: 0, open: 0, project: null },
    gone: { working: false, sessions: 0, agents: 0, prs: 0, open: 0, project: null },
    unknown: { working: false, sessions: 0, agents: 0, prs: 0, open: 0, project: null },
    codex: { working: true, sessions: 0, agents: 1, prs: 0, open: 0, project: "oh-repo" }, // only the fresh, unarchived agent; a worktree files under its main repository
    quiet: { working: false, sessions: 0, agents: 0, prs: 0, open: 0, project: null }, // not in a repository: the card's saved workspace applies
    "parent-idle": { working: true, sessions: 1, agents: 0, prs: 0, open: 0, project: "oh-repo" },
    "agent-busy": { working: true, sessions: 0, agents: 1, prs: 0, open: 0, project: null },
    "agent-old": { working: false, sessions: 0, agents: 0, prs: 0, open: 0, project: null }, // its agent finished
    coordinator: { working: false, sessions: 3, agents: 0, prs: 0, open: 0, project: "oh-repo" }, // from the sessions it started
  });
  assert.deepEqual(sessionInfo([{ session: "x" }], null, home, null, now), {});
  assert.deepEqual(sessionInfo([cards[0]], null, home, null, now).lead.prs, 4); // no Flow database: links only
});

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

test("each card's session: running, sessions and agents it started, its PRs", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "home-"));
  const store = path.join(home, "Library/Application Support/Claude/claude-code-sessions/acct/org");
  fs.mkdirSync(store, { recursive: true });
  const record = (n, more) => fs.writeFileSync(path.join(store, `${app(n)}.json`), JSON.stringify({ sessionId: app(n), cliSessionId: cli(n), ...more }));
  record(1, { turnOpenAt: 5 });
  record(2, { spawnedFrom: { sessionId: app(1) } });
  record(3, { spawnedFrom: { sessionId: app(1) }, turnOpenAt: 5, isArchived: true });
  fs.writeFileSync(path.join(store, "broken.json"), "{");
  const subs = path.join(home, ".claude/projects/-x", cli(1), "subagents");
  fs.mkdirSync(subs, { recursive: true });
  for (const f of ["agent-a.jsonl", "agent-a.meta.json", "agent-b.jsonl", "agent-b.prefix.json"]) fs.writeFileSync(path.join(subs, f), "");

  const db = openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "flow-")), "flow.db"));
  const pr = (n, branch) => db.prepare("insert into pr values (?, 't', 'opened', 0, 's', 'main', ?, 'c', null, '[]', '[]', ?)").run(n, MR(n), branch);
  pr(7, "b7");
  pr(8, "b8");
  db.prepare("insert into session values (?, ?, 't')").run(cli(1), app(1));
  db.prepare("insert into push values ('p1', 'b7', 'a', 'e', ?, null, 0)").run(cli(1));
  db.prepare("insert into push values ('p2', 'b8', 'a', 'e', 'someone-else', null, 0)").run();

  const now = 10_000_000;
  const codex = codexState([{ id: tid(1), at: now - 30_000 }, { id: tid(2), parent: tid(1) }, { id: tid(3), at: now - 600_000 }]);
  const cards = [
    { session: "lead", app: { id: app(1), title: "" }, links: [{ label: "", url: MR(7) + "/" }, { label: "", url: MR(9) }, { label: "", url: "https://x.org" }] },
    { session: "child", app: { id: app(2), title: "" } },
    { session: "gone", app: { id: app(3), title: "" } },
    { session: "unknown", app: { id: app(4), title: "" } },
    { session: "codex", app: { id: tid(1), title: "" } },
    { session: "quiet", app: { id: tid(3), title: "" } },
    { session: "no-app" },
  ];
  assert.deepEqual(sessionInfo(cards, db, home, codex, now), {
    lead: { working: true, sessions: 2, agents: 2, prs: 2 }, // PR 7 from its push and its link, PR 9 from its link
    child: { working: false, sessions: 0, agents: 0, prs: 0 },
    gone: { working: false, sessions: 0, agents: 0, prs: 0 },
    unknown: { working: false, sessions: 0, agents: 0, prs: 0 },
    codex: { working: true, sessions: 0, agents: 1, prs: 0 },
    quiet: { working: false, sessions: 0, agents: 0, prs: 0 },
  });
  assert.deepEqual(sessionInfo([{ session: "x" }], null, home, null, now), {});
  assert.deepEqual(sessionInfo([cards[0]], null, home, null, now).lead.prs, 2); // no Flow database: links only
});

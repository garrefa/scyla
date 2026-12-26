import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { dismissArchived, recentSessions } from "../lib/sessions.ts";
import { codexState, tid } from "./codex-state.mjs";

const dir = new URL("./fixtures/claude-sessions", import.meta.url).pathname;
const now = 1798220000000;

test("sessions: active in the last 7 days, archived and old ones hidden, newest first", () => {
  assert.deepEqual(recentSessions(dir, now, null), [
    { id: "local_b", title: "ODD-2: newer", lastActive: 1798210000000 },
    { id: "local_e", title: "Untitled session", lastActive: 1798205000000 },
    { id: "local_a", title: "ODD-1: recent", lastActive: 1798200000000 },
  ]);
});

test("sessions: no Claude app folder gives an empty list", () => {
  assert.deepEqual(recentSessions("/nonexistent/claude-sessions", now, null), []);
});

test("sessions: Codex threads join the list by the same rules, as the Codex app lists them", () => {
  const state = codexState([
    { id: tid(1), title: "the whole first prompt", name: "ODD-3: codex", at: 1798215000000 },
    { id: tid(2), title: "", at: 1798201000000 },
    { id: tid(3), title: "archived", at: 1798215000000, archived: true },
    { id: tid(4), title: "empty", at: 1798215000000, preview: "" },
    { id: tid(5), title: "attached", at: 1798215000000, attached: tid(1) },
    { id: tid(6), title: "old", at: 1797000000000 },
    { id: tid(7), title: "codex exec run", at: 1798215000000, source: "exec" },
    { id: tid(8), title: "subagent", at: 1798215000000, source: '{"subagent":{"other":"guardian"}}' },
  ]);
  assert.deepEqual(recentSessions(dir, now, state).map((s) => [s.id, s.title]), [
    [tid(1), "ODD-3: codex"], ["local_b", "ODD-2: newer"], ["local_e", "Untitled session"], [tid(2), "Untitled session"], ["local_a", "ODD-1: recent"],
  ]);
  assert.equal(recentSessions("/nonexistent", now, "/nonexistent/state_5.sqlite").length, 0, "no Codex database: nothing, no error");
});

test("sessions: cards of archived sessions are dismissed, every other card stays", (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "dashboard-sweep-"));
  process.env.DASHBOARD_DATA = data;
  t.after(() => {
    delete process.env.DASHBOARD_DATA;
    fs.rmSync(data, { recursive: true });
  });
  fs.mkdirSync(path.join(data, "cards"));
  const card = (session, id, status) => fs.writeFileSync(path.join(data, "cards", `${session}.json`), JSON.stringify({ session, status, app: id && { id } }));
  card("archived-working", "local_c", "working");
  card("archived-waiting", "local_c", "waiting");
  card("live", "local_a", "done");
  card("old-not-archived", "local_d", "working");
  card("broken-record", "local_f", "working");
  card("unknown", "local_zzz", "working");
  card("no-app", null, "working");

  assert.deepEqual(dismissArchived("/nonexistent/claude-sessions"), []);
  assert.deepEqual(dismissArchived(dir).map((c) => c.session), ["archived-waiting", "archived-working"]);
  assert.deepEqual(fs.readdirSync(path.join(data, "dismissed")), ["archived-waiting.json", "archived-working.json"]);
  assert.deepEqual(fs.readdirSync(path.join(data, "cards")), ["broken-record.json", "live.json", "no-app.json", "old-not-archived.json", "unknown.json"]);
  assert.deepEqual(dismissArchived(dir), []);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { recentSessions } from "../lib/sessions.ts";

const dir = new URL("./fixtures/claude-sessions", import.meta.url).pathname;
const now = 1798220000000;

test("sessions: active in the last 7 days, archived and old ones hidden, newest first", () => {
  assert.deepEqual(recentSessions(dir, now), [
    { id: "local_b", title: "ODD-2: newer", lastActive: 1798210000000 },
    { id: "local_e", title: "Untitled session", lastActive: 1798205000000 },
    { id: "local_a", title: "ODD-1: recent", lastActive: 1798200000000 },
  ]);
});

test("sessions: no Claude app folder gives an empty list", () => {
  assert.deepEqual(recentSessions("/nonexistent/claude-sessions", now), []);
});

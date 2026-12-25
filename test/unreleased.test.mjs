import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const data = fs.mkdtempSync(path.join(os.tmpdir(), "dash-unreleased-"));
process.env.DASHBOARD_DATA = data;
const { flowDb, openDb, getMeta } = await import("../lib/flowdb.ts");
const { unreleased } = await import("../lib/release.ts");

const P = "projects/oddh%2Fvekt0r";
const good = async (p) => {
  if (p.startsWith(`${P}/pipelines?`)) return [{ sha: "r1" }];
  if (p.startsWith(`${P}/repository/compare?`)) return { commits: [{ id: "c1", title: "one" }, { id: "c2", title: "two" }] };
  if (p === `${P}/repository/commits/c1/merge_requests`) return [{ iid: 1, title: "MR one", web_url: "u1" }];
  if (p === `${P}/repository/commits/c2/merge_requests`) return [{ iid: 2, title: "MR two", web_url: "u2" }];
  throw new Error("unexpected " + p);
};
const down = async () => {
  throw new Error("GitLab is down");
};

test("unreleased: a GitLab failure or a restart keeps the last good list instead of unknown", async () => {
  const t = 1_000_000;
  assert.equal(await unreleased(down, t), null, "never fetched: unknown");
  const list = await unreleased(good, t + 1);
  assert.deepEqual(list.map((u) => u.number), [2, 1]);
  assert.deepEqual(await unreleased(down, t + 120_000), list, "failure: the last good list");
  // a restart opens the database again and finds it there
  assert.deepEqual(JSON.parse(getMeta(openDb(), "unreleased")), { at: t + 1, list });
  // a broken database doesn't hide GitLab's answer
  flowDb().exec("drop table meta");
  assert.deepEqual(await unreleased(good, t + 240_000), list);
});

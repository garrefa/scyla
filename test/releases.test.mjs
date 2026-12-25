import assert from "node:assert/strict";
import { test } from "node:test";
import { prState } from "../lib/releases.ts";

const URL = "https://gitlab.com/o/r/-/merge_requests/7";
const P = "projects/o%2Fr";
const fake = (mr, releases, base) => async (path) => {
  if (path === `${P}/merge_requests/7`) return mr;
  if (path === `${P}/pipelines?ref=stage&status=success&name=release&per_page=1`) return releases;
  if (path === `${P}/repository/merge_base?refs[]=m1&refs[]=h1`) return { id: base };
  throw new Error("unexpected " + path);
};
const merged = { state: "merged", target_branch: "stage", merge_commit_sha: null, squash_commit_sha: null, sha: "m1" };
const release = [{ sha: "h1" }];

test("open and closed merge requests", async () => {
  assert.equal(await prState(URL, fake({ state: "opened" })), "open");
  assert.equal(await prState(URL, fake({ state: "closed" })), "closed");
});

test("merged: released when the newest release contains the merged commit", async () => {
  assert.equal(await prState(URL, fake(merged, release, "m1")), "released");
  assert.equal(await prState(URL, fake(merged, release, "other")), "unreleased");
  assert.equal(await prState(URL, fake({ ...merged, sha: "x", merge_commit_sha: "m1" }, release, "m1")), "released", "a merge commit wins over the MR head");
});

test("merged on a branch with no successful release: no tag", async () => {
  assert.equal(await prState(URL, fake(merged, [])), "unknown");
});

test("links that are not merge requests", async () => {
  assert.equal(await prState("https://linear.app/oddh/issue/ODD-1", fake()), "unknown");
  assert.equal(await prState("https://github.com/o/r/pull/7", fake()), "unknown");
});

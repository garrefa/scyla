import assert from "node:assert/strict";
import { test } from "node:test";
import { linkName } from "../lib/links.ts";

test("merge request links read PR#<number>, other links keep their label", () => {
  assert.equal(linkName({ label: "merge request 40", url: "https://gitlab.com/oddh/vekt0r/-/merge_requests/40" }), "PR#40");
  assert.equal(linkName({ url: "https://gitlab.com/group/sub/repo/-/merge_requests/7/" }), "PR#7");
  assert.equal(linkName({ label: "Diff", url: "https://gitlab.com/oddh/vekt0r/-/merge_requests/7/diffs" }), "Diff");
  assert.equal(linkName({ label: "Old", url: "https://github.com/o/r/pull/7" }), "Old");
  assert.equal(linkName({ label: "", url: "https://linear.app/oddh/issue/ODD-1" }), "Open");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { appOf, linkName } from "../lib/links.ts";

test("merge request links read PR#<number>, other links keep their label", () => {
  assert.equal(linkName({ label: "merge request 40", url: "https://gitlab.com/oddh/vekt0r/-/merge_requests/40" }), "PR#40");
  assert.equal(linkName({ url: "https://gitlab.com/group/sub/repo/-/merge_requests/7/" }), "PR#7");
  assert.equal(linkName({ label: "Diff", url: "https://gitlab.com/oddh/vekt0r/-/merge_requests/7/diffs" }), "Diff");
  assert.equal(linkName({ label: "Old", url: "https://github.com/o/r/pull/7" }), "Old");
  assert.equal(linkName({ label: "", url: "https://linear.app/oddh/issue/ODD-1" }), "Open");
});

test("the app of a session: Claude for local_<uuid>, Codex for a bare uuid, nothing for anything else", () => {
  const u = "01a2ae7c-0bf8-7501-ade9-4eaa7c28ad49";
  assert.deepEqual(appOf(`local_${u}`), { name: "Claude", href: `claude://claude.ai/epitaxy/local_${u}` });
  assert.deepEqual(appOf(u), { name: "Codex", href: `codex://threads/${u}` });
  for (const bad of [undefined, "", "a", `${u}x`, `javascript:${u}`, u.toUpperCase(), `${u}/../x`]) assert.equal(appOf(bad), null, String(bad));
});

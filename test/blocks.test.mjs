import { test } from "node:test";
import assert from "node:assert/strict";
import { groupLines } from "../lib/blocks.ts";

test("``` fences become code blocks, without the fence lines or the language", () => {
  const g = groupLines("Run this:\n```bash\ncd /a b\n```\n\n```\n- not a list\n| not a table\n```\nThen check.");
  assert.deepEqual(g.filter((x) => x.kind !== "blank"), [
    { kind: "p", lines: ["Run this:"] },
    { kind: "code", lines: ["cd /a b"] },
    { kind: "code", lines: ["- not a list", "| not a table"] },
    { kind: "p", lines: ["Then check."] },
  ]);
});

test("an unclosed fence runs to the end; an empty one is dropped; other blocks stay", () => {
  assert.deepEqual(groupLines("```sh\nls\npwd"), [{ kind: "code", lines: ["ls", "pwd"] }]);
  assert.deepEqual(groupLines("```\n```"), []);
  assert.deepEqual(groupLines("- a\n- b\n> q"), [{ kind: "ul", lines: ["- a", "- b"] }, { kind: "quote", lines: ["> q"] }]);
});

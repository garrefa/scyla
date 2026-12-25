import { test } from "node:test";
import assert from "node:assert/strict";

const { copyMark, markCopied, wasCopied } = await import("../lib/copy.ts");

test("a check belongs to one version of a card", () => {
  const v1 = "odd-1|2026-12-22T10:00:00Z";
  assert.equal(wasCopied(copyMark(v1, "cd /a")), false, "nothing copied yet");
  markCopied(copyMark(v1, "cd /a"));
  assert.equal(wasCopied(copyMark(v1, "cd /a")), true, "same card, same version: checked");
  assert.equal(wasCopied(copyMark("odd-1|2026-12-22T11:00:00Z", "cd /a")), false, "card rewritten: unchecked");
  assert.equal(wasCopied(copyMark("odd-2|2026-12-22T10:00:00Z", "cd /a")), false, "another card, same command: unchecked");
  assert.equal(wasCopied(copyMark(v1, "cd /b")), false, "another command on the same card: unchecked");
});

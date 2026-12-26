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

test("without the clipboard API, copying with a dialog open puts the hidden box in the top dialog", async () => {
  const { copyText } = await import("../lib/copy.ts");
  const parents = [];
  const holder = (name) => ({ append: (el) => { parents.push(name); el.parent = name; } });
  let open = [holder("card"), holder("dialog")]; // a decision page opened over a card window
  const box = { style: {}, select() {}, remove() {} };
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true }); // plain http: no navigator.clipboard
  globalThis.document = { activeElement: null, body: holder("body"), createElement: () => box, querySelectorAll: (sel) => (sel === "dialog[open]" ? open : []), execCommand: () => box.parent === "dialog" };
  assert.equal(await copyText("cd /a"), true, "copied");
  open = [];
  assert.equal(await copyText("cd /a"), false, "outside a dialog the box goes to the body");
  assert.deepEqual(parents, ["dialog", "body"]);
});

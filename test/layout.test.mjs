import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { mergeLayout, moveTo, resize, setHidden, step, validLayout } from "../lib/layout.ts";

const W = [{ id: "cpu", span: 2 }, { id: "memory", span: 2 }, { id: "costs", span: 2 }, { id: "deploys", span: 1 }];

test("a saved layout keeps its order and widths, drops unknown widgets and adds new ones shown", () => {
  assert.deepEqual(mergeLayout(null, W), W);
  const saved = [{ id: "costs", span: 3 }, { id: "gone", span: 1 }, { id: "cpu", span: 9, hidden: true }, { id: "costs", span: 1 }];
  assert.deepEqual(mergeLayout(saved, W), [
    { id: "costs", span: 3 },
    { id: "cpu", span: 6, hidden: true },
    { id: "memory", span: 2 },
    { id: "deploys", span: 1 },
  ]);
});

test("only a clean layout is accepted", () => {
  assert.deepEqual(validLayout([{ id: "cpu", span: 2.4 }, { id: "disk", span: 0, hidden: true }]), [{ id: "cpu", span: 2 }, { id: "disk", span: 1, hidden: true }]);
  for (const bad of [null, {}, "x", [{ id: "Bad Id", span: 1 }], [{ id: "a", span: "2" }], [{ id: "a", span: 1 }, { id: "a", span: 1 }], [{ id: "a", span: 1, hidden: "yes" }], Array(101).fill(0).map((_, i) => ({ id: `w${i}`, span: 1 }))])
    assert.equal(validLayout(bad), null, JSON.stringify(bad).slice(0, 60));
});

test("moving, stepping over hidden widgets, resizing and hiding", () => {
  const ids = (l) => l.map((x) => x.id).join(",");
  assert.equal(ids(moveTo(W, "deploys", 0)), "deploys,cpu,memory,costs");
  assert.equal(ids(moveTo(W, "cpu", 3)), "memory,costs,deploys,cpu");
  const h = setHidden(W, "memory", true);
  assert.equal(ids(step(h, "cpu", 1)), "memory,costs,cpu,deploys"); // jumps the hidden memory
  assert.equal(ids(step(h, "costs", -1)), "costs,cpu,memory,deploys");
  assert.equal(step(W, "cpu", -1), W);
  assert.equal(step(W, "deploys", 1), W);
  assert.deepEqual(resize(W, "deploys", 9)[3], { id: "deploys", span: 6 });
  assert.deepEqual(resize(W, "deploys", -3)[3], { id: "deploys", span: 1 });
  assert.deepEqual(setHidden(h, "memory", false)[1], { id: "memory", span: 2 });
});

test("the layout saves to the data folder and reads back", async () => {
  process.env.DASHBOARD_DATA = mkdtempSync(path.join(tmpdir(), "layout-"));
  const { readLayout, saveLayout } = await import("../lib/store.ts");
  assert.equal(readLayout(), null);
  saveLayout([{ id: "cpu", span: 3 }]);
  assert.deepEqual(readLayout(), [{ id: "cpu", span: 3 }]);
});

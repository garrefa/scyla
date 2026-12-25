import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { personalWidgets } from "../lib/widgets.ts";

test("personal widgets load from widgets/personal/index.tsx when it exists, else none", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "widgets-"));
  assert.equal(personalWidgets(dir), "./widgets/empty.ts");
  mkdirSync(path.join(dir, "widgets", "personal"), { recursive: true });
  assert.equal(personalWidgets(dir), "./widgets/empty.ts");
  writeFileSync(path.join(dir, "widgets", "personal", "index.tsx"), "export const widgets = [];");
  assert.equal(personalWidgets(dir), "./widgets/personal/index.tsx");
});

test("the committed public row and the personal fallback are empty", async () => {
  assert.deepEqual((await import("../widgets/public/index.ts")).widgets, []);
  assert.deepEqual((await import("../widgets/empty.ts")).widgets, []);
});

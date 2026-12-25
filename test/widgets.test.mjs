import { readFileSync } from "node:fs";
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

test("the committed public row has only the four usage widgets, and the personal fallback is empty", async () => {
  assert.match(readFileSync(new URL("../widgets/public/index.ts", import.meta.url), "utf8"), /export const widgets: Widget\[\] = \[Cpu, Memory, Disk, Network\];/); // read, not imported: the widget pulls in CSS
  assert.deepEqual((await import("../widgets/empty.ts")).widgets, []);
});

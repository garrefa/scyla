import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { menuItems, menuSource } from "../lib/menu.ts";

test("menu buttons come from numbered folders in menu/public and menu/personal, ordered by the number", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "menu-"));
  assert.deepEqual(menuItems(dir), []); // no menu folder: no buttons
  const add = (kind, name, withIndex = true) => {
    mkdirSync(path.join(dir, "menu", kind, name), { recursive: true });
    if (withIndex) writeFileSync(path.join(dir, "menu", kind, name, "index.tsx"), "export default () => null;");
  };
  add("personal", "10-last");
  add("personal", "2-unreleased");
  add("public", "3-shared");
  add("personal", "1-flow");
  add("personal", "notes"); // no number: skipped
  add("personal", "4-empty", false); // no index.tsx: skipped
  assert.deepEqual(menuItems(dir).map((i) => i.from), ["./personal/1-flow", "./personal/2-unreleased", "./public/3-shared", "./personal/10-last"]);
  const src = menuSource(dir);
  assert.match(src, /import M0 from "\.\/personal\/1-flow";/);
  assert.match(src, /export const menu: MenuItem\[\] = \[\{ id: "1-flow", Button: M0 \}, \{ id: "2-unreleased", Button: M1 \}/);
});

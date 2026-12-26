import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const GEN = new URL("../skills/sc-decision-html/generator/tools/build-page.mjs", import.meta.url).pathname;

test("the bundled generator builds a page the dashboard accepts", () => {
  const dir = mkdtempSync(join(tmpdir(), "decision-page-"));
  try {
    const data = join(dir, "data.json");
    writeFileSync(data, JSON.stringify({
      type: "reading", product: "Test", title: "A page", summary: "What it is about.", status_page: null,
      context: [{ title: "One card", text: "Some text." }],
    }));
    execFileSync("node", [GEN, data]);
    const html = readFileSync(join(dir, "index.html"), "utf8");
    assert.match(html, /data-page-type="reading"/);
    assert.match(html, /default-src 'none'/);
    assert.doesNotMatch(html, /unsafe-/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

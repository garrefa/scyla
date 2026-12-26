import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");

test("install links the skills, lets Codex write the data folder, and runs again without changes", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "scylla-install-"));
  try {
    fs.mkdirSync(path.join(home, ".claude"));
    fs.mkdirSync(path.join(home, ".codex"));
    fs.mkdirSync(path.join(home, ".claude", "skills", "sc-decision-html"), { recursive: true }); // a real folder: kept
    const data = path.join(home, "data");
    const env = { ...process.env, HOME: home, SCYLLA_SKIP_BUILD: "1", DASHBOARD_DATA: data, DASHBOARD_DOCS: path.join(home, "docs") };
    const run = () => execFileSync(path.join(root, "install.sh"), ["--no-start"], { env, encoding: "utf8" });

    const out = run();
    assert.equal(fs.readlinkSync(path.join(home, ".claude", "skills", "sc-dashboard")), path.join(root, "skills", "sc-dashboard"));
    assert.equal(fs.readlinkSync(path.join(home, ".codex", "skills", "sc-dashboard")), path.join(root, "skills", "sc-dashboard"));
    assert.ok(!fs.lstatSync(path.join(home, ".claude", "skills", "sc-decision-html")).isSymbolicLink(), "a real skill folder is left alone");
    assert.match(out, /Send this to one Claude session/);
    assert.match(out, /Send this to each open Codex thread/);
    assert.ok(fs.existsSync(data) && fs.existsSync(path.join(home, "docs")));

    run();
    const cfg = fs.readFileSync(path.join(home, ".codex", "config.toml"), "utf8");
    assert.equal(cfg.match(/\[sandbox_workspace_write\]/g)?.length, 1, "the Codex setting is added once");
    assert.ok(cfg.includes(`writable_roots = ["${data}"]`));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

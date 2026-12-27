// The website binds to 127.0.0.1 when DASHBOARD_BIND is unset, and only to the listed addresses when it is set.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const root = path.resolve(import.meta.dirname, "..");
const lan = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === "IPv4" && !i.internal)?.address;

const start = (extra) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "dashboard-bind-"));
  const env = { ...process.env, DASHBOARD_DATA: data, DASHBOARD_PORT: "0", NEXT_TELEMETRY_DISABLED: "1", NODE_ENV: "production", ...extra };
  if (!("DASHBOARD_BIND" in extra)) delete env.DASHBOARD_BIND;
  const server = spawn(process.execPath, ["server.mjs"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  const listening = new Promise((ok, fail) => {
    let out = "";
    server.stdout.on("data", (d) => {
      out += d;
      const m = out.match(/listening (http:\/\/\S+?)\/#k=/);
      if (m) ok(m[1]);
    });
    server.stderr.on("data", (d) => { out += d; });
    server.on("exit", (c) => fail(new Error(`server exited ${c}: ${out}`)));
  });
  return { server, data, listening };
};

const stop = ({ server, data }) => {
  server.kill();
  fs.rmSync(data, { recursive: true, force: true });
};

test("without DASHBOARD_BIND the server listens on 127.0.0.1", async () => {
  const run = start({});
  try {
    const base = await run.listening;
    assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.equal((await fetch(base + "/")).status, 200);
    if (lan) await assert.rejects(fetch(`http://${lan}:${new URL(base).port}/`));
  } finally {
    stop(run);
  }
});

test("DASHBOARD_BIND still limits the listen address", async (t) => {
  if (!lan) t.skip("no non-loopback IPv4 address");
  const run = start({ DASHBOARD_BIND: lan });
  try {
    const base = await run.listening;
    assert.equal(base, `http://${lan}:${new URL(base).port}`);
    assert.equal((await fetch(base + "/")).status, 200);
    await assert.rejects(fetch(`http://127.0.0.1:${new URL(base).port}/`));
  } finally {
    stop(run);
  }
});

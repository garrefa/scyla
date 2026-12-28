// Runs the built app on each address in DASHBOARD_BIND (comma-separated), or on 127.0.0.1 when that is unset. One process, so live updates are shared.
import { createServer } from "node:http";
import os from "node:os";
import next from "next";
import { dismissArchived } from "./lib/sessions.ts";
import { key } from "./lib/store.ts";

const binds = (process.env.DASHBOARD_BIND || "127.0.0.1").split(",").map((s) => s.trim()).filter(Boolean);
const port = Number(process.env.DASHBOARD_PORT ?? 8792);
if (!binds.length || binds.some((b) => ["0.0.0.0", "::", "*"].includes(b))) {
  console.error("DASHBOARD_BIND must list private addresses, never 0.0.0.0");
  process.exit(1);
}

const app = next({ dev: false, dir: import.meta.dirname });
const handle = app.getRequestHandler();
await app.prepare();
for (const b of binds) {
  const s = createServer((req, res) => handle(req, res));
  s.on("error", (e) => {
    console.error(`cannot listen on ${b}:${port}: ${e.message}`);
    process.exit(1); // launchd restarts us; the address may not be up yet
  });
  // In a terminal, with the key, so opening the printed address once signs the browser in. Never into a log file, which other accounts may read.
  s.listen(port, b, () => console.log(`listening http://${b.includes(":") ? `[${b}]` : b}:${s.address().port}${process.stdout.isTTY ? `/#k=${key()}` : "  (dashboard url prints it with the key)"}`));
}

// The Flow page's history grows without anyone looking at it: Claude Code deletes its logs after about a month. A read of the page's data starts the update.
const update = () => fetch(`http://${binds[0]}:${port}/api/flow`).then((r) => r.body?.cancel()).catch((e) => console.error(`flow: ${e.message}`));
if (port) setTimeout(update, 5000).unref();
if (port) setInterval(update, 3_600_000).unref();

// A session can be archived without finishing its card; nobody would update that card again.
const sweep = () => dismissArchived().forEach((c) => console.log(`dismissed ${c.session} (${c.status}): its session is archived`));
if (port) sweep();
if (port) setInterval(sweep, 600_000).unref();

// The local network address changes now and then; exit when one disappears so launchd restarts us on the new one.
const up = () => new Set(Object.values(os.networkInterfaces()).flat().map((i) => i.address));
setInterval(() => {
  const missing = binds.filter((b) => !up().has(b));
  if (missing.length) {
    console.error(`address gone: ${missing.join(", ")}; exiting for a restart`);
    process.exit(1);
  }
}, 60_000).unref();

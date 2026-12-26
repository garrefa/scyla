// Runs the built app on each private address in DASHBOARD_BIND (comma-separated). One process, so live updates are shared.
import { createServer } from "node:http";
import os from "node:os";
import next from "next";
import { dismissArchived } from "./lib/sessions.ts";
import { key } from "./lib/store.ts";

const binds = (process.env.DASHBOARD_BIND || "").split(",").map((s) => s.trim()).filter(Boolean);
const port = Number(process.env.DASHBOARD_PORT ?? 8792);
if (!binds.length || binds.some((b) => ["0.0.0.0", "::", "*"].includes(b))) {
  console.error("DASHBOARD_BIND must list private addresses, never 0.0.0.0");
  process.exit(1);
}

// A clickable link (OSC 8) in a terminal; plain text in a log or pipe.
const link = (url) => (process.stdout.isTTY ? `\x1b]8;;${url}\x1b\\${url}\x1b]8;;\x1b\\` : url);
const app = next({ dev: false, dir: import.meta.dirname });
const handle = app.getRequestHandler();
await app.prepare();
for (const b of binds) {
  const s = createServer((req, res) => handle(req, res));
  s.on("error", (e) => {
    console.error(`cannot listen on ${b}:${port}: ${e.message}`);
    process.exit(1); // launchd restarts us; the address may not be up yet
  });
  // With the key, so opening the printed address once signs the browser in (under launchd it goes to data/server.log).
  s.listen(port, b, () => console.log(`listening ${link(`http://${b.includes(":") ? `[${b}]` : b}:${s.address().port}/#k=${key()}`)}`));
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

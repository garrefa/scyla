// gitlab.com through the local `glab` CLI, signed in as the owner. GitHub is no longer used.
import { execFile } from "node:child_process";

// mise's shim refuses to run outside a project folder, so call the binary it points at
export const GLAB = process.env.DASHBOARD_GLAB || `${process.env.HOME}/.local/share/mise/installs/glab/latest/bin/glab`;

export type Api = (path: string) => Promise<any>;

/** `glab api` output as text; POST when asked. */
export const glabText = (path: string, method = "GET") =>
  new Promise<string>((ok, fail) =>
    execFile(GLAB, ["api", "-X", method, path], { timeout: 30_000, maxBuffer: 64 * 1024 * 1024 }, (e, out, err) =>
      e ? fail(new Error(err || e.message)) : ok(out),
    ),
  );

export const glab: Api = async (path) => JSON.parse(await glabText(path));

export const project = (p: string) => `projects/${encodeURIComponent(p)}`;

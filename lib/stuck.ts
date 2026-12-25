// Stuck work: a card's open merge request that can't merge, or a "working" card whose Claude or Codex session has gone quiet.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { codexRows, codexState } from "./codex.ts";
import { glab, project } from "./gitlab.ts";
import { CODEX_ID, MR_URL } from "./links.ts";
import type { Card } from "./store";

export type View = (url: string) => Promise<any>;

const view: View = (url) => {
  const [, p, iid] = url.match(MR_URL)!;
  return glab(`${project(p)}/merge_requests/${iid}`);
};

// shortcut: no merge train check; vekt0r merges without one. Add it if a merge train comes back.
export function prProblems(mr: any): string[] {
  if (mr?.state !== "opened") return [];
  const out: string[] = [];
  if (mr.head_pipeline?.status === "failed") out.push("has a failed check");
  if (mr.has_conflicts) out.push("has a merge conflict");
  return out;
}

const cache = new Map<string, { problems: string[]; at: number }>();
const FRESH = 3 * 60_000;

async function problemsOf(url: string, api: View): Promise<string[]> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < FRESH) return hit.problems;
  try {
    const problems = prProblems(await api(url));
    cache.set(url, { problems, at: Date.now() });
    return problems;
  } catch {
    return hit?.problems ?? []; // GitLab offline or rate-limited: keep the last answer
  }
}

/** When the app session last did anything, subagents included (ms); null when its files can't be found. */
export function lastActivity(id: string, home = os.homedir()): number | null {
  if (CODEX_ID.test(id)) return codexActivity(id, codexState(home));
  if (!/^local_[0-9a-f-]{36}$/.test(id)) return null;
  const list = (dir: string) => {
    try {
      return fs.readdirSync(dir).map((n) => path.join(dir, n));
    } catch {
      return [];
    }
  };
  const store = path.join(home, "Library/Application Support/Claude/claude-code-sessions");
  // shortcut: reads the desktop app's own files (not a public format); no alert if they move
  const file = list(store).flatMap(list).map((d) => path.join(d, `${id}.json`)).find((f) => fs.existsSync(f));
  if (!file) return null;
  try {
    const s = JSON.parse(fs.readFileSync(file, "utf8"));
    let last = Number(s.lastActivityAt) || 0;
    const touch = (f: string) => {
      try {
        last = Math.max(last, fs.statSync(f).mtimeMs);
      } catch {}
    };
    if (/^[0-9a-f-]{36}$/.test(s.cliSessionId ?? ""))
      for (const project of list(path.join(home, ".claude/projects"))) {
        touch(path.join(project, `${s.cliSessionId}.jsonl`));
        const sub = path.join(project, s.cliSessionId);
        if (fs.existsSync(sub)) for (const f of fs.readdirSync(sub, { recursive: true })) touch(path.join(sub, String(f)));
      }
    return last || null;
  } catch {
    return null;
  }
}

/** When a Codex thread or one it spawned last wrote anything (ms); null when Codex doesn't know it. */
export function codexActivity(id: string, state: string | null): number | null {
  const rows = codexRows(state, "select updated_at_ms as at, rollout_path as log from threads where id = ? or id in (select child_thread_id from thread_spawn_edges where parent_thread_id = ?)", id, id);
  if (!rows.length) return null;
  let last = 0;
  for (const r of rows) {
    last = Math.max(last, Number(r.at) || 0);
    try {
      last = Math.max(last, fs.statSync(String(r.log)).mtimeMs); // the log moves on during a long turn, the row only between turns
    } catch {} // Codex prunes old logs; the row's time stays
  }
  return last || null;
}

// shortcut: one tool call or command that writes nothing for 15 minutes counts as idle; so does a session waiting on others
export const IDLE_MIN = 15;

/** Why each card's work is stuck, by card name; cards with no reason are left out. */
export async function stuckWork(cards: Card[], api: View = view, last = lastActivity, now = Date.now()): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  await Promise.all(
    cards.map(async (c) => {
      const urls = [...new Set((c.links ?? []).map((l) => l.url).filter((u) => MR_URL.test(u)))];
      const why = (await Promise.all(urls.map(async (u) => (await problemsOf(u, api)).map((p) => `PR#${u.match(MR_URL)![2]} ${p}`)))).flat();
      const seen = c.status === "working" && c.app ? last(c.app.id) : null;
      const idle = seen === null ? 0 : Math.floor((now - seen) / 60_000);
      if (idle > IDLE_MIN) why.push(`Session idle ${idle < 120 ? `${idle} min` : `${Math.round(idle / 60)} h`}`);
      if (why.length) out[c.session] = why;
    }),
  );
  return out;
}

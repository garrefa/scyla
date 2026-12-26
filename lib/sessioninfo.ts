// What each card's session is doing: working or idle (counting its subagents and the sessions it started), how many of the sessions and agents it started are still active, how many PRs are its own and how many of those are open, and its project.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { codexRows, codexState } from "./codex.ts";
import type { Db } from "./flowdb.ts";
import { CODEX_ID, MR_URL } from "./links.ts";
import { codexActivity } from "./stuck.ts";
import type { PrState } from "./releases.ts";
import type { Card } from "./store.ts";

export type Info = { working: boolean; sessions: number; agents: number; prs: number; open: number; project: string | null };

const list = (dir: string) => {
  try {
    return fs.readdirSync(dir).map((n) => path.join(dir, n));
  } catch {
    return [];
  }
};

// shortcut: reads the desktop app's own session files (not a public format); the counts go to 0 if they move
function claudeRecords(home: string): any[] {
  const store = path.join(home, "Library/Application Support/Claude/claude-code-sessions");
  return list(store).flatMap(list).flatMap(list).filter((f) => /local_[0-9a-f-]{36}\.json$/.test(f)).flatMap((f) => {
    try {
      return [JSON.parse(fs.readFileSync(f, "utf8"))];
    } catch {
      return []; // being rewritten: read again next minute
    }
  });
}

const agentLogs = (home: string, cli: string) =>
  /^[0-9a-f-]{36}$/.test(cli ?? "") ? list(path.join(home, ".claude/projects")).flatMap((p) => list(path.join(p, cli, "subagents"))).filter((f) => /\/agent-[^/]+\.jsonl$/.test(f)) : [];
const mtime = (f: string) => {
  try {
    return fs.statSync(f).mtimeMs;
  } catch {
    return 0;
  }
};

const mostCommon = (xs: (string | null)[]) => {
  const n = new Map<string, number>();
  for (const x of xs) if (x) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

// shortcut: no open turn is recorded for a Codex thread or a subagent, so one that wrote in the last 2 minutes counts as working
const RUNNING_MS = 2 * 60_000;

/** The repository a folder belongs to, by its folder name: a worktree's `.git` file points at the main repository. Null outside a repository. */
export function projectOf(dir: string | null | undefined): string | null {
  if (!dir) return null;
  for (let d = dir; ; d = path.dirname(d)) {
    try {
      const git = path.join(d, ".git");
      if (fs.statSync(git).isDirectory()) return path.basename(d);
      const to = fs.readFileSync(git, "utf8").match(/^gitdir: (.+?)\/\.git(\/|$)/m);
      if (to) return path.basename(path.resolve(d, to[1]));
    } catch {} // no .git here: look one folder up
    if (path.dirname(d) === d) return null;
  }
}

/** The Info of each card that names its session, by card name. `states`: GitLab's answer for the PRs cards link (prStates), fresher than the Flow database. */
export function sessionInfo(cards: Card[], db: Db | null, home = os.homedir(), codex = codexState(home), now = Date.now(), states: Record<string, PrState> = {}): Record<string, Info> {
  const ids = new Set(cards.flatMap((c) => (c.app?.id ? [c.app.id] : [])));
  if (!ids.size) return {};
  const records = [...ids].some((id) => !CODEX_ID.test(id)) ? claudeRecords(home) : [];
  const byId = new Map(records.map((r) => [r.sessionId, r]));
  const prsOf = (id: string): string[] => {
    try {
      return (db?.prepare("select distinct p.url from pr p join push u on u.branch = p.branch join session s on s.cli = u.cli where s.app = ?").all(id) ?? []).map((r: any) => String(r.url));
    } catch {
      return []; // no Flow database yet
    }
  };
  const norm = (u: string) => u.replace(/\/$/, "");
  const live = new Map(Object.entries(states).map(([u, s]) => [norm(u), s]));
  // open: GitLab's answer when it gave one, else the Flow database's (drafts are open); an unknown state doesn't count
  const isOpen = (url: string) => {
    const s = live.get(url);
    if (s && s !== "unknown") return s === "open";
    try {
      return (db?.prepare("select state from pr where url = ? or url = ?").get(url, url + "/") as any)?.state === "opened";
    } catch {
      return false;
    }
  };
  const out: Record<string, Info> = {};
  for (const c of cards) {
    const id = c.app?.id;
    if (!id) continue;
    const links = (c.links ?? []).map((l) => l.url).filter((u) => MR_URL.test(u));
    const urls = new Set([...prsOf(id), ...links].map(norm));
    const prs = urls.size;
    const open = [...urls].filter(isOpen).length;
    if (CODEX_ID.test(id)) {
      const seen = codexActivity(id, codex);
      // active: not archived, and wrote in the last 2 minutes (the row moves only between turns, the log during one)
      const agents = codexRows(codex, "select t.updated_at_ms as at, t.rollout_path as log from thread_spawn_edges e join threads t on t.id = e.child_thread_id where e.parent_thread_id = ? and t.archived = 0", id)
        .filter((t) => now - Math.max(Number(t.at) || 0, mtime(String(t.log))) < RUNNING_MS).length;
      const cwd = codexRows(codex, "select cwd from threads where id = ?", id)[0]?.cwd;
      out[c.session] = { working: seen !== null && now - seen < RUNNING_MS, sessions: 0, agents, prs, open, project: projectOf(cwd ? String(cwd) : null) };
      continue;
    }
    const r = byId.get(id);
    const inTurn = (x: any) => !!x && x.turnOpenAt != null && !x.isArchived; // the app sets turnOpenAt when a turn starts and drops it when the turn ends
    const spawned = records.filter((s) => s.spawnedFrom?.sessionId === id);
    const running = (r ? agentLogs(home, r.cliSessionId) : []).filter((f) => now - mtime(f) < RUNNING_MS); // a finished subagent stops writing
    out[c.session] = {
      working: inTurn(r) || spawned.some(inTurn) || running.length > 0, // a background subagent runs on after its parent's turn ends
      sessions: spawned.filter((s) => !s.isArchived).length, // archived ones are finished
      agents: running.length,
      prs,
      open,
      // a coordinator may sit outside any repository: then the repository most of the sessions it started work in
      project: projectOf(r?.originCwd ?? r?.cwd) ?? mostCommon(spawned.map((s) => projectOf(s.originCwd ?? s.cwd))),
    };
  }
  return out;
}

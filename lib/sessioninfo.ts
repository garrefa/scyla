// What each card's session is doing: running a turn or idle, how many sessions and subagents it started, and how many PRs are its own.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { codexRows, codexState } from "./codex.ts";
import type { Db } from "./flowdb.ts";
import { CODEX_ID, MR_URL } from "./links.ts";
import { codexActivity } from "./stuck.ts";
import type { Card } from "./store.ts";

export type Info = { working: boolean; sessions: number; agents: number; prs: number };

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

const agentsOf = (home: string, cli: string) =>
  /^[0-9a-f-]{36}$/.test(cli ?? "")
    ? list(path.join(home, ".claude/projects")).reduce((n, p) => n + list(path.join(p, cli, "subagents")).filter((f) => /\/agent-[^/]+\.jsonl$/.test(f)).length, 0)
    : 0;

// shortcut: Codex records no open turn, so a thread that wrote in the last 2 minutes counts as running
const CODEX_RUNNING_MS = 2 * 60_000;

/** The Info of each card that names its session, by card name. */
export function sessionInfo(cards: Card[], db: Db | null, home = os.homedir(), codex = codexState(home), now = Date.now()): Record<string, Info> {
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
  const out: Record<string, Info> = {};
  for (const c of cards) {
    const id = c.app?.id;
    if (!id) continue;
    const links = (c.links ?? []).map((l) => l.url).filter((u) => MR_URL.test(u));
    const prs = new Set([...prsOf(id), ...links].map((u) => u.replace(/\/$/, ""))).size;
    if (CODEX_ID.test(id)) {
      const seen = codexActivity(id, codex);
      const agents = codexRows(codex, "select count(*) as n from thread_spawn_edges where parent_thread_id = ?", id)[0]?.n ?? 0;
      out[c.session] = { working: seen !== null && now - seen < CODEX_RUNNING_MS, sessions: 0, agents: Number(agents), prs };
      continue;
    }
    const r = byId.get(id);
    out[c.session] = {
      working: !!r && r.turnOpenAt != null && !r.isArchived, // the app sets turnOpenAt when a turn starts and drops it when the turn ends
      sessions: records.filter((s) => s.spawnedFrom?.sessionId === id).length,
      agents: r ? agentsOf(home, r.cliSessionId) : 0,
      prs,
    };
  }
  return out;
}

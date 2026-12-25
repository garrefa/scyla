// Codex threads, read from the Codex app's own state database (read only).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const num = (n: string) => Number(n.match(/\d+/)?.[0] ?? 0);

// shortcut: ~/.codex/state_<n>.sqlite is Codex's own file, not a public format; <n> is its schema version, so the highest is read. DASHBOARD_CODEX_STATE points elsewhere if it moves.
export function codexState(home = os.homedir()): string | null {
  if (process.env.DASHBOARD_CODEX_STATE) return process.env.DASHBOARD_CODEX_STATE;
  try {
    const f = fs.readdirSync(path.join(home, ".codex")).filter((n) => /^state_\d+\.sqlite$/.test(n)).sort((a, b) => num(b) - num(a))[0];
    return f ? path.join(home, ".codex", f) : null;
  } catch {
    return null; // no Codex here
  }
}

/** Rows from the Codex state database; none when it is missing, busy or shaped differently. */
export function codexRows(file: string | null, sql: string, ...args: (string | number)[]): any[] {
  if (!file) return [];
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    return db.prepare(sql).all(...args);
  } catch {
    return [];
  } finally {
    db?.close();
  }
}

// What the Codex app lists as a conversation: not archived, not empty, not attached to another thread, started by a person (not `codex exec` or a subagent)
export const CODEX_VISIBLE = `archived = 0 and preview <> '' and attached_thread_parent_id is null and source in ('cli', 'vscode', '{"custom":"atlas"}', '{"custom":"chatgpt"}')`;
// A thread's short name once Codex has given it one; until then its title, which is the first prompt
export const CODEX_TITLE = "coalesce(nullif(name, ''), title)";

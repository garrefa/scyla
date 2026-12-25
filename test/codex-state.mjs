// A hand-made Codex state database with only the columns the dashboard reads. Nothing in it comes from a real Codex.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const tid = (n) => `01a2ae7c-0000-7000-8000-${String(n).padStart(12, "0")}`;

/** threads: [{ id, title, name, source, at (ms), cwd, log, archived, preview, attached, parent }]; returns the file. */
export function codexState(threads, dir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-"))) {
  const file = path.join(dir, "state_5.sqlite");
  const db = new DatabaseSync(file);
  db.exec(`create table threads (id text primary key, rollout_path text not null, updated_at_ms integer, recency_at_ms integer not null default 0, cwd text not null,
    title text not null, name text, source text not null default 'vscode', archived integer not null default 0, preview text not null default '', attached_thread_parent_id text);
    create table thread_spawn_edges (parent_thread_id text not null, child_thread_id text not null primary key, status text not null)`);
  for (const t of threads) {
    db.prepare("insert into threads values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(t.id, t.log ?? "/nonexistent.jsonl", t.at ?? 0, t.at ?? 0, t.cwd ?? "/x", t.title ?? "", t.name ?? null, t.source ?? "vscode", t.archived ? 1 : 0, t.preview ?? "hi", t.attached ?? null);
    if (t.parent) db.prepare("insert into thread_spawn_edges values (?, ?, 'completed')").run(t.parent, t.id);
  }
  db.close();
  return file;
}

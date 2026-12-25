// The Flow page's SQLite file, data/flow.db. The `dashboard` command writes steps and the queue to it; the website adds what GitLab and the session logs know.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { dataDir } from "./store.ts";

export type Db = DatabaseSync;

export function openDb(file = path.join(dataDir(), "flow.db")): Db {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { timeout: 10_000 }); // sessions write to it too, so wait for their turn to end
  db.exec(fs.readFileSync(path.join(process.cwd(), "lib", "flow.sql"), "utf8"));
  return db;
}

let shared: Db | undefined;
export const flowDb = () => (shared ??= openDb());

export const iso = (t: string | number) => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");

export const getMeta = (db: Db, key: string) => db.prepare("select value from meta where key = ?").get(key)?.value as string | undefined;
export const setMeta = (db: Db, key: string, value: string) =>
  void db.prepare("insert into meta values (?, ?) on conflict (key) do update set value = excluded.value").run(key, value);

/** The last good answer kept under `key`. A database problem counts as no answer, so it never stops a fresh one from showing. */
export function readKept<T>(key: string): T | undefined {
  try {
    const saved = getMeta(flowDb(), key);
    return saved && JSON.parse(saved);
  } catch (e) {
    console.error(`${key}: could not read it from the database: ${e instanceof Error ? e.message : e}`);
  }
}
export function keep(key: string, value: unknown) {
  try {
    setMeta(flowDb(), key, JSON.stringify(value));
  } catch (e) {
    console.error(`${key}: could not save it in the database: ${e instanceof Error ? e.message : e}`);
  }
}

/** Runs `work` as one transaction: all of its rows are saved, or none. */
export function atOnce(db: Db, work: () => void) {
  db.exec("begin immediate");
  try {
    work();
    db.exec("commit");
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
}

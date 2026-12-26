// Claude and Codex sessions active lately, read from each app's own session records (read only), and the clean-up of cards whose session is archived.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CODEX_TITLE, CODEX_VISIBLE, codexRows, codexState } from "./codex.ts";
import { cardsDir, dismissedDir, readCards } from "./store.ts";

export type Session = { id: string; title: string; lastActive: number };

// <account>/<org>/local_<id>.json, one per Code-tab session, with title, lastActivityAt (ms) and isArchived
const DIR = process.env.DASHBOARD_CLAUDE_SESSIONS || path.join(os.homedir(), "Library/Application Support/Claude/claude-code-sessions");
const WEEK = 7 * 24 * 60 * 60_000;

export function recentSessions(dir = DIR, now = Date.now(), codex = codexState()): Session[] {
  const out: Session[] = codexRows(codex, `select id, ${CODEX_TITLE} as title, recency_at_ms as at from threads where ${CODEX_VISIBLE} and recency_at_ms >= ?`, now - WEEK)
    .map((t) => ({ id: String(t.id), title: String(t.title || "Untitled session"), lastActive: Number(t.at) }));
  let files: string[] = [];
  try {
    files = fs.readdirSync(dir, { recursive: true, encoding: "utf8" });
  } catch {} // no Claude app here (another OS or user)
  for (const f of files) {
    if (!/(^|[\\/])local_[^\\/]+\.json$/.test(f)) continue;
    try {
      const s = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      if (s.isArchived !== false || typeof s.lastActivityAt !== "number" || now - s.lastActivityAt > WEEK) continue;
      out.push({ id: s.sessionId, title: s.title || "Untitled session", lastActive: s.lastActivityAt });
    } catch {} // a file the app is writing right now; the next poll reads it
  }
  return out.sort((a, b) => b.lastActive - a.lastActive);
}

/** Moves the cards of archived Claude sessions to data/dismissed/, whatever their status, and returns them. */
export function dismissArchived(dir = DIR) {
  const cards = readCards().filter((c) => c.app?.id);
  let files: string[];
  try {
    files = cards.length ? fs.readdirSync(dir, { recursive: true, encoding: "utf8" }) : [];
  } catch {
    return []; // no Claude app here
  }
  return cards.filter((c) => {
    const f = files.find((f) => path.basename(f) === `${c.app!.id}.json`);
    try {
      // only a record that says so counts: a missing or half-written one leaves the card alone
      if (!f || JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).isArchived !== true) return false;
      fs.mkdirSync(dismissedDir(), { recursive: true });
      fs.renameSync(path.join(cardsDir(), `${c.session}.json`), path.join(dismissedDir(), `${c.session}.json`));
      return true;
    } catch {
      return false; // the next check tries again
    }
  });
}

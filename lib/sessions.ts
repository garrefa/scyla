// Claude sessions active lately, read from the Claude desktop app's own session records (read only).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type Session = { id: string; title: string; lastActive: number };

// <account>/<org>/local_<id>.json, one per Code-tab session, with title, lastActivityAt (ms) and isArchived
const DIR = process.env.DASHBOARD_CLAUDE_SESSIONS || path.join(os.homedir(), "Library/Application Support/Claude/claude-code-sessions");
const WEEK = 7 * 24 * 60 * 60_000;

export function recentSessions(dir = DIR, now = Date.now()): Session[] {
  let files: string[];
  try {
    files = fs.readdirSync(dir, { recursive: true, encoding: "utf8" });
  } catch {
    return []; // no Claude app here (another OS or user)
  }
  const out: Session[] = [];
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

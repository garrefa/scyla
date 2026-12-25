// The page uses this file too, so it imports nothing that runs processes.

/** A GitLab merge request link: [project path, iid]. */
export const MR_URL = /^https:\/\/gitlab\.com\/([\w.-]+(?:\/[\w.-]+)+)\/-\/merge_requests\/(\d+)\/?$/;

// merge request links always read PR#<number>, whatever label the session wrote
export const linkName = (l: { label?: string; url: string }) => {
  const m = l.url.match(MR_URL);
  return m ? `PR#${m[2]}` : l.label || "Open";
};

// A Claude app session id is local_<uuid>; a Codex thread id is a bare uuid. Card JSON comes from sessions and lands in an href, so both are checked strictly.
const CLAUDE_ID = /^local_[0-9a-f-]{36}$/;
export const CODEX_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The app that runs a session and the link that opens it there; null for an id neither app uses. */
export function appOf(id: string | undefined | null): { name: "Claude" | "Codex"; href: string } | null {
  if (!id) return null;
  if (CLAUDE_ID.test(id)) return { name: "Claude", href: `claude://claude.ai/epitaxy/${id}` };
  // shortcut: codex://threads/<id> is the scheme the ChatGPT app registers, read from its files, not documented
  if (CODEX_ID.test(id)) return { name: "Codex", href: `codex://threads/${id}` };
  return null;
}

// Fills data/flow.db with what sessions don't record: merge requests, pipelines and releases from GitLab, and blocked tool calls, pushes and subagents' times from the session logs.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { codexRows, codexState } from "./codex.ts";
import { type Db, atOnce, flowDb, getMeta, iso, setMeta } from "./flowdb.ts";
import { type Api, glab, project } from "./gitlab.ts";
import { REF, REPO } from "./release.ts";

const text = (c: any): string => (typeof c === "string" ? c : (c ?? []).map((x: any) => x.text ?? "").join(" "));
const CATCH_ALL = "ODD-283"; // the issue for small updates: many unrelated pull requests, so its times mean nothing

export const issuesIn = (title: string) => [...new Set(title.match(/\b[A-Z][A-Z0-9]*-\d+\b/g) ?? [])].filter((i) => i !== CATCH_ALL);
/** A merge group's description lists its parts in a table: "| !166 | what changes |". */
export const partsIn = (text: string | null) => [...new Set([...(text ?? "").matchAll(/^\|\s*\[?!(\d+)/gm)].map((m) => Number(m[1])))];

/** What one note says about the merge request's way through the flow; null when nothing. */
export function eventOf(note: any): string | null {
  const b = String(note.body ?? "");
  if (note.system) {
    if (b.startsWith("marked this merge request as **ready**")) return "ready";
    if (b.startsWith("marked this merge request as **draft**")) return "draft";
    if (b.startsWith("approved this merge request")) return "approved";
    if (/^added \d+ commits?/.test(b)) return b.includes("from branch <code>") ? "rebase" : "push";
    return null;
  }
  if (b.startsWith("@coderabbitai review")) return "ask";
  if (note.resolvable && b.includes("coderabbit-ai-generated") && /\b(Critical|Major|Minor|Trivial)\b/.test(b.slice(0, 400))) return "finding";
  return null;
}

async function pages(api: Api, url: string): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; ; page++) {
    const got: any[] = await api(`${url}${url.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
    out.push(...got);
    if (got.length < 100) return out;
  }
}

async function each<T>(items: T[], work: (item: T) => Promise<void>, width = 6) {
  const todo = [...items];
  await Promise.all(Array.from({ length: width }, async () => {
    for (let x = todo.shift(); x !== undefined; x = todo.shift()) await work(x);
  }));
}

const ENDED = ["success", "failed", "canceled"];

export async function syncGitlab(db: Db, api: Api = glab, now = Date.now()) {
  const P = project(REPO);
  const since = getMeta(db, "gitlab");
  const after = since ? `&updated_after=${iso(Date.parse(since) - 5 * 60_000)}` : "";
  const changed = await pages(api, `${P}/merge_requests?state=all${after}`);
  // a pipeline that ends doesn't mark its merge request as updated, so read every open one again
  const all = new Map([...changed, ...(since ? await pages(api, `${P}/merge_requests?state=opened`) : [])].map((m) => [m.iid, m]));

  await each([...all.values()], async (m) => {
    const [notes, pipelines] = await Promise.all([
      pages(api, `${P}/merge_requests/${m.iid}/notes?sort=asc`),
      api(`${P}/merge_requests/${m.iid}/pipelines?per_page=100`),
    ]);
    const known = new Set(db.prepare("select id from ci_run where pr = ? and ended is not null").all(m.iid).map((r) => r.id));
    const runs: any[] = [];
    for (const p of pipelines) {
      if (p.source !== "merge_request_event" || ["manual", "skipped"].includes(p.status) || known.has(p.id)) continue;
      const end = ENDED.includes(p.status);
      const [d, jobs] = end ? await Promise.all([api(`${P}/pipelines/${p.id}`), api(`${P}/pipelines/${p.id}/jobs?per_page=100`)]) : [p, []];
      const slow = jobs.reduce((a: any, j: any) => ((j.duration ?? 0) > (a?.duration ?? 0) ? j : a), null);
      runs.push([p.id, m.iid, p.status, iso(p.created_at), end ? iso(d.finished_at ?? p.updated_at) : null, end ? (d.duration ?? null) : null, slow?.name ?? null, slow ? Math.round(slow.duration) : null]);
    }
    atOnce(db, () => {
      db.prepare("insert or replace into pr values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
        m.iid, m.title.replace(/^Draft: /, ""), m.state, m.draft ? 1 : 0, m.detailed_merge_status ?? "", m.target_branch, m.web_url, iso(m.created_at),
        m.merged_at ? iso(m.merged_at) : null, JSON.stringify(issuesIn(m.title)), JSON.stringify(partsIn(m.description)), m.source_branch ?? "");
      for (const n of notes) {
        const kind = eventOf(n);
        if (kind) db.prepare("insert or ignore into pr_event values (?, ?, ?)").run(m.iid, kind, iso(n.created_at));
      }
      for (const r of runs) db.prepare("insert or replace into ci_run values (?, ?, ?, ?, ?, ?, ?, ?)").run(...r);
    });
  });

  const releases: any[] = await api(`${P}/pipelines?ref=${encodeURIComponent(REF)}&status=success&name=release&per_page=100`);
  atOnce(db, () => {
    for (const r of releases) db.prepare("insert or ignore into release values (?, ?, ?)").run(r.id, iso(r.created_at), iso(r.updated_at));
    setMeta(db, "gitlab", iso(now));
  });
}

const BLOCKS: [string, RegExp][] = [
  ["Hook", /^PreToolUse:\S+ hook (error|blocked)/],
  ["Auto mode", /auto mode classifier/],
  ["You", /^The user doesn't want to proceed/],
  ["Safety check", /built-in Claude Code safety check/],
];

/** Who stopped a tool call and why, from the error it got back; null for an ordinary error. */
export function blockOf(text: string): { by: string; reason: string } | null {
  const head = text.slice(0, 400);
  const by = BLOCKS.find(([, r]) => r.test(head))?.[0];
  if (!by) return null;
  return { by, reason: by === "Auto mode" ? (head.match(/Reason: \[([^\]]{1,60})\]/)?.[1] ?? (head.includes("no verdict") ? "No verdict" : "")) : "" };
}

// Codex's words for the same stops. shortcut: read from the Codex binary, not seen in a real log; its auto review's refusals and sandbox denials (plain "Operation not permitted") are not counted.
const CODEX_BLOCKS: [string, RegExp][] = [
  ["Hook", /blocked by PreToolUse hook/],
  ["You", /\b(exec command|patch) rejected by user|command aborted by user/],
];

/** Who stopped a Codex tool call, from what the call got back; null for an ordinary result. */
export function codexBlockOf(text: string): { by: string; reason: string } | null {
  const head = text.slice(0, 600);
  const by = CODEX_BLOCKS.find(([, r]) => r.test(head))?.[0];
  return by ? { by, reason: "" } : null;
}

/** Which app session each transcript belongs to, from the apps' own files (not a public format; the links stop working if they move). */
export async function syncSessions(db: Db, store = path.join(os.homedir(), "Library/Application Support/Claude/claude-code-sessions"), codex = codexState()) {
  // a Codex thread is its own transcript; one it spawned counts as its parent's, as a Claude subagent does. A name once Codex gives one, else the first prompt
  const threads = codexRows(codex, `select t.id as cli, coalesce(e.parent_thread_id, t.id) as app, coalesce(nullif(p.name, ''), p.title, nullif(t.name, ''), t.title) as title from threads t left join thread_spawn_edges e on e.child_thread_id = t.id left join threads p on p.id = e.parent_thread_id`);
  atOnce(db, () => {
    for (const t of threads) db.prepare("insert or replace into session values (?, ?, ?)").run(String(t.cli), String(t.app), String(t.title));
  });
  const files = (await fs.promises.readdir(store, { recursive: true }).catch(() => [] as string[])).filter((f) => /(^|\/)local_[0-9a-f-]{36}\.json$/.test(f));
  for (const f of files) {
    const file = path.join(store, f);
    try {
      const at = Math.round((await fs.promises.stat(file)).mtimeMs);
      if (db.prepare("select size from scanned where file = ?").get(file)?.size === at) continue;
      const s = JSON.parse(await fs.promises.readFile(file, "utf8"));
      atOnce(db, () => {
        for (const cli of new Set([s.cliSessionId, s.lastAssistantCliSessionId])) if (cli) db.prepare("insert or replace into session values (?, ?, ?)").run(String(cli), path.basename(f, ".json"), String(s.title ?? ""));
        db.prepare("insert or replace into scanned values (?, ?)").run(file, at);
      });
    } catch {} // being written: the next read gets it
  }
}

/** The step a subagent works on, from its type and its short description; null when they don't say. */
export function stepOfAgent(type: string, about: string): string | null {
  if (type === "review") return "review";
  if (type === "builder") {
    if (/^(fix|address|apply|resolve|answer)\b/i.test(about) && /finding|review|coderabbit|comment|round/i.test(about)) return "fix";
    return /\b(docs|guide|runbook|document)/i.test(about) ? "docs" : "code";
  }
  if (/browser.?check/i.test(about)) return "browser";
  return /docs?.?check/i.test(about) ? "docs-check" : null;
}

/** A finished subagent's step, issue and time. The time is from the first to the last line of its log. */
async function readAgent(db: Db, file: string, cli: string) {
  if (db.prepare("select 1 from scanned where file = ?").get(file)) return;
  const m = JSON.parse(await fs.promises.readFile(file, "utf8"));
  if (!m.finished) return;
  const about = String(m.description ?? ""), step = stepOfAgent(String(m.agentType), about);
  const title = String(db.prepare("select title from session where cli = ?").get(cli)?.title ?? "");
  const codes = (s: string) => issuesIn(s).filter((i) => i.startsWith("ODD-"));
  const issues = codes(about).length ? codes(about) : codes(title).slice(0, 1);
  const times: string[] = [];
  if (step && issues.length) {
    const log = await fs.promises.open(file.replace(/\.meta\.json$/, ".jsonl"));
    try {
      const { size } = await log.stat(), part = Math.min(size, 256 * 1024), b = Buffer.alloc(part);
      for (const from of [0, size - part]) {
        await log.read(b, 0, part, from);
        times.push(...[...b.toString("utf8").matchAll(/"timestamp":"(\d{4}-[^"]+Z)"/g)].map((x) => iso(x[1])));
      }
    } finally {
      await log.close();
    }
  }
  times.sort();
  atOnce(db, () => {
    if (times.length) for (const i of issues) db.prepare("insert or replace into agent_run values (?, ?, ?, ?, ?, ?, ?)").run(path.basename(file, ".meta.json"), i, step!, times[0], times.at(-1)!, about.slice(0, 200), cli);
    db.prepare("insert or replace into scanned values (?, 0)").run(file);
  });
}

const OVERLAP = 512 * 1024; // read a little again, to find the call that a new result answers

/** Reads the part of a log not read before, line by line, then saves what it found and how far it got. */
async function scanLog(db: Db, file: string, read: (line: string) => void, save: () => void) {
  try {
    const { size } = await fs.promises.stat(file);
    const seen = Number(db.prepare("select size from scanned where file = ?").get(file)?.size ?? 0);
    if (size === seen) return;
    const from = size < seen ? 0 : Math.max(0, seen - OVERLAP);
    let rest = "";
    for await (const chunk of fs.createReadStream(file, { start: from, end: size - 1, encoding: "utf8" })) {
      const parts = (rest + chunk).split("\n");
      rest = parts.pop()!;
      parts.forEach(read);
    }
    read(rest);
    atOnce(db, () => {
      save();
      db.prepare("insert or replace into scanned values (?, ?)").run(file, size);
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") console.error(`session log, ${file}: ${e instanceof Error ? e.message : e}`);
  }
}

const REBASE = /\bgit\b[^\n]*\srebase\s(?!--(abort|continue|skip))/;
const PUSHED = /^ [ *+] .*? -> (\S+)/gm;
const pushOf = (id: string, said: string, call: { at: string }, at: string, cli: string, rebase: string | null) => {
  const near = rebase && Date.parse(at) - Date.parse(rebase) < 2 * 3600_000 ? rebase : null;
  return [...said.matchAll(PUSHED)].map(([, branch]) => [`${id} ${branch}`, branch, call.at, at, cli, near, said.includes("pre-push docs check") ? 1 : 0]);
};
const saveHits = (db: Db, hits: string[][], pushes: (string | number | null)[][]) => {
  for (const h of hits) db.prepare("insert or ignore into blocked values (?, ?, ?, ?, ?, ?)").run(...(h as [string, string, string, string, string, string]));
  for (const p of pushes) db.prepare("insert or ignore into push values (?, ?, ?, ?, ?, ?, ?)").run(...p);
};

// Claude Code deletes its logs after about a month, so what the page needs is copied here: blocked calls, pushes and subagents' times.
// Of a blocked call only the tool's name and the kind of reason are kept, never the call.
export async function syncLogs(db: Db, root = path.join(os.homedir(), ".claude/projects"), match = REPO.split("/")[1]) {
  const dirs = await fs.promises.readdir(root).catch(() => [] as string[]);
  for (const dir of dirs.filter((d) => d.includes(match))) {
    const files = (await fs.promises.readdir(path.join(root, dir), { recursive: true })).sort();
    for (const f of files) {
      if (f.endsWith(".meta.json") && f.includes(`${path.sep}subagents${path.sep}`)) await readAgent(db, path.join(root, dir, f), f.split(path.sep)[0]).catch(() => {}); // half-written or without a log: tried again next time
      if (!f.endsWith(".jsonl")) continue;
      const tools = new Map<string, { name: string; at: string }>();
      const hits: string[][] = [], pushes: (string | number | null)[][] = [];
      let rebase: string | null = null;
      const cli = f.split(path.sep)[0].replace(/\.jsonl$/, ""); // a subagent's log is in its session's folder
      const read = (line: string) => {
        const use = line.includes('"tool_use"'), bad = line.includes('"is_error":true'), push = line.includes(`To gitlab.com:${REPO}`);
        if (!use && !bad && !push) return;
        let d: any;
        try { d = JSON.parse(line); } catch { return; } // the first line after an offset, or one still being written
        if (!Array.isArray(d.message?.content)) return;
        for (const b of d.message.content) {
          if (b?.type === "tool_use" && d.timestamp) {
            tools.set(b.id, { name: String(b.name).split("__").at(-1)!, at: iso(d.timestamp) });
            if (REBASE.test(String(b.input?.command ?? ""))) rebase ??= iso(d.timestamp);
          }
          if (b?.type !== "tool_result" || !d.timestamp) continue;
          const said = text(b.content), call = tools.get(b.tool_use_id);
          if (push && call) {
            const found = pushOf(b.tool_use_id, said, call, iso(d.timestamp), cli, rebase);
            if (found.length) (pushes.push(...found), (rebase = null));
          }
          const why = b.is_error ? blockOf(said) : null;
          if (why) hits.push([b.tool_use_id, iso(d.timestamp), why.by, call?.name ?? "unknown", why.reason, cli]);
        }
      };
      await scanLog(db, path.join(root, dir, f), read, () => saveHits(db, hits, pushes));
    }
  }
}

/** The same history from Codex's logs: one rollout file per thread, found through its state database by the thread's folder. */
export async function syncCodexLogs(db: Db, state = codexState(), match = REPO.split("/")[1]) {
  for (const t of codexRows(state, "select id, rollout_path as log from threads where cwd like ?", `%${match}%`)) {
    const cli = String(t.id);
    const tools = new Map<string, { name: string; at: string }>();
    const hits: string[][] = [], pushes: (string | number | null)[][] = [];
    let rebase: string | null = null;
    const read = (line: string) => {
      if (!line.includes('"custom_tool_call') && !line.includes('"function_call')) return; // calls and their outputs
      let d: any;
      try { d = JSON.parse(line); } catch { return; }
      const p = d.payload;
      if (d.type !== "response_item" || !p?.call_id || !d.timestamp) return;
      const at = iso(d.timestamp);
      if (p.type === "custom_tool_call" || p.type === "function_call") {
        const input = String(p.input ?? p.arguments ?? "");
        // Codex runs most tools through its exec script, so the tool it calls is named in the script
        tools.set(p.call_id, { name: (input.match(/\btools\.(\w+)\(/)?.[1] ?? String(p.name)).split("__").at(-1)!, at });
        if (REBASE.test(input)) rebase ??= at;
        return;
      }
      let said = typeof p.output === "string" ? p.output : text(p.output);
      if (said.startsWith("{")) try { said = String(JSON.parse(said).output ?? said); } catch {} // older Codex wraps a shell's output in JSON
      const call = tools.get(p.call_id);
      if (call && said.includes(`To gitlab.com:${REPO}`)) {
        const found = pushOf(p.call_id, said, call, at, cli, rebase);
        if (found.length) (pushes.push(...found), (rebase = null));
      }
      const why = codexBlockOf(said);
      if (why) hits.push([p.call_id, at, why.by, call?.name ?? "unknown", why.reason, cli]);
    };
    await scanLog(db, String(t.log), read, () => saveHits(db, hits, pushes));
  }
}

// one read at a time in this process; the page asks often and an hourly timer keeps the history without it
const state = { running: undefined as Promise<void> | undefined, at: 0, error: "" };
const FRESH = 2 * 60_000;

export function sync(db = flowDb(), now = Date.now()): Promise<void> {
  if (state.running) return state.running;
  if (now - state.at < FRESH) return Promise.resolve();
  state.at = now;
  state.running = (async () => {
    const got = await Promise.allSettled([syncGitlab(db), syncSessions(db, process.env.DASHBOARD_APP_SESSIONS || undefined).then(() => Promise.all([syncLogs(db, process.env.DASHBOARD_LOGS || undefined), syncCodexLogs(db)]))]);
    state.error = got.flatMap((r) => (r.status === "rejected" ? [String(r.reason?.message ?? r.reason)] : [])).join("; ");
    if (state.error) console.error(`flow: ${state.error}`);
  })().finally(() => (state.running = undefined));
  return state.running;
}

export const syncState = (db = flowDb()) => ({ at: getMeta(db, "gitlab") ?? null, reading: !!state.running, failed: !!state.error });

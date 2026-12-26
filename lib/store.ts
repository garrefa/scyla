// Card and answer files, shared with the `dashboard` CLI (same folder layout).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type Option = {
  answer: string;
  means: string;
  work?: string;
  impact?: string;
  aws_cost?: { monthly: string; one_off: string };
  pros?: string[];
  cons?: string[];
  use_when?: string;
  not_when?: string;
  example?: string;
  code?: string;
  note?: string;
};

export type Question = {
  question: string;
  about?: string;
  words?: { term: string; meaning: string }[];
  options: Option[];
  recommend?: number | null; // index into options
  why?: string;
};

export type Card = {
  session: string;
  workspace?: string;
  issue?: string;
  title?: string;
  status?: string;
  about?: string; // the situation in plain words (waiting cards)
  needs?: string; // the one question, or a summary when there are more
  questions?: Question[]; // cards from `dashboard card`; the older fields below hold one question
  context?: { title: string; text?: string; quote?: string; code?: string }[];
  stops?: string; // what the answers don't approve
  options?: (string | Option)[]; // strings: cards written before about/means
  recommend?: number | null; // index into options
  why?: string;
  decision?: string; // a decision page's path inside the decision-docs folder
  app?: { id: string; title: string } | null; // the Claude app session or Codex thread that wrote the card
  commands?: string[]; // one per line, in the order to run them
  background?: { checked: string[]; ruled_out: string[]; assumptions: string[] };
  links?: { label: string; url: string }[];
  subsessions?: { name: string; status: string; note: string }[];
  updated?: string;
  answered?: string;
  listening?: string; // `dashboard wait` started
  picked?: string; // the session read the answer
};

export const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const MAX_BODY = 64 * 1024;

export const dataDir = () => process.env.DASHBOARD_DATA || path.join(process.cwd(), "data");
export const cardsDir = () => path.join(dataDir(), "cards");
const now = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");

function write(file: string, text: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

export const dismissedDir = () => path.join(dataDir(), "dismissed");

export function readCards(dir = cardsDir()): Card[] {
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort();
  } catch {
    return [];
  }
  const out: Card[] = [];
  for (const n of names) {
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(dir, n), "utf8")));
    } catch {
      // a card being rewritten or hand-broken: skip it until the next change
    }
  }
  return out;
}

export function key(): string {
  const f = path.join(dataDir(), ".key");
  if (!fs.existsSync(f)) {
    fs.mkdirSync(dataDir(), { recursive: true });
    try {
      fs.writeFileSync(f, crypto.randomBytes(24).toString("base64url"), { flag: "wx", mode: 0o600 });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
  return fs.readFileSync(f, "utf8").trim();
}

export function keyOk(given: string | null): boolean {
  const h = (s: string) => crypto.createHash("sha256").update(s).digest();
  return crypto.timingSafeEqual(h(given ?? ""), h(key()));
}

export function cardExists(session: string): boolean {
  return fs.existsSync(path.join(cardsDir(), `${session}.json`));
}

export function saveAnswer(session: string, text: string) {
  const f = path.join(dataDir(), "answers", `${session}.txt`);
  const old = fs.existsSync(f) ? fs.readFileSync(f, "utf8") + "\n\n" : "";
  write(f, old + text);
  const cf = path.join(cardsDir(), `${session}.json`);
  const card = JSON.parse(fs.readFileSync(cf, "utf8"));
  card.answered = now();
  write(cf, JSON.stringify(card, null, 1));
}

/** The body as text, or null when it is larger than `max` bytes. Stops reading at the cap. */
export async function readCapped(req: Request, max: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Moves a done or ready card to data/dismissed/ (kept, not deleted). A later `dashboard set` brings it back. */
export function dismiss(session: string): boolean {
  const cf = path.join(cardsDir(), `${session}.json`);
  const { status } = JSON.parse(fs.readFileSync(cf, "utf8"));
  if (status === "waiting" || status === "working") return false;
  fs.mkdirSync(dismissedDir(), { recursive: true });
  fs.renameSync(cf, path.join(dismissedDir(), `${session}.json`));
  return true;
}

const doneSinceFile = () => path.join(dataDir(), "done-since");
const stamp = () => new Date().toISOString().replace(/\.\d+Z$/, "Z"); // the CLI's format

/** Sessions that finished (status done) since the last reset, dismissed cards included. */
export function doneCount(): { count: number; since: string } {
  let since = "";
  try {
    since = fs.readFileSync(doneSinceFile(), "utf8").trim();
  } catch {}
  const done = new Set(
    [...readCards(), ...readCards(dismissedDir())]
      .filter((c) => c.status === "done" && String(c.updated ?? "") > since)
      .map((c) => c.session),
  );
  return { count: done.size, since };
}

export function resetDone() {
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(doneSinceFile(), stamp() + "\n");
}

const layoutFile = () => path.join(dataDir(), "layout.json");

/** The widget row's saved layout (see lib/layout.ts), or null before the first save. */
export function readLayout(): unknown {
  try {
    return JSON.parse(fs.readFileSync(layoutFile(), "utf8"));
  } catch {
    return null;
  }
}

export const saveLayout = (items: object[]) => write(layoutFile(), JSON.stringify(items) + "\n");

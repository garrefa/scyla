// Start a release and follow it: vekt0r's staging release, a GitLab pipeline named "release" on stage.
// shortcut: one target (overridable with DASHBOARD_RELEASE_REPO/REF/WORKSPACE); make it a list if another repo needs a button.
import { keep, readKept } from "./flowdb.ts";
import { type Api, glab, glabText, project } from "./gitlab.ts";

export const REPO = process.env.DASHBOARD_RELEASE_REPO || "oddh/vekt0r";
export const REF = process.env.DASHBOARD_RELEASE_REF || "stage";
export const WORKSPACE = process.env.DASHBOARD_RELEASE_WORKSPACE || "oh-vekt0r"; // the cards' workspace tag for this repo
const P = project(REPO);

export type Step = { name: string; status: string; conclusion: string | null };
export type Job = { id: number; name: string; status: string; conclusion: string | null; started_at: string | null; completed_at: string | null; steps: Step[] };
export type Run = { id: number; status: string; conclusion: string | null; html_url: string; created_at: string; head_sha: string; event: string };

// GitLab states in the page's words: queued, in_progress, or completed with a conclusion
const ENDED: Record<string, string> = { success: "success", failed: "failure", canceled: "cancelled", skipped: "skipped", manual: "manual" };
export const state = (s: string) =>
  s in ENDED ? { status: "completed", conclusion: ENDED[s] } : { status: s === "running" ? "in_progress" : "queued", conclusion: null };

/** The newest release pipeline on the branch, with its jobs; null when there is none. */
export async function latest(): Promise<{ run: Run; jobs: Job[] } | null> {
  const [r] = await glab(`${P}/pipelines?ref=${encodeURIComponent(REF)}&name=release&per_page=1`);
  if (!r) return null;
  const jobs: any[] = await glab(`${P}/pipelines/${r.id}/jobs?per_page=100`);
  return {
    run: { id: r.id, ...state(r.status), html_url: r.web_url, created_at: r.created_at, head_sha: r.sha, event: r.source },
    jobs: jobs
      .sort((a, b) => a.id - b.id)
      .map((j) => ({ id: j.id, name: j.name, ...state(j.status), started_at: j.started_at, completed_at: j.finished_at, steps: [] })),
  };
}

export const active = (r: Run | undefined) => !!r && r.status !== "completed";

export async function jobLog(job: number): Promise<string> {
  const raw = await glabText(`${P}/jobs/${job}/trace`);
  return raw
    .replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z [0-9a-f]{2}[OE]\+? ?/gm, "") // each line's timestamp and stream tag
    .replace(/section_(start|end):\d+:[\w.-]+(\[[^\]]*\])?/g, "") // GitLab's collapsible section markers
    .replace(/\x1b\[[0-9;]*[A-Za-z]/g, "")
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
}

// the API source is one of the two the release rules accept
export const dispatch = () => glabText(`${P}/pipeline?ref=${encodeURIComponent(REF)}`, "POST");

export type Unreleased = { number: number | null; title: string; url: string };

// The last good list is in the database: a GitLab hiccup or a restart shows it instead of "?". Only a list never fetched is unknown
const mrOf = new Map<string, Unreleased | null>(); // a merged commit's merge request never changes

export async function unreleased(api: Api = glab, now = Date.now()): Promise<Unreleased[] | null> {
  const kept = readKept<{ at: number; list: Unreleased[] }>("unreleased");
  if (kept && now - kept.at < 60_000) return kept.list;
  const p = P;
  try {
    const [release] = await api(`${p}/pipelines?ref=${encodeURIComponent(REF)}&status=success&name=release&per_page=1`);
    if (!release) throw new Error(`no successful release pipeline on ${REF}`);
    const { commits = [] } = await api(`${p}/repository/compare?from=${release.sha}&to=${encodeURIComponent(REF)}`);
    const todo = commits.filter((c: any) => !mrOf.has(c.id));
    for (let i = 0; i < todo.length; i += 6) { // a few GitLab calls at a time, not one per commit at once
      await Promise.all(
        todo.slice(i, i + 6).map(async (c: any) => {
          const [m] = await api(`${p}/repository/commits/${c.id}/merge_requests`);
          mrOf.set(c.id, m ? { number: m.iid, title: m.title, url: m.web_url } : null);
        }),
      );
    }
    const list: Unreleased[] = [];
    for (const c of [...commits].reverse()) {
      const item = mrOf.get(c.id) ?? { number: null, title: c.title, url: c.web_url };
      if (!list.some((u) => u.url === item.url)) list.push(item); // one entry per merge request, however many commits
    }
    keep("unreleased", { at: now, list });
    return list;
  } catch (e) {
    console.error(`unreleased: ${e instanceof Error ? e.message : e}`);
    return kept?.list ?? null;
  }
}

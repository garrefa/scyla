// Release state of the merge requests linked on cards, read from GitLab.
// "Released" means the merged commit is in the newest successful pipeline named "release" on the target branch.
import { type Api, glab, project } from "./gitlab.ts";
import { MR_URL } from "./links.ts";

export type PrState = "open" | "closed" | "unreleased" | "released" | "unknown";

export async function prState(url: string, api: Api = glab): Promise<PrState> {
  const m = url.match(MR_URL);
  if (!m) return "unknown";
  const p = project(m[1]);
  const mr = await api(`${p}/merge_requests/${m[2]}`);
  if (mr.state !== "merged") return mr.state === "opened" ? "open" : "closed";
  const [release] = await api(`${p}/pipelines?ref=${encodeURIComponent(mr.target_branch)}&status=success&name=release&per_page=1`);
  if (!release) return "unknown"; // no release pipeline on this branch: nothing to tag
  const sha = mr.merge_commit_sha || mr.squash_commit_sha || mr.sha; // a fast-forward merge lands the MR's own head
  const base = await api(`${p}/repository/merge_base?refs[]=${sha}&refs[]=${release.sha}`);
  return base.id === sha ? "released" : "unreleased";
}

const cache = new Map<string, { state: PrState; at: number }>();
const FRESH = 2 * 60_000;

/** States for these URLs; reuses a result for 2 minutes, and forever once released or closed. */
export async function prStates(urls: string[], api: Api = glab): Promise<Record<string, PrState>> {
  const out: Record<string, PrState> = {};
  await Promise.all(
    [...new Set(urls.filter((u) => MR_URL.test(u)))].map(async (u) => {
      const hit = cache.get(u);
      if (hit && (hit.state === "released" || hit.state === "closed" || Date.now() - hit.at < FRESH)) {
        out[u] = hit.state;
        return;
      }
      try {
        const state = await prState(u, api);
        cache.set(u, { state, at: Date.now() });
        out[u] = state;
      } catch {
        out[u] = hit?.state ?? "unknown"; // GitLab offline or rate-limited: keep the last answer
      }
    }),
  );
  return out;
}

// End to end against the built app (`next build` first): the CLI writes cards, the website reads and answers them.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";

const root = path.resolve(import.meta.dirname, "..");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "dashboard-test-"));
// fake glab: three commits on stage after the last staging release (two belong to merge request 9, one has none),
// and one finished release pipeline (id 5, job 77)
const fakeGlab = path.join(data, "glab");
fs.writeFileSync(fakeGlab, `#!/bin/sh
case "$*" in
  *"-X POST"*) echo "$@" > "${data}/dispatched"; echo '{}';;
  *jobs/77/trace*) printf '2026-12-22T10:46:05.734878Z 00O section_start:1:build\\rline one\\033[31m red\\033[0m\\n';;
  *pipelines/5/jobs*) echo '[{"id":78,"name":"Deploy","status":"running"},{"id":77,"name":"Build","status":"success","finished_at":"x"}]';;
  *status=success*name=release*) echo '[{"id":4,"sha":"h1","created_at":"2026-12-20T00:00:00Z","updated_at":"2026-12-20T00:10:00Z"}]';;
  *name=release*) echo '[{"id":5,"status":"success","web_url":"https://gitlab.com/oddh/vekt0r/-/pipelines/5","created_at":"2026-12-12T00:00:00Z","sha":"abcdef123","source":"api"}]';;
  *compare?from=h1*) echo '{"commits":[{"id":"c1","title":"fix(ODD-1): a","web_url":"https://g/c1"},{"id":"c2","title":"fix(ODD-1): b","web_url":"https://g/c2"},{"id":"c3","title":"pushed by hand","web_url":"https://g/c3"}]}';;
  */c3/merge_requests*) echo '[]';;
  *merge_requests/21/notes*) echo '[{"system":true,"body":"marked this merge request as **ready**","created_at":"2026-12-22T10:00:00Z"}]';;
  *merge_requests/21/pipelines*) echo '[]';;
  *merge_requests*state=*) echo '[{"iid":21,"title":"feat(ODD-5): a page","state":"opened","draft":false,"detailed_merge_status":"need_rebase","target_branch":"stage","web_url":"https://g/21","created_at":"2026-12-22T09:00:00Z","merged_at":null,"description":""}]';;
  *merge_requests*) echo '[{"iid":9,"title":"fix(ODD-1): a and b","web_url":"https://gitlab.com/oddh/vekt0r/-/merge_requests/9"}]';;
esac
`, { mode: 0o755 });
// decision-docs: one generated page, one hand-written page, and a file outside the folder
const docs = path.join(data, "docs");
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-abc='; base-uri 'none'">`;
fs.mkdirSync(path.join(docs, "proj", "q-1"), { recursive: true });
fs.writeFileSync(path.join(docs, "proj", "q-1", "index.html"), `<!doctype html>\n<html lang="en" data-page-type="decision">\n<head>\n${csp}`);
fs.writeFileSync(path.join(docs, "proj", "hand.html"), `<!doctype html>\n<html lang="en" data-page-type="decision"><script>alert(1)</script>`);
fs.writeFileSync(path.join(docs, "proj", "loose.html"), `<html data-page-type="decision"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'">`);
fs.writeFileSync(path.join(data, "outside.html"), `<html data-page-type="decision">${csp}`);
fs.symlinkSync(path.join(data, "outside.html"), path.join(docs, "proj", "link.html"));
const env = { ...process.env, DASHBOARD_GLAB: fakeGlab, DASHBOARD_DATA: data, DASHBOARD_DOCS: docs, DASHBOARD_LOGS: path.join(data, "logs"), DASHBOARD_APP_SESSIONS: path.join(data, "app"), DASHBOARD_CODEX_STATE: path.join(data, "codex", "state_5.sqlite"), DASHBOARD_BIND: "127.0.0.1", DASHBOARD_PORT: "0", NEXT_TELEMETRY_DISABLED: "1" };
const cli = (...args) => execFileSync(path.join(root, "dashboard"), args, { env, encoding: "utf8" });
// fake Linear: ODD-2 is a sub-issue of ODD-1
const linear = http.createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    const ok = req.headers.authorization === "test-key" && JSON.parse(body).variables.ids.includes("ODD-2");
    res.end(JSON.stringify(ok ? { data: { issues: { nodes: [{ identifier: "ODD-2", parent: { identifier: "ODD-1", title: "Top" } }] } } } : { errors: [{ message: "bad request" }] }));
  });
});
let server, base, key;

before(async () => {
  cli("set", "s-1", "--title", "Pick one", "--status", "waiting", "--about", "Why it matters", "--needs", "A or B?",
    "--option", "A :: one PR", "--option", "B :: two PRs", "--recommend", "1", "--why", "Smaller", "--workspace", "oh-vekt0r");
  await new Promise((ok) => linear.listen(0, "127.0.0.1", ok));
  Object.assign(env, { LINEAR_API_KEY: "test-key", DASHBOARD_LINEAR: `http://127.0.0.1:${linear.address().port}` });
  server = spawn(process.execPath, ["server.mjs"], { cwd: root, env, stdio: ["ignore", "pipe", "inherit"] });
  let printed = "";
  base = await new Promise((ok, fail) => {
    server.stdout.on("data", (d) => {
      printed += d;
      const m = printed.match(/listening (http:\/\/\S+)/);
      if (m) ok(m[1]);
    });
    server.on("exit", (c) => fail(new Error(`server exited ${c}`)));
  });
  key = cli("url").match(/#k=(\S+)/)?.[1] ?? fs.readFileSync(path.join(data, ".key"), "utf8").trim();
  assert.ok(!printed.includes(key) && !printed.includes("#k="), "output that is not a terminal, such as a log file, never gets the key");
});
after(() => {
  server?.kill();
  linear.close();
  fs.rmSync(data, { recursive: true, force: true });
});

const post = (session, body, k = key) =>
  fetch(`${base}/api/answer/${session}`, { method: "POST", headers: { "X-Dashboard-Key": k }, body });

test("lists cards with their workspace", async () => {
  const cards = await (await fetch(base + "/api/cards")).json();
  assert.equal(cards[0].session, "s-1");
  assert.equal(cards[0].workspace, "oh-vekt0r");
});

test("refuses a wrong key, an unknown or bad session, an empty or too large body", async () => {
  assert.equal((await post("s-1", "B", "wrong")).status, 403);
  assert.equal((await post("s-1", "B", "")).status, 403);
  assert.equal((await post("nobody", "B")).status, 404);
  assert.equal((await post("..%2Fx", "B")).status, 404);
  assert.equal((await post("s-1", "   ")).status, 400);
  assert.equal((await post("s-1", "x".repeat(64 * 1024 + 1))).status, 413);
  assert.ok(!fs.existsSync(path.join(data, "answers", "s-1.txt")));
});

test("never serves the key or data files", async () => {
  for (const p of ["/.key", "/data/.key", "/data/cards/s-1.json", "/api/../data/.key"]) {
    const r = await fetch(base + p);
    assert.ok(!(await r.text()).includes(key), p);
  }
});

test("an answer reaches `dashboard wait` and marks the card answered", async () => {
  assert.equal((await post("s-1", "B, two pull requests")).status, 200);
  assert.equal((await post("s-1", "and add a test")).status, 200);
  const cards = await (await fetch(base + "/api/cards")).json();
  assert.ok(cards[0].answered);
  const out = cli("wait", "s-1", "--every", "0.1");
  assert.match(out, /B, two pull requests\n\nand add a test/);
  const after = (await (await fetch(base + "/api/cards")).json()).find((c) => c.session === "s-1");
  assert.ok(after.listening && after.picked >= after.answered, "wait marks the card listening and picked up");
});

test("live updates send the cards on connect and after a change", async () => {
  const ac = new AbortController();
  const r = await fetch(base + "/api/events", { signal: ac.signal });
  assert.equal(r.headers.get("content-type"), "text/event-stream");
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  const next = async () => {
    let buf = "";
    while (!buf.includes("\n\n")) buf += dec.decode((await reader.read()).value);
    return JSON.parse(buf.replace(/^data: /, ""));
  };
  assert.equal((await next())[0].status, "waiting");
  cli("set", "s-1", "--title", "Pick one", "--status", "working", "--workspace", "oh-vekt0r");
  assert.equal((await next())[0].status, "working");
  ac.abort();
});

test("dismiss moves a done card away and refuses waiting cards or a wrong key", async () => {
  cli("set", "s-done", "--title", "Shipped", "--status", "done", "--workspace", "oh-vekt0r");
  const dis = (s, k = key) => fetch(`${base}/api/dismiss/${s}`, { method: "POST", headers: { "X-Dashboard-Key": k } });
  assert.equal((await dis("s-done", "nope")).status, 403);
  assert.equal((await dis("s-1")).status, 409);
  assert.equal((await dis("s-done")).status, 200);
  assert.ok(fs.existsSync(path.join(data, "dismissed", "s-done.json")));
  const cards = await (await fetch(base + "/api/cards")).json();
  assert.ok(!cards.some((c) => c.session === "s-done"));
  assert.equal((await dis("s-done")).status, 404);
});

test("the unreleased list comes from GitLab, not from the cards: one entry per merge request", async () => {
  const r = await (await fetch(base + "/api/releases")).json();
  assert.equal(r.workspace, "oh-vekt0r");
  assert.deepEqual(r.unreleased, [
    { number: null, title: "pushed by hand", url: "https://g/c3" },
    { number: 9, title: "fix(ODD-1): a and b", url: "https://gitlab.com/oddh/vekt0r/-/merge_requests/9" },
  ]);
});

test("the done count keeps dismissed cards until reset, and reset needs the key", async () => {
  const done = () => fetch(base + "/api/done").then((r) => r.json());
  const reset = (k = key) => fetch(base + "/api/done", { method: "POST", headers: { "X-Dashboard-Key": k } });
  cli("set", "s-count", "--title", "Finished", "--status", "done");
  const before = (await done()).count;
  assert.ok(before >= 1);
  assert.equal((await fetch(`${base}/api/dismiss/s-count`, { method: "POST", headers: { "X-Dashboard-Key": key } })).status, 200);
  assert.equal((await done()).count, before);
  assert.equal((await reset("nope")).status, 403);
  assert.equal((await reset()).status, 200);
  assert.equal((await done()).count, 0);
});

test("release: follows the last run, serves a finished job's log, and starts a release with the key", async () => {
  const h = { "X-Dashboard-Key": key };
  assert.equal((await fetch(base + "/api/release")).status, 403);
  const r = await (await fetch(base + "/api/release", { headers: h })).json();
  assert.deepEqual([r.run.id, r.run.status, r.run.conclusion, r.run.html_url], [5, "completed", "success", "https://gitlab.com/oddh/vekt0r/-/pipelines/5"]);
  assert.deepEqual(r.jobs.map((j) => [j.id, j.status, j.conclusion]), [[77, "completed", "success"], [78, "in_progress", null]]);
  assert.equal(await (await fetch(base + "/api/release/log/77", { headers: h })).text(), "line one red\n");
  assert.equal((await fetch(base + "/api/release/log/77")).status, 403);
  assert.equal((await fetch(base + "/api/release/log/x77", { headers: h })).status, 404);
  assert.equal((await fetch(base + "/api/release", { method: "POST" })).status, 403);
  assert.equal((await fetch(base + "/api/release", { method: "POST", headers: h })).status, 202);
  assert.equal(fs.readFileSync(path.join(data, "dispatched"), "utf8").trim(), "api -X POST projects/oddh%2Fvekt0r/pipeline?ref=stage");
});

test("serves only generated pages inside decision-docs, framed only by the dashboard", async () => {
  const r = await fetch(base + "/docs/proj/q-1/index.html");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.match(await r.text(), /data-page-type="decision"/);
  for (const p of ["proj/hand.html", "proj/loose.html", "proj/link.html", "proj/q-1", "proj/..%2Foutside.html", "..%2Foutside.html", "proj/.hidden.html"])
    assert.equal((await fetch(`${base}/docs/${p}`)).status, 404, p);
});

test("dismissing a waiting card sends the nudge to `dashboard wait`", async () => {
  const { NUDGE } = await import("../lib/questions.ts");
  cli("set", "s-nudge", "--title", "T", "--status", "waiting", "--about", "A", "--needs", "A or B?",
    "--option", "A :: a", "--option", "B :: b", "--recommend", "1", "--why", "W");
  assert.equal((await post("s-nudge", NUDGE)).status, 200);
  assert.match(cli("wait", "s-nudge", "--every", "0.1"), /Read my latest message there/);
});

test("flow: a recorded step and GitLab's merge request meet on the issue, and only sessions change the queue", async () => {
  const get = async (q) => { const r = await fetch(`${base}/api/flow?${q}`); return [r.status, await r.json()]; };
  cli("step", "ODD-5", "code", "start", "--size", "simple", "--pr", "21");
  for (let i = 0; i < 50 && !(await get("view=queue"))[1].state.at; i++) await new Promise((ok) => setTimeout(ok, 100));
  const [, queue] = await get("view=queue");
  assert.ok(queue.state.at && !queue.state.failed, "GitLab was read without an error");
  assert.deepEqual(queue.groups.map((g) => [g.n, g.ready, g.status, g.priority]), [[21, "2026-12-22T10:00:00Z", "need_rebase", "normal"]]);
  cli("step", "ODD-5", "code", "done", "--note", "all tests pass");
  const [, { issue }] = await get("view=issue&id=ODD-5");
  assert.deepEqual(issue.runs.map((r) => [r.step, r.result, r.note]), [["draft", "done", ""], ["queue", "running", ""], ["ready", "done", ""], ["coderabbit", "running", ""], ["code", "done", "all tests pass"]]);
  assert.equal(issue.size, "simple");
  cli("queue", "21", "--priority", "21=high");
  assert.equal((await get("view=queue"))[1].groups[0].priority, "high");
  assert.match(cli("queue"), /PR#21 high feat\(ODD-5\): a page/);
  assert.equal((await fetch(`${base}/api/flow`, { method: "POST", headers: { "X-Dashboard-Key": key }, body: "{}" })).status, 405, "only sessions change the queue");
  assert.equal((await get("view=issue&id=ODD-404"))[0], 404);
  assert.equal((await get("view=averages&from=2026-12-24&to=2026-12-23"))[0], 400);
  assert.equal((await get("view=averages&from=x&to=2026-12-23"))[0], 400);
  assert.equal((await get("view=averages&size=huge&from=2026-12-01&to=2026-12-23"))[0], 404);
  assert.equal((await get("view=averages&size=simple&from=2026-12-01&to=2027-01-23"))[1].stats.length, 23);
  assert.deepEqual((await get("view=blocked&from=2026-12-01&to=2026-12-23"))[1].rows, []);
  const page = await fetch(base + "/metrics");
  assert.match(await page.text(), /Where every issue stands/);
});

test("the parents of the issues on cards come from Linear", async () => {
  cli("set", "sub-1", "--title", "ODD-2: part", "--status", "working", "--issue", "ODD-2");
  try {
    assert.deepEqual(await (await fetch(`${base}/api/parents`)).json(), { parents: { "ODD-2": { issue: "ODD-1", title: "Top" } } });
  } finally {
    fs.rmSync(path.join(data, "cards", "sub-1.json"));
  }
});

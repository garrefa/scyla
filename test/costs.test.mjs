import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { awsCost, coderabbitCost, gitlabCost } from "../lib/costs.ts";
import { getMeta, openDb } from "../lib/flowdb.ts";

process.env.DASHBOARD_DATA = fs.mkdtempSync(path.join(os.tmpdir(), "dash-costs-")); // read when the database opens

const now = new Date("2026-12-16T12:00:00Z"); // day 16 of 31

test("AWS: spend so far, credits and the forecast for the rest of the month", async () => {
  const calls = [];
  const aws = async (args) => {
    calls.push(args.join(" "));
    if (args[1] === "get-cost-and-usage") return { ResultsByTime: [{ Groups: [{ Keys: ["Usage"], Metrics: { UnblendedCost: { Amount: "10" } } }, { Keys: ["Credit"], Metrics: { UnblendedCost: { Amount: "-4" } } }] }] };
    if (args[1] === "get-credits") return { credits: [
      { creditStatus: "ENABLED", initialAmount: { currencyAmount: "100" }, remainingAmount: { currencyAmount: "60" }, estimatedAmount: { currencyAmount: "50" }, endDate: "2027-10-18T11:26:17-03:00" },
      { creditStatus: "ENABLED", initialAmount: { currencyAmount: "20" }, remainingAmount: { currencyAmount: "20" }, estimatedAmount: { currencyAmount: "20" }, endDate: "2028-12-31T20:59:59-03:00" },
      { creditStatus: "EXPIRED", initialAmount: { currencyAmount: "500" }, remainingAmount: { currencyAmount: "500" }, endDate: "2026-01-01" },
    ] };
    return { Total: { Amount: "5" } };
  };
  const c = await awsCost(aws, now);
  assert.equal(c.month, 0); // 6 spent and 5 to come, all covered by $80 of credits
  // 10 used and 5 forecast is 15 a month; 80 left lasts 5 months: yellow
  assert.equal(c.usage, "/ $80,00 credit");
  assert.equal(c.covered, 15, "credits pay the month, so its use is struck through");
  assert.deepEqual(c.meter, { used: 40, total: 120, level: "warn", note: "About 5 months of credit at this pace" });
  assert.match(c.lines[0], /\$6,00 \(\$10,00 of use, \$4,00 paid by credits\)/);
  assert.match(calls[0], /Start=2026-12-01,End=2026-12-16/);
  assert.match(calls[1], /Start=2026-12-16,End=2027-01-01/);
  assert.match(calls[2], /--account-id 199301650963 --start-date 2026-12-01 --payer-account-flag/);
  assert.equal(c.lines[1], "Credits: $80,00 left of $120,00, about $70,00 after this month. The first ends 2027-10-18");
  const noCredits = async (a) => (a[1] === "get-credits" ? { credits: [] } : aws(a));
  assert.equal((await awsCost(noCredits, now)).month, 11);
});

test("AWS: no forecast yet leaves the month unknown; the 1st asks only for the forecast", async () => {
  assert.equal((await awsCost(async (a) => { if (a[1] === "get-cost-forecast") throw new Error("not enough data"); return { ResultsByTime: [] }; }, now)).month, null);
  const calls = [];
  await awsCost(async (a) => (calls.push(a[1]), { Total: { Amount: "1" } }), new Date("2026-12-01T08:00:00Z"));
  assert.deepEqual(calls, ["get-cost-forecast", "get-credits"]);
});

test("GitLab: the invoice, with seats owed and a changed subscription called out", async () => {
  const api = (owed, end) => async (p) =>
    p === "namespaces/oddh"
      ? { id: 5, plan: "ultimate", ci_minutes_usage: { monthly_minutes_used: 10_000, purchased_minutes_used: 0 } }
      : p === "groups/oddh"
      ? { shared_runners_minutes_limit: 50_000, extra_shared_runners_minutes_limit: 2_000 }
      : (assert.equal(p, "namespaces/5/gitlab_subscription"), { usage: { seats_in_use: 7, seats_in_subscription: 20, seats_owed: owed }, billing: { subscription_end_date: end } });
  const c = await gitlabCost(api(0, "2027-12-16"));
  assert.equal(c.month, 0);
  assert.match(c.lines[0], /INV00705590: \$0,00/);
  assert.equal(c.lines[1], "7 of 20 seats used");
  assert.equal(c.lines.length, 3);
  assert.equal(c.usage, "10.000 / 52k");
  assert.deepEqual(c.meter, { used: 10_000, total: 52_000, level: "ok", note: "19% of CI minutes used", label: "19%" });
  assert.match(c.lines[2], /10\.000 of 52\.000/);
  const later = await gitlabCost(api(2, "2028-12-16"));
  assert.match(later.lines[1], /2 seats over the subscription will be billed/);
  assert.match(later.lines[3], /now ends 2028-12-16/);
});

test("CodeRabbit: $0 while usage billing is off, unknown while on, an error when not reported", () => {
  const period = (status) => ({ billingPeriod: { state: "available", usageBillingStatus: status, user: "oddalex", reviewsCount: 250, resetsAt: "2027-01-16T00:00:00.000Z" } });
  const off = coderabbitCost(period("inactive"));
  assert.equal(off.month, 0);
  assert.match(off.lines[1], /250 reviews by oddalex this period, which resets 2027-01-16/);
  assert.equal(coderabbitCost(period("active")).month, null);
  assert.throws(() => coderabbitCost({ billingPeriod: { state: "unavailable", reason: "forbidden" } }), /forbidden/);
});

test("costs cache: a refresh click asks again, but at most once a minute", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { cached } = await import("../lib/costs.ts");
  let asked = 0;
  const get = async () => ({ name: "T", month: ++asked, lines: [], link: "" });
  await cached("T", "", 12 * 3_600_000, get);
  await cached("T", "", 12 * 3_600_000, get, true);
  assert.equal(asked, 1, "a refresh within a minute uses the cache");
  t.mock.timers.tick(61_000);
  await cached("T", "", 12 * 3_600_000, get);
  assert.equal(asked, 1, "without a refresh the 12-hour cache holds");
  assert.equal((await cached("T", "", 12 * 3_600_000, get, true)).month, 2, "a refresh after a minute asks again");
  // a restart opens the database again and finds the answer there
  assert.deepEqual(JSON.parse(getMeta(openDb(), "cost:T")), { cost: { name: "T", month: 2, lines: [], link: "" }, at: 1_061_000 });
  t.mock.timers.tick(61_000);
  const down = async () => { throw new Error("down"); };
  assert.deepEqual(await cached("T", "", 0, down), { name: "T", month: 2, lines: [], link: "", error: "down" }, "a failure shows the last good answer with the error");
  assert.equal(JSON.parse(getMeta(openDb(), "cost:T")).cost.error, undefined, "a failure isn't kept");
});

test("CodeRabbit: an API key file is used when present, so no sign-in can expire", async () => {
  const { coderabbitUsage, CR_KEY } = await import("../lib/costs.ts");
  const usage = { billingPeriod: { state: "available", usageBillingStatus: "inactive", reviewsCount: 3 } };
  let args;
  const run = (_cmd, a, _o, cb) => { args = a; cb(null, JSON.stringify(usage), ""); };
  assert.deepEqual(await coderabbitUsage(run, true), usage);
  assert.deepEqual(args, ["api", "--api-key-file", CR_KEY, "request", "/usage"]);
  const signedOut = (_c, _a, _o, cb) => cb(new Error("exit 1"), "", "Not signed in. Run coderabbit auth login");
  await assert.rejects(coderabbitUsage(signedOut, false), /save an API key in/);
  await assert.rejects(coderabbitUsage((_c, _a, _o, cb) => cb(null, "{}", ""), true), /no billingPeriod/);
});

test("CodeRabbit: the API key's /usage shape, with the caller's reviews and spend nested", async () => {
  const { coderabbitCost } = await import("../lib/costs.ts");
  const bp = { state: "available", usageBillingActive: false, resetsAt: "2027-01-16T00:00:00.000Z", callerUsage: { login: "Builder", reviewsCount: 266, spendCents: 0 } };
  const c = coderabbitCost({ billingPeriod: bp });
  assert.equal(c.month, 0);
  assert.equal(c.usage, "- 266 reviews");
  assert.equal(c.covered, new Date().toISOString().slice(0, 10) < "2026-12-30" ? 891 : undefined);
  assert.match(c.lines[1], /266 reviews by Builder this period, which resets 2027-01-16/);
  assert.equal(coderabbitCost({ billingPeriod: { ...bp, usageBillingActive: true, callerUsage: { ...bp.callerUsage, spendCents: 1250 } } }).month, 12.5);
});

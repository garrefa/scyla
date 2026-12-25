// What GitLab, CodeRabbit and AWS cost this month: AWS from Cost Explorer, CodeRabbit from its CLI, GitLab from its invoice.
import { execFile } from "node:child_process";
import fs from "node:fs";
import { keep, readKept } from "./flowdb.ts";
import { type Api, glab } from "./gitlab.ts";

export type Level = "ok" | "warn" | "bad";
// meter: a bar of used against total, coloured by level, with note saying in words what the colour means
export type Cost = { name: string; month: number | null; usage?: string; meter?: { used: number; total: number; level: Level; note: string; label?: string }; lines: string[]; link: string; error?: string; covered?: number }; // covered: what the use costs, shown struck through, while credits or a trial pay it
export type Aws = (args: string[]) => Promise<any>;

// shortcut: GitLab's invoice reaches us only by email (no API has it); update this when a new invoice arrives
export const GITLAB_INVOICE = { id: "INV00705590", total: 0, what: "Startups Program: Ultimate for 20 users", until: "2027-12-16" };
const GROUP = process.env.DASHBOARD_COST_GROUP || "oddh";
// a read-only user in the organisation's management account (ce:GetCostAndUsage, ce:GetCostForecast and billing:GetCredits only), so it sees every account and never expires
const PROFILE = process.env.DASHBOARD_AWS_PROFILE || "dashboard-costs";
const ACCOUNT = process.env.DASHBOARD_AWS_ACCOUNT || "199301650963"; // the management account, which holds the credits
const AWS_CLI = process.env.DASHBOARD_AWS || "/opt/homebrew/bin/aws";
const LINKS = { gitlab: `https://gitlab.com/groups/${GROUP}/-/billings`, coderabbit: "https://app.coderabbit.ai/settings/subscription", aws: "https://us-east-1.console.aws.amazon.com/costmanagement/home#/home" };

export const awsCli: Aws = (args) =>
  new Promise((ok, fail) =>
    execFile(AWS_CLI, [...args, "--output", "json"], { timeout: 60_000, env: { ...process.env, AWS_PROFILE: PROFILE, AWS_REGION: "us-east-1" } }, (e, out, err) => {
      if (!e) return ok(JSON.parse(out));
      const msg = err || e.message;
      fail(new Error(/expired|reauthenticate/i.test(msg) ? `AWS sign-in expired: run aws login --profile ${PROFILE}` : msg));
    }),
  );

const day = (d: Date) => d.toISOString().slice(0, 10);
// numbers read the Brazilian way: 1.079,19
export const num = (n: number, cents = 0) => n.toLocaleString("pt-BR", { minimumFractionDigits: cents, maximumFractionDigits: cents });
const short = (n: number) => (n >= 1000 && n % 1000 === 0 ? `${num(n / 1000)}k` : num(n)); // 50.000 -> 50k
const money = (n: number) => `$${num(Math.abs(n) < 0.005 ? 0 : n, 2)}`;

export async function awsCost(aws: Aws, now = new Date()): Promise<Cost> {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const by: Record<string, number> = {};
  if (today > start) {
    const r = await aws(["ce", "get-cost-and-usage", "--time-period", `Start=${day(start)},End=${day(today)}`, "--granularity", "MONTHLY", "--metrics", "UnblendedCost", "--group-by", "Type=DIMENSION,Key=RECORD_TYPE"]);
    for (const g of r.ResultsByTime?.[0]?.Groups ?? []) by[g.Keys[0]] = Number(g.Metrics.UnblendedCost.Amount);
  }
  const net = Object.values(by).reduce((a, b) => a + b, 0);
  let rest: number | null = null;
  try {
    rest = Number((await aws(["ce", "get-cost-forecast", "--time-period", `Start=${day(today)},End=${day(next)}`, "--granularity", "MONTHLY", "--metric", "UNBLENDED_COST"])).Total.Amount);
  } catch {} // Cost Explorer needs some history before it forecasts
  const lines = [`So far this month: ${money(net)}${by.Credit ? ` (${money(by.Usage ?? 0)} of use, ${money(-by.Credit)} paid by credits)` : ""}`];
  if (rest === null) lines.push("No forecast yet: Cost Explorer has too little history.");
  // estimatedAmount is what a credit will have left once this month's charges are taken
  const credits = ((await aws(["billing", "get-credits", "--account-id", ACCOUNT, "--start-date", day(start), "--payer-account-flag"])).credits ?? []).filter((c: any) => c.creditStatus === "ENABLED");
  const sum = (k: string) => credits.reduce((a: number, c: any) => a + Number(c[k]?.currencyAmount ?? 0), 0);
  const left = sum("remainingAmount");
  if (credits.length) {
    const ends = credits.map((c: any) => String(c.endDate).slice(0, 10)).sort()[0];
    lines.push(`Credits: ${money(left)} left of ${money(sum("initialAmount"))}, about ${money(sum("estimatedAmount"))} after this month. The first ends ${ends}`);
  }
  // shortcut: assumes every credit covers every service we use (true for today's promotion credits); check get-credits' applicableProductNames if a narrow credit arrives
  const initial = sum("initialAmount");
  const monthly = (by.Usage ?? 0) + (rest ?? 0); // this month's use before credits: spent so far plus the forecast
  const months = monthly > 0 ? left / monthly : Infinity;
  const meter = credits.length
    ? { used: initial - left, total: initial, level: (months >= 6 ? "ok" : months >= 4 ? "warn" : "bad") as Level, note: months === Infinity ? "No use this month" : `About ${Math.floor(months)} months of credit at this pace` }
    : undefined;
  const month = rest === null ? null : Math.max(0, net + rest - left);
  const covered = credits.length && month === 0 ? monthly : undefined;
  const usage = credits.length ? `${covered === undefined ? money(monthly) + " " : ""}/ ${money(left)} credit` : undefined;
  return { name: "AWS", month, covered, usage, meter, lines, link: LINKS.aws };
}

// The invoice, plus what GitLab says could add to it: seats over the subscription and bought CI minutes
export async function gitlabCost(api: Api): Promise<Cost> {
  const n = await api(`namespaces/${GROUP}`);
  const s = await api(`namespaces/${n.id}/gitlab_subscription`);
  const g = await api(`groups/${GROUP}`);
  const used = n.ci_minutes_usage?.monthly_minutes_used ?? 0;
  const bought = n.ci_minutes_usage?.purchased_minutes_used ?? 0;
  const quota = (g.shared_runners_minutes_limit ?? 0) + (g.extra_shared_runners_minutes_limit ?? 0);
  const fmt = (m: number) => num(m);
  const lines = [
    `Invoice ${GITLAB_INVOICE.id}: ${money(GITLAB_INVOICE.total)}, ${GITLAB_INVOICE.what}, until ${GITLAB_INVOICE.until}`,
    `${s.usage.seats_in_use} of ${s.usage.seats_in_subscription} seats used${s.usage.seats_owed ? `; ${s.usage.seats_owed} seats over the subscription will be billed` : ""}`,
    `CI minutes this month: ${fmt(used)} of ${quota ? fmt(quota) : "no set limit"}${bought ? `, ${fmt(bought)} from bought minutes` : ""}. Past the quota, pipelines stop unless you buy more`,
  ];
  if (s.billing?.subscription_end_date !== GITLAB_INVOICE.until) lines.push(`The subscription now ends ${s.billing?.subscription_end_date}: check for a new invoice`);
  const share = quota ? used / quota : 0;
  const meter = quota ? { used, total: quota, level: (share < 1 / 3 ? "ok" : share < 2 / 3 ? "warn" : "bad") as Level, note: `${Math.round(share * 100)}% of CI minutes used`, label: `${Math.round(share * 100)}%` } : undefined;
  return { name: "GitLab", month: GITLAB_INVOICE.total, usage: `${fmt(used)} / ${quota ? short(quota) : "∞"}`, meter, lines, link: LINKS.gitlab };
}

// Usage charges this billing period, from `coderabbit usage --agent` with the CLI's own sign-in. It reports no amounts,
// so usage billing off means $0 beyond the plan. shortcut: usage billing on shows Unknown; read /usage/budget with an API key then
// shortcut: the trial's end comes only from CodeRabbit's web billing page, not its API; update it if the plan changes
export const CR_TRIAL_END = "2026-12-30";
// Carrots ($1 each) are billed $3 per started block of 50 reviewed files; the API gives only reviews.
// shortcut: 3.35 a review matched the Billing page on 2026-12-23 (909 carrots, 271 reviews); recheck it there if the estimate drifts
const CARROTS_PER_REVIEW = 3.35;

export function coderabbitCost(u: any): Cost {
  const p = u.billingPeriod;
  if (p?.state !== "available") throw new Error(`CodeRabbit usage: ${p?.reason ?? "not reported"}`);
  // the API key's /usage nests the caller's numbers and reports spend; the CLI sign-in's usage is flat and has none
  const c = p.callerUsage ?? p;
  const reviews = c.reviewsCount;
  const spent = typeof c.spendCents === "number" ? c.spendCents / 100 : null;
  const off = p.usageBillingActive === false || p.usageBillingStatus === "inactive";
  return {
    name: "CodeRabbit",
    month: spent ?? (off ? 0 : null),
    covered: off && new Date().toISOString().slice(0, 10) < CR_TRIAL_END ? Math.round(reviews * CARROTS_PER_REVIEW) : undefined, // carrots are $1 each
    usage: `- ${num(reviews)} reviews`,
    lines: [
      off ? "Usage billing is off: no charges beyond the plan" : spent !== null ? `Usage billing is on: ${money(spent)} spent this period` : "Usage billing is on; CodeRabbit doesn't report the amount here",
      `${reviews} reviews by ${c.login ?? c.user ?? p.user} this period, which resets ${p.resetsAt.slice(0, 10)}`,
      `Carrots (estimate) / reviews: ${CARROTS_PER_REVIEW} carrots a review, matched to the Billing page; CodeRabbit bills $3 per started block of 50 files`,
      `The free trial pays for carrots until ${CR_TRIAL_END}`,
    ],
    link: LINKS.coderabbit,
  };
}

const CR_CLI = process.env.DASHBOARD_CODERABBIT || "/opt/homebrew/bin/coderabbit";
// An API key never expires, so with the key file the CLI's sign-in isn't needed; without it, the sign-in is the fallback
export const CR_KEY = process.env.DASHBOARD_CODERABBIT_KEY || `${process.env.HOME}/.config/coderabbit/api-key`;
export const coderabbitUsage = (run = execFile as any, hasKey = fs.existsSync(CR_KEY)) =>
  new Promise<any>((ok, fail) =>
    run(CR_CLI, hasKey ? ["api", "--api-key-file", CR_KEY, "request", "/usage"] : ["usage", "--agent"], { timeout: 60_000 }, (e: any, out: string, err: string) => {
      if (e && !hasKey && /auth|login|sign in/i.test(`${out}${err}`)) return fail(new Error(`CodeRabbit sign-in needed: save an API key in ${CR_KEY} so it never expires`));
      if (e) return fail(new Error(`CodeRabbit${hasKey ? " API key" : ""}: ${(err || e.message).trim().slice(0, 150)}`));
      const u = JSON.parse(hasKey ? out : out.trim().split("\n").filter((l) => l.startsWith("{")).pop()!); // the CLI's last event holds the usage
      if (!u?.billingPeriod) return fail(new Error(`CodeRabbit /usage: no billingPeriod (has ${Object.keys(u ?? {}).join(", ")})`));
      ok(u);
    }),
  );

// Cost Explorer charges $0.01 a request and updates about once a day, so AWS is asked at most every 12 hours; the answers are in the database, so a restart doesn't ask again
export async function cached(name: string, link: string, ttl: number, get: () => Promise<Cost>, fresh = false): Promise<Cost> {
  const key = `cost:${name}`, hit = readKept<{ cost: Cost; at: number }>(key);
  if (hit && Date.now() - hit.at < (fresh ? 60_000 : ttl)) return hit.cost; // a refresh click asks again, at most once a minute
  try {
    const cost = await get();
    keep(key, { cost, at: Date.now() });
    return cost;
  } catch (e) {
    const msg = (e as Error).message;
    const error = msg.slice(0, 200);
    return { ...(hit?.cost ?? { name, month: null, lines: [], link }), error };
  }
}

export const costs = (fresh = false) =>
  Promise.all([
    cached("AWS", LINKS.aws, 12 * 3_600_000, () => awsCost(awsCli), fresh),
    cached("CodeRabbit", LINKS.coderabbit, 60 * 60_000, async () => coderabbitCost(await coderabbitUsage()), fresh),
    cached("GitLab", LINKS.gitlab, 10 * 60_000, () => gitlabCost(glab), fresh),
  ]);

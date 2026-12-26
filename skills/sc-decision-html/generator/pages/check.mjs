import { dirname, join } from "node:path";
import { fail, isFile, localPath } from "./markup.mjs";

export const DECISION_STATES = { pending: "Pending", "not ready": "Not ready", answered: "Answered" };
export const DEFAULT_STATUS_PAGE = "../status/index.html";
const PAGE_IDS = new Set(["top", "decisions"]);

const text = (at, value) => {
  if (typeof value !== "string" || !value.trim()) fail(at, "must be text and can't be empty");
};
const flag = (at, value) => {
  if (typeof value !== "boolean") fail(at, "must be true or false");
};
const any = () => {};
const list = (item, least = 0) => (at, value) => {
  if (!Array.isArray(value)) fail(at, "must be a list");
  if (value.length < least) fail(at, `needs at least ${least}`);
  value.forEach((entry, i) => item(`${at}[${i}]`, entry));
};
const fields = (required, optional = {}) => (at, value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(at, "must be an object");
  const path = name => at === "data" ? name : `${at}.${name}`;
  for (const name of Object.keys(value))
    if (!Object.hasOwn(required, name) && !Object.hasOwn(optional, name)) fail(path(name), "is not a known field");
  for (const name of Object.keys(required)) {
    if (!Object.hasOwn(value, name)) fail(path(name), "is missing");
    required[name](path(name), value[name]);
  }
  for (const name of Object.keys(optional)) if (Object.hasOwn(value, name)) optional[name](path(name), value[name]);
};
const link = (at, value) => {
  if (!Array.isArray(value) || value.length !== 2) fail(at, 'must be ["label", "address"]');
  value.forEach((part, i) => text(`${at}[${i}]`, part));
};

const item = fields({ title: text, tag: text, text, links: list(link) }, { hold: any });
const hold = fields({ why: text, waiting_for: list(text, 1), next: text });
const onHold = entry => /^on[\s-]*hold\b/i.test(entry.tag.trim());
const card = fields({ title: text, text }, { list: list(text, 1), code: text, quote: text, gap: flag, figure: fields({ file: text, caption: text }) });
const frame = { type: text, product: text, title: text, summary: text };
const reading = { output: text, status_page: any, sources: text };
const option = simple => fields(
  { name: text, value: text, ...(simple ? {} : { steps: list(text, 1), costs: text, risks: text }) },
  { recommended: flag, ...(simple ? { steps: list(text, 1), costs: text, risks: text } : {}) });
const word = fields({ term: text, meaning: text });

const TYPES = {
  status: fields({
    ...frame,
    sections: list(fields({ id: text, title: text, icon: text, empty: text, items: list(item) }, { human: flag })),
    decisions: list(fields({ title: text, status: text, page: any, note: text }))
  }, { output: text }),
  decision: fields({
    ...frame, stops: text, context: list(card, 1), questions: list(any, 1), settled: list(text), parked: list(text),
    prompt: fields({ title: text, closing: text })
  }, { ...reading, handoff: fields({ branch: text, state: text, next: text }, { phased: flag }) }),
  reading: fields({ ...frame, context: list(card, 1) }, reading)
};

export const decisionFile = page => page.endsWith(".html") ? page : `${page}/index.html`;

function checkStatus(data, dir, icons) {
  const ids = new Set();
  data.sections.forEach((section, i) => {
    const at = `sections[${i}]`;
    if (!/^[a-z][a-z0-9-]*$/.test(section.id)) fail(`${at}.id`, "use lower-case letters, digits and hyphens, and start with a letter");
    if (PAGE_IDS.has(section.id) || section.id.startsWith("page-")) fail(`${at}.id`, `"${section.id}" is used by the page itself`);
    if (ids.has(section.id)) fail(`${at}.id`, `"${section.id}" is already used`);
    ids.add(section.id);
    if (!Object.hasOwn(icons, section.icon)) fail(`${at}.icon`, `"${section.icon}" is not in pages/icons.json`);
    section.items.forEach((entry, j) => {
      const path = `${at}.items[${j}]`, has = Object.hasOwn(entry, "hold");
      if (onHold(entry) && !has) fail(`${path}.hold`, "is missing; an item on hold needs why, waiting_for and next");
      if (!onHold(entry) && has) fail(`${path}.hold`, `can only be used when the tag starts with "On hold", not "${entry.tag}"`);
      if (has) hold(`${path}.hold`, entry.hold);
    });
  });
  data.decisions.forEach((entry, i) => {
    const at = `decisions[${i}]`;
    if (!Object.hasOwn(DECISION_STATES, entry.status)) fail(`${at}.status`, `must be one of: ${Object.keys(DECISION_STATES).join(", ")}`);
    if (entry.page === null) {
      if (entry.status !== "not ready") fail(`${at}.page`, 'can only be null when the status is "not ready"');
      return;
    }
    text(`${at}.page`, entry.page);
    if (!/^[A-Za-z0-9][\w.-]*(?:\/[A-Za-z0-9][\w.-]*\.html)?$/.test(entry.page) || entry.page.includes(".."))
      fail(`${at}.page`, "must be a folder beside the status folder, or that folder and an HTML file");
    if (!isFile(join(dirname(dir), decisionFile(entry.page)))) fail(`${at}.page`, `"${decisionFile(entry.page)}" does not exist`);
  });
}

function checkQuestion(at, question) {
  const simple = question?.simple === true;
  if (question && typeof question === "object" && Object.hasOwn(question, "simple")) flag(`${at}.simple`, question.simple);
  const detail = { words: list(word), example: text };
  fields(
    { title: text, situation: text, options: list(option(simple), simple ? 1 : 2), why: text, ...(simple ? {} : detail) },
    { simple: flag, ...(simple ? detail : {}) })(at, question);
  const recommended = question.options.filter(entry => entry.recommended === true).length;
  if (recommended !== 1) fail(`${at}.options`, `exactly one option must be recommended, not ${recommended}`);
  if (question.options[0].recommended !== true) fail(`${at}.options`, "the recommended option must come first");
}

export function outputName(data) {
  if (data === null || typeof data !== "object" || !Object.hasOwn(data, "output")) return "index.html";
  if (typeof data.output !== "string" || !/^[A-Za-z0-9][\w.-]*\.html$/.test(data.output)) fail("output", "must be a file name that ends in .html, with no folder");
  return data.output;
}

export function checkPage(data, { dir, icons }) {
  if (!data || typeof data !== "object" || Array.isArray(data)) fail("data", "must be an object");
  if (typeof data.type !== "string" || !Object.hasOwn(TYPES, data.type)) fail("type", `must be one of: ${Object.keys(TYPES).join(", ")}`);
  TYPES[data.type]("data", data);
  outputName(data);
  if (data.type === "status") return checkStatus(data, dir, icons);
  if (data.type === "decision") data.questions.forEach((question, i) => checkQuestion(`questions[${i}]`, question));
  if (data.status_page === null) return undefined;
  const status = statusPage(data);
  text("status_page", status);
  if (!/^[^\s?#"'<>`\\]+\.html$/.test(status)) fail("status_page", "must be null or a relative path to an HTML file");
  localPath("status_page", status, dir);
  return undefined;
}

export const statusPage = data => Object.hasOwn(data, "status_page") ? data.status_page : DEFAULT_STATUS_PAGE;

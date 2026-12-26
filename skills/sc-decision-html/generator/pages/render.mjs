import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DECISION_STATES, decisionFile, statusPage } from "./check.mjs";
import { codeBlock, esc, fail, includeRoots, includedFile, inline, linkHtml, markdown, paragraphs, unixLines } from "./markup.mjs";
import { checkSvg } from "./svg.mjs";
import { fontData } from "./theme.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = name => unixLines(readFileSync(join(ROOT, name), "utf8"));
export const ICONS = JSON.parse(read("pages/icons.json"));
export const knownTokens = () => new Set([...read("tokens/odd-humans.css").matchAll(/(--oh-[\w-]+)\s*:/g)].map(m => m[1]));

const DECISION_ICONS = { pending: "message-circle-question-mark", "not ready": "clock", answered: "file-check" };
const FRAME = { light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', dark: '<path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/>' };

const icon = (name, extra = "") => `<svg class="icon${extra}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
const tag = (label, human = false) => `<em class="tag${human ? " human" : ""}">${esc(label)}</em>`;
const bullets = (at, items, ctx) => `<ul>${items.map((item, i) => `<li>${inline(`${at}[${i}]`, item, ctx)}</li>`).join("")}</ul>`;
const block = (title, body) => `<div class="page-block"><h4 class="page-label">${esc(title)}</h4>${body}</div>`;
const prose = (at, text, ctx) => `<div class="page-text">${paragraphs(at, text, ctx)}</div>`;
const part = (id, title, body, extra = "") => `<section class="page-part" id="${id}"><h2 class="page-heading">${esc(title)}</h2>${body}</section>${extra}`;

const themeSwitch = '<div class="theme-switch" role="group" aria-label="Theme">' + Object.entries({ light: "Light", dark: "Dark" }).map(([key, label]) =>
  `<button data-t="${key}" aria-label="${label} theme" title="${label} theme"><svg viewBox="0 0 24 24" aria-hidden="true">${FRAME[key]}</svg></button>`).join("") + "</div>";

function menuEntry({ label, href, icon: name, tag: mark = "", done }) {
  const icons = done ? icon(name, " when-off") + icon(done, " when-on") : icon(name);
  const inside = `${icons}<span>${esc(label)}</span>${mark}`;
  return href ? `<a href="${esc(href)}" title="${esc(label)}"${done ? ' data-on="false"' : ""}>${inside}</a>` : `<div class="ws-idle" title="${esc(label)}">${inside}</div>`;
}

const GROUP_ICONS = {
  Status: "activity", "Decision pages": "user-round-check", Answered: "circle-check",
  Page: "map", Context: "book-open", Questions: "user-round-check", "After the questions": "list-todo"
};
const menuGroup = ({ title, entries, extra = "" }, i) =>
  `<div class="ws-group"><button type="button" class="ws-cat" aria-expanded="true" aria-controls="page-links-${i + 1}">${icon(GROUP_ICONS[title])}<span>${esc(title)}</span>${icon("chevron-right", " chevron")}</button>` +
  `${extra}<div class="ws-links" id="page-links-${i + 1}">${entries.map(menuEntry).join("")}</div></div>`;

function figure(at, data, ctx) {
  const file = includedFile(`${at}.file`, data.file, ctx, ".svg");
  const { name, svg } = checkSvg(`${at}.file`, readFileSync(file, "utf8"));
  const label = esc(`Maximize: ${name}`);
  return `<figure class="page-figure"><div class="page-drawing" data-theme="light"><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}" alt="${esc(name)}"></div>` +
    `<figcaption class="page-caption"><span>${inline(`${at}.caption`, data.caption, ctx)}</span>` +
    `<button type="button" class="icon-btn" data-zoom="${esc(name)}" aria-haspopup="dialog" aria-label="${label}" title="${label}">${icon("maximize-2")}</button></figcaption></figure>`;
}

const contextCard = (at, card, i, ctx) => `<article class="page-card" id="page-context-${i + 1}">` +
  `<div class="page-card-head"><h3 class="page-subheading">${i + 1}. ${esc(card.title)}</h3>${card.gap ? tag("Gap") : ""}</div>` +
  prose(`${at}.text`, card.text, ctx) +
  (card.list ? `<div class="page-text">${bullets(`${at}.list`, card.list, ctx)}</div>` : "") +
  (card.quote ? `<blockquote class="page-quote">${esc(card.quote)}</blockquote>` : "") +
  (card.code ? codeBlock(card.code) : "") +
  (card.figure ? figure(`${at}.figure`, card.figure, ctx) : "") + "</article>";

const contextPart = (data, ctx) => part("page-context", "Context",
  `<div class="page-groups">${data.context.map((card, i) => contextCard(`context[${i}]`, card, i, ctx)).join("")}</div>`);

const fact = (title, body) => `<div><dt>${title}</dt><dd>${body}</dd></div>`;

const holdDetails = (at, hold, ctx) => '<dl class="page-facts page-hold">' +
  fact("Why it's on hold", inline(`${at}.why`, hold.why, ctx)) +
  fact("Waiting for", bullets(`${at}.waiting_for`, hold.waiting_for, ctx)) +
  fact("Who acts next", inline(`${at}.next`, hold.next, ctx)) + "</dl>";

const linkRow = (at, links, ctx) => links.length
  ? `<div class="page-links">${links.map(([label, href], i) => linkHtml(`${at}[${i}]`, label, href, ctx)).join("")}</div>` : "";

const card = (title, mark, body) => `<article class="page-card"><div class="page-card-head"><h3 class="page-subheading">${esc(title)}</h3>${mark}</div>${body}</article>`;

function statusBody(data, ctx) {
  const order = Object.keys(DECISION_STATES);
  const decisions = data.decisions.map((entry, i) => ({ ...entry, at: `decisions[${i}]` })).sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const href = entry => entry.status !== "not ready" && `../${decisionFile(entry.page)}`;
  const pending = decisions.filter(entry => entry.status === "pending"), answered = decisions.filter(entry => entry.status === "answered");
  const mark = entry => tag(DECISION_STATES[entry.status], entry.status === "pending");
  const entry = item => ({ label: item.title, href: href(item), icon: DECISION_ICONS[item.status], tag: item.status === "answered" ? "" : mark(item) });
  const sections = data.sections.map((section, i) => {
    const empty = `<p class="empty">${inline(`sections[${i}].empty`, section.empty, ctx)}</p>`;
    return part(section.id, section.title, section.items.length ? `<div class="page-rows">${section.items.map((item, j) => {
      const at = `sections[${i}].items[${j}]`;
      return card(item.title, tag(item.tag), prose(`${at}.text`, item.text, ctx) +
        (item.hold ? holdDetails(`${at}.hold`, item.hold, ctx) : "") + linkRow(`${at}.links`, item.links, ctx));
    }).join("")}</div>` : empty);
  });
  const rows = decisions.map(item => card(item.title, mark(item), prose(`${item.at}.note`, item.note, ctx) +
    (href(item) ? `<div class="page-links"><a href="${esc(href(item))}">Open the page</a></div>` : "")));
  return {
    groups: [
      { title: "Status", entries: [{ label: "Top", href: "#top", icon: "arrow-up" }, ...data.sections.map(section => ({
        label: section.title, href: `#${section.id}`, icon: section.icon,
        tag: section.items.length ? tag(String(section.items.length), section.human === true) : ""
      }))] },
      { title: "Decision pages", entries: [{ label: "All decision pages", href: "#decisions", icon: "file-text" },
        ...decisions.filter(item => item.status !== "answered").map(entry)] },
      ...(answered.length ? [{ title: "Answered", entries: answered.map(entry) }] : [])
    ],
    action: pending.length ? `<div class="page-actions"><a class="btn" href="${esc(href(pending[0]))}">Answer the ${pending.length > 1 ? "first " : ""}pending page</a></div>` : "",
    body: sections.join("") + part("decisions", "Decision pages",
      `<p class="page-quiet">${pending.length ? `${pending.length} ${pending.length > 1 ? "pages are" : "page is"}` : "No page is"} waiting for your answers.</p>` +
      (rows.length ? `<div class="page-rows">${rows.join("")}</div>` : '<p class="empty">There are no decision pages yet. They appear here when one is added.</p>'))
  };
}

function optionBlock(at, option, i, ctx) {
  const text = (name, value) => value ? fact(name, inline(`${at}.${name === "Costs" ? "costs" : "risks"}`, value, ctx)) : "";
  return '<div class="page-option">' +
    `<button type="button" class="page-pick" aria-pressed="false" data-value="${esc(option.value)}"${option.recommended ? " data-recommended" : ""}>` +
    `${icon("circle", " when-off")}${icon("circle-check", " when-on")}<span>${esc(option.name)}${option.recommended ? ` ${tag("Recommended")}` : ""}` +
    '<em class="tag page-choose" aria-hidden="true">Choose</em><em class="tag human page-chosen" aria-hidden="true">Your choice</em></span></button>' +
    (option.steps?.length === 1 ? `<div class="page-text"><p>${inline(`${at}.steps[0]`, option.steps[0], ctx)}</p></div>` : "") +
    (option.steps?.length > 1 ? `<div class="page-text"><ol>${option.steps.map((step, j) => `<li>${inline(`${at}.steps[${j}]`, step, ctx)}</li>`).join("")}</ol></div>` : "") +
    (option.costs || option.risks ? `<dl class="page-facts">${text("Costs", option.costs)}${text("Can go wrong", option.risks)}</dl>` : "") + "</div>";
}

function question(data, i, ctx) {
  const at = `questions[${i}]`, n = i + 1, title = esc(data.title);
  const field = (name, label, rows) => `<div class="field"><label for="page-${name}-${n}">${label}</label><textarea id="page-${name}-${n}" data-${name} rows="${rows}" autocomplete="off"></textarea></div>`;
  return `<article class="page-card page-question" id="q${n}" data-title="${title}">` +
    `<div class="page-card-head"><h3 class="page-heading">${n}. ${title}</h3><em class="tag" data-answered>No answer yet</em></div>` +
    prose(`${at}.situation`, data.situation, ctx) +
    (data.words?.length ? block("The words on this card", `<div class="page-text"><ul>${data.words.map((word, j) =>
      `<li><strong>${esc(word.term)}:</strong> ${inline(`${at}.words[${j}].meaning`, word.meaning, ctx)}</li>`).join("")}</ul></div>`) : "") +
    (data.example ? block("The same example in every option", prose(`${at}.example`, data.example, ctx)) : "") +
    `<div class="page-rows" role="group" aria-label="${title}">${data.options.map((option, j) => optionBlock(`${at}.options[${j}]`, option, j, ctx)).join("")}</div>` +
    block("Why the recommendation", prose(`${at}.why`, data.why, ctx)) +
    `<div class="page-fields">${field("note", "Note (optional)", 2)}${field("own", "Your own answer", 3)}</div></article>`;
}

const listPart = (id, name, title, items, empty, ctx) => part(id, title,
  items.length ? `<div class="page-text">${bullets(name, items, ctx)}</div>` : `<p class="empty">${empty}</p>`);

const promptField = (id, label, attrs) => `<div class="field"><label for="${id}">${label}</label><textarea class="page-prompt" id="${id}" readonly ${attrs}></textarea>` +
  `<p class="error" id="${id}-error" role="alert" hidden>${icon("circle-alert")}Copy failed. Press Ctrl+C or Cmd+C to copy the selected text.</p></div>`;

function readingMenu(data, entries) {
  const status = statusPage(data);
  return { title: "Page", entries: [...(status === null ? [] : [{ label: "Status page", href: status, icon: "arrow-left" }]), { label: "Top", href: "#top", icon: "arrow-up" }, ...entries] };
}

function decisionBody(data, ctx) {
  const total = data.questions.length, zero = `0 of ${total} answered`;
  const handoff = data.handoff && {
    start: `Read this page first: ${ctx.out}\nBase branch: ${data.handoff.branch}\nCurrent state: ${data.handoff.state}`,
    end: [`Next: ${data.handoff.next}`, "If a question has no answer yet, ask before you start.",
      ...(data.handoff.phased ? ["Work in phases. Don't make every change at once."] : [])].join("\n")
  };
  return {
    groups: [
      readingMenu(data, [{ label: "Where this stops", href: "#page-stops", icon: "flag" }, { label: "Context", href: "#page-context", icon: "book-open" }]),
      {
        title: "Questions",
        extra: `<div class="page-progress"><span data-count>${zero}</span><div class="page-track" aria-hidden="true"><i></i></div></div>`,
        entries: data.questions.map((entry, i) => ({
          label: `${i + 1}. ${entry.title}`, href: `#q${i + 1}`, icon: "message-circle-question-mark", done: "circle-check", tag: '<em class="tag" hidden>Answered</em>'
        }))
      },
      { title: "After the questions", entries: [
        { label: "Already settled", href: "#page-settled", icon: "file-check" },
        { label: "Parked", href: "#page-parked", icon: "archive" },
        { label: "Prompt", href: "#page-answers", icon: "clipboard-list" }
      ] }
    ],
    body: part("page-stops", "Where this stops", `<div class="page-card">${prose("stops", data.stops, ctx)}</div>`) +
      contextPart(data, ctx) +
      part("page-questions", "Questions", `<div class="page-groups">${data.questions.map((entry, i) => question(entry, i, ctx)).join("")}</div>`) +
      listPart("page-settled", "settled", "Already settled", data.settled, "Nothing was settled before this page.", ctx) +
      listPart("page-parked", "parked", "Parked", data.parked, "Nothing is parked.", ctx) +
      part("page-answers", "Prompt", `<p class="page-quiet" data-count>${zero}</p>` +
        promptField("page-prompt", "Prompt to copy into the chat", `data-title="${esc(data.prompt.title)}" data-closing="${esc(data.prompt.closing)}"`) +
        '<div class="page-actions"><button type="button" class="btn" data-copy="page-prompt">Copy prompt</button>' +
        '<button type="button" class="btn quiet" id="page-accept">Accept all recommendations</button>' +
        '<button type="button" class="btn quiet" id="page-clear">Clear</button><button type="button" class="btn quiet" id="page-undo" disabled>Undo</button></div>' +
        (handoff ? promptField("page-handoff", "Handoff for a later session", `data-start="${esc(handoff.start)}" data-end="${esc(handoff.end)}"`) +
          '<div class="page-actions"><button type="button" class="btn quiet" data-copy="page-handoff">Copy handoff</button></div>' : "") +
        '<p class="page-quiet" id="page-said" role="status" aria-live="polite"></p>')
  };
}

const readingBody = (data, ctx) => ({
  groups: [readingMenu(data, []), { title: "Context", entries: data.context.map((entry, i) => ({ label: `${i + 1}. ${entry.title}`, href: `#page-context-${i + 1}`, icon: "file-text" })) }],
  body: contextPart(data, ctx)
});

const BODIES = { status: statusBody, decision: decisionBody, reading: readingBody };

const PAGE_BG = ':root:where(:not([data-theme])), [data-theme="light"] { --oh-bg: #F8FAFC; }';

export function tokensCss() {
  return read("tokens/odd-humans.css").replace(/url\("([^"]+)"\)/g, (_, href) => fontData(resolve(ROOT, "tokens", href)));
}

const two = n => String(n).padStart(2, "0");
const stamp = now => `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
const digest = text => createHash("sha256").update(text).digest("base64");
const hash = text => `'sha256-${digest(text)}'`;

const FIRST_SCRIPT = "Y/KezKiqJeFO2n6TnbblJuO94SUVqyYX3yYZNTo4LSM=";
const FIRST_SECTIONS = { "page-stops page-context page-questions page-settled page-parked page-answers": "decision", "page-context": "reading" };

export function pageType(source) {
  const html = unixLines(source);
  const marked = /^<!doctype html>\n<html lang="en" data-page-type="(status|decision|reading)"(?: data-theme="light")?>\n/.exec(html);
  if (marked) return marked[1];
  const first = /^<!doctype html>\n<html lang="en">\n<head>\n[\s\S]*\n<body class="page-root" id="top">\n([\s\S]*)\n<script>([\s\S]*)<\/script>\n<\/body>\n<\/html>\n$/.exec(html);
  if (!first || digest(first[2]) !== FIRST_SCRIPT) return null;
  const ids = [...first[1].matchAll(/<section class="page-part" id="([^"]+)"/g)].map(m => m[1]);
  return FIRST_SECTIONS[ids.join(" ")] || (ids.at(-1) === "decisions" && !ids.some(id => id.startsWith("page-")) ? "status" : null);
}

export function renderPage(data, { out, theme = "", now = new Date(), repo }) {
  const ctx = { out, dir: dirname(out), roots: includeRoots(dirname(out), repo), anchors: [], docs: new Map() };
  const { groups, body, action = "" } = BODIES[data.type](data, ctx);
  const summary = paragraphs("summary", data.summary, ctx), time = stamp(now);
  const sources = data.sources ? `<div class="page-text">${paragraphs("sources", data.sources, ctx)}</div>` : "";
  const docs = [...ctx.docs].map(([file, id]) => `<template id="${id}"><div class="page-doc">${markdown(readFileSync(file, "utf8"))}</div></template>`).join("\n");
  const first = read("theme.js"), script = `${read("pages/lib.js")}${read("pages/page.js")}`;
  const styles = [tokensCss(), `${read("pages/components.css")}${read("pages/page.css")}${PAGE_BG}`, ...(theme ? [theme] : [])];
  const csp = `default-src 'none'; img-src data:; font-src data:; style-src ${styles.map(hash).join(" ")}; script-src ${[first, script].map(hash).join(" ")}; base-uri 'none'; form-action 'none'`;
  const html = `<!doctype html>
<html lang="en" data-page-type="${data.type}" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>${esc(data.title)} · ${esc(data.product)}</title>
<script>${first}</script>
${styles.map(css => `<style>${css}</style>`).join("\n")}
</head>
<body class="page-root" id="top">
<header class="page-bar"><div class="page-name"><strong title="${esc(data.product)}">${esc(data.product)}</strong><span>Updated ${time}</span></div>${themeSwitch}</header>
<div class="page-frame">
<aside class="ws-side left" id="page-menu"><button type="button" class="icon-btn" data-name="menu" aria-label="Collapse menu" title="Collapse menu" aria-expanded="true" aria-controls="page-links">${icon("panel-left-close", " when-on")}${icon("panel-left-open", " when-off")}</button>
<nav id="page-links" aria-label="Page menu">${groups.map(menuGroup).join("")}</nav></aside>
<main class="page-main"><div class="page-content">
<div class="page-head"><h1 class="page-title">${esc(data.title)}</h1><div class="page-text">${summary}</div></div>
${action}${body}
<footer class="page-foot">${sources}<p>Local page · Not published</p></footer>
</div></main>
</div>
<dialog class="win page-dialog" id="page-dialog" aria-labelledby="page-dialog-title"><div class="pane-bar"><strong id="page-dialog-title"></strong><button type="button" class="icon-btn" aria-label="Close" title="Close">${icon("x")}</button></div><div class="body" tabindex="0" role="region"></div></dialog>
${docs}
<script>${script}</script>
</body>
</html>
`;
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  for (const { at, id } of ctx.anchors) if (!ids.has(id)) fail(at, `"#${id}" points at nothing on this page`);
  return html;
}

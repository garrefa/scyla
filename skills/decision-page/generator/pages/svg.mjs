import { fail } from "./markup.mjs";

const ELEMENTS = new Set(("svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textPath title desc style " +
  "marker pattern clipPath mask linearGradient radialGradient stop filter feBlend feColorMatrix feComponentTransfer feComposite feDropShadow " +
  "feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode feMorphology feOffset").split(" "));
const NOT_XML = /[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;
const TEXT_ONLY = new Set(["title", "desc", "style"]);
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const NAMESPACES = { xmlns: "http://www.w3.org/2000/svg", "xmlns:xlink": "http://www.w3.org/1999/xlink" };
const ATTRIBUTES = /^(?:xmlns(?:|:xlink)|(?:xlink:)?href|xml:space|(?:aria|data)-[\w-]+|[A-Za-z][A-Za-z0-9-]*)$/;

function decode(at, text) {
  return text.replace(/&([^;\s]*;?)/g, (whole, body) => {
    const name = body.slice(0, -1), number = /^#(?:x([0-9a-f]{1,6})|(\d{1,7}))$/i.exec(name);
    const code = number ? parseInt(number[1] || number[2], number[1] ? 16 : 10) : -1;
    if (body.endsWith(";") && Object.hasOwn(NAMED, name)) return NAMED[name];
    if (body.endsWith(";") && code >= 0 && code <= 0x10ffff && !NOT_XML.test(String.fromCodePoint(code))) return String.fromCodePoint(code);
    return fail(at, `"${whole}" is not a plain XML character reference`);
  });
}

function checkCss(at, css) {
  if (/[\\@]|\/\*|\*\//.test(css)) fail(at, "styles can't use @ rules, backslashes or comments");
  if (/(?:^|[^\w-])position\s*:/i.test(css)) fail(at, "styles can't set position");
}

function checkUrls(at, value) {
  if (/\\/.test(value)) fail(at, "backslashes are not allowed");
  if (/(?:image|image-set|src|cross-fade|element|expression)\s*\(/i.test(value) || /(?:javascript|vbscript|data|https?|file):/i.test(value))
    fail(at, "external references are not allowed");
  for (const m of value.matchAll(/url\s*\(\s*["']?(.?)/gi)) if (m[1] !== "#") fail(at, "url() can only point at an #id in the same file");
}

function checkSheet(at, css) {
  checkCss(at, css);
  checkUrls(at, css);
  if (!/^(?:[^{}]*\{[^{}]*\})*\s*$/.test(css)) fail(at, "a style rule is not complete");
}

function attributes(at, name, source) {
  const found = new Map();
  let rest = source;
  while (rest.trim()) {
    const m = /^\s+([^\s=/>"']+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/.exec(rest);
    if (!m) fail(at, `<${name}> has an attribute that is not written as name="value"`);
    const key = m[1], value = decode(at, m[2] ?? m[3]);
    if (/^on/i.test(key)) fail(at, `event handlers are not allowed (${key})`);
    if (!ATTRIBUTES.test(key)) fail(at, `the attribute ${key} is not allowed`);
    if (found.has(key)) fail(at, `<${name}> has ${key} twice`);
    if (Object.hasOwn(NAMESPACES, key)) {
      if (value !== NAMESPACES[key]) fail(at, `${key} has an unknown namespace`);
    } else if (/href$/i.test(key)) {
      if (!/^#[A-Za-z][\w.:-]*$/.test(value)) fail(at, `external references are not allowed (${key}="${value}")`);
    } else if (/^src/i.test(key)) fail(at, `external references are not allowed (${key})`);
    else if (!/^(?:aria|data)-/.test(key)) {
      checkUrls(at, value);
      if (key === "style") checkCss(at, value);
    }
    found.set(key, value);
    rest = rest.slice(m[0].length);
  }
  return found;
}

export function checkSvg(at, source) {
  const svg = source.replace(/^﻿/, "").replace(/^\s*<\?xml[^?]*\?>/, "").replace(/<!-{2}[\s\S]*?-->/g, "").trim();
  if (NOT_XML.test(svg)) fail(at, "the SVG has a character that XML doesn't allow");
  const open = [], ids = new Map(), root = { attrs: null, title: "", inner: 0 };
  let from = 0, done = false;
  const text = value => {
    if (value.includes("]]>")) fail(at, "text can't contain ]]>");
    const decoded = decode(at, value), parent = open.at(-1);
    if (!parent) {
      if (decoded.trim()) fail(at, "there is text outside the <svg> element");
      return;
    }
    parent.text += decoded;
  };
  for (const m of svg.matchAll(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g)) {
    text(svg.slice(from, m.index));
    from = m.index + m[0].length;
    const close = /^<\/([A-Za-z]+)\s*>$/.exec(m[0]), start = /^<([A-Za-z][\w:-]*)([\s\S]*?)(\/?)>$/.exec(m[0]);
    if (close) {
      const node = open.pop();
      if (!node || node.name !== close[1]) fail(at, `the SVG is not well formed at </${close[1]}>`);
      finish(node);
      continue;
    }
    if (!start) fail(at, `"${m[0].slice(0, 40)}" is not allowed`);
    const [, name, attrSource, selfClosed] = start;
    if (!ELEMENTS.has(name)) fail(at, `<${name}> is not allowed`);
    if (open.length && TEXT_ONLY.has(open.at(-1).name)) fail(at, `<${open.at(-1).name}> can only hold text`);
    if (done || (!open.length && name !== "svg")) fail(at, "the file must be one <svg> element");
    const node = { name, attrs: attributes(at, name, attrSource), text: "", top: open.length === 1 };
    if (!open.length) root.attrs = node.attrs;
    if (selfClosed) finish(node); else open.push(node);
  }
  text(svg.slice(from));
  if (/[<>]/.test(svg.slice(from)) || open.length || !root.attrs) fail(at, "the SVG is not well formed");

  function finish(node) {
    if (node.name === "style") checkSheet(at, node.text);
    if (node.name === "title" && node.top && !root.title) root.title = node.text.trim();
    const id = node.attrs.get("id");
    if (id) {
      if (ids.has(id)) fail(at, `the id "${id}" is used twice`);
      ids.set(id, node.text.trim());
    }
    if (!open.length) done = true;
  }

  if (!/^\s*-?[\d.]+(?:[\s,]+-?[\d.]+){3}\s*$/.test(root.attrs.get("viewBox") || "")) fail(at, "the SVG needs a viewBox");
  const labelled = (root.attrs.get("aria-labelledby") || "").split(/\s+/).map(id => ids.get(id) || "").filter(Boolean).join(" ");
  const name = labelled || (root.attrs.get("aria-label") || "").trim() || root.title;
  if (!name) fail(at, "the SVG needs an accessible name: aria-labelledby, aria-label or a <title>");
  for (const [, variable] of svg.matchAll(/var\(\s*(--[\w-]+)\s*\)/g))
    if (!new RegExp(`${variable}\\s*:`).test(svg)) fail(at, `${variable} is used but not set in the file`);
  const missing = Object.entries(NAMESPACES).filter(([key]) => !root.attrs.has(key) && (key === "xmlns" || /\sxlink:/.test(svg)));
  return { name, svg: svg.replace(/^<svg/, `<svg${missing.map(([key, value]) => ` ${key}="${value}"`).join("")}`) };
}

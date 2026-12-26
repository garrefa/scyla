import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fail, isFile, localPath, unixLines, within } from "./markup.mjs";

export const THEME = ".oddh/page-theme.css", OLD_THEME = ".oddh/oh-decision-html-theme.css";
const THEMES = ["light", "dark"];
const FONT_TYPES = { ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf" };
const FONT_PARTS = ["font-family", "font-style", "font-weight", "font-stretch", "font-display", "unicode-range", "size-adjust", "ascent-override", "descent-override", "line-gap-override"];
const FUNCTIONS = ["var", "rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch", "color", "color-mix", "calc", "min", "max", "clamp", "cubic-bezier"];

export const fontData = file => `url("data:${FONT_TYPES[extname(file).toLowerCase()]};base64,${readFileSync(file).toString("base64")}")`;

function checkValue(at, value) {
  if (!value) fail(at, "has no value");
  if (/[\\<>{}[\]@!]/.test(value) || /\/\*|\*\//.test(value)) fail(at, `"${value}" has a character that is not allowed`);
  const bare = value.replace(/"[^"\n]*"|'[^'\n]*'/g, "");
  if (/["'\n]/.test(bare)) fail(at, `"${value}" has a quote that is not closed`);
  let depth = 0;
  for (const c of bare) {
    if (c === "(") depth++;
    if (c === ")" && --depth < 0) break;
  }
  if (depth) fail(at, `"${value}" has brackets that do not match`);
  for (const m of bare.matchAll(/([\w-]*)\s*\(/g))
    if (m[1] && !FUNCTIONS.includes(m[1].toLowerCase())) fail(at, `${m[1]}() is not allowed`);
}

function fontFace(at, body, dir, root) {
  const out = [];
  for (const [name, value] of body) {
    if (name !== "src") {
      if (!FONT_PARTS.includes(name)) fail(at, `${name} is not allowed`);
      checkValue(`${at} ${name}`, value);
      out.push(`${name}: ${value}`);
      continue;
    }
    const files = value.split(/\s*,\s*/).map(part => {
      const m = /^url\(\s*(?:"([^"]+)"|'([^']+)'|([^"'()\s]+))\s*\)(?:\s+format\(\s*["']?([a-z0-9-]+)["']?\s*\))?$/i.exec(part);
      if (!m) fail(`${at} src`, `"${part}" is not a local font file`);
      const href = m[1] ?? m[2] ?? m[3], file = localPath(`${at} src`, href, dir), real = realpathSync.native(file);
      if (![file, real].every(path => Object.hasOwn(FONT_TYPES, extname(path).toLowerCase()))) fail(`${at} src`, `"${href}" is not a woff2, woff, ttf or otf file`);
      if (!within(root, real)) fail(`${at} src`, `"${href}" is outside the project`);
      return `${fontData(real)}${m[4] ? ` format("${m[4]}")` : ""}`;
    });
    out.push(`src: ${files.join(", ")}`);
  }
  const names = body.map(([name]) => name);
  for (const name of ["font-family", "src"]) if (!names.includes(name)) fail(at, `needs ${name}`);
  return `@font-face { ${out.join("; ")}; }`;
}

export function checkTheme(source, dir, root, known) {
  const at = THEME, css = unixLines(source).replace(/^﻿/, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const faces = [], sets = new Map(), rule = /\s*([^{}]*?)\s*\{([^{}]*)\}/y;
  while (css.slice(rule.lastIndex).trim()) {
    const rest = css.slice(rule.lastIndex).trim(), m = rule.exec(css);
    if (!m) fail(at, `this part is not allowed: "${rest.slice(0, 60)}"`);
    const body = m[2].split(/;(?=(?:[^"']|"[^"]*"|'[^']*')*$)/).map(part => part.trim()).filter(Boolean).map(part => {
      const colon = part.indexOf(":");
      if (colon < 1) fail(`${at} ${m[1]}`, `"${part}" is not a declaration`);
      return [part.slice(0, colon).trim(), part.slice(colon + 1).trim()];
    });
    if (/^@font-face$/i.test(m[1])) {
      faces.push(fontFace(`${at} @font-face`, body.map(([name, value]) => [name.toLowerCase(), value]), dir, root));
      continue;
    }
    const theme = /^\[data-theme=(["']?)(light|dark)\1\]$/.exec(m[1])?.[2];
    if (!theme) fail(at, `"${m[1]}" is not allowed; use [data-theme="light"], [data-theme="dark"] or @font-face`);
    if (!sets.has(theme)) sets.set(theme, new Map());
    for (const [name, value] of body) {
      if (!name.startsWith("--oh-")) fail(`${at} ${m[1]}`, `${name} is not an --oh-* token`);
      if (!known.has(name)) fail(`${at} ${m[1]}`, `${name} is not a brand token`);
      checkValue(`${at} ${m[1]} ${name}`, value);
      sets.get(theme).set(name, value);
    }
  }
  for (const [theme, other] of [THEMES, [...THEMES].reverse()])
    for (const name of sets.get(theme)?.keys() ?? [])
      if (!sets.get(other)?.has(name)) fail(at, `${name} is set for ${theme} but not for ${other}; set it for both themes`);
  return [...faces, ...[...sets].map(([theme, tokens]) =>
    `:root[data-theme="${theme}"], [data-theme="${theme}"] { ${[...tokens].map(([name, value]) => `${name}: ${value};`).join(" ")} }`)].join("\n");
}

export function readTheme(repo, known) {
  if (!repo) return { css: "", warnings: [] };
  if (!existsSync(repo)) fail("--repo", `"${repo}" does not exist`);
  const root = realpathSync.native(repo), file = join(root, THEME);
  if (!lstatSync(file, { throwIfNoEntry: false }))
    return { css: "", warnings: isFile(join(root, OLD_THEME)) ? [`${OLD_THEME} is not used; put the project's tokens in ${THEME}`] : [] };
  const real = isFile(file) && realpathSync.native(file);
  if (!real || !real.toLowerCase().endsWith(".css") || !within(root, real)) fail(THEME, "must be a .css file inside the project, or a symlink to one");
  return { css: checkTheme(readFileSync(real, "utf8"), dirname(file), root, known), warnings: [] };
}

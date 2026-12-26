import { closeSync, existsSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPage, decisionFile, outputName, statusPage } from "../pages/check.mjs";
import { fail, localPath } from "../pages/markup.mjs";
import { ICONS, knownTokens, pageType, renderPage } from "../pages/render.mjs";
import { readTheme } from "../pages/theme.mjs";
import { idTargets } from "./ids.mjs";

export { markdown } from "../pages/markup.mjs";
export { checkSvg } from "../pages/svg.mjs";
export { checkTheme } from "../pages/theme.mjs";
export { checkPage, renderPage };

const USAGE = "usage: node tools/build-page.mjs <data.json> [--repo <project-root>]";

function linksTo(page, target) {
  return [...readFileSync(page, "utf8").matchAll(/\shref=(?:"([^"]*)"|'([^']*)')/g)].some(m => {
    const href = (m[1] ?? m[2]).replace(/&amp;/g, "&").replace(/[?#].*$/, "");
    if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href)) return false;
    try { return resolve(dirname(page), decodeURIComponent(href)) === target; } catch { return false; }
  });
}

export function statusWarnings(data, out) {
  const home = dirname(dirname(out)), here = basename(dirname(out)), unread = [];
  const tryRead = (name, read, otherwise) => {
    try { return read(); } catch (error) {
      unread.push(`${name} can't be read (${error.code || error.message}), so it wasn't checked`);
      return otherwise;
    }
  };
  const listed = new Set(data.decisions.filter(entry => entry.page).map(entry => decisionFile(entry.page)));
  const pagesIn = name => statSync(join(home, name), { throwIfNoEntry: false })?.isDirectory()
    ? readdirSync(join(home, name)).filter(file => /\.html$/i.test(file)).map(file => `${name}/${file}`) : [];
  const found = tryRead(home, () => readdirSync(home), []).filter(name => name !== here).flatMap(name => tryRead(name, () => pagesIn(name), [])).sort();
  const links = page => tryRead(page, () => linksTo(join(home, page), out), true);
  const warnings = [
    ...found.filter(file => !listed.has(file)).map(file => `${file} is not on the status page`),
    ...data.decisions.filter(entry => entry.status === "pending" && !links(decisionFile(entry.page)))
      .map(entry => `${decisionFile(entry.page)} is pending and does not link to ${here}/${basename(out)}`)
  ];
  return [...warnings, ...unread];
}

function checkOutput(data, dir, out) {
  if (!existsSync(out)) return;
  const status = data.type === "status" ? null : statusPage(data), found = pageType(readFileSync(out, "utf8"));
  if (status !== null && realpathSync.native(localPath("status_page", status, dir)) === realpathSync.native(out))
    fail("output", `${basename(out)} is the linked status page, so it wasn't replaced; use another name`);
  if (found !== data.type) fail("output", `${basename(out)} is ${found ? `a ${found} page` : "not a page from this generator"}, so it wasn't replaced; move it or use another name`);
}

export function buildPage(file, { repo, now = new Date() } = {}) {
  const dir = realpathSync.native(dirname(resolve(file)));
  let data;
  try { data = JSON.parse(readFileSync(file, "utf8")); } catch (error) { fail(basename(file), error.message); }
  checkPage(data, { dir, icons: ICONS });
  const out = join(dir, outputName(data)), theme = readTheme(repo, knownTokens());
  const html = renderPage(data, { out, theme: theme.css, now, repo });
  const problems = idTargets(basename(out), html);
  if (problems.length) fail(basename(out), problems.map(problem => problem.message).join("; "));
  const warnings = [...theme.warnings, ...(data.type === "status" ? statusWarnings(data, out) : [])];
  checkOutput(data, dir, out);
  const draft = `${out}.${process.pid}.tmp`;
  let fd;
  try { fd = openSync(draft, "wx"); } catch (error) {
    if (error.code === "EEXIST") fail("output", `${basename(draft)} already exists, so the page wasn't built; move it and build again`);
    throw error;
  }
  try {
    try { writeFileSync(fd, html); } finally { closeSync(fd); }
    renameSync(draft, out);
  } catch (error) {
    rmSync(draft, { force: true });
    throw error;
  }
  return { out, warnings };
}

function main(args) {
  const at = args.indexOf("--repo"), repo = at < 0 ? undefined : args[at + 1];
  const files = args.filter((_, i) => at < 0 || (i !== at && i !== at + 1));
  if (files.length !== 1 || files[0].startsWith("--") || (at >= 0 && (!repo || repo.startsWith("--")))) {
    console.error(USAGE);
    return 2;
  }
  try {
    const { out, warnings } = buildPage(files[0], { repo });
    console.log(`built ${relative(process.cwd(), out).startsWith("..") ? out : relative(process.cwd(), out)}`);
    warnings.forEach(warning => console.error(`warning: ${warning}`));
    return 0;
  } catch (error) {
    console.error(`error: ${error.message}`);
    return 1;
  }
}

if (realpathSync(process.argv[1] || ".") === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));

import { realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, relative, resolve } from "node:path";

export function fail(at, message) {
  throw new Error(`${at}: ${message}`);
}

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = text => String(text).replace(/[&<>"']/g, c => ENTITIES[c]);
export const unixLines = text => text.replace(/\r\n?/g, "\n");
export const isFile = path => statSync(path, { throwIfNoEntry: false })?.isFile() === true;

const URL_RULE = "use https:, http://localhost, #id or a relative path to a file";

export function localPath(at, href, dir) {
  let path;
  try { path = decodeURIComponent(href.replace(/[?#].*$/, "")); } catch { fail(at, `"${href}" has a broken % code`); }
  if (/[\\\0]/.test(path) || /^(?:\/|[a-z][a-z0-9+.-]*:)/i.test(path)) fail(at, `"${href}" is not allowed; ${URL_RULE}`);
  const file = resolve(dir, path);
  if (!isFile(file)) fail(at, `"${href}" does not exist`);
  return file;
}

export function within(root, path) {
  const rest = relative(root, path);
  return !/^\.\.(?:[\\/]|$)/.test(rest) && !isAbsolute(rest);
}

export function includeRoots(dir, repo) {
  let home;
  try { home = realpathSync.native(homedir()); } catch { return []; }
  return [dirname(realpathSync.native(dir)), ...(repo ? [realpathSync.native(repo)] : [])].filter(root => !within(root, home));
}

export function includedFile(at, href, ctx, type) {
  const file = realpathSync.native(localPath(at, href, ctx.dir));
  if (!file.toLowerCase().endsWith(type) || !ctx.roots.some(root => within(root, file)))
    fail(at, `"${href}" can't go in the page; it must be a real ${type} file inside the folder above this page's folder, or inside --repo. Neither can be the home folder or a folder above it`);
  return file;
}

export function checkLink(at, href, ctx) {
  if (typeof href !== "string" || !href) fail(at, "a link needs an address");
  if (/[\s"'<>`\\\u0000-\u001f\u007f]/.test(href)) fail(at, `"${href}" has a space, quote, angle bracket, backtick, backslash or control character`);
  if (href.startsWith("#")) {
    if (!/^#[A-Za-z][\w-]*$/.test(href)) fail(at, `"${href}" is not a valid #id`);
    ctx.anchors.push({ at, id: href.slice(1) });
    return { href, kind: "id" };
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
    let url;
    try { url = new URL(href); } catch { fail(at, `"${href}" is not a valid address`); }
    const web = /^https:\/\//i.test(href) || (/^http:\/\//i.test(href) && url.hostname === "localhost");
    if (!web || url.username || url.password) fail(at, `"${href}" is not allowed; ${URL_RULE}`);
    return { href, kind: "web" };
  }
  const file = localPath(at, href, ctx.dir);
  return { href, kind: "file", doc: /\.md$/i.test(file) && includedFile(at, href, ctx, ".md") };
}

export function linkHtml(at, label, href, ctx, html = esc(label)) {
  const link = checkLink(at, href, ctx);
  if (link.doc) {
    if (!ctx.docs.has(link.doc)) ctx.docs.set(link.doc, `page-doc-${ctx.docs.size + 1}`);
    return `<a href="${esc(href)}" data-doc="${ctx.docs.get(link.doc)}" data-name="${esc(label)}" aria-haspopup="dialog">${html}</a>`;
  }
  return `<a href="${esc(href)}"${link.kind === "web" ? ' rel="noreferrer"' : ""}>${html}</a>`;
}

function spans(text, makeLink) {
  let out = "", from = 0;
  for (const m of text.matchAll(/`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]*)\)/gs)) {
    out += esc(text.slice(from, m.index));
    if (m[1] !== undefined) out += `<code>${esc(m[1])}</code>`;
    else if (m[2] !== undefined) out += `<strong>${spans(m[2], makeLink)}</strong>`;
    else out += makeLink(m[3], m[4]);
    from = m.index + m[0].length;
  }
  return out + esc(text.slice(from));
}

export const inline = (at, text, ctx) => spans(text, (label, href) =>
  linkHtml(at, label.replace(/`|\*\*/g, ""), href, ctx, spans(label, () => esc(label))));

export const paragraphs = (at, text, ctx) => markdown(text, part => inline(at, part, ctx), false);

const docSpans = text => spans(text, (label, href) => {
  const html = spans(label, () => esc(label));
  return /^https:\/\/[^\s"'<>`\\]+$/i.test(href) ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${html}</a>` : html;
});

export const codeBlock = text => `<pre class="page-code" tabindex="0" role="region" aria-label="Code"><code>${esc(text)}</code></pre>`;

const split = row => {
  const out = [""];
  for (const part of row.trim().replace(/^\||(?<!\\)\|$/g, "").match(/\\\||`[^`]*`|[^|`\\]+|[`\\|]/g) || [])
    if (part === "|") out.push("");
    else out[out.length - 1] += part === "\\|" ? "|" : part;
  return out.map(cell => cell.trim());
};
const cells = (row, span) => split(row).map(span);
const aligns = row => split(row).map(cell => /^-+:$/.test(cell) ? ' class="page-num"' : "");
const ITEM = /^\s*(?:[-*+]|(\d{1,9})[.)])\s+([\s\S]*)$/;
const FENCE = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;
const STARTS = /^(?:#{1,6}\s|>|\s*(?:[-*+]|\d{1,9}[.)])\s+)/;
const tableAt = (lines, i) => lines[i].includes("|") && /^[\s:|-]+$/.test(lines[i + 1] || "") && lines[i + 1].includes("|") && split(lines[i + 1]).every(cell => /^:?-+:?$/.test(cell));

export function markdown(source, span = docSpans, headings = true, depth = 0) {
  const lines = unixLines(source).replace(/\0/g, "").split("\n"), out = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i], fence = FENCE.exec(line), heading = headings && /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    if (!line.trim()) { i++; continue; }
    if (fence) {
      const code = [], end = new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`);
      for (i++; i < lines.length && !end.test(lines[i]); i++) code.push(lines[i]);
      i++;
      out.push(codeBlock(code.join("\n")));
    } else if (heading) {
      const level = Math.min(6, heading[1].length + 1);
      out.push(`<h${level}>${span(heading[2])}</h${level}>`);
      i++;
    } else if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      out.push("<hr>");
      i++;
    } else if (line.startsWith(">") && depth < 8) {
      const quote = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++) quote.push(lines[i].replace(/^>+ ?/, ""));
      out.push(`<blockquote>${markdown(quote.join("\n"), span, headings, depth + 1)}</blockquote>`);
    } else if (tableAt(lines, i)) {
      const head = cells(line, span), align = aligns(lines[i + 1]), rows = [];
      for (i += 2; i < lines.length && lines[i].includes("|"); i++) rows.push(cells(lines[i], span));
      out.push(`<div class="page-table" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${head.map((c, j) => `<th scope="col"${align[j] || ""}>${c}</th>`).join("")}</tr></thead>` +
        `<tbody>${rows.map(row => `<tr>${row.map((c, j) => `<td${align[j] || ""}>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
    } else if (ITEM.test(line)) {
      const [, start] = ITEM.exec(line), items = [];
      for (; i < lines.length; i++) {
        const item = ITEM.exec(lines[i]);
        if (item && !item[1] !== !start) break;
        if (item) items.push(item[2]);
        else if (/^\s+\S/.test(lines[i])) items[items.length - 1] += ` ${lines[i].trim()}`;
        else {
          let next = i;
          while (next < lines.length && !lines[next].trim()) next++;
          if (next === i || !start || !ITEM.exec(lines[next] || "")?.[1]) break;
          i = next - 1;
        }
      }
      const tag = start ? "ol" : "ul";
      out.push(`<${tag}${start && Number(start) !== 1 ? ` start="${Number(start)}"` : ""}>${items.map(item => `<li>${span(item)}</li>`).join("")}</${tag}>`);
    } else {
      const text = [line.trim()];
      for (i++; i < lines.length && lines[i].trim() && !FENCE.test(lines[i]) && !STARTS.test(lines[i]) && !tableAt(lines, i); i++) text.push(lines[i].trim());
      out.push(`<p>${span(text.join(" "))}</p>`);
    }
  }
  return out.join("\n");
}

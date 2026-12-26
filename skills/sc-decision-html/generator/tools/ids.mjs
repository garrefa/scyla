// The id checks from the brand repository's tools/lint.mjs, the only part the page generator needs.
const lineAt = (text, i) => text.slice(0, i).split("\n").length;
const blank = s => s.replace(/[^\n]/g, " ");

function blocks(html, tag) {
  const out = [], re = new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g");
  for (const m of html.matchAll(re)) {
    const offset = m.index + m[0].indexOf(">") + 1;
    out.push({ attrs: m[1] || "", text: m[2], offset });
  }
  return out;
}

export function idTargets(file, html) {
  let markup = html;
  for (const b of blocks(html, "script")) markup = markup.slice(0, b.offset) + blank(b.text) + markup.slice(b.offset + b.text.length);
  const out = [], ids = new Map();
  for (const m of markup.matchAll(/\sid=(["'])([^"']+)\1/g)) {
    if (ids.has(m[2])) out.push({ file, line: lineAt(markup, m.index), rule: "unique-id", message: `id "${m[2]}" is already used on line ${ids.get(m[2])}` });
    else ids.set(m[2], lineAt(markup, m.index));
  }
  for (const m of markup.matchAll(/\s(href|for|aria-(?:controls|labelledby|describedby|owns))=(["'])([^"']*)\2/g)) {
    const href = m[1] === "href", wanted = href ? (/^#./.test(m[3]) ? [m[3].slice(1)] : []) : m[3].split(/\s+/).filter(Boolean);
    for (const id of wanted)
      if (!ids.has(id)) out.push({ file, line: lineAt(markup, m.index), rule: "id-target", message: `${m[1]}="${href ? "#" : ""}${id}" points at no id` });
  }
  return out;
}

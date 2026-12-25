// Groups card text into blocks: ``` fences, tables, lists, quotes, blank lines and paragraphs.
const KINDS: [string, RegExp][] = [["table", /^\s*\|/], ["ul", /^\s*- /], ["ol", /^\s*\d+\. /], ["quote", /^> ?/], ["blank", /^\s*$/]];
const FENCE = /^\s*```/;

export type Group = { kind: string; lines: string[] };

export function groupLines(text: string): Group[] {
  const groups: Group[] = [];
  let code: Group | null = null; // the open fence; an unclosed one runs to the end
  for (const line of text.split("\n")) {
    if (code) {
      if (FENCE.test(line)) code = null;
      else code.lines.push(line);
      continue;
    }
    if (FENCE.test(line)) {
      groups.push((code = { kind: "code", lines: [] }));
      continue;
    }
    const kind = KINDS.find(([, re]) => re.test(line))?.[0] ?? "p";
    const last = groups.at(-1);
    if (last?.kind === kind) last.lines.push(line);
    else groups.push({ kind, lines: [line] });
  }
  return groups.filter((g) => g.kind !== "code" || g.lines.some((l) => l.trim()));
}

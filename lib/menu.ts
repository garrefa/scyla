import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Header menu buttons: every `<number>-<name>/index.tsx` folder in menu/public/ (shared) and the gitignored menu/personal/, ordered by the number. */
export function menuItems(dir: string) {
  const items: { id: string; n: number; from: string }[] = [];
  for (const kind of ["public", "personal"]) {
    const base = path.join(dir, "menu", kind);
    if (!existsSync(base)) continue;
    for (const name of readdirSync(base)) {
      const m = /^(\d+)-/.exec(name);
      if (m && existsSync(path.join(base, name, "index.tsx"))) items.push({ id: name, n: Number(m[1]), from: `./${kind}/${name}` });
    }
  }
  return items.sort((a, b) => a.n - b.n || a.id.localeCompare(b.id));
}

/** The source of menu/items.ts, which imports each button's default export in order. */
export function menuSource(dir: string) {
  const items = menuItems(dir);
  return [
    "// Made by next.config.ts from the folders in menu/public/ and menu/personal/; don't edit.",
    'import type { MenuItem } from "./types";',
    ...items.map((it, i) => `import M${i} from ${JSON.stringify(it.from)};`),
    "",
    `export const menu: MenuItem[] = [${items.map((it, i) => `{ id: ${JSON.stringify(it.id)}, Button: M${i} }`).join(", ")}];`,
    "",
  ].join("\n");
}

/** Writes menu/items.ts when it changed (a rewrite would make the dev server reload for nothing). */
export function writeMenu(dir: string) {
  const file = path.join(dir, "menu", "items.ts");
  const src = menuSource(dir);
  if (!existsSync(file) || readFileSync(file, "utf8") !== src) writeFileSync(file, src);
}

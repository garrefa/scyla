import { existsSync } from "node:fs";
import path from "node:path";

/** The file `@personal-widgets` loads: the gitignored widgets/personal/index.tsx when it exists, else the committed empty list. */
export const personalWidgets = (dir: string) =>
  existsSync(path.join(dir, "widgets", "personal", "index.tsx")) ? "./widgets/personal/index.tsx" : "./widgets/empty.ts";

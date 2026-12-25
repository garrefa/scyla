import type { Widget } from "./types";
import { widgets as shared } from "./public";
import { widgets as personal } from "@personal-widgets";

// The top row: the committed public widgets, then your gitignored personal ones (see README.md).
export const widgets: Widget[] = [...shared, ...personal];

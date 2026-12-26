import type { Widget } from "./types";
import { widgets as shared } from "./public";
import { widgets as personal } from "@personal-widgets";

// The top row: the committed public widgets, then your gitignored personal ones (see README.md).
export const widgets: Widget[] = [...shared, ...personal];

export type WidgetDef = { id: string; title: string; span: number; W: Widget };

/** Each widget with its id, title and default width; a widget without an id is named by its place. */
export const widgetDefs: WidgetDef[] = widgets.map((W, i) => ({
  id: W.id ?? `widget-${i + 1}`,
  title: W.title ?? `Widget ${i + 1}`,
  span: W.span ?? 1,
  W,
}));

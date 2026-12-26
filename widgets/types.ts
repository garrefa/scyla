import type { ReactNode } from "react";
import type { Card } from "../lib/store";

/** What the page gives every widget in the top row. */
export type WidgetProps = {
  /** this browser's dashboard key, "" when it has none (read-only) */
  apiKey: string;
  /** the workspace chip picked on the page, "all" for every workspace */
  workspace: string;
  /** every card on the board */
  cards: Card[];
};
/**
 * A widget is a component. Its optional fields name it in the editable grid:
 * `id` keeps its place and width in the saved layout (lowercase letters, digits and dashes; without one, its place in the list is its id),
 * `title` names it in the "Add widget" list, and `span` is its width in grid columns before anyone resizes it (1 when missing).
 */
export type Widget = ((props: WidgetProps) => ReactNode) & { id?: string; title?: string; span?: number };

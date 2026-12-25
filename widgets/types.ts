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
export type Widget = (props: WidgetProps) => ReactNode;

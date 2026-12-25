import type { WidgetProps } from "../types";

// An example widget: how many cards need you. Not shown until widgets/public/index.ts or widgets/personal/index.tsx lists it (see ../README.md).
export function Waiting({ cards, workspace }: WidgetProps) {
  const n = cards.filter((c) => c.status === "waiting" && (workspace === "all" || (c.workspace || "other") === workspace)).length;
  return (
    <div className="stat">
      <b>{n}</b>
      <span>Need you</span>
    </div>
  );
}

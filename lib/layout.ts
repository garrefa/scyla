// The widget row's layout: an ordered list, each widget with a width in grid columns and a hidden flag.
// Pure functions, shared by the page and the /api/layout route.

export type LayoutItem = { id: string; span: number; hidden?: boolean };
export type WidgetInfo = { id: string; span: number };

export const MAX_SPAN = 6;
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MAX_ITEMS = 100;

const clampSpan = (n: number) => Math.min(MAX_SPAN, Math.max(1, Math.round(n)));

/** The saved layout laid over the widgets that exist: unknown ids drop, and widgets it doesn't name are added at the end, shown. */
export function mergeLayout(saved: LayoutItem[] | null, widgets: WidgetInfo[]): LayoutItem[] {
  const known = new Map(widgets.map((w) => [w.id, w]));
  const out: LayoutItem[] = [];
  const seen = new Set<string>();
  for (const it of saved ?? []) {
    if (!known.has(it.id) || seen.has(it.id)) continue;
    seen.add(it.id);
    out.push({ id: it.id, span: clampSpan(it.span), ...(it.hidden ? { hidden: true } : {}) });
  }
  for (const w of widgets) if (!seen.has(w.id)) out.push({ id: w.id, span: clampSpan(w.span) });
  return out;
}

/** A layout sent to the server, cleaned, or null when it isn't one. */
export function validLayout(body: unknown): LayoutItem[] | null {
  if (!Array.isArray(body) || body.length > MAX_ITEMS) return null;
  const out: LayoutItem[] = [];
  const seen = new Set<string>();
  for (const it of body) {
    if (!it || typeof it !== "object") return null;
    const { id, span, hidden } = it as Record<string, unknown>;
    if (typeof id !== "string" || !ID.test(id) || seen.has(id)) return null;
    if (typeof span !== "number" || !Number.isFinite(span)) return null;
    if (hidden !== undefined && typeof hidden !== "boolean") return null;
    seen.add(id);
    out.push({ id, span: clampSpan(span), ...(hidden ? { hidden: true } : {}) });
  }
  return out;
}

/** Moves the item with this id to another index. */
export function moveTo(items: LayoutItem[], id: string, to: number): LayoutItem[] {
  const from = items.findIndex((x) => x.id === id);
  if (from < 0) return items;
  const out = items.slice();
  const [it] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, it);
  return out;
}

/** Moves a shown item one shown place earlier (-1) or later (+1), stepping over hidden ones. */
export function step(items: LayoutItem[], id: string, dir: -1 | 1): LayoutItem[] {
  const shown = items.filter((x) => !x.hidden);
  const i = shown.findIndex((x) => x.id === id);
  const other = shown[i + dir];
  if (i < 0 || !other) return items;
  return moveTo(items, id, items.findIndex((x) => x.id === other.id));
}

export const resize = (items: LayoutItem[], id: string, by: number) =>
  items.map((x) => (x.id === id ? { ...x, span: clampSpan(x.span + by) } : x));

export const setHidden = (items: LayoutItem[], id: string, hidden: boolean) =>
  items.map((x) => (x.id === id ? (hidden ? { ...x, hidden: true } : { id: x.id, span: x.span }) : x));

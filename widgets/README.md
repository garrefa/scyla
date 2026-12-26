# Top-row widgets

The boxes above the workspace chips on the Cards page come from two folders here, and the page shows both: the public widgets first, then your personal ones. A fresh clone has four, the usage widgets (`public/machine.tsx`, see REBUILD.md "Usage widgets"), shown only with the key.

| Folder | In git | Listed in |
| --- | --- | --- |
| `widgets/public/` | Yes: shared with everyone who clones the repository | `widgets/public/index.ts` |
| `widgets/personal/` | No: stays on your machine, so back it up yourself | `widgets/personal/index.tsx` (create it) |

## Add a widget

1. Put the widget in `widgets/public/` to share it, or in `widgets/personal/` to keep it to yourself. A widget can be one file or its own folder (`widgets/personal/costs/index.tsx`), with a `README.md` beside it for its setup and defaults.
2. List it in that folder's index, in display order. For a personal widget, create `widgets/personal/index.tsx` the first time:

   ```tsx
   import type { Widget } from "../types";
   import { Waiting } from "../public/example";

   export const widgets: Widget[] = [Waiting];
   ```

   To give it a lasting place in the editable grid, name it: `Object.assign(Waiting, { id: "waiting", title: "Waiting", span: 2 })`. `id` (lowercase letters, digits and dashes) keeps its place and width in the saved layout, `title` names it in the grid's add list, and `span` is its width in columns before anyone resizes it (1 when missing). Without an `id`, its place in the list is its id, so reordering the list moves saved widths to other widgets.

3. Rebuild and restart: `npm run build`, then restart the dashboard. The page checks for `widgets/personal/index.tsx` at build time, so creating or deleting it needs a rebuild (and a restart of `next dev`).

## The contract

- A widget is a React component. It gets `{ apiKey, workspace, cards }` (see `types.ts`): this browser's dashboard key (`""` when it has none), the workspace chip picked on the page (`"all"` for every workspace) and every card on the board.
- It returns one box, which fills its grid cell (the page sets the width; don't set `grid-column` yourself), `<div className="stat">` (or `<a>`, `<button>`, `<section>` with that class), with a big value in `<b>` and a short label in `<span>`. Return `null` to show nothing. A widget that opens a window returns the `<dialog>` next to its box, not inside it.
- It fetches its own data, for example from a route under `app/api/`, sending `X-Dashboard-Key: apiKey` when the route needs the key.
- Styles that only it uses go in a CSS file next to it, imported by the widget or by its folder's index.
- A public widget must not import anything from `widgets/personal/`, or a fresh clone won't build.

Header menu buttons live in `menu/` instead (see `menu/README.md`).

## The other files

`index.ts` joins the two lists, `empty.ts` stands in for `widgets/personal/index.tsx` when it doesn't exist, `types.ts` has the props, and `widgets.d.ts` declares the `@personal-widgets` import.

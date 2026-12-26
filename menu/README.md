# Header menu buttons

Each button in the header menu is a folder named `<number>-<name>` with an `index.tsx`:

- `menu/public/`: shared buttons, in git. `example` (a link to the Metrics page) shows how one looks; with no leading number it is skipped.
- `menu/personal/`: your own buttons, gitignored.

The number sets the order, across both folders (`1-metrics`, `2-unreleased`, `3-deploys`). A folder without a leading number, or without `index.tsx`, is skipped.

## The contract

- `index.tsx` exports one React component by default. It gets no props and fetches its own data.
- It draws one `<a>` or `<button>`, which the menu styles like the others, plus any `<dialog>` it opens next to it.
- On the page it links to, an `<a>` sets `aria-current="page"` (`usePathname()` from `next/navigation` tells the page).
- A public button must not import anything from `menu/personal/`, or a fresh clone won't build.

## The other files

`next.config.ts` writes the gitignored `items.ts` from the folders on every build or dev start (`lib/menu.ts`), so adding or removing a button needs a rebuild. `types.ts` has the `MenuItem` type. With no buttons at all the header has no menu links.

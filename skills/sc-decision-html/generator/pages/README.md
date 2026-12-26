# Generated pages: command and data format

This is the only reference for the command and its data. It is a copy of the Odd Humans brand repository's page generator; the `sc-decision-html` skill says when to use each page type.

## Command

```sh
node tools/build-page.mjs <data.json> [--repo <project-root>]
```

- It writes `index.html` in the same folder as the data file. With `"output": "round-2.html"`, it writes that file instead.
- It uses the tokens, fonts, `theme.js` and icons from its own copy of this repository. It needs Node and no packages.
- It prints `built <file>`, then any warnings. It exits with 0 when the page is built, 1 when it refuses the data, and 2 when the command is wrong. Warnings don't change the exit code.
- An error names the field, for example `error: sections[1].items[0].hold.next: is missing`. The last good page stays as it was.
- It only replaces a page that it built, with the same type. The type is in `data-page-type` on `<html>`. Pages from the first version don't have it, so it recognises them by their script and section ids. It never replaces the status page that a decision or reading page links to. To replace any other file, move it first.
- To add a decision page to a project, build it in this order:
  1. Add the decision page to the status data with the status `not ready` and `"page": null`. Build the status page.
  2. Build the decision page.
  3. Change its status to `pending`, set its `page`, and build the status page again.

## Text

- **Plain text:** `product`, `title` (in every object), `tag`, `term`, an option's `name` and `value`, everything in `prompt` and `handoff`, `code`, `quote`, and link labels. Markup isn't read here.
- **Text with markup:** every other text field. In a sentence, the markup is `` `code` ``, `**bold**` and `[label](address)`.
- **Blocks:** `summary`, `text`, `note`, `stops`, `situation`, `example`, `why` (on a question) and `sources` can also hold paragraphs, lists, quotes and tables. A blank line starts a new paragraph. Lines that start with `- ` make a list, and lines that start with `1. ` make a numbered list. Lines that start with `> ` make a quote. A table is a header row, a separator row such as `|---|---:|`, and one row per line; `---:` aligns a column's numbers right. A `|` inside backticks stays in its cell; elsewhere, write `\|`. A list ends where its marker changes from `- ` to `1. `. Write a table as a table, never as a list of bold labels or as columns lined up in `code`. Headings aren't read here.
- **Links** can use `https:`, `http://localhost` (any port), `#id` for an id on the same page, or a relative path to a file that exists. Write a space as `%20` and a closing bracket as `%29`. The generator refuses every other link. If it isn't meant to be a link, put it in backticks.
- A link to a local `.md` file opens the file in the page. **The file's full text goes into the page**, so check links that you copied from somewhere else before you build. Build the page again after the file changes.
- A linked `.md` file must be a normal file whose real name ends in `.md`, even through a symlink. It must be inside the folder above the page's folder (the project's decision-docs folder) or the `--repo` folder. The home folder, and any folder above it, can't be that folder. The generator follows symlinks before it checks, and refuses every other `.md` link.
- In a linked file, `https:` links work, and other links become plain text. The page can show headings, paragraphs, lists (as one level), quotes, tables, code and lines.
- Text can't be empty. The generator refuses fields that aren't listed here.

## Every page

In the light theme, generated pages use an off-white background, `#F8FAFC`, instead of `--oh-bg` `#FFFFFF`. This is a deliberate exception that makes long pages easier to read; the app keeps `#FFFFFF`.

| Field | Required | Value |
|---|---|---|
| `type` | Yes | `status`, `decision` or `reading` |
| `product` | Yes | Product name in the bar |
| `title` | Yes | The headline |
| `summary` | Yes | Text under the headline |
| `output` | No | A file name that ends in `.html`, with no folder. The default is `index.html` |

## `status`

| Field | Required | Value |
|---|---|---|
| `sections` | Yes | List of sections, in page order. Can be empty |
| `sections[].id` | Yes | Lower-case letters, digits and hyphens, starting with a letter. Each id is used once. `top`, `decisions` and ids that start with `page-` are taken |
| `sections[].title` | Yes | Section title and menu label |
| `sections[].icon` | Yes | A name from [`icons.json`](icons.json) |
| `sections[].empty` | Yes | What to say when there are no items, and what will fill the section |
| `sections[].human` | No | `true` when the items wait for a person. The default is `false` |
| `sections[].items` | Yes | List of items. Can be empty |
| `items[].title`, `items[].tag`, `items[].text` | Yes | Title, one short tag and text |
| `items[].links` | Yes | List of `["label", "address"]`. Can be empty |
| `items[].hold` | Only with an "On hold" tag | Required when the tag starts with "On hold", such as "On-hold" or "On hold (vendor)", in any letter case. Refused with any other tag |
| `hold.why` | Yes | Why it's on hold |
| `hold.waiting_for` | Yes | List of text, with at least one entry |
| `hold.next` | Yes | Who acts next, and what they do |
| `decisions` | Yes | List of decision pages, in any order. Can be empty |
| `decisions[].title`, `decisions[].note` | Yes | Title and a short note |
| `decisions[].status` | Yes | `pending`, `not ready` or `answered` |
| `decisions[].page` | Yes | `folder` or `folder/file.html`, beside the status folder. `folder` means `folder/index.html`. The file must exist. It can be `null` only when the status is `not ready` |

After it builds a status page, the generator warns about:
- an HTML page in a folder beside the status folder that isn't in `decisions`
- a pending page that doesn't link back to this status page
- a neighbouring folder or pending page that it can't read. It skips that check and still builds the page.

## `decision`

| Field | Required | Value |
|---|---|---|
| `status_page` | No | Relative path to the status page, which must exist. The default is `../status/index.html`. `null` leaves the link out |
| `stops` | Yes | Text for "Where this stops" |
| `context` | Yes | List of context cards, with at least one |
| `questions` | Yes | List of questions, with at least one. Their ids are `q1`, `q2` and so on |
| `settled`, `parked` | Yes | Lists of text. They can be empty |
| `prompt.title`, `prompt.closing` | Yes | First and last lines of the prompt. Put the topic and date in the title |
| `handoff` | No | Adds the handoff prompt |
| `handoff.branch`, `handoff.state`, `handoff.next` | Yes, in `handoff` | Base branch, current state and next step |
| `handoff.phased` | No | `true` adds a line that says to work in phases |
| `sources` | No | Text at the end of the page |

### Context cards

| Field | Required | Value |
|---|---|---|
| `title`, `text` | Yes | Title and text. The generator adds the number. Their ids are `page-context-1`, `page-context-2` and so on |
| `gap` | No | `true` adds the tag "Gap" |
| `list` | No | List of text, with at least one entry |
| `quote` | No | Someone's own words, kept line by line, in normal text that wraps. Markup isn't read. Use it for the user's words, not `code` |
| `code` | No | A code block, only for code. Markup isn't read |
| `figure` | No | `{ "file": "x.svg", "caption": "…" }`, with a relative path to the SVG file |

### Questions

| Field | Required | Value |
|---|---|---|
| `title`, `situation`, `why` | Yes | The question, the situation, and the reason for the recommendation |
| `simple` | No | `true` for a question with nothing to walk through |
| `words` | Unless `simple` | List of `{ "term": "…", "meaning": "…" }`. Can be empty |
| `example` | Unless `simple` | The example that every option uses |
| `options` | Yes | At least two, or at least one with `simple` |
| `options[].name`, `options[].value` | Yes | The option's name, and the full answer that goes in the prompt |
| `options[].steps` | Unless `simple` | The example, step by step. At least one step |
| `options[].costs`, `options[].risks` | Unless `simple` | What it costs, and what can go wrong |
| `options[].recommended` | On one option | `true` on exactly one option, which must come first |

### Prompt format

The note comes first. Lines after the first line of a note start with 9 spaces, and those of an answer start with 11. The page removes spaces and empty lines at the start and end of notes and typed answers.

```text
Opening hours decisions — 2026-01-15

1. When should booking stop each day?
   Note: Only on weekdays
         and not in August
   Answer: End every booking by 19:00.
           Tell the front desk.
2. May we read last month's bookings?
   Note: —
   Answer: No answer yet.

Please continue the opening hours work from these answers.
```

The handoff uses the same answers. It starts with "Read this page first:" and the page's full path, then the base branch and current state. It ends with the next step and "If a question has no answer yet, ask before you start." With `phased`, the last line is "Work in phases. Don't make every change at once."

## `reading`

| Field | Required | Value |
|---|---|---|
| `status_page` | No | Same as on a decision page |
| `context` | Yes | List of context cards, with at least one |
| `sources` | No | Text at the end of the page |

## Figures

- The file must be a real `.svg` file inside the same folders as a linked `.md` file. It must be one well-formed `<svg>` with a `viewBox` and an accessible name (`aria-labelledby`, `aria-label` or a `<title>`). The page keeps the `viewBox`, and the name becomes the image's `alt` text.
- Only drawing elements are allowed. The generator refuses scripts, event handlers, `foreignObject`, images, links, animation, a DOCTYPE, characters that XML doesn't allow, `]]>` in text, and any reference outside the file. `url()` and `href` can only point at an `#id` in the same file.
- The generator refuses `@` rules, CSS comments, backslashes and `position` in styles. It doesn't limit selectors, because the figure is an image and its styles can't reach the page.
- The figure can't use this page's styles or `--oh-*` tokens, so all its styles must be in the file. Design it for a light background. Set a `font-family` too, or text uses the browser's default serif font. The generator refuses a variable that has no value in the file and no fallback. It doesn't check that every class has a style. An `<svg>` copied out of a web page usually needs that page's styles added to the file first.

## Project themes

`<project-root>/.oddh/page-theme.css` can only hold these:

```css
@font-face { font-family: "Example Sans"; src: url("fonts/example.woff2") format("woff2"); font-weight: 400 700; }
[data-theme="light"] { --oh-primary: var(--oh-info); --oh-font-body: "Example Sans", sans-serif; }
[data-theme="dark"] { --oh-primary: var(--oh-info); --oh-font-body: "Example Sans", sans-serif; }
```

- **The file:** a normal `.css` file inside the project. It can be a symlink, but the real file must be a `.css` file inside the project. The generator checks this before it reads the file, and it never shows the real path or any content of a file that fails this check. Font paths start from the `.oddh` folder, even when the theme is a symlink.
- **Tokens:** only the `--oh-*` tokens in `tokens/odd-humans.css`. Set each one in both blocks, even if it doesn't change.
- **Values:** these can't use `url()`, `!important`, backslashes or `<`. The only functions are `var()`, colour functions, `calc()`, `min()`, `max()`, `clamp()` and `cubic-bezier()`.
- **Fonts:** woff2, woff, ttf or otf files inside the project. They become data URIs. For a symlink, its name and the real file's name must both end in one of these types, and the real file must be inside the project. The generator doesn't check what is in the file.
- **Anything else is refused.** The error says which part, and no page is written.
- **Contrast isn't checked.** Check a new theme in both themes.

---
name: sc-decision-html
description: Create a local HTML page for a long answer or a decision — a grill round, design review, questionnaire or plan readout. Use whenever an answer would run longer than about 10 lines or contain more than 3 choices or decisions, when a discussion ends with questions the user must answer, or when the user asks for a decision page, questionnaire, grill round or "one of those HTMLs". Build it with the page generator in this skill's folder. A waiting page goes on a dashboard card with --decision. Add a figure only when it shows something the words cannot.
---

# Decision pages

A decision page is one local HTML file. It explains the context, asks the questions the user must answer, and turns the answers into one prompt. A reading page is the same kind of file with no questions: the user reads it and does not pick answers.

The generator in `generator/` (a copy of the Odd Humans brand repository's page generator) makes every page from a JSON file. It owns how pages look and work. This skill owns when to make one, which type, where it goes, what it says, how to check it, and how it reaches the user. **Write content, never page HTML, CSS or JavaScript.**

Pages are local files, never Claude artifacts or published pages. They live in the dashboard's decision-docs folder below, not in the project tree, so a dashboard card can open them. Working in a feature worktree does not change the path.

Read this skill for when, type, path, content, grill, build, handoff and after the answers. Read `generator/pages/README.md` only for the fields and markup named in **Write the content**.

## When to use this skill

Decide the shape before writing the answer:

- An explanation that would run **longer than about 10 lines** becomes a page.
- An answer with **more than 3 choices or decisions** becomes a page.
- The user asked for a decision page, questionnaire, grill round or "one of those HTMLs".
- A discussion ended with questions the user must answer, and those questions need context, worked examples, or more than one short card question.

Do **not** use a page for one short question that fits on a dashboard card. Put that question on the card, as `sc-dashboard` says.

Only when a page is not called for does the answer stay in chat.

When a page is the answer, keep the chat reply short: the page's address, one sentence saying what it settles, and any question that blocks the next step. Do not repeat the page in chat.

## Choose the page type

Pick one type from this table. Grill is a special case of a decision page, not the default.

| Type | When | File |
| --- | --- | --- |
| Reading page (`"type": "reading"`) | A long explanation with no decisions, or at most three decisions that do not need worked examples. Plans, research readouts and comparisons. | `index.html` |
| Decision page (`"type": "decision"`) | More than three decisions. Also fewer when the user asks for a decision page, or when the choices need worked examples. | `index.html` |
| Grill round | The questions come from a relentless interview of the user's plan. Same generator type as a decision page. | `round-<n>.html` |
| Design review | A one-off review of a design. A decision page unless the review only explains and asks nothing. | `index.html` |

A short answer with one to three decisions that the user must make is a decision page when the user asked for a page or the choices need worked examples. Otherwise keep one short question on the card.

`handoff` does not change the filename or the folder.

## Where the page lives

Every new page goes under the decision-docs folder that Scylla serves: `$DASHBOARD_DOCS` if set, else `decision-docs/` beside the dashboard repository (the folder that holds `~/.claude/skills/sc-dashboard/dashboard`, one level up). Below, `<DOCS>` is that folder.

```text
<DOCS>/<PROJ-NAME>/<DECISION-SLUG>/
```

- `<PROJ-NAME>` is the repository or project name — the directory name at the project root, not a subdirectory and not the skill directory.
- `<DECISION-SLUG>` is a short kebab-case topic folder (`database`, `v2`, `git-menu-bar`).
- Create the directory if it does not exist. Do not fall back to `docs/grill/`, `docs/plans/`, `docs/research/`, or a folder beside the work unless the user explicitly asks.
- Number grill rounds in order inside the slug folder. A single-page decision uses `index.html`; a round series uses `round-<n>.html`.
- The `@` in a chat request is only the file-reference prefix; the filesystem path does not include it.
- A page the user will resume later uses the same path as its kind, and adds `handoff` in the JSON.

## Write the content

Gather the facts, then write the JSON. Do not start the generator until the content follows this section.

### Reading order

1. This skill, for when, type, path, content, grill, build, handoff and after the answers.
2. `generator/pages/README.md` for fields and markup. Read these sections: **Text**, **Every page**, **`decision`** or **`reading`** for the type you chose, **Figures**, **Project themes**.
3. On Scylla, ignore the status-page build order in **Command**, and ignore the **`status`** type. Scylla shows where work stands. Always set `"status_page": null`.

The README is the only reference for fields and markup. This skill is the reference for what those fields should say.

### Language and format

**Write for a reader who has not read the sources.** The user decides from this page alone, without opening a record, a spec, a report or the code.

- **Write only in Simplified Technical English (ASD-STE100).** This applies to all text on the page: titles, cards, options, `why`, `value`, captions and `words`. Use only approved words, and give each word one meaning. Keep sentences short: 20 words maximum in an instruction, 25 words maximum in a description. Put one instruction in each sentence. Use the active voice, and use the imperative for instructions. Do not leave out articles ("the", "a"). Keep technical names (products, commands, files, fields) as they are.
- **Start with the situation.** In one or two sentences a newcomer can follow, say what the thing is and what problem it solves.
- Keep paragraphs short, about three sentences.
- Use the markup in `generator/pages/README.md` (**Text**, **Blocks**):
  - Write rows and columns as a table, never as a list of bold labels or as columns lined up in `code`. Use `---:` for a column of numbers.
  - Write steps or items as a list (`- ` or `1. `), and do not number them by hand in bold.
  - Put the user's own words in the card's `quote`, line by line. Use `code` only for code or commands.
  - Start a list item with its point in bold only when the list is long.
  - If `generator/pages/README.md` has no "Blocks" rule, the generator's checkout is older: keep to `list` and `code`, and tell the user.

### What not to ask

- **Facts are your job, decisions are the user's.** Find facts in code, ADRs, `GLOSSARY.md`, earlier rounds or the web. For anything bigger than a lookup, dispatch a sub-agent with a fresh context. Never ask the user for something you could look up.
- Remove every question the facts already settle, and every question about work the user has moved to a later version.
- Choose technical details yourself. Ask only when the answer changes what people see, costs money, risks data or security, or contradicts something the user has said.
- Done when each question left is one only the user can answer. A reading page has no questions.

### Reading page fields

A reading page uses `"type": "reading"`. Required and optional fields are in **`reading`** and **Every page** in the generator README.

- **`product`, `title`, `summary`:** the product name, the headline, and what the page explains.
- **`status_page`:** always `null`.
- **`context`:** at least one card. Say what is true, what is proven and what is not. Mark problems with `gap`. Keep each card easy to skim. Use the same context-card fields as a decision page (`title`, `text`, optional `gap`, `list`, `quote`, `code`, `figure`).
- **`sources`:** optional. Text at the end of the page.
- A reading page has no `questions`, `stops`, `settled`, `parked` or `prompt`.

### Decision page fields

A decision page and a grill round use `"type": "decision"`. Fields are in **`decision`** and **Every page** in the generator README.

- **`summary` and `stops`:** what is being decided, what the answers unblock, and what they do not approve.
- **`context`:** what is true, what is proven and what is not. Mark problems with `gap`. Keep each card easy to skim.
- **`settled` and `parked`:** earlier decisions the page does not reopen, with links, and questions that wait for these answers. Both lists are required; they can be empty.
- **`prompt`:** put the topic and date in the title. The closing line says what to do with the answers, and what they do not approve. On Scylla, the closing line tells the user to send the answers from the dashboard card.
- **`sources`:** optional.
- **`handoff`:** add it when a later session will continue the work. Say what has changed so far ("No change applied yet" when that is true). Use `phased` for a plan in phases.
- **`status_page`:** always `null`.

### A question

These rules apply to every decision-page question and every grill card. A grill round adds only the interview rules in **Grill rounds**.

- **Start with the situation.** After the page-wide situation, the card says what this choice is.
- **Explain every term.** On each card, explain every project word, acronym, issue code, product name or unusual number the first time it appears, even if another card explained it. "The gateway (our own service that every model call goes through)", not "the gateway". List these in `words`.
- **Use one example for every option,** with the same people and numbers. Tell it step by step ("The Operator starts a run…"). Name people by their role (Viewer, Operator, Reviewer, Builder, Manager), never by a person's name. Two people with the same role are Manager A and Manager B, and so on.
- **Be fair to every option.** Describe what each one gives, costs and can go wrong, in the same tone and at about the same length. If an option looks obviously bad, remove it or describe it honestly.
- **Say what a choice changes for the user:** what they will see, wait for, pay or have to do.
- **Recommend one option, and put it first.** In `why`, give the reason and say when another option would be better. "It depends" is not a recommendation.
- **Make each `value` a complete answer,** because that text goes into the prompt: "Defer to v3. The company role is the only role in v2."
- **Use `simple` only when there is nothing to walk through,** such as "May I run this one read-only command?".
- Options have a `name` and a `value`. A card with two or more named options is a choice among those options, not a yes/no question.

### Figures

Add a figure only when it shows something the words cannot. Put it in the context card it supports. Its caption says what to take from it, and the text must still make sense without it. Plans, priorities, policies and wording do not need one. A system, flow, state, schema or physical mechanism still gets a figure only when the words cannot show it, and only if a diagram skill is installed.

Make it with a diagram skill if one is installed (for example `archify` or `anatomy`), never by hand.

1. Save it as one SVG file beside `data.json`. Generated pages show figures as **static images**. The file must include all its styles and variables and a `font-family`, be drawn for a light background, and keep its `viewBox` and accessible name. **Figures** in `generator/pages/README.md` has the full rules.
2. If the generator refuses the SVG, fix its styles in a copy. If the figure only works when it moves or responds to clicks, leave it out and explain the idea in text.
3. Look at it in the page and at full screen, in both themes.

### Project brands

Pages use the Odd Humans brand by default. A project with its own brand can add `.oddh/page-theme.css` with its own `--oh-*` token values and build with `--repo <project-root>`. **Project themes** in `generator/pages/README.md` has the rules.

## Grill rounds

Use this section only for a grill round. Write each card with **A question**. A grill round is a decision page whose questions come from a relentless interview of the user's plan, not from a menu you invented.

1. **Map a design tree; ask the whole frontier.** Every decision branches into decisions that hang off it. The frontier is every decision whose prerequisites are already settled. One round = the whole frontier, one card per question; it is as many cards as the frontier has, not a fixed number. A question that depends on another still open in this round belongs to a later round and is listed under **Parked**.
2. **Facts are your job, decisions are the user's.** Same rule as **What not to ask**. If a lookup is still running, ask the rest of the frontier now and park only the questions downstream of it.
3. **Every card has a recommended answer**, first and marked, with the reason in `why`. "It depends" is not a recommendation. If the card is a yes/no question, word it so that "yes" accepts the recommendation. If the card has named options, recommend one and put it first; do not force yes/no wording onto named options.
4. **Challenge the language.** Check terms against `GLOSSARY.md` (root, or the context named in `GLOSSARY-MAP.md`). When a term conflicts with the glossary or is vague or overloaded, make it a card and propose a canonical term ("You say *account*: the Customer or the User?").
5. **Stress-test with scenarios.** Give each hard card one concrete edge case rather than an abstract trade-off.
6. **Cross-reference the code.** When an answer contradicts the code, an ADR or an earlier answer, put it in the first context card with `gap`, and make it the first question.
7. **Done means the frontier is empty**, every branch visited and nothing silently assumed. Say so on the page, then wait for the user to confirm shared understanding before acting on it. Write settled terms after the answers return; see **After the answers**.

## Build and check

1. **Find the generator.**

   ```bash
   GEN=~/.claude/skills/sc-decision-html/generator/tools/build-page.mjs
   ```

   If that file does not exist and this repository is the Scylla checkout, use `skills/sc-decision-html/generator/tools/build-page.mjs` in the repository. If neither file exists, the skill is not installed: stop and tell the user (see **Install the sc-decision-html skill** in the repository README).
2. **Write the JSON** in the page's folder. Use `data.json` for a single page. For a grill round, name it `round-<n>.json` and set `"output": "round-<n>.html"`.
3. **Set `"status_page": null`.** Never leave the field out. The generator default is `../status/index.html`.
4. **Build it:** `node "$GEN" <data.json>`. For a project with its own brand, add `--repo <project-root>`. Fix each refused field in the data. If the generator is wrong, report the bug instead of working around it or editing the page it made.
5. **Open and check it.** The dashboard serves `<DOCS>` itself at `/docs/<PROJ-NAME>/<DECISION-SLUG>/<page>.html`, so open it there (host from `dashboard url`); do not start another server. Never send the file as an attachment. Look at the page, because text checks cannot see a broken layout. On every page: it is not blank, and the links open. On a decision or grill page: every question shows, an option can be chosen and cleared, a typed answer works, and the prompt fills in. Clear your test answers.
6. **Do not reload** a page while the user may be filling it in: the answers are not saved.

## Give the page to the user

Scylla has one handoff path.

1. **Short chat reply.** The page's address, one sentence saying what it settles, and any question that blocks the next step. Do not repeat the page in chat.
2. **When the page waits for the user,** put it on a dashboard card with `--decision <PROJ-NAME>/<DECISION-SLUG>/<page>.html` (or the `decision` field in `card` JSON). Then `dashboard wait` as `sc-dashboard` says. The owner opens the page from the card. **Send answers** sends the page prompt as the card answer.
3. **Paste or copy into chat only when there is no dashboard card** (the skill is not installed, or the session is not a project session). Then the user copies the prompt back.
4. A reading page does not wait for answers. Give the address. Put it on a card only when the session is already waiting on the owner for something else that the page explains.

## After the answers

- When the answers come back, record them where the project keeps decisions.
- **Grill:** update `GLOSSARY.md` for each resolved term (terms only, one or two sentences, `_Avoid_` synonyms, no implementation detail, no spec) and offer an ADR only when the decision is hard to reverse, surprising without context, and a real trade-off. Create files lazily. The next round's settled list links to them. Then run the next round, or stop when the frontier is empty and the user has confirmed shared understanding.
- **Reading page:** there are no answers to record unless the user replied in chat.

## Checklist

### Every page

- [ ] The 10-line / 3-choice rule calls for a page, the user asked for one, or the questions need a page. One short card question stayed on the card.
- [ ] The type and filename match **Choose the page type**.
- [ ] The page is under `<DOCS>/<PROJ-NAME>/<DECISION-SLUG>/`, and the generator made it from JSON without any edits to the page.
- [ ] `"status_page": null` is set. The status-page workflow in the generator README was not followed.
- [ ] Page text follows the language and format rules. Tables are tables, lists are lists, and the user's words are a `quote`.
- [ ] The page says what is not proven.
- [ ] The page was opened from the dashboard and looked at after its last build.

### Reading page

- [ ] The page has context cards and no questions.
- [ ] The chat reply has only the address and what the page explains.

### Decision or grill page

- [ ] Every question needs the user. Facts were looked up, and nothing settled or moved to a later version is asked again.
- [ ] Each card makes sense on its own: terms are explained, the situation comes first, every option uses the same example and is described fairly, and one option is recommended with a reason.
- [ ] The page says what the answers do not approve.
- [ ] Test answers are cleared.
- [ ] A waiting page is on a dashboard card with `--decision`. The chat reply has only the address, what it settles and anything that blocks the next step.

### Grill only

- [ ] The round asks the whole frontier and parks the questions that depend on it.
- [ ] Named-option cards are not forced into yes/no wording.
- [ ] The last round's answers were already saved in `GLOSSARY.md` or an ADR.

### Figures

- [ ] Each figure earns its place, came from a diagram skill and was checked in both themes.

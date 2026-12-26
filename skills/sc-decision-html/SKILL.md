---
name: sc-decision-html
description: Create a local HTML page for a long answer or a decision — a grill round (relentless, dependency-ordered interview with recommended answers, glossary challenges and inline GLOSSARY.md/ADR updates), design review, questionnaire or plan readout where the user reads the context, picks answers, adds notes and copies one prompt back — built with the page generator in this skill's folder. Use whenever an answer would run longer than about 10 lines or contain more than 3 choices or decisions, when a discussion ends with questions the user must answer, or when the user asks for a decision page, questionnaire, grill round or "one of those HTMLs". When the context involves a system, flow, state, schema or physical mechanism, include a diagram if a diagram skill is installed.
---

# Decision pages

A decision page is one local HTML file. It explains the context, asks a few questions, and turns the answers into one prompt to copy back into the chat. Answering on the page is faster and less error-prone than replying to numbered questions.

The generator in `generator/` (a copy of the Odd Humans brand repository's page generator) makes every page from a JSON file. It owns how pages look and work. This skill owns when to make one, where it goes, what it says and how to check it. **Write content, never page HTML, CSS or JavaScript.**

Pages are local files, never Claude artifacts or published pages. They live in the dashboard's decision-docs folder below, not in the project tree, so a dashboard card can open them. Working in a feature worktree doesn't change the path.

## The 10-line / 3-choice rule

Decide the shape before writing the answer:

- An explanation that would run **longer than about 10 lines** becomes a page.
- An answer with **more than 3 choices or decisions** becomes a page.
- Only when both are false does the answer stay in chat.

When a page is the answer, keep the chat reply short: the page's address, one sentence saying what it settles, and any question that blocks the next step. Don't repeat the page in chat.

A long explanation with no decisions, or at most three, is a **reading page** (`"type": "reading"`). Use it for plans, research readouts and comparisons. A page with more than three decisions is a **decision page** (`"type": "decision"`). Use a decision page for fewer when the user asks for one, or when the choices need worked examples.

## Where the page lives

Every new page goes under the decision-docs folder that Scylla serves: `$DASHBOARD_DOCS` if set, else `decision-docs/` beside the dashboard repository (the folder that holds `~/.claude/skills/sc-dashboard/dashboard`, one level up). Below, `<DOCS>` is that folder.

```text
<DOCS>/<PROJ-NAME>/<DECISION-SLUG>/
```

| Page | Path |
| --- | --- |
| A grill round | `<DOCS>/<PROJ-NAME>/<DECISION-SLUG>/round-<n>.html` |
| A one-off design review | `<DOCS>/<PROJ-NAME>/<DECISION-SLUG>/index.html` |
| A long explanation, plan or research readout | `<DOCS>/<PROJ-NAME>/<DECISION-SLUG>/index.html` |
| A page the user will resume later | the same path, with `handoff` |

- `<PROJ-NAME>` is the repository or project name — the directory name at the project root, not a subdirectory and not the skill directory.
- `<DECISION-SLUG>` is a short kebab-case topic folder (`database`, `v2`, `git-menu-bar`).
- Create the directory if it does not exist. Do not fall back to `docs/grill/`, `docs/plans/`, `docs/research/`, or a folder beside the work unless the user explicitly asks.
- Number grill rounds in order inside the slug folder. A single-page decision uses `index.html`; a round series uses `round-<n>.html`.
- The `@` in a chat request is only the file-reference prefix; the filesystem path does not include it.

## Grill rounds

A grill round is a decision page whose questions come from a relentless interview of the user's plan, not from a menu you invented. The rules:

1. **Map a design tree; ask the whole frontier.** Every decision branches into decisions that hang off it. The frontier is every decision whose prerequisites are already settled. One round = the whole frontier, one card per question; it is as many cards as the frontier has, not a fixed number. A question that depends on another still open in this round belongs to a later round and is listed under **Parked**.
2. **Facts are your job, decisions are the user's.** Find facts in code, ADRs, `GLOSSARY.md`, earlier rounds or the web; for anything bigger than a lookup, dispatch a sub-agent with a fresh context and don't block on it: ask the rest of the frontier now and park only the questions downstream of it. Never ask the user for something you could look up.
3. **Every card has a recommended answer**, first and marked, with the reason in `why`. Word each question so that "yes" accepts the recommendation. "It depends" is not a recommendation.
4. **Challenge the language.** Check terms against `GLOSSARY.md` (root, or the context named in `GLOSSARY-MAP.md`). When a term conflicts with the glossary or is vague or overloaded, make it a card and propose a canonical term ("You say *account*: the Customer or the User?").
5. **Stress-test with scenarios.** Give each hard card one concrete edge case rather than an abstract trade-off.
6. **Cross-reference the code.** When an answer contradicts the code, an ADR or an earlier answer, put it in the first context card with `gap`, and make it the first question.
7. **Write down what is settled, the moment it is settled.** When the user pastes answers back and before the next round: update `GLOSSARY.md` for each resolved term (terms only, one or two sentences, `_Avoid_` synonyms, no implementation detail, no spec) and offer an ADR only when the decision is hard to reverse, surprising without context, and a real trade-off. Create files lazily. Next round's Already settled links to them.
8. **Done means the frontier is empty**, every branch visited and nothing silently assumed. Say so on the page, then wait for the user to confirm shared understanding before acting on it.

## Build the page

1. **Gather the facts.** Read the code, records, issues and earlier answers. Remove every question they already settle, and every question about work the user has moved to a later version. Done when each question left is one only the user can answer.
2. **Find the generator and read its format.** Before the first build, read all of `generator/pages/README.md` in this skill's folder. It's the only reference for fields and markup.

   ```bash
   GEN=~/.claude/skills/sc-decision-html/generator/tools/build-page.mjs
   ```

   If the file doesn't exist, the skill isn't installed: stop and tell the user (see the dashboard README).
3. **Write `data.json`** in the page's folder. For a grill round, name it `round-<n>.json` and set `"output": "round-<n>.html"`.
4. **Set `"status_page": null`.** Scylla shows where work stands, so no status page is kept. The generator's default is `../status/index.html`, so always write the `null`; never leave the field out.
5. **Build it:** `node "$GEN" <data.json>`. For a project with its own brand, add `--repo <project-root>`. Fix each refused field in the data. If the generator is wrong, report the bug instead of working around it or editing the page it made.
6. **Open and check it.** The dashboard serves `<DOCS>` itself at `/docs/<PROJ-NAME>/<DECISION-SLUG>/<page>.html`, so open it there (host from `dashboard url`); don't start another server. Never send the file as an attachment. Look at the page, because text checks can't see a broken layout: it isn't blank, every question shows, the links open, an option can be chosen and cleared, a typed answer works, and the prompt fills in. Clear your test answers. If the page waits for the user, put it on a dashboard card with `--decision <PROJ-NAME>/<DECISION-SLUG>/<page>.html`.
7. **Give the user the address.** When the answers come back, record them where the project keeps decisions. Don't reload a page while the user may be filling it in: the answers aren't saved.

## What goes on the page

- **`summary` and `stops`:** what's being decided, what the answers unblock, and what they don't approve.
- **`context`:** what's true, what's proven and what isn't. Mark problems with `gap`. Keep each card easy to skim.
- **`settled` and `parked`:** earlier decisions the page doesn't reopen, with links, and questions that wait for these answers.
- **`prompt`:** put the topic and date in the title. The closing line says what to do with the answers, and what they don't approve.
- **Format for reading, not for chat.** Use the markup in `pages/README.md` ("Blocks"):
  - Write rows and columns as a table, never as a list of bold labels or as columns lined up in `code`. Use `---:` for a column of numbers.
  - Write steps or items as a list (`- ` or `1. `), and don't number them by hand in bold.
  - Put the user's own words in the card's `quote`, line by line. Use `code` only for code or commands.
  - Keep paragraphs short, about three sentences, and start a list item with its point in bold only when the list is long.
  - If `pages/README.md` has no "Blocks" rule, the generator's checkout is older: keep to `list` and `code`, and tell the user.
- **`handoff`:** add it when a later session will continue the work. Say what has changed so far ("No change applied yet" when that's true). Use `phased` for a plan in phases.

### A question

**Write for a reader who hasn't read the sources.** The user decides from this page alone, without opening a record, a spec, a report or the code.

- **Write only in Simplified Technical English (ASD-STE100).** This applies to all text on the page: titles, cards, options, `why`, `value`, captions and `words`. Use only approved words, and give each word one meaning. Keep sentences short: 20 words maximum in an instruction, 25 words maximum in a description. Put one instruction in each sentence. Use the active voice, and use the imperative for instructions. Do not leave out articles ("the", "a"). Keep technical names (products, commands, files, fields) as they are.
- **Start with the situation.** In one or two sentences a newcomer can follow, say what the thing is and what problem it solves. Then name the choice.
- **Explain every term.** On each card, explain every project word, acronym, issue code, product name or unusual number the first time it appears, even if another card explained it. "The gateway (our own service that every model call goes through)", not "the gateway". List these in `words`.
- **Use one example for every option,** with the same people and numbers. Tell it step by step ("The Operator starts a run…"). Name people by their role (Viewer, Operator, Reviewer, Builder, Manager), never by a person's name. Two people with the same role are Manager A and Manager B, and so on.
- **Be fair to every option.** Describe what each one gives, costs and can go wrong, in the same tone and at about the same length. If an option looks obviously bad, remove it or describe it honestly.
- **Say what a "yes" changes for the user:** what they will see, wait for, pay or have to do.
- **Recommend one option, and put it first.** In `why`, give the reason and say when another option would be better. "It depends" isn't a recommendation.
- **Make each `value` a complete answer,** because that text goes into the prompt: "Defer to v3. The company role is the only role in v2."
- **Use `simple` only when there's nothing to walk through,** such as "May I run this one read-only command?".

Choose technical details yourself. Ask only when the answer changes what people see, costs money, risks data or security, or contradicts something the user has said.

## Figures

Add a figure only when it shows something the words can't. Put it in the context card it supports. Its caption says what to take from it, and the text must still make sense without it. Plans, priorities, policies and wording don't need one.

Make it with a diagram skill if one is installed (for example `archify` or `anatomy`), never by hand.

1. Save it as one SVG file beside `data.json`. Generated pages show figures as **static images**. The file must include all its styles and variables and a `font-family`, be drawn for a light background, and keep its `viewBox` and accessible name. "Figures" in `generator/pages/README.md` has the full rules.
2. If the generator refuses the SVG, fix its styles in a copy. If the figure only works when it moves or responds to clicks, leave it out and explain the idea in text.
3. Look at it in the page and at full screen, in both themes.

## Project brands

Pages use the Odd Humans brand by default. A project with its own brand can add `.oddh/page-theme.css` with its own `--oh-*` token values and build with `--repo <project-root>`; "Project themes" in `generator/pages/README.md` has the rules.

## Checklist

- [ ] The 10-line / 3-choice rule calls for a page, or the user asked for one. The chat reply has only its address, what it settles and anything that blocks the next step.
- [ ] The page is under `<DOCS>/<PROJ-NAME>/<DECISION-SLUG>/`, and the generator made it from JSON without any edits to the page.
- [ ] Every question needs the user. Facts were looked up, and nothing settled or moved to a later version is asked again.
- [ ] A grill round asks the whole frontier and parks the questions that depend on it. The last round's answers were already saved in `GLOSSARY.md` or an ADR.
- [ ] Tables are tables, lists are lists, and the user's words are a `quote`. Nothing is drawn with spaces in `code` or numbered by hand.
- [ ] Each card makes sense on its own: terms are explained, the situation comes first, every option uses the same example and is described fairly, and one option is recommended with a reason.
- [ ] The page says what isn't proven, and what the answers don't approve.
- [ ] Each figure earns its place, came from a diagram skill and was checked in both themes.
- [ ] The page was opened from the dashboard and looked at after its last build, and has no test answers left.

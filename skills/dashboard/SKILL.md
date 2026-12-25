---
name: dashboard
description: Put a session's status or question on the owner's Scylla Cave dashboard and get the answer back. Use when work waits on the owner (a decision, an approval, a command only they can run, a review), when a session starts, changes status or finishes project work, when a step of the agentic flow starts or ends, when the merge order changes, or when asked to make, update or check a dashboard card.
---

# Scylla Cave

The owner reads one card per Claude or Codex session on a live web page and answers there; the answer reaches the session through `dashboard wait`. Project work only: personal tools get no card.

The command is `dashboard` in this skill's folder (`~/.claude/skills/dashboard/dashboard` for Claude, `~/.codex/skills/dashboard/dashboard` for Codex), a link to the `dashboard` script at the root of the dashboard repository (system Python, nothing to install). Call it by that full path, or by the script's own full path in the repository. Its `--help` is the full reference for flags; `card-example.json` at the repository root shows every JSON field.

## Steps

1. **Pick the session name** once: lower-case letters, digits and hyphens, at most 40, usually the issue code and a word (`abc-616-apply`). Every later call uses the same name, and this session writes only its own card.
2. **Write the card.**
   - Working or done: `dashboard set <name> --title "ABC-123: ..." --status working|done --issue ABC-123`, plus `--link "Label=https://..."` for each PR or page.
   - Waiting on the owner, one question: `set` with `--status waiting --about --needs`, two or more `--option "ANSWER :: WHAT IT MEANS"`, `--recommend N` and `--why`, and per option `--work`, `--impact`, `--aws-cost`, `--pro`, `--con`, `--use-when`.
   - Waiting, two or more questions or a long explanation: write the card as JSON and run `dashboard card <name> FILE`.
   - Commands the owner must run: `--command` once per command, in order, starting with `cd` into the right worktree. Each gets its own copy button.
   - Done when the command prints `card saved: <name> (...)`. A refusal names the missing or bad field; fix that field and run it again.
3. **Listen**, for a waiting card only: run `dashboard wait <name>` as a background command in the same turn. Codex has no background commands: run it in the foreground and keep reading it until it exits. Done when the page shows the card as listening (it says "Not listening" otherwise). When it exits, its output is the owner's answer; if it says the owner already replied outside the dashboard, read the owner's latest message in this conversation and take that as the answer: act on it, then `set` the card to `working`, or rewrite it as waiting for the next thing.
4. **Finish**: `set` the card to `done` with the PR links when the work is finished.

## Record the flow

The Flow page shows how long each step of an issue takes and how often it runs. Project issues only.

- **Start each step** when it begins: `dashboard step ABC-123 spec start`. Starting the next step ends the one before it, so one command per step is enough. End the last one with `done`, and end a step that found problems with `failed`. Use `skipped` when the task's size leaves a step out. Several issues in one step: `ABC-123,ABC-124`. Send it in the same command as the step's own work, so it costs no extra turn.
- **Repeat the step's name** when it runs again. The command numbers the runs.
- **Say more when it helps:** `--size simple|medium|complex` with the `size` step, `--pr 172` once there is a pull request, and `--note` with a few words and no secrets.
- **Ready to merge:** run `dashboard step ABC-123 queue start --pr 172` when the branch is frozen and its checks pass, also for a draft. The merge ends it.
- **Merge order:** `dashboard queue 172 164` puts those first, and `--priority 172=high` sets a priority. High merges before normal, and normal before low, whatever the order. `--priority 172=parked` takes one that waits on purpose out of the queue, into the Parked list; `172=normal` puts it back. `dashboard queue` prints the queue. The orchestrator sets both; the owner only reads them on the page.
- **Always record these**, because nothing else can time them: `request`, `size`, `shape`, `spec`, `branch`, `tests`, `checks`, `verify` and `close`. Also record `code`, `fix`, `review`, `browser` and `docs` when the session does them itself.
- **Don't record** a step that a Claude subagent does: its log gives the time. In Codex, record a spawned agent's step yourself with `dashboard step`; its time is not read from Codex's logs. The subagent's description must name the issue, as in `Build ABC-123 ...`, `Fix the ABC-123 review findings` or `Review ABC-123 ...`. Don't record what GitLab shows either: drafts, pipelines, CodeRabbit, rebases, merges and releases.

`dashboard step --help` lists the steps. A refused record never stops the work: fix the command, or go on without it.

## Rules the command can't check

- The title starts with the issue code (`ABC-461: ...`) when the work has one; use the closest parent issue when the work has none.
- The card explains itself. The owner decides from the card alone: the situation in plain words, every term explained, people named by role (Viewer, Operator, Reviewer, Builder, Manager).
- Every option gives the work (agent hours, files touched), the impact on what is built, the AWS cost per month and one-off (0 when none), pros, cons and when it helps; one option is recommended, with the reason.
- `set` replaces the whole card, so send every field each time.
- Text holds `code`, **bold**, [links](https://...), `- ` lists, `> ` quotes, tables and ``` fences (shown as code with a copy button).
- Text with quotes, `$` or backticks goes through `set --stdin` (one flag per line, nothing expanded), or through a JSON file.
- No secrets on a card: no keys, tokens or passwords.

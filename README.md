<img src="public/brand/header.png" alt="Scylla" width="480">

Scylla is a live dashboard for your Claude Code and Codex sessions. See what every session is doing, answer the ones that need you, and watch what they use, on one page you can open from your computer or phone.

- **Answer from the page.** Each session keeps a card with its status. When it needs you (a decision, an approval, a command only you can run), the card shows the question and its options. Your answer goes straight back to the waiting session.
- **Live metrics.** Graphs show CPU, memory, disk and network, with the sessions using the most of each. Cards show whether a session is running or idle, and its agents and pull requests. The Metrics page adds the merge queue and how long each issue's steps take.
- **Your own widgets and buttons.** Reorder, resize or remove the widgets on the page. Add your own [widgets](widgets/README.md) and [header buttons](menu/README.md) as small React components: share them in git, or keep them in a personal folder that git ignores.
- **Claude Code and Codex.** Sessions from both use the same board, the same command and the same skill.

Scylla runs on your own computer, and your cards and answers stay there. The live graphs need macOS.

It has three parts:

- **The website**: a Next.js app (`app/`, `lib/`) run by `server.mjs`.
- **The `dashboard` CLI**: a Python script at the repository root that sessions use to write cards and wait for answers.
- **The skill** in [`skills/sc-dashboard/`](skills/sc-dashboard/SKILL.md): teaches Claude and Codex when and how to use the CLI.

`data/` holds your key, the cards and the answers. It is created on first use and never committed.

## Install

```sh
git clone https://github.com/garrefa/scylla.git
cd scylla
./install.sh
```

It checks Node.js 24+ and Python 3, builds the app, links the skills into Claude Code (`~/.claude/skills`) and Codex (`~/.codex/skills`, and lets Codex's sandbox write `data/`), prints the prompt to send your open sessions, starts the server on `127.0.0.1:8792` and opens the dashboard. Keep that window open; Ctrl+C stops the server. Run it again after a `git pull`: it changes only what is missing. `./install.sh --no-start` sets up without starting. `DASHBOARD_BIND`, `DASHBOARD_PORT`, `DASHBOARD_DATA` and `DASHBOARD_DOCS` work as below.

The steps below do the same by hand.

## Set it up, step by step

### 1. Check the prerequisites

- macOS (other systems are untested; set `DASHBOARD_BIND` there, see step 4)
- Node.js 24 or newer, with npm: `node -v`
- Python 3 (the system one is fine): `python3 -V`
- Git, and Claude Code or Codex

### 2. Clone the repository

```sh
git clone https://github.com/garrefa/scylla.git
cd scylla
```

Every command below runs from this folder.

### 3. Install and build

```sh
npm install
npm run build
```

The server runs the built app, so build again after every `git pull`.

### 4. Start Scylla

```sh
DASHBOARD_BIND=127.0.0.1 ./start.sh
```

It prints `listening http://127.0.0.1:8792/#k=...` and keeps running; leave it open in its own terminal (Ctrl+C stops it). Open that address in your browser: the part after `#k=` is your key, created in `data/.key` (only you can read it) on the first start.

- `DASHBOARD_BIND` lists the addresses to listen on, comma-separated. `127.0.0.1` means this computer only. To open the page from your phone or another computer, add that network address too, for example `DASHBOARD_BIND=127.0.0.1,192.168.1.20`. The server refuses `0.0.0.0`.
- `DASHBOARD_PORT` changes the port (default `8792`).
- Without `DASHBOARD_BIND`, `start.sh` serves on the Wi-Fi (`en0`) address, plus the Tailscale address when Tailscale is installed (it's optional), and waits until they exist. That is the setup for running it at login, below.

### 5. Open the page with your key

Open the address the server printed. To print it again later (for example when the server runs at login), run this in the same folder:

```sh
DASHBOARD_BIND=127.0.0.1 ./dashboard url
```

It prints one address per host, like `http://127.0.0.1:8792/#k=...`. To make a new key, delete `data/.key` and run it again; the old key stops working at once.

The page keeps the key in the browser and removes it from the address bar, so you need the full address only once per browser and address. Use the same `DASHBOARD_BIND` and `DASHBOARD_PORT` as the server, so the addresses match.

### 6. Install the skill

The skill teaches every Claude Code session to post its status and questions here. Link it into your Claude skills folder:

```sh
mkdir -p ~/.claude/skills
ln -s "$PWD/skills/sc-dashboard" ~/.claude/skills/sc-dashboard
```

Keep it a link, not a copy: the skill folder holds a link to the CLI, so sessions can run `~/.claude/skills/sc-dashboard/dashboard`, and a `git pull` updates the skill too. Check it:

```sh
~/.claude/skills/sc-dashboard/dashboard --help
```

New Claude Code sessions load the skill. Sessions that are already open don't, so send this prompt to one Claude session to tell all the others:

```text
Send a message to every other active Claude session (not archived) telling it: "The sc-dashboard skill is now installed at ~/.claude/skills/sc-dashboard. Read ~/.claude/skills/sc-dashboard/SKILL.md now and follow it from here on: keep your card on the dashboard current with `~/.claude/skills/sc-dashboard/dashboard`, and put anything that waits on me on a card." Then tell me which sessions you messaged and which you could not reach.
```

For Codex, link the same folder into Codex's skills folder; new Codex threads load it:

```sh
mkdir -p ~/.codex/skills
ln -s "$PWD/skills/sc-dashboard" ~/.codex/skills/sc-dashboard
```

Codex's sandbox lets a session write only inside its own workspace, so `dashboard set` and `wait` fail there with "Operation not permitted". Let it write the dashboard's `data/` folder (or your `DASHBOARD_DATA`) in `~/.codex/config.toml`, with the full path:

```toml
[sandbox_workspace_write]
writable_roots = ["/path/to/scylla/data"]
```

### 7. Install the sc-decision-html skill (optional)

Decision pages let Claude ask you several questions on one page that a card opens (see [Decision pages](#decision-pages)). The skill brings its own page generator, so it needs only Node:

```sh
ln -s "$PWD/skills/sc-decision-html" ~/.claude/skills/sc-decision-html
mkdir -p ../decision-docs   # where pages go, beside this repository (or set DASHBOARD_DOCS)
```

### 8. Try it

```sh
~/.claude/skills/sc-dashboard/dashboard set test-card --title "Test card" --status working
~/.claude/skills/sc-dashboard/dashboard list
```

The card shows on the page at once. It is in Working, so it can't be dismissed; remove it with `rm data/cards/test-card.json`.

## Using it from Claude

You don't run the CLI yourself; sessions do. With the skill installed, ask Claude in any session, for example:

- "Put this on the dashboard when you need me."
- "Ask me on the dashboard which option to take, and wait for my answer."
- "Mark the dashboard card done with the PR link."

The session then:

1. writes its card with `dashboard set` (or `dashboard card FILE` for several questions),
2. runs `dashboard wait <session>` in the background, so the card shows "listening",
3. gets your answer when you press Send on the page, and carries on.

On the page, cards start collapsed; click one to read it and answer. The [skill](skills/sc-dashboard/SKILL.md) has the rules sessions follow, and `dashboard --help` has every flag.

## Widgets

The boxes in the top row of the Cards page come from two folders, and the page shows both: `widgets/public/` (in git, shared with everyone) first, then `widgets/personal/` (gitignored, yours only). A fresh clone has the CPU, memory, disk and network graphs.

1. Put a widget in one of the two folders and list it in that folder's index: `widgets/public/index.ts`, or `widgets/personal/index.tsx` (create it the first time). Types are in `widgets/types.ts`; `widgets/public/example.tsx` is a small example.
2. Each widget gets `{ apiKey, workspace, cards }`: this browser's dashboard key (`""` when it has none), the selected workspace chip (`"all"` for every workspace) and every card on the board. It returns one `<div className="stat">` box (value in `<b>`, label in `<span>`) or `null`, and fetches its own data.
3. The page checks for `widgets/personal/index.tsx` at build time, so after creating or deleting it run `npm run build` and restart the dashboard.

[`widgets/README.md`](widgets/README.md) has the details.

### Session names

The usage widgets name each session from the Claude desktop app's session files in `~/Library/Application Support/Claude/claude-code-sessions/` (set `DASHBOARD_CLAUDE_SESSIONS` to point elsewhere) and Codex's `threads` table in `~/.codex/state_<n>.sqlite`, read only (set `DASHBOARD_CODEX_STATE` to point elsewhere).

## Run it at login (optional, macOS)

launchd can start `start.sh` at login and restart it when it stops. Without `DASHBOARD_BIND`, `start.sh` serves on the `en0` address, plus the Tailscale one when Tailscale is installed, and exits until they are up, so launchd retries; when an address changes, the server exits and launchd restarts it on the new one. To serve elsewhere, add an `EnvironmentVariables` dict with `DASHBOARD_BIND` to the plist.

Save this as `~/Library/LaunchAgents/dev.alexmrg.dashboard.plist`, with `/path/to/dashboard` replaced by your clone's full path:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>dev.alexmrg.dashboard</string>
  <key>ProgramArguments</key><array><string>/path/to/dashboard/start.sh</string></array>
  <key>WorkingDirectory</key><string>/path/to/dashboard</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>15</integer>
  <key>StandardOutPath</key><string>/path/to/dashboard/data/server.log</string>
  <key>StandardErrorPath</key><string>/path/to/dashboard/data/server.log</string>
</dict>
</plist>
```

```sh
mkdir -p data
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/dev.alexmrg.dashboard.plist
launchctl kickstart -k gui/$(id -u)/dev.alexmrg.dashboard   # restart after a build
launchctl bootout gui/$(id -u)/dev.alexmrg.dashboard        # stop and unload
```

launchd's `PATH` has no `node`. `start.sh` then takes the newest Node under `~/.nvm`; set `DASHBOARD_NODE` to a Node binary's full path to choose another.

## Settings

| Variable | Used by | Default |
| --- | --- | --- |
| `DASHBOARD_BIND` | server, `start.sh`, `dashboard url` | the `en0` address, plus Tailscale's when installed (`start.sh` only; `server.mjs` needs it) |
| `DASHBOARD_PORT` | server, CLI | `8792` |
| `DASHBOARD_DATA` | server, CLI | `data/` in the repository |
| `DASHBOARD_DOCS` | server, CLI | `../decision-docs` beside the repository |
| `DASHBOARD_NODE` | `start.sh` | `node` on `PATH`, else the newest under `~/.nvm` |

## The `dashboard` CLI

Run it by full path (`~/.claude/skills/sc-dashboard/dashboard`, or `./dashboard` here). It needs only Python 3.

```sh
# waiting, one question: the card explains itself
dashboard set abc-412-build --title "ABC-412: Drop the unused columns" --status waiting --issue ABC-412 \
  --about "The runs table still has three columns nothing reads. Dropping them needs a migration that locks the table for about 2 seconds." \
  --needs "Ship the migration in one PR or two?" \
  --option "One PR :: Code and migration land together; one review, one deploy." \
  --option "Two PRs :: Code first, migration a day later; safer rollback, two reviews." \
  --recommend 1 --why "The columns are already unused, so there is nothing to roll back to."
# waiting, two or more questions, or a long explanation: one JSON file (card-example.json shows the format)
dashboard card abc-415-screen card.json
dashboard set <session> --title "..." --status working|done [--link "Label=url"]... [--sub "name:status:note"]...
dashboard wait <session>   # run in the background; exits with your answer
dashboard step ABC-412 code start   # the Metrics page: one step of the agentic flow; end it with done, failed or skipped
dashboard queue 172 164    # the merge order, first to merge first
dashboard queue --priority 172=parked   # out of the queue, in the list below it; 172=normal puts it back
dashboard list             # every card
dashboard url              # the page addresses with your key; open one once per address and device
```

- **A card explains itself.** A waiting card needs `--about` (what it is about and why it needs a decision), `--needs` (the one question), then two or more `--option "ANSWER :: WHAT IT MEANS"` with `--recommend N` (1-based) and `--why`. For two or more questions, send JSON with `dashboard card`, or pass `--decision PAGE` (see Decision pages below). `set` refuses a waiting card that misses any of this.
- `<session>`: lower-case letters, digits and hyphens, at most 40. Use the same name for the whole session. Each session writes only its own card.
- `--status`: `waiting` (needs you), `working` or `done`.
- `--workspace`: a tag the page filters by. The default is the main repository's folder name (a worktree gets its repository's name), or the current folder's name outside a repository. A folder path becomes its repository's name.
- `--link`: a full `https://` address, or a path on the decision-docs server (port 8790), such as `../abc-412-drop-columns/index.html`.
- After a waiting `set`, run `dashboard wait <session>` as a background command (in Codex, in the foreground: it has no background commands). It checks every second, marks the card "listening", and marks it "answer received" when it hands over the answer. A waiting card without it shows "not listening".
- An answered card moves from Needs you to Working at once. If the session doesn't pick the answer up within 15 seconds, the card says so and links "open it in Claude" (or Codex).
- `set` records which Claude app session or Codex thread wrote the card (from `CODEX_THREAD_ID`, else `CLAUDE_CODE_HOST_SESSION_ID`), so the page names the session and links "Open in Claude" or "Open in Codex" (`codex://threads/<id>`).
- `--sub`: a subagent or background job as `name:status:note`.
- `set` replaces the whole card. It also clears "Answer sent".
- No secrets on a card.

## How it works

- `data/cards/<session>.json`: one card per session. `data/answers/<session>.txt`: an answer that waits for `dashboard wait`. Answers already read go to `data/answers/done/`. `data/.key` (mode 600) holds your key. `data/` is never served.
- `server.mjs` is a single process that listens on each address in `DASHBOARD_BIND`, so live updates are shared. `/api/events` sends every card when the page connects, and again each time a card file changes. `POST /api/answer/<session>` needs the `X-Dashboard-Key` header and a card for that session, and accepts at most 64 KB.
- The page reads the key from `#k=...` in its address, keeps it in the browser and removes it from the address bar. `?workspace=<name>` opens it filtered to one workspace.
- **Dismiss:** **Dismiss** in Done's header, held for 1.5 seconds, dismisses every card in the column (needs the key); cards in Done have no Dismiss of their own. It moves each card file to `data/dismissed/`; nothing is deleted, and the card comes back if its session runs `dashboard set` again. A waiting card you answered elsewhere has Dismiss beside Send answer: it tells the session to read your latest message in its conversation instead.
- **Archived sessions:** when the server starts and every 10 minutes after, cards whose Claude session is archived move to `data/dismissed/` too, whatever their status, waiting included. Each move is in the server log. A card written outside the desktop app, or by a Codex thread, has no record to check, so it stays.
- **Done count:** the counter beside Done is finished tasks since the last reset, dismissed ones included, kept in `data/done-since`; `POST /api/done` with the key resets it. **Dismiss** in the header, held for 1.5 seconds, dismisses every card in the column (key needed; hidden when the column is empty).
- **Usage widgets:** with the key, the top row starts with four shared boxes: CPU, memory, disk and network, each a small graph with the 5 Claude or Codex sessions using the most of it, over the last 3 minutes. Click a session to open its card, with all its processes; a session without a card opens in its app. macOS only.
- **Header buttons:** every button in the header menu is a numbered folder in `menu/public/` (shared) or the gitignored `menu/personal/`; the number sets the order (see `menu/README.md`).
- **Editable widget grid:** with the key, **Edit widgets** lets you reorder (buttons or drag), widen or narrow, remove and bring back the widgets in the top row. The layout is saved on the server, so every device shows the same row.
- **Card window and process view:** a click opens a card in a window that almost fills the page. With the key, an open Working card also lists what its session runs now: each process with CPU, memory, disk and network, refreshed every 2 seconds. macOS only.
- **Notifications:** a panel on the right of the Metrics page lists each card that needs you, newest first. Collapsed, it is a bell with the count in the top bar.
- **Metrics page:** `/metrics` shows the merge queue, each issue's timeline, averages for a period and blocked tool calls. Its history is in `data/flow.db` (SQLite). Section 12b of [REBUILD.md](REBUILD.md) has its sources and rules.
- **Issue link:** the issue tag on a card links to the card's own link for that issue, or else to the Linear issue (the workspace is set in `app/page.tsx`).
- **Release tags and stuck alert** (need the `glab` CLI signed in; without it they show nothing): every GitLab merge request link on a card reads `PR#<number>` and shows `open`, `closed`, `unreleased` or `released`, and a card in Done with a merged, unreleased merge request gets an "Unreleased" tag. Released means the merged commit is in the newest successful pipeline named `release` on the target branch; projects without one show no release tag. A card shows a warning when an open merge request it links has a failed pipeline or a merge conflict, or when it says `working` and its session has done nothing for more than 15 minutes. `/api/releases` returns both, with GitLab answers cached for 2 to 3 minutes.
- **Session state on each card**: a card that names its session shows a pulsing green dot while it or anything it started works and a static blue one when all are idle, how many of the sessions and subagents it started are still active, and its PRs as open of total, such as `2/5 PRs` (pushed from it or linked on the card; drafts count as open, an unknown state doesn't). Checked every minute.

### On the page

- Cards start collapsed; only you open them. An open card closes again when it moves to another column or its session rewrites it.
- Text on an open card can be selected and copied, including titles and options; releasing the mouse after a selection doesn't close the card or pick an option.
- ```` ``` ```` fences show as code blocks with a Copy button. A pressed Copy stays green with "Copied" until you reload the page.
- Once you answer, a card moves to Working and shows only its summary.
- If the workspace chip you last picked has no cards left, the page shows all.

### Decision pages

A waiting card can link a decision page: an `.html` file inside `../decision-docs` (or `DASHBOARD_DOCS`), built by the page generator in [`skills/sc-decision-html/generator`](skills/sc-decision-html/generator) (a copy of the Odd Humans brand repository's generator; the `sc-decision-html` skill tells Claude how to use it), which sets `data-page-type` and a strict CSP (`default-src 'none';`, no `unsafe`, `*` or remote source). Pass it with `set --decision PAGE` or a `decision` field in `card` JSON. The card shows **Open the decision page**, which opens it full-screen; **Send answers** sends the page's prompt as your answer, and refuses when no question has an answer; closing the window asks first when the page has answers, because the page doesn't save them. The dashboard serves these pages itself at `/docs/<path>` (`lib/docs.ts`), with the real path checked so symlinks can't point outside, and sends them with `X-Frame-Options: SAMEORIGIN`.

## Development

```sh
npm test    # CLI selftest, next build, end-to-end tests
```

[REBUILD.md](REBUILD.md) describes the whole dashboard in enough detail to build it again.

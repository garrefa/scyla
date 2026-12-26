#!/bin/bash
# Sets Scylla up from this folder: checks the tools, builds the app, links the skills into Claude Code and Codex,
# prints the prompt that tells open sessions about it, then starts the server and opens the dashboard.
#   ./install.sh             set up, start and open
#   ./install.sh --no-start  set up only
# Respects DASHBOARD_BIND (default 127.0.0.1), DASHBOARD_PORT (8792), DASHBOARD_DATA and DASHBOARD_DOCS.
set -eu
cd "$(dirname "$0")"
ROOT=$PWD
START=1
for a in "$@"; do
  case $a in
    --no-start) START=0 ;;
    -h | --help) sed -n 2,6p "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $a (try --help)" >&2; exit 2 ;;
  esac
done

if [ -t 1 ]; then B=$'\e[1m' DIM=$'\e[2m' OK=$'\e[32m' BAD=$'\e[31m' UV=$'\e[35m' R=$'\e[0m'; else B= DIM= OK= BAD= UV= R=; fi
step() { printf '\n%s%s%s\n' "$B$UV" "$1" "$R"; }
ok() { printf '  %s✓%s %s\n' "$OK" "$R" "$1"; }
note() { printf '  %s%s%s\n' "$DIM" "$1" "$R"; }
die() { printf '  %s✗%s %s\n' "$BAD" "$R" "$1" >&2; exit 1; }

export DASHBOARD_BIND=${DASHBOARD_BIND:-127.0.0.1} DASHBOARD_PORT=${DASHBOARD_PORT:-8792}
DATA=${DASHBOARD_DATA:-$ROOT/data}
DOCS=${DASHBOARD_DOCS:-$(dirname "$ROOT")/decision-docs}

printf '%sScylla%s: a live dashboard for your Claude Code and Codex sessions\n' "$B" "$R"

step "1. Tools"
command -v node >/dev/null || die "Node.js not found. Install Node.js 24 or newer (https://nodejs.org), then run this again."
major=$(node -p 'process.versions.node.split(".")[0]')
[ "$major" -ge 24 ] || die "Node.js $(node -v) is too old. Install Node.js 24 or newer, then run this again."
ok "Node.js $(node -v)"
command -v npm >/dev/null || die "npm not found. It comes with Node.js; reinstall Node.js."
command -v python3 >/dev/null || die "Python 3 not found. On macOS, run: xcode-select --install"
ok "$(python3 -V)"
[ "$(uname)" = Darwin ] || note "Not macOS: the dashboard works, but the live usage graphs need macOS."

step "2. Build"
if [ "${SCYLLA_SKIP_BUILD:-}" = 1 ]; then
  note "Skipped (SCYLLA_SKIP_BUILD=1)." # for the tests
else
  npm install --no-audit --no-fund --loglevel=error
  ok "Packages installed"
  npm run build --silent >/dev/null 2>"$ROOT/.build.log" || { cat "$ROOT/.build.log" >&2; die "The build failed (above)."; }
  rm -f "$ROOT/.build.log"
  ok "App built"
fi
mkdir -p "$DATA" "$DOCS"
ok "Data in $DATA"

# Links a skill folder into a skills folder. A link keeps the skill current after a git pull; a real folder is left alone.
link() {
  local src=$ROOT/skills/$1 dst=$2/$1
  mkdir -p "$2"
  if [ -L "$dst" ] || [ ! -e "$dst" ]; then
    ln -sfn "$src" "$dst"
    ok "$1 → ${dst/#$HOME/~}"
  else
    note "$dst is a folder, not a link; left as it is. Remove it and run this again to use this copy."
  fi
}

step "3. Skills"
CLAUDE=0 CODEX=0
if command -v claude >/dev/null || [ -d "$HOME/.claude" ]; then
  CLAUDE=1
  link sc-dashboard "$HOME/.claude/skills"
  link sc-decision-html "$HOME/.claude/skills"
fi
if command -v codex >/dev/null || [ -d "$HOME/.codex" ]; then
  CODEX=1
  link sc-dashboard "$HOME/.codex/skills"
  # Codex's sandbox writes only in its workspace; the dashboard's data folder must be a writable root.
  cfg=$HOME/.codex/config.toml
  if [ -f "$cfg" ] && grep -qF "\"$DATA\"" "$cfg"; then
    ok "Codex may write $DATA"
  elif [ -f "$cfg" ] && grep -q '^\[sandbox_workspace_write\]' "$cfg"; then
    note "Add \"$DATA\" to writable_roots under [sandbox_workspace_write] in ~/.codex/config.toml, so Codex can write cards."
  else
    printf '\n[sandbox_workspace_write]\nwritable_roots = ["%s"]\n' "$DATA" >>"$cfg"
    ok "Codex may write $DATA (added to ~/.codex/config.toml)"
  fi
fi
[ $CLAUDE = 1 ] || [ $CODEX = 1 ] || note "Neither Claude Code nor Codex found. Install one, then run this again to link the skills."

step "4. Tell your sessions"
note "New sessions load the skill on their own. For sessions that are already open:"
if [ $CLAUDE = 1 ]; then
  printf '\n  %sSend this to one Claude session:%s\n\n' "$B" "$R"
  cat <<'P' | sed 's/^/    /'
Send a message to every other active Claude session (not archived) telling it: "The sc-dashboard skill is now installed at ~/.claude/skills/sc-dashboard. Read ~/.claude/skills/sc-dashboard/SKILL.md now and follow it from here on: keep your card on the dashboard current with `~/.claude/skills/sc-dashboard/dashboard`, and put anything that waits on me on a card." Then tell me which sessions you messaged and which you could not reach.
P
fi
if [ $CODEX = 1 ]; then
  printf '\n  %sSend this to each open Codex thread:%s\n\n' "$B" "$R"
  cat <<'P' | sed 's/^/    /'
Read ~/.codex/skills/sc-dashboard/SKILL.md now and follow it from here on: keep your card on the dashboard current with `~/.codex/skills/sc-dashboard/dashboard`, and put anything that waits on me on a card.
P
fi

[ $START = 1 ] || { step "Done"; note "Start it with: DASHBOARD_BIND=$DASHBOARD_BIND ./start.sh, then open the address it prints."; exit 0; }

step "5. Start"
host=${DASHBOARD_BIND%%,*}
base="http://$([[ $host == *:* ]] && echo "[$host]" || echo "$host"):$DASHBOARD_PORT"
url=$(./dashboard url | head -1)
up() { curl -s -o /dev/null --max-time 2 "$base/api/cards"; }
if up; then
  ok "A server already answers on $base; opening it."
  open "$url" 2>/dev/null || xdg-open "$url" 2>/dev/null || note "Open: $url"
  exit 0
fi
./start.sh &
pid=$!
trap 'kill $pid 2>/dev/null' INT TERM
for _ in $(seq 60); do up && break; kill -0 $pid 2>/dev/null || die "The server stopped (above)."; sleep 1; done
up || die "The server did not answer on $base within a minute."
open "$url" 2>/dev/null || xdg-open "$url" 2>/dev/null || note "Open the address above in your browser."
printf '\n  %sThe dashboard is open.%s Keep this window open; Ctrl+C stops the server. Start it again later with DASHBOARD_BIND=%s ./start.sh\n' "$B" "$R" "$DASHBOARD_BIND"
wait $pid

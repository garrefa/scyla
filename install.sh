#!/bin/sh
# Installs Scylla: checks the tools it needs, builds the site, and links the session skills.
set -eu
cd "$(dirname "$0")"

need() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "Scylla needs $1. $2" >&2
    exit 1
  }
}

need git "Install Git, then run this script again."
need python3 "Install Python 3, then run this script again."
need node "Install Node.js 24 or newer (https://nodejs.org), then run this script again."
need npm "Install npm (it comes with Node.js), then run this script again."

major=$(node -p "process.versions.node.split('.')[0]")
if [ "$major" -lt 24 ]; then
  echo "Scylla needs Node.js 24 or newer. This computer has $(node -v)." >&2
  exit 1
fi

echo "Installing packages…"
npm install

echo "Building the site…"
npm run build

link_skill() {
  dest=$1
  src=$2
  mkdir -p "$(dirname "$dest")"
  if [ -e "$dest" ] && [ ! -L "$dest" ]; then
    echo "Leaving $dest in place (it is not a link)." >&2
    return
  fi
  ln -sfn "$src" "$dest"
}

link_skill "$HOME/.claude/skills/sc-dashboard" "$PWD/skills/sc-dashboard"
link_skill "$HOME/.codex/skills/sc-dashboard" "$PWD/skills/sc-dashboard"
link_skill "$HOME/.claude/skills/sc-decision-html" "$PWD/skills/sc-decision-html"

mkdir -p ../decision-docs

echo
echo "Scylla is installed."
echo "Start it with:"
echo "  DASHBOARD_BIND=127.0.0.1 ./start.sh"
echo "Then open the address it prints. After a git pull, run ./install.sh again."

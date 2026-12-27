#!/bin/sh
# Runs the dashboard. With DASHBOARD_BIND set, it serves there. Without it, it serves on 127.0.0.1 only.
set -eu
cd "$(dirname "$0")"
# shortcut: falls back to the last nvm node by name, so v9 would sort after v24; set DASHBOARD_NODE if that bites.
node=${DASHBOARD_NODE:-$(command -v node || ls "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | tail -1)}
PATH="$PATH:/usr/local/bin:/opt/homebrew/bin" # for node without nvm: launchd's PATH has neither
node=${node:-$(command -v node || true)}
[ -n "$node" ] || { echo "node not found; set DASHBOARD_NODE to its full path" >&2; exit 1; }
if [ -z "${DASHBOARD_BIND:-}" ]; then
  DASHBOARD_BIND=127.0.0.1
fi
export DASHBOARD_BIND DASHBOARD_PORT="${DASHBOARD_PORT:-8792}" NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production
exec "$node" server.mjs

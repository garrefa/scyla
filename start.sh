#!/bin/sh
# Runs the dashboard. With DASHBOARD_BIND set, it serves there. Without it (the launchd setup), it serves on the
# local network address, plus the Tailscale one when Tailscale is installed, and exits non-zero until they are up, so launchd retries.
set -eu
cd "$(dirname "$0")"
# shortcut: falls back to the last nvm node by name, so v9 would sort after v24; set DASHBOARD_NODE if that bites.
node=${DASHBOARD_NODE:-$(command -v node || ls "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | tail -1)}
PATH="$PATH:/usr/local/bin:/opt/homebrew/bin" # for tailscale (and node without nvm): launchd's PATH has neither
node=${node:-$(command -v node || true)}
[ -n "$node" ] || { echo "node not found; set DASHBOARD_NODE to its full path" >&2; exit 1; }
if [ -z "${DASHBOARD_BIND:-}" ]; then
  lan=$(ipconfig getifaddr en0 || true)
  [ -n "$lan" ] || { echo "waiting for the local network address" >&2; exit 1; }
  DASHBOARD_BIND=$lan
  # Tailscale is optional: without it installed, serve on the local network only; installed, wait until it is up
  if command -v tailscale >/dev/null; then
    ts=$(tailscale ip -4 2>/dev/null | head -1 || true)
    [ -n "$ts" ] || { echo "waiting for the Tailscale address" >&2; exit 1; }
    DASHBOARD_BIND="$lan,$ts"
  fi
fi
export DASHBOARD_BIND DASHBOARD_PORT="${DASHBOARD_PORT:-8792}" NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production
exec "$node" server.mjs

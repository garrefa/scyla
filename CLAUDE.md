# Scylla

## Running server

- After every change to code, widgets or config, rebuild (`npx next build`) and restart the running server, without asking. Start it with the `scylla` entry in `.claude/launch.json` (stop the old one first), then check that the page loads.
- The server reads the old install's data folder, so cards and the key carry over. `widgets/personal` and `menu/personal` are gitignored: when the owner changes them in the main checkout, copy them into the worktree before the build.

# Scylla Cave

## Running server

- After every change to code, widgets or config, rebuild (`npx next build`) and restart the running server, without asking. Start it with the `scylla-cave` entry in `.claude/launch.json` (stop the old one first), then check that the page loads.
- The server reads the old install's data folder, so cards and the key carry over. `widgets/personal` is gitignored: when the owner changes it in the main checkout, copy it into the worktree before the build.

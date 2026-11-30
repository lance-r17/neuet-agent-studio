# Neuet Agent Studio — Agent Guidelines

## Pre-PR Review Workflow

- **Verification Commands**: Run `pnpm typecheck`, `pnpm test`, and `pnpm test:e2e` before opening any pull request.
- **Live Local & Tailscale Review**: Ensure the `neuet-studio` dev server is running on port `5173` (`proj web registered --json` and `proj web list --json`; if stopped, spawn it in an Orca-managed PTY via `"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}" terminal create --worktree path:/workspaces/projects/experiments/neuet-agent-studio --title "neuet-studio (5173)" --keep-open --command "pnpm dev --strictPort" --json` so `orcad` owns the process across agent restarts), share the local (`http://localhost:5173/neuet-agent-studio/`) and Tailscale (`http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/`) preview links, and wait for user review sign-off before running `gh pr create`.

## Agent skills

### Issue tracker

Issues and specs are tracked in GitHub Issues (`lance-r17/neuet-agent-studio`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

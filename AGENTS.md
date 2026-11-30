# Neuet Agent Studio — Agent Guidelines

## Verification & Live Preview Workflow

- **Verification Commands**: Run `pnpm typecheck`, `pnpm test`, and `pnpm test:e2e` before opening or auditing any pull request.
- **Live Local & Tailscale Server**: Ensure the `neuet-studio` dev server is running on port `5173` (`proj web registered --json` and `proj web list --json`; if stopped, spawn it in an Orca-managed PTY via `"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}" terminal create --worktree path:/workspaces/projects/experiments/neuet-agent-studio --title "neuet-studio (5173)" --keep-open --command "pnpm dev --strictPort" --json` so `orcad` owns the process across agent restarts) and share both preview links:
  - Local: `http://localhost:5173/neuet-agent-studio/`
  - Tailscale: `http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/`
- **Human Approval Gates**:
  - **Direct Interactive Session**: Wait for user review sign-off on the live preview before running `gh pr create`.
  - **5-Role NAS Software Factory (`docs/factory/README.md`)**: Enforce **Single-Flight Queue** (`max 1` `factory:in-flight` PR). *Builder*/*Creator* may open/update the branch PR so *Auditor* (`NAS Auditor (Leo)`) can run an independent two-axis Spec + Standards review, then *Orchestrator* (`NAS Orchestrator (Ara)`) halts at **Gate 2 (`Needs you` Merge & Live-Preview Gate)** — **never run `gh pr merge` without explicit user sign-off**, and complete a post-merge **Field Report** (`docs/factory/field-reports/`).

## Agent skills

### Software Factory

Canonical 5-**Role** charters (`Ara`, `Miro`, `Zoe`, `Kai`, `Leo`), **Dossier** / **Field Report** schemas, `ADR-0002` runtime traces, and the Orca Bot sync helper (`./scripts/sync-nas-bots.sh`) live in `docs/factory/`. See `docs/adr/0003-self-hosting-five-role-software-factory.md`.

### Issue tracker

Issues and specs are tracked in GitHub Issues (`lance-r17/neuet-agent-studio`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

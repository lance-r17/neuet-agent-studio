# Neuet Agent Studio — Agent Guidelines

## Verification & Live Preview Workflow

- **Verification Commands**: Run `pnpm typecheck`, `pnpm check:exports`, `pnpm check:zero-emoji`, `pnpm check:factory`, `pnpm test`, `pnpm build`, and `pnpm test:e2e` before opening or auditing any pull request.
- **Conditional NAS-Web Adapter Rules (Hard Rules 9, 11, 13)**: For any PR touching UI, rendering, CSS, viewport sizing, URL-harness behavior, `docs/reference/`, `docs/factory/traces/`, or `e2e/`, follow [docs/factory/adapters/nas-web/README.md](docs/factory/adapters/nas-web/README.md): publish `pnpm ui:evidence --publish-pr <PR#>` to orphan branch `ui-evidence/pr-<PR#>` (Hard Rule 9), add pairwise `boundingBox()` assertions via `assertZeroDesktopSurfaceOverlap` in `e2e/parity.spec.ts` (Hard Rule 11), and maintain the 2-entry `position: fixed` + `@container desktop-shell` 2D visual-viewport lock (Hard Rule 13). Pure tooling/docs PRs document an explicit **Hard Rule 9 Visual-Evidence Exemption** and verify via `node scripts/check-factory.mjs --check-pr <PR#>`.
- **Live Local & Tailscale Server**: Ensure the `neuet-studio` dev server runs on port `5173` in an Orca-managed `--keep-open` PTY (`"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}" terminal create --worktree path:/workspaces/projects/experiments/neuet-agent-studio --title "neuet-studio (5173)" --keep-open --command "pnpm dev --host 0.0.0.0 --port 5173 --strictPort" --json`), verify via `pnpm preview:preflight`, and share both links:
  - Local: `http://localhost:5173/neuet-agent-studio/`
  - Tailscale: `http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/`
- **Human Approval Gates**:
  - **Direct Interactive Session**: Wait for user review sign-off on the live preview before running `gh pr create`.
  - **5-Role NAS Software Factory ([docs/factory/core/protocol.md](docs/factory/core/protocol.md))**: Enforce **Single-Flight Queue** (`max 1` `factory:in-flight` PR), hub-and-spoke **Dossiers**, independent cross-engine audit + Fresh-Context Consensus Challenger (`NAS Auditor (Leo)`), Hard Rule 12 quota escalation (`Needs you`), and **Gate 2** human merge approval (**never run `gh pr merge` without explicit owner sign-off**), followed by teardown, `bash scripts/sync-nas-bots.sh`, **Field Report**, and `SIM` / `ADR-0002` archival.

## Agent skills

### Software Factory

Canonical 5-**Role** charters (`Ara`, `Miro`, `Zoe`, `Kai`, `Leo`), **Dossier** / **Field Report** schemas, `sim-ledger.jsonl`, `ADR-0002` runtime traces, conditional core/adapter contracts, and `./scripts/sync-nas-bots.sh` live in [docs/factory/README.md](docs/factory/README.md). See [docs/adr/0003-self-hosting-five-role-software-factory.md](docs/adr/0003-self-hosting-five-role-software-factory.md).

### Issue tracker

Issues and specs are tracked in GitHub Issues (`lance-r17/neuet-agent-studio`) via the `gh` CLI. See [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md).

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See [docs/agents/domain.md](docs/agents/domain.md).

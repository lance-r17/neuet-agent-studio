# Neuet Agent Studio — Agent Guidelines

## Verification & Live Preview Workflow

- **Verification Commands**: Using workspace-pinned `Node v24.24.0` / `pnpm 12.21.0`, run `pnpm typecheck`, `pnpm check:lint`, `pnpm check:exports`, `pnpm check:zero-emoji`, `pnpm check:factory`, `pnpm test`, `pnpm build`, and `pnpm test:e2e` before opening or auditing any pull request.
  - **Anti-Slop Lint Gate (`pnpm check:lint`)**: Invokes `node scripts/check-anti-slop.mjs` (not raw `oxlint .`), running standalone pinned `oxlint@1.97.0` (compiled-in React `rules-of-hooks` and `exhaustive-deps` as `error`) in parallel with repo-local TypeScript AST checks over non-test `.ts`/`.tsx`/`.mjs` implementation sources under `apps/`, `packages/`, and `scripts/` (not `.sh`). CI executes `Check anti-slop lint` before Vitest, `--pre-audit` executes the same offline implementation via `scripts/lib/pre-audit-runner.mjs`, and `pnpm check:factory` remains the separate repo-only structural gate.
  - **Factory CLI Submodules (`scripts/check-factory.mjs` & `scripts/lib/`)**: Thin CLI entrypoint (`<= 599` physical lines hard cap) delegating to four `scripts/lib/` responsibility groups: (1) traces (`trace-validator.mjs` with `trace-event-row.mjs`, `trace-contract.mjs`, `trace-manifest.mjs`); (2) schemas and ledger (`schema-ledger-validator.mjs` with `factory-markdown.mjs`); (3) PR evidence, teardown, and host parity (`pr-evidence-teardown.mjs` with `pr-visual-evidence.mjs`, `pages-run-metadata.mjs`, `host-parity.mjs`); and (4) pre-audit, diff classification, and LOC enforcement (`pre-audit-runner.mjs` with `ci-diff-classifier.mjs`, `module-loc-ratchet.mjs`, `module-loc-ceilings.json`), alongside shared `factory-check-support.mjs` (`glossary-guard.mjs`) and lint helpers `anti-slop-rules.mjs` / `anti-slop-unknown-flow.mjs`.
  - **Monotonic Module-LOC Ratchet**: Enforced by `pnpm check:factory` and `--pre-audit` at `<= 800` physical lines for new or unregistered `.ts`/`.tsx`/`.mjs`/`.sh` modules under `apps/`, `packages/`, and `scripts/` (`<= 599` hard cap for `scripts/check-factory.mjs`). Line counting includes blank lines, comments, and an unterminated non-empty final line; it excludes `.d.ts`, `*.test.*`/`*.spec.*`, `__tests__/`, `e2e/`, `dist/`, `node_modules/`, and `.jsonl` while governing checked-in production fixtures. Grandfathered `scripts/lib/module-loc-ceilings.json` entries are exact-path, strictly non-increasing, cannot transfer on rename/move, must tighten when a module shrinks, and must be removed on deletion or shrink to `<= 800`.
- **Conditional NAS-Web Adapter Rules (Hard Rules 9, 11, 13)**: For any PR touching UI, rendering, CSS, viewport sizing, URL-harness behavior, `docs/reference/`, `docs/factory/traces/`, or `e2e/`, follow [docs/factory/adapters/nas-web/README.md](docs/factory/adapters/nas-web/README.md): publish `pnpm ui:evidence --publish-pr <PR#>` to orphan branch `ui-evidence/pr-<PR#>` (Hard Rule 9), add pairwise `boundingBox()` assertions via `assertZeroDesktopSurfaceOverlap` in `e2e/parity.spec.ts` (Hard Rule 11), and maintain the 2-entry `position: fixed` + `@container desktop-shell` 2D visual-viewport lock (Hard Rule 13). Pure tooling/docs PRs document an explicit **Hard Rule 9 Visual-Evidence Exemption** and verify via `node scripts/check-factory.mjs --check-pr <PR#>`.
- **Live Local & Tailscale Server**: Ensure the `neuet-studio` dev server runs on port `5173` in an Orca-managed `--keep-open` PTY (`"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}" terminal create --worktree path:/workspaces/projects/experiments/neuet-agent-studio --title "neuet-studio (5173)" --keep-open --command "pnpm dev --host 0.0.0.0 --port 5173 --strictPort" --json`), verify via `pnpm preview:preflight`, and share both links:
  - Local: `http://localhost:5173/neuet-agent-studio/`
  - Tailscale: `http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/`
- **Human Approval Gates**:
  - **Direct Interactive Session**: Wait for the operator to sign off on the live preview before running `gh pr create`.
  - **5-Role NAS Software Factory ([docs/factory/core/protocol.md](docs/factory/core/protocol.md))**: Enforce **Single-Flight Queue** (`max 1` `factory:in-flight` PR), hub-and-spoke **Dossiers**, independent cross-engine audit + Fresh-Context Consensus Challenger (`NAS Auditor (Leo)`), Hard Rule 12 quota escalation (`Needs you`), and **Gate 2** human merge approval (**never run `gh pr merge` without explicit owner sign-off**), followed by teardown, `bash scripts/sync-nas-bots.sh`, **Field Report**, and `SIM` / `ADR-0002` archival.

## Agent skills

### Software Factory

Canonical 5-**Role** charters (`Ara`, `Miro`, `Zoe`, `Kai`, `Leo`), **Dossier** / **Field Report** schemas, `sim-ledger.jsonl`, `ADR-0002` runtime traces, conditional core/adapter contracts, and `./scripts/sync-nas-bots.sh` live in [docs/factory/README.md](docs/factory/README.md). See [docs/adr/0003-self-hosting-five-role-software-factory.md](docs/adr/0003-self-hosting-five-role-software-factory.md).

### Issue tracker

Issues and specs are tracked in GitHub Issues (`lance-r17/neuet-agent-studio`) via the `gh` CLI. See [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md).

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See [docs/agents/domain.md](docs/agents/domain.md).

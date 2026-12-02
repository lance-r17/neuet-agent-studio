# Neuet Agent Studio — Agent Guidelines

## Verification & Live Preview Workflow

- **Verification Commands**: Run `pnpm typecheck`, `pnpm check:exports`, `pnpm check:zero-emoji`, `pnpm test`, and `pnpm test:e2e` before opening or auditing any pull request.
- **UI Visual Evidence (`pnpm ui:evidence`)**: For any UI-touching pull request (`src/components/`, `src/index.css`, `index.html`, or stage/theme rendering), run `pnpm ui:evidence --publish-pr <PR#>` to publish deterministic Desktop (`1440x900`) + Mobile (`390x844`) Before (`origin/main`) vs. After (`HEAD`) screenshots exclusively to the unmerged orphan branch `ui-evidence/pr-<PR#>` (never commit `.ui-evidence/` or binary PR screenshots onto `main` or feature branches) and embed the generated `Before | After | Pixel Diff %` Markdown table in the PR body before **Approval Gate 2**.
- **Floating Chrome Non-Overlap (`boundingBox()`)**: PRs adding or changing floating islands/overlays (including `NEEDS YOU` **Approval Gate** cards and `Thread`/`Outputs` panels) must add Playwright pairwise `boundingBox()` non-overlap assertions at `1440x900` and `1024x664` (`assertZeroDesktopSurfaceOverlap` in `e2e/parity.spec.ts`, plus `390x844` when the surface also renders in `<MobileShell>`) alongside `pnpm ui:evidence` PNG inspection: `toBeVisible()` does not catch stacking collisions. See Hard Rule 11 in `docs/factory/README.md`.
- **2D Visual-Viewport Containment**: Keep `#root.app-root-shell` as the sole `position: fixed` root (`var(--app-width, 100dvw)` × `var(--app-height, 100dvh)` at `var(--app-offset-left, 0px)`, `var(--app-offset-top, 0px)`) alongside the zero-width 1D `100dvh` probe; render every descendant overlay, modal, popover, dock, and tooltip with `position: absolute` inside `#root`, avoid raw `vw`/`svw`/`lvw`/`dvw` units, `w-screen`, and viewport media queries (`sm:`/`lg:`/`@media`) in favor of shell mode + `@container desktop-shell`, and keep `viewportContainmentGate.test.ts` + simulated `WKWebView` divergence E2E green. See Hard Rule 13 in `docs/factory/README.md`.
- **Live Local & Tailscale Server**: Ensure the `neuet-studio` dev server is running on port `5173` (`proj web registered --json` and `proj web list --json`; if stopped, spawn it in an Orca-managed PTY via `"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}" terminal create --worktree path:/workspaces/projects/experiments/neuet-agent-studio --title "neuet-studio (5173)" --keep-open --command "pnpm dev --strictPort" --json` so `orcad` owns the process across agent restarts) and share both preview links:
  - Local: `http://localhost:5173/neuet-agent-studio/`
  - Tailscale: `http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/`
- **Human Approval Gates**:
  - **Direct Interactive Session**: Wait for user review sign-off on the live preview before running `gh pr create`.
  - **5-Role NAS Software Factory (`docs/factory/README.md`)**: Enforce **Single-Flight Queue** (`max 1` `factory:in-flight` PR). *Builder*/*Creator* may open/update the branch PR so *Auditor* (`NAS Auditor (Leo)`) can run an independent two-axis Spec + Standards review, then *Orchestrator* (`NAS Orchestrator (Ara)`) halts at **Gate 2 (`Needs you` Merge & Live-Preview Gate)** — **never run `gh pr merge` without explicit user sign-off**, and complete a post-merge **Field Report** (`docs/factory/field-reports/`). If a **Role**'s engine hits quota or an outage, escalate via `Needs you` for an owner-approved fallback (Hard Rule 12); never skip the audit.

## Agent skills

### Software Factory

Canonical 5-**Role** charters (`Ara`, `Miro`, `Zoe`, `Kai`, `Leo`), **Dossier** / **Field Report** schemas, `ADR-0002` runtime traces, and the Orca Bot sync helper (`./scripts/sync-nas-bots.sh`) live in `docs/factory/`. See `docs/adr/0003-self-hosting-five-role-software-factory.md`.

### Issue tracker

Issues and specs are tracked in GitHub Issues (`lance-r17/neuet-agent-studio`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

# Field Report #0025 — Issue #56: Spec Dossier Structural Sketch & Lint Verification Docs

- **Date**: 2026-12-12
- **Issue / PR**: `#56` / `PR #59` (owner-approved squash merge `2c5c61a4915ba5faec06665c3c166e7579c678ef`, `2026-12-12T07:04:46Z`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi / openai-codex/gpt-6.2-sol)`, `Kai (Builder · antigravity / gemini-pro-orchestrator-neon)`, `Leo (Auditor Role via owner-approved isolated read-only fallback · antigravity)`. No Creator phase.
- **Cycle Metrics**: `0` implementation revisions (`Round 1 PASS @ 41d92ac`), `2` human **Approval Gates** (Hard Rule 12 `engine_fallback` + Gate 2 `merge_signoff`), `2` inert Markdown docs changed (`+11 / -2`, `13` total lines), CI `verify-and-build` `48941552366` `SUCCESS` (`skip_e2e=true (inert-docs-only)`), cleanroom `47/47` suites / `349/349` unit tests / `61/61` E2E specs / `pnpm check:lint` (`833–872ms` wall `< 1000ms`), `deploy-pages.yml` run `48944999974` (`attempt 1`, `completed / success`), `--check-pr 59 --check-teardown` `PASSED`, and `--check-host 5/5 PASS`.

## 1. What Worked Well

- **Tight `LOW`-risk two-document scope and honest visual exemption.** `Miro`'s `Gate 1: CLEAR` Spec Dossier (`C1`–`C7`) scoped Issue `#56` strictly to two inert Markdown paths ([`docs/factory/schemas/dossier.template.md`](../schemas/dossier.template.md) and [`AGENTS.md`](../../../AGENTS.md)), applied the documented **Hard Rule 9 Visual-Evidence Exemption** (`rule9-exemption`) for zero render delta (`+11 / -2`, `13` total lines), and explicitly marked `SIM not applicable` (`C7`) so no unrelated harness or application code drifted into scope.
- **One-pass implementation with zero approval prompts.** `Kai` added the optional `## Structural Sketch` (`<= 25` lines) subsection to `docs/factory/schemas/dossier.template.md`, synchronized `AGENTS.md` with shipped `#55` contracts (`Node v24.24.0` / `pnpm 12.21.0`, `pnpm check:lint` before `pnpm check:exports`, `scripts/lib/*` Factory CLI submodule layout, and the monotonic module-LOC ratchet), and retired the legacy `user` phrasing on `AGENTS.md` line 11. `PR #59` opened at `41d92ac68ab80d36913875dfccb7523a2ab6a248` (`41d92ac`) and passed pre-audit, lint, unit, E2E, and live preview verification with `0` implementation revisions.
- **Principled Hard Rule 12 governance during pre-Audit quota pressure.** When Codex 5h quota headroom dropped to `11%` (below the `14.29%` Gate-1 admission bar), `Ara` paused and surfaced an explicit `engine_fallback` **Approval Gate** rather than waiving Stage 3 Audit or permitting `Kai` to self-audit. After owner authorization (`Item #161`), an isolated read-only fallback session (`Audit Engine: antigravity (owner-approved fallback, Item #161)`) independently verified `C1`–`C7`, Glossary compliance, cleanroom `47/47` suites / `349/349` unit tests / `61/61` E2E specs, `pnpm check:lint` (`833–872ms` wall `< 1000ms`), CI `verify-and-build` `48941552366` (`SUCCESS`, `skip_e2e=true (inert-docs-only)`), and live candidate preview, returning `Round 1 PASS @ 41d92ac`.
- **Clean post-merge release verification before archival.** After separate Gate 2 human merge sign-off (`merge_signoff`), `PR #59` squash-merged onto `origin/main` at `2c5c61a4915ba5faec06665c3c166e7579c678ef` (`2026-12-12T07:04:46Z`). `Ara` fast-forwarded primary `main`, verified the `:5173` main preview (`3/3 PASS`), confirmed `--check-host 5/5 PASS`, verified exact-merge [`deploy-pages.yml` run `48944999974`](https://github.com/lance-r17/neuet-agent-studio/actions/runs/48944999974) (`attempt 1`, `completed / success`), passed `--check-pr 59 --check-teardown`, and cleaned up the implementation worktree and branch before Stage 8 archival.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: Legacy `AGENTS.md` line 11 contained a Glossary `_Avoid_` leak (`user`) in the interactive live-preview approval instruction.
  **Root Cause**: That line predated the automated Glossary prose guard and lives outside the active `docs/factory/` scan set. Replacing it with `the operator` removed the Glossary leak while preserving operator live-preview sign-off authority.
- **Symptom**: Pre-Audit Codex 5h headroom (`11% < 14.29%` Gate-1 bar) triggered a Hard Rule 12 pause (`engine_fallback`) before independent Stage 3 Audit could start on `PR #59`.
  **Root Cause**: Back-to-back cycle load after Issue `#55` drew down the shared 5h Codex window prior to Stage 3 admission. The owner approved an isolated read-only fallback session (`Audit Engine: antigravity (owner-approved fallback, Item #161)`) rather than skipping independent Audit or allowing `Kai` to self-audit.

### Transferable Structural Mechanisms

- **None** promoted from this two-document synchronization cycle (transferable mechanisms are eligible for `docs/factory/` contract edits, audit cards, or deterministic gates only when recurring across `>= 2` cycles or backed by positive/negative fixture proof).

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: `0` new executable harness mechanisms (`<= 2` `L0` update sparsity cap respected).
- **SIM Ledger Entries**: **`SIM not applicable`** — per `Miro`'s `Gate 1: CLEAR` Spec Dossier (`C7`), zero records were appended to [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl) (`SIM-0001..SIM-0023` preserved byte-for-byte).
- **Superseded Rules Removed**: Replaced legacy `AGENTS.md` line 11 `user` phrasing with `the operator` and aligned documented verification command order and `scripts/lib/*` notes with shipped `#55` contracts (zero `docs/factory/bots/**`, `docs/factory/skills/**`, or static validator code edits).

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM not applicable` — optional structural sketch | `N/A (doc-sync)` | `docs/factory/schemas/dossier.template.md` | Adds an optional `<= 25`-line pre-coding `## Structural Sketch` subsection for non-UI store, engine, CLI, or script changes without adding executable schema gates. |
| `SIM not applicable` — lint & glossary doc sync | `N/A (doc-sync)` | `AGENTS.md` | Aligns documented verification command order, `pnpm check:lint`, `scripts/lib/*` submodule responsibilities, and monotonic LOC ratchet guidance with shipped `#55` contracts, and replaces legacy `user` phrasing on line 11 with `the operator`. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: Post-archive roadmap cleanup on `Ara` (`2026-12-12 [iff checking NAS Factory roadmap order]` via `orca bot memory forget`) to retire completed `#56` and keep upcoming queue `#39 -> #40 -> #6` current; no executable gate rules duplicated in `MEMORY.md`.
- **Product Roadmap Backfill**:
  - [x] Archived Field Report `#0025` and appended canonical `ADR-0002` events to [`docs/factory/traces/issue-56.jsonl`](../traces/issue-56.jsonl) (verified via `pnpm check:factory`).
  - [x] Verified separate owner Gate 2 sign-off, post-merge `:5173` main preview (`3/3 PASS`), `--check-host 5/5 PASS`, `--check-pr 59 --check-teardown` `PASSED`, and exact-merge `deploy-pages.yml` run `48944999974` (`attempt 1`, `completed / success`).
  - [ ] Filed new GitHub issue with `factory-backfill` label (not applicable for this two-document synchronization cycle).
  - [ ] Appended `SIM-NNNN` record(s) to `docs/factory/sim-ledger.jsonl` (not applicable per `C7`; `SIM-0001..SIM-0023` preserved byte-for-byte).

# Field Report #0023 — Issue #38: Workspace Monorepo & Live SSE Adapter

- **Date**: 2026-12-12
- **Issue / PR**: `#38` / `PR #57` (squash merge `37ce70c00c3d20ee75bf38ab9b7d46084e36b665`, 2026-12-12T03:22:08Z)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi / openai-codex/gpt-6.2-sol)`, `Zoe (Creator · antigravity / gemini-pro-orchestrator-neon)`, `Kai (Builder · antigravity / gemini-pro-orchestrator-neon)`, `Leo (Auditor and isolated Challenger · pi / openai-codex/gpt-6-sol)`
- **Cycle Metrics**: One implementation revision, two Audit rounds (`REVISE` → `PASS`), one of two permitted fresh-context Challenger rounds, **one** human Gate 2 merge **Approval Gate**, zero implementation approval prompts. `44/44` Vitest suites (`332/332` tests), `61/61` default-parallel Playwright tests, `--pre-audit` and `--check-pr` PASS, CI `48921698673` SUCCESS.

## 1. What Worked Well

- **Sequential, independently auditable handoff.** Miro's Turn-0 `C1`–`C11` checklist held a strict `Zoe → Kai` split. Zoe added exactly three final-path `RuntimeConnectionChrome` files in `c9ba711`; Kai adopted them byte-identically, committed a move-first workspace checkpoint `a25bc1c`, then built `@nas/shared-contracts`, `@nas/runtime-server`, and `@nas/studio` under Node `v24.24.0` / pnpm `12.21.0`. The build moved Pages output to `apps/studio/dist` while preserving default-off, zero-background-call Demo behavior.
- **Adversarial correctness over green checks.** The isolated Round 1 Challenger (`1/2`) identified two realistic defects at `6c81525`: target changes invalidated connection callbacks while leaving interactive permissions stale, and a previously viewed **Approval Gate** could be resolved on the wrong target or run. Leo independently reconciled both as `REVISE`. Kai's 13-file repair at `9c8bb66` introduced an adapter lifetime epoch distinct from request generations, fail-closed transition/error paths, strict target/run checks with `409` recovery hints, and target-scoped Gate reset/catch-up. Round 2 passed the two-axis Audit with `332/332` unit and `61/61` E2E tests.
- **Human release boundary remained separate.** Owner approved Gate 2 only after independent `PASS` and candidate preview. Ara then verified clean child worktrees, fast-forwarded `main`, built it, returned the `:5173` preview to `main` (**3/3 preflight**) before workspace removal, synced managed host skills (**5/5 parity**), and confirmed exact-merge `deploy-pages.yml` run [`48924693156`](https://github.com/lance-r17/neuet-agent-studio/actions/runs/48924693156) attempt 1 `completed/success` plus `--check-pr 57 --check-teardown` PASS before archival. No speculative approval or premature merge/cleanup was used.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: A successful initial live session could retain enabled Command Dock and Gate actions after switching/pairing/removing targets and losing SSE. **Root Cause**: An initial callback captured per-operation `connectionGen`, which target changes incremented while retaining the same adapter; callback updates were silently discarded. Revision uses `adapterEpoch` for adapter lifetime and fails closed during every target transition and terminal stream error.
- **Symptom**: A locally created unresolved Gate remained actionable after a target switch, and server resolution compared only Gate ID and version. **Root Cause**: The fixture provider did not bind submitted run and target to the stored Gate or active target. Revision checks all identities before emitting events or incrementing versions, clears transient live view on target changes, and rehydrates unresolved Gates from catch-up SSE when switching back.
- **Symptom**: The evidence branch's root `summary.md` still has 24 bare relative image paths even though the revised root and revision-local HTML indexes and PR table resolve. **Root Cause**: The root summary was not rebased with the revised image path prefix. Non-blocking evidence navigation cleanup; screenshots cannot prove live Gate behavior or physical WebKit typing.

### Transferable Structural Mechanisms

- **Mechanism 1 — workspace-normalized risk classification.** Recognize `apps/studio/**` and `packages/**` as semantic equivalents of legacy root paths in the frozen-diff `#52` classifier; conservative render/host/card vetoes must survive a move-first monorepo transition. **Eligibility Proof**: positive/negative monorepo path fixtures in `apps/studio/src/engine/__tests__/factoryHarness.test.ts`; live `--classify-risk`, `--pre-audit`, and `--check-pr 57` classified the migration HIGH and loaded all four required cards.
- **Mechanism 2 — independently built cross-layout visual evidence.** Build baseline single-package and candidate pnpm workspace in their own checkouts with their own Node 24 resolution, capture the same themed scenes and publish immutable revision paths rather than assuming a shared `dist` path or waiting on a never-idle live SSE connection. **Eligibility Proof**: `scripts/capture-ui-evidence.mjs`, 12 paired Before/After/Diff scenes at `9c8bb66`, all 36 root HTML references and 24 PR table references resolving, independent 12-pair consecutive-After inspection, and desktop/mobile/WKWebView E2E geometry assertions.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: Exactly **two** independently attributable structural mechanisms in this cycle; archive adds one accepted reconstructed `SIM-0022` and one canonical Issue #38 trace, without adding a third harness change.
- **SIM Ledger Entry**: `SIM-0022` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl), preserving `SIM-0001..0021` byte-for-byte; model attribution is grounded in the stage handoffs, not inferred from the quota catalog.
- **Superseded Rules Removed**: No prior governance rule retired. The root-only path assumption in risk/evidence tooling was replaced by explicit legacy/current layout handling; Hard Rules 8–13 and human Gate 2 remain in force.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0022` — workspace classification | `RC-WORKSPACE-PATH-AND-EVIDENCE-LAYOUT-ASSUMPTION` | `scripts/lib/ci-diff-classifier.mjs`, `apps/studio/src/engine/__tests__/factoryHarness.test.ts` | A package move must not demote live UI or server changes to a lower risk band. |
| `SIM-0022` — cross-layout evidence | `RC-WORKSPACE-PATH-AND-EVIDENCE-LAYOUT-ASSUMPTION` | `scripts/capture-ui-evidence.mjs`, `ui-evidence/pr-57/9c8bb66/` | Baseline and candidate require independent build/output discovery and stable versioned image links. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: None. Path normalization and evidence comparison are exercised by deterministic fixtures and audit cards; no duplicated persistent operational rule.
- **Product Roadmap Backfill**:
  - [x] Recorded this Field Report, accepted reconstructed `SIM-0022`, and canonical `ADR-0002` Issue #38 trace.
  - [x] Verified post-merge main preview, `5/5` host parity, and exact-merge Pages deployment before archive.
  - [ ] Resume the single-flight queue in order: Issue `#39` (read-only Orca ingestion) → `#40` (interactive Orca mutation) → `#6` (native self-hosted harness). These are existing issues; no new backfill issue is required.

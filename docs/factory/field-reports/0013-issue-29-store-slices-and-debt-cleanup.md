# Field Report #0013 — Issue #29: Store Slices and Pre-Backend Debt Cleanup

- **Date**: 2026-12-04
- **Issue / PR**: `#29` / `PR #34` (squash merge `93a063c79fbc7658f1c3850fefa3fb77a301f821`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist)`, `Zoe (Creator — skipped by Spec)`, `Kai (Builder)`, `Leo (Auditor · pi)`
- **Cycle Metrics**: `0` Audit `REVISE` rounds (`Round 1 PASS`) · `0` manual prompts · `1` isolated Pi Fresh-Context Consensus Challenger (`NONE` blocking) · `1` owner Gate 2 merge sign-off

## 1. What Worked Well

- **Lock behavior before extraction.** Kai first committed `479731f`, adding `src/store/__tests__/workspaceStoreRegression.test.ts` fixtures for all 61 public store actions, subscriber FIFO notifications, no-op identity, snapshot persistence, Floorplan/Station/Slot/Prop/Squad transitions, independent store instances, fake `AgentRuntimeAdapter` lifecycle and 60fps animated Approval Gate protection. The subsequent `44770ff` extracted `src/store/createWorkspaceStore.ts` from 2,874 to 380 lines: a per-instance composition facade for `spatialSlice.ts` (Agent movement and Floorplan geometry), `chromeSlice.ts` (camera and viewport chrome), `runtimeSlice.ts` (adapter, Thread, Approval Gate and Output lifecycle), and type-only `types.ts`. No upward `src/components/` imports were added.
- **Clear small debt without expanding the backend scope.** Commit `defe979` replaced invalid `'pod_cmd' as RoomKind` with canonical `kind: 'cmd'`, protected by a non-test source guard. Both `e2e/support/simulateWkWebView.ts` and `scripts/capture-ui-evidence.mjs` consume the browser-serializable `scripts/lib/simulate-visual-viewport.mjs` (`0` knip findings). `src/engine/urlHarness.ts` now documents all 15 existing query keys. A validated JSONL trace index dynamically exposes 13 historical Software Factory sprint replays instead of leaving nine bundled traces unreachable.
- **Verification and owner sign-off.** Independent Leo Audit passed Round 1 at `defe979` with one isolated challenger pass and no blocking counterexamples. Checks passed: 164/164 Vitest, 31/31 Playwright E2E and CI run `47169729742` SUCCESS. Published `ui-evidence/pr-34` shows `0.00%` closed-menu controls, matched Desktop/Mobile opened-presets crops and a candidate-only Sprint #5 Gate→Output proof. The owner approved Gate 2 and Ara completed the six-step teardown.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: Three pre-existing trace shapes had no reachable live replay prior to this issue. **Root Cause**: A four-entry hand-written catalog concealed the differences: Sprint #9 ends with `qa.completed` but no archived Output or interactive Approval Gate, so its queue drain must mark the workflow complete; Sprint #14 contains two `merge_signoff` requests, but only the final matching request should pause interactively while the earlier one remains historical in Thread; Sprint #27 begins with recorded `run.started`, so synthesizing another would duplicate the start. Fixture-backed replay handling now covers each path without changing archived JSONL inputs.
- **Symptom**: Container-internal userspace tailnet address access timed out during Audit while local/Tailscale Host-header preflight passed. **Root Cause**: Devcontainer userspace-Tailscale loopback differs from external tailnet ingress; owner Gate 2 verified the real preview route. No host charter or skill documents changed. Ara replaced the single superseded queue-order memory entry with `#32 -> #31 -> #6`.

### Transferable Structural Mechanisms

- **Mechanism**: Capture a public facade's actions and subscriber behavior, dual-instance isolation, fake-adapter lifecycle and `autoAnimate: true` 60fps Approval Gate sequence before extracting domain slices. **Eligibility Proof**: positive/negative fixtures in `src/store/__tests__/workspaceStoreRegression.test.ts` and `src/engine/__tests__/agentRuntime.test.ts`; accepted `SIM-0012`.
- **Mechanism**: Derive replay catalog entries from the validated disk JSONL index and keep capture/E2E viewport injectors as one browser-serializable `.mjs` function. This prevents stale replay allowlists and drift between evidence capture and silent-viewport tests. **Eligibility Proof**: disk-to-catalog parity and unknown-ID checks in `src/engine/__tests__/agentRuntime.test.ts`, Playwright assertions in `e2e/parity.spec.ts` and `e2e/mobile-shell.spec.ts`, and the single shared injector in `scripts/lib/simulate-visual-viewport.mjs`.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: A future `factory-backfill` PR remains limited to at most two independently attributable harness changes. This archival record changes no shared contract; `SIM-0012` is a reconstructed product-refactor hypothesis, not an additional factory-backfill action.
- **SIM Ledger Entry**: `SIM-0012` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl), accepted with the Audit engine recorded separately from the unknown implementation model.
- **Superseded Rules Removed**: The hand-maintained four-trace catalog, duplicated viewport injector and invalid `RoomKind` assertion were replaced in PR #34; no Core factory rule was retired. Ara replaced one outdated queue-order memory entry; Leo made no memory changes.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0012` — guarded slice and replay extraction | `RC-MONOLITHIC-STORE-AND-TRACE-ALLOWLIST` | `src/store/`, `src/engine/factoryTraceLoader.ts`, `scripts/lib/simulate-visual-viewport.mjs` | A fixture-locked facade, validated trace discovery and a shared injector reduce coupling without silently changing store behavior or replay eligibility. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: No new cue or removal for Leo; Ara already replaced the superseded queue-order entry. Existing executable tests enforce these contracts rather than duplicating them in personal memory.
- **Product Roadmap Backfill**:
  - [x] Owner selected Issue #32, then #31, then #6 for sequential follow-up after the Issue #29 archive.
  - [x] Appended canonical `ADR-0002` events to `docs/factory/traces/issue-29.jsonl` (verify with `pnpm check:factory`).
  - [x] Appended accepted `SIM-0012` to `docs/factory/sim-ledger.jsonl`.
  - [ ] No separate factory-backfill Issue required for this completed product refactor.

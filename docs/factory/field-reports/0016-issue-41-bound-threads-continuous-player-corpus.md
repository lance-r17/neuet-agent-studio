# Field Report #0016 — Issue #41: Bound Threads, Continuous Player and Factory Corpus

- **Date**: 2026-12-05
- **Issue / PR**: `#41` / `PR #43` (squash merge `564f62234733745c2b62ed780bfbd2714c4abcf1`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi)`, `Kai (Builder, solo)`, `Leo (Auditor · pi)`. Miro cleared the solo-Builder route at Gate 1; Zoe did not execute a separate implementation stage.
- **Cycle Metrics**: `2` Audit `REVISE` rounds (`3babb54`, `bcb80ca`) → owner Circuit Breaker triage on Item #39 → owner-authorized final Revision 2 (`db0f834`) → Challenger-free Round 3 `PASS` · `0` manual implementation prompts · `2` human Approval Gates (Circuit Breaker and merge sign-off) · `2/2` isolated Fresh-Context Consensus Challenger rounds · `3` ephemeral visual-inspection passes (`0` persistent-session PNG reads) · `206/206` Vitest · `41/41` Playwright E2E · CI run `47449863224` SUCCESS · `8/8` canonical controls at `0.00%` diff.

## 1. What Worked Well

- **Bound Thread envelopes made replay contextual.** The Factory Squad acquired six static, sanitized Ara-anchored sprints (#14, #18, #23, #28, #31, #32) with validated measured intervals. Each Thread keeps its owning Squad, locked Floorplan, participant Loadouts and full-turn Agent cast; the live adapter and Approval Gate remain authoritative even while browsing another Squad.
- **Continuous playback preserved visual and runtime contracts.** History cards start the Flow player with one click. 1-Card and Loop retain the same turn; previous/next and chronological upward scroll preserve mode and speed. The 75-action store surface, 17-key URL harness, canonical viewport containment, and immutable historical traces survived integration.
- **Independent audit converged under owner control.** Round 1 exposed wrong-context gate/command actions, editable live bound Floorplans, bystander casting and a bundled historical host path. Revision 1 closed those five; Round 2 found a second cross-Squad leak in empty Squad Thread and Output selectors. Ara invoked the two-REVISE Circuit Breaker rather than starting an automatic third loop. The owner authorized one narrow repair; Round 3 passed without a third Challenger. CI, 206/206 unit tests, 41/41 E2E, 8/8 unchanged visual controls and live preview passed before separate owner Gate 2 approval and the ordered six-step teardown.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: An empty `ops`/`dev` Squad displayed earlier `mkt` cards and archived Outputs even after live gates were hidden. **Root Cause**: display selectors fell through to global live arrays when the newly selected Squad had no Thread; the final revision projects stable empty collections while retaining background source arrays.
- **Symptom**: A frozen historical Issue #12 trace embedded an old workstation path in the browser bundle. **Root Cause**: Vite `?raw` imports copied unchanged JSONL text verbatim. A build-time redaction seam removes the public path while preserving all 16 historical trace bytes on disk.
- **Symptom**: Empty-HOME Playwright initially had no Chromium cache. **Root Cause**: its default binary lookup followed the isolated HOME; the audit pinned the existing read-only `PLAYWRIGHT_BROWSERS_PATH` while keeping all tests isolated from host databases and port 5173.

### Transferable Structural Mechanisms

- **Mechanism**: Separate *authoritative live run* from *displayed bound Thread*, and filter Thread entries and Outputs by owning Squad before projecting an empty or historical view. Guard gate resolution, manual relay and command dispatch against the same authority boundary without clearing background ingestion arrays. **Eligibility Proof**: positive/negative regression fixtures in `src/store/__tests__/boundThreadsAndContinuousPlayer.test.ts` plus Desktop/Mobile `e2e/parity.spec.ts` and `e2e/mobile-shell.spec.ts`; accepted `SIM-0015`.
- **Mechanism**: Keep host-only corpus access behind CLI-only dynamic `node:sqlite` read-only opens, sanitize public typed fixture bytes, and redact historical `?raw` traces at the bundle boundary rather than editing frozen trace sources. **Eligibility Proof**: synthetic extractor tests, the zero-host-path `dist/` scan and unchanged-trace factory gate. This complements `SIM-0015`; no new Core rule or separate factory-backfill ticket is warranted.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: This archive appends a Field Report, one SIM record and one canonical trace; it does not modify a shared factory harness contract. Any later `factory-backfill` PR remains capped at two independently attributable harness changes.
- **SIM Ledger Entry**: Accepted `SIM-0015` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl) has a reconstructed prediction and evidenced Pi Strategist/Audit engine; Kai's implementation model is not inferred.
- **Superseded Rules Removed**: No memory or charter rule removed here. The old display-is-live fallback and an unrestricted raw-trace bundle seam were replaced by scoped selectors and release sanitization; the eight-event `ADR-0002` wire contract remains unchanged.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0015` — view authority and public projection | `RC-BOUND-THREAD-AUTHORITY-AND-RELEASE-PROJECTION` | `src/store/slices/threadSlice.ts`, `src/store/slices/runtimeSlice.ts`, `scripts/extract-orca-sprints.mjs`, `vite.config.ts` | Per-Squad Thread/Output ownership and live-only actions prevent cross-context disclosure or unintended dispatch; public release sanitization leaves immutable historical sources intact. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: None in this archive. The repository's positive/negative tests enforce the transferable authority and release seams; avoid duplicating static gates as long-lived memory cues.
- **Product Roadmap Backfill**:
  - [x] Appended the verified canonical `ADR-0002` `docs/factory/traces/issue-41.jsonl` lifecycle.
  - [x] Appended accepted `SIM-0015` to `docs/factory/sim-ledger.jsonl`.
  - [x] Left Issues #42 → #38 → #39 → #40 → #6 ready and unqueued, per owner sequencing.
  - [ ] No new `factory-backfill` Issue or shared Core rule change needed.

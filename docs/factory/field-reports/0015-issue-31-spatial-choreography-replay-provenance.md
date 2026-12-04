# Field Report #0015 — Issue #31: Spatial Choreography, Replay and Output Provenance

- **Date**: 2026-12-04
- **Issue / PR**: `#31` / `PR #37` (squash merge `695dade7bffc2ec42540badacd5dbb3c0c7253cb`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi)`, `Zoe (Creator)`, `Kai (Builder)`, `Leo (Auditor · pi)`
- **Cycle Metrics**: `2` Audit `REVISE` rounds, then owner-authorized final `PASS` Round 3 · `0` manual implementation prompts · `2` human Approval Gates (circuit-breaker triage and merge sign-off) · `2` isolated Fresh-Context Consensus Challenger rounds, never a third · `3` ephemeral visual-inspection passes (`60` PNG inspections, `0` persistent-session PNG payloads or `UND_ERR_SOCKET` drops)

## 1. What Worked Well

- **Stage 1 made the contract testable.** Miro's Spec Dossier cleared Gate 1 with eleven acceptance checks, keeping the eight existing `ADR-0002` events, including `hitl.resolved`. A two-phase handoff let Zoe add five independent Ligne Claire visual/CSS/test modules at `d30f543` before Kai integrated physical choreography, a pure eight-event act compiler, dual-plane replay, overlapping Agent activities and Output provenance. The 70-action store contract, 16-key URL harness and 15 archived traces were preserved.
- **Separate history from Live.** Replay seeks from immutable snapshots without authorizing a live gate or archiving another Output; the 3x replay pill and Memory Lens stay inside the contained Stage. ACTIVE NOW pins distinct parallel Agents above newest-first Thread History. A proven Output retains its originating Thread identity for View Run, while its seal walks to the resolved Outbox or a clearly labeled compact Floorplan fallback.
- **Adversarial checks caught live-only races.** Round 1 found four meaningful defects: cross-run gate clearance, rapid archive identity collisions, an Active Now interval storm and wrong Output-to-Thread navigation. Revision 1 closed those paths; a live Chromium check reduced repeated interval installs from 87 to two initial Strict Mode installs. Round 2 exposed two further same-run, same-author gate/seal races. Ara stopped automatic routing after the second `REVISE`; the owner authorized one final targeted repair. Round 3 passed without a third Challenger: 190/190 Vitest, 35/35 Playwright E2E, CI run `47310935707` SUCCESS, and 20/20 consecutive-After scenes byte-identical (`0.0000%` changed pixels). The owner then approved Gate 2 and Ara completed the post-merge teardown.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: A leading `+` in a replay query decoded as whitespace. **Root Cause**: `URLSearchParams` applies form decoding; rejecting whitespace in `parseReplayParam` keeps positive one-based indices unambiguous.
- **Symptom**: Calling `ThreadPanelContent` as a plain render function in existing component tests failed after an interval hook was inserted directly. **Root Cause**: Hooks require a React component boundary; the `ActiveNowParallelSection` child owns the timer and leaves pure callers intact.
- **Symptom**: An earlier revision's After screenshots were temporarily unavailable for comparison. **Root Cause**: The evidence branch initially exposed only the latest revision; retaining both `6c578c3/` and `dc45e5d/` enabled the final exact consecutive-After audit.
- **Symptom**: Compact Output #9 names the Command Desk fallback, and its archived source Markdown still says “Ready to seal.” **Root Cause**: The compact Floorplan has no Output Outbox; source Markdown is retained for provenance. These are disclosed, non-blocking copy observations rather than an invented destination.

### Transferable Structural Mechanisms

- **Mechanism**: Keep an approved-gate queue per run and author, match explicit gate identity when available, and commit staged Outbox seals before a later interactive Approval Gate preempts an Agent's walk. **Eligibility Proof**: two-Gate and preempted-seal positive/negative 60fps and frozen fixtures in `src/store/__tests__/choreographyReplay.test.ts`; accepted `SIM-0014`.
- **Mechanism**: Tie elapsed time to store ingestion and gate the Active Now interval with a stable boolean rather than an array rebuilt each render. **Eligibility Proof**: `src/components/panels/__tests__/step3Components.test.tsx`, non-frozen `e2e/parity.spec.ts` and the live Chromium interval comparison, together with `SIM-0014`.
- **Mechanism**: Delegate PNG crops to isolated Pi visual passes and apply the two-round Challenger cap with a human circuit-breaker decision after consecutive `REVISE` verdicts. **Eligibility Proof**: this three-round cycle inspected 60 PNGs with zero persistent-session socket drops; owner triage preceded the final targeted repair. The visual hygiene charter was already updated in PR #36, so no duplicate contract edit belongs in this archive.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: Any future `factory-backfill` PR is limited to at most two independently attributable harness changes. This archive changes no shared Core rule or charter.
- **SIM Ledger Entry**: `SIM-0014` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl), accepted with a reconstructed prediction; the Strategist/Audit Pi model is evidenced while the implementation model is unknown.
- **Superseded Rules Removed**: Prior independent booleans for replay and Live were replaced by a dual-plane session, and event-type-only Thread/Output association by stable identities. No `ADR-0002` event was added or removed; Ara already pruned superseded queue memory.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0014` — gate/seal correlation and timer stability | `RC-DUAL-PLANE-GATE-CORRELATION-AND-SEAL-FLUSH` | `src/store/slices/runtimeSlice.ts`, `src/store/slices/replaySlice.ts`, `src/components/panels/WorkflowPanels.tsx` | Stable run/gate/Output identity, preemption-safe sealing and one active interval preserve live authority during replay and parallel Agent work. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: No new cue or removal in this archive. Ara already pruned superseded queue memory; executable fixtures protect the gate, archive and timer contracts. Per owner instruction, Issues #38–#40 and #6 remain ready but unqueued after Issue #31.
- **Product Roadmap Backfill**:
  - [x] Preserved owner-selected unqueued follow-up Issues #38–#40 and #6.
  - [x] Appended canonical `ADR-0002` events to `docs/factory/traces/issue-31.jsonl` (verified via `pnpm check:factory`).
  - [x] Appended accepted `SIM-0014` to `docs/factory/sim-ledger.jsonl`.
  - [ ] No additional factory-backfill Issue or Core rule change required in this archive.

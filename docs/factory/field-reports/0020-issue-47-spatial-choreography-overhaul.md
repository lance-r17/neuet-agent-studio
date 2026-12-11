# Field Report #0020 — Issue #47: Spatial Choreography Overhaul

- **Date**: 2026-12-11
- **Issue / PR**: `#47` / `PR #51` (squash merge `50c1b3a6c19886b6888a9bbc6ec0d23111cf0d1f`, 2026-12-11T15:40:21Z)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi)`, `Zoe (Creator · Phase A 7ace412, eight exclusive SVG/CSS/test paths; zero subsequent edits)`, `Kai (Builder · Phase B 50f2635 → 3e446d5 → 6b9857b → 064c1b1 → fe35088 → 474cb97)`, `Leo (Auditor · pi / openai-codex/gpt-6-sol, four rounds)`.
- **Cycle Metrics**: Gate 1 CLEAR; **0** manual implementation prompts; four audit rounds: R1 `REVISE` (`3e446d5`, isolated Challenger exposed live parity/fallback gaps) → Coordinator pre-audit catch at `6b9857b` (`RuntimeEvent.qa.completed.verdict` preserved strictly required in `064c1b1`) → R2 `PASS` (`064c1b1`) → owner Gate 2 human-comprehension addendum `e1642`/`e1647` → R3 `REVISE` (`fe35088`, intermittent 33px default-parallel sticky scroll offset) → R4 `PASS` (`474cb97`, persistent three-target `ResizeObserver`, passive native scroll and layout-commit synchronization) → owner final Gate 2 approval `e1764`. **1/2** isolated Fresh-Context Consensus Challenger rounds; **4** isolated visual sub-passes (**0** persistent-session PNG reads); **39/39** suites, **296/296** Vitest tests, **56/56** default-parallel Playwright E2E (five consecutive empty-HOME passes across Kai and Leo); CI run `48782026453` SUCCESS. **81** sorted actions; **18** URL keys; **2** fixed-position allowlist entries, **0** new `@media`/viewport units; **20/20** prior traces byte-exact; **0** private host/SQLite/UUID literals in release source/bundle.

## 1. What Worked Well

- **Disjoint art and runtime integration.** Zoe delivered eight pure-art SVG/CSS/test paths at `7ace412`; Kai integrated live/replay orchestration and UX without editing those Phase A paths. This preserved creative ownership and auditability while leaving the baseline trace corpus untouched.
- **Pre-audit schema guard.** Ara caught the missing strictly required `RuntimeEvent.qa.completed.verdict` before the Round 2 audit. The Aero-Probe fallback gained identity-accurate art without weakening the canonical event contract.
- **Owner-visible pacing and independent verification.** The first passing implementation was held at Gate 2 because even 2x replay was too fast to comprehend. The follow-up supplies 0.5x–4x with default 1x, proportional `targetBlock3xMs` active-event viewing windows of 5.62s–26.88s at 1x, while preserving `totalAxisPx = 2620.84` and 350ms `idle_fold`. After the scroll race, repeat default-parallel 56/56 E2E, CI, exact-head preview, evidence and owner approval remained separate gates.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: Overlapping live `output.archived` celebrations stranded clap poses. **Root Cause**: Per-track restoration independently overwrote a later active celebration; capture pre-first-celebration pose/facing once, then restore only when the last track expires, without clobbering an active Approval Gate.
- **Symptom**: Live Holo-Comms showed only the first 1400ms line. **Root Cause**: Replay authored multiple lines but live scheduling ignored subsequent dialogue; each multi-speaker line now advances on simulation time with a +600ms expiry for foreground callouts and paired Voice Projections.
- **Symptom**: A valid `audit_spec_grid` fallback lacked the Aero-Probe. **Root Cause**: The fallback constructed an incomplete identity visual branch while a pre-audit revision risked dropping `qa.completed.verdict`; both visual identity and the required event field are retained.
- **Symptom**: At Bottom Ara x2 expansion, parallel E2E occasionally measured 33px difference between `--nle-scroll-top` and actual `scrollTop`; WKWebView evidence included an extra 202px screenshot canvas. **Root Cause**: An observer torn down on layout changes missed a scroll/clamp under concurrent load; persistent three-target observation, native scroll and layout-commit synchronization closed the race. The `wkwebview-669` screenshot `clip` is now exactly 669×547 without altering its displayed pixels.

### Transferable Structural Mechanisms

- **Mechanism**: Treat overlapping transient cues as a shared state lifecycle: capture a pre-first-track baseline, expire the last track before restoring, and schedule each authored dialogue line on simulation time. Keep grounded QA fallback visuals and strict `qa.completed.verdict` together. Replay speed scales active-event dwell proportionally without changing the axis/idle folds; sticky ruler alignment uses one scroll authority with persistent body/rail/grid observation, native scroll and layout-commit updates, with painted-frame browser assertions. **Eligibility Proof**: positive/negative fixtures in `src/store/__tests__/personaChoreographyLiveParity.test.ts`, `src/components/timeline/__tests__/timelineWorkbenchIntegration.test.tsx`, `e2e/parity.spec.ts` and `e2e/mobile-shell.spec.ts`; accepted reconstructed `SIM-0019` records this mechanism.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: This archive adds one Field Report, one SIM ledger entry and one canonical trace. **0** shared `docs/factory/` protocol, adapter or charter edits; no new `factory-backfill` issue is warranted. Any future factory-backfill PR remains capped at two independently attributable harness changes.
- **SIM Ledger Entry**: Accepted reconstructed `SIM-0019` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl). `pi / openai-codex/gpt-6-sol` evidenced for Strategist and Audit; implementation models unknown.
- **Superseded Rules Removed**: None in shared factory contracts. Ticket-local transient cue lifecycle, single-line scheduler, QA fallback, pacing and scroll observer were revised in implementation, not promoted to static host rules.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0019` — transient cues and human-paced single-scroll choreography | `RC-CHOREOGRAPHY-TRANSIENT-PACING-SCROLL` | `src/store/slices/runtimeSlice.ts`, `src/engine/choreography.ts`, `src/components/timeline/StageTimelineDeck.tsx`, `e2e/{parity,mobile-shell}.spec.ts` | Multi-cue temporal parity, strictly typed QA event provenance and aligned human-readable replay need independent regression fixtures. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: None. Deterministic component and browser fixtures enforce the mechanism; no duplicated static rule in host memory.
- **Product Roadmap Backfill**:
  - [x] Archived Issue #47 canonical `ADR-0002` lifecycle in `docs/factory/traces/issue-47.jsonl`.
  - [x] Appended accepted `SIM-0019` to `docs/factory/sim-ledger.jsonl`.
  - [x] Recorded Field Report #0020. Next single-flight queue: #49 → #52 → #38 → #39 → #40 → #6.
  - [ ] No separate `factory-backfill` issue needed.

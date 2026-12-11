# Field Report #0019 — Issue #46: Dual-Dock Timeline Workbench and Mobile Split-Sheet

- **Date**: 2026-12-11
- **Issue / PR**: `#46` / `PR #50` (squash merge `f6779b97998a0d6a7a62caa39609ad0e01ce7d35`, 2026-12-11T05:46:11Z)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi)`, `Zoe (Creator · Phase A d4d83b48 → 39317cc → c3be952 → 957e581d; eight presentation/formatting paths)`, `Kai (Builder · Phase B 1f88a22 → 2b82bb5 → 07f0314 → a939d2b → 3ee9fa0 → c17ac2e → 86f1239 → 45253ca)`, `Leo (Auditor · pi, six rounds)`.
- **Cycle Metrics**: Gate 1 owner decision kept the `<480px` short-landscape predicate (`844×390` right 52% sheet, simulated `669×547` WKWebView bottom split). **0** manual implementation prompts; six audit rounds: R1 `REVISE` (`2b82bb5`) → R2 `PASS` (`07f0314`) → Gate 2 Design Addendum 1 (Torenno Pure NLE Strip, pure-stealth Idle Fold, Focus causality, 1:1 splitter) → R3 `REVISE` (`3ee9fa0`) → R4 `PASS` (`c17ac2e`) → Gate 2 Design Addendum 2 (Design A: 288px/276px zero-scroll fit, unclipped synchronized scroll, sticky Dec 01 and UTC clock, interval-union Active duration) → R5 `REVISE` (`86f1239`) → owner Circuit Breaker authorization of final micro-fix → R6 `PASS` (`45253ca`) → separate owner Final Gate 2 approval. **1/2** isolated Fresh-Context Consensus Challenger rounds; **6** isolated visual sub-passes (**0** persistent-session PNG reads); **36/36** suites, **274/274** Vitest, **54/54** Playwright E2E; CI `48720642802` SUCCESS; **81** sorted actions (+4 chrome setters), **18** URL keys (+`dock`), **2** fixed-position allowlist entries (no new viewport-media breakpoints); **19/19** existing trace JSONL files byte-exact; **0** private host/SQLite/UUID literals in public source or bundle.

## 1. What Worked Well

- **Disjoint presentation and shell ownership.** Zoe's additive typed views and UTC formatter remained separate from Kai's integrated layout, store and Stage framing. Each delivery/revision verified Phase A/B file boundaries; the baseline replay corpus and 19 traces remained immutable. The 81-action and 18-key fixtures guarded the public seam.
- **Gate 1 resolved reachable geometry, not device identity.** The owner chose `orientation === 'landscape' && visibleHeight < 480`, yielding a right-side 52% Timeline only at eligible short landscapes. The simulated `669×547` WKWebView case retained a clipped-to-root bottom sheet; no user-agent detection or fictional viewport height was needed.
- **Owner-controlled design convergence with independent audit.** After the initial two-stage touch and hit-target repairs, Gate 2 feedback added a pure NLE visual/interaction design and later real UTC/scroll/Logs constraints. The Circuit Breaker stopped automatic revision after the fifth audit found the cap/tick regression; the owner authorized one bounded final fix. Frozen-head R6 passed independent unit/browser/CI/evidence/preview checks before the owner separately approved merge.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: A first Mobile tap both previewed and selected a clip, while neighboring full-width clip slots intercepted most same-lane taps. **Root Cause**: Touch `pointerenter`/focus preview updated the prop before click; absolute wrappers remained hit-testable across the row. A press-start snapshot and pointer-inert slots with interactive child clips restored two-completed-tap semantics and real hit targets.
- **Symptom**: The 1:1 splitter jumped on drag and compact Mobile controls wrapped or let the playhead extend beyond `mobile_half`. **Root Cause**: The drag mixed percent and pixel coordinates; layout sizing and playhead geometry were checked without the constrained scroller. Float-percent `requestAnimationFrame` drag, responsive toolbar rows, synchronized scroller measurements and bounds tests closed these cases.
- **Symptom**: The `9×16` playhead cap clipped at `t=0` and covered the `06:56`/`06:56:45` first ruler tick. **Root Cause**: An unbounded percentage-positioned cap shared the hairline's edge coordinate and tick placement did not reserve cap clearance. R6 clamped the cap center to `[4.5px, axisWidth−4.5px]`, offset the stem, and priority-dodged first, trailing and intermediate tick labels. Literal DOM-rectangle checks across themes/docks/zoom now verify 0px cap/tick/date/tick overlap.

### Transferable Structural Mechanisms

- **Mechanism**: For multi-surface Timeline UI, keep touch intent from the completed gesture (snapshot at press-start, not hover/focus), make full-width presentation wrappers pointer-inert, and check real browser hit targets. Use one intrinsic scroll body with synchronized rail/ruler translation, float-percent splitter updates and measured playhead containment; derive Logs' `Active Xh Ym` by interval union, not summed overlapping blocks. At ruler edges clamp the cap independently of its 2px stem and dodge ticks against its real extent. **Eligibility Proof**: positive/negative fixtures in `src/components/timeline/__tests__/timelinePresentation.test.tsx`, `src/components/timeline/__tests__/timelineWorkbenchIntegration.test.tsx`, `e2e/parity.spec.ts` and `e2e/mobile-shell.spec.ts`; accepted `SIM-0018` records the reconstructed prediction.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: This archive writes one Field Report, one SIM ledger entry and one canonical trace. There are **0** shared `docs/factory/` protocol, adapter or charter changes; no `factory-backfill` issue is warranted. A later `factory-backfill` PR, if needed, remains capped at at most two independently attributable harness changes.
- **SIM Ledger Entry**: Accepted reconstructed `SIM-0018` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl). `pi / openai-codex/gpt-6-sol` is evidenced for Strategist and Auditor; implementation models remain unknown.
- **Superseded Rules Removed**: None in shared factory contracts. The ticket-local percent drag, touch-hover commit, pointer-intercepting wrappers and unbounded cap positioning were replaced by verified UI behavior, not by new host rules.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0018` — touch, scroll, splitter, Logs and ruler containment | `RC-NLE-TOUCH-SCROLL-AND-RULER-GEOMETRY` | `src/components/timeline/{TimelineClip,StageTimelineDeck}.tsx`, `timelineLayout.css`, `src/components/timeline/usePaneSplitter.ts`, `e2e/{parity,mobile-shell}.spec.ts` | Independent surfaces must preserve deliberate first-touch semantics, single scroll authority and readable edge labels under constrained geometry. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: None. Deterministic component and browser fixtures now enforce the mechanism without duplicating a static rule in host memory.
- **Product Roadmap Backfill**:
  - [x] Archived Issue #46 canonical `ADR-0002` lifecycle in `docs/factory/traces/issue-46.jsonl`.
  - [x] Appended accepted `SIM-0018` to `docs/factory/sim-ledger.jsonl`.
  - [x] Recorded Field Report #0019. The single-flight follow-on plan is Wave 3 Issue [#47](https://github.com/lance-r17/neuet-agent-studio/issues/47) → #49 → #38 → #39 → #40 → #6.
  - [ ] No separate `factory-backfill` issue needed.

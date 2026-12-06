# Field Report #0017 — Issue #42: Persona Choreography, Holo-Rigs and Context Carriers

- **Date**: 2026-12-06
- **Issue / PR**: `#42` / `PR #44` (squash merge `2ef8df4b39c137bee1c37355e7124d20519b3de0`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi)`, `Zoe (Creator · Phase A at c5b9e0489e023e084437357868f0ab0c9a101f95)`, `Kai (Builder · Phase B at aeda9e2 → 673aabe → bca6fcc)`, `Leo (Auditor · pi)`.
- **Cycle Metrics**: Two-phase Zoe → Kai branch adoption, **zero** Phase A edits in Phase B and its revisions · **2** Audit `REVISE` rounds (`aeda9e2`, `673aabe`) → owner Circuit Breaker triage on Item #42 → authorized final Revision 2 (`bca6fcc`) → Challenger-free Round 3 `PASS` · **0** manual implementation prompts · **2** human Approval Gates (Circuit Breaker triage and merge sign-off) · **2/2** isolated Fresh-Context Consensus Challenger rounds · **3** ephemeral visual inspections, **0** persistent-session PNG reads · **31/31** suites and **228/228** Vitest · **42/42** Playwright E2E · CI `47485891021` SUCCESS · **8/8** canonical controls report `0.00%` using `pixelmatch({threshold: 0.1})` (**6/8** raw-byte exact; two sub-threshold sparse differences).

## 1. What Worked Well

- **A clean two-Role production seam.** Zoe shipped four additive SVG/CSS/test paths for ephemeral Holo-Rigs and context-aware Dossier/Output carriers. Kai adopted that exact SHA and added the shared typed solver, navigation, live/replay scheduling and renderer mounting without editing a Phase A path, including both repair revisions.
- **Physical-first, context-aware staging.** Pure `composeSceneBeats` chooses reachable physical Stations before temporary rig Props. Unavailable Stations yield `holo_easel`, `fold_diff_rig`, `audit_spec_grid` or `citation_pinboard` with bounded obstacles, distinct approach positions and `u + v` depth order. Code, design, spec and audit carriers show typed context without changing the eight-event runtime wire, human Approval Gate authority or immutable historical Threads.
- **Audit converged through an explicit decision.** Round 1 caught live QA/relay partner divergence and a duplicated verdict stamp obscuring the audit rig. Revision 1 closed those defects. Round 2 found that a recipient Gate could erase an in-flight Dossier and that live task/tool execution still ignored a physical Station chosen by the solver. Ara stopped automatic repair after two `REVISE` rounds; the owner authorized one narrow repair and a Challenger-free Round 3. The final audit passed with 228/228 unit and 42/42 E2E tests, green CI, current-head evidence and reachable local/Tailscale preview. The owner separately approved Gate 2, then Ara completed ordered post-merge teardown.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: The foreground diagnostic stamp obscured the `audit_spec_grid`'s own verdict and nearby Agent in a frozen crop. **Root Cause**: A separate probe and scan overlay painted above the new depth-sorted rig. Suppress the redundant foreground glyph only while that rig owns the verdict; retain the physical-Station QA probe elsewhere.
- **Symptom**: Eight controls reported `0.00%` in the published table although two were not raw-byte identical. **Root Cause**: The measured contract uses `pixelmatch({threshold: 0.1})`, rounded to two decimals; `stage-daylight` Mobile differed at 170 sparse pixels and `inspector-cyber` Desktop at 1,052 sparse pixels below that threshold. Six controls were byte-exact. The visual audit disclosed this distinction rather than claiming eight exact-byte matches.

### Transferable Structural Mechanisms

- **Mechanism**: Use the same compiled physical-first `composeSceneBeats` Station/partner acts in live and replay. A shared live scheduler executes chosen approach and placement-keyed presentation overrides, checks current-plane reservations, and leaves authoritative `propState` unchanged. **Eligibility Proof**: `src/store/__tests__/personaChoreographyLiveParity.test.ts` positive and negative 60fps physical/rig/legacy fixtures, plus Stage and responsive E2E. This is part of accepted `SIM-0016`.
- **Mechanism**: Preserve the undelivered Dossier's run, Gate, Thread entry and source event in store-instance `suspendedDossierDeliveries` when an interactive recipient Approval Gate preempts handoff. On matching resolution, recompile against the current snapshot and deliver once, retaining `NEEDS YOU` during the Gate; purge on a new run or disposal. **Eligibility Proof**: the same regression suite covers before/after receipt, approval/revision, single Output, and cleanup. This is the second part of `SIM-0016`.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: The archive changes only the Field Report, SIM ledger and canonical Issue #42 trace, not shared factory contracts. Any later `factory-backfill` PR remains limited to two independently attributable harness changes.
- **SIM Ledger Entry**: Accepted `SIM-0016` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl) records a reconstructed prediction. The evidenced Strategist and Audit engine was `pi / openai-codex/gpt-6-sol`; implementation models are unknown, not inferred from Role or phase.
- **Superseded Rules Removed**: Zero host charter/memory rules superseded; `docs/factory/bots/` and `docs/factory/skills/` were untouched. The legacy live-only Station route and dropping pre-receipt handoffs were replaced by the shared live act scheduler and correlated Gate suspension. No new `ADR-0002` event was introduced.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0016` — dual-mode act and Gate recovery | `RC-LIVE-SOLVER-CONSUMPTION-AND-PREEMPTED-HANDOFF-SUSPENSION` | `src/engine/choreography.ts`, `src/store/slices/runtimeSlice.ts`, `src/store/__tests__/personaChoreographyLiveParity.test.ts` | Physical-first intent and a single correlated Dossier receipt must survive replay/live switching and an interactive Gate without changing authoritative room, Prop or Output state. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: None in this archive; the paired live/replay and Gate tests now enforce the structural lesson. No host charter sync or rule pruning is needed.
- **Product Roadmap Backfill**:
  - [x] Appended the verified canonical `ADR-0002` lifecycle in `docs/factory/traces/issue-42.jsonl`.
  - [x] Appended accepted `SIM-0016` to `docs/factory/sim-ledger.jsonl`.
  - [x] Left Issues #38 → #39 → #40 → #6 ready and unqueued, per owner sequencing.
  - [ ] No additional `factory-backfill` Issue required.

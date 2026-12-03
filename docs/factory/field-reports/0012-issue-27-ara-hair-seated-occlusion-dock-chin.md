# Field Report #0012 — Issue #27: Ara Hair, Seated Occlusion & MobileDock Chin

- **Date**: 2026-12-03
- **Issue / PR**: `#27` / `PR #33` (squash merge `3ca4504fd9703037bdf0f31afcbfcfd5d648d114`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist)`, `Zoe (Creator)`, `Kai (Builder)`, `Leo (Auditor · pi)`
- **Cycle Metrics**: `0` Audit `REVISE` rounds (`Round 1 PASS`) · `0` manual Agent prompts · `1` isolated Pi Fresh-Context Consensus Challenger (`NONE` blocking) · `1` owner Gate 2 merge sign-off

## 1. What Worked Well

- **WS1 — theme-scoped hair parity.** Removing Ara's `#d97757` beret from `THEMES.watercolor.ara` kept the watercolor hair consistent with Daylight and Cyber, while Remi's watercolor `#7ca37e` cap remained. Three controls (Ara in Daylight and Cyber, Remi in Watercolor) showed `0.00%` pixel delta; the front portrait and watercolor stage crops changed only where intended.
- **WS2 — Probe-First calibrated seating.** Zoe captured 2×–3× Before crops, compared two `pixelmatch` candidates, and selected Candidate B (`2.86px` sofa cushion lip and `6.08px` swivel clearance). A shared `src/engine/seatGeometry.ts` projection computes the Agent's legs, shoes, torso and cushion occlusion relative to calibrated furniture across `sit_desk` (`NW`/`NE`) and `sit_sofa` (`SW`/`SE`) in the lounge sofa and focus chair Stations. Removing the legacy `translate(0, 27)` torso offset from `AgentSprite.tsx` kept the painted Agent aligned with its Slot and hit target. Positive/negative tests cover SVG paint order and dual occupancy.
- **WS3 — theme-matched native chin and quiet viewport recovery.** Physical pre-fix iOS Chrome (`CriOS`) dual-monitor telemetry showed `inner=669x547`, `client=871x547`, `vv=669x547`, and `outer=669x871`: a Cyber dock `#141126` over native `#0b0914` and a Daylight dock `#ffffff` over grey `#e6e8ec`. Kai added `--chrome-surface-solid`, `body[data-viewport-mode="mobile"]`, one dynamic `<meta name="theme-color">`, and visible-bounds re-sync on `pageshow`, `focus`, `visibilitychange`, `orientationchange`, and optional `screen.orientation.change`, with RAF and `120ms`/`300ms` settle passes. Quiet-metrics Vitest and Playwright simulation (`setSimulatedVisualViewport({ emitEvents: false })`) covered no-resize wakeups. PR #33 had `153/153` Vitest, `28/28` E2E, `14` paired `ui-evidence/pr-33` scenes and CI run `47150927404` SUCCESS. Leo independently returned Round 1 `PASS` after one nonblocking challenger pass; the owner approved Gate 2 and Ara completed the six-step teardown.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: A container-internal request to the userspace Tailscale address `100.126.68.91:5173` returned empty/refused even though external tailnet peers could reach the preview. **Root Cause**: Container loopback routing for the userspace `tailscaled` endpoint differs from external tailnet ingress. `preview-preflight.sh` verifies `127.0.0.1` with the Tailscale Host header; it cannot substitute for the owner's real-device Gate 2 check. This environment-specific routing observation does not establish a product regression.
- **Symptom**: Phase 1's intended watercolor Ara beret removal initially conflicted with a pre-existing E2E expectation. **Root Cause**: The old `e2e/parity.spec.ts:642` fixture expected the removed watercolor beret. Ara explicitly authorized Zoe to update that expectation during Phase 1 so its verification was green before Kai's sequential Phase 2 handoff.
- **Symptom**: Physical Before telemetry and simulated After evidence had different trust boundaries. **Root Cause**: Chromium can reproduce the measured `CriOS` width/height divergence but cannot emulate the native under-page compositor. The owner retained the physical-device Gate 2 verification rather than treating Host-header preflight or missing physical After screenshots as an Audit `REVISE`. No host charter or skill contracts changed, and no post-merge `MEMORY.md` removals were needed.

### Transferable Structural Mechanisms

- **Mechanism**: Derive Agent pose coordinates from shared calibrated furniture geometry and inspect Probe-First 3× crops, rather than tune pixel offsets independently for every Slot and furniture-facing variant. **Eligibility Proof**: deterministic projection and dual-occupancy fixtures in `src/engine/__tests__/seatGeometry.test.ts` and `src/components/sprites/__tests__/agentSpriteSeating.test.tsx`, paired with Candidate A/B `pixelmatch` crops; accepted `SIM-0011`.
- **Mechanism**: Test viewport lifecycle wakeups with quiet visual-viewport mutations (`{ emitEvents: false }`, `vi.useFakeTimers()`) and CSS-to-meta theme-color parity. Synthetic `resize` events can mask real `WKWebView` stale dimensions when a page resumes or rotates without resizing. **Eligibility Proof**: `src/hooks/__tests__/useViewportModeLifecycle.test.ts`, `src/components/__tests__/mobileDockThemeSync.test.tsx`, and `e2e/mobile-shell.spec.ts`; accepted `SIM-0011`.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: Any subsequent `factory-backfill` PR remains limited to at most two independently attributable harness changes; this archival record changes no shared contract. The accepted `SIM-0011` records one joint geometry/viewport test-design hypothesis, not a claim that this UI implementation is a factory-backfill PR.
- **SIM Ledger Entry**: `SIM-0011` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl) is `accepted`, with reconstructed prediction and `providerModel: "pi / openai-codex/gpt-6-sol (Audit); implementation model unknown"`.
- **Superseded Rules Removed**: No shared factory rules or personal memory lines were retired. The obsolete Ara watercolor beret expectation in `e2e/parity.spec.ts` and legacy `translate(0, 27)` sofa torso offset were replaced in PR #33.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0011` — shared geometry and quiet lifecycle fixtures | `RC-QUIET-VIEWPORT-AND-SLOT-PROJECTION` | `src/engine/seatGeometry.ts`, `src/hooks/useViewportMode.ts`, `e2e/support/simulateWkWebView.ts`, theme-sync tests | Explicit furniture projection and silent-event viewport tests expose clipping and stale recovery without relying on pixel guesses or artificial resize triggers. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: None required; the existing dated conditional audit-card and animated-store cues remain valid. No static tests were copied into personal memory.
- **Product Roadmap Backfill**:
  - [ ] No separate follow-up Issue required for these completed WS1–WS3 fixes; physical `CriOS` confirmation was reserved for owner Gate 2.
  - [x] Append canonical `ADR-0002` events to `docs/factory/traces/issue-27.jsonl` (verify with `pnpm check:factory`).
  - [x] Append accepted `SIM-0011` to `docs/factory/sim-ledger.jsonl`.

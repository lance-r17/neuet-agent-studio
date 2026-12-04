# Field Report #0014 — Issue #32: Single-Row Command Dock

- **Date**: 2026-12-04
- **Issue / PR**: `#32` / `PR #35` (squash merge `202797e2bd57af657d91839d5ea0298c6873830c`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist)`, `Zoe (Creator — skipped by Spec)`, `Kai (Builder)`, `Leo (Auditor · pi)`
- **Cycle Metrics**: `0` Audit `REVISE` rounds (`Round 1 PASS`) · `0` manual prompts · `1` isolated Pi Fresh-Context Consensus Challenger (`0` blocking) · `1` ephemeral visual-inspection pass (`0` PNG payloads in persistent Audit session) · `1` owner Gate 2 merge sign-off

## 1. What Worked Well

- **One target, one command row.** Desktop `BottomCommandDock` now fits the segmented `@Squad` / selected `@Agent` target, prompt, Presets, Run, and camera controls in a ~48px row, compacted by `@container desktop-shell (max-width: 1279px)`. Mobile collapsed `mobile-stage-command-bar` fits Fit, segmented target and Prompt, plus zoom controls in a single row. The duplicated `QuickDispatchBar` was retired from Desktop, Mobile, `StageHud`, and `IsoCanvas`; `pnpm check:exports` found no unused exports. The Inspector now owns all five Station shortcuts, including Arcade (`prop_arcade`); the compact `lshape` Floorplan retains the Command Desk fallback and explanatory toast.
- **Explicit disclosure and target continuity.** A single `CommandPopoverKind` discriminator separates the `@Agent` switcher (active Squad Agents with portraits and Roles) from Presets (two Scenarios and 14 Factory Sprint Replays). The exact 61 public store action names remain intact. Atomic `selectAgent` / `setCommandMention` synchronization preserves `@Squad` continuity and aligns the selected Agent, Inspector, and prompt target; replay restoration validates a removed replay-only Agent before Run can dispatch. `IsoCanvas` measures `bottomChromeReserve` for `clampApprovalCardPosition` rather than trusting a two-row constant.
- **Independent evidence and human sign-off.** Round 1 Audit passed against frozen `eb09a6f` with 164/164 Vitest, 32/32 Playwright E2E, CI run `47260332742` SUCCESS, canonical Before/After evidence, an isolated challenger with no blocking counterexamples, and local/Tailscale preview preflight. An ephemeral visual-inspection pass returned text-only crop observations; no PNG payload entered Leo's persistent group session. The owner approved Gate 2, and Ara completed the post-merge teardown before this archive.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: Two first-attempt ephemeral Audit sessions inherited `pi/kimi-coding/kimi-for-coding` and received HTTP 429 before returning observations. **Root Cause**: An implicit Agent launch model differed from the mandated `pi/openai-codex/gpt-6-sol`; Leo stopped both attempts and retried their same tasks with that explicit model. The Audit engine remained `pi`; no fallback engine was substituted.
- **Symptom**: At Desktop 1024×664 the Inspector Station row is partly below its initial scroll fold. **Root Cause**: The compact Inspector scrollport is shorter than its content; `.desktop-inspector-dock__body` has `overflow: auto`. Live Chromium confirmed Arcade becomes wholly visible after 16px scrolling and remains clickable. This is a local discoverability observation, not a lost Station control.
- **Symptom**: Loading many PNGs into a persistent Pi Audit transcript previously risked `UND_ERR_SOCKET` connection failures. **Root Cause**: Inline multimodal payloads inflated persistent context. Isolated visual inspection returned text findings only; the separate Leo visual-hygiene charter patch remains queued for after this cycle, before Issue #31.

### Transferable Structural Mechanisms

- **Mechanism**: Derive Approval Gate clearance from measured bottom chrome and use one disclosure discriminator plus atomic Agent-target normalization across Floorplan selection, switcher choice, and replay restore. **Eligibility Proof**: Positive/negative fixtures in `src/store/__tests__/workspaceStoreRegression.test.ts`, `src/engine/__tests__/agentRuntime.test.ts`, `e2e/parity.spec.ts`, and `e2e/mobile-shell.spec.ts`; accepted `SIM-0013` records the reconstructed prediction.
- **Mechanism**: Inspect large visual matrices in isolated, short-lived Pi contexts and return text measurements to the persistent Auditor session. **Eligibility Proof**: This cycle completed 14 Before/After scene reviews without loading PNGs into the persistent group transcript; track the charter update separately rather than changing the product contract in this archive.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: Future `factory-backfill` PRs remain capped at two independently attributable harness changes. This archival record changes no shared contract; the queued visual-hygiene charter update is separate from `SIM-0013`.
- **SIM Ledger Entry**: `SIM-0013` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl), accepted with `predictionType: reconstructed`; the evidenced Pi Audit model is distinct from the unknown implementation model.
- **Superseded Rules Removed**: The duplicated two-row command/Station shortcut surface and its hardcoded clearance assumption were retired in PR #35; no Core factory rule or host charter changed in that PR.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0013` — measured clearance and target sync | `RC-MEASURED-CHROME-RESERVE-AND-TARGET-SYNC` | `CommandBarComposer`, `chromeSlice`, `runtimeSlice`, `IsoCanvas` | Measured chrome, a single disclosure kind, and atomic target validation prevent overlap and silent wrong-Agent dispatch without expanding the public action surface. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: No additional memory change in this archive; the separate Leo visual-hygiene charter action is queued before Issue #31. Executable store, replay and viewport invariants remain in tests rather than duplicated personal memory.
- **Product Roadmap Backfill**:
  - [x] Kept the separate post-Issue #32 Leo visual-hygiene charter action queued before Issue #31.
  - [x] Appended canonical `ADR-0002` events to `docs/factory/traces/issue-32.jsonl` (validated by `pnpm check:factory`).
  - [x] Appended accepted `SIM-0013` to `docs/factory/sim-ledger.jsonl`.
  - [ ] No additional product Issue was opened for the scrollable compact Inspector observation.

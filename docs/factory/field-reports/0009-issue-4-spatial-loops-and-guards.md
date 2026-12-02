# Field Report #0009 — Issue #4: A+B+C 2.5D Spatial Loops, Execution Fields, Output Outbox & Topology Guards

- **Date**: 2026-12-02
- **Issue / PR**: `#4` / `PR #25` (squash merge `b86100e`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · antigravity owner-approved fallback, Item #17)`, `Zoe (Creator)`, `Kai (Builder)`, `Leo (Auditor · antigravity owner-approved fallback, Item #17)`
- **Cycle Metrics**: `1` Audit `REVISE` loop (`c815656` → `5b51c76`) · `0` Gate 2 revision loops (`1` Gate 2 UX clarification Q&A) · `0` manual approval prompts across all `3` child-worker passes (`Zoe` Phase 1 `0` + `Kai` Phase 2 `0` + `Kai` Audit Rev 1 `0`) · `0` Hard Rule 12 quota interruptions

## 1. What Worked Well

- **Zero-conflict 2-phase split (`Zoe` Phase 1 → `Kai` Phase 2) via Hard Rule 7**: *Zoe* shipped the strictly additive 2.5D Ligne Claire SVG visual kit (`11` domain types, `9` `SpatialLoopOverlays` components, `OutputOutboxStation`, `.anim-dash`/`.anim-field-pulse` CSS, `11` SSR tests) at `3a1e128` (`0` prompts, `94/94` Vitest, `19/19` E2E, `knip` `0`, `zero-emoji` `0/51`) with zero running-UI delta. *Kai* adopted `origin/feat/issue-4-spatial-loops-and-guards` via Hard Rule 7 (`git fetch origin && git reset --hard origin/<branch>`) and wired `spatialLoops.ts` (4-neighbor BFS `isFloorplanConnectedAfterRemoval`, 9-capability `resolveStationByCapability`, Loops 01–06), `outbox_grp` in `ROOM_BLUEPRINTS.maker`, generic `role === 'auditor'` non-evicting partner pairing, `?loop=` deterministic harness, `105/105` Vitest, `22/22` E2E, and `ui-evidence/pr-25` with **`0` merge conflicts and `0` manual approval prompts**.
- **Hard Rule 9 multimodal PNG inspection caught 2 real stage-badge visual defects before Gate 2**: Even after all `105/105` Vitest, `22/22` E2E, and Hard Rule 11/13 checks passed at `c815656`, *Leo*'s multimodal PNG audit caught:
  1. Duplicate & double-occluded `FUZZ RIG · 99.6% SAFE` pills in `Arcade & Supply` (floor pill clipped by `OutputOutboxStation`, cabinet pill painted under Finn's cap & `AgentBubble`).
  2. Cyber-theme `StandingWhiteboard` `LIVE RAG` pill sitting in lower-`sortDepth` `#depthSortedLayer` directly underneath Remi's pink hair and glowing cyan lightbulb `AgentBubble`.
  *Kai*'s retained-session Audit Revision 1 (`5b51c76`, `0` prompts) deduplicated both badges into `<g id="stageBadgeForegroundLayer">` above `#depthSortedLayer`, lifted `QA PASS` to `z=36`, and added `?loop=all` (`daylight` + `cyber`) Playwright `count === 1` + pairwise `boundingBox()` assertions against `[data-agent-bubble]` and `OutputOutboxStation` at `1440×900` & `1024×664`. *Leo* confirmed crisp separation at 2×–3× zoom and consecutive-After `pixelmatch` (`0.000%` on `role-codex-desktop`).
- **Hard Rule 13 & Hard Rule 11 stayed 100% intact across a `+5229/-141` 28-file feature**: `viewportContainmentGate.test.ts` remained untouched at its exact 2-entry allowlist (`F1` + `F9`), `StageHud.tsx` (`QuickDispatchBar`) stayed at 5 pills (`Relay Dossier` and `Outbox (#8)` placed in-flow inside `InspectorPanelContent`), and `layering.test.ts`, `knip` (`0`), and `check:zero-emoji` (`0/52`) all passed cleanly.
- **GLOSSARY & Roster discipline enforced upfront by *Miro***: Reconciled `Output Outbox` / `OUTPUT #N · Verified Archive` (eliminating `"Deliverable"` and opportunistic legacy `"aura"`/`"brief"` strings) and enforced generic `role === 'auditor'` pairing so reassigned Auditors work identically to `ace` and `finn`.

## 2. Coordination & Runtime Friction Observed

- **Symptom**: On Pass 1 (`c815656`), stage status pills rendered inside `#executionFieldLayer` (below `#depthSortedLayer`) or inside furniture `<g>` nodes (lower `sortDepth` than foreground sprites) were overlapped by standing Agents, `AgentBubble`s, and adjacent stations.
  **Root Cause**: Status pills anchored to floor or back-wall furniture cannot guarantee visual clearance when depth-sorted with standing sprites. Elevating all active stage readout pills to `#stageBadgeForegroundLayer` above `#depthSortedLayer` and asserting pairwise `boundingBox()` non-overlap against `[data-agent-bubble]` resolved the class of bug permanently.
- **Symptom**: During Gate 2 live preview, our owner asked what `Relay Dossier` and `Outbox (#8)` do because (a) `Relay Dossier` auto-picks the first different-Role Agent with no recipient reaction after its 2.2s flight, and (b) on the default 3-room `lshape` Floorplan (`Arcade & Supply` absent), `Outbox (#8)` falls back to `Command Desk` while firing the emerald relay simultaneously with walking.
  **Root Cause**: Issue `#4` intentionally scoped `Thread`/`Outputs` UI and multi-step scenario playback to Issue `#5`, leaving standalone Inspector demo buttons understated on compact 3-room layouts. Logged as a concrete UX backfill note on Issue `#5`.
- **Symptom**: `orca terminal close` / `orca terminal create` CLI flags differed from an earlier `terminal run` invocation during post-merge port `5173` handoff.
  **Root Cause**: Minor Orchestrator CLI invocation typo (`orca terminal close --terminal <id>` and `orca terminal create --worktree ... --command ...` are the canonical commands); recovered immediately without affecting teardown cleanliness.

## 3. Backfill Actions into Neuet Agent Studio

- **Bot `MEMORY.md` Updates**:
  - `Ara (Orchestrator)`: During post-merge port `5173` handoff, use `orca terminal close --terminal <id>` and `orca terminal create --worktree path:<repo> --title "neuet-studio (5173 · main)" --keep-open --command "pnpm dev --host 0.0.0.0 --port 5173 --strictPort"`.
  - `Miro (Strategist)`: Always place stage-anchored status pills (and Issue `#5` camera-anchored `NEEDS YOU` Approval Gate cards) in `#stageBadgeForegroundLayer` above `#depthSortedLayer` with explicit `[data-agent-bubble]` pairwise `boundingBox()` E2E assertions in the Spec Dossier.
  - `Zoe (Creator)`: Never paint active stage status pills inside `#executionFieldLayer` or back-wall furniture `<g>` groups where standing sprites and `AgentBubble`s have higher `sortDepth`; export foreground-layer badge components for `#stageBadgeForegroundLayer`.
  - `Kai (Builder)`: Keep strictly 1 canonical DOM instance per stage status pill inside `#stageBadgeForegroundLayer` above `#depthSortedLayer` and pair it with Playwright `count === 1` + pairwise `boundingBox()` checks against `[data-agent-bubble]` and adjacent stations across `1440×900` & `1024×664`.
  - `Leo (Auditor)`: When multimodally auditing stage-anchored overlays/pills (including Issue `#5` `NEEDS YOU` cards), inspect 2×–3× crops across Daylight and Cyber specifically for sprite-hair, `[data-agent-bubble]`, neon-sign, and adjacent-station collisions.
- **Product Roadmap Backfill** *(check all applied)*:
  - [x] Posted `Relay Dossier` / `Outbox` UX discoverability & `#stageBadgeForegroundLayer` non-overlap backfill note on **Issue `#5`**
  - [x] Appended sprint trace to `docs/factory/traces/issue-4.jsonl` for Issue `#5` / `<IsoCanvas>` replay
  - [ ] No `sync-nas-bots.sh` run needed (zero edits to `docs/factory/bots/` or `docs/factory/skills/`)
  - [ ] No new `factory-backfill` issue needed (Single-Flight Queue is clear for **Issue #5**)

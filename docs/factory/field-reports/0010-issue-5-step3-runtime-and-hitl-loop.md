# Field Report #0010 — Issue #5: Step 3 Approval Gate Overlay, Thread/Outputs Sidebar & `@Agent` Dispatch via `MockScenarioAdapter`

- **Date**: 2026-12-03
- **Issue / PR**: `#5` / `PR #26` (squash merge `cfb55ed`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · antigravity owner-approved fallback, Item #19)`, `Zoe (Creator)`, `Kai (Builder)`, `Leo (Auditor · antigravity owner-approved fallback, Item #19)`
- **Cycle Metrics**: `1` Audit `REVISE` loop (`93623d0` -> `9a79b80`) · `0` Gate 2 code revision loops · `0` manual approval prompts across all `3` child-worker passes (`Zoe` Phase 1 `0` + `Kai` Phase 2 `0` + `Kai` Audit Rev 1 `0`) · `1` Hard Rule 12 Auditor usage-limit pause (owner chose to wait for Orca auto-continue cooldown lift)

## 1. What Worked Well

- **Stage 2 Visual Self-Observation Bridge shipped cleanly with `0` merge conflicts and `0` manual approval prompts**: *Miro* synthesized all 4 user stories plus all 6 accumulated Factory Backfill Notes (`#0000`, `#0001`, `#0006`, `#0007`, `#0008`, `#0009`) into a conflict-free 2-phase architecture. *Zoe* delivered 6 strictly additive UI/overlay files at `3f37235` (`115/115` Vitest, `22/22` E2E, `0` prompts), and *Kai* adopted `origin/feat/issue-5-step3-runtime-and-hitl-loop` via Hard Rule 7 to ship `agentRuntime.ts`, static `import.meta.glob` `factoryTraceLoader.ts` (all 10 `docs/factory/traces/issue-*.jsonl` files), timer-free `MockScenarioAdapter`, two-tier `softObstacles` `getScreenCTM()` `NEEDS YOU` clamping, `MobileShell` `isTextEntryElementFocused` virtual-keyboard guard, `127/127` Vitest, and `25/25` Playwright E2E (`+8705/-70` across `26` files).
- **Independent Stage 3 Audit (`Leo`) caught 2 deep P0 state-machine bugs that `autoAnimate: false` unit tests missed**:
  1. Under live `60fps` `autoAnimate: true`, `2.2s` `dossier.relayed` flights landed `120-640ms` *after* `hitl.requested` paused at `awaiting_approval`, overwriting `miro.status` from `'NEEDS YOU'` to `'RECEIVED DOSSIER'` and popping `'DOSSIER RECEIVED'` over the paused **Approval Gate**.
  2. Multi-gate historical Factory sprint replays (`factory_issue_23`) mounted dead mid-sprint `NEEDS YOU` cards, stripped historical `hitl.resolved` Gate 2 revision rounds from `Thread`, and dropped user `Revision vN Updates` feedback on `output.archived`.
  Audit Revision 1 (`9a79b80`, `0` prompts on retained session `ctx_60912466872d`) fixed all `R1`-`R5` findings (including `\bworkers?\b`/`\bsprites?\b` trace scrubbing and Mobile `SnapSheet` / Desktop `spliceMode` Hard Rule 11 guards), verified green on re-audit (`Verdict: PASS`).
- **Two-tier `softObstacles` + 2x crop inspection kept HTML `NEEDS YOU` cards clear of SVG Agents**: *Kai*'s initial 2x crop check (`962e0d9` -> `93623d0`) caught `approval-gate-card` overlapping `Ara`'s hair on Mobile HITL & Desktop `factory4`, adding `#isoSvg [data-agent]`/`[data-agent-pill]`/`qa-scan-stamp-*` `softObstacles` avoidance before Audit.
- **Hard Rule 13 & pure 7-bit ASCII Desktop Island contracts held 100% intact**: `viewportContainmentGate.test.ts` stayed at its exact 2-entry allowlist (`F1` + `F9`), `desktopIslands.test.tsx` pure ASCII / zero-`store` / zero-`innerHTML` checks stayed green, and `space-edit-watercolor` + `role-codex` Mobile `ui-evidence/pr-26` controls held at **`0.00%`**.

## 2. Coordination & Runtime Friction Observed

- **Symptom**: After `NAS Auditor (Leo)` hit an Antigravity usage limit during Stage 3 Audit (`16:33Z`) and our owner topped up/reset the limit (`16:39Z`), Orca's session-level cooldown lock continued holding Leo's Bot Group chat for ~50 minutes, and `orchestration send` from inside the Bot Group could not route to Leo's Home Chat outside the room.
  **Root Cause**: Bot Group peer routing is room-scoped by design, and session auto-continue timers hold the room session until Orca's backoff window expires. Waiting per our owner's Hard Rule 12 choice allowed Leo's room chat to resume cleanly and catch all `R1`-`R5` findings.
- **Symptom**: Post-rebuild Playwright headless Chromium stalled on `http://deb.debian.org` pulling ~81 MB of recommended font/Xvfb packages, and container restarts cleared background port `5173` Vite PTYs.
  **Root Cause**: Ephemeral container OS libraries and PTY processes reset across devcontainer restarts; switching apt to `https://deb.debian.org` with `--no-install-recommends` restored the 13 shared libraries rapidly, and `pnpm preview:preflight` caught the downed port `5173` PTY immediately during Audit.

## 3. Backfill Actions into Neuet Agent Studio

- **Bot `MEMORY.md` Updates**:
  - `Ara (Orchestrator)`: Inside an Orca Bot Group, `orchestration send` cannot route to a peer bot's Home Chat outside the room; if a room session stays locked on usage-limit cooldown after reset, offer a fresh read-only Hard Rule 12 fallback worker or wait for Orca's auto-continue.
  - `Leo (Auditor)`: Always test animated store choreographers under `createWorkspaceStore({ autoAnimate: true })` at `60fps` (not just `autoAnimate: false` instant snaps) so in-flight relays cannot overwrite paused `NEEDS YOU` Approval Gate state.
- **Product Roadmap Backfill** *(check all applied)*:
  - [x] Posted Stage-3 `LiveSseAdapter` archive-relay guard, per-credential cooldown decoupling, and Playwright HTTPS `--no-install-recommends` backfill note on **Issue `#6`**
  - [x] Appended sprint trace to `docs/factory/traces/issue-5.jsonl` (self-replayable in `MockScenarioAdapter`!)
  - [ ] No `sync-nas-bots.sh` run needed (zero edits to `docs/factory/bots/` or `docs/factory/skills/`)
  - [ ] No new `factory-backfill` issue needed (Single-Flight Queue is clear for **Issue #27** / **Issue #6**)

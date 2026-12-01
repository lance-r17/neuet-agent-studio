# Field Report #0005 — Issue #18: Full-Bleed Desktop Spatial Canvas + Asymmetric Floating Islands & Mockup Chrome Retirement

- **Date**: 2026-12-01
- **Issue / PR**: `#18` / `PR #19` (squash merge `5366469`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist)`, `Zoe (Creator)`, `Kai (Builder)`, `Antigravity Fallback Auditor` *(owner-authorized fallback after `Leo (Auditor)` hit `pi`/Kimi `429` monthly quota)*
- **Cycle Metrics**: `1` audit `REVISE` → `PASS` revision loop · `2` human prompts (Auditor quota fallback unblock + Gate 2 Merge approval; Gate 1 clear)

## 1. What Worked Well

- **Multimodal visual PNG inspection caught a real layout regression that static E2E assertions missed**: All `61/61` Vitest tests, `9/9` Playwright E2E tests, `knip`, `zero-emoji`, and CI passed on initial PR #19 (`249b0d9`), yet visually inspecting `space-edit-watercolor-desktop.png` exposed `EnvironmentIsland`'s `desktop-build-panel` and `desktop-help-popover` (`z-30`) stacking directly over the open `FloatingInspectorDock` (`z-[26]`), causing ghost bleed-through and an unreachable `Close` button.
- **Fast 1-shot surgical fix + permanent regression guard**: *Kai* resolved all 4 `REVISE` items in a single **0-prompt** follow-up (`be2835f`, `13 min`): `.desktop-right-column` flex layout + Space Edit auto-yielding `FloatingInspectorDock` + permanent 7-surface pairwise `boundingBox()` overlap guard (`assertZeroDesktopSurfaceOverlap`) at `1440×900` and `1024×664`.
- **Zero-regression `<MobileShell>` isolation proved quantitatively**: `e2e/mobile-shell.spec.ts` remained 100% unmodified (`0` lines changed), and `pnpm ui:evidence` reported **`0.00%` pixel diff across all 5 Mobile control scenes** (Daylight, Watercolor, Blueprint, Edit, Inspector).
- **Hard Rule 10 retained-session reuse held at `0` approval prompts across both Phase 2 and Audit Revision 1**: *Kai* executed both the initial Phase 2 build (`249b0d9`) and Audit Revision 1 (`be2835f`) with **`0` manual approval prompts** via retained `antigravity` sessions, confirming the huge ergonomic win of session reuse.
- **Clean parallel-safe file ownership split (Zoe → Kai)**: *Zoe* delivered 10 disjoint files (`DesktopInspectorTab` in `src/engine/types.ts`, 4 new vector icons → 89 total, 4 pure presentational Desktop islands under `src/components/desktop/`, 3-theme CSS, and `desktopIslands.test.tsx`) before *Kai* wired `src/App.tsx`, deleted `TopHeader.tsx`, retired legacy sidebars/HUDs, and shipped `ui-evidence/pr-19` with zero merge conflicts.

## 2. Coordination & Runtime Friction Observed

- **Symptom**: `toBeVisible()` E2E assertions passed despite a visible right-column floating-island overlap in Space Edit / Help modes (`249b0d9`).
  **Root Cause**: Playwright's `toBeVisible()` checks non-zero bounding boxes and CSS visibility, not whether two `position: fixed` / `absolute` overlays intersect each other. Solved permanently for Desktop via pairwise `boundingBox()` checks in `e2e/parity.spec.ts` and tracked for canonization in Issue `#20`.
- **Symptom**: `NAS Auditor (Leo)` (`pi` / Kimi) failed mid-cycle with `429 exceeded_current_quota_error` ("reached your monthly usage limit for this billing cycle").
  **Root Cause**: Both `pi`-backed roles (`Miro` and `Leo`) share one Kimi billing quota with no documented cross-engine fallback procedure in `docs/factory/README.md`. Escalated cleanly via `Needs you` on Item `#11`; owner authorized an independent read-only `antigravity` fallback audit worker. Tracked for protocol canonization in Issue `#20` (and owner reminded to switch `pi`'s provider/model or top up Kimi before Issue `#3`).
- **Symptom**: Fresh-session `antigravity` tool approvals still triggered **14** manual prompts during *Zoe*'s Phase 1 build (vs `0` on *Kai*'s retained sessions).
  **Root Cause**: Known fresh-session `antigravity` behavior (already logged on Issue `#6`); mitigated whenever work stays on a retained session per Hard Rule 10.
- **Symptom**: Hard Rule 9's `< 5%` pixel-diff wording assumes additive tweaks, whereas intentional full-viewport Desktop redesign PRs legitimately produce `> 5%` diff on Desktop while holding `0.00%` diff on untouched Mobile control scenes.
  **Root Cause**: Rule 9 lacked an explicit "Redesign PR Control Clause" distinguishing intentional redesigned surfaces from untouched control surfaces. Tracked in Issue `#20`.

## 3. Backfill Actions into Neuet Agent Studio

- **Bot `MEMORY.md` Updates**:
  - `Ara (Orchestrator)`: Multimodal visual inspection of `ui-evidence/pr-<N>` PNGs is mandatory before Gate 2; if `Leo`/`Miro` (`pi`) hits a `429` quota error, escalate via `Needs you` for an owner-authorized independent fallback worker rather than skipping audit.
  - `Zoe (Creator)`: Floating surfaces sharing a viewport edge (e.g., top-right controls + collapsible panels + inspector) must coordinate through a shared flex container or mutually exclusive layout state rather than independent overlapping `position: fixed` coordinates.
  - `Kai (Builder)`: Never rely solely on `toBeVisible()` for floating overlays—pair with `boundingBox()` pairwise non-overlap assertions across `1440×900` and `1024×664`, and use `desktop` + `mobile` control scenes in `pnpm ui:evidence` to verify `0.00%` diff on untouched shells.
  - `Miro (Strategist)` & `Leo (Auditor)`: Deferred until `pi`/Kimi quota is restored or `pi` switches model/provider (captured in Issue `#20`).
- **Product Roadmap Backfill** *(check all applied)*:
  - [x] Opened `factory-backfill` Issue `#20` (*Pairwise Bounding-Box E2E Guard, Redesign-PR Control Clause & Cross-Engine Quota Fallback*)
  - [x] Appended sprint trace to `docs/factory/traces/issue-18.jsonl` for Issue `#5` / `<IsoCanvas>` replay

# Field Report #0003 — Issue #14: Mobile-Responsive Shell, Selected-Only Nameplates & Visual PR Evidence

- **Date**: 2026-12-01
- **Issue / PR**: `#14` / `PR #15` (squash merge `274f177`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist)`, `Zoe (Creator)`, `Kai (Builder)`, `Leo (Auditor)`
- **Cycle Metrics**: `2` real-device Gate 2 revision loops (`0` audit-rejected revisions) · `1` human Approval Gate (Gate 1 clear; Gate 2 iterated twice on iPhone Duo live preview)

## 1. What Worked Well

- **Automated Single-Flight Queue Poll**: `factory:queued` → `factory:in-flight` pickup of Issue `#14` ran with zero manual dispatch — the queue automation dogfooded cleanly for the first time.
- **Rule 7 multi-role branch handoff, zero lock collisions**: *Zoe* Phase 1 (10 disjoint files) → *Kai* Phase 2 (30 files) via `git fetch` + `git reset --hard origin/<branch>` + `git push -u origin HEAD:<branch>` — the convention codified in Field Report #0002 worked exactly as written, and the one-keyed-child `#agentLabelLayer` contract (`<AgentHitTarget r=22>` for unselected **Agents**) kept `e2e/parity.spec.ts` **100% unmodified** through a shell rewrite.
- **Gate 2 real-device value proven, twice**: Owner testing on a real **iPhone Duo** over Tailscale caught two things headless Chromium never would — (1) `#root` `h-screen` (`100lvh`) bottom clipping behind iOS Safari chrome in both single- and dual-monitor modes (Rev 1 → fixed `.app-root-shell` + `visualViewport` + hidden `100dvh` `ResizeObserver` probe + pinch-zoom scale guard, permanently encoded as a 5-viewport Playwright regression test), and (2) `1.85×` max zoom feeling too far out on `390px` portrait over the `1520×760` viewBox (Rev 2 → clean 3-tier `0.58×` min / `2.4×` auto-fit / `4.0×` manual zoom contract + `setCamera` clamp hardening). Both revisions re-audited PASS with refreshed visual evidence.
- **Retained-session follow-up dispatches = 0 prompts**: Reusing *Kai*'s child-worktree worker session for Revision 1 (`2ee2a9a`) and Revision 2 (`34d259d`) triggered **0** manual approval prompts (vs. 71 across the fresh Phase 1+2 sessions) — the cheapest revision loops the factory has run.
- **First dogfooded `pnpm ui:evidence` pipeline**: 8-shot Desktop+Mobile Before/After tables published cleanly to orphan branch `ui-evidence/pr-15` across 3 SHAs (`e588fc7`, `2ee2a9a`, `34d259d`), visually audited by *Leo* (same-theme `inspector-cyber` control shot + consecutive old-After vs new-After pixel-diffing to separate harness param-inflation from real regressions), and pruned post-merge (local branches + remote orphan).

## 2. Coordination & Runtime Friction Observed

- **Symptom**: `trustedWorkspaces` alone didn't suppress fresh-worker prompts — even with `/home/node/orca/workspaces` in `~/.gemini/antigravity-cli/settings.json`, fresh `antigravity` child workers triggered **71** prompts (21 *Zoe* + 50 *Kai*, down from 80 solely via prompt hygiene), while retained follow-up sessions triggered **0**.
  **Root Cause**: The trust setting covers workspace file access but not per-command shell approvals for newly spawned sessions; session reuse is currently the only zero-prompt revision path. Tracked in `#16`.
- **Symptom**: iOS Safari `100vh` == `100lvh` & silent toolbar transitions — `h-screen` on `#root` defeated `body { height: 100dvh }`, clipping the bottom 60–130px.
  **Root Cause**: `100vh` on iOS is the *largest* viewport (behind chrome); fixed `.app-root-shell` + `visualViewport` + hidden `100dvh` probe + `|scale − 1| ≤ 0.02` pinch guard is the durable recipe (now encoded in e2e across 5 viewports).
- **Symptom**: Baseline-vs-harness diff inflation (~86–89%) — `origin/main` predated the `?theme=`/`?tab=` URL params introduced by this PR, so cross-theme scenes reported ~89% pixel diff.
  **Root Cause**: Harness-introducing PRs always inflate cross-theme baselines; the same-theme `inspector-cyber` control shot (`2.99%` → `5.69%`) and consecutive After-to-After diffs (`2.89%` sub-pixel refactor shift) are the actual regression signals. Documented for future audits in `#16`.
- **Symptom**: Minor layering inversion (non-blocking) — `store/createWorkspaceStore.ts` and `engine/urlHarness.ts` import pure camera math (`portraitFraming.ts`) and UI union types (`MobileTabId`, `SheetDetent`) from `components/mobile/`.
  **Root Cause**: Phase 2 co-located new modules with their UI consumers; acyclic today (verified), tracked in `#16` to relocate into `src/engine/`.
- **Symptom**: Minor testing edge cases caught mid-flight — React 19 `renderToStaticMarkup` invoking `useSyncExternalStore`'s `getServerSnapshot` in Node Vitest; off-squad `?agent=kai` auto-appending to `initialSquad`; avoiding ancestor `setPointerCapture` to preserve native SVG entity clicks; probing `#floorSlabLayer` via `elementFromPoint` to avoid room-center props in mobile tap tests.
  **Root Cause**: SSR/harness semantics and SVG hit-testing subtleties; all encoded as unit/e2e assertions so they cannot regress silently.

## 3. Backfill Actions into Neuet Agent Studio

- **Bot `MEMORY.md` Updates**:
  - `Ara (Orchestrator)`: Prefer retained-session follow-up dispatches for Gate 2 revision loops (0 prompts vs ~71 fresh); prune `ui-evidence/pr-*` orphan branches in post-merge teardown.
  - `Miro (Strategist)`: One-keyed-child label-layer contracts (`AgentHitTarget`) let stage rewrites keep legacy e2e selectors 100% unmodified — spec such contracts explicitly for UI overhauls.
  - `Zoe (Creator)`: Presentational zero-store mobile chrome (props-in/callbacks-out) lets Phase 2 wire state without touching Phase 1 visuals — keep Phase 1 components store-free.
  - `Kai (Builder)`: iOS `100vh`==`100lvh` — fixed root + `visualViewport` + hidden `100dvh` probe + scale guard; widen clamps via single-source constants so gesture/store layers inherit automatically.
  - `Leo (Auditor)`: Visual-evidence audits use same-theme control shots + consecutive old-After vs new-After pixel-diffs to separate harness param-inflation / sub-pixel shifts from real regressions; keep old PNGs locally across revisions.
- **Product Roadmap Backfill** *(check all applied)*:
  - [x] Filed new GitHub issue with `factory-backfill` label: `#16` (`store`/`engine` layering tidy + `100dvh` probe & control-scene audit docs + retained-session prompt note)
  - [x] Appended sprint trace to `docs/factory/traces/issue-14.jsonl` for Issue `#5` / `<IsoCanvas>` replay

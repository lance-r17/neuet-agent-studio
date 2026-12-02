# Field Report #0008 — Issue #23: iOS Chrome `WKWebView` 2D Visual-Viewport Lock, Zero-Flicker Containment & Hard Rule 13

- **Date**: 2026-12-02
- **Issue / PR**: `#23` / `PR #24` (squash merge `b35257d`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · antigravity temporary fallback)`, `Kai (Builder)` *(solo; Zoe not needed)*, `Leo (Auditor · antigravity owner-approved fallback, Item #16; switched to Gemini mid-cycle)`
- **Cycle Metrics**: `3` real-device Gate 2 revision loops (`e364a4e` → `698a13b` → `46aa345` → `495d021`) · `0` Audit `REVISE` loops · `0` manual approval prompts across all 5 Kai worker passes · `2` Hard Rule 12 quota escalations (Miro ~57m reset wait; Leo switched to Gemini)

## 1. What Worked Well

- **Live `?debugViewport=1` hardware telemetry caught two physical `WKWebView` behaviors no desktop emulator reproduces**: After Rev 1 left portrait height & rotation flicker unresolved on physical iPhone Duo Chrome dual-monitor, a 1-reload uncommitted HMR probe pass (`ViewportDebugPill.tsx`) captured two smoking-gun screenshots showing:
  1. A **`5.1 Hz` closed-loop oscillation** (`+126ms vr 547 → +69ms vr 749 → +125ms vr 547 → +68ms vr 749`) driven by mutating `html, body { height: var(--app-height) }` against `WKWebView`'s stuck `clientHeight: 547`.
  2. A **Chrome-for-iOS dual-monitor native clip** (`scr: 669x871`, swapped `avail: 871x669`, `inner/dvh/svh/vv: 547`) where `WKWebView`'s UIKit compositing layer physically clips anything painted below `vv.height = 547px`.
  Keeping `html, body { height: 100%; overflow-y: hidden; }` killed the `5.1 Hz` flicker completely, and enforcing strict `heightPx <= vv.height` kept all 5 bottom dock tabs + `QuickDispatchBar` 100% visible & tappable (while expanding automatically to `749px`/`844px` whenever Chrome or Safari exposes full height).
- **Zero manual approval prompts across 5 consecutive retained-session passes (`0` prompts total)**: *Kai* executed Stage 2 (`25` files, `e364a4e`), Gate 2 Rev 1 (`698a13b`), Live Telemetry Pass, Gate 2 Rev 2 (`46aa345`), and Gate 2 Rev 3 (`495d021`) on one retained worktree (`issue-23-wkwebview-viewport`) with **`0` manual approval prompts** — including seamless recovery from a mid-run `orcad` server restart.
- **Strong upfront Spec Dossier prevented architectural dead ends**: *Miro*'s 4 engineering refinements (1D zero-width `100dvh` probe, `@container desktop-shell` compaction instead of `lg:`/media queries, stage-relative `#propTooltip`, and `24cqw` inspector width) shipped cleanly on pass 1 with **all 8 canonical `ui-evidence/pr-24` controls at `0.000%` (`0 px`)** across every revision.
- **Hard Rule 13 permanently guarded in CI & synced to all 5 bot homes**: `viewportContainmentGate.test.ts` locks the codebase to the exact 2-entry `position: fixed` allowlist (`F1` `#root.app-root-shell`, `F9` zero-width `100dvh` probe) plus zero raw `vw`, zero `w-screen`, zero `@media`, and zero Tailwind responsive breakpoint prefixes (`sm:`–`2xl:`), and `bash scripts/sync-nas-bots.sh` synced updated charters & `SKILL.md` across `~/.orca/bots/nas-*`.
- **Hard Rule 12 handled two live third-party model quota hits without skipping a single audit**: Both *Miro*'s 57-minute quota wait (automated via one-shot Orca reminder at `13:52 HKT`) and *Leo*'s weekly quota limit (resolved by switching Leo's group chat model to Gemini) escalated cleanly via `Needs you`.

## 2. Coordination & Runtime Friction Observed

- **Symptom**: Blindly guessing a real-device browser fix (Rev 1) before inspecting live `?debugViewport=1` numbers wasted one revision loop, and synthetically inflating `--app-height` past `vv.height` (Rev 2) hid the bottom tabs below `WKWebView`'s native `547px` clip rect.
  **Root Cause**: `WKWebView` dual-monitor portrait has OS/browser-level swapped `screen.avail` (`871×669`) and native frame clipping at `vv.height` that headless Chromium cannot observe without device telemetry.
- **Symptom**: Both *Miro* and *Leo* hit third-party model quota limits mid-cycle, and switching a bot's default model did not immediately switch an already-open group chat session until the owner switched the group chat's model directly.
  **Root Cause**: Existing Orca group-member chats stay pinned to their active model; checking `orca bot chats --bot "<Name>"` immediately after an unexpected `"ended its turn without a reply"` status notice caught both quota hits within seconds.
- **Symptom**: Chrome for iOS (`CriOS`) dual-monitor portrait still displays a `202px` `--bg-outer` band below the `547px` `WKWebView` clip frame (whereas dual-monitor Safari fills all `749px` cleanly).
  **Root Cause**: Confirmed upstream Chrome-for-iOS / `WKWebView` dual-monitor bug (`avail: 871x669` on `669x871` screen). Documented as a known browser platform constraint; our code automatically fills full height whenever Chrome exposes `vv.height = 749px`.
- **Symptom**: `MobileShell.tsx`'s `portraitSizeSettled` camera reframe (`>= 24px`) could re-center the camera when the iOS virtual keyboard opens once Issue `#5` adds the `@Agent` text input.
  **Root Cause**: No `<input>`/`<textarea>` exists today; logged directly on Issue `#5` so Issue `#5` scopes the reframe cleanly.

## 3. Backfill Actions into Neuet Agent Studio

- **Bot `MEMORY.md` Updates**:
  - `Ara (Orchestrator)`: On physical-device layout bugs, require a live `?debugViewport=1` screenshot BEFORE shipping speculative revisions; when a peer bot returns `"ended its turn without a reply"` unexpectedly fast, check `orca bot chats --bot "<Name>"` immediately to catch silent model-quota errors under Hard Rule 12.
  - `Miro (Strategist)`: Never use CSS `@media` or Tailwind responsive breakpoint prefixes (`sm:`–`2xl:`) for shell layout decisions because `WKWebView` evaluates them against its oversized layout viewport; specify `@container desktop-shell` queries and `viewportContainmentGate.test.ts` guards upfront (Hard Rule 13).
  - `Kai (Builder)`: Never bind `html, body` height to `--app-height` (`height: 100%; overflow-y: hidden` prevents `5.1 Hz` `WKWebView` toolbar oscillation), never return `heightPx > vv.height` (`WKWebView` clips fixed UI outside `vv.height`), and never include `documentElement.clientWidth` in `minPositive` width clamping (prevents narrow-to-wide self-ratcheting).
  - `Leo (Auditor)`: Verify Hard Rule 13's full 6-rule `viewportContainmentGate.test.ts` (2-entry `fixed` allowlist + `vw` + `w-screen` + `@media` + Tailwind breakpoints) and check soft-keyboard / portrait-reframe interactions whenever future PRs introduce text inputs.
  - `Zoe (Creator)`: Keep all new floating surfaces `position: absolute` inside `#root.app-root-shell` with zero `vw`/`w-screen`/`@media`/Tailwind breakpoint prefixes (Hard Rule 13).
- **Product Roadmap Backfill** *(check all applied)*:
  - [x] Posted Hard Rule 13 containment & `portraitSizeSettled` soft-keyboard guard note on **Issue `#5`**
  - [x] Synced updated Role charters & `SKILL.md` into all 5 `~/.orca/bots/nas-*` homes via `bash scripts/sync-nas-bots.sh`
  - [x] Appended sprint trace to `docs/factory/traces/issue-23.jsonl` for Issue `#5` / `<IsoCanvas>` replay
  - [ ] No new `factory-backfill` issue needed (Single-Flight Queue is clear for **Issue #4**)

# Field Report #0006 — Issue #20: Software Factory Backfill (#0005) — Pairwise Bounding-Box Guard, Redesign Control Clause & Cross-Engine Fallback

- **Date**: 2026-12-02
- **Issue / PR**: `#20` / `PR #21` (squash merge `f950afc`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · antigravity temporary fallback)`, `Kai (Builder)` *(solo; Zoe not needed)*, `Leo (Auditor · antigravity owner-approved fallback, Item #13)`
- **Cycle Metrics**: `0` revision loops · `2` human Approval Gates (Gate 1 Spec Gate: `ADR-0003` temporary fallback + `390×844` `<MobileShell>` clause; Gate 2 Merge approved)

## 1. What Worked Well

- **Zero manual approval prompts on a fresh child-worktree build (`0` prompts)**: *Kai*'s Stage 2 child worker (`ctx_1eefcdb50f54`) completed all 8 Markdown edits, all 8 local verification gates, PR creation, both GitHub cross-reference comments, live port `5173` handoff, and CI wait with **`0` permission prompts** (down from 21 on Issue #16 and 14 on Issue #18 Phase 1).
- **Self-hosting Hard Rule 12 exercised cleanly on the very cycle that codified it**: *Miro* surfaced the `ADR-0003` engine-wording tension at Gate 1 instead of silently overwriting an accepted ADR; our owner confirmed Q1 (`Temporary fallback`, keeping `pi` as canonical default) and Q2 (adding `390×844` when floating surfaces also render in `<MobileShell>`); *Leo* then ran a fresh, independent read-only audit recording `Audit Engine: antigravity (owner-approved fallback, Item #13)` and returned `Verdict: PASS` in under 2 minutes.
- **Strict path-only Hard Rule 9 exemption & clean Hard Rule 8 bot sync**: `gh pr diff --name-only` confirmed strictly the 8 scoped Markdown files (`+21/-10`, zero DOM/CSS/SVG delta), avoiding unnecessary screenshot churn while post-merge `bash scripts/sync-nas-bots.sh` synchronized updated charters and `SKILL.md` into all 5 `~/.orca/bots/nas-*` homes without reverting the owner's engine switch.
- **Downstream roadmap issues enriched in-flight**: Both the Issue `#6` (`LiveSseAdapter` multi-provider fallback & `hitl.requested` `gate: "engine_fallback"`) and Issue `#5` (Hard Rule 11 floating-chrome pairwise `boundingBox()` guard) comments were posted via `--body-file`, linked in PR `#21`, and verified clean during Audit.

## 2. Coordination & Runtime Friction Observed

- **Symptom**: One transient provider API `404` interrupted *Kai*'s child worker right as verification gates began.
  **Root Cause**: Transient upstream API flakiness; sending a single coordinator resume message on the retained dispatch (`ctx_1eefcdb50f54`) recovered cleanly with zero lost worktree state.
- **Symptom**: `orca terminal close --environment local --terminal <handle> --tab --json` reported `"ptyKilled": false` even though the tab closed and freed port `5173`.
  **Root Cause**: Minor Orca CLI status reporting quirk on tab-close teardown; always verify port availability via `pnpm preview:preflight` after restarting port `5173`.
- **Symptom**: Full Chromium download + Playwright E2E CI (`deploy-pages.yml`) took `~4m15s` on a strictly docs-only PR (`AGENTS.md`, `docs/factory/**`).
  **Root Cause**: `deploy-pages.yml` runs the full suite unconditionally on every PR; acceptable today as an ironclad regression proof (noted as an optional future CI optimization if docs-only PRs become frequent).

## 3. Backfill Actions into Neuet Agent Studio

- **Bot `MEMORY.md` Updates**:
  - `Ara (Orchestrator)`: When `pi` is switched to `antigravity` temporarily, record the owner's Gate 1/Needs-you sign-off explicitly in Leo's audit handoff so the Audit Verdict Dossier logs `Audit Engine: antigravity (owner-approved fallback, Item #<n>)` per Hard Rule 12.
  - `Miro (Strategist)`: Always check accepted `docs/adr/` contracts before rewriting host-engine or governance wording; when live host settings diverge from an ADR, raise Gate 1 with temporary-vs-permanent options rather than editing an ADR silently.
  - `Kai (Builder)`: When a transient API `404` interrupts a child worker mid-run, resume the same open dispatch (`orchestration send --to dispatch:<id>`, omitting `--item`) rather than spawning a fresh worktree; verify port `5173` via `pnpm preview:preflight` regardless of `terminal close --tab`'s `ptyKilled` field.
  - `Leo (Auditor)`: Record `Audit Engine: <engine> (default | owner-approved fallback, Item #<n>)` in every Audit Verdict Dossier, enforce Hard Rule 11 pairwise `boundingBox()` checks (`1440×900`, `1024×664`, plus `390×844` in `<MobileShell>`), and accept `~0.00%` unchanged-shell control scenes on full-shell redesign PRs (Hard Rule 9 Redesign-PR Control Clause).
  - `Zoe (Creator)`: Floating surfaces sharing a viewport edge coordinate via shared flex layout or mutually exclusive state and ship stable `data-testid`s for Hard Rule 11.
- **Product Roadmap Backfill** *(check all applied)*:
  - [x] Posted Stage-3 multi-provider fallback & `hitl.requested` (`gate: "engine_fallback"`) requirement on Issue `#6` (`#issuecomment-7320525912`)
  - [x] Posted Hard Rule 11 floating-chrome pairwise `boundingBox()` cross-reference on Issue `#5` (`#issuecomment-7320526894`)
  - [x] Synced updated Role charters & `SKILL.md` into all 5 `~/.orca/bots/nas-*` homes via `bash scripts/sync-nas-bots.sh`
  - [x] Appended sprint trace to `docs/factory/traces/issue-20.jsonl` for Issue `#5` / `<IsoCanvas>` replay
  - [ ] No new `factory-backfill` issue needed for this clean meta-backfill cycle (Single-Flight Queue is clear for **Issue #3**)

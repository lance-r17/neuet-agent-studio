# Field Report #0001 — Issue #2: Zero-Emoji Ligne Claire Vector SVG Kit & 10 Front Portraits

- **Date**: 2026-11-30
- **Issue / PR**: `#2` / `PR #11` (squash merge `265d3ad`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist)`, `Zoe (Creator)`, `Kai (Builder)`, `Leo (Auditor)`
- **Cycle Metrics**: `0` revision loops · `1` human Approval Gate (Gate 1 clear; Gate 2 Merge & Live-Preview approved)

## 1. What Worked Well

- **Clean 5-Role hub-and-spoke flow with zero revision loops**: `Miro` Spec Dossier (186 emoji sites audited, Gate 1 clear) → `Zoe` Phase 2A additive contract (4 new files, 0 existing files touched) → `Kai` Phase 2B rewiring/tests/PR (20 consumer/gate/E2E files) → `Leo` cross-engine (`pi`) audit `PASS` → Owner Gate 2 → squash merge. Disjoint file ownership between Phase 2A and Phase 2B eliminated merge conflicts and rework.
- **Palette reuse over duplication**: Reusing the existing `ThemePalette` + `SKIN_MAP`/`SKIN_SHADE_MAP` (per Miro's Spec Dossier) avoided a duplicate `SPEC_THEMES` table and kept 2D portraits and 2.5D sprites in automatic lockstep across all 3 themes.
- **Compile-time zero-fallback guarantees**: An exhaustive `Record<VectorIconId, renderer>` (80 glyphs) plus compile-time `Record<DomainId, VectorIconId>` maps for every catalog, combined with a rendered `<App />` leaked-token assertion in the zero-emoji gate test, delivered zero silent fallback misses and 0/33 emoji violations across non-test source.
- **Independent cross-engine audit caught nothing because the contract was explicit**: Leo's `pi`-harness audit verified every spec/ADR invariant (declarative SVG, no module-level singletons, glossary language, Issue #3 exclusion) and the live port `5173` preview cleanly before Gate 2 — the audit's value was confirmation, not correction.

## 2. Coordination & Runtime Friction Observed

- **Symptom**: High child-worker permission prompt volume — `antigravity` child workers prompted **80 times** total (17 in Phase 2A / Zoe, 63 in Phase 2B / Kai) for routine edits and commands inside isolated child worktrees.
  **Root Cause**: Host permission policy treats every child-worktree shell/edit as a fresh approval; no per-worktree pre-authorization scope. Tracked in `#12`; also informs the **Approval Gate** UX design for Issues `#5`/`#6`.
- **Symptom**: Sibling worktree local branch lock — `git checkout -B feat/issue-2-zero-emoji-svg-kit` failed in Kai's worktree because Zoe's sibling worktree still had that local branch checked out.
  **Root Cause**: Git refuses to check out one local branch in two worktrees; multi-phase pipelines sharing one feature branch across sequential child worktrees must hand the branch off (`git reset --hard origin/<branch>` + `git push -u origin HEAD:<branch>` resolved it). Tracked in `#12`.
- **Symptom**: Orca Bot Group handoff flag nuance — inside a Bot Group, `orca orchestration send --to "bot:<Name>"` rejects `--chat new` (group-scoped chats are routed automatically), and Ara must set the shared Item to `waiting` during peer-bot handoffs or the ledger misreports state.
  **Root Cause**: Stage-1 host adapter behavior differs between group and non-group contexts; runbook now documents both.
- **Symptom**: Devcontainer Playwright OS library gap & container `.ts.net` fake-IP DNS — post-rebuild container lacked `libatk-1.0.so.0` (Chromium would not launch), and container-local self-curl to the Tailscale preview URL resolved to fake-IP `198.18.1.132`.
  **Root Cause**: Devcontainer image rebuild dropped Playwright OS deps (restored via `playwright install-deps chromium`); Tailscale fake-IP DNS mode means in-container preview verification must use `curl --resolve orca-devcontainer.taila12076.ts.net:5173:127.0.0.1`. Both tracked in `#12`.
- **Symptom**: Technical migration edge cases caught mid-flight — React 19 `useId()` emits non-ASCII guillemets (`«R_0»`) that break SVG `<clipPath>` URL references unless ASCII-sanitized; legacy `${item.icon}` inline string interpolation risked leaking `VectorIconId` snake_case tokens into visible copy; legacy parity E2E was coupled to emoji button names (`☕ Coffee`); `#activeRosterSidebar` lived in `RightSidebar.tsx` rather than the assumed `LeftSidebar.tsx`; two unused alias exports (`TEAM_PRESETS`, `SYNERGIES`) slipped through both build phases (non-blocking nit).
  **Root Cause**: String-returning legacy icon kit hid interpolation hazards that a typed component kit surfaces; no unused-export CI guard exists yet (tracked in `#12`).

## 3. Backfill Actions into Neuet Agent Studio

- **Bot `MEMORY.md` Updates**:
  - `Ara (Orchestrator)`: Group-chat handoffs reject `--chat new`; set shared Item to `waiting` during peer-bot handoffs.
  - `Miro (Strategist)`: Reuse existing `ThemePalette`/skin maps before proposing new palette tables in Spec Dossiers.
  - `Zoe (Creator)`: ASCII-sanitize React 19 `useId()` tokens before using them in SVG `<clipPath>`/`url(#…)` references.
  - `Kai (Builder)`: Sibling worktrees lock local branches — hand off shared feature branches via `reset --hard origin/<branch>` + `push -u origin HEAD:<branch>`.
  - `Leo (Auditor)`: Verify container-local Tailscale previews with `curl --resolve <host>.ts.net:5173:127.0.0.1` plus Vite bind/HEAD checks; anchor dossiers on shared Items via `orchestration send --item <n>` (other bots' Items are read-only).
- **Product Roadmap Backfill** *(check all applied)*:
  - [x] Updated acceptance criteria on open Issue `#5` — real trace fixture & `NEEDS YOU` UX boundary comment (`#5#issuecomment-7285196416`)
  - [x] Filed new GitHub issue with `factory-backfill` label: `#12`
  - [x] Appended sprint trace to `docs/factory/traces/issue-2.jsonl` for Issue `#5` / `<IsoCanvas>` replay

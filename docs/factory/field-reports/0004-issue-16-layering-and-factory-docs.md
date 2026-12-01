# Field Report #0004 — Issue #16: Layering Tidy & Factory Docs Canonization (Backfill #0003)

- **Date**: 2026-12-01
- **Issue / PR**: `#16` / `PR #17` (squash merge `0b12b9f`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist)`, `Kai (Builder)` *(solo; Zoe not needed)*, `Leo (Auditor)`
- **Cycle Metrics**: `0` revision loops · `1` human Approval Gate (Gate 1 clear; Gate 2 Merge approved)

## 1. What Worked Well

- **First full closed experience-backfill round-trip**: *Leo*'s non-blocking layering observation on PR #15 → Field Report #0003 → `factory-backfill` Issue #16 → PR #17 fix + permanent 7-form `src/engine/__tests__/layering.test.ts` guard + 0-revision PASS audit. The factory's self-improvement loop works end-to-end, and the fix ships with a permanent guard so the inversion cannot silently return.
- **Clean Hard Rule 9 exemption precedent**: PR #17 explicitly documented its visual-evidence exemption (import/path-only diff + docs, zero DOM/CSS/SVG delta), which *Leo* verified by grep/diff inspection without unnecessary screenshot churn — the model shape for all future exemptions.
- **Read-only host diagnostics kept security boundaries intact**: *Miro*'s read-only audit of `~/.gemini/antigravity-cli/settings.json` and `agy --help` clarified the exact three approval levers (`trustedWorkspaces`, `agentMode: auto`, `--dangerously-skip-permissions`) and routed the Stage-3 runtime takeaway cleanly to Issue `#6` (`#6#issuecomment-7312660714`) without touching host state.
- **Tightened prompt hygiene**: *Kai*'s fresh worker completed 16 files + 6 verification gates + preflight in **21** prompts (down from 40 on Issue #12; 0 external `SKILL.md` reads, 4 batched shell commands, 17 in-workspace edits).

## 2. Coordination & Runtime Friction Observed

- **Symptom**: Transient 404 on initial automated queue poll — the `13:15Z` poll hit a transient `NOT_FOUND (code 404)` API error before completing; owner flagged it at `13:24Z` and *Ara* recovered cleanly without losing single-flight state.
  **Root Cause**: Transient API flakiness in the poll path; recovery procedure (owner flag → orchestrator re-check) worked, worth noting if polls become more frequent.
- **Symptom**: Fresh-session `antigravity` per-tool prompts persist despite `trustedWorkspaces` + `agentMode: auto` — even with owner-applied `trustedWorkspaces` live (Dec 1 10:13) and `"agentMode": "auto"`, *Kai*'s fresh worker still paused ~6 minutes across 21 prompts (17 in-workspace writes/edits + 4 shell commands).
  **Root Cause**: `agentMode: auto` does not suppress fresh-worker tool approvals (documented on Issue `#6`); retained-session reuse via Hard Rule 10 remains the only 0-prompt lever for revision loops.
- **Symptom**: Hardcoded file-list assertion in `mobileChrome.test.tsx` — relocating `portraitFraming.ts` caught a hardcoded `src/components/mobile/portraitFraming.ts` path in the zero-store check.
  **Root Cause**: Path-string assertions in tests must move with relocations; minor, updated in the same PR.
- **Symptom**: Source-text scan vs full module graph — `layering.test.ts` uses comment-stripped source scanning (same proven pattern as `zeroEmojiGate.test.tsx`); works cleanly with 7 synthetic import forms.
  **Root Cause**: Text scanning is the house style for architectural invariants today; full AST/graph linting noted as a future option if specifier resolution ever needs alias awareness.

## 3. Backfill Actions into Neuet Agent Studio

- **Bot `MEMORY.md` Updates**:
  - `Ara (Orchestrator)`: Queue-poll 404s are transient — re-check and recover without losing single-flight state; Hard Rule 10 retained-session reuse remains the only 0-prompt revision lever.
  - `Miro (Strategist)`: Read-only host diagnostics (`settings.json` + `agy --help`) can map approval levers without touching host state; route runtime takeaways to Issue `#6`.
  - `Kai (Builder)`: Path-string test assertions must move with file relocations; batch shell commands to keep fresh-session prompt counts low (21 this cycle).
  - `Leo (Auditor)`: Verify Hard Rule 9 exemptions by confirming component diffs are strictly import/type-only; real-tree + synthetic-fixture guards (`layering.test.ts`) are house style alongside `zeroEmojiGate`.
- **Product Roadmap Backfill** *(check all applied)*:
  - [x] Posted read-only `antigravity` approval-mode & retained-session findings on Issue `#6` (`#6#issuecomment-7312660714`)
  - [ ] No new `factory-backfill` issue needed for this clean meta-backfill cycle (queue is clear for **Issue #3**)
  - [x] Appended sprint trace to `docs/factory/traces/issue-16.jsonl` for Issue `#5` / `<IsoCanvas>` replay

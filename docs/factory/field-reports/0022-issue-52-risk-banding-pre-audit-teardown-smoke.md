# Field Report #0022 — Issue #52: Risk Banding, Pre-Audit and Post-Merge Smoke

- **Date**: 2026-12-12
- **Issue / PR**: `#52` / `PR #54` (squash merge `38140db9890a316c844ea93a8b6136de38353d8a`, 2026-12-12T00:50:34Z)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi / openai-codex/gpt-6.2-sol, Gate 1 CLEAR)`, `Kai (Builder · antigravity / gemini-pro-orchestrator-neon and gemini-flash-worker-agy, af81a93 → 04b0a31)`, `Leo (Auditor and isolated Challenger · pi / openai-codex/gpt-6-sol, two rounds)`. No Creator phase.
- **Cycle Metrics**: `Risk Band: HIGH` and strict seven-path budget with truthful Hard Rule 9 zero-render exemption; **0** manual implementation prompts; one of two allowed Fresh-Context Consensus Challenger rounds. R1 `REVISE` (`af81a93`, PR-mode `--text-file` could hide a noncompliant published body) → Kai revision `04b0a31` (always validate published body and any draft) → Hard Rule 12 `engine_fallback` **Approval Gate** paused auto-routing on temporarily exhausted Codex 5h window → owner chose wait for reset (`e1877`, **no engine substitution**) → R2 `PASS` (`04b0a31`) → owner Gate 2 merge approval `e1894`. **39/39** suites, **299/299** Vitest, **56/56** parallel E2E, CI `48843615413` SUCCESS. After merge, `main` `:5173` preview preflight **3/3 PASS before child-worktree removal**, Hard Rule 8 `sync-nas-bots.sh` + `--check-host` **5/5 PASS**, exact-merge `deploy-pages.yml` push run `48908697412` attempt 1 `completed/success`, read-only `--check-pr 54 --check-teardown` PASS. **22/22** prior traces byte-exact.

## 1. What Worked Well

- **Deterministic, bounded self-flight.** Miro's Turn-0 checklist fixed two attributable mechanisms and seven paths; the classifier computes HIGH from the frozen diff, emits the ordered host-config and UI-evidence cards, and keeps the human Gate 2 independent. A zero-render exemption was verified from changed paths, not inferred from absent screenshots.
- **Adversarial audit prevented a false green receipt.** The Challenger exposed a real PR-bound `--text-file` override that bypassed published-body Glossary and Hard Rule 9 checks. Leo reproduced it with a clean draft and noncompliant published body; after Kai's fix, both bodies are independently validated with negative anti-masking fixtures.
- **Quota and release gates stayed sequenced.** Codex exhaustion halted automatic Round 2 dispatch; owner chose to wait rather than silently substitute an engine. After Codex reset, independent audit and CI passed before separate merge approval. The preview was handed back to the fast-forwarded `main` before deleting the child workspace, and Pages deployment success was checked against the exact squash merge commit before archive.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: The first PR-mode self-flight accepted a clean local draft while a published PR body could still violate Glossary prose and visual-evidence exemption. **Root Cause**: `draftBodyOverride` replaced the PR body for both checks; the revision validates published and staged text separately, preserving ref-only draft mode for unopened PRs.
- **Symptom**: Codex headroom temporarily failed its Gate-1 admission before Round 2. **Root Cause**: The default engine's 5h window had not reset. The owner explicitly chose a wait, not a fallback; no extra audit engine or invented approval was used.

### Transferable Structural Mechanisms

- **Mechanism 1 — frozen blast radius and dual-source PR self-flight.** Resolve a unique merge base and exact NUL-delimited Git diff, apply HIGH → LOW → MEDIUM rules and an ordered card union, then scan frozen changed Markdown, the published PR body, and any supplied draft independently. A PR-mode draft never substitutes for published evidence; keep semantic Layer 2 independent. **Eligibility Proof**: positive/negative tests for thresholds, cards, invalid refs, published-vs-draft anti-masking and Rule 9 in `src/engine/__tests__/factoryHarness.test.ts`; live PR-mode pre-audit and Rule 9 check passed.
- **Mechanism 2 — exact-merge post-release smoke.** Maintain ordered Gate 2 → clean child → fast-forward/served `main` preview → child teardown/branch cleanup → newest `deploy-pages.yml` push run on `main` at the authoritative merge commit and current attempt completed/success → archive. The Pages command is a read-only metadata check, **not** a substitute for the separate preview and worktree steps. **Eligibility Proof**: Pages-run positive/negative fake API fixtures in `factoryHarness.test.ts`, live `:5173` 3/3 preview and run `48908697412` exact-merge success.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: The merged PR introduced exactly **two** independently attributable factory mechanisms. This archive adds one Field Report, updates existing `SIM-0021` in place (no `SIM-0022`) and adds one canonical trace. No additional factory-backfill issue or new third harness rule is warranted; future PRs retain the at-most-two cap.
- **SIM Ledger Entry**: The prospectively authored accepted `SIM-0021` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl) is reconciled in place with actual PR, Field Report, Gate 2, host parity and Pages receipts; its original prediction remains prospective, not retrospectively relabeled.
- **Superseded Rules Removed**: The PR-mode draft-as-published-body behavior was removed. Core §1 human Gate 2, Hard Rule 12, Challenger cap and Stage-1-only §2 Quota Broker remain intact.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0021` — blast radius and pre-audit | `RC-ADHOC-RISK-TRIAGE-AND-POST-PUSH-HYGIENE-DRIFT` | `scripts/lib/ci-diff-classifier.mjs`, `scripts/check-factory.mjs`, `docs/factory/schemas/dossier.template.md`, `docs/factory/skills/audit-checks/SKILL.md` | Frozen diff + published/draft anti-masking guards prevent under-audited changes and false self-flight success. |
| `SIM-0021` — ordered release smoke | `RC-ADHOC-RISK-TRIAGE-AND-POST-PUSH-HYGIENE-DRIFT` | `docs/factory/core/protocol.md`, `scripts/check-factory.mjs` | Exact merge-revision preview and Pages completion prevent premature teardown or archive. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: None. Deterministic classifier, pre-audit and teardown fixtures now enforce both loops; no duplicate operational cue is needed.
- **Product Roadmap Backfill**:
  - [x] Reconciled prospective `SIM-0021` in place without adding a ledger line.
  - [x] Archived Issue #52 canonical `ADR-0002` lifecycle in `docs/factory/traces/issue-52.jsonl`.
  - [x] Recorded Field Report #0022. Next single-flight queue: #38 → #39 → #40 → #6.
  - [ ] No new `factory-backfill` issue needed.

# Field Report #0021 — Issue #49: Quota Broker Charter Sync

- **Date**: 2026-12-11
- **Issue / PR**: `#49` / `PR #53` (squash merge `036e56ac5cb0d4b3c901f15ac93a1c4b1687e536`, 2026-12-11T17:03:15Z)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi)`, `Kai (Builder · antigravity / gemini-pro-orchestrator-neon, solo 7128608 → ff523e7)`, `Leo (Auditor · pi / openai-codex/gpt-6-sol, two rounds)`. No Creator phase.
- **Cycle Metrics**: Gate 1 CLEAR; **Hard Rule 9 Visual-Evidence Exemption** for seven governance/tooling paths and zero `src/` delta; **0** manual implementation prompts. R1 `REVISE` (`7128608`, 1/2 Fresh-Context Consensus Challenger rounds, finding alternate `pi` pool misattribution and non-idempotent wrapped-429 double closer) → R2 `PASS` (`ff523e7`, independent 11-case disposable fake-HOME/stub Orca matrix) → owner Gate 2 approval `e1810`. **39/39** suites, **296/296** Vitest tests, **56/56** default-parallel Playwright E2E; CI `48826254151` SUCCESS. Post-merge Hard Rule 8 `sync-nas-bots.sh --sync-automation` plus `check-factory.mjs --check-host` **5/5 PASS**; existing `*/5 * * * *` `Asia/Hong_Kong` queue poll retained enabled and aligned without edit. **21/21** prior trace files byte-exact.

## 1. What Worked Well

- **Tight Turn-0 scope and honest visual exemption.** Six factory Markdown contracts and one opt-in sync script formed the entire PR; Core §1 portable invariants and all application render paths remained unchanged. No screenshot evidence was fabricated for zero-render change.
- **Isolated challenger caught a reachable quota safety defect.** Round 1 identified that an approved alternate `pi` execution could be charged to Codex and that a wrapped usage-limit cutoff could be closed twice. Round 2 encoded actual verified pool/model/effort attribution, communicated stable run IDs and a `ledgerClosed` single-closer handoff before owner approval.
- **Safe post-merge host reconciliation.** The optional four-clause queue-poll precheck was tested with fake HOMEs and stub Orca before merge. After approval, host charter parity passed 5/5; an already aligned queue poll kept its five-minute HKT schedule, timezone and enabled state without an edit.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: The previous Issue #47 archive at `d70f69a` failed the `agentRuntime.test.ts` copy-hygiene fixture. **Root Cause**: A trace `summary` included a raw event-type token; a single-line correction at `2ad978f` restored the full unit suite before the Issue #49 PR began. This is an archival copy error, not evidence for another shared contract change.

### Transferable Structural Mechanisms

- **Mechanism 1 — verified actual-pool accounting and one closer.** Fail closed when a Broker candidate, model or effort cannot be matched, keep `ADR-0003` Codex headroom and owner Hard Rule 12 guard, start only on the actual admitted execution pool, and communicate one run ID. A `pi` recipient can latch its wrapped 429 once and report `ledgerClosed: true`; otherwise the Orchestrator closes exactly once. Independent sub-runs remain solely owned by their initiator. **Eligibility Proof**: positive/negative documented admission probes and non-idempotent `quota record finish` behavior exercised by the Round 1 Challenger and Round 2 frozen-head audit; `SIM-0020` records the reconstructed hypothesis.
- **Mechanism 2 — opt-in idempotent host automation reconciliation.** Only after merge, serialize with `flock`; validate a single local owner-matching automation and perform precheck-only edits, no create fallback on error, then re-read identity and exact precheck. The four queue clauses short-circuit before calling the Broker. **Eligibility Proof**: independent 11-case disposable fake-HOME/stub Orca positive/negative matrix, `bash -n`, `pnpm check:factory`, and post-merge 5/5 host parity.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: The merged contract changes comprise **two** independently attributable mechanisms: quota admission/ledger lifecycle and safe queue-poll sync. This archive adds only one Field Report, one SIM entry and one canonical trace; no new `factory-backfill` issue is warranted. Future backfill remains capped at two independently attributable harness changes.
- **SIM Ledger Entry**: Accepted reconstructed `SIM-0020` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl). Strategist/Auditor engine `pi / openai-codex/gpt-6-sol` and Builder `antigravity / gemini-pro-orchestrator-neon` are attributed as recorded.
- **Superseded Rules Removed**: The ticket-local hardcoded Codex ledger attribution and ambiguous recipient/Orchestrator usage-limit closure were superseded by actual verified pool and explicit single-closer protocol. No portable Core §1 rule was retired.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0020` — admission and ledger | `RC-QUOTA-ACTUAL-POOL-SINGLE-CLOSER` | `docs/factory/core/protocol.md` §2.1, five `docs/factory/bots/*/SOUL.md` charters | Preserve admission and calibrated consumption on the true pool and latch a quota cutoff exactly once. |
| `SIM-0020` — queue reconciliation | `RC-QUEUE-PRECHECK-RECONCILIATION` | `scripts/sync-nas-bots.sh` | Avoid remote automation hijacks, duplicated polls or schedule drift on repeated sync. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: None. The Host Core §2 contract and deterministic shell/host tests carry the mechanism; no redundant host memory added.
- **Product Roadmap Backfill**:
  - [x] Archived Issue #49 canonical `ADR-0002` lifecycle in `docs/factory/traces/issue-49.jsonl`.
  - [x] Appended accepted `SIM-0020` to `docs/factory/sim-ledger.jsonl`.
  - [x] Recorded Field Report #0021. Next single-flight queue: #52 → #38 → #39 → #40 → #6.
  - [ ] No additional `factory-backfill` issue needed.

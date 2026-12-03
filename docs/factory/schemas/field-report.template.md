# Field Report #NNNN — <Issue # & Short Title>

- **Date**: YYYY-MM-DD
- **Issue / PR**: `#<issue>` / `PR #<pr>`
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist)`, `Zoe (Creator)`, `Kai (Builder)`, `Leo (Auditor)`
- **Cycle Metrics**: `<N>` revision loops · `<M>` human **Approval Gates**

## 1. What Worked Well
- ...

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms
*(Ticket-local observations logged in this Field Report and Issue only — do not promote to shared `docs/factory/` contracts or `MEMORY.md`.)*
- **Symptom**: ...
  **Root Cause**: ...

### Transferable Structural Mechanisms
*(Eligible for `docs/factory/` contract edits, audit cards, or deterministic gates ONLY when recurring across `>= 2` cycles or backed by positive/negative test fixtures.)*
- **Mechanism**: ...
  **Eligibility Proof**: `>= 2` cycles (`#<a1>`, `#<a2>`) | fixture `<test-path>`

## 3. RRSI Sparsity, Attribution & Superseded Rules
- **Update Sparsity Cap**: Each `factory-backfill` PR is capped at `<= 2` independently attributable harness changes (`L0` update sparsity; never relabel `> 2` changes as `2`).
- **SIM Ledger Entries**: `SIM-NNNN` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl) (record `accepted`, `superseded`, or `rejected` hypotheses with evidenced `providerModel` or explicit `unknown`).
- **Superseded Rules Removed**: List exact retired rule IDs / static contracts replaced by this change.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `<1..2>` | `RC-...` | `<path>` | `<why transferable mechanism justifies this change>` |

## 4. Backfill Actions into Neuet Agent Studio
- **GUARD `MEMORY.md` Updates** *(use `[iff <trigger>]`, `[pinned]`, or `[model:<engine>]`; never copy rules already enforced deterministically by static tests; run `orca bot memory forget --bot '<Role>' --fact '<selector>'` whenever a newer rule supersedes an older line)*:
  - `<Role Name>`: `<YYYY-MM-DD [iff <trigger>] concise operational cue>`
- **Product Roadmap Backfill** *(check all applied)*:
  - [ ] Updated acceptance criteria on open Issue `#<n>`
  - [ ] Filed new GitHub issue with `factory-backfill` label: `#<n>`
  - [ ] Appended canonical `ADR-0002` events to `docs/factory/traces/issue-<N>.jsonl` (verified via `pnpm check:factory`)
  - [ ] Appended `SIM-NNNN` record(s) to `docs/factory/sim-ledger.jsonl`

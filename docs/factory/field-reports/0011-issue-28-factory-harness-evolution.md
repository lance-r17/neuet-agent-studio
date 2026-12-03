# Field Report #0011 — Issue #28: Software Factory Harness Evolution

- **Date**: 2026-12-03
- **Issue / PR**: `#28` / `PR #30` (squash merge `7b1607cc0bac9ccc6721495b79e1dcefaef8517f`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist)`, `Zoe (Creator)`, `Kai (Builder)`, `Leo (Auditor · pi)`
- **Cycle Metrics**: `12` pre-convergence Audit `REVISE` rounds; `1` owner-authorized Option B convergence pass ending `PASS` · `1` Gate 1 bootstrap exception and `1` Gate 2 merge sign-off · `31/31` post-merge memory removals across five Roles

## 1. What Worked Well

- **The executable contract shipped without a production-render delta.** PR #30 introduced `pnpm check:factory`, trace and SIM schema validation, single-source Glossary lexical matching, CI change classification, a safe host sync, portable Core and NAS-Web adapter contracts, and modular Audit Cards. The one-time Gate 1 `L0` bootstrap exception explicitly covered four independently attributable pillars: deterministic gate, SIM/GUARD/RRSI memory governance, Turn-0 checklists/Audit Cards/Role-charter slimming, and Core/adapter split. Do not recast this four-pillar bootstrap as a routine two-change cycle.
- **The owner stopped an unproductive repair loop with Option B.** Twelve earlier `REVISE` rounds exposed the cost of hand-rolled CommonMark and English polarity/percentage heuristics. In one owner-directed convergence pass (`027a46e`), Kai replaced Markdown state machines with `markdown-it` AST extraction (development dependency only), restricted Layer 1 Glossary checks to deterministic lexical terms, delegated reciprocal canonical `Station`/`Prop` context to Layer 2 Audit, and removed 3,386 net lines. The owner also required a two-REVISE automatic-routing stop, three-round absolute ceiling, and one-to-two-round Fresh-Context Challenger cap with a materiality test.
- **Independent final verification was green.** Leo's `pi` Audit returned `PASS` for all 13 claims: 133/133 Vitest, 25/25 Playwright E2E, 7/7 historical/current `--check-pr`, temporary-HOME 5/5 host parity, Actions run `47104816852` SUCCESS, and port 5173 Local/Tailscale preflight 3/3. Hard Rule 9's zero-render-delta exemption was explicitly documented. Following Gate 2, Ara restored port 5173 to `main`, removed the cycle worktree and three verified archival/merged local branches, synced five charters and managed skills, and pruned 31 obsolete memory lines (`20,304 B` to `7,413 B` after removals; `7,710 B` after Ara's replacement cue).

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: A 12-round revision series consumed Audit and implementation capacity even though the application, seven real PR checks and CI were green. **Root Cause**: Each synthetic counterexample against hand-written CommonMark/English scanners prompted another local regex repair without a severity cutoff or a pause-for-owner threshold. The particular tag, escape and negation examples were ticket-local manifestations, not new universal factory rules.
- **Symptom**: A `pi` usage-limit pause occurred during the twelfth focused Audit. **Root Cause**: Repeated fresh-context challenges exceeded the available engine budget; Ara escalated under Hard Rule 12 rather than silently substituting an engine. The owner then changed the audit contract and authorized Option B.

### Transferable Structural Mechanisms

- **Mechanism**: Parsing Markdown with a standard AST and validating explicit structure is cheaper and more stable than reimplementing CommonMark visibility or guessing the meaning of free-form English. Keep Layer 1 Glossary matching lexical and reserve canonical-owner polysemy for Layer 2 semantic review. **Eligibility Proof**: positive/negative fixtures in `src/engine/__tests__/factoryHarness.test.ts` plus the measured reduction in the owner-approved Option B change (`1636d6b..027a46e`); SIM-0010 records the accepted lesson.
- **Mechanism**: An independent challenger needs materiality and budget bounds; repeated synthetic validator-only findings must not automatically delay a realistic, checked delivery. Pause after two non-converging `REVISE` verdicts (three-round absolute ceiling), limit challenger to one or two passes, and ask the owner to decide how to proceed. **Eligibility Proof**: twelve rounds in this cycle and the documented `protocol.md`, `governance.md`, Ara/Leo charters, and managed protocol skill; the final pass was independently `PASS`.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: Normal factory backfill remains at no more than two independently attributable harness changes per PR; this issue alone had the owner-approved one-time four-pillar `L0` bootstrap exception. Future iterations do not inherit that exception.
- **SIM Ledger Entry**: `SIM-0010` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl), accepted on PR #30 with `providerModel: "pi / openai-codex/gpt-6-sol (Audit); implementation model unknown"`; prediction explicitly reconstructed rather than presented as a measured pre-commit forecast.
- **Superseded Rules Removed**: Retired hard-coded Glossary regex duplication, custom Markdown block scanners and English polarity heuristics; `SIM-0004` already records supersession by the single-source Glossary guard. Post-merge `orca bot memory forget` removed 31 uniquely matched stale lines; specific personal memory contents remain private, not in this report.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| One-time `L0` bootstrap (four pillars; owner exception) | `RC-FACTORY-CONTRACT-BOOTSTRAP` | `scripts/`, `docs/factory/`, NAS charters, tests | Establish the first executable factory contract; not a normal two-change iteration. |
| `SIM-0010` transferable convergence lesson | `RC-UNBOUNDED-VALIDATOR-AUDIT-LOOP` | Markdown AST, Glossary lexical guard, Core audit protocol | Replace high-maintenance guesswork with structured checks and owner-visible circuit breakers. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD memory action**: Ara completed the five-Role post-merge cleanup with 31 uniquely matched `orca bot memory forget` calls; Leo retains one concise dated `[iff auditing a UI, store, or host-tooling PR]` cue pointing to audit cards, capped challenger/materiality, and consecutive-After pixel diffs. Do not duplicate static protocol rules as long-lived memory recipes.
- **Product Roadmap Backfill**:
  - [x] Added audit-loop circuit breakers and challenger materiality/cap to Core Governance, Core Protocol, Ara/Leo charters and the managed protocol skill.
  - [x] Appended canonical Issue #28 events to `docs/factory/traces/issue-28.jsonl`.
  - [x] Appended accepted `SIM-0010` to `docs/factory/sim-ledger.jsonl`.
  - [ ] No new issue required: residual contrived validator syntax is deferred under the owner-approved materiality rule; revisit only if a real PR or user-facing regression demonstrates impact.

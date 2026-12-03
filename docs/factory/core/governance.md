# Core Experience, SIM/GUARD & RRSI Governance (`H_gen`)

Rules governing deterministic gates, memory pruning (`GUARD`), hypothesis ledgers (`SIM`), and update sparsity (`RRSI`).

---

## 1. Deterministic Factory Gate (`pnpm check:factory`)

Run `pnpm check:factory` locally and in CI (repo-only, zero network/auth):
- **Single-Source Glossary Guard**: Parses `GLOSSARY.md` `_Avoid_` entries via `scripts/lib/glossary-guard.mjs` (eliminating duplicate manual regex copies).
- **Frozen Historical Trace Manifest**: Verifies byte length, LF encoding, line count, and SHA-256 of the 11 frozen historical traces at `e5ce8ec` (`156` rows) and enforces the strict canonical contract (`ts`, matching `issue`, 8 `RuntimeEventType` values, 5 lowercase `RoleId`s, canonical `StationCapability` tokens, canonical actors without `"host"`/`"fallback-auditor"`, canonical `gate` labels, positive `pr` & `fieldReport` on `output.archived`) on every appended suffix row and every new trace.
- **Schema & Ledger Validation**: Validates `dossier.template.md`, `field-report.template.md`, `sim-ledger.jsonl`, and active factory Markdown links/prose.
- **On-Demand Local Checks**:
  - `node scripts/check-factory.mjs --check-host`: Read-only SHA-256 parity check of `SOUL.md` charters and managed skills (`nas-factory-protocol`, `audit-checks`) under `~/.orca/bots/`. Never run `scripts/sync-nas-bots.sh` against real `$HOME` before Gate 2 merge.
  - `node scripts/check-factory.mjs --check-pr <PR#> [--check-teardown]`: Verifies `Visual Evidence` `HEAD` SHA parity (or explicit zero-render-delta Hard Rule 9 Exemption) against GitHub PR metadata and reports conservative read-only teardown eligibility.

---

## 2. SIM Ledger (`docs/factory/sim-ledger.jsonl`) & RRSI Gates

- **Record Hypotheses & Failures**: Append `{id, ts, rootCauseId, scope, change, rationale, predictedEffect, observedOutcome, providerModel, status}` (`'accepted' | 'superseded' | 'rejected'`) for every structural harness rule. Record `providerModel` strictly as evidenced (`unknown` when exact model version is unrecorded; fallback engine is not proof of model family). Explicitly label reconstructed retrospective predictions (`predictionType: "reconstructed"`).
- **RRSI Transferability Gate**: Only **Transferable Structural Mechanisms** recurring across `>= 2` cycles or backed by positive/negative test fixtures may promote into `docs/factory/` contracts or static gates; one-off ticket symptoms stay in the **Field Report** and GitHub Issue.
- **RRSI `L0` Update Sparsity Cap**: Each `factory-backfill` PR is capped at `<= 2` independently attributable harness changes (never relabel `> 2` changes as `2`; only Issue `#28` holds an owner-approved Gate 1 one-time 4-pillar bootstrap exception).

---

## 3. GUARD `MEMORY.md` Hygiene & Audit Priority

- **Keep `MEMORY.md` Lean**: Tag entries with `[iff <trigger>]`, `[pinned]`, or `[model:<engine>]`. Move multi-step audit recipes into [`audit-checks`](../skills/audit-checks/SKILL.md) cards; delete rules already enforced deterministically by static tests (`knip`, `layering.test.ts`, `viewportContainmentGate.test.ts`, `check:factory`).
- **Supersession Pruning**: Whenever a new rule supersedes an older memory entry, run `"${ORCA_CLI_COMMAND:-orca}" bot memory forget --bot '<Role Name>' --fact '<unique selector>'` post-merge rather than accumulating contradictory clauses. Never commit raw host memories (`~/.orca/bots/*/MEMORY.md`) to the repository.
- **GUARD Audit Defect Priority**: In **Audit Verdict Dossiers**, tag `REVISE` findings `[REGRESSION / Δ_hurt]` (Priority 2 — broken existing invariant/capability) above `[GAP / Δ_gap]` (Priority 1 — unmet spec requirement). Any required defect in either tier yields `Verdict: REVISE`.
- **Audit Loop Hard Circuit Breaker & Challenger Materiality Gate**: Cap **Fresh-Context Consensus Challenger** dispatches at **`1–2` rounds per PR**, blocking (`REVISE`) **only** on realistic, reachable business/domain/`ADR` contract, security, or user-facing regressions; synthetic/contrived edge cases targeting internal validator scripts (such as nested CommonMark HTML-block or natural-language grammar corner cases) **must** be classified **`Non-blocking / Deferred`**. After **`2` consecutive `REVISE` verdicts** without converging (absolute ceiling **`3` `REVISE` rounds** per PR), auto-routing another fix loop is strictly prohibited — `NAS Orchestrator (Ara)` must halt and open an owner `Needs you` **Approval Gate** summarizing unresolved disagreements.

---

## 4. Experience Backfill Loop (3 Outputs per Merged Cycle)

1. Concise guarded `MEMORY.md` cue (and `forget` pruning for superseded cues).
2. **Field Report** (`docs/factory/field-reports/NNNN-<slug>.md`) from [field-report.template.md](../schemas/field-report.template.md) plus `docs/factory/sim-ledger.jsonl` entry when applicable.
3. Strict canonical `ADR-0002` trace (`docs/factory/traces/issue-<N>.jsonl`) verified via `pnpm check:factory`.

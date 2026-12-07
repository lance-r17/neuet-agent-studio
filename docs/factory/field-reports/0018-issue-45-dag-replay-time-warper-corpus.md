# Field Report #0018 — Issue #45: Multi-Track DAG Replay, Elastic Time and Factory Corpus

- **Date**: 2026-12-07
- **Issue / PR**: `#45` / `PR #48` (squash merge `8be9fa008ca5799f354eebaf8c89ec96e311cb52`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi)`, `Kai (Builder · solo Stage 2 across 4be50dc → 987c7d3 → 05fa16a → 81cfea1 → ca95549)`, `Leo (Auditor · pi)`. No separate Creator phase for Wave 1 engine, store and corpus work.
- **Cycle Metrics**: Two initial Audit `REVISE` rounds (`4be50dc`, `987c7d3`) → owner Circuit Breaker triage on Item #80 → Challenger-free Round 3 `PASS` (`05fa16a`) → owner Gate 2 Option A enrichment hold → Round 4 `REVISE` (`81cfea1`) → owner-authorized narrow final repair → Challenger-free Round 5 `PASS` (`ca95549`) → separate owner Gate 2 merge approval · **0** manual implementation prompts · **2/2** isolated Fresh-Context Consensus Challenger rounds (R1–R2; none R3–R5) · **5** isolated visual inspections (**0** persistent-session PNG reads) · **33/33** suites, **250/250** Vitest and **42/42** Playwright E2E · CI run `47724503605` SUCCESS · **7/8** canonical controls `0.00%` by `pixelmatch({threshold: 0.1})`, with watercolor Desktop at **0.07%** ambient variance · **170** blocks across **6** Factory Sprints (**157** global-distinct summaries), **166** DialogueLines (**152** global-distinct; **5** corroborated secondary speakers, **0** ungrounded channel claims), **520** observed-bounded BlockLogEntries · **77** sorted store actions, **17** URL keys, **2** fixed-position allowlist entries · **18/18** baseline trace files byte-exact · **0** literal host, storage or session tokens in public source and bundle.

## 1. What Worked Well

- **A pure, additive pre-backend contract.** `DagTrackBlock`, `DagCausalEdge`, `DialogueExchange`, `DialogueLine` with optional channel, `BlockLogEntry` and `PiecewiseTimeMap` extend the eight-event runtime model without new browser routes or new drawing surfaces. The global sweep-line map folds continuous idle gaps strictly over 120 seconds to one 24px / 350ms bridge, aligning simultaneous boundaries across tracks. The concurrent evaluator uses periodic 16-span checkpoints and #42 Stage eligibility so one Agent's track does not overwrite another's.
- **Lifecycle and source authority survived integration.** Paired started/completed observations now preserve actual overlapping Agent spans; open live tasks stay open to a captured horizon rather than receiving invented completions. Real direct specialist edges remain possible when corroborated; the six current hub-and-spoke Sprints accurately show Ara's coordinator spine. Historic PASS/REVISE verdicts and human Gate decisions stay separate from preview revision requests.
- **Owner-controlled convergence improved release fidelity.** After two `REVISE` rounds Ara stopped automatic fixes. The owner authorized the narrow Gate/telemetry and causality repairs, then paused Gate 2 for richer Option A source context. The final owner-authorized correction removed unsupported recipient speech and unsupported channel claims. The independent final audit passed with 250 unit and 42 browser checks, green CI, current-head evidence, local/Tailscale preview and a separate owner merge approval.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: Early regenerated Factory replay depicted an approved human Gate before the owner had decided. **Root Cause**: A resolution block started when the wait began, so the new concurrent evaluator displayed approval throughout the pending interval. The corrected source models `hitl.requested` as the wait and `hitl.resolved` as a decision-time zero-width milestone; midpoint seeks preserve `NEEDS YOU`.
- **Symptom**: Source ingestion missed snake-case `needs_you` item status, printed self-referential Ara Dossier logs, and reused generic captions. **Root Cause**: Incomplete status normalization and event-context projection. Option A accepts both status spellings and paraphrases matched trace/comment milestones; the six released Sprints now carry 157 distinct block summaries and 520 observed-bounded logs, with zero self-relays or generic `Trace logged` placeholders.
- **Symptom**: Early metric reporting mixed per-Sprint and global uniqueness. **Root Cause**: Summing unique values inside each Sprint double-counts wording shared by different Sprints. Final global figures are 157/170 distinct summaries and 152/166 distinct dialogue lines (per-Sprint unique counts sum to 158 and 154 respectively). Record the denominator and counting scope, not a blended number.
- **Symptom**: Watercolor Desktop control recorded a 0.07% ambient pixel difference; the mobile Stage QA badge remains tiny at native width. **Root Cause**: Snapshot frame variance for an unchanged control and small Stage scale, not a Round 5 layout modification. The actual 7/8 zero-percent controls were disclosed rather than claiming all eight identical. The mobile glyph caveat belongs to Wave 3 Issue #47; the textual Thread verdict remains available.

### Transferable Structural Mechanisms

- **Mechanism**: Treat four coupled replay-provenance boundaries as one fail-closed contract: (1) represent human Gate wait and actual decision as distinct time semantics; (2) release BlockLogEntry only for observed, time-bounded tool/trace/item events, never midpoint or default-success claims, and keep host transcript extraction opt-in and path-confined; (3) emit specialist causal edges only when a joined sender/recipient record corroborates them rather than assuming chronological handoffs; (4) map item speakers by explicit bot identity, never Owner comments by turn proximity, and emit secondary DialogueLines only for matched replies, omitting unknown delivery channels. **Eligibility Proof**: `src/engine/__tests__/dagReplayEngine.test.ts`, `src/engine/__tests__/orcaCorpusExtractor.test.ts`, 250/250 unit, 42/42 E2E, source/bundle privacy scans, frozen-trace hash checks, and independently reviewed public fixtures. Accepted `SIM-0017` records this mechanism.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: This archive writes only one Field Report, one SIM ledger entry and one canonical trace; no shared factory protocol or adapter contract changes. Future `factory-backfill` work, if warranted, remains capped at two independently attributable harness changes per change.
- **SIM Ledger Entry**: Accepted `SIM-0017` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl) carries a reconstructed prediction. `pi / openai-codex/gpt-6-sol` is evidenced for Strategist and Auditor; Kai's implementation model is unknown, not inferred from Role or checkout.
- **Superseded Rules Removed**: Zero host charter/memory rules changed; `docs/factory/bots/` and `docs/factory/skills/` were untouched. The chronology-only edge, synthesized readiness log and unsupported reply/channel templates were replaced by source-correlated replay data; the eight-event wire contract was not superseded.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0017` — decision, telemetry, handoff and speech provenance | `RC-CORROBORATED-DAG-CAUSALITY-GATE-TIMING-AND-DIALOGUE-PROVENANCE` | `scripts/extract-orca-sprints.mjs`, `src/engine/types.ts`, `src/engine/choreography.ts`, `src/engine/__tests__/orcaCorpusExtractor.test.ts` | A valid replay may not preapprove an Owner Gate, claim unobserved checks, infer specialist transfers from adjacency, or put unsourced replies/channels into named Agent dialogue. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: None in this archive. Positive/negative runtime, corpus and validator fixtures retain the source-authority lesson without adding host memory or charter instructions.
- **Product Roadmap Backfill**:
  - [x] Archived canonical `ADR-0002` lifecycle in `docs/factory/traces/issue-45.jsonl`.
  - [x] Appended accepted `SIM-0017` to `docs/factory/sim-ledger.jsonl`.
  - [x] Recorded Field Report #0018; Wave 2 Issue [#46](https://github.com/lance-r17/neuet-agent-studio/issues/46) → Wave 3 Issue [#47](https://github.com/lance-r17/neuet-agent-studio/issues/47) → #38 → #39 → #40 → #6 remain next in the single-flight plan.
  - [ ] No separate `factory-backfill` Issue needed.

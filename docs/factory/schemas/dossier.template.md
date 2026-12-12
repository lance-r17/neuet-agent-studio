# Dossier Handoff & ADR-0002 Event Schema

Every stage transition in the **Software Factory** produces a concise Markdown **Dossier** saved in the active worktree's scratch/run folder (or attached on the shared Bot Item / PR comment) and appends one corresponding JSONL line to `docs/factory/traces/issue-<N>.jsonl`.

---

## 1. Spec Dossier (`Strategist → Orchestrator`)

```markdown
# Spec Dossier — Issue #<N>: <Title>
- **Author**: NAS Strategist (Miro)
- **Target Roles**: NAS Creator (Zoe) | NAS Builder (Kai)
- **Domain Check**: Verified against `GLOSSARY.md` & `ADR-0001..0003` (`PASS` | `NEEDS_ADR`)

## Scope & Module Seams
- **Paths / Blueprints Touched**:
  - `src/...`
- **Adapter Scope**: Core-only (`docs/factory/core/`) | NAS-Web adapter required (`docs/factory/adapters/nas-web/`)
- **Invariants to Preserve**:
  - ...

## Structural Sketch
- **Optionality & Budget (`<= 25` lines)**: For non-UI store, engine, CLI, or script changes, *Strategist* may include one compact text structural sketch **before coding** when it clarifies intent (`Rule 5` visual intent alignment); omit this subsection when redundant.
- **Allowed Forms**: Pseudocode flow, call tree, shallow directory layout, Mermaid sequence diagram, or diff-shape preview in prose or indented text — never UI mockups, PNGs, DB/host changes, or schema gates.
- **Sketch**:
  - `<compact text sketch; omit entire subsection if unused>`

## Turn-0 Acceptance Checklist

### Layer 1 — Executable
- [ ] **C1** `pnpm typecheck`, `pnpm check:exports`, `pnpm check:zero-emoji`, `pnpm check:factory`, `pnpm test`, `pnpm build`, and `pnpm test:e2e` pass.
- [ ] **C2** Deterministic positive and negative unit/E2E fixtures verify the changed contract.

### Layer 2 — Semantic / Visual / Glossary
- [ ] **C3** New prose, UI copy, and traces use canonical `GLOSSARY.md` terminology and obey `docs/adr/0001..0003`.
- [ ] **C4** Visual evidence (`pnpm ui:evidence`) or verified zero-render-delta Hard Rule 9 Exemption matches the frozen PR `HEAD` SHA.
```

---

## 2. Implementation Dossier (`Creator / Builder → Orchestrator`)

Record the deterministic `Risk Band` (`LOW` | `MEDIUM` | `HIGH`) computed from `--classify-risk`, self-flight receipt from `--pre-audit`, and `Blast Radius & Rollback Note`. For `HIGH` diffs, the **Implementation Dossier** note must name affected surfaces and consumers, the rollback trigger, and the safe reversal or host resync operation; non-`HIGH` diffs may mark the note `not-required`.

```markdown
# Implementation Dossier — Issue #<N> (PR #<PR>)
- **Authors**: NAS Creator (Zoe) / NAS Builder (Kai)
- **Worktree & Branch**: `<branch-name>`
- **Pull Request**: `<PR URL>` (`HEAD <sha>`)
- **Risk Band**: `LOW` | `MEDIUM` | `HIGH` (`challengerMode`: `optional` | `ui-targeted` | `mandatory`)
- **Blast Radius & Rollback Note**: `<HIGH: affected surfaces/consumers, rollback trigger, and safe reversal / Hard Rule 8 host resync operation>` | `not-required (non-HIGH)`

## Changes Made
- ...

## Verification Evidence
- `pnpm typecheck`: PASS
- `pnpm check:exports`: PASS
- `pnpm check:zero-emoji`: PASS
- `pnpm check:factory`: PASS
- `pnpm test`: PASS (`<X>/<X>` tests)
- `pnpm build`: PASS
- `pnpm test:e2e`: PASS (`<Y>/<Y>` tests)
- `node scripts/check-factory.mjs --classify-risk --base origin/main --head HEAD --json`: `<LOW|MEDIUM|HIGH>` (`<requiredCards>`)
- `node scripts/check-factory.mjs --pre-audit --pr <PR>`: PASS
- `node scripts/check-factory.mjs --check-pr <PR>`: PASS
- **Hard Rule 9 Visual Evidence / Exemption**: `<ui-evidence/pr-N table @ HEAD>` OR `<verified zero-render-delta Hard Rule 9 Exemption>`
- **Port 5173 Preview**: `pnpm preview:preflight` PASS (`<Local + Tailscale URLs>`)
- **CI Run**: `<GitHub Actions deploy-pages.yml URL>`

## Friction / Edge Cases Noticed (for Field Report)
- ...
```

---

## 3. Audit Verdict Dossier (`Auditor → Orchestrator`)

*Auditor* independently verifies the computed `Risk Band` (`LOW` | `MEDIUM` | `HIGH`), loads the triggered `audit-checks` cards, and records its independent disposition on the `Blast Radius & Rollback Note` for `HIGH` changes (non-`HIGH` diffs may mark the note `not-required`). Following `challengerMode` (`HIGH` mandatory, `MEDIUM` targeted, `LOW` optional), *Auditor* dispatches an isolated **Fresh-Context Consensus Challenger** receiving **only** the originating GitHub Issue, `GLOSSARY.md`, `docs/adr/`, `git diff`, and applicable visual crops (never the Implementation Dossier summary or initial verdict). *Auditor* independently reconciles every counterexample against frozen `HEAD` before issuing `PASS` or `REVISE`.

```markdown
# Audit Verdict Dossier — Issue #<N> (PR #<PR>)
- **Author**: NAS Auditor (Leo)
- **Verdict**: `PASS` | `REVISE`
- **Audit Engine**: `<engine>` (`default` | `owner-approved fallback, Item #<n>`)
- **Risk Band**: `LOW` | `MEDIUM` | `HIGH` (`challengerMode`: `optional` | `ui-targeted` | `mandatory`)
- **Blast Radius & Rollback Note**: `verified (<independent disposition>)` | `not-required (non-HIGH)`
- **Consensus Challenger**: `not-required` | `ran (<engine>, counterexamples accepted: <k>, rejected: <m>)`

## Axis 1 — Spec Compliance (vs. Issue #<N> & Spec Dossier)
- ...

## Axis 2 — Coding Standards & Architecture (`GLOSSARY.md`, `ADR-0001..0003`, Deep Modules)
- ...

## Claim -> Evidence -> Verdict
| Claim | Evidence (`file:line` / command / crop diff) | Verdict |
| :--- | :--- | :--- |
| `<Turn-0 check C1..Ck>` | `<verified command output, diff span, or PNG observation>` | `PASS` \| `REVISE` |

## Independent Verification Run
- `pnpm typecheck && pnpm check:exports && pnpm check:zero-emoji && pnpm check:factory`: PASS/FAIL
- `pnpm test && pnpm test:e2e`: PASS/FAIL
- `node scripts/check-factory.mjs --classify-risk --base origin/main --head HEAD --json`: `<LOW|MEDIUM|HIGH>` (triggered cards loaded)
- `node scripts/check-factory.mjs --pre-audit --pr <PR>`: PASS/FAIL
- `node scripts/check-factory.mjs --check-pr <PR>`: PASS/FAIL
- Live Preview HTTP/DOM sanity (`5173`): PASS/FAIL

## Required Revisions (empty if `PASS`)
Tag each required defect with `GUARD` regret priority (`[REGRESSION / Δ_hurt]` priority 2 above `[GAP / Δ_gap]` priority 1); any required defect in either tier yields `Verdict: REVISE`.
1. `[REGRESSION / Δ_hurt]` (Priority 2): `<broken existing invariant or regression + file:line>`
2. `[GAP / Δ_gap]` (Priority 1): `<unmet spec requirement + file:line>`
```

---

## 4. `ADR-0002` Runtime Event JSONL Record (`docs/factory/traces/issue-<N>.jsonl`)

Each stage transition appends one single-line LF-terminated JSON object matching `AgentRuntimeAdapter` ([ADR-0002](../../adr/0002-dual-mode-event-driven-agent-runtime.md)) and enforced strictly by `pnpm check:factory`:

- `ts`: Strict ISO UTC timestamp (`YYYY-MM-DDTHH:MM:SSZ` or millisecond precision).
- `issue`: Positive integer matching the trace filename (`issue-<N>.jsonl`).
- `event`: One of the 8 `RuntimeEventType` values (`run.started`, `task.assigned`, `tool.invoked`, `dossier.relayed`, `qa.completed`, `hitl.requested`, `hitl.resolved`, `output.archived`).
- `from` / `to`: Canonical Factory IDs (`ara`, `miro`, `zoe`, `kai`, `leo`), plus `owner`, `archive`, or `squad` only where semantically valid (archived **Outputs** end at `to: "archive"`; human **Approval Gate** requests target `to: "owner"` and resolutions originate at `from: "owner"`; host operations write `from: "ara"`, `to: "ara"` with `tool`; completed audits write `from: "leo"` with `auditEngine`). Never write `"host"` or `"fallback-auditor"` in new trace rows.
- `role`: Lowercase `RoleId` (`orchestrator`, `strategist`, `creator`, `builder`, `auditor`).
- `station`: Canonical `StationCapability` token (`command`, `workstation`, `pitch_board`, `roundtable`, `deep_focus`, `fuzz_rig`, `outbox`, `compaction_lounge`, `qa_review`). Legacy aliases (`cmd`, `holo`, `board`, `desk`) are permitted only in verified historical prefix rows.
- `gate`: Canonical `spec_signoff`, `merge_signoff`, `pre_publish`, or `engine_fallback` (explicitly a recorded governance label for quota/engine escalations, not a fourth interactive `ApprovalGateKind`). Legacy labels (`spec_gate`, `auditor_quota_fallback`, `hardware_telemetry`) are disallowed on new rows.
- `eventId` / `lifecycle` / `startedAt` / `endedAt` / `durationMs` *(optional, Additive Choreography Telemetry)*: Optional execution-lifecycle pair identifier (`eventId` non-empty string for pairing `started` and `completed` records in Thread/Choreography), `lifecycle` (`started` | `completed`), monotonic ISO UTC timestamps (`startedAt` <= `endedAt`), and non-negative finite `durationMs` (omitted safely in legacy traces).

```jsonl
{"ts":"2026-12-03T04:15:00Z","issue":2,"event":"task.assigned","from":"ara","to":"miro","role":"strategist","station":"roundtable","summary":"Audit Issue #2 SVG kit scope and glossary invariants"}
{"ts":"2026-12-03T04:20:00Z","issue":2,"event":"dossier.relayed","from":"miro","to":"zoe","role":"creator","station":"pitch_board","dossierKind":"spec","summary":"Spec Dossier approved: 28 vector icons and 10 portraits"}
{"ts":"2026-12-03T04:55:00Z","issue":2,"event":"tool.invoked","from":"kai","to":"kai","role":"builder","station":"workstation","tool":"terminal_verify","summary":"Typecheck, Vitest, and Playwright E2E checks passed"}
{"ts":"2026-12-03T05:05:00Z","issue":2,"event":"qa.completed","from":"leo","to":"ara","role":"auditor","station":"qa_review","verdict":"PASS","auditEngine":"pi","summary":"Two-axis Spec and Standards audit passed on PR #11"}
{"ts":"2026-12-03T05:06:00Z","issue":2,"event":"hitl.requested","from":"ara","to":"owner","role":"orchestrator","station":"command","gate":"merge_signoff","summary":"Needs you: review port 5173 Tailscale preview and approve merge"}
{"ts":"2026-12-03T05:20:00Z","issue":2,"event":"output.archived","from":"ara","to":"archive","role":"orchestrator","station":"outbox","pr":11,"fieldReport":"docs/factory/field-reports/0001-issue-2-zero-emoji-svg-kit.md"}
```

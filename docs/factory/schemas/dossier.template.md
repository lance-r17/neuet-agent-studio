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
- **Files / Blueprints Touched**:
  - `src/...`
- **Invariants to Preserve**:
  - ...

## Acceptance & Verification Checklist
- [ ] ...
```

## 2. Implementation Dossier (`Creator / Builder → Orchestrator`)

```markdown
# Implementation Dossier — Issue #<N> (PR #<PR>)
- **Authors**: NAS Creator (Zoe) / NAS Builder (Kai)
- **Worktree & Branch**: `<branch-name>`
- **Pull Request**: `<PR URL>`

## Changes Made
- ...

## Verification Evidence
- `pnpm typecheck`: PASS
- `pnpm test`: PASS (`<X>/<X>` tests)
- `pnpm test:e2e`: PASS (`<Y>/<Y>` tests)
- **Port 5173 Preview**: Checked `<branch-name>` served on Local & Tailscale URLs

## Friction / Edge Cases Noticed (for Field Report)
- ...
```

## 3. Audit Verdict Dossier (`Auditor → Orchestrator`)

```markdown
# Audit Verdict Dossier — Issue #<N> (PR #<PR>)
- **Author**: NAS Auditor (Leo)
- **Verdict**: `PASS` | `REVISE`
- **Audit Engine**: `<engine>` (default | owner-approved fallback, Item #<n>)

## Axis 1 — Spec Compliance (vs. Issue #<N> & Spec Dossier)
- ...

## Axis 2 — Coding Standards & Architecture (`GLOSSARY.md`, `ADR-0001..0003`, Deep Modules)
- ...

## Independent Verification Run
- `pnpm typecheck`: PASS/FAIL
- `pnpm test`: PASS/FAIL
- `pnpm test:e2e`: PASS/FAIL
- Live Preview HTTP/DOM sanity (`5173`): PASS/FAIL

## Required Revisions (empty if `PASS`)
1. ...
```

---

## 4. `ADR-0002` Runtime Event JSONL Record (`docs/factory/traces/issue-<N>.jsonl`)

Each stage transition appends one single-line JSON object matching `AgentRuntimeAdapter` ([ADR-0002](../../adr/0002-dual-mode-event-driven-agent-runtime.md)):

```jsonl
{"ts":"2026-11-30T04:15:00Z","issue":2,"event":"task.assigned","from":"ara","to":"miro","role":"strategist","station":"holo","summary":"Audit Issue #2 SVG kit scope & glossary invariants"}
{"ts":"2026-11-30T04:20:00Z","issue":2,"event":"dossier.relayed","from":"miro","to":"zoe","role":"creator","station":"board","dossierKind":"spec","summary":"Spec Dossier approved: 28 vector icons + 10 portraits"}
{"ts":"2026-11-30T04:55:00Z","issue":2,"event":"tool.invoked","from":"kai","to":"kai","role":"builder","station":"desk","tool":"mcp_Bash_terminal","summary":"pnpm typecheck && pnpm test && pnpm test:e2e passed"}
{"ts":"2026-11-30T05:05:00Z","issue":2,"event":"qa.completed","from":"leo","to":"ara","role":"auditor","station":"desk","verdict":"PASS","summary":"Two-axis Spec + Standards audit passed on PR"}
{"ts":"2026-11-30T05:06:00Z","issue":2,"event":"hitl.requested","from":"ara","to":"owner","role":"orchestrator","station":"cmd","gate":"merge_signoff","summary":"Needs you: review port 5173 Tailscale preview & approve merge"}
{"ts":"2026-11-30T05:20:00Z","issue":2,"event":"output.archived","from":"ara","to":"archive","role":"orchestrator","station":"outbox","pr":10,"fieldReport":"docs/factory/field-reports/0001-issue-2-svg-kit.md"}
```

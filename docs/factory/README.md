# Neuet Agent Studio — 5-Role Software Factory Index

Repo-owned source of truth for the self-hosting **Software Factory** ([ADR-0003](../adr/0003-self-hosting-five-role-software-factory.md)). Orca **Roles** under `~/.orca/bots/nas-*` act as Stage-1 host adapters over these contracts until Stage 3 (`LiveSseAdapter`, Issue `#6`) executes them natively.

---

## 1. Document Index

| Layer | Purpose | Path |
| :--- | :--- | :--- |
| **Core Protocol (`H_gen`)** | Single-Flight Queue, Hub-and-Spoke, Gates 1 & 2, Hard Rules 1–8/10/12, Fresh Challenger, 6-Step Teardown, Orca Stage-1 Host Ops | [core/protocol.md](./core/protocol.md) |
| **Core Governance (`H_gen`)** | `pnpm check:factory`, `SIM` ledger, `RRSI` sparsity (`<= 2`) & transferability, `GUARD` `MEMORY.md` hygiene & defect priorities | [core/governance.md](./core/governance.md) |
| **NAS-Web Adapter (`H_env`)** | Conditional frontend rules: `ADR-0001` SVG/zero-emoji/keyed-assets, Hard Rules 9/11/13, Devcontainer & Port `5173` Preview Ops | [adapters/nas-web/README.md](./adapters/nas-web/README.md) |
| **Dossier & Trace Schema** | Spec (Turn-0 `C1..Ck`), Implementation, Audit (`Claim -> Evidence -> Verdict`), strict `ADR-0002` JSONL contract | [schemas/dossier.template.md](./schemas/dossier.template.md) |
| **Field Report Schema** | One-off vs. transferable separation, `RRSI` attribution table, `SIM` cross-links, guarded `MEMORY.md` backfill | [schemas/field-report.template.md](./schemas/field-report.template.md) |
| **SIM Experience Ledger** | Structured `accepted`/`superseded`/`rejected` rule provenance ledger | [sim-ledger.jsonl](./sim-ledger.jsonl) |
| **Role Charters & Skills** | Concise 5-**Role** charters (`docs/factory/bots/*/SOUL.md`), conditional loader (`nas-factory-protocol`), modular cards (`audit-checks`) | [skills/nas-factory-protocol/SKILL.md](./skills/nas-factory-protocol/SKILL.md) · [skills/audit-checks/SKILL.md](./skills/audit-checks/SKILL.md) |

---

## 2. The 5-Role NAS Squad

| Role Adapter Name | Studio Persona | Governing Role | Default Host Engine | Core SDLC Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **`NAS Orchestrator (Ara)`** | **Ara** | *Orchestrator* | `antigravity` | Single-Flight Queue, shared item ownership, Hub-and-Spoke **Dossier** routing, quality gating, human **Approval Gates**, teardown, **Field Reports**. |
| **`NAS Strategist (Miro)`** | **Miro** | *Strategist* | `pi` | Audits scope against `GLOSSARY.md` & `docs/adr/`, surfaces Gate 1 trade-offs, writes **Spec Dossiers** with Turn-0 binary checklists (`C1..Ck`). |
| **`NAS Creator (Zoe)`** | **Zoe** | *Creator* | `antigravity` | Implements 2.5D Ligne Claire SVGs, portraits, `<IsoCanvas>` layers, themes, and additive visual kits in isolated child worktrees. |
| **`NAS Builder (Kai)`** | **Kai** | *Builder* | `antigravity` | Implements TypeScript engine/store state machines, Vitest/Playwright suites, deterministic tooling, PRs, and port `5173` live preview. |
| **`NAS Auditor (Leo)`** | **Leo** | *Auditor* | `pi` | Independent cross-engine Spec + Standards audit, modular card checks, Fresh-Context Consensus Challenger reconciliation, post-merge **Field Reports**. |

Default engines follow `ADR-0003`; live assignments follow `orca bot list`. Any mid-cycle substitution requires Gate 12 owner approval.

---

## 3. SDLC Pipeline & Quick Hard-Rule Reference

```mermaid
flowchart TD
    Q["GitHub Issue (ready-for-agent + factory:queued)"] --> ARA["NAS Orchestrator (Ara)<br/>Single-Flight Slot + Shared Item"]
    ARA -->|"Spec Check"| MIRO["NAS Strategist (Miro)"]
    MIRO -->|"Ambiguous / ADR Tradeoff"| GATE1["Gate 1: Spec Gate (Needs you)"]
    GATE1 -->|"Owner Resolves"| MIRO
    MIRO -->|"Spec Dossier (C1..Ck)"| ARA
    ARA -->|"Isolated Worktree"| BUILD["NAS Creator (Zoe) / NAS Builder (Kai)<br/>Implementation + PR Open/Update"]
    BUILD -->|"Implementation Dossier"| ARA
    ARA -->|"Cross-Engine Audit"| LEO["NAS Auditor (Leo) + Fresh Challenger<br/>Two-Axis Review + Gates + Preview"]
    LEO -->|"REVISE [Δ_hurt / Δ_gap]"| ARA
    ARA -->|"Retained Session Loop"| BUILD
    LEO -->|"Verdict: PASS"| GATE2["Gate 2: Merge & Live-Preview Gate (Needs you)<br/>PR + 5173 Preview + Audit Evidence"]
    GATE2 -->|"Owner Approves & Merges"| RETRO["Post-Merge Teardown + Field Report (#NNNN)<br/>sim-ledger.jsonl + GUARD Memory + Canonical Trace"]
```

- **Hard Rules 1–8, 10, 12** (Core & Stage-1 Host Ops): [core/protocol.md](./core/protocol.md)
- **Hard Rules 9, 11, 13** (NAS-Web Visual Evidence, Floating-Chrome Overlap & 2D `WKWebView` Containment): [adapters/nas-web/README.md](./adapters/nas-web/README.md)

---

## 4. Three-Stage Graduation Roadmap

- **Stage 1 — Orca Host Runtime**: 5 `NAS` Role adapters execute `docs/factory/` contracts over `orcad`, emitting **Dossiers**, **Field Reports**, `SIM` records, and `ADR-0002` JSONL traces.
- **Stage 2 — Visual Self-Observation Bridge**: `MockScenarioAdapter` replays `docs/factory/traces/issue-*.jsonl` directly on the 2.5D **Floorplan** with `NEEDS YOU` **Approval Gates**.
- **Stage 3 — Native Studio Framework (Issue `#6`)**: `LiveSseAdapter` runs `docs/factory/` charters, schemas, and `mcp_sandbox` trust natively inside Neuet Agent Studio.

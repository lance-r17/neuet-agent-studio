# Neuet Agent Studio — 5-Role Software Factory Runbook

This directory (`docs/factory/`) is the **portable, repo-owned source of truth** for the self-hosting **Software Factory** that builds and evolves `neuet-agent-studio` ([ADR-0003](../adr/0003-self-hosting-five-role-software-factory.md)).

 Orca Bots (`~/.orca/bots/nas-*`) act as **Stage-1 host adapters** over these contracts; our future native agent framework (Issue #6) will execute the exact same **Role** charters, **Dossier** handoffs, **Approval Gate** payloads, and `ADR-0002` runtime events directly.

---

## 1. The 5-Role NAS Squad

| Orca Bot Name | Studio Persona | Governing Role | Host Engine | Core SDLC Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **`NAS Orchestrator (Ara)`** | **Ara** | *Orchestrator* | `antigravity` | Owns the Single-Flight Queue, creates the shared Bot Item ledger, routes **Dossiers** hub-and-spoke across Roles, enforces *Auditor* PASS/FAIL loops, raises human `Needs you` **Approval Gates**, and closes cycles with **Field Reports**. |
| **`NAS Strategist (Miro)`** | **Miro** | *Strategist* | `pi` | Audits issue scope against [GLOSSARY.md](../../GLOSSARY.md) & `docs/adr/`, resolves ambiguities (or triggers **Gate 1: Spec Gate**), and produces the actionable **Spec Dossier**. |
| **`NAS Creator (Zoe)`** | **Zoe** | *Creator* | `antigravity` | Designs and implements 2.5D Ligne Claire vector SVGs, character portraits, `<IsoCanvas>` visual choreography, theme tokens, and UI layout fidelity inside isolated child git worktrees. |
| **`NAS Builder (Kai)`** | **Kai** | *Builder* | `antigravity` | Implements TypeScript engine/pathfinding/blueprint logic, `createWorkspaceStore` state transitions, Vitest TDD suites, and Playwright E2E tests inside isolated child git worktrees; opens/updates the branch PR. |
| **`NAS Auditor (Leo)`** | **Leo** | *Auditor* | `pi` | Runs an independent cross-harness two-axis review (Spec compliance + Repo coding standards), verifies `pnpm typecheck && pnpm test && pnpm test:e2e` + live port `5173` Tailscale preview, emits a `PASS` / `REVISE` **Audit Dossier**, and drafts the post-merge **Field Report**. |

---

## 2. End-to-End SDLC Pipeline & Approval Gates

```mermaid
flowchart TD
    Q["GitHub Issue (ready-for-agent + factory:queued or Manual Chat Trigger)"] --> ARA["NAS Orchestrator (Ara)<br/>Claims Single-Flight Slot + Creates Bot Item"]
    ARA -->|"handoff: Spec Check"| MIRO["NAS Strategist (Miro · pi)"]
    MIRO -->|"Ambiguous / ADR Tradeoff"| GATE1["Approval Gate 1: Spec Gate (Needs you)"]
    GATE1 -->|"Human Answers"| MIRO
    MIRO -->|"Spec Dossier Ready"| ARA
    ARA -->|"handoff: Build in Child Worktree"| BUILD["NAS Creator (Zoe) & NAS Builder (Kai · antigravity)<br/>Isolated Child Worktree + PR Open/Update"]
    BUILD -->|"Implementation Dossier"| ARA
    ARA -->|"handoff: Cross-Engine Audit"| LEO["NAS Auditor (Leo · pi)<br/>Spec + Standards Review + Tests + 5173 Preview Check"]
    LEO -->|"Verdict: REVISE"| ARA
    ARA -->|"Revision Loop"| BUILD
    LEO -->|"Verdict: PASS"| GATE2["Approval Gate 2: Merge & Live-Preview Gate (Needs you)<br/>PR Link + Local/Tailscale URLs + Audit Summary"]
    GATE2 -->|"Human Approves & Merges"| RETRO["Post-Ticket Field Report (#NNNN)<br/>MEMORY.md + docs/factory/field-reports/ + factory-backfill Issues + ADR-0002 Trace"]
```

### Hard Runtime Rules (Orca Stage-1 Host)
1. **Zero Repo Edits in Bot Homes**: Bots never clone or edit code inside `~/.orca/bots/<slug>/`. All code reads/writes run inside isolated child git worktrees spawned via `orca orchestration worker-start --environment local --worktree new-child` (or on a dedicated `feat/issue-<N>-*` worktree).
2. **Hub-and-Spoke Handoffs Only**: In `orcad`, child-worktree workers cannot call `orchestration send --to bot:<other> --type handoff` (`BOT_REQUEST_WORKER_HANDOFF_REFUSAL`). Workers report `worker_done` to their owning Role bot; Role bots send structured **Dossiers** back to **`NAS Orchestrator (Ara)`** via `orca orchestration send --to "bot:NAS Orchestrator (Ara)" --item <item_id> --type handoff`.
3. **Explicit Coordinator Quality Gate**: Because a review worker uncovering P0 bugs still finishes `worker_done --outcome succeeded`, **Ara** must read **Leo**'s **Audit Dossier** `verdict` (`PASS` vs `REVISE`) before advancing to **Gate 2**.
4. **Single-Flight Queue**: Never run more than **1** `factory:in-flight` ticket/PR simultaneously unless the owner explicitly requests parallel worktrees. This keeps `main` rebases clean and guarantees port `5173` (`http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/`) points unambiguously to the candidate branch under review.
5. **Two Mandatory Human Approval Gates**:
   - **Gate 1 — Spec Gate**: Triggered before coding *only* if the issue lacks `ready-for-agent` or *Miro* surfaces an unresolved domain/ADR tradeoff.
   - **Gate 2 — Merge & Live-Preview Gate**: Triggered after *Leo (Auditor)* records `verdict: PASS` on an open PR with green `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, and live port `5173` preview links. **No bot or worker may ever run `gh pr merge` without explicit owner approval on Gate 2.**

---

## 3. Experience Backfill Loop (3 Outputs per Ticket)

Every completed ticket must leave behind:
1. **Role `MEMORY.md` Entry**: One dated, high-signal operational lesson per affected bot (managed with `orca bot memory forget` when superseded).
2. **Field Report (`docs/factory/field-reports/NNNN-<slug>.md`)**: Written from [field-report.template.md](./schemas/field-report.template.md), capturing what worked, where handoffs or tools had friction, and concrete **Product Backfill Actions** (either updating open Issues `#3`–`#6` or filing a new `factory-backfill` GitHub issue).
3. **`ADR-0002` Runtime Event Trace (`docs/factory/traces/issue-<N>.jsonl`)**: Append-only JSONL log using `AgentRuntimeAdapter` event types (`task.assigned`, `tool.invoked`, `dossier.relayed`, `qa.completed`, `hitl.requested`, `output.archived`) so Neuet Agent Studio can visually replay its own **Software Factory** sprints on the 2.5D **Floorplan**.

---

## 4. Three-Stage Graduation Roadmap

- **Stage 1 — Orca Bot Host Runtime (Active Now, Issues #2–#4)**:
  5 `NAS` Orca Bots execute `docs/factory/` contracts over `orcad`, generating real **Dossiers**, **Field Reports**, and `ADR-0002` JSONL traces.
- **Stage 2 — Visual Self-Observation Bridge (Issue #5)**:
  `MockScenarioAdapter` loads `docs/factory/traces/issue-*.jsonl` so you can watch *Ara*, *Miro*, *Zoe*, *Kai*, and *Leo* physically walk the 2.5D Ligne Claire **Floorplan**, relay **Dossiers**, and raise `NEEDS YOU` **Approval Gates** from real historical sprints.
- **Stage 3 — Native Studio Agent Framework (Issue #6)**:
  `LiveSseAdapter` + our lightweight TypeScript multi-agent runner execute `docs/factory/bots/*/SOUL.md` and `docs/factory/schemas/*` natively inside Neuet Agent Studio with scoped **MCP Modules** and persistent SQLite **Approval Gate** checkpoints.

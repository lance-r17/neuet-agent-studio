# Field Report #0000 — Orca Host Runtime Study & Software Factory Bootstrap

- **Date**: 2026-11-30
- **Issue**: `#9` (Bootstrap 5-Role NAS Software Factory)
- **Participating Squad**: Architectural Discovery (`antigravity` coordinator + `stablyai/orca` research subagent)
- **Cycle Metrics**: Pre-flight architecture pass prior to Issue `#2`

## 1. What Worked Well
- **Exact Domain Isomorphism**: Orca's native Bot primitives (`SOUL.md` persona, `MEMORY.md` durable memory, `.orca/bot-tools.json` scoped MCP servers, and `bot-items.sqlite` `needs-you` multi-option cards) map 1:1 onto **Neuet Agent Studio**'s **Role**, **Loadout** (**MCP Module** + **Protocol**), **Dossier**, and **Approval Gate** (`NEEDS YOU`) domain model.
- **Cross-Engine Availability**: Having both `antigravity` and `pi` live in the devcontainer lets us assign *Builder*/*Creator* (`antigravity`) and *Auditor* (`pi`) to distinct agent harnesses so code review is genuinely independent.

## 2. Coordination & Runtime Friction Observed (in Headless `orcad`)
1. **`worker_done: succeeded` Does Not Mean `Audit: PASS`**:
   - *Observation*: In Orca's DAG scheduler, a reviewer worker that discovers P0 spec bugs still exits with `worker_done --outcome succeeded`, which automatically unblocks downstream `--deps` tasks unless an explicit decision gate or coordinator verdict check intervenes.
   - *Studio Product Insight*: In Issue #4/#5/#6, an *Auditor* **Agent** running `proto_adversarial` must emit a typed domain verdict (`PASS` vs `REVISE`) distinct from transport-level process completion!
2. **Worker-to-Peer-Bot Handoff Refusal (`BOT_REQUEST_WORKER_HANDOFF_REFUSAL`)**:
   - *Observation*: Child-worktree workers cannot hand jobs directly to sibling bots; they must return to their owning Role bot, which routes through the *Orchestrator*.
   - *Studio Product Insight*: Validates **Neuet Agent Studio**'s Loop A/B/C spatial design where *Ara (Orchestrator)* in `Command Pod` acts as the explicit routing hub rather than allowing unconstrained N×N peer spaghetti.
3. **Preview Port Contention Across Parallel Worktrees**:
   - *Observation*: Multiple concurrent feature worktrees cannot bind port `5173` (`--strictPort`) for Tailscale live preview simultaneously without colliding.
   - *Mitigation & Product Insight*: Enforced a **Single-Flight Queue** (`max 1 factory:in-flight PR`) for Stage 1, and noted dynamic preview port allocation / worktree preview switching as a practical multi-agent studio feature for Issue #6.
4. **Headless Embedded Browser Degradation (`browser_unavailable`)**:
   - *Observation*: Headless `orca-ide serve` lacks Electron's embedded browser unless `ORCA_BROWSER_EXECUTABLE` is pointed at Chromium, whereas repo-local Playwright (`pnpm test:e2e`) works deterministically in every child worktree.

## 3. Backfill Actions into Neuet Agent Studio
- **Product Roadmap Backfill**:
  - Backfill typed `AuditVerdict` (`PASS` | `REVISE`) vs. `ExecutionOutcome` separation into Issue #5 (`MockScenarioAdapter`) & Issue #6 (`LiveSseAdapter`) event payloads (`qa.completed`).
  - Seed `docs/factory/traces/issue-9.jsonl` as the first valid `ADR-0002` trace fixture.

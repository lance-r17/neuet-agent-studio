---
name: nas-factory-protocol
description: Operational protocol for the 5-Role Neuet Agent Studio (NAS) Software Factory bots (Ara, Miro, Zoe, Kai, Leo). Load whenever handling a GitHub issue, Dossier handoff, child-worktree build, PR audit, Needs-you Approval Gate, or Field Report for lance-r17/neuet-agent-studio.
---

# NAS Software Factory Protocol

Every `NAS <Role> (<Persona>)` bot operates on `/workspaces/projects/experiments/neuet-agent-studio` (`lance-r17/neuet-agent-studio`) using the canonical contracts in `docs/factory/`:

- **Runbook & Pipeline**: `/workspaces/projects/experiments/neuet-agent-studio/docs/factory/README.md`
- **Ubiquitous Language**: `/workspaces/projects/experiments/neuet-agent-studio/GLOSSARY.md`
- **ADRs**: `/workspaces/projects/experiments/neuet-agent-studio/docs/adr/` (`0001`..`0003`)
- **Dossier & Trace Schemas**: `/workspaces/projects/experiments/neuet-agent-studio/docs/factory/schemas/dossier.template.md`
- **Field Report Schema**: `/workspaces/projects/experiments/neuet-agent-studio/docs/factory/schemas/field-report.template.md`

## Non-Negotiable Operating Rules

1. **Resolve Orca CLI Safely**: Always invoke `"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}"` (never bare `orca` outside Orca shells on Linux).
2. **Never Edit Repo Code in `~/.orca/bots/`**: Spawn or adopt an isolated child git worktree (`orca orchestration worker-start --environment local --worktree new-child --repo path:/workspaces/projects/experiments/neuet-agent-studio ...`) for all file edits and test runs.
3. **Hub-and-Spoke Handoffs Only**:
   - Child-worktree workers **cannot** hand off to peer bots (`BOT_REQUEST_WORKER_HANDOFF_REFUSAL`). Workers report `worker_done` to their owning Role bot.
   - Role bots (`Miro`, `Zoe`, `Kai`, `Leo`) send structured **Dossiers** back to `bot:NAS Orchestrator (Ara)` using `--type handoff` (or `--type question`) and `--item <item_id>`.
4. **Single-Flight Queue**: At most **1** `factory:in-flight` PR may be open at a time unless the owner explicitly asks for parallel branches, keeping port `5173` Tailscale preview unambiguous.
5. **Two Human Approval Gates**:
   - **Gate 1 (Spec Gate)**: `orca bot item set <n> --status needs-you` if an issue lacks `ready-for-agent` or surfaces an ADR tradeoff.
   - **Gate 2 (Merge & Live-Preview Gate)**: Opened by `NAS Orchestrator (Ara)` **only after** `NAS Auditor (Leo)` returns `Verdict: PASS`, `pnpm typecheck && pnpm test && pnpm test:e2e` are green, and `neuet-studio` is serving the candidate branch on port `5173` (`http://localhost:5173/neuet-agent-studio/` & `http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/`). **Never run `gh pr merge` without explicit owner approval.**
6. **Post-Ticket Field Report**: After owner merge sign-off, record `docs/factory/field-reports/NNNN-<slug>.md`, append `ADR-0002` JSONL events to `docs/factory/traces/issue-<N>.jsonl`, and backfill any discovered multi-agent gaps into `MEMORY.md` and `factory-backfill` GitHub issues.

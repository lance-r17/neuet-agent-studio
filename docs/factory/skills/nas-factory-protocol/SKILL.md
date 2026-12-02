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
   - **Gate 2 (Merge & Live-Preview Gate)**: Opened by `NAS Orchestrator (Ara)` **only after** `NAS Auditor (Leo)` returns `Verdict: PASS`, `pnpm typecheck && pnpm check:exports && pnpm test && pnpm test:e2e` are green, and `neuet-studio` is serving the candidate branch on port `5173` (`http://localhost:5173/neuet-agent-studio/` & `http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/`, verified via `pnpm preview:preflight`). **Never run `gh pr merge` without explicit owner approval.**
6. **Scoped Child-Worktree Trust Policy**: Stage-1 child worktrees under `/home/node/orca/workspaces` are pre-trusted via `trustedWorkspaces` in `~/.gemini/antigravity-cli/settings.json` for routine file edits and test runs while `main` push/merge stays behind **Approval Gate 2**. (`orca orchestration worker-start` has no per-dispatch trust flag today; this boundary rehearses Issue #6's `LiveSseAdapter` / `mcp_sandbox` per-dispatch trust vs. human **Approval Gate** split.)
7. **Multi-Role Sequential Branch Handoffs**: When an upstream **Role** pushes a shared feature branch (`feat/issue-<N>-...`), any downstream **Role** working in its own child worktree **must never** run `git checkout -B <branch>` (the sibling child worktree still holds that local branch locked). Instead run:
   1. `git fetch origin`
   2. `git reset --hard origin/<branch>` (on its own child-worktree local branch)
   3. `git push -u origin HEAD:<branch>`
8. **Retained-Session Revision Reuse**: Route *Auditor* (`REVISE`) and **Approval Gate 2** revision loops as follow-up dispatches to the still-open child-worktree worker session via `"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}" orchestration send --to dispatch:<id>` by default (0 approval prompts on retained sessions vs. 71 across fresh Phase 1+2 sessions); only spawn a fresh `worker-start` session if the retained session is gone.
9. **Post-Merge Teardown & Contract Sync (Orchestrator Only, After Gate 2 Merge)**:
   - Never delete child worktrees mid-cycle. Only after `gh pr view <PR> --json state -q .state` == `MERGED` (do **not** use `git branch --merged` because squash merges rewrite commit SHAs):
     1. Confirm PR state is `MERGED`.
     2. Verify every cycle child worktree has empty `git status --porcelain` (if dirty, **stop and ask**).
     3. Fast-forward `/workspaces/projects/experiments/neuet-agent-studio` (`git pull --ff-only`) and re-point/restart the port `5173` `neuet-studio` PTY on `main` *before* removing the preview worktree.
     4. Remove each cycle child worktree via `"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}" worktree rm --worktree <selector> --delete-branch`.
     5. Prune leftover squash-merged local branches (`git branch -D <branch>`) after step 1 confirmed `MERGED`.
     6. Verify via `"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}" worktree ps` and `git worktree list` that no cycle child worktrees remain.
   - If the merged PR modified `docs/factory/bots/` or `docs/factory/skills/`, run `bash scripts/sync-nas-bots.sh` from `main` so `~/.orca/bots/nas-*` stay in sync.
10. **Post-Ticket Field Report**: After owner merge sign-off and teardown, record `docs/factory/field-reports/NNNN-<slug>.md`, append `ADR-0002` JSONL events to `docs/factory/traces/issue-<N>.jsonl`, and backfill any discovered multi-agent gaps into `MEMORY.md` and `factory-backfill` GitHub issues.
11. **Engine Quota Fallback & Floating-Chrome Guard**: On a host-engine `429`/quota/outage error, stop and report to `NAS Orchestrator (Ara)`; Ara raises `Needs you` with the README Hard Rule 12 options. Never silently substitute engines or skip audit. Fallback audits are fresh, read-only, full two-axis, and record `Audit Engine`. PRs touching floating chrome must satisfy README Hard Rule 11 (pairwise `boundingBox()` at `1440×900` + `1024×664`, plus `390×844` when rendered in `<MobileShell>`) and README Hard Rule 13 (2D Visual-Viewport Containment).

# Core Software Factory Protocol (`H_gen`)

Portable 5-**Role** SDLC orchestration contract ([ADR-0003](../../adr/0003-self-hosting-five-role-software-factory.md)). Stage-1 Orca Host commands are isolated in their own subsection below so Stage-3 native execution (`LiveSseAdapter`, Issue `#6`) can run the same protocol directly.

---

## 1. Portable 5-Role SDLC Invariants

1. **Isolated Workspace Execution**: Never edit repository contents inside adapter home folders. All exploration and implementation run inside isolated feature branches or child worktrees.
2. **Hub-and-Spoke Coordination**: Downstream **Roles** (*Strategist*, *Creator*, *Builder*, *Auditor*) report completed **Dossiers** exclusively to *Orchestrator* (*Ara*), who routes stages sequentially and holds quality gating.
3. **Explicit Coordinator Quality Gate & Audit Loop Hard Circuit Breaker**:
   - A completed review task signals execution completion, not approval. *Orchestrator* must read *Auditor*'s structured **Audit Verdict Dossier** (`PASS` vs `REVISE`) before advancing to **Approval Gate 2**.
   - **Audit Loop Hard Circuit Breaker**: After **`2` consecutive `REVISE` verdicts** on a single PR without converging (with an **absolute maximum ceiling of `3` `REVISE` rounds** per PR), automatic routing into another implementation or fix loop is strictly prohibited. `NAS Orchestrator (Ara)` must **immediately halt the revision loop** and open an owner `Needs you` **Approval Gate** summarizing the unresolved disagreements so the human operator decides whether to approve an override, switch approach, or close/split the PR.
4. **Single-Flight Queue**: Execute at most **1** `factory:in-flight` issue/PR at a time unless explicitly overridden by the human operator, keeping `main` fast-forwards and live previews unambiguous.
5. **Two Mandatory Human Approval Gates**:
   - **Gate 1 — Spec Gate (`spec_signoff`)**: Pause before implementation whenever an issue lacks `ready-for-agent` or *Strategist* surfaces an unresolved domain/ADR trade-off.
   - **Gate 2 — Merge & Live-Preview Gate (`merge_signoff`)**: Open only after *Auditor* emits `Verdict: PASS` on an open PR with all required verification gates green and candidate preview reachability verified. **Never merge a PR or close an issue without explicit human approval on Gate 2.** *(Even when CI skips Playwright E2E on inert-docs diffs, Gate 2 human sign-off remains mandatory.)*
6. **Fresh-Context Adversarial Audit + Consensus Challenger**:
   - *Auditor* runs on an independent cross-engine session (`pi` default per `ADR-0003`; fallback requires Gate 12 approval) and never shares write context with *Creator* or *Builder*.
   - For UI, store, or architecture-sensitive PRs, *Auditor* dispatches a read-only **Fresh-Context Consensus Challenger** receiving **only** the originating GitHub Issue, `GLOSSARY.md`, `docs/adr/`, `git diff`, and applicable visual crops (never the **Implementation Dossier** summary or initial verdict). Challenger acts solely as an adversarial counterexample finder — never as implementer, Audit substitute, fallback authorization, or human sign-off.
   - **Challenger Materiality Gate & Cap**: Cap **Fresh-Context Consensus Challenger** dispatches at **at most `1–2` rounds per PR**. Challenger findings may block (`REVISE`) **only** on realistic, reachable business/domain/`ADR` contract, security, or user-facing regression risks. Synthetic or contrived edge cases targeting internal validator scripts (such as pathological nested CommonMark HTML-block edge cases or natural-language grammar corner cases) **must** be classified as **`Non-blocking / Deferred`** and **must never** trigger infinite `REVISE` cycles.
7. **Owner-Approved Engine Fallback (Hard Rule 12)**:
   - On quota/rate-limit/outage errors, halt and escalate to *Orchestrator*, who opens a human **Approval Gate** offering: (a) wait for quota reset/top-up, (b) owner model/engine switch, or (c) owner-authorized fresh read-only independent fallback session.
   - Never silently substitute engines, skip Audit, or let an implementing session audit its own PR. Record `Audit Engine: <engine> (owner-approved fallback, Item #<n>)` in the **Audit Verdict Dossier** and trace (`gate: "engine_fallback"`).
8. **Ordered Post-Merge Teardown (Only After Gate 2 Merge)**:
   1. Confirm GitHub records the PR state as `MERGED` (never gate on `git branch --merged`, because squash merges rewrite commit SHAs).
   2. Verify every cycle child worktree has empty `git status --porcelain`; if dirty, stop and ask.
   3. Fast-forward the primary `main` checkout and hand live preview back to `main` *before* deleting any child worktree.
   4. Remove cycle child worktrees cleanly.
   5. Prune squash-merged local feature branches (and any `ui-evidence/pr-<PR>` orphan branch locally and on `origin`) strictly after step 1 confirmed `MERGED`.
   6. Confirm clean worktree/branch listings (`pnpm check:factory --check-pr <PR> --check-teardown` is read-only and never auto-deletes).

---

## 2. Stage-1 Orca Host-Specific Instructions

These host bindings apply **only** while running over Orca (`orcad`):

- **CLI Resolution**: Always invoke `"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}"`.
- **Child-Worktree Trust Policy (Hard Rule 6)**: Pre-trust `/home/node/orca/workspaces` in `~/.gemini/antigravity-cli/settings.json` (`trustedWorkspaces`) for routine child-worktree edits/tests while keeping `main` push and PR merge behind **Gate 2**.
- **Group Handoffs (Hard Rule 2)**: Child-worktree sessions report `worker_done` to their owning **Role**; **Roles** hand **Dossiers** back to *Orchestrator* via `orca orchestration send --to "bot:NAS Orchestrator (Ara)" --item <n> --type handoff` (omitting `--chat new` inside Bot Groups, setting Item status to `waiting` while peers own the turn).
- **Sequential Multi-Role Branch Handoff (Hard Rule 7)**: When *Builder* adopts a branch still checked out in *Creator*'s sibling worktree, **never** run `git checkout -B <branch>`; instead run `git fetch origin`, `git reset --hard origin/<branch>`, and `git push -u origin HEAD:<branch>`.
- **Retained-Session Revision Reuse (Hard Rule 10)**: Route *Auditor* (`REVISE`) and Gate 2 revision rounds via follow-up messages on the still-open child-worktree dispatch (`orca orchestration send --to dispatch:<id>`) whenever possible.
- **Host Contract Sync (Hard Rule 8)**: After merging any PR modifying `docs/factory/bots/` or `docs/factory/skills/`, run `bash scripts/sync-nas-bots.sh` from fast-forwarded `main` (never mid-PR) and verify with `pnpm check:factory --check-host`.

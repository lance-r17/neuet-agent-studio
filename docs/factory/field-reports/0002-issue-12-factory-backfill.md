# Field Report #0002 — Issue #12: Software Factory Backfill #0001 (Trust Policy, Branch Handoffs, Teardown, Preview Ops & Export Guard)

- **Date**: 2026-12-01
- **Issue / PR**: `#12` / `PR #13` (squash merge `d4f0c6f`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist)`, `Kai (Builder)` *(solo; Zoe not needed)*, `Leo (Auditor)`
- **Cycle Metrics**: `0` revision loops · `2` human Approval Gates (Gate 1 Spec Gate for Item 1 trust scope + Gate 2 Merge & Live-Preview)

## 1. What Worked Well

- **Gate 1 caught a genuine host security/trust boundary before coding**: *Miro* traced the 80 Issue #2 child-worker prompts to `~/.gemini/antigravity-cli/settings.json` (`trustedWorkspaces` missing `/home/node/orca/workspaces`) and surfaced crisp options to the owner **without touching host trust state** — the first real exercise of the Spec Gate as a security checkpoint, not just a scope checkpoint.
- **Selective Role routing kept the cycle lean**: *Kai* ran solo (no *Zoe* wakeup needed for a docs/tooling/guard ticket), and strict zero-wildcard `knip` adoption caught **21 additional unreferenced module-internal exports/types** beyond the 2 legacy aliases (`TEAM_PRESETS`, `SYNERGIES`) — each individually verified file-confined by *Leo*'s audit with zero behavioral regression.
- **Second consecutive 0-revision PASS cycle**: Negative-path verification (`PREVIEW_PORT=5999 bash scripts/preview-preflight.sh` → exit 1 + remediation) proved the ops script's failure output before merge; post-merge dogfooding by *Ara* verified `sync-nas-bots.sh`, the 6-step worktree teardown, and `preview-preflight.sh` on fast-forwarded `main` — the protocol documents were executed exactly as written in the same cycle that wrote them.

## 2. Coordination & Runtime Friction Observed

- **Symptom**: Host trust-setting activation gap — because bots rightly never edit `~/.gemini/antigravity-cli/settings.json` directly, `trustedWorkspaces` remained `["/workspaces/orca"]` during *Kai*'s build, producing **40 approval prompts** (2 external skill reads, 11 shell commands, 27 in-workspace writes/edits vs. 80 in Issue #2).
  **Root Cause**: The documented Option-1 policy is owner-applied by design (docs-as-code trust boundary); the before/after prompt measurement therefore carries forward to Issue `#3` once the owner applies the host JSON update.
- **Symptom**: Inline shell backtick expansion on `gh issue comment` — passing double-quoted `--body` text containing backticks (`` `worker-start` ``) triggered bash command substitution and required patching via `gh api -X PATCH -F body=@file`.
  **Root Cause**: Shell quoting hazard; enforce `--body-file` for all multiline or backtick-bearing comments.
- **Symptom**: Orca CLI `--environment` flag asymmetry — `orca terminal` accepts `--environment local`, while `--environment` on `orca orchestration send` executes without delivering mail.
  **Root Cause**: Flag semantics differ per subcommand; handoffs should omit `--environment` on `orchestration send`.
- **Symptom**: Bash `set -euo pipefail` + `curl -w '%{http_code}'` — a failing `curl` prints `000` and exits `7`, so `|| echo 000` concatenates into `000000`.
  **Root Cause**: Guard with `|| true` (as `scripts/preview-preflight.sh` does), never `|| echo 000`.
- **Symptom**: Manual `sync-nas-bots.sh` propagation — contract edits in `docs/factory/` still rely on a manual post-merge sync step.
  **Root Cause**: Stage-1 host limitation; candidate for automation in a future cycle (Issue `#5`/`#6` era).

## 3. Backfill Actions into Neuet Agent Studio

- **Bot `MEMORY.md` Updates**:
  - `Ara (Orchestrator)`: Enforce `--body-file` for multiline/backtick-bearing `gh` comments; omit `--environment` on `orchestration send`.
  - `Miro (Strategist)`: Spec Gates can adjudicate host trust/security boundaries — trace prompt friction to its host config root cause and present options without touching host state.
  - `Kai (Builder)`: Guard `curl -w '%{http_code}'` with `|| true` under `set -euo pipefail`; zero-wildcard `knip` configs keep the export guard honest.
  - `Leo (Auditor)`: Negative-path verification of ops scripts (`PREVIEW_PORT=5999`) + host-file mtime/content inspection for documented-but-owner-applied security boundaries.
- **Product Roadmap Backfill** *(check all applied)*:
  - [x] Posted per-dispatch trust vs. human **Approval Gate** UX boundary comment on Issue `#6` (`#6#issuecomment-7286916590`)
  - [ ] No new `factory-backfill` issue required for this meta-backfill cycle (owner host-setting activation & prompt measurement roll directly into Issue `#3`)
  - [x] Appended sprint trace to `docs/factory/traces/issue-12.jsonl` for Issue `#5` / `<IsoCanvas>` replay

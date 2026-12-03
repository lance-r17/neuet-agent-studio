---
name: nas-factory-protocol
description: Operational protocol for the 5-Role Neuet Agent Studio (NAS) Software Factory (Ara, Miro, Zoe, Kai, Leo). Always loads Core protocol and governance; conditionally loads the NAS-Web frontend adapter for UI/render-affecting diffs.
---

# NAS Software Factory Protocol

Every `NAS <Role> (<Persona>)` adapter operates on `/workspaces/projects/experiments/neuet-agent-studio` (`lance-r17/neuet-agent-studio`) via two layered contracts:

1. **Always Load — Core (`H_gen`)**:
   - [Core Protocol](../../core/protocol.md) (Single-Flight Queue, Hub-and-Spoke, Gates 1 & 2, Hard Rules 1–8/10/12, Stage-1 Orca CLI rules, 6-step teardown)
   - [Core Governance](../../core/governance.md) (`pnpm check:factory`, `sim-ledger.jsonl`, `RRSI` sparsity/transferability, `GUARD` `MEMORY.md` hygiene & defect priorities)
   - [GLOSSARY.md](../../../../GLOSSARY.md), [ADRs](../../../adr/0003-self-hosting-five-role-software-factory.md), [Dossier Schema](../../schemas/dossier.template.md), [Field Report Schema](../../schemas/field-report.template.md)
2. **Conditionally Load — NAS-Web Adapter (`H_env`)**:
   - Load [NAS-Web Adapter](../../adapters/nas-web/README.md) whenever the ticket/PR touches `src/components/**`, `src/index.css`, `index.html`, `public/**`, `e2e/**`, `docs/reference/**`, `docs/factory/traces/**`, or any `src/engine/`, `src/store/`, or `src/hooks/` path affecting rendering, layout, viewport sizing, or URL-harness behavior (when uncertain, load it; pure tooling/docs PRs may omit it with an explicit **Hard Rule 9 Visual-Evidence Exemption**).
3. **Audit Verification Cards**:
   - *Auditor* loads targeted cards on demand from [Audit Checks](../audit-checks/SKILL.md) plus the **Fresh-Context Consensus Challenger** sub-pass for UI, store, or architecture-sensitive PRs.

## Non-Negotiable Operational Cues

- **Resolve Orca CLI**: Use `"${ORCA_CLI_COMMAND:-/home/node/.config/orca/cli/bin/orca}"` and never edit repo contents inside `~/.orca/bots/`.
- **Deterministic Gates Before Audit/Gate 2**: Run `pnpm typecheck`, `pnpm check:exports`, `pnpm check:zero-emoji`, `pnpm check:factory`, `pnpm test`, `pnpm build`, `pnpm test:e2e`, and `node scripts/check-factory.mjs --check-pr <PR#>` (plus `pnpm preview:preflight` for live port `5173` reachability).
- **CI E2E Skip Never Waives Gate 2**: Even when `.github/workflows/deploy-pages.yml` skips Playwright Chromium on inert-docs-only diffs, human **Approval Gate 2**, local verification, and explicit owner sign-off remain mandatory before `gh pr merge`.
- **Audit Loop Circuit Breaker & Challenger Cap**: Halt automatic fix routing after `2` consecutive non-converging `REVISE` verdicts (hard ceiling `3` `REVISE` rounds per PR) and open an owner `Needs you` **Approval Gate**; cap Fresh Challenger at `1–2` rounds blocking only realistic reachable regressions (synthetic validator edge cases -> `Non-blocking / Deferred`).
- **Zero Pre-Merge Live Host Mutation**: Never mutate `~/.orca/bots/nas-*` or run `orca bot memory forget` mid-PR; apply `bash scripts/sync-nas-bots.sh` and `pnpm check:factory --check-host` strictly after Gate 2 merge on fast-forwarded `main`.

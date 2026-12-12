# Field Report #0024 — Issue #55: Oxlint Anti-Slop Gate & Monotonic LOC Ratchet

- **Date**: 2026-12-12
- **Issue / PR**: `#55` / `PR #58` (owner-approved squash merge `313c99543ede2e26d8eb9be8d40e3827f460e59f`, 2026-12-12T06:00:18Z)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · pi / openai-codex/gpt-6.2-sol)`, `Kai (Builder · antigravity / gemini-pro-orchestrator-neon)`, `Leo (Auditor and isolated Challenger · pi / openai-codex/gpt-6-sol)`. No Creator phase.
- **Cycle Metrics**: One implementation revision, Round 1 `REVISE` (`38f7556`) → Round 2 `PASS` (`7b3dade`); one of two bounded Fresh-Context Challenger rounds; owner quota-path decision and separate Gate 2 merge **Approval Gate**. Root lint findings `199 → 0` on `129` implementation paths, repeated whole `pnpm check:lint` `867/850/865ms` under pinned Node 24 (native Oxlint `76/21/23ms`), Factory entry `4304 → 486` physical lines, `17` new modules each ≤800, `32` surviving oversize ceilings. Final `47/47` suites, `349/349` unit tests and `61/61` default-parallel E2E; CI verify-and-build run `48937396421` SUCCESS.

## 1. What Worked Well

- **Admission respected owner and engine boundaries.** At cycle intake atop `6ddead0`, the Codex 5h window was exhausted (`0%`). Ara paused under Hard Rule 12, recorded the owner's wait-for-reset choice (`e2070`), confirmed the immediate refreshed Gate-1 probe (`100%`), then assigned Miro. No unapproved model substitution or retrospective approval was claimed. Miro's `C1`–`C9` Spec Dossier marked Gate 1 CLEAR, measured `114` baseline implementation paths and `33` modules >800 lines, and kept Issue #56 outside scope.
- **Two structural checks received independent negative evidence.** Kai installed pinned standalone Oxlint 1.97.0 with bounded repository-local TypeScript AST checks, added CI and read-only pre-audit wiring, and decomposed the Factory checker into cohesive modules under a base-anchored LOC ratchet. The CLI remained at `486 ≤599` lines, with compatibility modes and 11 exports tested. Hard Rule 9 visual evidence under `ui-evidence/pr-58` compared same-theme desktop/mobile scenes and focused 2× crops.
- **An adversarial Round 1 mattered despite green gates.** Leo and the one isolated Challenger found that late rejected credential submissions erased newer token/pairing drafts; Leo additionally demonstrated that CI push with a missing immutable before SHA wrongly passed the ratchet by falling back to `origin/main`. Kai's focused seven-path repair added revision-guarded credential cleanup, fail-closed CI push-base checks, runtime validation for successful mutation payloads, and meaningful stream cleanup. Round 2 passed all checks with no second Challenger required. The final consecutive After screenshots across all 12 scenes remained RGBA-identical; one mobile Inspector Before/After pair showed 574 raw pixels / two threshold pixels, so a displayed `0.00%` is not raw identity.
- **Merge was a separate owner decision.** Following Audit PASS, the owner approved Gate 2 (`e2159`). Ara verified the authoritative squash merge, returned `:5173` to fast-forwarded `main` and passed Chromium/local/Tailscale preview **3/3 before child deletion**, confirmed `--check-host` **5/5**, and checked exact-merge [`deploy-pages.yml` run `48939204613`](https://github.com/lance-r17/neuet-agent-studio/actions/runs/48939204613) attempt 1 `completed/success` plus read-only `--check-pr 58 --check-teardown` PASS before archive.

## 2. Coordination & Runtime Friction Observed

### One-Off Ticket Symptoms

- **Symptom**: Four legacy `as unknown` / chained assertions included an Outbox keyboard-to-mouse cast and choreography/key-value and shared event validation widenings. **Root Cause**: The previous baseline had no scoped AST assertion guard. Repairs preserved Outbox Enter/Space activation, choreography property correlation and checked RuntimeEvent variant behavior with targeted fixtures, rather than claiming identical behavior from unchanged screenshots alone.
- **Symptom**: A pending token or pairing request A rejected after the operator entered corrected draft B, clearing B. **Root Cause**: A new unconditional async rejection wipe ran after the already-completed synchronous submission wipe. Revision `7b3dade` bound late cleanup to the submission's draft revision, preserving B; both token and pairing cases have deferred-rejection tests.
- **Symptom**: Missing `FACTORY_LOC_BASE_REF` failed closed for PR CI but passed for main push CI, where `origin/main` could already equal HEAD. **Root Cause**: `requireBase` applied only to `pull_request`; revision requires an immutable base for both push and PR, with a genuine parentless root-commit exception for an all-zero SHA and tests for missing/malformed/nonroot-zero before values. Also corrected inaccurate HTTP 200 comments on mutation responses that actually return 202 by validating payload shape, and replaced a no-op reader cleanup catch with stream abort.
- **Symptom**: Evidence branch root `summary.md` retains 24 broken bare relative image links; PR table and root/revision HTML indexes resolve. **Root Cause**: Summary asset paths were not rebased to the revision directory. Non-blocking navigation cleanup, not permission to infer keyboard, physical WebKit or Approval Gate behavior from static captures.

### Transferable Structural Mechanisms

- **Mechanism 1 — typed anti-slop admission, not a blanket waiver.** Pinned compiled-in Oxlint Hooks rules plus bounded local AST checks guard assertion escape chains, adjacent evidence comments, inferred unknown exports, in-loop self-spreads, swallowed catches, unsafe effects and runtime logging; error cases, clean fixtures and subprocess failure stay observable. Run the *whole* gate before Vitest and during frozen-head pre-audit, rather than reporting native phase time as end-to-end latency. **Eligibility Proof**: positive/negative cases in `apps/studio/src/engine/__tests__/antiSlop.test.ts`, `factoryHarness.test.ts`, CI lint step, standalone Node 24 and Node 26 read-only measurements; seeded runtime logging exited nonzero.
- **Mechanism 2 — physically bounded modules with an immutable before tree.** Decompose `scripts/check-factory.mjs` into focused validators/CLI orchestration, keep all legacy modes and 11 exports, and measure every governed module against exact current registry ceilings and a separately trusted Git baseline (including push `before` SHA). Growth and coordinated registry inflation fail even when remote main points at HEAD; missing CI bases fail closed. **Eligibility Proof**: `apps/studio/src/engine/__tests__/moduleLocRatchet.test.ts` covers path filters, line counting, rename/deletion/shrink/regrowth, missing/zero bases and coordinated inflation; direct CI push negative/positive command checks and `pnpm check:factory` PASS on `131` governed modules.

## 3. RRSI Sparsity, Attribution & Superseded Rules

- **Update Sparsity Cap**: Exactly **two** independently attributable structural mechanisms. Baseline product fixes, CI wiring and tests support those mechanisms, not extra independent rules. Archive reconciles the **existing** prospective `SIM-0023` in place (no `SIM-0024`), preserving first 22 rows and 24 previous traces byte-for-byte.
- **SIM Ledger Entry**: Accepted prospective `SIM-0023` in [`docs/factory/sim-ledger.jsonl`](../sim-ledger.jsonl) now includes observed PR, reviewer, host and Pages receipts without retroactively relabeling its prediction.
- **Superseded Rules Removed**: No Glossary/ADR/governance rule removed. Root-only tooling and permissive growth/ungated assertion conventions replaced; no unapproved changes to `docs/factory/bots/**`, `docs/factory/skills/**` or Issue #56's Dossier sketch.

| Attribution | Root Cause ID | Target Surface | Justification |
| :--- | :--- | :--- | :--- |
| `SIM-0023` — anti-slop gate | `RC-TYPE-ESCAPE-AND-HOOK-DRIFT` | `.oxlintrc.json`, `scripts/check-anti-slop.mjs`, `scripts/lib/anti-slop-{rules,unknown-flow}.mjs`, `.github/workflows/deploy-pages.yml`, `scripts/lib/pre-audit-runner.mjs` | Positive/negative AST and native Hooks fixtures prevent hidden type/rule escapes under a measured subsecond full gate. |
| `SIM-0023` — LOC ratchet | `RC-MONOLITH-LOC-DRIFT` | `scripts/check-factory.mjs`, `scripts/lib/{trace-*,schema-ledger-validator,factory-markdown,pr-*,host-parity,pages-run-metadata,pre-audit-runner,module-loc-ratchet,factory-check-support}.mjs`, `scripts/lib/module-loc-ceilings.json` | Exact before-SHA comparison and literal physical line ceilings prevent module and registry co-inflation. |

## 4. Backfill Actions into Neuet Agent Studio

- **GUARD `MEMORY.md` Updates**: None. Deterministic CI and Factory checks, plus positive/negative fixtures, already embody these mechanisms; avoid duplicating executable rules in memory.
- **Product Roadmap Backfill**:
  - [x] Archived Field Report #0024, reconciled `SIM-0023` in place, and wrote the canonical Issue #55 `ADR-0002` trace.
  - [x] Verified separate owner Gate 2, post-merge main preview, host parity and exact Pages run before archive.
  - [ ] Resume the existing single-flight queue with Issue `#56` only after this archive; do not fold its Structural Sketch, `AGENTS.md` or Dossier template into Issue #55.
  - [ ] No new factory-backfill issue was warranted by this cycle.

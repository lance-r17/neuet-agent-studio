---
name: audit-checks
description: Modular verification cards for NAS Auditor (Leo) covering deterministic path-to-card triggers, risk-banded Fresh-Context Consensus Challenger depth, stage-overlap crops, WKWebView 2D containment, host/preview checks, ui:evidence redesign verification, and Layer 2 semantic Audit duties.
---

# NAS Auditor Verification Cards

Load the exact card(s) emitted by `node scripts/check-factory.mjs --classify-risk --base origin/main --head HEAD --json` (and echoed by `--pre-audit --pr <PR#>`) in table order rather than guessing cards from PR prose or labels.

| Card | Authoritative Path Triggers (`scripts/lib/ci-diff-classifier.mjs`) | Link |
| :--- | :--- | :--- |
| Visual Overlap & Crop Audit | Non-test `apps/studio/src/components/**`, non-test `apps/studio/src/store/**`, `apps/studio/src/engine/choreography.ts`, or `apps/studio/src/engine/spatialLoops.ts` (plus canonical legacy `src/...`) | [visual-overlap-crop.md](./visual-overlap-crop.md) |
| WKWebView 2D Containment | Non-test `apps/studio/src/index.css`, `apps/studio/src/App.tsx`, `apps/studio/src/hooks/useViewportMode.ts`, `apps/studio/src/components/desktop/**`, `apps/studio/src/components/mobile/**`, non-test `apps/studio/src/components/**` basenames matching `*Shell.*`, `*Overlay*.*`, `*Dock*.*`, `*Sheet*.*`, `*Chrome*.*`, or `e2e/support/simulateWkWebView.ts` / `viewportContainmentGate.test.ts` | [wkwebview-containment.md](./wkwebview-containment.md) |
| Host Config & Preview Audit | `scripts/**`, `.github/workflows/**`, `docs/factory/bots/**`, `docs/factory/skills/**`, `packages/runtime-server/**`, or root/workspace `VETO_CONFIG_PATTERNS` (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `index.html`, `vite.config.*`, `tsconfig*.json`, etc.) | [host-config-audit.md](./host-config-audit.md) |
| UI Evidence & Redesign Diffs | Every classified non-empty diff (`isRenderAffectingPath` selects Visual Evidence vs. Hard Rule 9 Exemption — covering non-test `apps/studio/{src,public}/**`, `index.html`, `vite.config.*`, `packages/shared-contracts/src/**`, `docs/factory/traces/**`, and `docs/reference/**`) | [ui-evidence-redesign.md](./ui-evidence-redesign.md) |

## Risk-Banded Fresh-Context Consensus Challenger Depth

Select challenger depth strictly from the deterministic `band` and `challengerMode` computed over frozen `merge-base..HEAD`:

| Risk Band | `challengerMode` | Required Challenger & Rollback Depth |
| :--- | :--- | :--- |
| `HIGH` | `mandatory` | Dispatch at least `1` independent **Fresh-Context Consensus Challenger** round (capped at `1–2` rounds per PR under the Challenger Materiality Gate). Independently verify the **Blast Radius & Rollback Note** against changed surfaces, consumers, rollback trigger, and safe reversal / host resync steps. |
| `MEDIUM` | `ui-targeted` | Dispatch `1` targeted **Fresh-Context Consensus Challenger** round focused on the triggered cards and diff blast radius. |
| `LOW` | `optional` | Challenger sub-pass is optional (`not-required` allowed). Never skip baseline independent Audit or **Approval Gate 2** human sign-off. |

### Challenger Isolation Protocol

When dispatching a **Fresh-Context Consensus Challenger**:
1. Dispatch an isolated read-only challenger session receiving **only** the originating GitHub Issue, `GLOSSARY.md`, `docs/adr/`, `git diff`, and applicable `ui-evidence` crops — **never** the **Implementation Dossier** summary or your initial verdict.
2. Require evidence-backed counterexamples (or explicit `none`) with `file:line`, command output, or visual crop coordinates.
3. Reconcile each challenger claim independently against frozen PR `HEAD` and record `Consensus Challenger` disposition in the **Audit Verdict Dossier**. The challenger never acts as implementer, Audit substitute, fallback authorization, or human sign-off.

## Layer 2 Semantic Audit Duties

Layer 1 deterministic self-flight (`--classify-risk`, `--pre-audit`, `pnpm check:factory`) verifies frozen diff risk banding, path-to-card selection, lexical `GLOSSARY.md` hygiene, and `ui-evidence` / Hard Rule 9 parity, but never replaces Layer 2 semantic Audit. *Auditor* remains solely responsible for:
1. Spec fidelity against the originating issue, `ADR-0001..0003`, and deep-module boundaries;
2. Reciprocal canonical `GLOSSARY.md` semantics (such as distinguishing **Station** occupancy surfaces from standalone **Prop** toggles) that Layer 1 lexical checks intentionally defer to Layer 2;
3. Multimodal visual crop inspection, overlapping geometry verification, and validating that `HIGH` **Blast Radius & Rollback Notes** match actual downstream consumers and reversal steps.

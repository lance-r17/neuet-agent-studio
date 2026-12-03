---
name: audit-checks
description: Modular verification cards for NAS Auditor (Leo) covering stage-overlap crops, WKWebView 2D containment, host/preview checks, ui:evidence redesign verification, and Fresh-Context Consensus Challenger isolation.
---

# NAS Auditor Verification Cards

Load only the card(s) matching the candidate PR's diff rather than carrying every checklist inline in context.

| Card | Load When PR Touches... | Link |
| :--- | :--- | :--- |
| Visual Overlap & Crop Audit | `src/components/`, `IsoCanvas`, floating chrome, stage badges, or animated store choreographers | [visual-overlap-crop.md](./visual-overlap-crop.md) |
| WKWebView 2D Containment | `src/index.css`, `src/hooks/useViewportMode.ts`, `MobileShell`, `DesktopShell`, or overlays | [wkwebview-containment.md](./wkwebview-containment.md) |
| Host Config & Preview Audit | `scripts/`, `.github/workflows/`, `docs/factory/bots/`, `docs/factory/skills/`, or live preview ops | [host-config-audit.md](./host-config-audit.md) |
| UI Evidence & Redesign Diffs | Any UI PR requiring `pnpm ui:evidence`, URL-harness changes, or Hard Rule 9 Exemptions | [ui-evidence-redesign.md](./ui-evidence-redesign.md) |

## Fresh-Context Consensus Challenger Sub-Pass

On UI, store, or architecture-sensitive PRs:
1. Dispatch an isolated read-only challenger session receiving **only** the originating GitHub Issue, `GLOSSARY.md`, `docs/adr/`, `git diff`, and applicable `ui-evidence` crops — **never** the Implementation Dossier summary or your initial verdict.
2. Require evidence-backed counterexamples (or explicit `none`) with `file:line`, command output, or visual crop coordinates.
3. Reconcile each challenger claim independently against frozen PR `HEAD` and record `Consensus Challenger` disposition in the **Audit Verdict Dossier**. The challenger never acts as implementer, Audit substitute, fallback authorization, or human sign-off.

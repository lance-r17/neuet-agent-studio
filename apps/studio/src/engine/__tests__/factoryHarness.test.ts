import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkHostParity,
  classifyLocalBranchesForTeardown,
  evaluatePrTeardown,
  parseCliArgs,
  runPreAudit,
  validateFactoryRepo,
  validateFactoryTraces,
  validateSchemaTemplates,
  validateSimLedger,
  verifyDeployPagesRunForMergedPr,
  verifyPrEvidence,
} from '../../../../../scripts/check-factory.mjs';
import {
  classifyCiDiff,
  classifyPathsForE2E,
  classifyRiskFromEntries,
  classifyRiskFromPaths,
  classifyRiskFromRefs,
  isInertDocPath,
  isRenderAffectingPath,
  parseNulPathList,
  readFrozenGitDiff,
  selectRequiredAuditCards,
} from '../../../../../scripts/lib/ci-diff-classifier.mjs';
import {
  createGlossaryMatcher,
  parseGlossaryAvoidRules,
} from '../../../../../scripts/lib/glossary-guard.mjs';
import {
  FROZEN_TRACE_BASE_SHA,
  FROZEN_TRACE_MANIFEST,
} from '../../../../../scripts/lib/trace-manifest.mjs';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');
const GLOSSARY_TEXT = fs.readFileSync(path.join(REPO_ROOT, 'GLOSSARY.md'), 'utf8');

const HISTORICAL_MERGED_PRS: Array<{
  number: number;
  headRefOid: string;
  files: string[];
  body: string;
}> = [
  {
    number: 19,
    headRefOid: "be2835f6bf54ee4fe4dfeba3a87df24cbfce8a61",
    files: ["e2e/parity.spec.ts","src/App.tsx","src/components/desktop/BottomCommandDock.tsx","src/components/desktop/EnvironmentIsland.tsx","src/components/desktop/FloatingInspectorDock.tsx","src/components/desktop/StudioSquadIsland.tsx","src/components/desktop/__tests__/desktopIslands.test.tsx","src/components/icons/VectorIconSvg.tsx","src/components/icons/__tests__/icons.test.tsx","src/components/mobile/__tests__/mobileShellPhase2.test.tsx","src/components/panels/LeftSidebar.tsx","src/components/panels/RightSidebar.tsx","src/components/panels/TopHeader.tsx","src/components/stage/IsometricStage.tsx","src/components/stage/StageHud.tsx","src/engine/icons.ts","src/engine/themes.ts","src/engine/types.ts","src/engine/urlHarness.ts","src/index.css","src/store/createWorkspaceStore.ts"],
    body: "## Summary\n\nCloses #18\n\nRedesigned the Desktop (`>= 1024px`) workspace shell into a full-bleed spatial canvas framed by four Ligne Claire floating glass islands while retiring all legacy Step 2+ prototype chrome and keeping the Mobile (`< 1024px`) responsive shell untouched.\n\n### Credits across Phases\n- **Phase 1 — Visual Kit & Presentational Islands (`NAS Creator (Zoe)`, `d3e341a`)**: Built the 4 zero-store Ligne Claire floating glass island components (`StudioSquadIsland`, `EnvironmentIsland`, `FloatingInspectorDock`, `BottomCommandDock`), 4 new declarative vector icons (`89` total `VectorIconId` keys), `DesktopInspectorTab` domain type, and CSS glass-island theme tokens + freeze gates.\n- **Phase 2 — Full-Bleed Shell Wiring, Mockup Retirement, URL Harness & E2E (`NAS Builder (Kai)`, `249b0d9` -> Revision 1 `be2835f`)**: Wired the full-bleed `<DesktopShell>`, coordinated the right-hand floating-island column with auto-yielding during Space Edit, retired legacy mockup chrome, extended URL harness & store initialization, evolved Desktop E2E tests (including pairwise bounding-box non-overlap checks at `1440x900` and `1024x664`), and published deterministic Desktop + Mobile visual evidence.\n\n### Audit Revision 1 (`be2835f`)\n- Mounted `EnvironmentIsland` and `FloatingInspectorDock` inside a single coordinated right-hand vertical flex column (`.desktop-right-column`, `position: fixed; top: 12px; right: 12px; bottom: 72px; gap: 8px`) with normal-flow `.desktop-environment-island__drawers` and proper `min-h-0` height budgeting.\n- Auto-yields `FloatingInspectorDock` while `spliceMode` (`Edit Space` / `?splice=1&tab=build`) is active on Desktop (eliminating right-column overlap and ghost bleed-through) and restores `FloatingInspectorDock`'s prior `inspectorOpen` state upon exiting `Edit Space`.\n- Added pairwise `boundingBox()` non-overlap E2E assertions across all 7 Desktop floating glass surfaces at both `1440x900` and `1024x664` (`default`, `helpOpen`, `squadDrawer + helpOpen + inspectorOpen`, `buildOpen`, `buildOpen + helpOpen`, and `?splice=1&tab=build`), and simplified the identical-branch ternary in `createWorkspaceStore.ts`.\n\n### Key Changes\n- **WS1 — Full-Bleed Desktop Shell & Legacy Mockup Retirement**:\n  - Deleted `src/components/panels/TopHeader.tsx` completely and removed retired `LeftSidebar`, `RightSidebar`, `StageTopHud`, and `StageBottomHud` exports (`0` `knip` findings).\n  - Stripped `StageTopHud` / `StageBottomHud` from `IsometricStage.tsx` and rewrote `<DesktopShell>` in `src/App.tsx` so `<IsoCanvas>` renders edge-to-edge (`1440x900` full-bleed) under `pointer-events-none` overlay zones with `[` (Squad drawer), `]` (Inspector dock), and `Escape` keyboard shortcuts.\n  - Added `showSpliceToggle?: boolean` to `BuildControlsContent` (`false` on Desktop, `true` default on Mobile) to keep `#topSpliceBtnText` strictly unique when Space Edit is active, and cleaned legacy `\"01 / 03 / 04\"` theme prefixes in `src/engine/themes.ts`.\n- **WS2 — Architectural Layering & Deterministic URL Harness**:\n  - Added `HarnessInspectorParam = 'open' | 'collapsed'` in `src/engine/types.ts` and `?inspector=open|collapsed` parsing in `src/engine/urlHarness.ts` with zero upward `components/` imports (`layering.test.ts` green).\n  - Added `inspectorOpen`, `desktopInspectorTab`, `squadDrawerOpen`, and `desktopHelpOpen` state/actions in `src/store/createWorkspaceStore.ts`, mapping `?tab=squads|build|agent|dex` and `?inspector=open|collapsed` cleanly on Desktop while preserving Mobile state transitions 100% unchanged.\n- **WS3 — E2E Evolution & Verification**:\n  - Replaced the legacy Step 2 prototype copy-equality lock in `e2e/parity.spec.ts` with a comprehensive Desktop Floating-Island Shell E2E suite (including pairwise island non-overlap assertions at `1440x900` and `1024x664`) while keeping the reference HTML smoke check, theme/preset/splice/modal/walk flow, and 3-theme 2D/2.5D lockstep tests green.\n  - Confirmed `e2e/mobile-shell.spec.ts` passes 100% unmodified (`git diff origin/main -- e2e/mobile-shell.spec.ts` is empty).\n\n## Verification Gates\n- `pnpm typecheck`: PASS (`0` errors)\n- `pnpm check:exports`: PASS (`knip`, `0` findings)\n- `pnpm check:zero-emoji`: PASS (`0` violations across `45` non-test source files)\n- `pnpm test`: PASS (`8` test files, `61` Vitest tests)\n- `pnpm build`: PASS (`tsc -b && vite build`)\n- `pnpm test:e2e`: PASS (`9` Playwright tests across `desktop-chromium` `1440x900` + `mobile-chromium` `390x844`)\n\n### Visual Evidence (`origin/main` @ `82db7bc` -> `HEAD` @ `be2835f`)\n\n> **Same-Shell Control Note (Hard Rule 9)**: Because this PR intentionally redesigns the Desktop (`>= 1024px`) shell from the legacy boxed Step 2+ mockup into the full-bleed 4-island spatial canvas (`3.21%`–`16.26%` expected Desktop pixel diff), the **Mobile (`390x844`) shots (`0.00%` diff across all 5 scenes) serve as the untouched same-shell control** proving zero regressions to `<MobileShell>` (`< 1024px`). Published exclusively to orphan branch [`ui-evidence/pr-19`](https://github.com/lance-r17/neuet-agent-studio/tree/ui-evidence/pr-19) (`6601b38`).\n\n| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |\n| :--- | :--- | :---: | :---: | :---: |\n| `stage-daylight` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/before/stage-daylight-desktop.png\" alt=\"Before stage-daylight desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/after/stage-daylight-desktop.png\" alt=\"After stage-daylight desktop\" width=\"320\" /> | `14.85%` |\n| `stage-daylight` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/before/stage-daylight-mobile.png\" alt=\"Before stage-daylight mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/after/stage-daylight-mobile.png\" alt=\"After stage-daylight mobile\" width=\"160\" /> | `0.00%` |\n| `inspector-cyber` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/before/inspector-cyber-desktop.png\" alt=\"Before inspector-cyber desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/after/inspector-cyber-desktop.png\" alt=\"After inspector-cyber desktop\" width=\"320\" /> | `13.79%` |\n| `inspector-cyber` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/before/inspector-cyber-mobile.png\" alt=\"Before inspector-cyber mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/after/inspector-cyber-mobile.png\" alt=\"After inspector-cyber mobile\" width=\"160\" /> | `0.00%` |\n| `space-edit-watercolor` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/before/space-edit-watercolor-desktop.png\" alt=\"Before space-edit-watercolor desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/after/space-edit-watercolor-desktop.png\" alt=\"After space-edit-watercolor desktop\" width=\"320\" /> | `16.26%` |\n| `space-edit-watercolor` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/before/space-edit-watercolor-mobile.png\" alt=\"Before space-edit-watercolor mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/after/space-edit-watercolor-mobile.png\" alt=\"After space-edit-watercolor mobile\" width=\"160\" /> | `0.00%` |\n| `squads-synergy-dex` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/before/squads-synergy-dex-desktop.png\" alt=\"Before squads-synergy-dex desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/after/squads-synergy-dex-desktop.png\" alt=\"After squads-synergy-dex desktop\" width=\"320\" /> | `3.21%` |\n| `squads-synergy-dex` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/before/squads-synergy-dex-mobile.png\" alt=\"Before squads-synergy-dex mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/after/squads-synergy-dex-mobile.png\" alt=\"After squads-synergy-dex mobile\" width=\"160\" /> | `0.00%` |\n| `desktop-collapsed` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/before/desktop-collapsed-desktop.png\" alt=\"Before desktop-collapsed desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/after/desktop-collapsed-desktop.png\" alt=\"After desktop-collapsed desktop\" width=\"320\" /> | `13.31%` |\n| `desktop-collapsed` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/before/desktop-collapsed-mobile.png\" alt=\"Before desktop-collapsed mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-19/be2835f/after/desktop-collapsed-mobile.png\" alt=\"After desktop-collapsed mobile\" width=\"160\" /> | `0.00%` |\n\n### Live Preview Links\n- Local: `http://localhost:5173/neuet-agent-studio/`\n- Tailscale: `http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/`\n",
  },
  {
    number: 21,
    headRefOid: "e5e55a71e72d927a4ec4316f73a68959ef1587d8",
    files: ["AGENTS.md","docs/factory/README.md","docs/factory/bots/ara-orchestrator/SOUL.md","docs/factory/bots/kai-builder/SOUL.md","docs/factory/bots/leo-auditor/SOUL.md","docs/factory/bots/zoe-creator/SOUL.md","docs/factory/schemas/dossier.template.md","docs/factory/skills/nas-factory-protocol/SKILL.md"],
    body: "Closes #20\n\n## Summary\n\nCodifies the three **Software Factory** backfill items from **Field Report** `#0005` (Issue `#18` / PR `#19` cycle) across strictly 8 Markdown contract and **Role** charter files:\n\n```text\n├── AGENTS.md                                          # Items 1, 3: boundingBox() guard + Hard Rule 12 escalation\n└── docs/factory/\n    ├── README.md                                      # Items 1, 2, 3: Default Host Engine, Hard Rule 9 Redesign-PR Control Clause, Hard Rules 11 & 12\n    ├── skills/nas-factory-protocol/SKILL.md           # Items 1, 3: Operating Rule 11 (engine quota fallback + floating-chrome guard)\n    ├── schemas/dossier.template.md                    # Item 3: Audit Engine field in Audit Verdict Dossier\n    └── bots/\n        ├── ara-orchestrator/SOUL.md                   # Item 3: ADR-0003 default pi wording + Needs you escalation on engine quota/outage\n        ├── kai-builder/SOUL.md                        # Item 1: DESKTOP_FLOATING_SURFACE_TEST_IDS + pairwise boundingBox() at 1440×900, 1024×664 (+ 390×844)\n        ├── leo-auditor/SOUL.md                        # Items 1, 2, 3: ADR-0003 default pi wording, Redesign-PR Control Clause, Hard Rule 11 & 12 REVISE/Never gates\n        └── zoe-creator/SOUL.md                        # Item 1: shared flex / mutually exclusive layout coordination + stable data-testid\n```\n\n1. **Item 1 — Floating Chrome Pairwise Non-Overlap Guard (Hard Rule 11)**: Requires any PR introducing or modifying floating islands, docks, sidebars, command bars, or stage-anchored overlays (including Issue `#5`'s `NEEDS YOU` **Approval Gate** cards and `Thread` / `Outputs` sidebar panels) to pair `pnpm ui:evidence` multimodal PNG inspection with Playwright pairwise `boundingBox()` non-overlap assertions (`DESKTOP_FLOATING_SURFACE_TEST_IDS` + `assertZeroDesktopSurfaceOverlap` in `e2e/parity.spec.ts`) at `1440×900` and `1024×664`, plus `390×844` when the surface also renders in `<MobileShell>`, and asserts camera-tracked overlays (`getScreenCTM()`) against fixed chrome at `?freeze=1`.\n2. **Item 2 — Hard Rule 9 Redesign-PR Control Clause**: Adds an additive clause to Hard Rule 9 recognizing unchanged-shell control scenes at `~0.00%` diff (e.g., Mobile `390x844` scenes on a Desktop-only full-shell redesign) as a valid control class when the PR body names the redesigned vs. control shell, demonstrates `~0.00%` control diffs, and evaluates redesigned surfaces via Hard Rule 11 plus multimodal PNG inspection.\n3. **Item 3 — Owner-Approved Cross-Engine Fallback (Hard Rule 12)**: Standardizes `Default Host Engine` (`ADR-0003` defaults kept intact), removes hardcoded engine labels from the pipeline Mermaid nodes, adds `Audit Engine` to the Audit Verdict **Dossier** schema, and requires `NAS Orchestrator (Ara)` to halt at `Needs you` with explicit owner options whenever a **Role** hits a `429`/quota/outage error — never substituting engines silently, skipping the audit, or permitting a *Builder*/*Creator* session to audit its own PR.\n\n> Hard Rule 9 exempt: path-only diff limited to `AGENTS.md`, `docs/factory/**`; zero DOM/CSS/SVG/render change.\n\n### Downstream Issue Cross-References\n\n- **Issue #6 (`LiveSseAdapter` Multi-Provider Fallback & `hitl.requested` Escalation)**: https://github.com/lance-r17/neuet-agent-studio/issues/6#issuecomment-7320525912\n- **Issue #5 (Step 3 Floating Chrome Hard Rule 11 Guard)**: https://github.com/lance-r17/neuet-agent-studio/issues/5#issuecomment-7320526894\n\n## Evidence\n\n- **Before:** Floating-chrome E2E tests could pass with `toBeVisible()` despite z-index stacking overlap (`PR #19` `desktop-build-panel` over `FloatingInspectorDock`), full-shell redesign PRs lacked an explicit unchanged-shell control clause in Hard Rule 9, and mid-cycle host-engine `429` quota fallback rules were undocumented in `docs/factory/`.\n- **After:** All 8 Markdown files codify Hard Rules 11 & 12 and the Redesign-PR Control Clause with zero code/test/script/ADR edits, verified across all 6 automated gates:\n  - `pnpm typecheck`: PASS (`tsc -b`)\n  - `pnpm check:exports`: PASS (`Knip found no issues`)\n  - `pnpm check:zero-emoji`: PASS (`0 violations across 45 non-test source files`)\n  - `pnpm test`: PASS (`8/8` test files, `61/61` Vitest tests)\n  - `pnpm build`: PASS (`tsc -b && vite build`)\n  - `pnpm test:e2e`: PASS (`9/9` Playwright E2E tests)\n  - `git diff --name-only origin/main...HEAD`: strictly the 8 scoped Markdown files (`AGENTS.md`, `docs/factory/README.md`, `docs/factory/bots/{ara-orchestrator,kai-builder,leo-auditor,zoe-creator}/SOUL.md`, `docs/factory/schemas/dossier.template.md`, `docs/factory/skills/nas-factory-protocol/SKILL.md`)\n  - `grep -rn '\\`pi\\`' docs/factory/README.md docs/factory/bots docs/factory/skills AGENTS.md`: `pi` appears solely as an `ADR-0003` default (`docs/factory/README.md:14,17`, `ara-orchestrator/SOUL.md:11`, `leo-auditor/SOUL.md:3`)\n\n### Live Preview\n\n- **Local**: http://localhost:5173/neuet-agent-studio/\n- **Tailscale**: http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/\n\n## Merge Danger\n\n**Door:** two-way\n\nPure Markdown runbook, protocol skill, **Dossier** schema, and **Role** charter updates; trivially revertible via `git revert` (with post-merge `bash scripts/sync-nas-bots.sh` per Hard Rule 8).\n\n**Blast Radius:** Documentation\n\nZero runtime, bundle, CSS, SVG, or test execution changes.\n",
  },
  {
    number: 22,
    headRefOid: "f06d4a47fd16d4e9b117e74a38815779c1413308",
    files: ["e2e/mobile-shell.spec.ts","e2e/parity.spec.ts","scripts/capture-ui-evidence.mjs","src/App.tsx","src/components/desktop/EnvironmentIsland.tsx","src/components/desktop/__tests__/desktopIslands.test.tsx","src/components/icons/VectorIconSvg.tsx","src/components/icons/__tests__/icons.test.tsx","src/components/mobile/MobileDock.tsx","src/components/mobile/MobileShell.tsx","src/components/mobile/__tests__/mobileChrome.test.tsx","src/components/mobile/__tests__/mobileShellPhase2.test.tsx","src/components/panels/Modals.tsx","src/components/panels/RightSidebar.tsx","src/components/panels/loadout/LoadoutPrimitives.tsx","src/components/panels/loadout/__tests__/loadoutPrimitives.test.tsx","src/components/sprites/AgentSprite.tsx","src/components/sprites/LoadoutAttachments.tsx","src/components/sprites/RoleLoadoutAttachments.tsx","src/components/sprites/__tests__/roleLoadoutAttachments.test.tsx","src/components/stage/IsoCanvas.tsx","src/components/stage/IsoPrimitives.tsx","src/components/stage/RoleDeskDeployment.tsx","src/components/stage/StageHud.tsx","src/engine/__tests__/engine.test.ts","src/engine/__tests__/roles.test.ts","src/engine/__tests__/zeroEmojiGate.test.tsx","src/engine/catalog.ts","src/engine/coordination.ts","src/engine/icons.ts","src/engine/roles.ts","src/engine/types.ts","src/engine/urlHarness.ts","src/index.css","src/store/__tests__/createWorkspaceStore.test.ts","src/store/createWorkspaceStore.ts"],
    body: "Closes #3\n\n## Summary\n\nReplaces the legacy 6-class / randomizer / Synergy Compendium system with governed **5-Role** locked **Loadouts** (`Orchestrator`, `Builder`, `Strategist`, `Creator`, `Auditor`), exhaustive **MCP Module** whitelists with explicit isolation reasons, read-only **Role Loadouts** reference (`RoleCodexContent`), and 2.5D isometric sprite + **Station** desk deployments.\n\n```diff\n src/\n ├── engine/\n+│   ├── roles.ts                  # Pure 5-Role specs, 8x5 MCP whitelist/isolation matrix, validate + migrate\n │   ├── catalog.ts                # v3 Agent titles, defaultRole + defaultLoadout (Zoe/Luna Creator dual-spec)\n │   ├── coordination.ts           # Flat 3.2 walk speed (retires beverage/synergy speed buffs)\n │   ├── icons.ts                  # Retires 30 legacy class/slot/synergy icons -> 80 Ligne Claire vector icons\n │   └── urlHarness.ts             # Adds deterministic ?slot=mcp|protocol drawer state\n ├── store/\n │   └── createWorkspaceStore.ts   # assignRoleToSelected, equipMcpModule, equipProtocol (validateAgentLoadout guard)\n └── components/\n     ├── panels/RightSidebar.tsx   # Shared 5-Role pills + 3-slot bar + 8-module MCP drawer + Protocol drawer\n     ├── panels/Modals.tsx         # Read-only 5-tab RoleCodexContent (#roleCodexModal / #roleCodexGrid)\n-    ├── sprites/LoadoutAttachments.tsx\n     ├── sprites/AgentSprite.tsx   # Wires RoleLoadoutAttachments (TerminalHeldItem, TerminalWalkingFolio, McpWornLayer)\n     └── stage/IsoPrimitives.tsx   # Wires RoleDeskDeployment (data-testid=\"desk-deployment-<agentId>\")\n```\n\n```text\nassignRoleToSelected(nextRole)\n  migrateLoadoutForRole(prevLoadout, nextRole)\n    slot 1 (primary)  -> ROLES_SPEC[nextRole].lockedPrimary.id (always Role-locked)\n    slot 2 (mcp)      -> keep if mcpAccess[mcp].allowed else ROLES_SPEC[nextRole].defaultMcp\n    slot 3 (protocol) -> keep if protocols.includes(protocol) else ROLES_SPEC[nextRole].defaultProtocol\n  toast migrated slots + close openLoadoutSlot drawer\n```\n\n### Approved Gate 1 Decisions & Dual-Spec Overrides\n\n- **Q1 (v3 Roster Alignment)**: Adopts exact v3 `AGENT_ROSTER` governing **Roles** and titles (`ara`/`leo` Orchestrator · `kai` Builder · `remi`/`nia` Strategist · `miro`/`zoe`/`luna` Creator · `ace`/`finn` Auditor).\n- **Q2 (Read-Only Role Codex)**: Preserves internal `dex` tab id, `dock-dex`, `desktop-dex-btn`, and `?tab=dex` while relabeling chrome to **Roles** (mobile sheet title **Role Loadouts**) and rendering 5 read-only **Role** tabs (`#roleCodexModal`, `#roleCodexGrid`). Retires Roll Build, Chaos Reroll, and walk-speed buffs.\n- **Q3 (Exhaustive 8-Module Slot 2 Drawer)**: `Record<RoleId, Record<McpModuleId, McpAccess>>` lists all 8 **MCP Modules** in Slot 2 (allowed first, then curated isolation reasons, then auto-derived `Reserved for <owning Roles>`).\n- **Q4 (Creator Dual-Spec Overrides)**: Explicitly whitelists `mcp_stylus_bridge` (`DUAL-SPEC`, *UI-Code Dual Bridge*) and `proto_consensus` (*Creative Sector Pitch*) on **Creator** so **Zoe** (`creator` + `mcp_stylus_bridge` + `proto_handoff`) and **Luna** (`creator` + `mcp_brand` + `proto_consensus`) pass `validateAgentLoadout` cleanly out of the box.\n- **Audit Revision 1 (`f06d4a4`)**: Replaced Orchestrator `mcp_memory` (*Context Graph Tube*) copy with `GLOSSARY.md`-compliant `\"Projects a shared-memory context ring onto the floor around nearby executing Agents.\"` in `src/engine/roles.ts`, expanded `BANNED_GLOSSARY_RE` in `src/engine/__tests__/roles.test.ts`, and refreshed `ui-evidence/pr-22` (`7bcf55c`).\n\n## Evidence\n\n- **Static, Unit & E2E Gates**:\n  - `pnpm typecheck` (`tsc -b`): 0 errors\n  - `pnpm check:exports` (`knip`, zero ignore wildcards): 0 unused exports/types\n  - `pnpm check:zero-emoji`: 0 violations across 48 non-test source files\n  - `pnpm test` (`vitest run`): **11 test files / 77 tests passed** (including `roles.test.ts` exhaustive 5×8 matrix, dual-spec overrides, auto-migration idempotency, expanded `GLOSSARY.md` copy hygiene, and untouched `layering.test.ts`)\n  - `pnpm build`: clean production bundle (`dist/`)\n  - `pnpm test:e2e` (`playwright test`): **11 passed** (5 Desktop `1440x900` & `1024x664` + 6 Mobile `390x844`, including Hard Rule 11 pairwise `boundingBox()` non-overlap across Slot 2 drawer, Help popover, Squad drawer, Space Edit yield, and scrollable 8th MCP option reachability)\n\n### Visual Evidence (`origin/main` @ `cfb69f6` -> `HEAD` @ `f06d4a4`, orphan branch `ui-evidence/pr-22` @ `7bcf55c`)\n\n> **Control Scenes Note**: `stage-daylight` and `inspector-cyber` serve as same-theme baseline comparison controls across `origin/main` vs. `HEAD`. Because Issue #3 intentionally updates both the shared `InspectorPanelContent` (5-Role pills + 3-slot bar + `\"Roles\"` button) and 2.5D on-stage sprite/desk **Loadout** attachments (`RoleLoadoutAttachments` + `RoleDeskDeployment` + Role floor ring colors), small non-zero pixel deltas (`1.90%` / `2.16%` Desktop) reflect those targeted **Loadout** surface & stage equipment changes while preserving camera framing, room geometry, portraits (`CharacterHead.tsx` / `FrontPortraitSvg`), and palettes unchanged.\n\n| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |\n| :--- | :--- | :---: | :---: | :---: |\n| `stage-daylight` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/stage-daylight-desktop.png\" alt=\"Before stage-daylight desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/stage-daylight-desktop.png\" alt=\"After stage-daylight desktop\" width=\"320\" /> | `1.90%` |\n| `stage-daylight` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/stage-daylight-mobile.png\" alt=\"Before stage-daylight mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/stage-daylight-mobile.png\" alt=\"After stage-daylight mobile\" width=\"160\" /> | `0.18%` |\n| `inspector-cyber` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/inspector-cyber-desktop.png\" alt=\"Before inspector-cyber desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/inspector-cyber-desktop.png\" alt=\"After inspector-cyber desktop\" width=\"320\" /> | `2.16%` |\n| `inspector-cyber` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/inspector-cyber-mobile.png\" alt=\"Before inspector-cyber mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/inspector-cyber-mobile.png\" alt=\"After inspector-cyber mobile\" width=\"160\" /> | `6.11%` |\n| `space-edit-watercolor` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/space-edit-watercolor-desktop.png\" alt=\"Before space-edit-watercolor desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/space-edit-watercolor-desktop.png\" alt=\"After space-edit-watercolor desktop\" width=\"320\" /> | `0.35%` |\n| `space-edit-watercolor` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/space-edit-watercolor-mobile.png\" alt=\"Before space-edit-watercolor mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/space-edit-watercolor-mobile.png\" alt=\"After space-edit-watercolor mobile\" width=\"160\" /> | `0.08%` |\n| `role-codex` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/role-codex-desktop.png\" alt=\"Before role-codex desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/role-codex-desktop.png\" alt=\"After role-codex desktop\" width=\"320\" /> | `18.57%` |\n| `role-codex` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/role-codex-mobile.png\" alt=\"Before role-codex mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/role-codex-mobile.png\" alt=\"After role-codex mobile\" width=\"160\" /> | `6.33%` |\n| `inspector-mcp-drawer-cyber` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/inspector-mcp-drawer-cyber-desktop.png\" alt=\"Before inspector-mcp-drawer-cyber desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/inspector-mcp-drawer-cyber-desktop.png\" alt=\"After inspector-mcp-drawer-cyber desktop\" width=\"320\" /> | `4.42%` |\n| `inspector-mcp-drawer-cyber` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/inspector-mcp-drawer-cyber-mobile.png\" alt=\"Before inspector-mcp-drawer-cyber mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/inspector-mcp-drawer-cyber-mobile.png\" alt=\"After inspector-mcp-drawer-cyber mobile\" width=\"160\" /> | `17.04%` |\n| `stage-cyber` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/stage-cyber-desktop.png\" alt=\"Before stage-cyber desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/stage-cyber-desktop.png\" alt=\"After stage-cyber desktop\" width=\"320\" /> | `2.07%` |\n| `stage-cyber` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/stage-cyber-mobile.png\" alt=\"Before stage-cyber mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/stage-cyber-mobile.png\" alt=\"After stage-cyber mobile\" width=\"160\" /> | `0.14%` |\n| `stage-watercolor` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/stage-watercolor-desktop.png\" alt=\"Before stage-watercolor desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/stage-watercolor-desktop.png\" alt=\"After stage-watercolor desktop\" width=\"320\" /> | `1.83%` |\n| `stage-watercolor` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/before/stage-watercolor-mobile.png\" alt=\"Before stage-watercolor mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-22/f06d4a4/after/stage-watercolor-mobile.png\" alt=\"After stage-watercolor mobile\" width=\"160\" /> | `0.17%` |\n\n## Merge Danger\n\n**Door:** two-way\n\nPure client-side domain/store/UI state refactor with zero external schema migrations or persistent storage mutations; reverting restores the previous catalog and UI cleanly.\n\n**Blast Radius:** medium\n\nTouches shared Desktop/Mobile `InspectorPanelContent`, read-only `RoleCodexContent` (`?tab=dex`), `AgentLoadout` store shape, and 2.5D isometric **Agent**/**Station** sprite attachments across all 3 themes (`daylight`, `cyber`, `watercolor`). Guarded by 77 Vitest assertions, 11 Playwright E2E flows with pairwise `boundingBox()` checks at `1440x900`, `1024x664`, and `390x844`, and `pnpm ui:evidence` visual diffs.\n",
  },
  {
    number: 24,
    headRefOid: "495d0217c2effa38b9e1c409597e02e2a9dfdfed",
    files: ["AGENTS.md","docs/factory/README.md","docs/factory/bots/kai-builder/SOUL.md","docs/factory/bots/leo-auditor/SOUL.md","docs/factory/bots/zoe-creator/SOUL.md","docs/factory/skills/nas-factory-protocol/SKILL.md","e2e/mobile-shell.spec.ts","e2e/parity.spec.ts","e2e/support/simulateWkWebView.ts","scripts/capture-ui-evidence.mjs","src/App.tsx","src/components/debug/ViewportDebugPill.tsx","src/components/desktop/EnvironmentIsland.tsx","src/components/mobile/MobileShell.tsx","src/components/mobile/MobileTopBar.tsx","src/components/mobile/__tests__/mobileShellPhase2.test.tsx","src/components/panels/Modals.tsx","src/components/stage/IsoCanvas.tsx","src/components/stage/StageHud.tsx","src/engine/__tests__/engine.test.ts","src/engine/__tests__/viewportContainmentGate.test.ts","src/engine/urlHarness.ts","src/hooks/useViewportMode.ts","src/index.css","src/store/createWorkspaceStore.ts"],
    body: "Closes #23\n\n## Summary\n\nFixes iOS Chrome (`CriOS` / `WKWebView`) dual-monitor whole-screen horizontal scrolling, `5.1 Hz` `html, body` / rotation flicker, and portrait `visualViewport` containment by locking `#root.app-root-shell` strictly inside the live 2D `window.visualViewport` box (`heightPx <= vv.height`), keeping `html, body` at `height: 100%; overflow-y: hidden` so `WKWebView`'s `scrollView.contentSize` never oscillates, converting all descendant overlays, modals, popovers, docks, and `#propTooltip` to `position: absolute` inside `#root`, replacing viewport media queries and `vw` units with shell mode + `@container desktop-shell` container queries, and permanently enforcing **Hard Rule 13 (2D Visual-Viewport Containment)**.\n\n### Gate 2 Revision 3 (`495d021`) — Strict `vv.height` Clip Safety & Zero-Flicker `html, body` Lock\n1. **Strict `vv.height` Clip-Safety Invariant (`src/hooks/useViewportMode.ts`)**:\n   - Removes synthetic `outerHeight` height inflation so unpinched `resolveVisibleAppBox` **never returns `heightPx > vv.height`**, keeping `Fit`/`+`/`-`, `QuickDispatchBar`, and all 5 bottom dock tabs (`Squads / Build / Stage / Agent / Roles`) **100% visible & tappable** whenever `WKWebView` clips its native frame at `669 x 547`, while immediately expanding `#root` to `669 x 749` (or `390 x 844`) whenever `vv.height` exposes the full portrait frame (and avoiding any soft-keyboard false positives).\n   - Guards `isSafariToolbarShrink` with `!hasDivergentLayoutWidth` (`!(validClientW > rawW + 40)`) so a swapped `871 x 547` `WKWebView` layout `100dvh` probe never clamps a genuine `669 x 749` `vv.height` down to `547px`, while preserving iOS Safari single-monitor floating address-bar protection (`390 x 844` + `probeH: 790 -> 790px`).\n2. **Retains Zero-Flicker `html, body` Lock & `clientWidth` Anti-Ratchet (`src/index.css`, `src/hooks/useViewportMode.ts`)**:\n   - Keeps `html, body { width: var(--app-width, 100dvw); max-width: var(--app-width, 100dvw); height: 100%; overflow-x: hidden; overflow-x: clip; overflow-y: hidden; overscroll-behavior: none; }` (which 100% eliminated the `5.1 Hz` `WKWebView` vertical oscillation loop on physical iPhone Duo Chrome), `rawW = minPositive([inner.width, vv?.width]) || positiveFinite(inner.clientWidth)` (`clientWidth` anti-ratchet), rAF coalescing, `body[data-rotating=\"true\"]` transition/scroll suppression, `<ViewportCssVarsSync />` pre-paint order, and the probe-free 7-line `ViewportDebugPill` (`mode`, `inner`, `client`, `dvh`, `vv`, `app`, `outer`).\n\n```diff\n src/\n ├── hooks/useViewportMode.ts            # 2D resolveVisibleAppBox (heightPx <= vv.height + !hasDivergentLayoutWidth + rAF coalescing)\n ├── index.css                           # html/body height:100% oscillation breaker, #root 2D lock, @container desktop-shell\n ├── App.tsx                             # <ViewportCssVarsSync /> pre-paint order + desktop-shell container + ?debugViewport=1\n ├── components/\n │   ├── debug/ViewportDebugPill.tsx     # 7-line ?debugViewport=1 pill (mode, inner, client, dvh, vv, app, outer)\n │   ├── desktop/EnvironmentIsland.tsx   # Accessible label spans for container-query icon compaction\n │   ├── mobile/MobileShell.tsx          # Pre-paint + settled-height portrait camera reframing + w-fit dispatch capsule\n │   ├── panels/Modals.tsx               # Shell-relative absolute #roomPickerPopover + absolute modals (zero sm:/lg:/100vw)\n │   └── stage/\n │       ├── IsoCanvas.tsx               # Stage-relative absolute #propTooltip clamped inside #stageViewport\n │       └── StageHud.tsx                # showDispatchLabel prop (zero sm:/md: media queries)\n └── engine/\n     ├── urlHarness.ts                   # 12th query param: ?debugViewport=1|0\n     └── __tests__/viewportContainmentGate.test.ts  # Permanent 2-entry allowlist + @media & Tailwind-breakpoint guard\n```\n\n## Evidence\n\n- **Automated Verification Gates (`495d021`)**:\n  - `pnpm typecheck`: PASS (`0` errors)\n  - `pnpm check:exports` (`knip`): PASS (`0` unused exports)\n  - `pnpm check:zero-emoji`: PASS (`0` violations across `49` non-test source files)\n  - `pnpm test` (`vitest run`): PASS (`12` test files / `83` tests, including strict `vv.height` clip-safety `669x547 -> 547` & `669x749 -> 749`, divergent-layout `dvh` guard, `clientWidth` anti-ratchet `871x547`, Safari `790px` toolbar shrink, `html, body` `height: 100%` CSS guard, and 2-entry `viewportContainmentGate`)\n  - `pnpm build`: PASS\n  - `pnpm test:e2e` (`playwright test`): PASS (`19/19` Desktop + Mobile + `WKWebView` `669x547` unclipped 5-tab dock -> `669x749` expansion with `docScrollH <= 547` + `1120x664 -> 980x664 (vv 390x844)` rotation + `59px` landscape inset E2E tests)\n- **Control & Custom Proof Scenes (`ui-evidence/pr-24` @ `6871c7f`)**:\n  - **8 Canonical Control Shots (`0.00%` diff across all 8)**: Standard `1440x900` Desktop and `390x844` Mobile layouts remain pixel-for-pixel identical (`0.00%`).\n  - **`duo-portrait-tall` (`980x664, vv 390x844`, `16.67%` diff)**: Before clamps `<MobileShell>` vertically to the stale `664px` layout height across `980px` width; After expands `#root` to the full `390x844` portrait `visualViewport` (`MobileDock` at `y = 780..844`, verified by E2E `boundingBox()`).\n  - **`duo-portrait` (`980x844, vv 390x844`, `15.25%` diff)**: Locks `<MobileShell>` inside `[0, 390] x [0, 844]`.\n  - **`duo-landscape` (`1120x664, vv 780x664+44`, `13.72%` diff)**: Mounts `<MobileShell>` at `left: 44px`, `width: 780px` with `1.02x` landscape framing and centered `w-fit` dispatch capsule.\n  - **`desktop-1024-inset` (`1024x664, inset 59px`, `1.50%` diff)**: Eliminates the `43px` top-island overlap via `@container desktop-shell` compaction (`> 200px` gap).\n  - **`debug-pill` (`0.11%` Desktop / `0.44%` Mobile)**: Clean single-line 7-row diagnostic readout (`mode`, `inner`, `client`, `dvh`, `vv`, `app`, `outer`) with zero line wrapping and zero chrome overlap.\n\n### Visual Evidence (`origin/main` @ `2cc8795` -> `HEAD` @ `495d021`)\n\n| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |\n| :--- | :--- | :---: | :---: | :---: |\n| `stage-daylight` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/stage-daylight-desktop.png\" alt=\"Before stage-daylight desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/stage-daylight-desktop.png\" alt=\"After stage-daylight desktop\" width=\"320\" /> | `0.00%` |\n| `stage-daylight` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/stage-daylight-mobile.png\" alt=\"Before stage-daylight mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/stage-daylight-mobile.png\" alt=\"After stage-daylight mobile\" width=\"160\" /> | `0.00%` |\n| `inspector-cyber` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/inspector-cyber-desktop.png\" alt=\"Before inspector-cyber desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/inspector-cyber-desktop.png\" alt=\"After inspector-cyber desktop\" width=\"320\" /> | `0.00%` |\n| `inspector-cyber` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/inspector-cyber-mobile.png\" alt=\"Before inspector-cyber mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/inspector-cyber-mobile.png\" alt=\"After inspector-cyber mobile\" width=\"160\" /> | `0.00%` |\n| `space-edit-watercolor` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/space-edit-watercolor-desktop.png\" alt=\"Before space-edit-watercolor desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/space-edit-watercolor-desktop.png\" alt=\"After space-edit-watercolor desktop\" width=\"320\" /> | `0.00%` |\n| `space-edit-watercolor` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/space-edit-watercolor-mobile.png\" alt=\"Before space-edit-watercolor mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/space-edit-watercolor-mobile.png\" alt=\"After space-edit-watercolor mobile\" width=\"160\" /> | `0.00%` |\n| `role-codex` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/role-codex-desktop.png\" alt=\"Before role-codex desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/role-codex-desktop.png\" alt=\"After role-codex desktop\" width=\"320\" /> | `0.00%` |\n| `role-codex` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/role-codex-mobile.png\" alt=\"Before role-codex mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/role-codex-mobile.png\" alt=\"After role-codex mobile\" width=\"160\" /> | `0.00%` |\n| `debug-pill` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/debug-pill-desktop.png\" alt=\"Before debug-pill desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/debug-pill-desktop.png\" alt=\"After debug-pill desktop\" width=\"320\" /> | `0.11%` |\n| `debug-pill` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/debug-pill-mobile.png\" alt=\"Before debug-pill mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/debug-pill-mobile.png\" alt=\"After debug-pill mobile\" width=\"160\" /> | `0.44%` |\n| `duo-portrait` | Mobile (980x844, vv 390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/duo-portrait.png\" alt=\"Before duo-portrait duo-portrait\" width=\"280\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/duo-portrait.png\" alt=\"After duo-portrait duo-portrait\" width=\"280\" /> | `15.25%` |\n| `duo-portrait-tall` | Mobile (980x664, vv 390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/duo-portrait-tall.png\" alt=\"Before duo-portrait-tall duo-portrait-tall\" width=\"280\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/duo-portrait-tall.png\" alt=\"After duo-portrait-tall duo-portrait-tall\" width=\"280\" /> | `16.67%` |\n| `duo-landscape` | Mobile (1120x664, vv 780x664+44) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/duo-landscape.png\" alt=\"Before duo-landscape duo-landscape\" width=\"280\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/duo-landscape.png\" alt=\"After duo-landscape duo-landscape\" width=\"280\" /> | `13.72%` |\n| `desktop-1024-inset` | Desktop (1024x664, inset 59px) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/before/desktop-1024-inset.png\" alt=\"Before desktop-1024-inset desktop-1024-inset\" width=\"280\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-24/495d021/after/desktop-1024-inset.png\" alt=\"After desktop-1024-inset desktop-1024-inset\" width=\"280\" /> | `1.50%` |\n\n## Merge Danger\n\n**Door:** two-way\n\nPure client-side CSS containment, viewport hook math, and automated source/E2E guards with zero persistent schema or state-format migrations; cleanly revertible in a single commit.\n\n**Blast Radius:** shell-layout\n\nTouches root shell positioning (`#root.app-root-shell`), Desktop `@container desktop-shell` compaction below `1280px` (`1440x900` canonical Desktop layout untouched at `0.00%` diff), Mobile orientation camera framing, `#roomPickerPopover` / `#propTooltip` coordinate clamping, and 6 **Software Factory** governance docs (post-merge `bash scripts/sync-nas-bots.sh` required per Hard Rule 8).\n",
  },
  {
    number: 25,
    headRefOid: "5b51c76ed5e18276682b74ee9ffd8a70f342b143",
    files: ["e2e/mobile-shell.spec.ts","e2e/parity.spec.ts","src/components/furniture/CollaborationProps.tsx","src/components/furniture/Desks.tsx","src/components/furniture/LoungeAndSupplyProps.tsx","src/components/furniture/OutputOutboxStation.tsx","src/components/furniture/RoomFurnitureRenderer.tsx","src/components/mobile/MobileShell.tsx","src/components/panels/Modals.tsx","src/components/panels/RightSidebar.tsx","src/components/sprites/AgentSprite.tsx","src/components/stage/IsoCanvas.tsx","src/components/stage/IsometricStage.tsx","src/components/stage/SpatialLoopOverlays.tsx","src/components/stage/__tests__/spatialLoopOverlays.test.tsx","src/engine/__tests__/engine.test.ts","src/engine/__tests__/spatialLoops.test.ts","src/engine/__tests__/zeroEmojiGate.test.tsx","src/engine/blueprints/roomBlueprints.ts","src/engine/catalog.ts","src/engine/coordination.ts","src/engine/roles.ts","src/engine/spatialLoops.ts","src/engine/types.ts","src/engine/urlHarness.ts","src/index.css","src/store/__tests__/createWorkspaceStore.test.ts","src/store/createWorkspaceStore.ts"],
    body: "Closes #4\n\n## Summary\n\nImplements **Issue #4** (A+B+C Spatial Loops, **Execution Fields**, **Output** Outbox **Station** & **Floorplan** Topology Guards) across Phase 1 Ligne Claire SVG overlays (`3a1e128`), Phase 2 pure engine, store, stage, and UI wiring (`c815656`), and Audit Revision 1 foreground stage badge deduplication (`5b51c76`):\n\n```text\nsrc/engine/spatialLoops.ts (pure, zero upward imports)\n├── isFloorplanConnectedAfterRemoval()   # 4-neighbor BFS articulation-point guard\n├── resolveStationByCapability()         # 9-capability fallback chains -> Command Desk + hint\n├── deriveDeskDockingState()             # 5 Roles x whitelisted MCP Modules + Focus Suite trim\n├── buildDossierRelayWaypoints()         # Walkable cross-room A* relay trail + interpolation\n├── deriveHoloConsensusState()           # Role sectors + elevated consensus prism (>= 2 Roles)\n├── deriveAuditorScanBeams()             # Generic role === 'auditor' partner QA scan + QA PASS\n└── deriveRoomExecutionFields()          # Focus Suite / Arcade & Supply / Coffee Lounge fields\n```\n\n```text\n<IsoCanvas>\n  #floorSlabLayer\n  #executionFieldLayer        -> <RoomExecutionFieldOverlay fuzzReadout=\"\" /> (HIGH-REASONING FOCUS / ADVERSARIAL STRESS MAT / MEMORY COMPACT)\n  #dossierRelayFloorLayer     -> <DossierRelayFloorTrail /> (<path> z=1.5)\n  #depthSortedLayer           -> Desks + StandingWhiteboard + RoundMeetingTable + OutputOutboxStation + Agents\n  #auditorScanLayer           -> <AuditorScanOverlay /> (cone + QA PASS stamp @ z=36)\n  #dossierRelayTokenLayer     -> <DossierRelayTokenBadge /> (z=28)\n  #stageBadgeForegroundLayer  -> <WhiteboardLiveRagBadge /> + <ArcadeFuzzReadoutBadge /> (above #depthSortedLayer)\n  #roomBadgeLayer             -> <BridgeLockStageBadge /> on articulation-point Room Modules\n```\n\n- **Audit Revision 1 (`5b51c76`)**:\n  - Deduplicated `\"FUZZ RIG · 99.6% SAFE\"` by removing `arcade-prop-fuzz-badge` from `ArcadeOrVending`, passing `fuzzReadout=\"\"` to floor-level `RoomExecutionFieldOverlay`, and rendering a single `<ArcadeFuzzReadoutBadge>` in `#stageBadgeForegroundLayer` above `#depthSortedLayer` clear of Finn's cap, `AgentBubble`, and `OutputOutboxStation`.\n  - Elevated `<WhiteboardLiveRagBadge>` out of `#depthSortedLayer` into `#stageBadgeForegroundLayer` above Cyber's `z = 69` `NEUET` neon sign, Remi's hair, and active `AgentBubble`s across `daylight`, `watercolor`, and `cyber`, and raised `AuditorScanOverlay` `toScreen` `z` from `25` to `36` so `QA PASS` clears partner hair cleanly.\n  - Added Playwright E2E regression assertions on `?loop=all` (`daylight` + `cyber`) and `inspector-cyber` enforcing strict `count === 1` for `FUZZ RIG` and `whiteboard-live-rag-badge` plus pairwise `boundingBox()` non-overlap across stage badges, `OutputOutboxStation`, and active `[data-agent-bubble]` elements.\n\n## Evidence\n\n- **Local Verification Gates**:\n  - `pnpm typecheck`: PASS (`0` errors)\n  - `pnpm check:exports` (`knip`): PASS (`0` unused exports)\n  - `pnpm check:zero-emoji`: PASS (`0` violations across `52` non-test source files)\n  - `pnpm test`: PASS (`14` test files, `105` tests, including `spatialLoops.test.ts`, `spatialLoopOverlays.test.tsx`, `layering.test.ts`, `viewportContainmentGate.test.ts`, and `zeroEmojiGate.test.tsx`)\n  - `pnpm build`: PASS\n  - `pnpm test:e2e`: PASS (`22/22` Playwright Desktop `1440x900` / `1024x664` + Mobile `390x844` + `WKWebView` dual-monitor divergence tests)\n\n### Visual Evidence (`origin/main` @ `afdf797` -> `HEAD` @ `5b51c76`)\n\n- **Orphan Evidence Branch**: `ui-evidence/pr-25` @ `c46302bb0a77e54638932930946bd75bfba80300`\n- **Same-Theme Control Scenes (Hard Rule 9)**:\n  - `role-codex` (`theme=daylight&tab=dex&detent=half`): **Desktop `0.00%`** (full-bleed modal control with identical URL parameters on `origin/main`); **Mobile `1.22%`** reflects only the upper isometric stage above the half-sheet (`LIVE RAG` foreground whiteboard badge, desk screen overlays, and `MEMORY COMPACT` Lounge **Execution Field**) while `<MobileTopBar>`, `<SnapSheet>`, and `<MobileDock>` remain pixel-identical.\n  - `inspector-cyber` (`theme=cyber&agent=kai&tab=agent&detent=half`): **Desktop `1.44%` / Mobile `1.07%`** reflects localized stage overlays (`LIVE RAG` foreground whiteboard badge above `NEUET` and Remi's hair/`AgentBubble`, desk `DeskScreenOverlay` panes, `MEMORY COMPACT` Lounge **Execution Field**) plus the in-flow `Relay Dossier` and `Outbox (#8)` buttons inside `InspectorPanelContent` (`FloatingInspectorDock` outer bounds and `QuickDispatchBar` untouched).\n\n| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |\n| :--- | :--- | :---: | :---: | :---: |\n| `stage-daylight` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/stage-daylight-desktop.png\" alt=\"Before stage-daylight desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/stage-daylight-desktop.png\" alt=\"After stage-daylight desktop\" width=\"320\" /> | `1.43%` |\n| `stage-daylight` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/stage-daylight-mobile.png\" alt=\"Before stage-daylight mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/stage-daylight-mobile.png\" alt=\"After stage-daylight mobile\" width=\"160\" /> | `1.20%` |\n| `inspector-cyber` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/inspector-cyber-desktop.png\" alt=\"Before inspector-cyber desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/inspector-cyber-desktop.png\" alt=\"After inspector-cyber desktop\" width=\"320\" /> | `1.44%` |\n| `inspector-cyber` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/inspector-cyber-mobile.png\" alt=\"Before inspector-cyber mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/inspector-cyber-mobile.png\" alt=\"After inspector-cyber mobile\" width=\"160\" /> | `1.07%` |\n| `space-edit-watercolor` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/space-edit-watercolor-desktop.png\" alt=\"Before space-edit-watercolor desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/space-edit-watercolor-desktop.png\" alt=\"After space-edit-watercolor desktop\" width=\"320\" /> | `0.71%` |\n| `space-edit-watercolor` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/space-edit-watercolor-mobile.png\" alt=\"Before space-edit-watercolor mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/space-edit-watercolor-mobile.png\" alt=\"After space-edit-watercolor mobile\" width=\"160\" /> | `0.40%` |\n| `role-codex` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/role-codex-desktop.png\" alt=\"Before role-codex desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/role-codex-desktop.png\" alt=\"After role-codex desktop\" width=\"320\" /> | `0.00%` |\n| `role-codex` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/role-codex-mobile.png\" alt=\"Before role-codex mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/role-codex-mobile.png\" alt=\"After role-codex mobile\" width=\"160\" /> | `1.22%` |\n| `loops-all-daylight` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/loops-all-daylight-desktop.png\" alt=\"Before loops-all-daylight desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/loops-all-daylight-desktop.png\" alt=\"After loops-all-daylight desktop\" width=\"320\" /> | `3.62%` |\n| `loops-all-daylight` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/loops-all-daylight-mobile.png\" alt=\"Before loops-all-daylight mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/loops-all-daylight-mobile.png\" alt=\"After loops-all-daylight mobile\" width=\"160\" /> | `2.23%` |\n| `loops-all-cyber` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/loops-all-cyber-desktop.png\" alt=\"Before loops-all-cyber desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/loops-all-cyber-desktop.png\" alt=\"After loops-all-cyber desktop\" width=\"320\" /> | `4.41%` |\n| `loops-all-cyber` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/loops-all-cyber-mobile.png\" alt=\"Before loops-all-cyber mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/loops-all-cyber-mobile.png\" alt=\"After loops-all-cyber mobile\" width=\"160\" /> | `2.39%` |\n| `bridge-lock-watercolor` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/bridge-lock-watercolor-desktop.png\" alt=\"Before bridge-lock-watercolor desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/bridge-lock-watercolor-desktop.png\" alt=\"After bridge-lock-watercolor desktop\" width=\"320\" /> | `0.23%` |\n| `bridge-lock-watercolor` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/bridge-lock-watercolor-mobile.png\" alt=\"Before bridge-lock-watercolor mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/bridge-lock-watercolor-mobile.png\" alt=\"After bridge-lock-watercolor mobile\" width=\"160\" /> | `0.21%` |\n\n## Merge Danger\n\n**Door:** two-way\n\nAdditive pure `src/engine/spatialLoops.ts` derivations, optional 13th `?loop=` URL harness parameter (default store initialization unchanged when omitted), and contained SVG stage overlays with zero `VIEWPORT_CONTAINMENT_ALLOWLIST` changes (`F1` + `F9` intact).\n\n**Blast Radius:** stage-and-inspector\n\nTouches `<IsoCanvas>` stage layers, furniture **Stations**, Space Edit removal guards, and in-flow `InspectorPanelContent` triggers (`QuickDispatchBar` untouched).\n",
  },
  {
    number: 26,
    headRefOid: "9a79b8091950075ac8db257d6ccebbb4a144dfa5",
    files: ["e2e/mobile-shell.spec.ts","e2e/parity.spec.ts","src/App.tsx","src/components/desktop/BottomCommandDock.tsx","src/components/desktop/FloatingInspectorDock.tsx","src/components/mobile/MobileShell.tsx","src/components/panels/CommandBarComposer.tsx","src/components/panels/WorkflowPanels.tsx","src/components/panels/__tests__/step3Components.test.tsx","src/components/sprites/AgentSprite.tsx","src/components/stage/ApprovalGateOverlayCard.tsx","src/components/stage/IsoCanvas.tsx","src/components/stage/IsometricStage.tsx","src/engine/__tests__/agentRuntime.test.ts","src/engine/__tests__/engine.test.ts","src/engine/__tests__/zeroEmojiGate.test.tsx","src/engine/agentRuntime.ts","src/engine/factoryTraceLoader.ts","src/engine/mockScenarioAdapter.ts","src/engine/spatialLoops.ts","src/engine/types.ts","src/engine/urlHarness.ts","src/index.css","src/store/__tests__/createWorkspaceStore.test.ts","src/store/createWorkspaceStore.ts","src/store/workspaceStore.tsx"],
    body: "Closes #5\n\n## Summary\n\nAdds the Step 3 `ADR-0002` `AgentRuntimeAdapter` boundary, `MockScenarioAdapter`, static `docs/factory/traces/issue-*.jsonl` Software Factory sprint replay loader, stage-anchored `NEEDS YOU` **Approval Gate** overlay cards (`#stageHtmlOverlayLayer`), 2-row Desktop `CommandBarComposer`, Mobile `Prompt` sheet launcher with soft-keyboard camera-reframe protection, and `Thread` / `Outputs` panels.\n\n```mermaid\nsequenceDiagram\n    participant Owner\n    participant Composer as CommandBarComposer\n    participant Store as WorkspaceStore\n    participant Adapter as MockScenarioAdapter\n    participant Stage as IsoCanvas (#stageHtmlOverlayLayer)\n    Owner->>Composer: @Agent prompt or Scenario / Sprint Replay\n    Composer->>Store: submitCommandPrompt / runScenarioPreset\n    Store->>Adapter: startRun(request)\n    Adapter-->>Store: run.started / task.assigned / tool.invoked / dossier.relayed / qa.completed\n    Adapter-->>Store: hitl.requested (coarse domain Approval Gate)\n    Store->>Stage: project (u, v, z+68) via getScreenCTM() + clampApprovalCardPosition\n    Owner->>Stage: Review Draft / Request Revisions / Approve & Publish\n    Stage->>Store: approvePendingGate\n    Store->>Adapter: resolveApprovalGate(approved)\n    Adapter-->>Store: hitl.resolved + output.archived (OUTPUT #9)\n```\n\n```diff\n src/\n ├── engine/\n+│   ├── agentRuntime.ts          # AgentRuntimeAdapter, FACTORY_SPRINT_LOADOUTS, clampApprovalCardPosition\n+│   ├── factoryTraceLoader.ts    # Static import.meta.glob loader for all 10 docs/factory/traces/*.jsonl\n+│   ├── mockScenarioAdapter.ts   # Deterministic mock scenarios, custom @Agent compiler & HITL loop\n │   └── urlHarness.ts            # ?scenario=hitl|completed|factory4|factory2 & ?panel=\n ├── store/\n │   └── createWorkspaceStore.ts  # Choreography controller, loadout snapshot/restore, Outbox sync\n └── components/\n+    ├── stage/ApprovalGateOverlayCard.tsx\n+    ├── panels/CommandBarComposer.tsx\n+    └── panels/WorkflowPanels.tsx\n```\n\n### Audit Revision 1 (`R1`–`R5` @ `9a79b80`)\n- **`R1` (`NEEDS YOU` & Superseded Relay Integrity):** Preserved `status === 'NEEDS YOU'` and `bubble === null` (without `'DOSSIER RECEIVED'` FX overwrite) when an in-flight `dossier.relayed` arrives after `hitl.requested` pauses, and marked superseded `relayThreadEntryMap` entries `delivered: true`.\n- **`R2` (Factory Sprint Gate Lifecycle & Trace Fidelity):** Added `interactiveGate?: boolean` on `hitl.requested` so historical mid-sprint trace gates (`issue-3.jsonl:3`, `issue-23.jsonl:2,19`) log in `Thread` without mounting zombie `NEEDS YOU` cards; stripped only the single concluding `hitl.resolved` in `buildFactoryTraceSteps` (`27/27` entries in `factory_issue_23`); propagated `Revision vN Updates` feedback into archived `Output` Markdown on `factory_issue_*` revisions.\n- **`R3` (`GLOSSARY.md` Scrub & Guards):** Normalized `workers?` and `sprites?` to `Agent`/`Agents` in `sanitizeTraceText` and expanded `BANNED_GLOSSARY_RE` across `agentRuntime.test.ts` and `step3Components.test.tsx`.\n- **`R4` (Hard Rule 11 Mobile `SnapSheet` & Desktop `spliceMode`):** Hid stage `approval-gate-card` when `<MobileShell>` `sheetDetent !== 'collapsed'`, reserved `desktop-build-panel` (`356px`) in `clampApprovalCardPosition` when `spliceMode: true`, enforced bidirectional `commandPopoverOpen` <-> `spliceMode`/`openRoomPicker` mutual exclusion, and added E2E non-overlap assertions at `1440x900`, `1024x664`, and `390x844`.\n- **`R5` (Hygiene & Ops):** Added `ApprovalGateResolution.runId`, removed dead `toastPayload` assignment, tightened `WorkspaceProvider` `externalStore` transition disposal, and set `{ waitUntil: 'domcontentloaded' }` on `role-loadout-blueprints-v3.html` E2E load.\n\n## Evidence\n\n- **Before (`origin/main` @ `aa3f48b`):** Stage had static spatial-loop choreography without an interactive `@Agent` / `@Squad` command bar, `ADR-0002` runtime stream, `docs/factory/traces/*.jsonl` sprint replay, camera-tracked `NEEDS YOU` **Approval Gate** cards, or browsable **Outputs** Markdown archive.\n- **After (`HEAD` @ `9a79b80`):**\n  - `pnpm typecheck` (`tsc -b`): **0 errors**\n  - `pnpm check:exports` (`knip`): **0 issues**\n  - `pnpm check:zero-emoji`: **0 violations across 58 non-test source files**\n  - `pnpm test` (`vitest run`): **16/16 test files, 127/127 tests passed**\n  - `pnpm build` (`tsc -b && vite build`): **passed**\n  - `pnpm test:e2e` (`playwright test`): **25/25 E2E tests passed** (including Hard Rule 11 pairwise `boundingBox()` non-overlap at `1440x900`, `1024x664` + `59px` safe-area insets + `?splice=1&scenario=hitl`, and `390x844` Mobile `SnapSheet` + virtual-keyboard camera preservation)\n  - **Control scenes & 2x zoomed crop inspection:** `inspector-cyber` and `role-codex` serve as same-theme control scenes (`space-edit-watercolor` Mobile `0.00%`, `role-codex` Mobile `0.00%`; Desktop diffs reflect only the intentional 2-row `BottomCommandDock` and 4-tab `FloatingInspectorDock` header). Refreshed 2x crops across `step3-hitl-daylight` (Desktop + Mobile), `step3-hitl-cyber` (Desktop + Mobile), and `step3-factory-replay-4` confirm zero overlap between `approval-gate-card`, agent hair/sprites, `Ara 01` nameplate, `QA PASS` scan stamps, `LIVE RAG`, and floating docks.\n\n### Visual Evidence (`origin/main` @ `aa3f48b` -> `HEAD` @ `9a79b80`)\n\n| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |\n| :--- | :--- | :---: | :---: | :---: |\n| `stage-daylight` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/stage-daylight-desktop.png\" alt=\"Before stage-daylight desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/stage-daylight-desktop.png\" alt=\"After stage-daylight desktop\" width=\"320\" /> | `2.39%` |\n| `stage-daylight` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/stage-daylight-mobile.png\" alt=\"Before stage-daylight mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/stage-daylight-mobile.png\" alt=\"After stage-daylight mobile\" width=\"160\" /> | `0.07%` |\n| `inspector-cyber` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/inspector-cyber-desktop.png\" alt=\"Before inspector-cyber desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/inspector-cyber-desktop.png\" alt=\"After inspector-cyber desktop\" width=\"320\" /> | `3.46%` |\n| `inspector-cyber` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/inspector-cyber-mobile.png\" alt=\"Before inspector-cyber mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/inspector-cyber-mobile.png\" alt=\"After inspector-cyber mobile\" width=\"160\" /> | `7.15%` |\n| `space-edit-watercolor` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/space-edit-watercolor-desktop.png\" alt=\"Before space-edit-watercolor desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/space-edit-watercolor-desktop.png\" alt=\"After space-edit-watercolor desktop\" width=\"320\" /> | `0.46%` |\n| `space-edit-watercolor` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/space-edit-watercolor-mobile.png\" alt=\"Before space-edit-watercolor mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/space-edit-watercolor-mobile.png\" alt=\"After space-edit-watercolor mobile\" width=\"160\" /> | `0.00%` |\n| `role-codex` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/role-codex-desktop.png\" alt=\"Before role-codex desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/role-codex-desktop.png\" alt=\"After role-codex desktop\" width=\"320\" /> | `0.47%` |\n| `role-codex` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/role-codex-mobile.png\" alt=\"Before role-codex mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/role-codex-mobile.png\" alt=\"After role-codex mobile\" width=\"160\" /> | `0.00%` |\n| `step3-hitl-daylight` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/step3-hitl-daylight-desktop.png\" alt=\"Before step3-hitl-daylight desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/step3-hitl-daylight-desktop.png\" alt=\"After step3-hitl-daylight desktop\" width=\"320\" /> | `4.39%` |\n| `step3-hitl-daylight` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/step3-hitl-daylight-mobile.png\" alt=\"Before step3-hitl-daylight mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/step3-hitl-daylight-mobile.png\" alt=\"After step3-hitl-daylight mobile\" width=\"160\" /> | `2.94%` |\n| `step3-hitl-cyber` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/step3-hitl-cyber-desktop.png\" alt=\"Before step3-hitl-cyber desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/step3-hitl-cyber-desktop.png\" alt=\"After step3-hitl-cyber desktop\" width=\"320\" /> | `6.57%` |\n| `step3-hitl-cyber` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/step3-hitl-cyber-mobile.png\" alt=\"Before step3-hitl-cyber mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/step3-hitl-cyber-mobile.png\" alt=\"After step3-hitl-cyber mobile\" width=\"160\" /> | `3.51%` |\n| `step3-outputs-archived` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/step3-outputs-archived-desktop.png\" alt=\"Before step3-outputs-archived desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/step3-outputs-archived-desktop.png\" alt=\"After step3-outputs-archived desktop\" width=\"320\" /> | `3.23%` |\n| `step3-outputs-archived` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/step3-outputs-archived-mobile.png\" alt=\"Before step3-outputs-archived mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/step3-outputs-archived-mobile.png\" alt=\"After step3-outputs-archived mobile\" width=\"160\" /> | `0.24%` |\n| `step3-factory-replay-4` | Desktop (1440x900) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/step3-factory-replay-4-desktop.png\" alt=\"Before step3-factory-replay-4 desktop\" width=\"320\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/step3-factory-replay-4-desktop.png\" alt=\"After step3-factory-replay-4 desktop\" width=\"320\" /> | `4.92%` |\n| `step3-factory-replay-4` | Mobile (390x844) | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/before/step3-factory-replay-4-mobile.png\" alt=\"Before step3-factory-replay-4 mobile\" width=\"160\" /> | <img src=\"https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-26/9a79b80/after/step3-factory-replay-4-mobile.png\" alt=\"After step3-factory-replay-4 mobile\" width=\"160\" /> | `3.04%` |\n\n## Merge Danger\n\n**Door:** Two-way\n\nAdditive client-side `ADR-0002` `MockScenarioAdapter` and UI surfaces behind existing `WorkspaceStore` state with zero external schema migrations or backend mutations; cleanly revertible in a single commit and interchangeable with Issue `#6`'s `LiveSseAdapter`.\n\n**Blast Radius:** Medium\n\nTouches Desktop bottom/right floating docks (`BottomCommandDock`, `FloatingInspectorDock`), `#stageHtmlOverlayLayer` inside `IsoCanvas`, and `MobileShell` `agent` sheet sub-tabs; guarded by `viewportContainmentGate.test.ts` (exact 2-entry allowlist `F1` + `F9`), `layering.test.ts`, 7-bit ASCII island gates, and pairwise `boundingBox()` E2E assertions across `1440x900`, `1024x664`, and `390x844`.\n",
  },
];

function withTempDir(prefix: string, fn: (dir: string) => void): void {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    fn(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function copyFactoryFixtureRepo(dstRoot: string): void {
  fs.copyFileSync(path.join(REPO_ROOT, 'GLOSSARY.md'), path.join(dstRoot, 'GLOSSARY.md'));
  fs.cpSync(path.join(REPO_ROOT, 'docs/factory'), path.join(dstRoot, 'docs/factory'), {
    recursive: true,
  });
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

describe('Software Factory Harness Evolution Suite (C2-C7)', () => {
  it('C2: validates 11 frozen trace prefixes, accepts canonical appends/new traces, and rejects edits, legacy aliases, leaks, and malformed JSON', () => {
    expect(FROZEN_TRACE_BASE_SHA).toBe('e5ce8ec323a9b34952e4b483d05ac8497c1fc8d9');
    expect(FROZEN_TRACE_MANIFEST).toHaveLength(11);

    const realTraceResult = validateFactoryTraces(REPO_ROOT);
    expect(realTraceResult.errors).toEqual([]);
    expect(realTraceResult.checkedFiles).toBeGreaterThanOrEqual(11);
    expect(realTraceResult.frozenRows).toBe(156);
    expect(realTraceResult.strictRows).toBeGreaterThanOrEqual(0);

    // 1. Canonical append to a frozen trace PASSES
    withTempDir('nas-trace-append-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue23Path = path.join(tmp, 'docs/factory/traces/issue-23.jsonl');
      const canonicalAppend = JSON.stringify({
        ts: '2026-12-03T06:00:00Z',
        issue: 23,
        event: 'qa.completed',
        from: 'leo',
        to: 'ara',
        role: 'auditor',
        station: 'qa_review',
        verdict: 'PASS',
        auditEngine: 'pi',
        pr: 24,
        summary: 'Verified post-merge archival parity cleanly.',
      });
      fs.appendFileSync(issue23Path, `${canonicalAppend}\n`, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors).toEqual([]);
      expect(res.frozenRows).toBe(156);
      expect(res.strictRows).toBe(realTraceResult.strictRows + 1);
    });

    // 2. Same-length edit, CRLF, and removed-row truncation in frozen prefix FAIL
    withTempDir('nas-trace-drift-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue9Path = path.join(tmp, 'docs/factory/traces/issue-9.jsonl');
      const orig = fs.readFileSync(issue9Path, 'utf8');
      const edited = orig.replace('"to":"ara"', '"to":"zoe"');
      expect(edited.length).toBe(orig.length);
      fs.writeFileSync(issue9Path, edited, 'utf8');
      expect(validateFactoryTraces(tmp).errors.some((e) => e.rule === 'trace-manifest-prefix-drift')).toBe(true);

      fs.writeFileSync(issue9Path, orig.replace(/\n/g, '\r\n'), 'utf8');
      expect(validateFactoryTraces(tmp).errors.some((e) => e.rule === 'trace-crlf-forbidden')).toBe(true);

      fs.writeFileSync(issue9Path, orig.split('\n').slice(1).join('\n'), 'utf8');
      expect(validateFactoryTraces(tmp).errors.some((e) => e.rule === 'trace-manifest-prefix-drift')).toBe(true);
    });

    // 3. Appended legacy alias, invalid JSON, bad date, unknown field, and glossary leak FAIL at exact line
    withTempDir('nas-trace-bad-rows-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue9Path = path.join(tmp, 'docs/factory/traces/issue-9.jsonl');
      fs.appendFileSync(
        issue9Path,
        `${JSON.stringify({
          ts: '2026-12-03T06:00:00Z',
          issue: 9,
          event: 'task.assigned',
          from: 'host',
          to: 'leo',
          role: 'auditor',
          station: 'desk',
          summary: 'Legacy alias append.',
        })}\n`,
        'utf8',
      );
      const appendRes = validateFactoryTraces(tmp);
      expect(appendRes.errors.some((e) => e.file === 'docs/factory/traces/issue-9.jsonl' && e.line === 5 && e.rule === 'trace-strict-banned-alias')).toBe(true);
      expect(appendRes.errors.some((e) => e.file === 'docs/factory/traces/issue-9.jsonl' && e.line === 5 && e.rule === 'trace-strict-station')).toBe(true);

      const newTracePath = path.join(tmp, 'docs/factory/traces/issue-99.jsonl');
      const copiedLegacy = JSON.stringify({
        ts: '2026-12-03T06:00:00Z',
        issue: 99,
        event: 'hitl.requested',
        from: 'fallback-auditor',
        to: 'owner',
        role: 'orchestrator',
        station: 'cmd',
        gate: 'spec_gate',
        summary: 'Shipped new sprite artifact.',
      });
      const badMeta = JSON.stringify({
        ts: '2026-02-30T00:00:00Z',
        issue: 99,
        event: 'hitl.resolved',
        from: 'ara',
        to: 'owner',
        actor: 'kai',
        role: 'orchestrator',
        station: 'command',
        gate: 'merge_signoff',
        gateKind: 'spec_signoff',
        decision: 'approved_by_fallback',
        prompt: 'Run bot pipeline cleanup.',
        summary: 'Bad date and actor.',
      });
      fs.writeFileSync(newTracePath, `${copiedLegacy}\n{not valid json\n${badMeta}\n`, 'utf8');
      const newRes = validateFactoryTraces(tmp);
      expect(newRes.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 1 && e.rule === 'trace-strict-banned-alias')).toBe(true);
      expect(newRes.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 1 && e.rule === 'trace-strict-gate')).toBe(true);
      expect(newRes.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 1 && e.rule === 'glossary-avoid-leak')).toBe(true);
      expect(newRes.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 2 && e.rule === 'trace-invalid-json')).toBe(true);
      expect(newRes.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 3 && e.rule === 'trace-strict-ts')).toBe(true);
      expect(newRes.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 3 && e.rule === 'trace-strict-unknown-field')).toBe(true);
      expect(newRes.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 3 && e.rule === 'trace-strict-gate-mismatch')).toBe(true);
      expect(newRes.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 3 && e.rule === 'trace-strict-decision')).toBe(true);
      expect(newRes.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 3 && e.field === 'prompt' && e.rule === 'glossary-avoid-leak')).toBe(true);
    });

    // 4. Full 8-event canonical new trace (with canonical Station/Prop prose & optional choreography telemetry) PASSES, while malformed telemetry fails strictly
    withTempDir('nas-trace-new-pass-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const newTracePath = path.join(tmp, 'docs/factory/traces/issue-98.jsonl');
      const rows = [
        { ts: '2026-12-03T06:00:00Z', issue: 98, event: 'run.started', from: 'owner', to: 'squad', role: 'orchestrator', station: 'command', eventId: 'ev_98_1', lifecycle: 'completed', startedAt: '2026-12-03T05:59:56Z', endedAt: '2026-12-03T06:00:00Z', durationMs: 4000, summary: 'Started Software Factory cycle for Issue #98.' },
        { ts: '2026-12-03T06:01:00Z', issue: 98, event: 'task.assigned', from: 'ara', to: 'kai', role: 'builder', station: 'workstation', mcp: 'mcp_sandbox', protocol: 'proto_pair', eventId: 'ev_98_2', lifecycle: 'started', startedAt: '2026-12-03T06:00:10Z', summary: 'Assigned Issue #98 implementation.' },
        { ts: '2026-12-03T06:02:00Z', issue: 98, event: 'tool.invoked', from: 'ara', to: 'ara', role: 'orchestrator', station: 'command', tool: 'sync_nas_roles', summary: 'Synchronized Role charters cleanly beside the Station and Prop.' },
        { ts: '2026-12-03T06:03:00Z', issue: 98, event: 'dossier.relayed', from: 'kai', to: 'ara', role: 'builder', station: 'workstation', dossierKind: 'implementation', pr: 99, summary: 'Relayed Implementation Dossier for Audit.' },
        { ts: '2026-12-03T06:04:00Z', issue: 98, event: 'hitl.requested', from: 'ara', to: 'owner', role: 'orchestrator', station: 'command', agentId: 'ara', gate: 'engine_fallback', gateKind: 'engine_fallback', pr: 99, summary: 'Requested owner fallback engine approval.' },
        { ts: '2026-12-03T06:05:00Z', issue: 98, event: 'hitl.resolved', from: 'owner', to: 'ara', role: 'orchestrator', station: 'command', agentId: 'ara', gate: 'engine_fallback', gateKind: 'engine_fallback', decision: 'approved_fallback', pr: 99, summary: 'Owner authorized fallback Audit session.' },
        { ts: '2026-12-03T06:06:00Z', issue: 98, event: 'qa.completed', from: 'leo', to: 'ara', role: 'auditor', station: 'qa_review', targetAgentId: 'kai', verdict: 'PASS', auditEngine: 'antigravity (owner-approved fallback, Item #98)', pr: 99, summary: 'Audit passed cleanly.' },
        { ts: '2026-12-03T06:07:00Z', issue: 98, event: 'output.archived', from: 'ara', to: 'archive', role: 'orchestrator', station: 'outbox', pr: 99, fieldReport: 'docs/factory/field-reports/0098-canonical-test.md', summary: 'Sealed Output in Output Outbox.' },
      ];
      fs.writeFileSync(newTracePath, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors).toEqual([]);
      expect(res.strictRows).toBe(realTraceResult.strictRows + 8);

      const badTelemetryPath = path.join(tmp, 'docs/factory/traces/issue-97.jsonl');
      const badRow = {
        ts: '2026-12-03T06:00:00Z',
        issue: 97,
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        role: 'builder',
        station: 'workstation',
        eventId: '   ',
        lifecycle: 'running',
        startedAt: '2026-12-03T06:10:00Z',
        endedAt: '2026-12-03T06:05:00Z',
        durationMs: -50,
        summary: 'Bad telemetry row.',
      };
      fs.writeFileSync(badTelemetryPath, `${JSON.stringify(badRow)}\n`, 'utf8');
      const badRes = validateFactoryTraces(tmp);
      expect(badRes.errors.some((e) => e.rule === 'trace-strict-event-id')).toBe(true);
      expect(badRes.errors.some((e) => e.rule === 'trace-strict-lifecycle')).toBe(true);
      expect(badRes.errors.some((e) => e.rule === 'trace-strict-duration-order')).toBe(true);
      expect(badRes.errors.some((e) => e.rule === 'trace-strict-duration')).toBe(true);
    });
  });

  it('C3: glossary-guard enforces deterministic lexical rules, skips reciprocal canonical owners (Station/Prop) for Layer 2 Audit, and drives Vitest suites', () => {
    const rules = parseGlossaryAvoidRules(GLOSSARY_TEXT);
    const owners = new Set(rules.map((r) => r.owner));
    expect(owners.size).toBe(17);

    const matcher = createGlossaryMatcher(GLOSSARY_TEXT);

    const matches = matcher.findMatches(
      'Check bots, sprites, workers, classes, inventories, chat rooms, gear sets, and modal alerts.',
    );
    expect(matches.map((m) => m.match)).toEqual([
      'bots',
      'sprites',
      'workers',
      'classes',
      'inventories',
      'chat rooms',
      'gear sets',
      'modal alerts',
    ]);

    expect(matcher.findMatches('Avoid stray bubbles or floor buffs.').map((m) => m.normalized)).toEqual([
      'bubble',
      'buff',
    ]);
    const trimmedMatcher = createGlossaryMatcher(
      GLOSSARY_TEXT.replace('Needs You bubble, ', '').replace('Room buff, ', ''),
    );
    expect(trimmedMatcher.findMatches('Avoid stray bubbles or floor buffs.')).toEqual([]);

    expect(
      matcher.findMatches(
        'Check botId, myBot, bot_home, workspace, buildOutput, filePath, userId, node_modules, resultsMap.',
      ),
    ).toEqual([]);

    const narrowExceptions = [
      {
        id: 'ex-user-prompt',
        term: 'user',
        pattern: /\bparses the user prompt\b/g,
        contexts: ['test.ctx'],
        reason: 'Human operator prompt.',
      },
    ];
    expect(
      matcher.findMatches('Role parses the user prompt.', {
        context: 'test.ctx',
        exceptions: narrowExceptions,
      }),
    ).toEqual([]);
    expect(
      matcher
        .findMatches('Role parses the user prompt then notifies another user and `deploy bot`.', {
          context: 'test.ctx',
          exceptions: narrowExceptions,
        })
        .map((m) => m.match),
    ).toEqual(['user', 'bot']);

    // Canonical **Owner**: terms (Station / Prop and derived plurals) are skipped deterministically in Layer 1
    expect(
      matcher.findMatches('Stations have Slots while floor lamp Props stand beside a Station and Props.'),
    ).toEqual([]);
    expect(
      matcher.findMatches('Stations and Props beside a bot and sprite.').map((m) => m.match),
    ).toEqual(['bot', 'sprite']);

    const rolesTestSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/src/engine/__tests__/roles.test.ts'), 'utf8');
    const runtimeTestSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/src/engine/__tests__/agentRuntime.test.ts'), 'utf8');
    expect(rolesTestSrc).toContain('scripts/lib/glossary-guard.mjs');
    expect(runtimeTestSrc).toContain('scripts/lib/glossary-guard.mjs');
    expect(rolesTestSrc).not.toContain('BANNED_GLOSSARY_RE');
    expect(runtimeTestSrc).not.toContain('BANNED_GLOSSARY_RE');
  });

  it('C4: AST schema/doc gates ignore HTML comments/code blocks and reject missing headings, empty/hidden JSONL, broken links, and ledger leaks', () => {
    const repoValidation = validateFactoryRepo(REPO_ROOT);
    expect(repoValidation.ok).toBe(true);
    expect(repoValidation.errors).toEqual([]);
    expect(repoValidation.summary.simLedgerEntries).toBeGreaterThanOrEqual(9);

    const ledgerLines = fs
      .readFileSync(path.join(REPO_ROOT, 'docs/factory/sim-ledger.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { id: string; issue: number; status: string });
    const coveredIssues = new Set(ledgerLines.map((e) => e.issue));
    expect([2, 3, 4, 5, 18, 20, 23].every((n) => coveredIssues.has(n))).toBe(true);
    expect(ledgerLines.filter((e) => e.issue === 23 && e.status === 'rejected')).toHaveLength(2);
    expect(ledgerLines.filter((e) => e.issue === 23 && e.status === 'accepted')).toHaveLength(1);
    expect(ledgerLines.some((e) => e.status === 'superseded')).toBe(true);
    expect(validateSchemaTemplates(REPO_ROOT).errors).toEqual([]);
    expect(validateSimLedger(REPO_ROOT)).toEqual({ errors: [], entryCount: ledgerLines.length });

    withTempDir('nas-schema-fail-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const dossierPath = path.join(tmp, 'docs/factory/schemas/dossier.template.md');
      const originalDossier = fs.readFileSync(dossierPath, 'utf8');
      const jsonlFenceRe = /```jsonl\n[\s\S]*?```/;
      const originalJsonlMatch = jsonlFenceRe.exec(originalDossier);
      expect(originalJsonlMatch).not.toBeNull();
      const validJsonlBlock = originalJsonlMatch![0];

      // Missing heading & legacy station inside jsonl example FAIL
      fs.writeFileSync(
        dossierPath,
        originalDossier
          .replace('## Turn-0 Acceptance Checklist', 'Turn-0 Acceptance Checklist (prose only, no heading)')
          .replace('"station":"qa_review"', '"station":"desk"'),
        'utf8',
      );
      const schemaRes = validateSchemaTemplates(tmp);
      expect(schemaRes.errors.some((e) => e.rule === 'schema-spec-turn0-heading')).toBe(true);
      expect(schemaRes.errors.some((e) => e.rule === 'trace-strict-station')).toBe(true);

      // Empty blank-only jsonl fence FAILS
      fs.writeFileSync(dossierPath, originalDossier.replace(jsonlFenceRe, '```jsonl\n\n```'), 'utf8');
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-empty-jsonl-example')).toBe(true);

      // CommonMark hidden jsonl (HTML comment, <div> html_block, §4.4 indented code_block) FAILS
      for (const [label, hiddenReplacement] of [
        ['comment', `<!--\n${validJsonlBlock}\n-->`],
        ['div-html-block', `<div>\n${validJsonlBlock}\n</div>`],
        ['indented-code-block', validJsonlBlock.split('\n').map((l) => `        ${l}`).join('\n')],
      ] as const) {
        fs.writeFileSync(dossierPath, originalDossier.replace(jsonlFenceRe, hiddenReplacement), 'utf8');
        expect(
          validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-trace-example-missing'),
          label,
        ).toBe(true);
      }

      // Removing Risk Band or Blast Radius & Rollback Note from Implementation or Audit Dossier FAILS
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace('- **Risk Band**: `LOW` | `MEDIUM` | `HIGH` (`challengerMode`: `optional` | `ui-targeted` | `mandatory`)', '- **Band**: removed'),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-impl-risk-metadata-body')).toBe(true);

      fs.writeFileSync(
        dossierPath,
        originalDossier.replace('- **Blast Radius & Rollback Note**: `verified (<independent disposition>)` | `not-required (non-HIGH)`', '- **Rollback**: removed'),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-audit-metadata-body')).toBe(true);

      // Restore dossier template and test AST active-doc link/prose scanning vs ignored inline code/comments
      fs.writeFileSync(dossierPath, originalDossier, 'utf8');
      fs.cpSync(path.join(REPO_ROOT, 'docs/adr'), path.join(tmp, 'docs/adr'), { recursive: true });
      const readmePath = path.join(tmp, 'docs/factory/README.md');
      const origReadme = fs.readFileSync(readmePath, 'utf8');
      fs.writeFileSync(
        readmePath,
        `${origReadme}\n<!-- hidden bot [dead](./no-such-file.md) -->\nCheck \`bot\` and \`[ignored](./missing.md)\`.\n`,
        'utf8',
      );
      expect(validateFactoryRepo(tmp).errors).toEqual([]);

      fs.writeFileSync(
        readmePath,
        `${origReadme}\nRead [broken doc](./does-not-exist.md) with sprite prose.\n`,
        'utf8',
      );
      const docErrs = validateFactoryRepo(tmp).errors;
      expect(docErrs.some((e) => e.rule === 'broken-relative-link')).toBe(true);
      expect(docErrs.some((e) => e.rule === 'glossary-avoid-leak')).toBe(true);

      // Zero-skip SIM ledger field/key leak and malformed/empty checks FAIL
      const ledgerPath = path.join(tmp, 'docs/factory/sim-ledger.jsonl');
      const origLedgerRows = fs.readFileSync(ledgerPath, 'utf8').trimEnd().split('\n');
      const badRow = JSON.stringify({
        id: 'SIM-0001',
        ts: 'not-a-timestamp',
        rootCauseId: 'RC-BAD',
        scope: 'agent swarm',
        change: 'Shipped a new bot brief.',
        rationale: 'Missing rationale check.',
        predictedEffect: 'Should fail.',
        observedOutcome: 'Failed.',
        providerModel: '',
        status: 'pending',
        evidence: 'sprite log',
        meta: { tags: ['chat room'], 'bot-tag': 'clean' },
      });
      fs.writeFileSync(ledgerPath, `${[...origLedgerRows, badRow].join('\n')}\n`, 'utf8');
      const ledgerRes = validateSimLedger(tmp);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-duplicate-id')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-invalid-ts')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-invalid-status')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-missing-field')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-unknown-field')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.field === 'scope' && e.rule === 'glossary-avoid-leak')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.field === 'meta.bot-tag (key)' && e.rule === 'glossary-avoid-leak')).toBe(true);

      fs.writeFileSync(ledgerPath, '', 'utf8');
      expect(validateSimLedger(tmp).errors.some((e) => e.rule === 'sim-ledger-empty')).toBe(true);
    });
  });

  it('C5: AST verifyPrEvidence checks 6 historical PRs, Visual Evidence tables, Hard Rule 9 Exemptions, Control Notes, and teardown rules', () => {
    const fullHead = '0123456789abcdef0123456789abcdef01234567';
    const shortHead = fullHead.slice(0, 7);

    const buildEvidenceBody = (
      prNumber: number,
      headingSha: string,
      urlSha: string = headingSha,
      opts: { desktopCount?: number; mobileCount?: number; diffText?: string; controlNote?: string } = {},
    ) => {
      const desktopCount = opts.desktopCount ?? 4;
      const mobileCount = opts.mobileCount ?? 4;
      const diffText = opts.diffText ?? '\`0.00%\`';
      const scenes = ['stage-daylight', 'inspector-cyber', 'space-edit-watercolor', 'role-codex'];
      const baseRaw = `https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-${prNumber}/${urlSha}`;
      const rows: string[] = [];
      for (let i = 0; i < desktopCount; i++) {
        const scene = scenes[i % scenes.length];
        rows.push(
          `| \`${scene}\` | Desktop (1440x900) | <img src="${baseRaw}/before/${scene}-desktop.png" width="320" /> | <img src="${baseRaw}/after/${scene}-desktop.png" width="320" /> | ${diffText} |`,
        );
      }
      for (let i = 0; i < mobileCount; i++) {
        const scene = scenes[i % scenes.length];
        rows.push(
          `| \`${scene}\` | Mobile (390x844) | <img src="${baseRaw}/before/${scene}-mobile.png" width="160" /> | <img src="${baseRaw}/after/${scene}-mobile.png" width="160" /> | ${diffText} |`,
        );
      }
      return [
        `### Visual Evidence (\`origin/main\` @ \`e5ce8ec\` -> \`HEAD\` @ \`${headingSha}\`)`,
        '',
        ...(opts.controlNote ? [opts.controlNote, ''] : []),
        '| Scene | Viewport | Before (\`origin/main\`) | After (\`HEAD\`) | Pixel Diff % |',
        '| :--- | :--- | :---: | :---: | :---: |',
        ...rows,
      ].join('\n');
    };

    // Real historical PRs #19, #21, #22, #24, #25, #26 PASS
    for (const pr of HISTORICAL_MERGED_PRS) {
      const res = verifyPrEvidence(pr);
      expect(res.ok, `PR #${pr.number} failed: ${JSON.stringify(res.errors)}`).toBe(true);
    }

    // Valid 7-hex, 40-hex, custom viewport extension, and explicit Control Note with >0.05% diffs PASS
    expect(verifyPrEvidence({ number: 29, headRefOid: fullHead, files: [{ path: 'src/App.tsx' }], body: buildEvidenceBody(29, shortHead) }).ok).toBe(true);
    expect(verifyPrEvidence({ number: 29, headRefOid: fullHead, files: [{ path: 'src/engine/themes.ts' }], body: buildEvidenceBody(29, fullHead) }).ok).toBe(true);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildEvidenceBody(29, shortHead, shortHead, {
          diffText: '\`1.40%\`',
          controlNote: '> **Control Scene Note**: `stage-daylight` reflects targeted stage chrome update on Desktop while portraits and framing remain intact.',
        }),
      }).ok,
    ).toBe(true);

    // Core UI negatives: stale SHA, duplicate headings, bad columns, bogus/foreign/stale URLs, bad diff, incomplete coverage, duplicate row, missing control
    expect(
      verifyPrEvidence({ number: 29, headRefOid: fullHead, files: ['src/App.tsx'], body: buildEvidenceBody(29, 'deadbee') }).errors.some(
        (e) => e.rule === 'pr-stale-visual-evidence',
      ),
    ).toBe(true);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: ['src/App.tsx'],
        body: `${buildEvidenceBody(29, shortHead)}\n\n### Visual Evidence (\`origin/main\` @ \`e5ce8ec\` -> \`HEAD\` @ \`${shortHead}\`)`,
      }).errors.some((e) => e.rule === 'pr-duplicate-visual-evidence'),
    ).toBe(true);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: ['src/App.tsx'],
        body: `### Visual Evidence (\`origin/main\` @ \`e5ce8ec\` -> \`HEAD\` @ \`${shortHead}\`)\n\n| Scene | Viewport | Before |\n|---|---|---|\n| a | 1440x900 | <img src="x"> |`,
      }).errors.some((e) => e.rule === 'pr-invalid-visual-evidence-columns'),
    ).toBe(true);
    expect(
      verifyPrEvidence({ number: 29, headRefOid: fullHead, files: ['src/App.tsx'], body: buildEvidenceBody(29, shortHead, 'deadbee') }).errors.some(
        (e) => e.rule === 'pr-stale-visual-evidence-url',
      ),
    ).toBe(true);
    expect(
      verifyPrEvidence({ number: 29, headRefOid: fullHead, files: ['src/App.tsx'], body: buildEvidenceBody(999, shortHead) }).errors.some(
        (e) => e.rule === 'pr-invalid-visual-evidence-url',
      ),
    ).toBe(true);
    expect(
      verifyPrEvidence({ number: 29, headRefOid: fullHead, files: ['src/App.tsx'], body: buildEvidenceBody(29, shortHead, shortHead, { diffText: 'TBD' }) }).errors.some(
        (e) => e.rule === 'pr-invalid-visual-evidence-diff',
      ),
    ).toBe(true);
    expect(
      verifyPrEvidence({ number: 29, headRefOid: fullHead, files: ['src/App.tsx'], body: buildEvidenceBody(29, shortHead, shortHead, { desktopCount: 2, mobileCount: 2 }) }).errors.some(
        (e) => e.rule === 'pr-incomplete-visual-evidence-coverage',
      ),
    ).toBe(true);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: ['src/App.tsx'],
        body: buildEvidenceBody(29, shortHead).replace('stage-daylight-desktop.png', 'wrong-name-desktop.png'),
      }).errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename'),
    ).toBe(true);
    const dupRowBody = `${buildEvidenceBody(29, shortHead)}\n| \`stage-daylight\` | Desktop (1440x900) | <img src="https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-29/${shortHead}/before/stage-daylight-desktop.png" width="320" /> | <img src="https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-29/${shortHead}/after/stage-daylight-desktop.png" width="320" /> | \`0.00%\` |`;
    expect(
      verifyPrEvidence({ number: 29, headRefOid: fullHead, files: ['src/App.tsx'], body: dupRowBody }).errors.some(
        (e) => e.rule === 'pr-duplicate-visual-evidence-row',
      ),
    ).toBe(true);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: ['src/App.tsx'],
        body: buildEvidenceBody(29, shortHead, shortHead, { diffText: '\`1.50%\`' }),
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    // Commented or fenced Visual Evidence headings are ignored natively by markdown-it AST
    for (const hiddenPrBody of [
      `<!--\n${buildEvidenceBody(29, shortHead)}\n-->`,
      `\`\`\`markdown\n${buildEvidenceBody(29, shortHead)}\n\`\`\``,
    ]) {
      expect(
        verifyPrEvidence({ number: 29, headRefOid: fullHead, files: ['src/App.tsx'], body: hiddenPrBody }).errors.some(
          (e) => e.rule === 'pr-missing-visual-evidence',
        ),
      ).toBe(true);
    }

    // Zero-render-delta PRs & Hard Rule 9 Exemptions
    const nonRenderFiles = ['scripts/check-factory.mjs', 'docs/factory/README.md', 'src/engine/__tests__/factoryHarness.test.ts'];
    expect(
      verifyPrEvidence({
        number: 30,
        headRefOid: fullHead,
        files: nonRenderFiles,
        body: '## Hard Rule 9 Visual-Evidence Exemption\n\nOnly docs, scripts, and Vitest tests changed; zero render impact.',
      }),
    ).toMatchObject({ ok: true, mode: 'rule9-exemption' });
    expect(
      verifyPrEvidence({ number: 30, headRefOid: fullHead, files: nonRenderFiles, body: '## Summary\nZero tests only.' }).errors.some(
        (e) => e.rule === 'pr-missing-rule9-exemption',
      ),
    ).toBe(true);
    expect(
      verifyPrEvidence({
        number: 30,
        headRefOid: fullHead,
        files: nonRenderFiles,
        body: '## Hard Rule 9 Exemption\n\n<!-- only comment -->\nToo short',
      }).errors.some((e) => e.rule === 'pr-empty-rule9-exemption'),
    ).toBe(true);

    // docs/factory/traces and docs/reference remain render-affecting
    expect(
      verifyPrEvidence({
        number: 31,
        headRefOid: fullHead,
        files: ['docs/factory/traces/issue-28.jsonl'],
        body: '## Hard Rule 9 Exemption\n\nIncorrectly claimed exempt.',
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence'),
    ).toBe(true);

    // classifyLocalBranchesForTeardown
    const teardown = classifyLocalBranchesForTeardown({
      localBranches: [
        { name: 'main', tip: 'aaaa', isAncestorOfMain: true },
        { name: 'feat/issue-4-done', tip: '1111111111111111111111111111111111111111', isAncestorOfMain: false },
        { name: 'lance-r17/issue-12-backfill', tip: '459600589265d2b364e829d710a7eab38a3fdb4d', isAncestorOfMain: true },
        { name: 'feat/open-pr', tip: '2222222222222222222222222222222222222222', isAncestorOfMain: true },
        { name: 'feat/unmerged-or-stale', tip: '3333333333333333333333333333333333333333', isAncestorOfMain: true },
      ],
      pullRequests: [
        { number: 25, state: 'MERGED', headRefName: 'feat/issue-4-done', headRefOid: '1111111111111111111111111111111111111111' },
        { number: 13, state: 'MERGED', headRefName: 'chore/issue-12-factory-backfill-0001', headRefOid: '5d23cadb7640640fc6f9fae55cef621098b6e6e0' },
        { number: 29, state: 'OPEN', headRefName: 'feat/open-pr', headRefOid: '2222222222222222222222222222222222222222' },
      ],
      archivalMappings: [
        { branch: 'lance-r17/issue-12-backfill', prNumber: 13, expectedTip: '459600589265d2b364e829d710a7eab38a3fdb4d' },
      ],
    });
    expect(teardown.find((t) => t.branch === 'feat/issue-4-done')?.safeToDelete).toBe(true);
    expect(teardown.find((t) => t.branch === 'lance-r17/issue-12-backfill')?.status).toBe('safe-to-prune-archival-ref');
    expect(teardown.find((t) => t.branch === 'feat/open-pr')?.safeToDelete).toBe(false);
    expect(teardown.find((t) => t.branch === 'feat/unmerged-or-stale')?.safeToDelete).toBe(false);
  });

  it('C6: round-trips sync-nas-bots.sh + --check-host strictly inside a temp HOME with mocked bots and stub CLI', () => {
    withTempDir('nas-fake-home-', (tmpHome) => {
      const botsDir = path.join(tmpHome, `.${'orca'}/bots`);
      const stubBinDir = path.join(tmpHome, 'bin');
      fs.mkdirSync(stubBinDir, { recursive: true });
      const cliLogPath = path.join(tmpHome, 'orca-cli.log');
      const stubOrcaPath = path.join(stubBinDir, 'orca');

      const rosterPayload = JSON.stringify({
        result: {
          bots: [
            { id: '1', name: 'NAS Orchestrator (Ara)', agent: 'antigravity' },
            { id: '2', name: 'NAS Strategist (Miro)', agent: 'pi' },
            { id: '3', name: 'NAS Creator (Zoe)', agent: 'antigravity' },
            { id: '4', name: 'NAS Builder (Kai)', agent: 'antigravity' },
            { id: '5', name: 'NAS Auditor (Leo)', agent: 'pi' },
          ],
        },
      });
      fs.writeFileSync(
        stubOrcaPath,
        `#!/usr/bin/env bash\necho "$*" >> "${cliLogPath}"\nif [[ "$1" == "bot" && "$2" == "list" ]]; then\n  cat <<'JSON'\n${rosterPayload}\nJSON\n  exit 0\nfi\nexit 0\n`,
        { mode: 0o755 },
      );

      const slugs = [
        ['nas-orchestrator-ara', 'NAS Orchestrator (Ara)', 'antigravity'],
        ['nas-strategist-miro', 'NAS Strategist (Miro)', 'pi'],
        ['nas-creator-zoe', 'NAS Creator (Zoe)', 'antigravity'],
        ['nas-builder-kai', 'NAS Builder (Kai)', 'antigravity'],
        ['nas-auditor-leo', 'NAS Auditor (Leo)', 'pi'],
      ];

      for (const [slug, name, agent] of slugs) {
        const homeDir = path.join(botsDir, slug);
        fs.mkdirSync(path.join(homeDir, 'skills/audit-checks'), { recursive: true });
        fs.mkdirSync(path.join(homeDir, 'skills/custom-unmanaged'), { recursive: true });
        fs.writeFileSync(path.join(homeDir, 'bot.json'), JSON.stringify({ id: slug, name, agent }), 'utf8');
        fs.writeFileSync(path.join(homeDir, 'MEMORY.md'), `# Memory\n- sentinel ${slug}\n`, 'utf8');
        fs.writeFileSync(path.join(homeDir, 'skills/custom-unmanaged/SKILL.md'), 'keep me intact\n', 'utf8');
        fs.writeFileSync(path.join(homeDir, 'skills/audit-checks/stale.md'), 'stale content\n', 'utf8');
      }

      execFileSync('bash', [path.join(REPO_ROOT, 'scripts/sync-nas-bots.sh')], {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          HOME: tmpHome,
          ORCA_CLI_COMMAND: stubOrcaPath,
        },
        encoding: 'utf8',
      });

      const cliLog = fs.readFileSync(cliLogPath, 'utf8');
      expect(cliLog).not.toContain('automations');

      for (const [slug] of slugs) {
        const homeDir = path.join(botsDir, slug);
        expect(fs.existsSync(path.join(homeDir, 'skills/audit-checks/stale.md'))).toBe(false);
        expect(fs.readFileSync(path.join(homeDir, 'skills/custom-unmanaged/SKILL.md'), 'utf8')).toBe('keep me intact\n');
        expect(fs.readFileSync(path.join(homeDir, 'MEMORY.md'), 'utf8')).toBe(`# Memory\n- sentinel ${slug}\n`);
        expect(
          fs.readFileSync(path.join(homeDir, 'skills/audit-checks/SKILL.md')),
        ).toEqual(
          fs.readFileSync(path.join(REPO_ROOT, 'docs/factory/skills/audit-checks/SKILL.md')),
        );
      }

      const passParity = checkHostParity({ repoRoot: REPO_ROOT, homeDir: tmpHome });
      expect(passParity.ok).toBe(true);
      expect(passParity.checkedBots).toBe(5);

      const cliOut = execFileSync(
        'node',
        [path.join(REPO_ROOT, 'scripts/check-factory.mjs'), '--check-host', '--home', tmpHome],
        { cwd: REPO_ROOT, encoding: 'utf8' },
      );
      expect(cliOut).toContain('Factory Host Parity PASSED: 5/5');

      // 1-byte SOUL drift FAILS
      const araSoul = path.join(botsDir, 'nas-orchestrator-ara/SOUL.md');
      const savedAraSoul = fs.readFileSync(araSoul, 'utf8');
      fs.writeFileSync(araSoul, `${savedAraSoul} `, 'utf8');
      expect(checkHostParity({ repoRoot: REPO_ROOT, homeDir: tmpHome }).errors.some((e) => e.rule === 'host-soul-drift')).toBe(true);
      fs.writeFileSync(araSoul, savedAraSoul, 'utf8');

      // 1-byte managed audit-checks/SKILL.md drift FAILS
      const leoAuditSkill = path.join(botsDir, 'nas-auditor-leo/skills/audit-checks/SKILL.md');
      const savedAuditSkill = fs.readFileSync(leoAuditSkill, 'utf8');
      fs.writeFileSync(leoAuditSkill, `${savedAuditSkill}\n`, 'utf8');
      expect(checkHostParity({ repoRoot: REPO_ROOT, homeDir: tmpHome }).errors.some((e) => e.rule === 'host-skill-file-drift')).toBe(true);
      fs.writeFileSync(leoAuditSkill, savedAuditSkill, 'utf8');

      // Missing managed skill file FAILS
      const cardPath = path.join(botsDir, 'nas-auditor-leo/skills/audit-checks/host-config-audit.md');
      fs.unlinkSync(cardPath);
      expect(checkHostParity({ repoRoot: REPO_ROOT, homeDir: tmpHome }).errors.some((e) => e.rule === 'host-skill-file-missing')).toBe(true);
    });
  });

  it('C7: CI classifier skips E2E only on nonempty inert-docs ranges and forces E2E on traces, reference docs, boundary renames, and missing SHAs', () => {
    expect(isInertDocPath('docs/factory/README.md')).toBe(true);
    expect(isInertDocPath('AGENTS.md')).toBe(true);
    expect(isInertDocPath('docs/factory/traces/issue-28.jsonl')).toBe(false);
    expect(isInertDocPath('docs/reference/bot-avatars.html')).toBe(false);
    expect(isInertDocPath('src/App.tsx')).toBe(false);
    expect(isInertDocPath('scripts/check-factory.mjs')).toBe(false);
    expect(isInertDocPath('.github/workflows/deploy-pages.yml')).toBe(false);
    expect(isInertDocPath('package.json')).toBe(false);
    expect(parseNulPathList(Buffer.from('docs/a.md\0docs/b.md\0'))).toEqual(['docs/a.md', 'docs/b.md']);
    expect(classifyPathsForE2E([]).skipE2E).toBe(false);

    withTempDir('nas-ci-git-', (repo) => {
      runGit(repo, ['init', '-b', 'main']);
      runGit(repo, ['config', 'user.name', 'Test']);
      runGit(repo, ['config', 'user.email', 'test@example.com']);

      fs.mkdirSync(path.join(repo, 'docs/notes'), { recursive: true });
      fs.mkdirSync(path.join(repo, 'docs/factory/traces'), { recursive: true });
      fs.mkdirSync(path.join(repo, 'docs/reference'), { recursive: true });
      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'docs/notes/guide.md'), 'v1\n');
      fs.writeFileSync(path.join(repo, 'src/app.ts'), 'export const x = 1;\n');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'init']);
      const baseSha = runGit(repo, ['rev-parse', 'HEAD']);

      // 1. Inert docs-only push -> skipE2E: true
      fs.writeFileSync(path.join(repo, 'docs/notes/guide.md'), 'v2\n');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'docs only']);
      const docsSha = runGit(repo, ['rev-parse', 'HEAD']);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'push',
          pushBeforeSha: baseSha,
          pushAfterSha: docsSha,
        }).skipE2E,
      ).toBe(true);

      // 2. PR docs-only -> skipE2E: true
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'pull_request',
          prBaseSha: baseSha,
          prHeadSha: docsSha,
        }).skipE2E,
      ).toBe(true);

      // 3. Touching docs/factory/traces -> skipE2E: false
      fs.writeFileSync(path.join(repo, 'docs/factory/traces/issue-99.jsonl'), '{}\n');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'add trace']);
      const traceSha = runGit(repo, ['rev-parse', 'HEAD']);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'pull_request',
          prBaseSha: docsSha,
          prHeadSha: traceSha,
        }).skipE2E,
      ).toBe(false);

      // 4. Touching docs/reference -> skipE2E: false
      fs.writeFileSync(path.join(repo, 'docs/reference/new-note.md'), 'ref\n');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'add reference']);
      const refSha = runGit(repo, ['rev-parse', 'HEAD']);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'push',
          pushBeforeSha: traceSha,
          pushAfterSha: refSha,
        }).skipE2E,
      ).toBe(false);

      // 5. Boundary rename docs/ -> src/ -> skipE2E: false
      runGit(repo, ['mv', 'docs/notes/guide.md', 'src/guide.md']);
      runGit(repo, ['commit', '-m', 'rename across boundary']);
      const renameSha = runGit(repo, ['rev-parse', 'HEAD']);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'push',
          pushBeforeSha: refSha,
          pushAfterSha: renameSha,
        }).skipE2E,
      ).toBe(false);

      // 6. Missing / zero SHA / non-linear push / workflow_dispatch / PR merge-checkout drift -> skipE2E: false
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'push',
          pushBeforeSha: '0000000000000000000000000000000000000000',
          pushAfterSha: docsSha,
        }).skipE2E,
      ).toBe(false);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'push',
          pushBeforeSha: renameSha,
          pushAfterSha: docsSha,
        }).skipE2E,
      ).toBe(false);
      expect(
        classifyCiDiff({
          repoRoot: repo,
          eventName: 'workflow_dispatch',
        }).skipE2E,
      ).toBe(false);
      // Merge-checkout veto: PR diff (baseSha -> docsSha) is docs-only, but checked-out HEAD (renameSha) has src/ changes vs baseSha
      const checkoutDrift = classifyCiDiff({
        repoRoot: repo,
        eventName: 'pull_request',
        prBaseSha: baseSha,
        prHeadSha: docsSha,
      });
      expect(checkoutDrift.skipE2E).toBe(false);
      expect(checkoutDrift.reason).toBe('merge-checkout-non-inert-drift');
    });
  });

  it('Issue #52 C2: deterministic blast-radius risk classifier, card selection, frozen Git diff reader, --paths inspection, and CLI exit codes', () => {
    const CHECK_FACTORY_SCRIPT = path.join(REPO_ROOT, 'scripts/check-factory.mjs');
    const CARD_VISUAL = 'docs/factory/skills/audit-checks/visual-overlap-crop.md';
    const CARD_WK = 'docs/factory/skills/audit-checks/wkwebview-containment.md';
    const CARD_HOST = 'docs/factory/skills/audit-checks/host-config-audit.md';
    const CARD_UI = 'docs/factory/skills/audit-checks/ui-evidence-redesign.md';

    // 1. Inclusive LOC & path boundaries (150/151, 500/501, 12/13)
    expect(classifyRiskFromEntries([{ path: 'docs/factory/README.md', additions: 100, deletions: 50 }])).toMatchObject({
      ok: true,
      band: 'LOW',
      challengerMode: 'optional',
      changedLines: 150,
      pathCount: 1,
      requiredCards: [CARD_UI],
    });
    expect(classifyRiskFromEntries([{ path: 'docs/factory/README.md', additions: 101, deletions: 50 }])).toMatchObject({
      ok: true,
      band: 'MEDIUM',
      challengerMode: 'ui-targeted',
      changedLines: 151,
      pathCount: 1,
    });
    expect(classifyRiskFromEntries([{ path: 'src/components/stage/IsoCanvas.tsx', additions: 300, deletions: 200 }])).toMatchObject({
      ok: true,
      band: 'MEDIUM',
      challengerMode: 'ui-targeted',
      changedLines: 500,
      requiredCards: [CARD_VISUAL, CARD_UI],
    });
    expect(classifyRiskFromEntries([{ path: 'src/components/stage/IsoCanvas.tsx', additions: 301, deletions: 200 }])).toMatchObject({
      ok: true,
      band: 'HIGH',
      challengerMode: 'mandatory',
      changedLines: 501,
    });

    const twelveDocs = Array.from({ length: 12 }, (_, i) => ({
      path: `docs/notes/doc-${String(i).padStart(2, '0')}.md`,
      additions: 5,
      deletions: 0,
    }));
    expect(classifyRiskFromEntries(twelveDocs)).toMatchObject({
      ok: true,
      band: 'LOW',
      pathCount: 12,
      changedLines: 60,
    });
    const thirteenDocs = [...twelveDocs, { path: 'docs/notes/doc-12.md', additions: 1, deletions: 0 }];
    expect(classifyRiskFromEntries(thirteenDocs)).toMatchObject({
      ok: true,
      band: 'HIGH',
      challengerMode: 'mandatory',
      pathCount: 13,
      changedLines: 61,
    });

    // 2. Isolated tests (LOW) vs engine/store tests (HIGH) vs mixed precedence
    expect(
      classifyRiskFromEntries([
        { path: 'src/components/desktop/__tests__/desktopIslands.test.tsx', additions: 40, deletions: 10 },
        { path: 'e2e/parity.spec.ts', additions: 20, deletions: 5 },
      ]),
    ).toMatchObject({
      ok: true,
      band: 'LOW',
      challengerMode: 'optional',
      requiredCards: [CARD_UI],
      renderAffectingPaths: [],
    });

    const highTriggers = [
      'src/store/createWorkspaceStore.ts',
      'src/store/__tests__/createWorkspaceStore.test.ts',
      'src/engine/types.ts',
      'src/engine/__tests__/factoryHarness.test.ts',
      '.github/workflows/deploy-pages.yml',
      'docs/adr/0003-self-hosting-five-role-software-factory.md',
      'docs/factory/core/protocol.md',
      'docs/factory/bots/leo-auditor/SOUL.md',
      'scripts/check-factory.mjs',
      'package.json',
      'pnpm-lock.yaml',
      'index.html',
      'vite.config.ts',
      'tsconfig.json',
    ];
    for (const highPath of highTriggers) {
      const res = classifyRiskFromEntries([{ path: highPath, additions: 1, deletions: 0 }]);
      expect(res, highPath).toMatchObject({ ok: true, band: 'HIGH', challengerMode: 'mandatory' });
      expect('reasons' in res && res.reasons ? res.reasons : []).toContain(`high-risk-path:${highPath}`);
    }

    // Mixed precedence: doc + UI -> MEDIUM; doc + HIGH -> HIGH
    expect(
      classifyRiskFromEntries([
        { path: 'README.md', additions: 5, deletions: 0 },
        { path: 'src/components/icons/VectorIconSvg.tsx', additions: 5, deletions: 0 },
      ]),
    ).toMatchObject({ ok: true, band: 'MEDIUM', challengerMode: 'ui-targeted' });
    expect(
      classifyRiskFromEntries([
        { path: 'README.md', additions: 1, deletions: 0 },
        { path: 'src/engine/__tests__/factoryHarness.test.ts', additions: 1, deletions: 0 },
      ]),
    ).toMatchObject({ ok: true, band: 'HIGH', challengerMode: 'mandatory' });

    // Non-inert traces, reference docs, .github non-workflow, and bounded scripts -> MEDIUM
    for (const medPath of [
      'docs/factory/traces/issue-52.jsonl',
      'docs/reference/bot-avatars.html',
      'public/favicon.svg',
      'scripts/lib/ci-diff-classifier.mjs',
      'e2e/support/simulateWkWebView.ts',
      '.github/ISSUE_TEMPLATE/bug.md',
    ]) {
      expect(
        classifyRiskFromEntries([{ path: medPath, additions: 10, deletions: 0 }]),
        medPath,
      ).toMatchObject({ ok: true, band: 'MEDIUM', challengerMode: 'ui-targeted' });
    }

    // 3. Exact 4-card selection positive & negative matrix (exact table order, zero duplicates)
    expect(selectRequiredAuditCards(['src/components/stage/IsoCanvas.tsx'])).toEqual([CARD_VISUAL, CARD_UI]);
    expect(selectRequiredAuditCards(['src/store/createWorkspaceStore.ts'])).toEqual([CARD_VISUAL, CARD_UI]);
    expect(selectRequiredAuditCards(['src/engine/choreography.ts'])).toEqual([CARD_VISUAL, CARD_UI]);
    expect(selectRequiredAuditCards(['src/engine/spatialLoops.ts'])).toEqual([CARD_VISUAL, CARD_UI]);
    expect(selectRequiredAuditCards(['src/components/stage/__tests__/spatialLoopOverlays.test.tsx'])).toEqual([CARD_UI]);
    expect(selectRequiredAuditCards(['src/store/__tests__/createWorkspaceStore.test.ts'])).toEqual([CARD_UI]);

    expect(selectRequiredAuditCards(['src/index.css'])).toEqual([CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/App.tsx'])).toEqual([CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/hooks/useViewportMode.ts'])).toEqual([CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/components/desktop/StudioSquadIsland.tsx'])).toEqual([CARD_VISUAL, CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/components/mobile/MobileTopBar.tsx'])).toEqual([CARD_VISUAL, CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/components/stage/ApprovalGateOverlayCard.tsx'])).toEqual([CARD_VISUAL, CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/components/custom/CustomShell.tsx'])).toEqual([CARD_VISUAL, CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/components/custom/CustomDockBar.tsx'])).toEqual([CARD_VISUAL, CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/components/custom/SnapSheet.tsx'])).toEqual([CARD_VISUAL, CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/components/custom/TopChrome.tsx'])).toEqual([CARD_VISUAL, CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['e2e/support/simulateWkWebView.ts'])).toEqual([CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/engine/__tests__/viewportContainmentGate.test.ts'])).toEqual([CARD_WK, CARD_UI]);
    expect(selectRequiredAuditCards(['src/components/mobile/__tests__/mobileChrome.test.tsx'])).toEqual([CARD_UI]);

    expect(selectRequiredAuditCards(['scripts/lib/ci-diff-classifier.mjs'])).toEqual([CARD_HOST, CARD_UI]);
    expect(selectRequiredAuditCards(['.github/workflows/deploy-pages.yml'])).toEqual([CARD_HOST, CARD_UI]);
    expect(selectRequiredAuditCards(['docs/factory/bots/ara-orchestrator/SOUL.md'])).toEqual([CARD_HOST, CARD_UI]);
    expect(selectRequiredAuditCards(['docs/factory/skills/audit-checks/SKILL.md'])).toEqual([CARD_HOST, CARD_UI]);
    expect(selectRequiredAuditCards(['package.json'])).toEqual([CARD_HOST, CARD_UI]);
    expect(selectRequiredAuditCards(['docs/factory/core/protocol.md'])).toEqual([CARD_UI]);

    // All 4 cards union in exact table order
    expect(
      selectRequiredAuditCards([
        'scripts/check-factory.mjs',
        'src/index.css',
        'src/engine/choreography.ts',
        'src/engine/urlHarness.ts',
      ]),
    ).toEqual([CARD_VISUAL, CARD_WK, CARD_HOST, CARD_UI]);

    // Render-affecting path verification
    expect(isRenderAffectingPath('src/engine/urlHarness.ts')).toBe(true);
    expect(isRenderAffectingPath('public/icon.svg')).toBe(true);
    expect(isRenderAffectingPath('docs/factory/traces/issue-52.jsonl')).toBe(true);
    expect(isRenderAffectingPath('docs/reference/v3.html')).toBe(true);
    expect(isRenderAffectingPath('src/engine/__tests__/factoryHarness.test.ts')).toBe(false);

    // 4. Exact Issue #52 7-file classification: HIGH + exact 2 cards + zero render paths
    const issue52Files = [
      'scripts/lib/ci-diff-classifier.mjs',
      'scripts/check-factory.mjs',
      'src/engine/__tests__/factoryHarness.test.ts',
      'docs/factory/schemas/dossier.template.md',
      'docs/factory/skills/audit-checks/SKILL.md',
      'docs/factory/core/protocol.md',
      'docs/factory/sim-ledger.jsonl',
    ];
    const issue52Risk = classifyRiskFromEntries(
      issue52Files.map((p) => ({ path: p, additions: 10, deletions: 2 })),
    );
    expect(issue52Risk).toMatchObject({
      ok: true,
      band: 'HIGH',
      challengerMode: 'mandatory',
      requiredCards: [CARD_HOST, CARD_UI],
      renderAffectingPaths: [],
      pathCount: 7,
      changedLines: 84,
    });

    // 5. --paths inspection-only mode: dedupe, permutation invariance, conservative HIGH with unmeasured-lines, fail closed on traversal
    const pathsA = classifyRiskFromPaths(['docs/z.md', 'docs/a.md', 'docs/a.md']);
    const pathsB = classifyRiskFromPaths(['docs/a.md', 'docs/z.md']);
    expect(pathsA).toEqual(pathsB);
    expect(pathsA).toMatchObject({
      ok: true,
      mode: 'paths',
      band: 'HIGH',
      challengerMode: 'mandatory',
      changedLines: null,
      pathCount: 2,
      paths: ['docs/a.md', 'docs/z.md'],
      reasons: ['unmeasured-lines'],
      requiredCards: [CARD_UI],
    });
    for (const badPaths of [[], [''], ['/etc/passwd'], ['../secret.md'], ['a/../b.md'], ['a\0b.md']]) {
      expect(classifyRiskFromPaths(badPaths).ok, JSON.stringify(badPaths)).toBe(false);
    }

    // 6. Real temp Git repo: rename counting (--no-renames), deletions, binary (-\t-), merge-base isolation, orphan, criss-cross, CLI JSON
    withTempDir('nas-risk-git-', (repo) => {
      runGit(repo, ['init', '-b', 'main']);
      runGit(repo, ['config', 'user.name', 'Test']);
      runGit(repo, ['config', 'user.email', 'test@example.com']);
      fs.mkdirSync(path.join(repo, 'docs/notes'), { recursive: true });
      fs.mkdirSync(path.join(repo, 'public'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'docs/notes/orig.md'), 'line1\nline2\nline3\n', 'utf8');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'base']);
      const baseSha = runGit(repo, ['rev-parse', 'HEAD']);

      // Branch rename + base-only commit (ensures merge-base excludes base-only high-risk changes)
      runGit(repo, ['checkout', '-b', 'feat/rename']);
      runGit(repo, ['mv', 'docs/notes/orig.md', 'docs/notes/moved.md']);
      runGit(repo, ['commit', '-m', 'rename doc']);
      const renameSha = runGit(repo, ['rev-parse', 'HEAD']);

      runGit(repo, ['checkout', 'main']);
      fs.writeFileSync(path.join(repo, 'package.json'), '{"name":"base-only"}\n', 'utf8');
      runGit(repo, ['add', 'package.json']);
      runGit(repo, ['commit', '-m', 'base-only package change']);
      const mainAdvancedSha = runGit(repo, ['rev-parse', 'HEAD']);

      // Comparing advanced main vs feat/rename must use mergeBase (baseSha) so package.json is NOT in candidate diff,
      // and --no-renames counts BOTH orig.md (3 del) and moved.md (3 add) = 6 lines, 2 paths -> LOW!
      const renameRisk = classifyRiskFromRefs({ repoRoot: repo, baseRef: mainAdvancedSha, headRef: renameSha });
      expect(renameRisk).toMatchObject({
        ok: true,
        mode: 'refs',
        band: 'LOW',
        challengerMode: 'optional',
        changedLines: 6,
        pathCount: 2,
        paths: ['docs/notes/moved.md', 'docs/notes/orig.md'],
        baseOid: mainAdvancedSha,
        headOid: renameSha,
        mergeBaseOid: baseSha,
      });

      // Binary file (-\t-) -> conservative HIGH with changedLines: null and binary-or-unmeasured-lines
      runGit(repo, ['checkout', '-b', 'feat/binary', baseSha]);
      fs.writeFileSync(path.join(repo, 'public/asset.bin'), Buffer.from([0x00, 0x01, 0x02, 0xff, 0x00, 0x89]));
      runGit(repo, ['add', 'public/asset.bin']);
      runGit(repo, ['commit', '-m', 'add binary']);
      const binarySha = runGit(repo, ['rev-parse', 'HEAD']);
      const binaryRisk = classifyRiskFromRefs({ repoRoot: repo, baseRef: baseSha, headRef: binarySha });
      expect(binaryRisk).toMatchObject({
        ok: true,
        band: 'HIGH',
        challengerMode: 'mandatory',
        changedLines: null,
        binaryPaths: ['public/asset.bin'],
      });
      expect('reasons' in binaryRisk && binaryRisk.reasons ? binaryRisk.reasons : []).toContain(
        'binary-or-unmeasured-lines',
      );

      // Empty diff fails closed
      expect(classifyRiskFromRefs({ repoRoot: repo, baseRef: baseSha, headRef: baseSha })).toMatchObject({
        ok: false,
        error: { rule: 'empty-diff' },
      });

      // Orphan branch (missing merge base) fails closed
      runGit(repo, ['checkout', '--orphan', 'orphan-branch']);
      runGit(repo, ['rm', '-rf', '.']);
      fs.writeFileSync(path.join(repo, 'README.md'), 'orphan\n', 'utf8');
      runGit(repo, ['add', 'README.md']);
      runGit(repo, ['commit', '-m', 'orphan']);
      const orphanSha = runGit(repo, ['rev-parse', 'HEAD']);
      expect(classifyRiskFromRefs({ repoRoot: repo, baseRef: baseSha, headRef: orphanSha })).toMatchObject({
        ok: false,
        error: { rule: 'merge-base-missing' },
      });

      // Criss-cross merge (multiple merge bases) fails closed
      runGit(repo, ['checkout', '-b', 'cc-a', baseSha]);
      fs.writeFileSync(path.join(repo, 'docs/notes/a.md'), 'a\n', 'utf8');
      runGit(repo, ['add', 'docs/notes/a.md']);
      runGit(repo, ['commit', '-m', 'a1']);
      const a1 = runGit(repo, ['rev-parse', 'HEAD']);

      runGit(repo, ['checkout', '-b', 'cc-b', baseSha]);
      fs.writeFileSync(path.join(repo, 'docs/notes/b.md'), 'b\n', 'utf8');
      runGit(repo, ['add', 'docs/notes/b.md']);
      runGit(repo, ['commit', '-m', 'b1']);
      const b1 = runGit(repo, ['rev-parse', 'HEAD']);

      runGit(repo, ['checkout', 'cc-a']);
      runGit(repo, ['merge', '--no-edit', b1]);
      const a2 = runGit(repo, ['rev-parse', 'HEAD']);

      runGit(repo, ['checkout', 'cc-b']);
      runGit(repo, ['merge', '--no-edit', a1]);
      const b2 = runGit(repo, ['rev-parse', 'HEAD']);

      expect(classifyRiskFromRefs({ repoRoot: repo, baseRef: a2, headRef: b2 })).toMatchObject({
        ok: false,
        error: { rule: 'multiple-merge-bases' },
      });

      // Malformed/truncated numstat via stub gitRunner fails closed
      const truncated = readFrozenGitDiff({
        repoRoot: repo,
        baseRef: baseSha,
        headRef: renameSha,
        gitRunner: (_r, args) => {
          if (args[0] === 'rev-parse') return { ok: true, stdout: Buffer.from(`${baseSha}\n`) };
          if (args[0] === 'merge-base') return { ok: true, stdout: Buffer.from(`${baseSha}\n`) };
          return { ok: true, stdout: Buffer.from('5\t2\tdocs/notes/a.md') }; // missing trailing NUL
        },
      });
      expect(truncated).toMatchObject({ ok: false, rule: 'malformed-numstat' });

      // CLI --classify-risk --json exits 0 on valid HIGH and contains zero machine paths or timestamps
      const cliJsonRaw = execFileSync(
        'node',
        [CHECK_FACTORY_SCRIPT, '--repo-root', repo, '--classify-risk', '--base', baseSha, '--head', binarySha, '--json'],
        { cwd: REPO_ROOT, encoding: 'utf8' },
      );
      expect(cliJsonRaw).not.toContain(repo);
      const cliParsed = JSON.parse(cliJsonRaw);
      expect(cliParsed).toMatchObject({
        mode: 'refs',
        band: 'HIGH',
        challengerMode: 'mandatory',
        changedLines: null,
        baseOid: baseSha,
        headOid: binarySha,
        mergeBaseOid: baseSha,
      });
      expect('ts' in cliParsed).toBe(false);

      // CLI rejects combining --paths with --base/--head or empty diff
      expect(parseCliArgs(['--classify-risk', '--paths', 'README.md', '--base', 'main', '--head', 'HEAD']).ok).toBe(false);
      expect(parseCliArgs(['--classify-risk', '--paths']).ok).toBe(false);
      expect(parseCliArgs(['--classify-risk', '--base', 'main']).ok).toBe(false);
      expect(parseCliArgs(['--unknown-flag']).ok).toBe(false);
      expect(parseCliArgs(['--check-host', '--check-host']).ok).toBe(false);
    });
  });

  it('Issue #52 C3: --pre-audit self-flight checks PR identity, frozen GLOSSARY.md self-edits, evidence/exemption, --text-file, and zero writes', () => {
    const CHECK_FACTORY_SCRIPT = path.join(REPO_ROOT, 'scripts/check-factory.mjs');
    const MINI_GLOSSARY = [
      '# Mini Glossary',
      '',
      '**Agent**:',
      'An autonomous persona operating across the workspace.',
      '_Avoid_: Bot, sprite, worker',
      '',
      '**Dossier**:',
      'A structured work payload relayed between Roles.',
      '_Avoid_: Packet, brief',
      '',
    ].join('\n');

    const makeEvidenceBody = (prNum: number, sha: string) => {
      const short7 = sha.slice(0, 7);
      const baseRaw = `https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-${prNum}/${short7}`;
      const scenes = ['stage-daylight', 'inspector-cyber', 'space-edit-watercolor', 'role-codex'];
      const rows = scenes.flatMap((s) => [
        `| \`${s}\` | Desktop (1440x900) | <img src="${baseRaw}/before/${s}-desktop.png" width="320" /> | <img src="${baseRaw}/after/${s}-desktop.png" width="320" /> | \`0.00%\` |`,
        `| \`${s}\` | Mobile (390x844) | <img src="${baseRaw}/before/${s}-mobile.png" width="160" /> | <img src="${baseRaw}/after/${s}-mobile.png" width="160" /> | \`0.00%\` |`,
      ]);
      return [
        '## Summary',
        '',
        'Updated stage rendering cleanly for Agents.',
        '',
        `### Visual Evidence (\`origin/main\` @ \`0cd1667\` -> \`HEAD\` @ \`${short7}\`)`,
        '',
        '| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |',
        '| :--- | :--- | :---: | :---: | :---: |',
        ...rows,
      ].join('\n');
    };

    const EXEMPTION_BODY = [
      '## Summary',
      '',
      'Updated documentation and factory verification scripts cleanly (see [unrelated relative](./not-checked-on-pr-body.md)).',
      '',
      '## Hard Rule 9 Visual-Evidence Exemption',
      '',
      'Zero non-test runtime, DOM, CSS, or SVG delta across changed paths.',
    ].join('\n');

    // --paths forbidden in --pre-audit
    expect(parseCliArgs(['--pre-audit', '--paths', 'README.md']).ok).toBe(false);
    expect(parseCliArgs(['--pre-audit', '--pr', '52', '--base', 'main', '--head', 'HEAD']).ok).toBe(false);
    expect(parseCliArgs(['--pre-audit', '--base', 'main', '--head', 'HEAD']).ok).toBe(false);

    withTempDir('nas-pre-audit-', (repo) => {
      runGit(repo, ['init', '-b', 'main']);
      runGit(repo, ['config', 'user.name', 'Test']);
      runGit(repo, ['config', 'user.email', 'test@example.com']);
      fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'GLOSSARY.md'), MINI_GLOSSARY, 'utf8');
      fs.writeFileSync(path.join(repo, 'docs/deleted-bad.md'), 'Legacy bot sprite text.\n', 'utf8');
      fs.writeFileSync(path.join(repo, 'src/App.tsx'), 'export const app = 1;\n', 'utf8');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'init']);
      const baseSha = runGit(repo, ['rev-parse', 'HEAD']);

      // Branch 1: non-render doc edit + deleted bad markdown + GLOSSARY.md self-edit adding new _Avoid_: Gizmo
      runGit(repo, ['checkout', '-b', 'feat/doc-and-glossary']);
      fs.rmSync(path.join(repo, 'docs/deleted-bad.md'));
      fs.writeFileSync(
        path.join(repo, 'GLOSSARY.md'),
        `${MINI_GLOSSARY}\n**Module**:\nA clean architectural unit.\n_Avoid_: Gizmo, contraption\n`,
        'utf8',
      );
      fs.writeFileSync(
        path.join(repo, 'docs/guide.markdown'),
        'Clean prose with `bot` in inline code and <!-- sprite comment -->.\n```bash\necho bot\n```\n',
        'utf8',
      );
      runGit(repo, ['add', '-A']);
      runGit(repo, ['commit', '-m', 'clean glossary self-edit and doc']);
      const cleanDocHead = runGit(repo, ['rev-parse', 'HEAD']);

      // Passing PR mode with explicit Hard Rule 9 Exemption (deleted bad doc skipped, GLOSSARY.md _Avoid_ omitted)
      const ghOpenClean = (_r: string, _args: string[]) => ({
        ok: true,
        stdout: JSON.stringify({
          number: 52,
          state: 'OPEN',
          baseRefName: 'main',
          baseRefOid: baseSha,
          headRefOid: cleanDocHead,
          body: EXEMPTION_BODY,
        }),
      });
      const passDoc = runPreAudit({ repoRoot: repo, prNumber: 52, ghRunner: ghOpenClean });
      expect(passDoc.ok, JSON.stringify(passDoc.errors)).toBe(true);
      expect(passDoc.band).toBe('LOW');
      expect(passDoc.evidence?.disposition).toBe('rule9-exemption');
      expect(passDoc.glossary?.ok).toBe(true);
      expect(passDoc.glossary?.scannedDocs).toEqual(['GLOSSARY.md', 'docs/guide.markdown']);
      expect(passDoc.gate2?.summary).toBe(
        'Gate 2: explicit human approval required after independent Audit PASS, green checks and candidate preview',
      );

      // Using frozen headOid GLOSSARY.md catches newly added "gizmo" in --text-file draft body while also checking published PR body!
      const badDraftPath = path.join(repo, 'draft-bad.md');
      fs.writeFileSync(badDraftPath, `${EXEMPTION_BODY}\n\nAdded a new gizmo for testing.\n`, 'utf8');
      const failBodyGlossary = runPreAudit({
        repoRoot: repo,
        prNumber: 52,
        textFile: badDraftPath,
        ghRunner: ghOpenClean,
      });
      expect(failBodyGlossary.ok).toBe(false);
      expect(failBodyGlossary.bodySource).toBe('pr-body+text-file');
      expect(failBodyGlossary.glossary?.scannedBody).toBe(true);
      expect(failBodyGlossary.glossary?.scannedDraft).toBe(true);
      expect(failBodyGlossary.errors.some((e) => e.file === 'pr#52:draft-body' && e.rule === 'glossary-avoid-leak')).toBe(true);
      fs.rmSync(badDraftPath);

      // Clean published PR body + non-exempt --text-file draft FAILS evidence annotated to draft-body
      const nonExemptDraftPath = path.join(repo, 'draft-no-exemption.md');
      fs.writeFileSync(nonExemptDraftPath, '## Summary\nClean prose without exemption.\n', 'utf8');
      const failDraftEvidence = runPreAudit({
        repoRoot: repo,
        prNumber: 52,
        textFile: nonExemptDraftPath,
        ghRunner: ghOpenClean,
      });
      expect(failDraftEvidence.ok).toBe(false);
      expect(failDraftEvidence.bodySource).toBe('pr-body+text-file');
      expect(failDraftEvidence.evidence?.ok).toBe(false);
      expect(
        failDraftEvidence.errors.some(
          (e) => e.file === 'pr#52:draft-body' && e.rule === 'pr-missing-rule9-exemption',
        ),
      ).toBe(true);
      fs.rmSync(nonExemptDraftPath);

      // Clean local --text-file paired with clean published PR body PASSES with pr-body+text-file
      const goodDraftPath = path.join(repo, 'draft-good.md');
      fs.writeFileSync(goodDraftPath, EXEMPTION_BODY, 'utf8');
      const passBothBodies = runPreAudit({
        repoRoot: repo,
        prNumber: 52,
        textFile: goodDraftPath,
        ghRunner: ghOpenClean,
      });
      expect(passBothBodies.ok, JSON.stringify(passBothBodies.errors)).toBe(true);
      expect(passBothBodies.bodySource).toBe('pr-body+text-file');
      expect(passBothBodies.glossary?.scannedDraft).toBe(true);

      // Clean local --text-file CANNOT mask a non-compliant published PR body (Glossary leak + missing Rule 9 exemption)
      const failMaskedNonRender = runPreAudit({
        repoRoot: repo,
        prNumber: 52,
        textFile: goodDraftPath,
        ghRunner: () => ({
          ok: true,
          stdout: JSON.stringify({
            number: 52,
            state: 'OPEN',
            baseRefName: 'main',
            baseRefOid: baseSha,
            headRefOid: cleanDocHead,
            body: '## Summary\nA brief for this cycle.\n',
          }),
        }),
      });
      expect(failMaskedNonRender.ok).toBe(false);
      expect(failMaskedNonRender.bodySource).toBe('pr-body+text-file');
      expect(failMaskedNonRender.glossary?.ok).toBe(false);
      expect(failMaskedNonRender.evidence?.ok).toBe(false);
      expect(
        failMaskedNonRender.errors.some((e) => e.file === 'pr#52:body' && e.rule === 'glossary-avoid-leak'),
      ).toBe(true);
      expect(
        failMaskedNonRender.errors.some((e) => e.rule === 'pr-missing-rule9-exemption'),
      ).toBe(true);

      // Missing published PR body FAILS even when clean --text-file is provided
      expect(
        runPreAudit({
          repoRoot: repo,
          prNumber: 52,
          textFile: goodDraftPath,
          ghRunner: () => ({
            ok: true,
            stdout: JSON.stringify({
              number: 52,
              state: 'OPEN',
              baseRefName: 'main',
              baseRefOid: baseSha,
              headRefOid: cleanDocHead,
              body: null,
            }),
          }),
        }).errors.some((e) => e.rule === 'pre-audit-missing-pr-body'),
      ).toBe(true);

      // --text-file does NOT bypass PR identity checks (closed PR / non-main base / stale HEAD still fail!)
      expect(
        runPreAudit({
          repoRoot: repo,
          prNumber: 52,
          textFile: goodDraftPath,
          ghRunner: () => ({
            ok: true,
            stdout: JSON.stringify({
              number: 52,
              state: 'CLOSED',
              baseRefName: 'main',
              baseRefOid: baseSha,
              headRefOid: cleanDocHead,
              body: EXEMPTION_BODY,
            }),
          }),
        }).errors.some((e) => e.rule === 'pre-audit-pr-not-open'),
      ).toBe(true);
      expect(
        runPreAudit({
          repoRoot: repo,
          prNumber: 52,
          textFile: goodDraftPath,
          ghRunner: () => ({
            ok: true,
            stdout: JSON.stringify({
              number: 52,
              state: 'OPEN',
              baseRefName: 'develop',
              baseRefOid: baseSha,
              headRefOid: cleanDocHead,
              body: EXEMPTION_BODY,
            }),
          }),
        }).errors.some((e) => e.rule === 'pre-audit-non-main-base'),
      ).toBe(true);
      expect(
        runPreAudit({
          repoRoot: repo,
          prNumber: 52,
          textFile: goodDraftPath,
          ghRunner: () => ({
            ok: true,
            stdout: JSON.stringify({
              number: 52,
              state: 'OPEN',
              baseRefName: 'main',
              baseRefOid: baseSha,
              headRefOid: baseSha, // stale vs checked-out cleanDocHead
              body: EXEMPTION_BODY,
            }),
          }),
        }).errors.some((e) => e.rule === 'pre-audit-head-mismatch'),
      ).toBe(true);

      // Ref-only mode (--base/--head/--text-file) passes for zero-render diff
      const refOnlyPass = runPreAudit({
        repoRoot: repo,
        baseRef: baseSha,
        headRef: cleanDocHead,
        textFile: goodDraftPath,
      });
      expect(refOnlyPass.ok, JSON.stringify(refOnlyPass.errors)).toBe(true);

      // Bad prose inside GLOSSARY.md outside _Avoid_ line FAILS
      fs.writeFileSync(
        path.join(repo, 'GLOSSARY.md'),
        `${MINI_GLOSSARY}\n**Module**:\nA rogue bot unit.\n_Avoid_: Gizmo\n`,
        'utf8',
      );
      runGit(repo, ['add', 'GLOSSARY.md']);
      runGit(repo, ['commit', '-m', 'bad glossary prose']);
      const badGlossaryHead = runGit(repo, ['rev-parse', 'HEAD']);
      const failGlossaryProse = runPreAudit({
        repoRoot: repo,
        baseRef: baseSha,
        headRef: badGlossaryHead,
        textFile: goodDraftPath,
      });
      expect(failGlossaryProse.ok).toBe(false);
      expect(failGlossaryProse.errors.some((e) => e.file === 'GLOSSARY.md' && e.rule === 'glossary-avoid-leak')).toBe(true);

      // Branch 2: Render-affecting diff (src/App.tsx)
      runGit(repo, ['checkout', '-b', 'feat/render', baseSha]);
      fs.writeFileSync(path.join(repo, 'src/App.tsx'), 'export const app = 2;\n', 'utf8');
      runGit(repo, ['add', 'src/App.tsx']);
      runGit(repo, ['commit', '-m', 'render change']);
      const renderHead = runGit(repo, ['rev-parse', 'HEAD']);

      // Ref-only mode FAILS on render-affecting diff instructing --pr <N>
      const refOnlyRender = runPreAudit({
        repoRoot: repo,
        baseRef: baseSha,
        headRef: renderHead,
        textFile: goodDraftPath,
      });
      expect(refOnlyRender.ok).toBe(false);
      expect(refOnlyRender.errors.some((e) => e.rule === 'pre-audit-render-requires-pr')).toBe(true);

      // PR mode: claiming exemption on render path FAILS; stale evidence FAILS; matching-HEAD evidence PASSES!
      expect(
        runPreAudit({
          repoRoot: repo,
          prNumber: 77,
          ghRunner: () => ({
            ok: true,
            stdout: JSON.stringify({
              number: 77,
              state: 'OPEN',
              baseRefName: 'main',
              baseRefOid: baseSha,
              headRefOid: renderHead,
              body: EXEMPTION_BODY,
            }),
          }),
        }).errors.some((e) => e.rule === 'pr-missing-visual-evidence'),
      ).toBe(true);

      expect(
        runPreAudit({
          repoRoot: repo,
          prNumber: 77,
          ghRunner: () => ({
            ok: true,
            stdout: JSON.stringify({
              number: 77,
              state: 'OPEN',
              baseRefName: 'main',
              baseRefOid: baseSha,
              headRefOid: renderHead,
              body: makeEvidenceBody(77, 'deadbeef00000000000000000000000000000000'),
            }),
          }),
        }).errors.some((e) => e.rule === 'pr-stale-visual-evidence'),
      ).toBe(true);

      const renderPass = runPreAudit({
        repoRoot: repo,
        prNumber: 77,
        ghRunner: () => ({
          ok: true,
          stdout: JSON.stringify({
            number: 77,
            state: 'OPEN',
            baseRefName: 'main',
            baseRefOid: baseSha,
            headRefOid: renderHead,
            body: makeEvidenceBody(77, renderHead),
          }),
        }),
      });
      expect(renderPass.ok, JSON.stringify(renderPass.errors)).toBe(true);
      expect(renderPass.band).toBe('MEDIUM');
      expect(renderPass.evidence?.disposition).toBe('ui-evidence-required');
      expect(renderPass.requiredCards).toEqual([
        'docs/factory/skills/audit-checks/wkwebview-containment.md',
        'docs/factory/skills/audit-checks/ui-evidence-redesign.md',
      ]);

      // Clean render --text-file CANNOT mask stale or missing visual evidence in published PR #77 body!
      const goodRenderDraftPath = path.join(repo, 'draft-render-good.md');
      fs.writeFileSync(goodRenderDraftPath, makeEvidenceBody(77, renderHead), 'utf8');

      const failMaskedStaleEvidence = runPreAudit({
        repoRoot: repo,
        prNumber: 77,
        textFile: goodRenderDraftPath,
        ghRunner: () => ({
          ok: true,
          stdout: JSON.stringify({
            number: 77,
            state: 'OPEN',
            baseRefName: 'main',
            baseRefOid: baseSha,
            headRefOid: renderHead,
            body: makeEvidenceBody(77, 'deadbeef00000000000000000000000000000000'),
          }),
        }),
      });
      expect(failMaskedStaleEvidence.ok).toBe(false);
      expect(failMaskedStaleEvidence.bodySource).toBe('pr-body+text-file');
      expect(failMaskedStaleEvidence.evidence?.ok).toBe(false);
      expect(
        failMaskedStaleEvidence.errors.some((e) => e.rule === 'pr-stale-visual-evidence'),
      ).toBe(true);

      const failMaskedMissingEvidence = runPreAudit({
        repoRoot: repo,
        prNumber: 77,
        textFile: goodRenderDraftPath,
        ghRunner: () => ({
          ok: true,
          stdout: JSON.stringify({
            number: 77,
            state: 'OPEN',
            baseRefName: 'main',
            baseRefOid: baseSha,
            headRefOid: renderHead,
            body: EXEMPTION_BODY,
          }),
        }),
      });
      expect(failMaskedMissingEvidence.ok).toBe(false);
      expect(failMaskedMissingEvidence.bodySource).toBe('pr-body+text-file');
      expect(failMaskedMissingEvidence.evidence?.ok).toBe(false);
      expect(
        failMaskedMissingEvidence.errors.some((e) => e.rule === 'pr-missing-visual-evidence'),
      ).toBe(true);
      fs.rmSync(goodRenderDraftPath);

      // CLI end-to-end with stub gh verifying zero writes and clean human output
      const stubBinDir = path.join(repo, '.stub-bin');
      fs.mkdirSync(stubBinDir, { recursive: true });
      const ghLog = path.join(repo, '.gh-calls.log');
      const stubGh = path.join(stubBinDir, 'gh');
      const prPayload = JSON.stringify({
        number: 77,
        state: 'OPEN',
        baseRefName: 'main',
        baseRefOid: baseSha,
        headRefOid: renderHead,
        body: makeEvidenceBody(77, renderHead),
      });
      fs.writeFileSync(
        stubGh,
        `#!/usr/bin/env bash\necho "$*" >> "${ghLog}"\ncat <<'JSON'\n${prPayload}\nJSON\n`,
        { mode: 0o755 },
      );
      const cliOut = execFileSync(
        'node',
        [CHECK_FACTORY_SCRIPT, '--repo-root', repo, '--pre-audit', '--pr', '77'],
        {
          cwd: REPO_ROOT,
          env: { ...process.env, PATH: `${stubBinDir}:${process.env.PATH ?? ''}` },
          encoding: 'utf8',
        },
      );
      expect(cliOut).toContain('Pre-Audit Self-Flight PASSED');
      expect(cliOut).toContain(
        'Gate 2: explicit human approval required after independent Audit PASS, green checks and candidate preview',
      );
      const calls = fs.readFileSync(ghLog, 'utf8');
      expect(calls).toContain('pr view');
      expect(calls).not.toMatch(/\b(?:merge|edit|comment|close|create|delete)\b/);
      fs.rmSync(goodDraftPath);
    });
  });

  it('Issue #52 C4: --check-pr --check-teardown verifies deploy-pages.yml push run on mergeCommit.oid, rejects open/stale/failed/wrong runs, and stays read-only', () => {
    const CHECK_FACTORY_SCRIPT = path.join(REPO_ROOT, 'scripts/check-factory.mjs');
    const MERGE_SHA = '1111111111111111111111111111111111111111';
    const HEAD_SHA = '2222222222222222222222222222222222222222';
    const EXEMPTION_BODY =
      '## Hard Rule 9 Visual-Evidence Exemption\n\nZero render or DOM changes; docs and scripts only.';

    // --check-teardown without --check-pr fails closed
    expect(parseCliArgs(['--check-teardown']).ok).toBe(false);

    const makeRun = (overrides: Record<string, unknown> = {}) => ({
      id: 9001,
      run_attempt: 1,
      path: '.github/workflows/deploy-pages.yml',
      event: 'push',
      head_branch: 'main',
      head_sha: MERGE_SHA,
      status: 'completed',
      conclusion: 'success',
      created_at: '2026-12-11T17:10:00Z',
      html_url: 'https://github.com/lance-r17/neuet-agent-studio/actions/runs/9001',
      ...overrides,
    });

    // 1. Exact matching completed/success run PASSES
    const passRes = verifyDeployPagesRunForMergedPr({
      prNumber: 53,
      mergeCommitOid: MERGE_SHA,
      ghRunner: (_r, args) => {
        expect(args[0]).toBe('api');
        expect(args[1]).toBe('--method');
        expect(args[2]).toBe('GET');
        expect(args[3]).toContain(`deploy-pages.yml/runs?event=push&branch=main&head_sha=${MERGE_SHA}`);
        return { ok: true, stdout: JSON.stringify({ total_count: 1, workflow_runs: [makeRun()] }) };
      },
    });
    expect(passRes.ok).toBe(true);
    expect(passRes.run).toMatchObject({
      id: 9001,
      runAttempt: 1,
      runUrl: 'https://github.com/lance-r17/neuet-agent-studio/actions/runs/9001',
    });

    // 2. Paginated GET reads page 2 and selects the newest matching run
    let pageCalls = 0;
    const pagedRes = verifyDeployPagesRunForMergedPr({
      prNumber: 53,
      mergeCommitOid: MERGE_SHA,
      ghRunner: (_r, args) => {
        pageCalls += 1;
        if (args[3].endsWith('&page=1')) {
          const filler = Array.from({ length: 100 }, (_, i) =>
            makeRun({
              id: 1000 + i,
              event: 'pull_request',
              created_at: '2026-12-11T16:00:00Z',
            }),
          );
          return { ok: true, stdout: JSON.stringify({ total_count: 101, workflow_runs: filler }) };
        }
        return {
          ok: true,
          stdout: JSON.stringify({
            total_count: 101,
            workflow_runs: [
              makeRun({
                id: 9999,
                run_attempt: 2,
                created_at: '2026-12-11T17:20:00Z',
                html_url: 'https://github.com/lance-r17/neuet-agent-studio/actions/runs/9999',
              }),
            ],
          }),
        };
      },
    });
    expect(pageCalls).toBe(2);
    expect(pagedRes.ok).toBe(true);
    expect(pagedRes.run?.id).toBe(9999);
    expect(pagedRes.run?.runAttempt).toBe(2);

    // 3. Rejects newer in_progress / failed / cancelled run EVEN WHEN an older run succeeded!
    for (const badNewest of [
      { status: 'in_progress', conclusion: null },
      { status: 'queued', conclusion: null },
      { status: 'completed', conclusion: 'failure' },
      { status: 'completed', conclusion: 'cancelled' },
    ]) {
      const res = verifyDeployPagesRunForMergedPr({
        prNumber: 53,
        mergeCommitOid: MERGE_SHA,
        ghRunner: () => ({
          ok: true,
          stdout: JSON.stringify({
            total_count: 2,
            workflow_runs: [
              makeRun({ id: 9001, created_at: '2026-12-11T17:10:00Z', status: 'completed', conclusion: 'success' }),
              makeRun({
                id: 9002,
                created_at: '2026-12-11T17:15:00Z',
                html_url: 'https://github.com/lance-r17/neuet-agent-studio/actions/runs/9002',
                ...badNewest,
              }),
            ],
          }),
        }),
      });
      expect(res.ok, JSON.stringify(badNewest)).toBe(false);
      expect(res.errors.some((e) => e.rule === 'teardown-pages-run-not-succeeded')).toBe(true);
    }

    // 4. Rejects wrong workflow, event, branch, head_sha, missing run, missing mergeCommit, malformed payload, auth error
    for (const wrongField of [
      { path: '.github/workflows/other.yml' },
      { event: 'pull_request' },
      { event: 'workflow_dispatch' },
      { head_branch: 'feat/other' },
      { head_sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
    ]) {
      const res = verifyDeployPagesRunForMergedPr({
        prNumber: 53,
        mergeCommitOid: MERGE_SHA,
        ghRunner: () => ({
          ok: true,
          stdout: JSON.stringify({ total_count: 1, workflow_runs: [makeRun(wrongField)] }),
        }),
      });
      expect(res.ok, JSON.stringify(wrongField)).toBe(false);
      expect(res.errors.some((e) => e.rule === 'teardown-pages-run-missing')).toBe(true);
    }

    expect(
      verifyDeployPagesRunForMergedPr({ prNumber: 53, mergeCommitOid: '', ghRunner: () => ({ ok: true, stdout: '{}' }) })
        .errors.some((e) => e.rule === 'teardown-missing-merge-commit'),
    ).toBe(true);
    expect(
      verifyDeployPagesRunForMergedPr({
        prNumber: 53,
        mergeCommitOid: MERGE_SHA,
        ghRunner: () => ({ ok: false, stdout: '', stderr: 'HTTP 401 Unauthorized' }),
      }).errors.some((e) => e.rule === 'teardown-pages-api-error'),
    ).toBe(true);
    expect(
      verifyDeployPagesRunForMergedPr({
        prNumber: 53,
        mergeCommitOid: MERGE_SHA,
        ghRunner: () => ({ ok: true, stdout: 'not-json' }),
      }).errors.some((e) => e.rule === 'teardown-pages-invalid-payload'),
    ).toBe(true);

    // 5. Open PR reports NOT ELIGIBLE with ZERO Pages API calls
    let openApiCalls = 0;
    const openTd = evaluatePrTeardown({
      prJson: { number: 52, state: 'OPEN', mergeCommit: null },
      ghRunner: () => {
        openApiCalls += 1;
        return { ok: true, stdout: '{}' };
      },
    });
    expect(openTd.ok).toBe(false);
    expect(openTd.eligible).toBe(false);
    expect(openApiCalls).toBe(0);

    // 6. CLI --check-pr <N> --check-teardown in temp Git repo with stub gh (both OPEN -> fail/0 API calls and MERGED -> PASS/read-only)
    withTempDir('nas-teardown-cli-', (repo) => {
      runGit(repo, ['init', '-b', 'main']);
      runGit(repo, ['config', 'user.name', 'Test']);
      runGit(repo, ['config', 'user.email', 'test@example.com']);
      fs.writeFileSync(path.join(repo, 'README.md'), 'init\n', 'utf8');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'init']);
      runGit(repo, ['branch', 'feat/merged-pr']);
      const featTip = runGit(repo, ['rev-parse', 'feat/merged-pr']);

      const stubBin = path.join(repo, '.stub-bin');
      fs.mkdirSync(stubBin, { recursive: true });
      const ghLog = path.join(repo, '.gh-td.log');
      const stubGh = path.join(stubBin, 'gh');

      const writeStubGh = (prState: 'OPEN' | 'MERGED') => {
        const prViewJson = JSON.stringify({
          number: 53,
          state: prState,
          headRefName: 'feat/merged-pr',
          headRefOid: prState === 'MERGED' ? featTip : HEAD_SHA,
          body: EXEMPTION_BODY,
          files: [{ path: 'docs/factory/core/protocol.md' }],
          mergeCommit: prState === 'MERGED' ? { oid: MERGE_SHA } : null,
        });
        const runsJson = JSON.stringify({ total_count: 1, workflow_runs: [makeRun()] });
        const prListJson = JSON.stringify([
          { number: 53, state: prState, headRefName: 'feat/merged-pr', headRefOid: featTip },
        ]);
        fs.writeFileSync(
          stubGh,
          [
            '#!/usr/bin/env bash',
            `echo "$*" >> "${ghLog}"`,
            'if [[ "$1" == "pr" && "$2" == "view" ]]; then',
            `  cat <<'JSON'\n${prViewJson}\nJSON`,
            '  exit 0',
            'fi',
            'if [[ "$1" == "api" ]]; then',
            `  cat <<'JSON'\n${runsJson}\nJSON`,
            '  exit 0',
            'fi',
            'if [[ "$1" == "pr" && "$2" == "list" ]]; then',
            `  cat <<'JSON'\n${prListJson}\nJSON`,
            '  exit 0',
            'fi',
            'exit 1',
            '',
          ].join('\n'),
          { mode: 0o755 },
        );
      };

      // OPEN PR must exit non-zero and make ZERO Pages API calls
      writeStubGh('OPEN');
      let openExit = 0;
      let openStderr = '';
      try {
        execFileSync('node', [CHECK_FACTORY_SCRIPT, '--repo-root', repo, '--check-pr', '53', '--check-teardown'], {
          cwd: REPO_ROOT,
          env: { ...process.env, PATH: `${stubBin}:${process.env.PATH ?? ''}` },
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (err: unknown) {
        const e = err as { status?: number; stderr?: string };
        openExit = e.status ?? 1;
        openStderr = String(e.stderr ?? '');
      }
      expect(openExit).not.toBe(0);
      expect(openStderr).toContain('NOT ELIGIBLE');
      expect(fs.readFileSync(ghLog, 'utf8')).not.toContain('deploy-pages.yml');

      // MERGED PR passes teardown, prints exact run URL + branch classification, and leaves local branches intact
      fs.writeFileSync(ghLog, '', 'utf8');
      writeStubGh('MERGED');
      const mergedOut = execFileSync(
        'node',
        [CHECK_FACTORY_SCRIPT, '--repo-root', repo, '--check-pr', '53', '--check-teardown'],
        {
          cwd: REPO_ROOT,
          env: { ...process.env, PATH: `${stubBin}:${process.env.PATH ?? ''}` },
          encoding: 'utf8',
        },
      );
      expect(mergedOut).toContain('[teardown:pages] PASS deploy-pages.yml');
      expect(mergedOut).toContain(`mergeCommit=${MERGE_SHA}`);
      expect(mergedOut).toContain('https://github.com/lance-r17/neuet-agent-studio/actions/runs/9001');
      expect(mergedOut).toContain('feat/merged-pr');
      expect(mergedOut).toContain('safe-to-prune-merged-pr');
      expect(mergedOut).toContain('Teardown Check PASSED');
      // Read-only check: local branch still exists
      expect(runGit(repo, ['rev-parse', '--verify', 'refs/heads/feat/merged-pr'])).toBe(featTip);
    });

    // Portability check: protocol.md Section 1 has zero Orca, GitHub Actions, or 5173 literals
    const protocolText = fs.readFileSync(path.join(REPO_ROOT, 'docs/factory/core/protocol.md'), 'utf8');
    const sec1 = protocolText.split('## 1. Portable')[1].split('## 2. Stage-1')[0];
    expect(sec1).not.toMatch(/\borca\b/i);
    expect(sec1).not.toMatch(/github\s+actions/i);
    expect(sec1).not.toContain('5173');
  });

  it('classifies Issue #38 pnpm monorepo paths accurately across HIGH, Host Config, WKWebView, Visual Overlap, and Render Evidence', () => {
    expect(isInertDocPath('apps/studio/docs/readme.md')).toBe(false);
    expect(isInertDocPath('packages/shared-contracts/README.md')).toBe(false);

    expect(isRenderAffectingPath('apps/studio/src/App.tsx')).toBe(true);
    expect(isRenderAffectingPath('apps/studio/index.html')).toBe(true);
    expect(isRenderAffectingPath('packages/shared-contracts/src/events.ts')).toBe(true);
    expect(isRenderAffectingPath('packages/shared-contracts/src/__tests__/contracts.test.ts')).toBe(false);
    expect(isRenderAffectingPath('packages/runtime-server/src/server.ts')).toBe(false);
    expect(isRenderAffectingPath('apps/studio/src/engine/__tests__/liveSseAdapter.test.ts')).toBe(false);

    const serverOnly = classifyRiskFromPaths(['packages/runtime-server/src/server.ts']);
    expect(serverOnly.ok).toBe(true);
    if (!serverOnly.ok || !('band' in serverOnly)) {
      throw new Error('Expected valid classification for serverOnly');
    }
    expect(serverOnly.band).toBe('HIGH');
    expect(serverOnly.renderAffectingPaths).toEqual([]);
    expect(serverOnly.requiredCards).toEqual([
      'docs/factory/skills/audit-checks/host-config-audit.md',
      'docs/factory/skills/audit-checks/ui-evidence-redesign.md',
    ]);

    const issue38Set = classifyRiskFromPaths([
      'pnpm-workspace.yaml',
      'apps/studio/package.json',
      'apps/studio/src/App.tsx',
      'apps/studio/src/index.css',
      'apps/studio/src/components/stage/IsoCanvas.tsx',
      'apps/studio/src/engine/liveSseAdapter.ts',
      'apps/studio/src/store/slices/runtimeConnectionSlice.ts',
      'packages/shared-contracts/src/runtime.ts',
      'packages/runtime-server/src/server.ts',
      'scripts/capture-ui-evidence.mjs',
      'docs/factory/skills/audit-checks/SKILL.md',
    ]);
    expect(issue38Set.ok).toBe(true);
    if (!issue38Set.ok || !('band' in issue38Set)) {
      throw new Error('Expected valid classification for issue38Set');
    }
    expect(issue38Set.band).toBe('HIGH');
    expect(issue38Set.challengerMode).toBe('mandatory');
    expect(issue38Set.requiredCards).toEqual([
      'docs/factory/skills/audit-checks/visual-overlap-crop.md',
      'docs/factory/skills/audit-checks/wkwebview-containment.md',
      'docs/factory/skills/audit-checks/host-config-audit.md',
      'docs/factory/skills/audit-checks/ui-evidence-redesign.md',
    ]);
  });
});

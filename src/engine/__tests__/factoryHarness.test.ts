import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkHostParity,
  classifyLocalBranchesForTeardown,
  validateFactoryRepo,
  validateFactoryTraces,
  validateSchemaTemplates,
  validateSimLedger,
  verifyPrEvidence,
} from '../../../scripts/check-factory.mjs';
import {
  classifyCiDiff,
  classifyPathsForE2E,
  isInertDocPath,
  parseNulPathList,
} from '../../../scripts/lib/ci-diff-classifier.mjs';
import {
  createGlossaryMatcher,
  parseGlossaryAvoidRules,
} from '../../../scripts/lib/glossary-guard.mjs';
import {
  FROZEN_TRACE_BASE_SHA,
  FROZEN_TRACE_MANIFEST,
} from '../../../scripts/lib/trace-manifest.mjs';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../..');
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
    expect(realTraceResult.checkedFiles).toBe(11);
    expect(realTraceResult.frozenRows).toBe(156);
    expect(realTraceResult.strictRows).toBe(0);

    // 1. Same-file canonical append PASS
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
      expect(res.strictRows).toBe(1);
    });

    // 2. Old-row exact same-length edit in frozen prefix FAILS (plus CRLF & removed-row failures)
    withTempDir('nas-trace-same-len-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue9Path = path.join(tmp, 'docs/factory/traces/issue-9.jsonl');
      const orig = fs.readFileSync(issue9Path, 'utf8');
      const edited = orig.replace('"to":"ara"', '"to":"zoe"');
      expect(edited).not.toBe(orig);
      expect(edited.length).toBe(orig.length);
      fs.writeFileSync(issue9Path, edited, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors.some((e) => e.rule === 'trace-manifest-prefix-drift')).toBe(true);

      const crlfResPath = path.join(tmp, 'docs/factory/traces/issue-9.jsonl');
      fs.writeFileSync(crlfResPath, orig.replace(/\n/g, '\r\n'), 'utf8');
      expect(validateFactoryTraces(tmp).errors.some((e) => e.rule === 'trace-crlf-forbidden')).toBe(true);

      const truncatedLines = orig.split('\n').slice(1).join('\n');
      fs.writeFileSync(crlfResPath, truncatedLines, 'utf8');
      expect(validateFactoryTraces(tmp).errors.some((e) => e.rule === 'trace-manifest-prefix-drift')).toBe(true);
    });

    // 3. Appended legacy aliases / bad JSON / prose leak FAIL at exact offending line
    withTempDir('nas-trace-bad-append-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue9Path = path.join(tmp, 'docs/factory/traces/issue-9.jsonl');
      const badAlias = JSON.stringify({
        ts: '2026-12-03T06:00:00Z',
        issue: 9,
        event: 'task.assigned',
        from: 'host',
        to: 'leo',
        role: 'auditor',
        station: 'desk',
        summary: 'Legacy alias append.',
      });
      fs.appendFileSync(issue9Path, `${badAlias}\n`, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-9.jsonl' && e.line === 5 && e.rule === 'trace-strict-banned-alias')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-9.jsonl' && e.line === 5 && e.rule === 'trace-strict-station')).toBe(true);
    });

    // 4. Copied legacy row in new trace FAILS at line 1; bad JSON & glossary leak FAIL at exact line
    withTempDir('nas-trace-new-fail-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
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
      const badDateOrActor = JSON.stringify({
        ts: '2026-02-30T00:00:00Z',
        issue: 99,
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        actor: 'kai',
        role: 'builder',
        station: 'workstation',
        summary: 'Valid canonical prose.',
      });
      fs.writeFileSync(newTracePath, `${copiedLegacy}\n{not valid json\n${badDateOrActor}\n`, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 1 && e.rule === 'trace-strict-banned-alias')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 1 && e.rule === 'trace-strict-gate')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 1 && e.rule === 'glossary-avoid-leak')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 2 && e.rule === 'trace-invalid-json')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 3 && e.rule === 'trace-strict-ts')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-99.jsonl' && e.line === 3 && e.rule === 'trace-strict-unknown-field')).toBe(true);
    });

    // 5. Full 8-event canonical new trace PASSES
    withTempDir('nas-trace-new-pass-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const newTracePath = path.join(tmp, 'docs/factory/traces/issue-98.jsonl');
      const rows = [
        { ts: '2026-12-03T06:00:00Z', issue: 98, event: 'run.started', from: 'owner', to: 'squad', role: 'orchestrator', station: 'command', summary: 'Started Software Factory cycle for Issue #98.' },
        { ts: '2026-12-03T06:01:00Z', issue: 98, event: 'task.assigned', from: 'ara', to: 'kai', role: 'builder', station: 'workstation', mcp: 'mcp_sandbox', protocol: 'proto_pair', summary: 'Assigned Issue #98 implementation.' },
        { ts: '2026-12-03T06:02:00Z', issue: 98, event: 'tool.invoked', from: 'ara', to: 'ara', role: 'orchestrator', station: 'command', tool: 'sync_nas_roles', summary: 'Synchronized Role charters cleanly.' },
        { ts: '2026-12-03T06:03:00Z', issue: 98, event: 'dossier.relayed', from: 'kai', to: 'ara', role: 'builder', station: 'workstation', dossierKind: 'implementation', pr: 99, summary: 'Relayed Implementation Dossier for Audit.' },
        { ts: '2026-12-03T06:04:00Z', issue: 98, event: 'hitl.requested', from: 'ara', to: 'owner', role: 'orchestrator', station: 'command', agentId: 'ara', gate: 'engine_fallback', gateKind: 'engine_fallback', pr: 99, summary: 'Requested owner fallback engine approval.' },
        { ts: '2026-12-03T06:05:00Z', issue: 98, event: 'hitl.resolved', from: 'owner', to: 'ara', role: 'orchestrator', station: 'command', agentId: 'ara', gate: 'engine_fallback', gateKind: 'engine_fallback', decision: 'approved_fallback', pr: 99, summary: 'Owner authorized fallback Audit session.' },
        { ts: '2026-12-03T06:06:00Z', issue: 98, event: 'qa.completed', from: 'leo', to: 'ara', role: 'auditor', station: 'qa_review', targetAgentId: 'kai', verdict: 'PASS', auditEngine: 'antigravity (owner-approved fallback, Item #98)', pr: 99, summary: 'Audit passed cleanly.' },
        { ts: '2026-12-03T06:07:00Z', issue: 98, event: 'output.archived', from: 'ara', to: 'archive', role: 'orchestrator', station: 'outbox', pr: 99, fieldReport: 'docs/factory/field-reports/0098-canonical-test.md', summary: 'Sealed Output in Output Outbox.' },
      ];
      fs.writeFileSync(newTracePath, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
      const res = validateFactoryTraces(tmp);
      expect(res.errors).toEqual([]);
      expect(res.strictRows).toBe(8);
    });

    // 6. Contradictory/legacy optional actor & gate metadata (Issue #28 Audit counterexample) FAIL at exact line
    withTempDir('nas-trace-optional-meta-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue28Path = path.join(tmp, 'docs/factory/traces/issue-28.jsonl');
      const counterexample = JSON.stringify({
        ts: '2026-12-03T06:00:00Z',
        issue: 28,
        event: 'hitl.requested',
        from: 'ara',
        to: 'owner',
        role: 'orchestrator',
        station: 'command',
        gate: 'merge_signoff',
        gateKind: 'spec_gate',
        agentId: 'host',
        summary: 'Contradictory optional metadata.',
      });
      const mismatchedAndLegacy = JSON.stringify({
        ts: '2026-12-03T06:01:00Z',
        issue: 28,
        event: 'hitl.requested',
        from: 'ara',
        to: 'owner',
        role: 'orchestrator',
        station: 'command',
        gate: 'merge_signoff',
        gateKind: 'spec_signoff',
        agentId: 'kai',
        auditorId: 'fallback-auditor',
        summary: 'Mismatched valid enums and unknown auditorId.',
      });
      const badTargetAgent = JSON.stringify({
        ts: '2026-12-03T06:02:00Z',
        issue: 28,
        event: 'qa.completed',
        from: 'leo',
        to: 'ara',
        role: 'auditor',
        station: 'qa_review',
        targetAgentId: 'host',
        verdict: 'PASS',
        auditEngine: 'pi',
        summary: 'Bad targetAgentId.',
      });
      fs.writeFileSync(
        issue28Path,
        `${counterexample}\n${mismatchedAndLegacy}\n${badTargetAgent}\n`,
        'utf8',
      );
      const res = validateFactoryTraces(tmp);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 1 && e.rule === 'trace-strict-gate-kind')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 1 && e.rule === 'trace-strict-gate-mismatch')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 1 && e.rule === 'trace-strict-banned-alias')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 2 && e.rule === 'trace-strict-gate-mismatch')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 2 && e.rule === 'trace-strict-actor-mismatch')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 2 && e.rule === 'trace-strict-unknown-field')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 2 && e.rule === 'trace-strict-banned-alias')).toBe(true);
      expect(res.errors.some((e) => e.file === 'docs/factory/traces/issue-28.jsonl' && e.line === 3 && e.rule === 'trace-strict-banned-alias')).toBe(true);
    });

    // 7. Audit Revision 3 (Fix 4): Enforce glossary _Avoid_ guard recursively on `prompt` and all human-visible string fields
    withTempDir('nas-trace-prompt-glossary-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue28Path = path.join(tmp, 'docs/factory/traces/issue-28.jsonl');
      const promptLeak = JSON.stringify({
        ts: '2026-12-03T06:00:00Z',
        issue: 28,
        event: 'run.started',
        from: 'owner',
        to: 'squad',
        role: 'orchestrator',
        station: 'command',
        prompt: 'bot pipeline',
        summary: 'Started canonical trace.',
      });
      const mixedCliAndLeak = JSON.stringify({
        ts: '2026-12-03T06:01:00Z',
        issue: 28,
        event: 'run.started',
        from: 'owner',
        to: 'squad',
        role: 'orchestrator',
        station: 'command',
        prompt: 'Run orca bot list on bot pipeline.',
        summary: 'Mixed literal CLI token and prose leak.',
      });
      const outputTitleLeak = JSON.stringify({
        ts: '2026-12-03T06:02:00Z',
        issue: 28,
        event: 'output.archived',
        from: 'ara',
        to: 'archive',
        role: 'orchestrator',
        station: 'outbox',
        pr: 30,
        fieldReport: 'docs/factory/field-reports/0011-factory-harness.md',
        outputTitle: 'Shipped new worker queue',
        summary: 'Archived clean summary.',
      });
      const draftMarkdownLeak = JSON.stringify({
        ts: '2026-12-03T06:03:00Z',
        issue: 28,
        event: 'hitl.requested',
        from: 'ara',
        to: 'owner',
        role: 'orchestrator',
        station: 'command',
        gate: 'merge_signoff',
        draftMarkdown: 'Sync squad bot before landing.',
        summary: 'Requested Gate 2 sign-off.',
      });
      fs.writeFileSync(
        issue28Path,
        `${promptLeak}\n${mixedCliAndLeak}\n${outputTitleLeak}\n${draftMarkdownLeak}\n`,
        'utf8',
      );
      const badRes = validateFactoryTraces(tmp);
      expect(
        badRes.errors.some(
          (e) =>
            e.file === 'docs/factory/traces/issue-28.jsonl' &&
            e.line === 1 &&
            e.field === 'prompt' &&
            e.rule === 'glossary-avoid-leak',
        ),
      ).toBe(true);
      expect(
        badRes.errors.some(
          (e) =>
            e.file === 'docs/factory/traces/issue-28.jsonl' &&
            e.line === 2 &&
            e.field === 'prompt' &&
            e.rule === 'glossary-avoid-leak',
        ),
      ).toBe(true);
      expect(
        badRes.errors.some(
          (e) =>
            e.file === 'docs/factory/traces/issue-28.jsonl' &&
            e.line === 3 &&
            e.field === 'outputTitle' &&
            e.rule === 'glossary-avoid-leak',
        ),
      ).toBe(true);
      expect(
        badRes.errors.some(
          (e) =>
            e.file === 'docs/factory/traces/issue-28.jsonl' &&
            e.line === 4 &&
            e.field === 'draftMarkdown' &&
            e.rule === 'glossary-avoid-leak',
        ),
      ).toBe(true);

      // Positive clean glossary prose + strictly scoped literal CLI/path exceptions PASS
      const cleanRow = JSON.stringify({
        ts: '2026-12-03T06:04:00Z',
        issue: 28,
        event: 'run.started',
        from: 'owner',
        to: 'squad',
        role: 'orchestrator',
        station: 'command',
        prompt:
          'Verify scripts/sync-nas-bots.sh, docs/factory/bots, ~/.orca/bots, and github-actions[bot] via orca bot list for bot:NAS Auditor (Leo) with Software Factory Role Squad.',
        summary: 'Started canonical trace with clean glossary prose and scoped CLI tokens.',
      });
      fs.writeFileSync(issue28Path, `${cleanRow}\n`, 'utf8');
      const cleanRes = validateFactoryTraces(tmp);
      expect(cleanRes.errors).toEqual([]);
      expect(cleanRes.strictRows).toBe(1);
    });

    // 8. Audit Revision 4 (Fix 3): Scan `tool` and all unvalidated string keys (`branch`, `runId`, non-hex `commit`, `status`) while skipping only closed enums & verified hex SHAs
    withTempDir('nas-trace-tool-unvalidated-keys-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue28Path = path.join(tmp, 'docs/factory/traces/issue-28.jsonl');
      const toolLeakRow = JSON.stringify({
        ts: '2026-12-03T06:10:00Z',
        issue: 28,
        event: 'tool.invoked',
        from: 'kai',
        to: 'kai',
        role: 'builder',
        station: 'workstation',
        tool: 'bot pipeline',
        summary: 'Executed deterministic check.',
      });
      const unvalidatedKeysLeakRow = JSON.stringify({
        ts: '2026-12-03T06:11:00Z',
        issue: 28,
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        role: 'builder',
        station: 'workstation',
        runId: 'worker-run-1',
        branch: 'feat/bot-pipeline',
        commit: 'bot pipeline',
        status: 'bot waiting',
        summary: 'Assigned clean task summary.',
      });
      fs.writeFileSync(issue28Path, `${toolLeakRow}\n${unvalidatedKeysLeakRow}\n`, 'utf8');
      const badRes = validateFactoryTraces(tmp);
      for (const [line, field] of [
        [1, 'tool'],
        [2, 'runId'],
        [2, 'branch'],
        [2, 'commit'],
        [2, 'status'],
      ] as const) {
        expect(
          badRes.errors.some(
            (e) =>
              e.file === 'docs/factory/traces/issue-28.jsonl' &&
              e.line === line &&
              e.field === field &&
              e.rule === 'glossary-avoid-leak',
          ),
          `Expected glossary-avoid-leak on line ${line} field "${field}"`,
        ).toBe(true);
      }

      const positiveToolRows = [
        {
          ts: '2026-12-03T06:12:00Z',
          issue: 28,
          event: 'tool.invoked',
          from: 'kai',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          tool: 'pnpm check:factory',
          commit: 'ea514e0',
          summary: 'Verified Software Factory invariants cleanly.',
        },
        {
          ts: '2026-12-03T06:13:00Z',
          issue: 28,
          event: 'tool.invoked',
          from: 'kai',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          tool: 'gh pr view',
          summary: 'Inspected PR metadata cleanly.',
        },
        {
          ts: '2026-12-03T06:14:00Z',
          issue: 28,
          event: 'tool.invoked',
          from: 'ara',
          to: 'ara',
          role: 'orchestrator',
          station: 'command',
          tool: 'scripts/sync-nas-bots.sh',
          summary: 'Synchronized Role charters via repo script.',
        },
        {
          ts: '2026-12-03T06:15:00Z',
          issue: 28,
          event: 'tool.invoked',
          from: 'ara',
          to: 'ara',
          role: 'orchestrator',
          station: 'command',
          tool: 'orca bot memory forget',
          summary: 'Pruned superseded host memory entry after Gate 2.',
        },
      ];
      fs.writeFileSync(
        issue28Path,
        `${positiveToolRows.map((r) => JSON.stringify(r)).join('\n')}\n`,
        'utf8',
      );
      const cleanToolRes = validateFactoryTraces(tmp);
      expect(cleanToolRes.errors).toEqual([]);
      expect(cleanToolRes.strictRows).toBe(4);
    });

    // 9. Audit Revision 5 (Fix 1): Validate closed `decision` enum and scan 100% of string values + object keys
    withTempDir('nas-trace-all-strings-keys-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue28Path = path.join(tmp, 'docs/factory/traces/issue-28.jsonl');
      const decisionLeakRow = JSON.stringify({
        ts: '2026-12-03T06:20:00Z',
        issue: 28,
        event: 'hitl.resolved',
        from: 'owner',
        to: 'ara',
        role: 'orchestrator',
        station: 'command',
        gate: 'merge_signoff',
        decision: 'bot pipeline',
        summary: 'Started canonical trace.',
      });
      const customKeyAndNestedLeakRow = JSON.stringify({
        ts: '2026-12-03T06:21:00Z',
        issue: 28,
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        role: 'builder',
        station: 'workstation',
        'bot-note': 'Clean summary text.',
        nested: { worker: 'Still clean value.' },
        summary: 'Assigned clean task summary.',
      });
      fs.writeFileSync(issue28Path, `${decisionLeakRow}\n${customKeyAndNestedLeakRow}\n`, 'utf8');
      const badRes = validateFactoryTraces(tmp);
      expect(
        badRes.errors.some(
          (e) =>
            e.file === 'docs/factory/traces/issue-28.jsonl' &&
            e.line === 1 &&
            e.field === 'decision' &&
            e.rule === 'glossary-avoid-leak',
        ),
      ).toBe(true);
      expect(
        badRes.errors.some(
          (e) =>
            e.file === 'docs/factory/traces/issue-28.jsonl' &&
            e.line === 1 &&
            e.field === 'decision' &&
            e.rule === 'trace-strict-decision',
        ),
      ).toBe(true);
      expect(
        badRes.errors.some(
          (e) =>
            e.file === 'docs/factory/traces/issue-28.jsonl' &&
            e.line === 2 &&
            e.field === 'bot-note (key)' &&
            e.rule === 'glossary-avoid-leak',
        ),
      ).toBe(true);
      expect(
        badRes.errors.some(
          (e) =>
            e.file === 'docs/factory/traces/issue-28.jsonl' &&
            e.line === 2 &&
            e.field === 'nested.worker (key)' &&
            e.rule === 'glossary-avoid-leak',
        ),
      ).toBe(true);

      const validDecisionRow = JSON.stringify({
        ts: '2026-12-03T06:22:00Z',
        issue: 28,
        event: 'hitl.resolved',
        from: 'owner',
        to: 'ara',
        role: 'orchestrator',
        station: 'command',
        gate: 'merge_signoff',
        decision: 'approved',
        summary: 'Owner approved Gate 2 merge sign-off.',
      });
      fs.writeFileSync(issue28Path, `${validDecisionRow}\n`, 'utf8');
      const okRes = validateFactoryTraces(tmp);
      expect(okRes.errors).toEqual([]);
      expect(okRes.strictRows).toBe(1);
    });

    // 10. Audit Revision 6 (Fix 2): Single-source reciprocal Station <-> Prop disambiguation in strict traces
    withTempDir('nas-trace-reciprocal-station-prop-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const issue28Path = path.join(tmp, 'docs/factory/traces/issue-28.jsonl');
      const positiveRows = [
        {
          ts: '2026-12-03T06:30:00Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'The Agent occupies a Station.',
        },
        {
          ts: '2026-12-03T06:31:00Z',
          issue: 28,
          event: 'tool.invoked',
          from: 'zoe',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          tool: 'pnpm test',
          summary: 'Toggled the floor lamp Prop inside the Room Module.',
        },
        {
          ts: '2026-12-03T06:32:00Z',
          issue: 28,
          event: 'dossier.relayed',
          from: 'zoe',
          to: 'kai',
          role: 'creator',
          station: 'pitch_board',
          dossierKind: 'spec',
          summary: 'The Agent occupies a Station next to the floor lamp Prop.',
        },
        {
          ts: '2026-12-03T06:32:10Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'The floor lamp illuminates the Station containing two Slots.',
        },
        {
          ts: '2026-12-03T06:32:20Z',
          issue: 28,
          event: 'tool.invoked',
          from: 'zoe',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          tool: 'pnpm test',
          summary: 'The Agent seated at the Station toggles a nearby floor lamp Prop.',
        },
        {
          ts: '2026-12-03T06:32:30Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'command',
          summary: 'A potted plant Prop stands next to the Command Station containing two Slots.',
        },
        {
          ts: '2026-12-03T06:32:35Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A floor lamp Prop has no Slots inside the Room Module.',
        },
        {
          ts: '2026-12-03T06:32:40Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A potted plant Prop hosts zero Slots beside the Station.',
        },
        {
          ts: '2026-12-03T06:32:45Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A floor lamp Prop without Slots stands next to a Station with two Slots.',
        },
        {
          ts: '2026-12-03T06:32:50Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A floor lamp Prop next to a Station that hosts agent Slots stays idle.',
        },
        {
          ts: '2026-12-03T06:32:51Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A floor lamp Prop has not a single Slot.',
        },
        {
          ts: '2026-12-03T06:32:52Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A Prop holds not even one Slot.',
        },
        {
          ts: '2026-12-03T06:32:53Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'No Prop hosts two Slots.',
        },
        {
          ts: '2026-12-03T06:32:54Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'Neither Prop has a Slot.',
        },
        {
          ts: '2026-12-03T06:32:55Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'No Station has zero Slots.',
        },
        {
          ts: '2026-12-03T06:32:56Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'No Station is without Slots.',
        },
        {
          ts: '2026-12-03T06:32:57Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A Station is not without Slots.',
        },
        {
          ts: '2026-12-03T06:32:58Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A Prop with no Slots.',
        },
        {
          ts: '2026-12-03T06:32:59Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A Prop toggles visual state without hosting Agent occupancy Slots.',
        },
      ];
      fs.writeFileSync(issue28Path, `${positiveRows.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
      const okRes = validateFactoryTraces(tmp);
      expect(okRes.errors).toEqual([]);
      expect(okRes.strictRows).toBe(19);

      const negativeRows = [
        {
          ts: '2026-12-03T06:33:00Z',
          issue: 28,
          event: 'tool.invoked',
          from: 'zoe',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          tool: 'pnpm test',
          summary: 'Toggled the floor lamp Station in the corner.',
        },
        {
          ts: '2026-12-03T06:34:00Z',
          issue: 28,
          event: 'tool.invoked',
          from: 'zoe',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          tool: 'pnpm test',
          summary: 'Placed a decorative potted plant Station without Agent Slots.',
        },
        {
          ts: '2026-12-03T06:35:00Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'The Agent occupies a desk Prop with two Slots.',
        },
        {
          ts: '2026-12-03T06:36:00Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          'lamp-station': 'Clean value',
          'desk-prop': 'Clean value',
          summary: 'Assigned task cleanly.',
        },
        {
          ts: '2026-12-03T06:37:00Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A floor lamp is a Station.',
        },
        {
          ts: '2026-12-03T06:38:00Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A desk is a Prop.',
        },
        {
          ts: '2026-12-03T06:39:00Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'Configured a corner Station with no Slots.',
        },
        {
          ts: '2026-12-03T06:39:10Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A corner Station has zero Agent Slots.',
        },
        {
          ts: '2026-12-03T06:39:20Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A corner Station lacks agent Slots.',
        },
        {
          ts: '2026-12-03T06:39:30Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'This Station does not have Agent Slots.',
        },
        {
          ts: '2026-12-03T06:39:40Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'This Station cannot host Slots.',
        },
        {
          ts: '2026-12-03T06:39:50Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A floor lamp Prop contains Slots for active Roles.',
        },
        {
          ts: '2026-12-03T06:40:00Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A potted plant Prop hosts agent Slots.',
        },
        {
          ts: '2026-12-03T06:40:10Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A floor lamp Prop provides 2 Slots.',
        },
        {
          ts: '2026-12-03T06:40:20Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A Prop hosts two Slots.',
        },
        {
          ts: '2026-12-03T06:40:30Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A Prop contains Agent Slots.',
        },
        {
          ts: '2026-12-03T06:40:40Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A Prop has a Slot.',
        },
        {
          ts: '2026-12-03T06:40:50Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'zoe',
          role: 'creator',
          station: 'workstation',
          summary: 'A Prop with Slots.',
        },
        {
          ts: '2026-12-03T06:41:00Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A Station with no Slots.',
        },
        {
          ts: '2026-12-03T06:41:10Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A Station has zero Agent Slots.',
        },
        {
          ts: '2026-12-03T06:41:20Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A Station does not have any Slots.',
        },
        {
          ts: '2026-12-03T06:41:30Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A Station has not a single Slot.',
        },
        {
          ts: '2026-12-03T06:41:40Z',
          issue: 28,
          event: 'task.assigned',
          from: 'ara',
          to: 'kai',
          role: 'builder',
          station: 'workstation',
          summary: 'A Station holds not even one Slot.',
        },
      ];
      fs.writeFileSync(issue28Path, `${negativeRows.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
      const badRes = validateFactoryTraces(tmp);
      for (const [line, field] of [
        [1, 'summary'],
        [2, 'summary'],
        [3, 'summary'],
        [4, 'lamp-station (key)'],
        [4, 'desk-prop (key)'],
        [5, 'summary'],
        [6, 'summary'],
        [7, 'summary'],
        [8, 'summary'],
        [9, 'summary'],
        [10, 'summary'],
        [11, 'summary'],
        [12, 'summary'],
        [13, 'summary'],
        [14, 'summary'],
        [15, 'summary'],
        [16, 'summary'],
        [17, 'summary'],
        [18, 'summary'],
        [19, 'summary'],
        [20, 'summary'],
        [21, 'summary'],
        [22, 'summary'],
        [23, 'summary'],
      ] as const) {
        expect(
          badRes.errors.some(
            (e) =>
              e.file === 'docs/factory/traces/issue-28.jsonl' &&
              e.line === line &&
              e.field === field &&
              e.rule === 'glossary-avoid-leak',
          ),
          `Expected glossary-avoid-leak on line ${line} field "${field}"`,
        ).toBe(true);
      }
    });
  });

  it('C3: glossary-guard parses 17 owners, singular/plural/phrase-head forms, ignores partial identifiers, and rejects unrelated misuse', () => {
    const rules = parseGlossaryAvoidRules(GLOSSARY_TEXT);
    const owners = new Set(rules.map((r) => r.owner));
    expect(owners.size).toBe(17);

    const matcher = createGlossaryMatcher(GLOSSARY_TEXT);

    // Regular plurals & multi-word phrases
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

    // Phrase-head derivation for bubble / buff disappears if removed from source glossary
    expect(matcher.findMatches('Avoid stray bubbles or floor buffs.').map((m) => m.normalized)).toEqual([
      'bubble',
      'buff',
    ]);
    const trimmedGlossary = GLOSSARY_TEXT.replace('Needs You bubble, ', '').replace('Room buff, ', '');
    const trimmedMatcher = createGlossaryMatcher(trimmedGlossary);
    expect(trimmedMatcher.findMatches('Avoid stray bubbles or floor buffs.')).toEqual([]);

    // Partial identifiers never false-match
    expect(
      matcher.findMatches(
        'Check botId, myBot, bot_home, workspace, buildOutput, filePath, userId, node_modules, resultsMap.',
      ),
    ).toEqual([]);

    // Narrow span-contained exception clears legitimate phrase while unrelated misuse in same text FAILS
    const narrowExceptions = [
      {
        id: 'ex-user-prompt',
        term: 'user',
        pattern: /\bparses the user prompt\b/g,
        contexts: ['test.ctx'],
        reason: 'Human operator prompt.',
      },
      {
        id: 'ex-pnpm-build',
        term: 'build',
        pattern: /\bpnpm build\b/g,
        contexts: ['test.ctx'],
        reason: 'Build command.',
      },
    ];
    expect(
      matcher.findMatches('Role parses the user prompt and runs pnpm build.', {
        context: 'test.ctx',
        exceptions: narrowExceptions,
      }),
    ).toEqual([]);

    const mixedHits = matcher.findMatches(
      'Role parses the user prompt then notifies another user and inspects a custom build plus `deploy bot`.',
      { context: 'test.ctx', exceptions: narrowExceptions },
    );
    expect(mixedHits.map((m) => m.match)).toEqual(['user', 'build', 'bot']);

    // Reciprocal Station <-> Prop canonical-owner polysemy disambiguation (single-source noun-phrase/copular rules)
    expect(
      matcher.findMatches(
        'The Agent occupies a Station next to the floor lamp Prop in Command Station.',
      ),
    ).toEqual([]);
    expect(
      matcher.findMatches('The floor lamp illuminates the Station containing two Slots.'),
    ).toEqual([]);
    expect(
      matcher.findMatches('The Agent seated at the Station toggles a nearby floor lamp Prop.'),
    ).toEqual([]);
    expect(
      matcher.findMatches(
        'A potted plant Prop stands next to the Command Station containing two Slots.',
      ),
    ).toEqual([]);
    expect(
      matcher.findMatches('Toggled the floor lamp Station in the corner.').map((m) => m.match),
    ).toEqual(['Station']);
    expect(
      matcher
        .findMatches('Placed a decorative potted plant Station without Agent Slots.')
        .map((m) => m.match),
    ).toEqual(['Station']);
    expect(
      matcher.findMatches('The Agent occupies a desk Prop with two Slots.').map((m) => m.match),
    ).toEqual(['Prop']);
    expect(
      matcher.findMatches('A floor lamp is a Station.').map((m) => m.match),
    ).toEqual(['Station']);
    expect(
      matcher.findMatches('A desk is a Prop.').map((m) => m.match),
    ).toEqual(['Prop']);

    // Revision 8 (Fix 1) & Revision 9: Closed affirmative Prop/Station Slot modifier whitelist & subject-negation guards
    for (const [label, okText] of [
      ['floor lamp Prop has not a single Slot', 'A floor lamp Prop has not a single Slot.'],
      ['Prop holds not even one Slot', 'A Prop holds not even one Slot.'],
      ['No Prop hosts two Slots', 'No Prop hosts two Slots.'],
      ['Neither Prop has a Slot', 'Neither Prop has a Slot.'],
      ['No Station has zero Slots', 'No Station has zero Slots.'],
      ['No Station is without Slots', 'No Station is without Slots.'],
      ['Station is not without Slots', 'A Station is not without Slots.'],
      ['Station is never without Slots', 'A Station is never without Slots.'],
      ['Prop with no Slots', 'A Prop with no Slots.'],
      ['Prop has no Slots inside Room Module', 'A floor lamp Prop has no Slots inside the Room Module.'],
      ['Prop hosts zero Slots beside Station', 'A potted plant Prop hosts zero Slots beside the Station.'],
      ['Prop without Slots next to Station with two Slots', 'A floor lamp Prop without Slots stands next to a Station with two Slots.'],
      ['Prop next to Station hosting agent Slots', 'A floor lamp Prop next to a Station that hosts agent Slots stays idle.'],
      ['Prop beside Stations hosting Slots', 'A potted plant Prop beside two Stations hosting Slots stays idle.'],
      ['Prop toggles without hosting Slots', 'A Prop toggles visual state without hosting Agent occupancy Slots.'],
      ['Prop does not host two Slots', 'A Prop does not host two Slots.'],
    ] as const) {
      expect(matcher.findMatches(okText), label).toEqual([]);
    }

    for (const [label, badText, expectedMatch, expectedOwner] of [
      ['Station with no Slots', 'A Station with no Slots.', 'Station', 'Prop'],
      ['Station has zero Agent Slots', 'A Station has zero Agent Slots.', 'Station', 'Prop'],
      ['Station hosting 0 Slots', 'Configured a corner Station hosting 0 occupancy Slots.', 'Station', 'Prop'],
      ['Station lacks Slots', 'A corner Station lacks agent Slots.', 'Station', 'Prop'],
      ['Station lacking Slots', 'Configured a corner Station is lacking Slots.', 'Station', 'Prop'],
      ['Station does not have any Slots', 'A Station does not have any Slots.', 'Station', 'Prop'],
      ['Station cannot host Slots', 'This Station cannot host Slots.', 'Station', 'Prop'],
      ['Station has not a single Slot', 'A Station has not a single Slot.', 'Station', 'Prop'],
      ['Station holds not even one Slot', 'A Station holds not even one Slot.', 'Station', 'Prop'],
      ['floor lamp Station', 'Toggled the floor lamp Station in the corner.', 'Station', 'Prop'],
      ['potted plant Station without Agent Slots', 'Placed a decorative potted plant Station without Agent Slots.', 'Station', 'Prop'],
      ['Prop hosts two Slots', 'A Prop hosts two Slots.', 'Prop', 'Station'],
      ['Prop contains Agent Slots', 'A Prop contains Agent Slots.', 'Prop', 'Station'],
      ['Prop has a Slot', 'A Prop has a Slot.', 'Prop', 'Station'],
      ['Prop with Slots', 'A Prop with Slots.', 'Prop', 'Station'],
      ['desk Prop with two Slots', 'The Agent occupies a desk Prop with two Slots.', 'Prop', 'Station'],
      ['Prop contains Slots', 'A floor lamp Prop contains Slots for active Roles.', 'Prop', 'Station'],
      ['Prop hosts agent Slots', 'A potted plant Prop hosts agent Slots.', 'Prop', 'Station'],
      ['Prop holds 2 Slots', 'This floor lamp Prop holds 2 Slots.', 'Prop', 'Station'],
      ['Prop includes occupancy Slots', 'This floor lamp Prop includes occupancy Slots.', 'Prop', 'Station'],
      ['Prop provides 2 Slots', 'A floor lamp Prop provides 2 Slots.', 'Prop', 'Station'],
    ] as const) {
      expect(
        matcher.findMatches(badText).map((m) => ({ match: m.match, owner: m.owner })),
        label,
      ).toEqual([{ match: expectedMatch, owner: expectedOwner }]);
    }

    // Verify both Vitest suites consume scripts/lib/glossary-guard.mjs without BANNED_GLOSSARY_RE
    const rolesTestSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/engine/__tests__/roles.test.ts'), 'utf8');
    const runtimeTestSrc = fs.readFileSync(path.join(REPO_ROOT, 'src/engine/__tests__/agentRuntime.test.ts'), 'utf8');
    expect(rolesTestSrc).toContain("scripts/lib/glossary-guard.mjs");
    expect(runtimeTestSrc).toContain("scripts/lib/glossary-guard.mjs");
    expect(rolesTestSrc).not.toContain('BANNED_GLOSSARY_RE');
    expect(runtimeTestSrc).not.toContain('BANNED_GLOSSARY_RE');
  });

  it('C4: validates seeded sim-ledger.jsonl and dossier/field-report templates while rejecting missing headings or malformed records', () => {
    const repoValidation = validateFactoryRepo(REPO_ROOT);
    expect(repoValidation.ok).toBe(true);
    expect(repoValidation.errors).toEqual([]);
    expect(repoValidation.summary.simLedgerEntries).toBeGreaterThanOrEqual(9);

    const ledgerLines = fs
      .readFileSync(path.join(REPO_ROOT, 'docs/factory/sim-ledger.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { id: string; issue: number; status: string; providerModel: string });
    const coveredIssues = new Set(ledgerLines.map((e) => e.issue));
    expect([2, 3, 4, 5, 18, 20, 23].every((n) => coveredIssues.has(n))).toBe(true);
    expect(ledgerLines.filter((e) => e.issue === 23 && e.status === 'rejected')).toHaveLength(2);
    expect(ledgerLines.filter((e) => e.issue === 23 && e.status === 'accepted')).toHaveLength(1);
    expect(ledgerLines.some((e) => e.status === 'superseded')).toBe(true);
    expect(validateSchemaTemplates(REPO_ROOT).errors).toEqual([]);
    expect(validateSimLedger(REPO_ROOT)).toEqual({ errors: [], entryCount: 9 });

    // Negative schema fixture: prose mention without actual heading FAILS
    withTempDir('nas-schema-fail-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const dossierPath = path.join(tmp, 'docs/factory/schemas/dossier.template.md');
      const brokenDossier = fs
        .readFileSync(dossierPath, 'utf8')
        .replace('## Turn-0 Acceptance Checklist', 'Turn-0 Acceptance Checklist (prose only, no heading)')
        .replace('"station":"qa_review"', '"station":"desk"');
      fs.writeFileSync(dossierPath, brokenDossier, 'utf8');
      const schemaRes = validateSchemaTemplates(tmp);
      expect(schemaRes.errors.some((e) => e.rule === 'schema-spec-turn0-heading')).toBe(true);
      expect(schemaRes.errors.some((e) => e.rule === 'trace-strict-station')).toBe(true);

      const ledgerPath = path.join(tmp, 'docs/factory/sim-ledger.jsonl');
      const badLedgerRow = JSON.stringify({
        id: 'SIM-0001',
        ts: 'not-a-timestamp',
        rootCauseId: 'RC-BAD',
        scope: 'docs/',
        change: 'Shipped a new bot brief.',
        rationale: 'Missing rationale check.',
        predictedEffect: 'Should fail.',
        observedOutcome: 'Failed.',
        providerModel: '',
        status: 'pending',
        extraField: true,
      });
      fs.appendFileSync(ledgerPath, `${badLedgerRow}\n`, 'utf8');
      const ledgerRes = validateSimLedger(tmp);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-duplicate-id')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-invalid-ts')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-invalid-status')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-missing-field')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'sim-ledger-unknown-field')).toBe(true);
      expect(ledgerRes.errors.some((e) => e.rule === 'glossary-avoid-leak')).toBe(true);
    });

    // Revision 10 (Fix 1): Non-empty validated JSONL fence & comment/HTML container stripping in validateSchemaTemplates
    withTempDir('nas-schema-rev10-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const dossierPath = path.join(tmp, 'docs/factory/schemas/dossier.template.md');
      const fieldReportPath = path.join(tmp, 'docs/factory/schemas/field-report.template.md');
      const originalDossier = fs.readFileSync(dossierPath, 'utf8');
      const originalFieldReport = fs.readFileSync(fieldReportPath, 'utf8');
      const jsonlFenceRe = /```jsonl\n[\s\S]*?```/;

      // Empty blank-only jsonl fence MUST FAIL
      fs.writeFileSync(dossierPath, originalDossier.replace(jsonlFenceRe, '```jsonl\n\n```'), 'utf8');
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-empty-jsonl-example')).toBe(true);

      // jsonl fence wrapped in closed HTML comment MUST FAIL
      const originalJsonlMatch = jsonlFenceRe.exec(originalDossier);
      expect(originalJsonlMatch).not.toBeNull();
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `<!--\n${originalJsonlMatch![0]}\n-->`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-trace-example-missing')).toBe(true);

      // jsonl fence after unclosed HTML comment MUST FAIL
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `<!-- unclosed\n${originalJsonlMatch![0]}`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-trace-example-missing')).toBe(true);

      // jsonl fence inside <div>...</div> MUST FAIL
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `<div>\n\n${originalJsonlMatch![0]}\n\n</div>`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-trace-example-missing')).toBe(true);

      // Heading inside <!-- --> and Claim table inside <details>...</details> inside markdown fence MUST FAIL
      fs.writeFileSync(
        dossierPath,
        originalDossier
          .replace('## Turn-0 Acceptance Checklist', '<!-- ## Turn-0 Acceptance Checklist -->')
          .replace(
            '| Claim | Evidence (`file:line` / command / crop diff) | Verdict |\n| :--- | :--- | :--- |\n| `<Turn-0 check C1..Ck>` | `<verified command output, diff span, or PNG observation>` | `PASS` \\| `REVISE` |',
            '<details>\n| Claim | Evidence (`file:line` / command / crop diff) | Verdict |\n| :--- | :--- | :--- |\n| `<Turn-0 check C1..Ck>` | `<verified command output, diff span, or PNG observation>` | `PASS` \\| `REVISE` |\n</details>',
          ),
        'utf8',
      );
      const hiddenSchemaRes = validateSchemaTemplates(tmp);
      expect(hiddenSchemaRes.errors.some((e) => e.rule === 'schema-spec-turn0-heading')).toBe(true);
      expect(hiddenSchemaRes.errors.some((e) => e.rule === 'schema-audit-claim-table-body')).toBe(true);

      // Malformed JSON and glossary leak inside dossier jsonl fence MUST FAIL
      const glossaryLeakRow = JSON.stringify({
        ts: '2026-12-03T05:00:00Z',
        issue: 28,
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        role: 'builder',
        station: 'workstation',
        summary: 'Dispatch agent swarm on legacy desk.',
      });
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `\`\`\`jsonl\n${glossaryLeakRow}\n{bad-json\n\`\`\``),
        'utf8',
      );
      const badJsonlRes = validateSchemaTemplates(tmp);
      expect(badJsonlRes.errors.some((e) => e.rule === 'glossary-avoid-leak')).toBe(true);
      expect(badJsonlRes.errors.some((e) => e.rule === 'schema-trace-example-json')).toBe(true);

      // Restore dossier and append blank-only jsonl fence in field-report.template.md -> MUST FAIL
      fs.writeFileSync(dossierPath, originalDossier, 'utf8');
      fs.writeFileSync(fieldReportPath, `${originalFieldReport}\n\`\`\`jsonl\n\n\`\`\`\n`, 'utf8');
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-empty-jsonl-example')).toBe(true);
    });

    // Revision 11: CommonMark §4.6 Type-7 custom-tag HTML blocks & §4.4 indented code blocks in schema templates
    withTempDir('nas-schema-rev11-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const dossierPath = path.join(tmp, 'docs/factory/schemas/dossier.template.md');
      const originalDossier = fs.readFileSync(dossierPath, 'utf8');
      const jsonlFenceRe = /```jsonl\n[\s\S]*?```/;
      const originalJsonlMatch = jsonlFenceRe.exec(originalDossier);
      expect(originalJsonlMatch).not.toBeNull();
      const validJsonlBlock = originalJsonlMatch![0];

      // Negative: <custom-widget> Type-7 wrapper with no blank line swallows the jsonl fence
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `<custom-widget>\n${validJsonlBlock}\n</custom-widget>`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-trace-example-missing')).toBe(true);

      // Negative: custom Type-7 tag with quoted > attributes
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(
          jsonlFenceRe,
          `<my-widget-2 data-x="a>b" data-y='c>d'>\n${validJsonlBlock}\n</my-widget-2>`,
        ),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-trace-example-missing')).toBe(true);

      // Negative: 4-space indented ```jsonl fence is treated as indented code / non-fence -> MUST FAIL
      const indentedJsonlBlock = validJsonlBlock
        .split('\n')
        .map((l) => `    ${l}`)
        .join('\n');
      fs.writeFileSync(dossierPath, originalDossier.replace(jsonlFenceRe, indentedJsonlBlock), 'utf8');
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-trace-example-missing')).toBe(true);

      // Positive: Type-7 block closed before a blank line preserves visible sibling jsonl fence
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(
          jsonlFenceRe,
          `<custom-widget>\nplaceholder\n</custom-widget>\n\n${validJsonlBlock}`,
        ),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors).toEqual([]);

      // Positive: invalid jsonl inside Type-7 is ignored and visible sibling fence after blank line PASSES
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(
          jsonlFenceRe,
          `<custom-widget>\n\`\`\`jsonl\n{"invalid":true}\n\`\`\`\n</custom-widget>\n\n${validJsonlBlock}`,
        ),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors).toEqual([]);

      // Positive: backslash-escaped \<custom-widget> (with or without blank line) does not open Type-7
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `\\<custom-widget>\n\n${validJsonlBlock}`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors).toEqual([]);
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `\\<custom-widget>\n${validJsonlBlock}`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors).toEqual([]);

      // Positive: §4.4 indented <custom-widget> / <!-- after top-level heading does not open Type-7 or HTML comment
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `### Indented Note\n\n    <custom-widget>\n${validJsonlBlock}`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors).toEqual([]);
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `### Indented Note\n\n    <!--\n${validJsonlBlock}`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors).toEqual([]);

      // Revision 12: Raw-line-first block opener classification around <!--note--> and <custom-widget><!--note-->
      // Positive: <custom-widget><!--note--> does NOT match TYPE7 on rawLine, so next-line jsonl fence remains visible
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `<custom-widget><!--note-->\n${validJsonlBlock}`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors).toEqual([]);

      // Positive: <!--note--><custom-widget> consumes only the Type-2 comment line, leaving next-line jsonl fence visible
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `<!--note--><custom-widget>\n${validJsonlBlock}`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors).toEqual([]);

      // Negative: <custom-widget><!-- unclosed masks following lines until EOF
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `<custom-widget><!-- unclosed\n${validJsonlBlock}`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-trace-example-missing')).toBe(true);

      // Negative: same-line <!--note-->```jsonl is swallowed by the Type-2 HTML block line
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `<!--note-->${validJsonlBlock}`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-trace-example-missing')).toBe(true);

      // Negative: multi-line Type-2 closing line <!-- start\nend -->```jsonl consumes the entire closing line
      fs.writeFileSync(
        dossierPath,
        originalDossier.replace(jsonlFenceRe, `<!-- start\nend -->${validJsonlBlock}`),
        'utf8',
      );
      expect(validateSchemaTemplates(tmp).errors.some((e) => e.rule === 'schema-trace-example-missing')).toBe(true);
    });

    // Revision 10 (Fix 2): Zero-skip recursive glossary enforcement across all SIM ledger fields (including scope, evidence, custom/nested keys)
    withTempDir('nas-sim-rev10-', (tmp) => {
      copyFactoryFixtureRepo(tmp);
      const ledgerPath = path.join(tmp, 'docs/factory/sim-ledger.jsonl');
      const originalRows = fs.readFileSync(ledgerPath, 'utf8').trimEnd().split('\n');
      const row1Obj = JSON.parse(originalRows[0]) as Record<string, unknown>;

      // Canonical scope rewrite PASSES cleanly
      const canonicalRows = [
        JSON.stringify({ ...row1Obj, scope: 'docs/factory/core/protocol.md, Software Factory Role handoff' }),
        ...originalRows.slice(1),
      ];
      fs.writeFileSync(ledgerPath, `${canonicalRows.join('\n')}\n`, 'utf8');
      expect(validateSimLedger(tmp)).toEqual({ errors: [], entryCount: 9 });

      // Row 1 scope = 'agent swarm' MUST FAIL glossary-avoid-leak on field 'scope'
      const badScopeRows = [
        JSON.stringify({ ...row1Obj, scope: 'agent swarm' }),
        ...originalRows.slice(1),
      ];
      fs.writeFileSync(ledgerPath, `${badScopeRows.join('\n')}\n`, 'utf8');
      const scopeLeakRes = validateSimLedger(tmp);
      expect(
        scopeLeakRes.errors.some(
          (e) => e.line === 1 && e.field === 'scope' && e.rule === 'glossary-avoid-leak',
        ),
      ).toBe(true);

      // Custom/extra string field, nested array element, nested key, and evidence field MUST FAIL glossary-avoid-leak
      const nestedLeakRows = [
        JSON.stringify({
          ...row1Obj,
          evidence: 'bot pipeline log',
          notes: 'agent swarm',
          meta: { tags: ['chat room'], 'bot-tag': 'clean' },
        }),
        ...originalRows.slice(1),
      ];
      fs.writeFileSync(ledgerPath, `${nestedLeakRows.join('\n')}\n`, 'utf8');
      const nestedLeakRes = validateSimLedger(tmp);
      for (const field of ['evidence', 'notes', 'meta.tags[0]', 'meta.bot-tag (key)']) {
        expect(
          nestedLeakRes.errors.some(
            (e) => e.line === 1 && e.field === field && e.rule === 'glossary-avoid-leak',
          ),
          `Expected glossary-avoid-leak on SIM ledger field "${field}"`,
        ).toBe(true);
      }

      // Empty (0-byte) and blank-line-only sim-ledger.jsonl MUST FAIL
      fs.writeFileSync(ledgerPath, '', 'utf8');
      expect(validateSimLedger(tmp).errors.some((e) => e.rule === 'sim-ledger-empty')).toBe(true);

      fs.writeFileSync(ledgerPath, '\n', 'utf8');
      const blankOnlyRes = validateSimLedger(tmp);
      expect(blankOnlyRes.errors.some((e) => e.rule === 'sim-ledger-blank-line')).toBe(true);
      expect(blankOnlyRes.errors.some((e) => e.rule === 'sim-ledger-empty')).toBe(true);
    });
  });

  it('C5: verifies strict 8-row PR Visual Evidence tables, conservative render-path classification, Hard Rule 9 Exemptions, and conservative teardown branch classification', () => {
    const fullHead = '0123456789abcdef0123456789abcdef01234567';
    const shortHead = fullHead.slice(0, 7);

    const buildCanonicalEvidenceTable = (
      prNumber: number,
      headingSha: string,
      urlSha: string = headingSha,
      opts: { desktopCount?: number; mobileCount?: number; diffText?: string } = {},
    ) => {
      const desktopCount = opts.desktopCount ?? 4;
      const mobileCount = opts.mobileCount ?? 4;
      const diffText = opts.diffText ?? '`0.00%`';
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
        '| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |',
        '| :--- | :--- | :---: | :---: | :---: |',
        ...rows,
      ].join('\n');
    };

    // Valid 8-row canonical evidence passes with 7-hex and 40-hex SHAs
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead),
      }).ok,
    ).toBe(true);

    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/engine/themes.ts' }],
        body: buildCanonicalEvidenceTable(29, fullHead),
      }).ok,
    ).toBe(true);

    // Stale heading SHA fails
    const staleRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: buildCanonicalEvidenceTable(29, 'deadbee'),
    });
    expect(staleRes.ok).toBe(false);
    expect(staleRes.errors.some((e) => e.rule === 'pr-stale-visual-evidence')).toBe(true);

    // Audit counterexample: missing After / Pixel Diff % columns & bogus src FAILS
    const missingColsBody = [
      `### Visual Evidence (\`origin/main\` @ \`e5ce8ec\` -> \`HEAD\` @ \`${shortHead}\`)`,
      '',
      '| Scene | Viewport | Before |',
      '|---|---|---|',
      '| bad | 1440x900 | <img src="bogus"> |',
    ].join('\n');
    const missingColsRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: missingColsBody,
    });
    expect(missingColsRes.ok).toBe(false);
    expect(missingColsRes.errors.some((e) => e.rule === 'pr-invalid-visual-evidence-columns')).toBe(true);

    // Bogus / foreign-PR URL FAILS
    const bogusUrlBody = buildCanonicalEvidenceTable(29, shortHead).replace(
      `https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-29/${shortHead}/after/stage-daylight-desktop.png`,
      'bogus',
    );
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: bogusUrlBody,
      }).errors.some((e) => e.rule === 'pr-invalid-visual-evidence-url'),
    ).toBe(true);

    const foreignPrBody = buildCanonicalEvidenceTable(999, shortHead);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: foreignPrBody,
      }).errors.some((e) => e.rule === 'pr-invalid-visual-evidence-url'),
    ).toBe(true);

    const foreignRepoBody = buildCanonicalEvidenceTable(29, shortHead).replaceAll(
      'https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/',
      'https://raw.githubusercontent.com/attacker/fork/',
    );
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: foreignRepoBody,
      }).errors.some((e) => e.rule === 'pr-invalid-visual-evidence-url'),
    ).toBe(true);

    // Stale SHA inside After URL while heading SHA matches FAILS
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, 'deadbee'),
      }).errors.some((e) => e.rule === 'pr-stale-visual-evidence-url'),
    ).toBe(true);

    // Non-numeric diff cell fails
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: 'TBD' }),
      }).errors.some((e) => e.rule === 'pr-invalid-visual-evidence-diff'),
    ).toBe(true);

    // Incomplete matrix (<8 rows or missing Mobile 390x844 or missing Desktop 1440x900) fails
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, shortHead, { desktopCount: 2, mobileCount: 2 }),
      }).errors.some((e) => e.rule === 'pr-incomplete-visual-evidence-coverage'),
    ).toBe(true);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, shortHead, { desktopCount: 8, mobileCount: 0 }),
      }).errors.some((e) => e.rule === 'pr-incomplete-visual-evidence-coverage'),
    ).toBe(true);
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, shortHead, { desktopCount: 0, mobileCount: 8 }),
      }).errors.some((e) => e.rule === 'pr-incomplete-visual-evidence-coverage'),
    ).toBe(true);

    // Positive custom --viewport matrix (8 canonical rows + targeted & suffixed custom shots) PASSES
    const customBaseRaw = `https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-29/${shortHead}`;
    const customViewportBody = [
      buildCanonicalEvidenceTable(29, shortHead),
      `| \`duo-portrait\` | Mobile (980x844, vv 390x844) | <img src="${customBaseRaw}/before/duo-portrait.png" width="280" /> | <img src="${customBaseRaw}/after/duo-portrait.png" width="280" /> | \`15.25%\` |`,
      `| \`stage-daylight\` | Desktop (1024x664) | <img src="${customBaseRaw}/before/stage-daylight-compact.png" width="280" /> | <img src="${customBaseRaw}/after/stage-daylight-compact.png" width="280" /> | \`1.20%\` |`,
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: customViewportBody,
      }).ok,
    ).toBe(true);

    // Audit Revision 2 counterexample (a): 8 duplicate same-scene rows pointing to not-a-real-scene.png FAILS
    const dupSameSceneRows = [
      ...Array.from({ length: 4 }, () => `| \`same-scene\` | Desktop (1440x900) | <img src="${customBaseRaw}/before/not-a-real-scene.png" width="320" /> | <img src="${customBaseRaw}/after/not-a-real-scene.png" width="320" /> | \`0.00%\` |`),
      ...Array.from({ length: 4 }, () => `| \`same-scene\` | Mobile (390x844) | <img src="${customBaseRaw}/before/not-a-real-scene.png" width="160" /> | <img src="${customBaseRaw}/after/not-a-real-scene.png" width="160" /> | \`0.00%\` |`),
    ];
    const dupSameSceneBody = [
      `### Visual Evidence (\`origin/main\` @ \`e5ce8ec\` -> \`HEAD\` @ \`${shortHead}\`)`,
      '',
      '| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |',
      '| :--- | :--- | :---: | :---: | :---: |',
      ...dupSameSceneRows,
    ].join('\n');
    const dupSameSceneRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: dupSameSceneBody,
    });
    expect(dupSameSceneRes.ok).toBe(false);
    expect(dupSameSceneRes.errors.some((e) => e.rule === 'pr-duplicate-visual-evidence-row')).toBe(true);
    expect(dupSameSceneRes.errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename')).toBe(true);
    expect(dupSameSceneRes.errors.some((e) => e.rule === 'pr-missing-canonical-evidence-scenes')).toBe(true);

    // Audit Revision 2 counterexample (b): Scene/Viewport/Before-After filename mismatches FAIL
    const mismatchedSceneFilename = buildCanonicalEvidenceTable(29, shortHead).replaceAll(
      '/stage-daylight-desktop.png',
      '/inspector-cyber-desktop.png',
    );
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: mismatchedSceneFilename,
      }).errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename'),
    ).toBe(true);

    const mismatchedViewportSuffix = buildCanonicalEvidenceTable(29, shortHead).replaceAll(
      '/role-codex-mobile.png',
      '/role-codex-desktop.png',
    );
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: mismatchedViewportSuffix,
      }).errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename'),
    ).toBe(true);

    const customCrossRoleMismatch = [
      buildCanonicalEvidenceTable(29, shortHead),
      `| \`stage-daylight\` | Desktop (1024x664) | <img src="${customBaseRaw}/before/stage-daylight-mobile.png" width="280" /> | <img src="${customBaseRaw}/after/stage-daylight-mobile.png" width="280" /> | \`1.20%\` |`,
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: customCrossRoleMismatch,
      }).errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename'),
    ).toBe(true);

    const beforeAfterFilenameMismatch = buildCanonicalEvidenceTable(29, shortHead).replace(
      '/after/stage-daylight-desktop.png',
      '/after/inspector-cyber-desktop.png',
    );
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: beforeAfterFilenameMismatch,
      }).errors.some((e) => e.rule === 'pr-mismatched-visual-evidence-filename'),
    ).toBe(true);

    // Audit Revision 2 counterexample (c): 8 unique non-canonical scenes FAIL
    const nonCanonicalScenes = ['custom-1', 'custom-2', 'custom-3', 'custom-4'];
    const nonCanonicalBody = [
      `### Visual Evidence (\`origin/main\` @ \`e5ce8ec\` -> \`HEAD\` @ \`${shortHead}\`)`,
      '',
      '| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |',
      '| :--- | :--- | :---: | :---: | :---: |',
      ...nonCanonicalScenes.flatMap((scene) => [
        `| \`${scene}\` | Desktop (1440x900) | <img src="${customBaseRaw}/before/${scene}-desktop.png" width="320" /> | <img src="${customBaseRaw}/after/${scene}-desktop.png" width="320" /> | \`0.00%\` |`,
        `| \`${scene}\` | Mobile (390x844) | <img src="${customBaseRaw}/before/${scene}-mobile.png" width="160" /> | <img src="${customBaseRaw}/after/${scene}-mobile.png" width="160" /> | \`0.00%\` |`,
      ]),
    ].join('\n');
    const nonCanonicalRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: nonCanonicalBody,
    });
    expect(nonCanonicalRes.ok).toBe(false);
    expect(nonCanonicalRes.errors.some((e) => e.rule === 'pr-missing-canonical-evidence-scenes')).toBe(true);

    // Audit Revision 2 counterexample (d): all diffs > 0.05% with no prose control declaration FAILS (even with HTML comment spoof)
    const highDiffNoControlBody = [
      '<!-- Redesign-PR Control Clause: spoofed hidden comment -->',
      buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: '`14.20%`' }),
    ].join('\n');
    const highDiffNoControlRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: highDiffNoControlBody,
    });
    expect(highDiffNoControlRes.ok).toBe(false);
    expect(highDiffNoControlRes.errors.some((e) => e.rule === 'pr-missing-visual-evidence-control')).toBe(true);

    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: '`0.06%`' }),
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    // Audit Revision 3 (Fix 2): Reject negating or unbounded high-diff control claims; accept multiline Shell-Control <= 1.00% and single <= 0.05% row
    const negatingHighDiff = [
      'Redesign-PR Control Clause: no unchanged shell or control was captured.',
      buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: '`14.20%`' }),
    ].join('\n');
    const negatingRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
      body: negatingHighDiff,
    });
    expect(negatingRes.ok).toBe(false);
    expect(negatingRes.errors.some((e) => e.rule === 'pr-missing-visual-evidence-control')).toBe(true);

    const highDiffWellFormedShellProse = [
      '> **Redesign-PR Control Clause**:',
      '- Redesigned shell: Desktop (`1440x900`) floating island layout.',
      '- Control shell: Mobile (`390x844`) remains unchanged, while nonzero diff reflects typography antialiasing shifts.',
      buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: '`14.20%`' }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: highDiffWellFormedShellProse,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    const highDiffWellFormedSceneProse = [
      '> **Control Scenes Note**: `role-codex` serves as the same-theme control scene; nonzero diff reflects header spacing updates while preserving framing and palettes unchanged.',
      buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: '`14.20%`' }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: highDiffWellFormedSceneProse,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    // Leo's positive multiline Redesign-PR Control Clause with 0.06% rows PASSES
    const multilineBoundedShellControl = [
      '**Redesign-PR Control Clause**:',
      '- Redesigned shell: Desktop (`1440x900`) full-bleed floating chrome layout.',
      '- Unchanged control shell: Mobile (`390x844`) shell remains untouched; the `0.06%` nonzero diff reflects subpixel font antialiasing only.',
      buildCanonicalEvidenceTable(29, shortHead, shortHead, { diffText: '`0.06%`' }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: multilineBoundedShellControl,
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    const sevenHighOneControlRow = buildCanonicalEvidenceTable(29, shortHead, shortHead, {
      diffText: '`14.20%`',
    }).replace('| `14.20%` |', '| `0.05%` |');
    expect(
      verifyPrEvidence({
        number: 29,
        headRefOid: fullHead,
        files: [{ path: 'src/components/stage/IsoCanvas.tsx' }],
        body: sevenHighOneControlRow,
      }).ok,
    ).toBe(true);

    // Audit Revision 3 (Fix 1): Real merged GitHub PRs #19, #21, #22, #24, #25, #26 all PASS; PR >= 22 cannot substitute PR #19's scenes for role-codex
    for (const histPr of HISTORICAL_MERGED_PRS) {
      const res = verifyPrEvidence(histPr);
      expect(res.ok, `Expected real merged PR #${histPr.number} to pass, got: ${JSON.stringify(res.errors)}`).toBe(true);
      expect(res.mode).toBe(histPr.number === 21 ? 'rule9-exemption' : 'ui-evidence-required');
    }

    const pr19Payload = HISTORICAL_MERGED_PRS.find((p) => p.number === 19)!;
    const wrongEpochRes = verifyPrEvidence({
      number: 29,
      headRefOid: fullHead,
      files: pr19Payload.files,
      body: pr19Payload.body
        .replace('`HEAD` @ `be2835f`', `\`HEAD\` @ \`${shortHead}\``)
        .replaceAll('/ui-evidence/pr-19/be2835f/', `/ui-evidence/pr-29/${shortHead}/`),
    });
    expect(wrongEpochRes.ok).toBe(false);
    expect(wrongEpochRes.errors.some((e) => e.rule === 'pr-missing-canonical-evidence-scenes')).toBe(true);
    expect(
      wrongEpochRes.errors.some(
        (e) => e.rule === 'pr-missing-canonical-evidence-scenes' && e.message.includes('role-codex'),
      ),
    ).toBe(true);

    // Audit Revision 3 (Fix 3): Strip HTML comments (including unclosed trailing <!--) and fenced code blocks before parsing PR evidence
    const pr24Payload = HISTORICAL_MERGED_PRS.find((p) => p.number === 24)!;
    const pr24HeadingIdx = pr24Payload.body.indexOf('### Visual Evidence');
    const pr24TableStartIdx = pr24Payload.body.indexOf('| Scene |', pr24HeadingIdx);
    const hiddenClosedCommentTable = [
      pr24Payload.body.slice(pr24HeadingIdx, pr24TableStartIdx),
      '<!--',
      pr24Payload.body.slice(pr24TableStartIdx),
      '-->',
    ].join('\n');
    const hiddenCommentRes = verifyPrEvidence({
      number: 24,
      headRefOid: pr24Payload.headRefOid,
      files: pr24Payload.files,
      body: hiddenClosedCommentTable,
    });
    expect(hiddenCommentRes.ok).toBe(false);
    expect(hiddenCommentRes.errors.some((e) => e.rule === 'pr-empty-visual-evidence-table')).toBe(true);

    const unclosedCommentBeforeTable = [
      pr24Payload.body.slice(pr24HeadingIdx, pr24TableStartIdx),
      '<!-- unclosed trailing comment hiding the evidence table',
      pr24Payload.body.slice(pr24TableStartIdx),
    ].join('\n');
    const unclosedTableRes = verifyPrEvidence({
      number: 24,
      headRefOid: pr24Payload.headRefOid,
      files: pr24Payload.files,
      body: unclosedCommentBeforeTable,
    });
    expect(unclosedTableRes.ok).toBe(false);
    expect(unclosedTableRes.errors.some((e) => e.rule === 'pr-empty-visual-evidence-table')).toBe(true);

    const fencedCodeBlockTable = [
      pr24Payload.body.slice(pr24HeadingIdx, pr24TableStartIdx),
      '```markdown',
      pr24Payload.body.slice(pr24TableStartIdx),
      '```',
    ].join('\n');
    const fencedRes = verifyPrEvidence({
      number: 24,
      headRefOid: pr24Payload.headRefOid,
      files: pr24Payload.files,
      body: fencedCodeBlockTable,
    });
    expect(fencedRes.ok).toBe(false);
    expect(fencedRes.errors.some((e) => e.rule === 'pr-empty-visual-evidence-table')).toBe(true);

    // Audit Revision 4 (Fix 1): CommonMark inline code spans (`<!--`, `` <!-- ``) PASS, while unmatched stray backticks (`<!--\n\n...) FAIL
    expect(
      verifyPrEvidence({
        ...pr24Payload,
        body: `Use \`<!--\` as a literal in Markdown for a fixture.\n${pr24Payload.body}`,
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    expect(
      verifyPrEvidence({
        ...pr24Payload,
        body: `Use \`\` <!-- \`\` as a literal in Markdown.\n${pr24Payload.body}`,
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    const unmatchedBacktickHideRes = verifyPrEvidence({
      ...pr24Payload,
      body: `\`<!--\n\n${pr24Payload.body}`,
    });
    expect(unmatchedBacktickHideRes.ok).toBe(false);
    expect(unmatchedBacktickHideRes.errors.some((e) => e.rule === 'pr-missing-visual-evidence')).toBe(true);

    // Audit Revision 6 (Fix 1): CommonMark §4.4 indented code blocks & §2.4 backslash escapes before HTML comment/block stripping
    for (const [label, okPrefix] of [
      ['single backslash escaped comment', '\\<!--\n\n'],
      ['4-space indented comment', '    <!--\n\n'],
      ['single backslash escaped div', '\\<div>\n\n'],
      ['4-space indented div', '    <div>\n\n'],
      ['even backslash inline code comment', '\\\\`<!--`\n\n'],
    ] as const) {
      expect(
        verifyPrEvidence({
          ...pr24Payload,
          body: `${okPrefix}${pr24Payload.body}`,
        }),
        `Expected ${label} prefix to PASS`,
      ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });
    }

    for (const [label, badPrefix] of [
      ['double backslash active comment', '\\\\<!--\n\n'],
      ['escaped backtick followed by active comment', '\\`<!--\n\n'],
      ['double backslash active unclosed div', '\\\\<div>\n\n'],
    ] as const) {
      const escapedHideRes = verifyPrEvidence({
        ...pr24Payload,
        body: `${badPrefix}${pr24Payload.body}`,
      });
      expect(escapedHideRes.ok, `Expected ${label} to FAIL`).toBe(false);
      expect(
        escapedHideRes.errors.some((e) => e.rule === 'pr-missing-visual-evidence'),
        `Expected pr-missing-visual-evidence on ${label}`,
      ).toBe(true);
    }

    // Audit Revision 4 (Fix 2): Strictly bind claimed control diff to the named control scene(s) or declared unchanged shell (never unrelated rows)
    const buildCustomDiffCanonicalTable = (
      prNum: number,
      sha7: string,
      diffByPair: Record<string, string>,
      fallbackDiff = '`14.20%`',
    ) => {
      const scenes = ['stage-daylight', 'inspector-cyber', 'space-edit-watercolor', 'role-codex'];
      const baseRaw = `https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-${prNum}/${sha7}`;
      const rows = scenes.flatMap((scene) => {
        const dDiff = diffByPair[`${scene}:desktop`] ?? fallbackDiff;
        const mDiff = diffByPair[`${scene}:mobile`] ?? fallbackDiff;
        return [
          `| \`${scene}\` | Desktop (1440x900) | <img src="${baseRaw}/before/${scene}-desktop.png" width="320" /> | <img src="${baseRaw}/after/${scene}-desktop.png" width="320" /> | ${dDiff} |`,
          `| \`${scene}\` | Mobile (390x844) | <img src="${baseRaw}/before/${scene}-mobile.png" width="160" /> | <img src="${baseRaw}/after/${scene}-mobile.png" width="160" /> | ${mDiff} |`,
        ];
      });
      return [
        `### Visual Evidence (\`origin/main\` @ \`2cc8795\` -> \`HEAD\` @ \`${sha7}\`)`,
        '',
        '| Scene | Viewport | Before (`origin/main`) | After (`HEAD`) | Pixel Diff % |',
        '| :--- | :--- | :---: | :---: | :---: |',
        ...rows,
      ].join('\n');
    };

    const pr24Short = pr24Payload.headRefOid.slice(0, 7);

    // Fix 2 Negative 1: Claims `role-codex` is 2.40% while only `stage-daylight` Desktop is 2.40% and both `role-codex` rows are 14.20%
    const misboundSceneControlBody = [
      'Control Scene Note: `role-codex` stays unchanged with a `2.40%` diff because of a targeted update preserving layout invariants.',
      buildCustomDiffCanonicalTable(24, pr24Short, { 'stage-daylight:desktop': '`2.40%`' }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: misboundSceneControlBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    // Fix 2 Negative 2: Claims Mobile is the unchanged control shell while only Desktop has 0.80% and all Mobile rows are 14.20%
    const misboundShellControlBody = [
      'Redesign-PR Control Clause: Desktop shell redesigned; unchanged Mobile is the control shell, with `0.80%` nonzero diff due to fonts and layout shift.',
      buildCustomDiffCanonicalTable(24, pr24Short, { 'stage-daylight:desktop': '`0.80%`' }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: misboundShellControlBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    // Fix 2 Negative 3: Two named control scenes (`role-codex` at 14.20%, `stage-daylight` at 2.40%) where one exceeds 2.50%
    const partialMultiSceneControlBody = [
      'Control Scene Note: `role-codex` and `stage-daylight` are same-theme control scenes (`2.40%` diff reflects shared border update while preserving layout invariants unchanged).',
      buildCustomDiffCanonicalTable(24, pr24Short, { 'stage-daylight:desktop': '`2.40%`' }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: partialMultiSceneControlBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    // Fix 2 Negative 4: Ambiguous shell prose without clear redesigned-vs-unchanged assignment FAILS even with 0.50% rows
    const ambiguousShellControlBody = [
      'Redesign-PR Control Clause: Desktop and Mobile layouts updated; `0.50%` nonzero diff reflects font rendering.',
      buildCanonicalEvidenceTable(24, pr24Short, pr24Short, { diffText: '`0.50%`' }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: ambiguousShellControlBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    // Audit Revision 5 (Fix 2): Reject swapped per-scene %, swapped slash-tuple, ambiguous multi-scene %, and unqualified mixed-diff scene
    const swappedPerSceneBody = [
      'Control Scene Note: `stage-daylight` 1.20% and `inspector-cyber` 2.40% remain stable because targeted updates preserve invariant layout.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:desktop': '`2.40%`',
        'stage-daylight:mobile': '`2.40%`',
        'inspector-cyber:desktop': '`1.20%`',
        'inspector-cyber:mobile': '`1.20%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: swappedPerSceneBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    const pr22Payload = HISTORICAL_MERGED_PRS.find((p) => p.number === 22)!;
    const swappedPr22TupleBody = pr22Payload.body.replace('(`1.90%` / `2.16%` Desktop)', '(`2.16%` / `1.90%` Desktop)');
    expect(swappedPr22TupleBody).not.toBe(pr22Payload.body);
    expect(
      verifyPrEvidence({
        ...pr22Payload,
        body: swappedPr22TupleBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    const ambiguousMultiSceneSinglePctBody = [
      'Control Scene Note: `stage-daylight` and `inspector-cyber` stay near `1.20%` because targeted updates preserve layout invariants.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:desktop': '`1.20%`',
        'stage-daylight:mobile': '`1.20%`',
        'inspector-cyber:desktop': '`1.20%`',
        'inspector-cyber:mobile': '`1.20%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: ambiguousMultiSceneSinglePctBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    const unqualifiedMixedSceneBody = [
      'Control Scene Note: `stage-daylight` stays stable at `2.40%` because targeted updates preserve layout invariants.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:desktop': '`2.40%`',
        'stage-daylight:mobile': '`14.20%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: unqualifiedMixedSceneBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    // Audit Revision 5 (Fix 3): Unambiguous single-sentence compound Shell-Control clause PASSES; mismatched cited % FAILS
    const singleSentenceShellControlBody = [
      'Redesign-PR Control Clause: Desktop shell redesigned and Mobile remains unchanged because fonts cause `0.06%` nonzero diff.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:mobile': '`0.06%`',
        'inspector-cyber:mobile': '`0.06%`',
        'space-edit-watercolor:mobile': '`0.06%`',
        'role-codex:mobile': '`0.06%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: singleSentenceShellControlBody,
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    const singleSentenceWrongPctBody = [
      'Redesign-PR Control Clause: Desktop shell redesigned and Mobile remains unchanged because fonts cause `0.06%` nonzero diff.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:mobile': '`0.80%`',
        'inspector-cyber:mobile': '`0.80%`',
        'space-edit-watercolor:mobile': '`0.80%`',
        'role-codex:mobile': '`0.80%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: singleSentenceWrongPctBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    // Audit Revision 5 (Fix 4): Strip CommonMark Type 1-7 HTML blocks, raw HTML containers across blank lines, and 4-space/tab indented pipe rows while preserving inline code literals
    const pr24LinesAfterHeading = pr24Payload.body.slice(pr24TableStartIdx).split('\n').slice(0, 10).join('\n');
    for (const [label, wrappedBody] of [
      ['<div> tight wrap', [pr24Payload.body.slice(pr24HeadingIdx, pr24TableStartIdx), '<div>', pr24LinesAfterHeading, '</div>'].join('\n')],
      ['<details> blank-line wrap', [pr24Payload.body.slice(pr24HeadingIdx, pr24TableStartIdx), '<details>', '', pr24LinesAfterHeading, '', '</details>'].join('\n')],
      ['<div hidden> blank-line wrap', [pr24Payload.body.slice(pr24HeadingIdx, pr24TableStartIdx), '<div hidden>', '', pr24LinesAfterHeading, '', '</div>'].join('\n')],
      ['unclosed <div> before table', [pr24Payload.body.slice(pr24HeadingIdx, pr24TableStartIdx), '<div>', '', pr24LinesAfterHeading].join('\n')],
      ['4-space indented pipe rows', [pr24Payload.body.slice(pr24HeadingIdx, pr24TableStartIdx), ...pr24LinesAfterHeading.split('\n').map((l) => `    ${l}`)].join('\n')],
      ['tab-indented pipe rows', [pr24Payload.body.slice(pr24HeadingIdx, pr24TableStartIdx), ...pr24LinesAfterHeading.split('\n').map((l) => `\t${l}`)].join('\n')],
    ] as const) {
      const hiddenHtmlRes = verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: wrappedBody,
      });
      expect(hiddenHtmlRes.ok, `Expected ${label} to fail`).toBe(false);
      expect(
        hiddenHtmlRes.errors.some((e) => e.rule === 'pr-empty-visual-evidence-table'),
        `Expected pr-empty-visual-evidence-table on ${label}`,
      ).toBe(true);
    }

    expect(
      verifyPrEvidence({
        ...pr24Payload,
        body: `Use inline \`<div>\` and \`<!--\` tokens in prose safely.\n\n${pr24Payload.body}`,
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    // Audit Revision 12: Raw-line-first block classification in PR bodies (<custom-widget><!--note--> vs Type-2 / Type-7)
    expect(
      verifyPrEvidence({
        ...pr24Payload,
        body: `${pr24Payload.body.slice(0, pr24HeadingIdx)}<custom-widget><!--note-->\n${pr24Payload.body.slice(pr24HeadingIdx)}`,
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    expect(
      verifyPrEvidence({
        ...pr24Payload,
        body: `${pr24Payload.body.slice(0, pr24HeadingIdx)}<!--note--><custom-widget>\n${pr24Payload.body.slice(pr24HeadingIdx)}`,
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    for (const [label, hiddenHeadingPrefix] of [
      ['same-line Type-2 comment before heading', '<!--note-->'],
      ['multi-line Type-2 closing line before heading', '<!-- start\nend -->'],
      ['unclosed Type-7 block before heading', '<custom-widget>\n'],
    ] as const) {
      const rev12FailRes = verifyPrEvidence({
        ...pr24Payload,
        body: `${pr24Payload.body.slice(0, pr24HeadingIdx)}${hiddenHeadingPrefix}${pr24Payload.body.slice(pr24HeadingIdx)}`,
      });
      expect(rev12FailRes.ok, `Expected ${label} to FAIL`).toBe(false);
      expect(
        rev12FailRes.errors.some((e) => e.rule === 'pr-missing-visual-evidence'),
        `Expected pr-missing-visual-evidence on ${label}`,
      ).toBe(true);
    }

    // Audit Revision 6 (Fix 3): Never silently drop out-of-range cited percentages (`25%` / `50%`) in Shell or Scene clauses
    const shellOutOfBoundsPctBody = [
      'Redesign-PR Control Clause: Desktop shell redesigned and Mobile remains unchanged because fonts cause `25%` nonzero diff.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:mobile': '`0.06%`',
        'inspector-cyber:mobile': '`0.06%`',
        'space-edit-watercolor:mobile': '`0.06%`',
        'role-codex:mobile': '`0.06%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: shellOutOfBoundsPctBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    const redesignedMismatchPctBody = [
      'Redesign-PR Control Clause: Desktop shell redesigned (`25%` diff), while Mobile remains unchanged because fonts cause `0.06%` nonzero diff.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:mobile': '`0.06%`',
        'inspector-cyber:mobile': '`0.06%`',
        'space-edit-watercolor:mobile': '`0.06%`',
        'role-codex:mobile': '`0.06%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: redesignedMismatchPctBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    const redesignedMatchedPctBody = [
      'Redesign-PR Control Clause: Desktop shell redesigned (`14.20%` diff), while Mobile remains unchanged because fonts cause `0.06%` nonzero diff.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:mobile': '`0.06%`',
        'inspector-cyber:mobile': '`0.06%`',
        'space-edit-watercolor:mobile': '`0.06%`',
        'role-codex:mobile': '`0.06%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: redesignedMatchedPctBody,
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    const sceneOutOfBoundsPctBody = [
      'Control Scene Note: `stage-daylight` stays stable at `50%` because targeted updates preserve invariant layout.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:desktop': '`1.20%`',
        'stage-daylight:mobile': '`1.20%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: sceneOutOfBoundsPctBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    const sceneMatchedPctBody = [
      'Control Scene Note: `stage-daylight` stays stable at `1.20%` because targeted updates preserve invariant layout.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:desktop': '`1.20%`',
        'stage-daylight:mobile': '`1.20%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: sceneMatchedPctBody,
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    // Audit Revision 6 (Fix 4): Strictly bind same-scene Desktop/Mobile percentages per sub-segment & reject ambiguity
    const swappedSingleSceneDesktopMobileBody = [
      'Control Scene Note: `stage-daylight` Desktop `0.80%` and Mobile `1.20%` remain stable because targeted updates preserve invariant layout.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:desktop': '`1.20%`',
        'stage-daylight:mobile': '`0.80%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: swappedSingleSceneDesktopMobileBody,
      }).errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
    ).toBe(true);

    const matchingSingleSceneDesktopMobileBody = [
      'Control Scene Note: `stage-daylight` Desktop `1.20%` and Mobile `0.80%` remain stable because targeted updates preserve invariant layout.',
      buildCustomDiffCanonicalTable(24, pr24Short, {
        'stage-daylight:desktop': '`1.20%`',
        'stage-daylight:mobile': '`0.80%`',
      }),
    ].join('\n');
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: matchingSingleSceneDesktopMobileBody,
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    for (const [label, ambiguousClause] of [
      ['adjacent Desktop Mobile tokens', 'Control Scene Note: `stage-daylight` Desktop Mobile `0.80%` remains stable because targeted updates preserve invariant layout.'],
      ['joint Desktop and Mobile phrase', 'Control Scene Note: `stage-daylight` Desktop and Mobile `0.80%` remain stable because targeted updates preserve invariant layout.'],
      ['joint Desktop/Mobile slash phrase', 'Control Scene Note: `stage-daylight` Desktop/Mobile `0.80%` remains stable because targeted updates preserve invariant layout.'],
      ['unqualified mixed scene rows', 'Control Scene Note: `stage-daylight` stays stable at `0.80%` because targeted updates preserve invariant layout.'],
    ] as const) {
      const ambiguousRes = verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: [
          ambiguousClause,
          buildCustomDiffCanonicalTable(24, pr24Short, {
            'stage-daylight:desktop': '`1.20%`',
            'stage-daylight:mobile': '`0.80%`',
          }),
        ].join('\n'),
      });
      expect(ambiguousRes.ok, `Expected ${label} to FAIL`).toBe(false);
      expect(
        ambiguousRes.errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
        `Expected pr-missing-visual-evidence-control on ${label}`,
      ).toBe(true);
    }

    const pr25Payload = HISTORICAL_MERGED_PRS.find((p) => p.number === 25)!;
    const pr25NonzeroBody = pr25Payload.body.replace(
      '| `role-codex` | Desktop (1440x900) | <img src="https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/role-codex-desktop.png" alt="Before role-codex desktop" width="320" /> | <img src="https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/role-codex-desktop.png" alt="After role-codex desktop" width="320" /> | `0.00%` |',
      '| `role-codex` | Desktop (1440x900) | <img src="https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/before/role-codex-desktop.png" alt="Before role-codex desktop" width="320" /> | <img src="https://raw.githubusercontent.com/lance-r17/neuet-agent-studio/ui-evidence/pr-25/5b51c76/after/role-codex-desktop.png" alt="After role-codex desktop" width="320" /> | `0.06%` |',
    ).replace('**Desktop `0.00%`**', '**Desktop `0.06%`**');
    expect(verifyPrEvidence({ ...pr25Payload, body: pr25NonzeroBody })).toMatchObject({
      ok: true,
      mode: 'ui-evidence-required',
    });
    const pr25SwappedBody = pr25NonzeroBody.replace(
      '**Desktop `1.44%` / Mobile `1.07%`**',
      '**Desktop `1.07%` / Mobile `1.44%`**',
    );
    expect(pr25SwappedBody).not.toBe(pr25NonzeroBody);
    expect(
      verifyPrEvidence({ ...pr25Payload, body: pr25SwappedBody }).errors.some(
        (e) => e.rule === 'pr-missing-visual-evidence-control',
      ),
    ).toBe(true);

    // Audit Revision 7 (Fix 1) & Revision 8 (Fix 2): Unified %-token boundary + conservation validation
    for (const [label, badPctToken] of [
      ['leading dot .80%', '.80%'],
      ['curly-quoted leading dot “.80%”', '“.80%”'],
      ['equality leading dot diff=.80%', 'diff=.80%'],
      ['scientific notation 1e2%', '1e2%'],
      ['negative exponent 1e-2%', '1e-2%'],
      ['signed negative -0.06%', '-0.06%'],
      ['equality negative diff=-0.06%', 'diff=-0.06%'],
      ['curly-quoted negative “-0.06%”', '“-0.06%”'],
      ['signed positive +0.80%', '+0.80%'],
      ['leading letters abc1.20%', 'abc1.20%'],
      ['comma decimal 1,20%', '1,20%'],
      ['underscore digit 1_00%', '1_00%'],
      ['hex literal 0x1%', '0x1%'],
      ['NaN%', 'NaN%'],
      ['Infinity%', 'Infinity%'],
      ['tilde ~0.06%', '~0.06%'],
      ['trailing letters 1.20%abc', '1.20%abc'],
      ['trailing digit 1.20%5', '1.20%5'],
      ['bare %', '%'],
      ['curly-quoted bare “%”', '“%”'],
      ['equality bare diff=%', 'diff=%'],
      ['over-100 105%', '105%'],
    ] as const) {
      const malformedSceneRes = verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: [
          `Control Scene Note: \`stage-daylight\` Desktop \`1.20%\` and Mobile ${badPctToken} remain stable because targeted updates preserve invariant layout.`,
          buildCustomDiffCanonicalTable(24, pr24Short, {
            'stage-daylight:desktop': '`1.20%`',
            'stage-daylight:mobile': '`1.20%`',
          }),
        ].join('\n'),
      });
      expect(malformedSceneRes.ok, `Expected scene-control ${label} to FAIL`).toBe(false);
      expect(
        malformedSceneRes.errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
        `Expected pr-missing-visual-evidence-control on scene-control ${label}`,
      ).toBe(true);
    }

    for (const [label, badShellPct] of [
      ['leading dot .80%', '.80%'],
      ['curly-quoted leading dot “.80%”', '“.80%”'],
      ['equality leading dot diff=.80%', 'diff=.80%'],
      ['scientific notation 1e2%', '1e2%'],
      ['signed negative -0.06%', '-0.06%'],
      ['equality negative diff=-0.06%', 'diff=-0.06%'],
      ['curly-quoted negative “-0.06%”', '“-0.06%”'],
      ['leading letters abc1.20%', 'abc1.20%'],
      ['tilde ~0.06%', '~0.06%'],
      ['underscore digit 1_00%', '1_00%'],
      ['trailing letters 1.20%abc', '1.20%abc'],
      ['trailing digit 1.20%5', '1.20%5'],
      ['curly-quoted bare “%”', '“%”'],
      ['equality bare diff=%', 'diff=%'],
    ] as const) {
      const malformedShellRes = verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: [
          `Redesign-PR Control Clause: Desktop shell redesigned and Mobile remains unchanged because fonts cause ${badShellPct} nonzero diff.`,
          buildCustomDiffCanonicalTable(24, pr24Short, {
            'stage-daylight:mobile': '`0.06%`',
            'inspector-cyber:mobile': '`0.06%`',
            'space-edit-watercolor:mobile': '`0.06%`',
            'role-codex:mobile': '`0.06%`',
          }),
        ].join('\n'),
      });
      expect(malformedShellRes.ok, `Expected shell-control ${label} to FAIL`).toBe(false);
      expect(
        malformedShellRes.errors.some((e) => e.rule === 'pr-missing-visual-evidence-control'),
        `Expected pr-missing-visual-evidence-control on shell-control ${label}`,
      ).toBe(true);
    }

    // Positive wrapper variants (curly quotes, diff= equality prefix, markdown underscore italic) PASS in Scene-Control and Shell-Control
    for (const [label, desktopToken, mobileToken] of [
      ['curly quotes', '“1.20%”', '“0.80%”'],
      ['diff= equality', 'diff=1.20%', 'diff=0.80%'],
      ['italic underscore', '_1.20%_', '_0.80%_'],
    ] as const) {
      expect(
        verifyPrEvidence({
          number: 24,
          headRefOid: pr24Payload.headRefOid,
          files: pr24Payload.files,
          body: [
            `Control Scene Note: \`stage-daylight\` Desktop ${desktopToken} and Mobile ${mobileToken} remain stable because targeted updates preserve invariant layout.`,
            buildCustomDiffCanonicalTable(24, pr24Short, {
              'stage-daylight:desktop': '`1.20%`',
              'stage-daylight:mobile': '`0.80%`',
            }),
          ].join('\n'),
        }),
        `Expected scene-control wrapper ${label} to PASS`,
      ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });
    }

    for (const [label, shellPctToken] of [
      ['curly quotes', '“0.06%”'],
      ['diff= equality', 'diff=0.06%'],
    ] as const) {
      expect(
        verifyPrEvidence({
          number: 24,
          headRefOid: pr24Payload.headRefOid,
          files: pr24Payload.files,
          body: [
            `Redesign-PR Control Clause: Desktop shell redesigned and Mobile remains unchanged because fonts cause ${shellPctToken} nonzero diff.`,
            buildCustomDiffCanonicalTable(24, pr24Short, {
              'stage-daylight:mobile': '`0.06%`',
              'inspector-cyber:mobile': '`0.06%`',
              'space-edit-watercolor:mobile': '`0.06%`',
              'role-codex:mobile': '`0.06%`',
            }),
          ].join('\n'),
        }),
        `Expected shell-control wrapper ${label} to PASS`,
      ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });
    }

    // Positive matching control scene + safe percent-encoded URL in control prose PASSES
    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: [
          'Control Scene Note: `stage-daylight` Desktop `1.20%` and Mobile `1.20%` remain stable because targeted updates preserve invariant layout.',
          buildCustomDiffCanonicalTable(24, pr24Short, {
            'stage-daylight:desktop': '`1.20%`',
            'stage-daylight:mobile': '`1.20%`',
          }),
        ].join('\n'),
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    expect(
      verifyPrEvidence({
        number: 24,
        headRefOid: pr24Payload.headRefOid,
        files: pr24Payload.files,
        body: [
          'Control Scene Note: `stage-daylight` Desktop `1.20%` and Mobile `1.20%` remain stable (see https://example.com/diff%20report) because targeted updates preserve invariant layout.',
          buildCustomDiffCanonicalTable(24, pr24Short, {
            'stage-daylight:desktop': '`1.20%`',
            'stage-daylight:mobile': '`1.20%`',
          }),
        ].join('\n'),
      }),
    ).toMatchObject({ ok: true, mode: 'ui-evidence-required' });

    // Zero-render-delta PR with Hard Rule 9 Exemption PASSES; unclosed <!-- or <div> or any non-test src/** / public/** / vite.config.* FAILS exemption
    const exemptBody = [
      '## Hard Rule 9 Visual-Evidence Exemption',
      'Zero DOM, CSS, SVG, or visible render changes (`scripts/` and `docs/` only).',
    ].join('\n');
    const commentedExemptRes = verifyPrEvidence({
      number: 30,
      headRefOid: fullHead,
      files: [{ path: 'scripts/check-factory.mjs' }],
      body: `<!-- unclosed comment before exemption\n${exemptBody}`,
    });
    expect(commentedExemptRes.ok).toBe(false);
    expect(commentedExemptRes.errors.some((e) => e.rule === 'pr-missing-rule9-exemption')).toBe(true);

    const divWrappedExemptRes = verifyPrEvidence({
      number: 30,
      headRefOid: fullHead,
      files: [{ path: 'scripts/check-factory.mjs' }],
      body: `<div>\n\n${exemptBody}`,
    });
    expect(divWrappedExemptRes.ok).toBe(false);
    expect(divWrappedExemptRes.errors.some((e) => e.rule === 'pr-missing-rule9-exemption')).toBe(true);
    expect(
      verifyPrEvidence({
        number: 30,
        headRefOid: fullHead,
        files: [
          { path: 'scripts/check-factory.mjs' },
          { path: 'src/engine/__tests__/factoryHarness.test.ts' },
          { path: 'src/engine/__tests__/roles.test.ts' },
          { path: 'src/engine/__tests__/agentRuntime.test.ts' },
          { path: 'docs/factory/README.md' },
          { path: '.github/workflows/deploy-pages.yml' },
          { path: 'package.json' },
          { path: 'tsconfig.json' },
          { path: 'AGENTS.md' },
        ],
        body: exemptBody,
      }),
    ).toMatchObject({ ok: true, mode: 'rule9-exemption', renderFiles: [] });

    for (const renderPath of [
      'src/assets/portrait.svg',
      'src/new-dir/View.tsx',
      'src/engine/themes.ts',
      'public/foo.png',
      'vite.config.ts',
    ]) {
      const rejected = verifyPrEvidence({
        number: 30,
        headRefOid: fullHead,
        files: [{ path: renderPath }],
        body: exemptBody,
      });
      expect(rejected.ok, `Expected ${renderPath} to reject Hard Rule 9 exemption`).toBe(false);
      expect(rejected.mode).toBe('ui-evidence-required');
      expect(rejected.renderFiles).toEqual([renderPath]);
    }

    // Conservative branch teardown classification
    const teardown = classifyLocalBranchesForTeardown({
      checkedOutBranches: ['main', 'chore/issue-28-factory-harness-evolution'],
      localBranches: [
        { name: 'main', tip: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', isAncestorOfMain: true },
        { name: 'feat/issue-4-done', tip: '1111111111111111111111111111111111111111', isAncestorOfMain: false },
        { name: 'lance-r17/issue-12-backfill', tip: '459600589265d2b364e829d710a7eab38a3fdb4d', isAncestorOfMain: true },
        { name: 'feat/open-pr', tip: '2222222222222222222222222222222222222222', isAncestorOfMain: false },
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
      const botsDir = path.join(tmpHome, '.orca/bots');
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
});

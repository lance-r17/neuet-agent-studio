# Field Report #0007 — Issue #3: 5 Role-Locked Loadouts, MCP Module Whitelists & Role Codex

- **Date**: 2026-12-02
- **Issue / PR**: `#3` / `PR #22` (squash merge `3cca79f`)
- **Participating Squad**: `Ara (Orchestrator)`, `Miro (Strategist · antigravity temporary fallback)`, `Zoe (Creator)`, `Kai (Builder)`, `Leo (Auditor · antigravity owner-approved fallback, Item #14)`
- **Cycle Metrics**: `1` surgical glossary `REVISE` → `PASS` loop · `2` human Approval Gates (Gate 1 Spec Gate: v3 roster + Roles Codex; Gate 2 Merge approved) · **`0` manual approval prompts** across Zoe Phase 1 + Kai Phase 2 + Audit Revision 1

## 1. What Worked Well

- **Zero manual approval prompts across an entire 2-Role flagship feature (`0` prompts total)**: Both *Zoe*'s Phase 1 additive visual kit (`10` files, `a1ff6c5`) and *Kai*'s Phase 2 migration (`30` files, `d203d0e`) + Audit Revision 1 (`2` files, `f06d4a4`) ran with **`0` manual approval escalations**, confirming that Hard Rule 6 (`trustedWorkspaces`) + Hard Rule 10 (retained-session reuse) now deliver frictionless end-to-end execution.
- **Additive Phase 1 (Zoe) → Breaking Migration Phase 2 (Kai) prevented all rework and merge conflicts**: *Zoe* landed 5 domain unions, 21 new icons (`89 → 110`) + 4 exhaustive maps, `RoleLoadoutAttachments`, `RoleDeskDeployment`, `LoadoutPrimitives`, and unit tests with zero running-UI delta; *Kai* adopted the branch via Hard Rule 7 (`git reset --hard origin/feat/issue-3-role-locked-loadouts`), implemented pure `src/engine/roles.ts`, retired the 30 legacy icons (`110 → 80`), wired Desktop + Mobile through the shared `InspectorPanelContent` & `RoleCodexContent` seams, and passed all gates cleanly.
- **High-leverage Gate 1 prevented spec drift before a single line of code was written**: *Miro* surfaced two real conflicts between `role-loadout-blueprints-v3.html`, `ADR-0003`, and legacy Roguelike UI (`Miro`/`Leo` default Roles vs. factory traces; converting Synergy Dex into read-only `RoleCodexContent` to preserve `dock-dex` / `?tab=dex` geometry), locking all 4 scope questions upfront.
- **Independent Audit caught a subtle `GLOSSARY.md` leak & verified Revision 1 down to the pixel**: *Leo*'s two-axis review + multimodal inspection of all 14 `ui-evidence/pr-22` PNGs caught the banned word `"aura"` in Orchestrator's `mcp_memory` copy (`src/engine/roles.ts:161`), drove an expanded `BANNED_GLOSSARY_RE` guard (`aura|buff|totem|plugin|inventory|zone`) in `roles.test.ts`, and verified via consecutive-After pixel diff (`d203d0e` vs `7bcf55c`) that **only** `role-codex-desktop.png` moved (`780 px` on the updated text line).
- **Hard Rule 11 pairwise `boundingBox()` held clean on pass 1**: Rendering the Slot 2/3 drawers and wrapping lock reasons strictly in-flow inside `FloatingInspectorDock` and `SnapSheet` (zero hover-only tooltips/popovers) passed `assertZeroDesktopSurfaceOverlap` at `1440×900` and `1024×664` plus Mobile `390×844` checks with zero layout revisions.

## 2. Coordination & Runtime Friction Observed

- **Symptom**: Partial `BANNED_GLOSSARY_RE` in initial `roles.test.ts` missed `"aura"` (a banned **Execution Field** synonym in `GLOSSARY.md:57`), triggering Audit Revision 1.
  **Root Cause**: Hand-picked subset regex instead of deriving/covering all unambiguous `_Avoid_` terms from `GLOSSARY.md`. Fixed in `f06d4a4` (`aura|buff|totem|plugin|inventory|zone`) and worth reusing as a shared helper when future catalogs land in Issues `#4`–`#5`.
- **Symptom**: `CharacterHead.tsx` `cyber` theme headwear (`C.visor` on `remi`/`leo`, `C.headphones` on `ara`/`miro`/`remi`/`ace`/`luna`) co-layers lightly behind head-worn `McpWornLayer` (`mcp_comms`, `mcp_search`, `mcp_redteam`) at close zoom.
  **Root Cause**: Intentional Portrait/Palette Invariant kept `CharacterHead.tsx` untouched. Optional future follow-up: pass `suppressThemeHeadwear?: boolean` to `CharacterHead` on stage sprites (without altering 2D `FrontPortraitSvg` portraits).
- **Symptom**: Three minor non-blocking UI polish items spotted during Leo's visual PNG review: (1) equipped slot names truncate with ellipsis without a `title` attribute on `LoadoutSlotTile`, (2) `"SLOT 1 LOCKED · TAP 2 OR 3"` wraps a lone `"3"` at `1440px`, (3) fixed Role pill hues across themes (intentional Role identity; noted for Creator awareness).
  **Root Cause**: Compact 3-column slot geometry inside the 280px Inspector island; non-blocking and easy to tidy opportunistically alongside Issue `#4`/`#5` Inspector updates.
- **Symptom**: `mobileShellPhase2.test.tsx`'s `collectDuplicateHtmlIds` regex `/\bid="([^"]+)"/g` false-matched `data-role-id="..."` attributes because `-` is a JS word boundary.
  **Root Cause**: Regex lacked a leading whitespace lookbehind; fixed cleanly in PR `#22` (`/(?<=\s)id="([^"]+)"/g`).

## 3. Backfill Actions into Neuet Agent Studio

- **Bot `MEMORY.md` Updates**:
  - `Ara (Orchestrator)`: When a multi-Role feature combines additive visual primitives with a breaking domain migration, sequence Zoe Phase 1 (purely additive, zero running-UI delta) before Kai Phase 2 (Hard Rule 7 adoption + legacy deletion) — yielded 0 merge conflicts and 0 approval prompts across Issue `#3`.
  - `Miro (Strategist)`: Always cross-check `docs/reference/` mockups against `GLOSSARY.md` `_Avoid_` lists (including translated terms like `光环` → avoid `"aura"`!) when authoring copy specs so Builders never inherit a glossary collision.
  - `Zoe (Creator)`: Additive Phase 1 kits (`types` unions + new icons/maps + standalone SVG attachment/primitive modules + tests) compile green with `knip` 0 and keep `CharacterHead`/`FrontPortraitSvg` untouched; add `title={name}` on compact truncated slot tiles for full-name hover/a11y clarity.
  - `Kai (Builder)`: Include every unambiguous `GLOSSARY.md` `_Avoid_` term (`aura|buff|totem|plugin|inventory|zone|artifact|bot|bubble|brief|perk|relic|gear|popup`) in catalog copy-hygiene tests from day one, and use `/(?<=\s)id="([^"]+)"/g` (never `/\bid=/`) when scanning serialized HTML so `data-*-id` attributes never false-match.
  - `Leo (Auditor)`: Saving initial-audit After PNGs locally enables exact consecutive-After `pixelmatch` bounding-box diffs during Revision re-audits, proving surgical copy/layout fixes touched only the intended pixels.
- **Product Roadmap Backfill** *(check all applied)*:
  - [x] Posted Gate 1 Q1 roster-Role alignment note (`Miro`/`Leo` v3 defaults vs. `ADR-0003` factory trace roles) on **Issue `#5`** so `MockScenarioAdapter` handles factory replay via per-trace-event roles or a dedicated Factory **Squad** preset
  - [x] Appended sprint trace to `docs/factory/traces/issue-3.jsonl` for Issue `#5` / `<IsoCanvas>` replay
  - [ ] No new `factory-backfill` issue needed (Single-Flight Queue is clear for **Issue #4**)

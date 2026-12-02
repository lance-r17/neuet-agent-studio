import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AGENT_ORDER,
  LOADOUT_ITEMS,
  MODULE_CATALOG,
  PROP_METADATA,
  ROLE_CLASSES,
  SYNERGY_RECIPES,
  TEAMS,
} from '../../../engine/catalog';
import { SKIN_MAP, SKIN_SHADE_MAP } from '../../../engine/characters';
import {
  ALL_VECTOR_ICON_IDS,
  GEAR_ITEM_ICON_MAP,
  isVectorIconId,
  LOADOUT_ITEM_ICON_MAP,
  MCP_MODULE_ICON_MAP,
  PRIMARY_ITEM_ICON_MAP,
  PRIMARY_TERMINAL_ICON_MAP,
  PROP_ICON_MAP,
  PROTOCOL_ICON_MAP,
  RELIC_ITEM_ICON_MAP,
  ROLE_CLASS_ICON_MAP,
  ROLE_ICON_MAP,
  ROOM_ICON_MAP,
  SYNERGY_ICON_MAP,
  TEAM_ICON_MAP,
  THEME_ICON_MAP,
  type ToastIcon,
  type VectorIconId,
} from '../../../engine/icons';
import { THEMES } from '../../../engine/themes';
import type {
  McpModuleId,
  PrimaryTerminalId,
  ProtocolId,
  RoleId,
  ThemeId,
} from '../../../engine/types';
import { createWorkspaceStore, WorkspaceProvider } from '../../../store/workspaceStore';
import { FrontPortraitSvg, PORTRAIT_RING_BG } from '../FrontPortraitSvg';
import { VectorIconSvg } from '../VectorIconSvg';

const ALL_THEMES: ThemeId[] = ['daylight', 'cyber', 'watercolor'];

const ALL_ROLES: RoleId[] = ['orchestrator', 'builder', 'strategist', 'creator', 'auditor'];
const ALL_PRIMARY_TERMINALS: PrimaryTerminalId[] = [
  'term_dispatch',
  'term_dev',
  'term_scanner',
  'term_canvas',
  'term_probe',
];
const ALL_MCP_MODULES: McpModuleId[] = [
  'mcp_comms',
  'mcp_memory',
  'mcp_sandbox',
  'mcp_api',
  'mcp_search',
  'mcp_brand',
  'mcp_redteam',
  'mcp_stylus_bridge',
];
const ALL_PROTOCOLS: ProtocolId[] = [
  'proto_hitl',
  'proto_consensus',
  'proto_pair',
  'proto_handoff',
];

const FORBIDDEN_EMOJI_OR_SYMBOL_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\u2190\\u2192\\u21BB\\u23F0\\u25CB\\u25CF\\u2600\\u2615\\u26A0\\u26A1\\u2713\\u2715\\u2726\\uFE0F]',
  ].join('|'),
  'u',
);

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../..');

describe('Zero-Emoji Vector Icon Taxonomy (src/engine/icons.ts)', () => {
  it('exports a duplicate-free tuple covering every domain category and catalog key', () => {
    expect(ALL_VECTOR_ICON_IDS.length).toBe(110);
    expect(new Set(ALL_VECTOR_ICON_IDS).size).toBe(ALL_VECTOR_ICON_IDS.length);

    const mobileKitIcons: VectorIconId[] = [
      'ui_stage',
      'ui_dex',
      'ui_follow',
      'ui_chevron_up',
      'ui_chevron_down',
    ];
    for (const mobileIcon of mobileKitIcons) {
      expect(isVectorIconId(mobileIcon)).toBe(true);
    }

    const desktopIslandIcons: VectorIconId[] = [
      'brand_neuet_studio',
      'ui_help',
      'ui_chevron_left',
      'ui_chevron_right',
    ];
    for (const desktopIcon of desktopIslandIcons) {
      expect(isVectorIconId(desktopIcon)).toBe(true);
    }

    for (const id of ALL_VECTOR_ICON_IDS) {
      expect(isVectorIconId(id)).toBe(true);
    }
    expect(isVectorIconId('role_unknown')).toBe(false);
    expect(isVectorIconId('')).toBe(false);
    expect(isVectorIconId('unknown_glyph')).toBe(false);

    // Legacy 6 RoleClassId entries stay intact during Phase 1 alongside the 5 new RoleId emblems
    for (const roleKey of Object.keys(ROLE_CLASSES) as Array<keyof typeof ROLE_CLASSES>) {
      expect(isVectorIconId(ROLE_CLASS_ICON_MAP[roleKey])).toBe(true);
    }

    // Verify Issue #3 exhaustive maps: 5 Roles, 5 Primary Terminals, 8 MCP Modules, 4 Protocols
    expect(ALL_VECTOR_ICON_IDS.filter((id) => id.startsWith('role_'))).toHaveLength(5);
    expect(Object.keys(ROLE_ICON_MAP)).toHaveLength(5);
    expect(new Set(Object.values(ROLE_ICON_MAP)).size).toBe(5);
    for (const roleId of ALL_ROLES) {
      expect(isVectorIconId(ROLE_ICON_MAP[roleId])).toBe(true);
    }

    expect(Object.keys(PRIMARY_TERMINAL_ICON_MAP)).toHaveLength(5);
    expect(new Set(Object.values(PRIMARY_TERMINAL_ICON_MAP)).size).toBe(5);
    for (const termId of ALL_PRIMARY_TERMINALS) {
      expect(isVectorIconId(PRIMARY_TERMINAL_ICON_MAP[termId])).toBe(true);
    }

    expect(Object.keys(MCP_MODULE_ICON_MAP)).toHaveLength(8);
    expect(new Set(Object.values(MCP_MODULE_ICON_MAP)).size).toBe(8);
    for (const mcpId of ALL_MCP_MODULES) {
      expect(isVectorIconId(MCP_MODULE_ICON_MAP[mcpId])).toBe(true);
    }

    expect(Object.keys(PROTOCOL_ICON_MAP)).toHaveLength(4);
    expect(new Set(Object.values(PROTOCOL_ICON_MAP)).size).toBe(4);
    for (const protoId of ALL_PROTOCOLS) {
      expect(isVectorIconId(PROTOCOL_ICON_MAP[protoId])).toBe(true);
    }

    // Verify all 16 LoadoutItemId keys (5 primary + 5 gear + 6 relic)
    expect(Object.keys(PRIMARY_ITEM_ICON_MAP)).toHaveLength(5);
    expect(Object.keys(GEAR_ITEM_ICON_MAP)).toHaveLength(5);
    expect(Object.keys(RELIC_ITEM_ICON_MAP)).toHaveLength(6);
    for (const itemKey of Object.keys(LOADOUT_ITEMS) as Array<keyof typeof LOADOUT_ITEMS>) {
      expect(isVectorIconId(LOADOUT_ITEM_ICON_MAP[itemKey])).toBe(true);
    }

    // Verify all 9 SynergyId, 6 RoomKind, 12 PropKey, 5 TeamId, and 3 ThemeId mappings
    for (const syn of SYNERGY_RECIPES) {
      expect(isVectorIconId(SYNERGY_ICON_MAP[syn.id])).toBe(true);
    }
    for (const roomKey of Object.keys(MODULE_CATALOG) as Array<keyof typeof MODULE_CATALOG>) {
      expect(isVectorIconId(ROOM_ICON_MAP[roomKey])).toBe(true);
    }
    for (const propKey of Object.keys(PROP_METADATA) as Array<keyof typeof PROP_METADATA>) {
      expect(isVectorIconId(PROP_ICON_MAP[propKey])).toBe(true);
    }
    for (const team of TEAMS) {
      expect(isVectorIconId(TEAM_ICON_MAP[team.id])).toBe(true);
    }
    for (const themeKey of ALL_THEMES) {
      expect(isVectorIconId(THEME_ICON_MAP[themeKey])).toBe(true);
    }

    const sampleToastIcons: ToastIcon[] = [
      { kind: 'icon', icon: 'ui_sparkle' },
      { kind: 'portrait', agentId: 'miro' },
    ];
    expect(sampleToastIcons).toHaveLength(2);
  });
});

describe('VectorIconSvg Declarative Rendering & Exhaustive Coverage', () => {
  it('renders every VectorIconId in all 3 themes with distinct non-empty SVG geometry and zero fallback misses', () => {
    for (const theme of ALL_THEMES) {
      const innerBodies = new Map<string, VectorIconId>();
      const expectedInk = THEMES[theme].ink;

      for (const iconId of ALL_VECTOR_ICON_IDS) {
        const html = renderToStaticMarkup(
          <VectorIconSvg icon={iconId} theme={theme} size={20} />,
        );

        expect(html).toContain('<svg');
        expect(html).toContain('viewBox="0 0 32 32"');
        expect(html).toContain('width="20"');
        expect(html).toContain('height="20"');
        expect(html).toContain(`data-vector-icon="${iconId}"`);
        expect(html).toContain(`data-theme="${theme}"`);
        expect(html).toContain('aria-hidden="true"');
        expect(html).toContain(expectedInk);
        expect(html).toMatch(/<(path|rect|circle|polygon|polyline|ellipse|line)\b/);
        expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(html)).toBe(false);

        const innerBody = html.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
        expect(innerBody.length).toBeGreaterThan(20);

        const existingCollision = innerBodies.get(innerBody);
        expect(
          existingCollision,
          `Icon "${iconId}" rendered identical SVG geometry to "${existingCollision}" in theme "${theme}"`,
        ).toBeUndefined();
        innerBodies.set(innerBody, iconId);
      }

      expect(innerBodies.size).toBe(ALL_VECTOR_ICON_IDS.length);
    }
  });

  it('adapts strokes and fills reactively across daylight, cyber, and watercolor themes', () => {
    for (const iconId of ALL_VECTOR_ICON_IDS) {
      const daylightSvg = renderToStaticMarkup(<VectorIconSvg icon={iconId} theme="daylight" />);
      const cyberSvg = renderToStaticMarkup(<VectorIconSvg icon={iconId} theme="cyber" />);
      const watercolorSvg = renderToStaticMarkup(
        <VectorIconSvg icon={iconId} theme="watercolor" />,
      );

      expect(daylightSvg).not.toBe(cyberSvg);
      expect(cyberSvg).not.toBe(watercolorSvg);
      expect(daylightSvg).not.toBe(watercolorSvg);
    }

    // Verify canonical v3 kit cyber-vs-daylight-vs-watercolor accent branches on class_pm
    const pmDaylight = renderToStaticMarkup(<VectorIconSvg icon="class_pm" theme="daylight" />);
    const pmCyber = renderToStaticMarkup(<VectorIconSvg icon="class_pm" theme="cyber" />);
    const pmWater = renderToStaticMarkup(<VectorIconSvg icon="class_pm" theme="watercolor" />);
    expect(pmDaylight).toContain('#3b82f6');
    expect(pmCyber).toContain('#22d3ee');
    expect(pmWater).toContain('#4a8fa8');
  });

  it('applies accessible title, role, and aria-hidden semantics accurately', () => {
    const decorative = renderToStaticMarkup(<VectorIconSvg icon="ui_check" theme="daylight" />);
    expect(decorative).toContain('aria-hidden="true"');
    expect(decorative).not.toContain('role="img"');
    expect(decorative).not.toContain('<title>');

    const labelled = renderToStaticMarkup(
      <VectorIconSvg
        icon="ui_check"
        theme="daylight"
        title="Verified Output"
        className="custom-icon"
      />,
    );
    expect(labelled).toContain('<title>Verified Output</title>');
    expect(labelled).toContain('role="img"');
    expect(labelled).toContain('aria-label="Verified Output"');
    expect(labelled).toContain('aria-hidden="false"');
    expect(labelled).toContain('custom-icon');
  });
});

describe('FrontPortraitSvg All 10 Agents & 3-Theme Calibration', () => {
  it('renders all 10 calibrated Ligne Claire agent portraits distinctly across all 3 themes', () => {
    expect(AGENT_ORDER).toHaveLength(10);

    for (const theme of ALL_THEMES) {
      const bodies = new Set<string>();
      const expectedRing = PORTRAIT_RING_BG[theme];
      const expectedInk = THEMES[theme].ink;

      for (const agentId of AGENT_ORDER) {
        const html = renderToStaticMarkup(
          <FrontPortraitSvg agentId={agentId} theme={theme} size={48} />,
        );

        expect(html).toContain('<svg');
        expect(html).toContain('viewBox="0 0 64 64"');
        expect(html).toContain('width="48"');
        expect(html).toContain('height="48"');
        expect(html).toContain(`data-portrait-agent="${agentId}"`);
        expect(html).toContain(`data-theme="${theme}"`);
        expect(html).toContain(expectedRing);
        expect(html).toContain(expectedInk);
        expect(html).toContain(SKIN_MAP[agentId]);
        expect(html).toContain(SKIN_SHADE_MAP[agentId]);
        expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(html)).toBe(false);

        // Normalize unique clipPath ID before comparing distinct character geometry
        const normalized = html
          .replace(/^<svg[^>]*>/, '')
          .replace(/portrait-clip-[a-z]+-[A-Za-z0-9_-]*/g, 'CLIP_ID');
        bodies.add(normalized);
      }

      expect(bodies.size).toBe(AGENT_ORDER.length);
    }
  });

  it('renders signature theme accessories (cyber visors/headphones/scouter, watercolor berets, glasses, beard, caps)', () => {
    // Portrait ring hexes match spec (#eef2f7 daylight, #262147 cyber, #efe6d5 watercolor)
    expect(PORTRAIT_RING_BG).toEqual({
      cyber: '#262147',
      watercolor: '#efe6d5',
      daylight: '#eef2f7',
    });

    // Ara: headphones in cyber (#22d3ee), beret in watercolor (#d97757), neither in daylight
    const araDaylight = renderToStaticMarkup(<FrontPortraitSvg agentId="ara" theme="daylight" />);
    const araCyber = renderToStaticMarkup(<FrontPortraitSvg agentId="ara" theme="cyber" />);
    const araWater = renderToStaticMarkup(<FrontPortraitSvg agentId="ara" theme="watercolor" />);
    expect(araDaylight).toContain('#eef2f7');
    expect(araCyber).toContain('#262147');
    expect(araCyber).toContain('#22d3ee');
    expect(araWater).toContain('#efe6d5');
    expect(araWater).toContain('#d97757');

    // Remi & Leo: tactical cyber visor (#161329 + #ec4899) in cyber; Remi green beret (#7ca37e) in watercolor
    const remiCyber = renderToStaticMarkup(<FrontPortraitSvg agentId="remi" theme="cyber" />);
    const remiWater = renderToStaticMarkup(<FrontPortraitSvg agentId="remi" theme="watercolor" />);
    const leoDaylight = renderToStaticMarkup(<FrontPortraitSvg agentId="leo" theme="daylight" />);
    const leoCyber = renderToStaticMarkup(<FrontPortraitSvg agentId="leo" theme="cyber" />);
    expect(remiCyber).toContain('#161329');
    expect(remiWater).toContain('#7ca37e');
    expect(leoCyber).toContain('#161329');
    expect(leoDaylight).not.toContain('#161329');
    expect(leoDaylight).toContain('opacity="0.88"'); // Leo's signature beard

    // Kai: beanie in all 3 themes + cyber scouter in cyber
    const kaiDaylight = renderToStaticMarkup(<FrontPortraitSvg agentId="kai" theme="daylight" />);
    const kaiCyber = renderToStaticMarkup(<FrontPortraitSvg agentId="kai" theme="cyber" />);
    expect(kaiDaylight).toContain(THEMES.daylight.kai.beanie!);
    expect(kaiDaylight).not.toContain('rgba(34,211,238,0.42)');
    expect(kaiCyber).toContain(THEMES.cyber.kai.beanie!);
    expect(kaiCyber).toContain('rgba(34,211,238,0.42)');

    // Zoe & Nia: glasses; Nia: gold hoop earrings (#fbbf24); Finn: cap + varsity sleeves; Luna: overalls + brass buttons
    const zoeDaylight = renderToStaticMarkup(<FrontPortraitSvg agentId="zoe" theme="daylight" />);
    const niaDaylight = renderToStaticMarkup(<FrontPortraitSvg agentId="nia" theme="daylight" />);
    const finnCyber = renderToStaticMarkup(<FrontPortraitSvg agentId="finn" theme="cyber" />);
    const lunaWater = renderToStaticMarkup(<FrontPortraitSvg agentId="luna" theme="watercolor" />);
    expect(zoeDaylight).toContain(THEMES.daylight.zoe.glasses!);
    expect(niaDaylight).toContain(THEMES.daylight.nia.glasses!);
    expect(niaDaylight).toContain('#fbbf24');
    expect(finnCyber).toContain(THEMES.cyber.finn.cap!);
    expect(lunaWater).toContain('#f43f5e');
  });

  it('generates collision-free ASCII clipPath IDs when rendering duplicate agent portraits at the same size', () => {
    const dualMarkup = renderToStaticMarkup(
      <div>
        <FrontPortraitSvg agentId="ara" size={54} theme="cyber" title="Ara Inspector" />
        <FrontPortraitSvg agentId="ara" size={54} theme="cyber" title="Ara Roster" />
      </div>,
    );

    const clipIds = Array.from(dualMarkup.matchAll(/<clipPath id="([^"]+)"/g), (m) => m[1]);
    const clipRefs = Array.from(dualMarkup.matchAll(/clip-path="url\(#([^)]+)\)"/g), (m) => m[1]);

    expect(clipIds).toHaveLength(2);
    expect(clipRefs).toHaveLength(2);
    expect(clipIds[0]).not.toBe(clipIds[1]);
    expect(clipRefs).toEqual(clipIds);
    for (const id of clipIds) {
      expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });
});

describe('WorkspaceProvider Theme Reactivity & Standalone Fallback', () => {
  it('falls back to daylight standalone and tracks WorkspaceStore theme transitions reactively', () => {
    // 1. Standalone (outside WorkspaceProvider, no theme prop) -> 'daylight'
    const standaloneIcon = renderToStaticMarkup(<VectorIconSvg icon="theme_daylight" />);
    const standalonePortrait = renderToStaticMarkup(<FrontPortraitSvg agentId="miro" />);
    expect(standaloneIcon).toContain('data-theme="daylight"');
    expect(standalonePortrait).toContain('data-theme="daylight"');
    expect(standalonePortrait).toContain(PORTRAIT_RING_BG.daylight);

    // 2. Inside WorkspaceProvider -> follows store.getState().theme reactively across switches
    const store = createWorkspaceStore({ initialTheme: 'cyber', autoAnimate: false });
    try {
      const renderInStore = (explicitTheme?: ThemeId) =>
        renderToStaticMarkup(
          <WorkspaceProvider store={store}>
            <VectorIconSvg icon="class_engineer" theme={explicitTheme} />
            <FrontPortraitSvg agentId="ara" theme={explicitTheme} />
          </WorkspaceProvider>,
        );

      const cyberPass = renderInStore();
      expect(cyberPass).toMatch(/data-vector-icon="class_engineer"[^>]*data-theme="cyber"/);
      expect(cyberPass).toMatch(/data-portrait-agent="ara"[^>]*data-theme="cyber"/);
      expect(cyberPass).toContain(PORTRAIT_RING_BG.cyber);

      store.actions.switchTheme('watercolor');
      const watercolorPass = renderInStore();
      expect(watercolorPass).toMatch(
        /data-vector-icon="class_engineer"[^>]*data-theme="watercolor"/,
      );
      expect(watercolorPass).toMatch(/data-portrait-agent="ara"[^>]*data-theme="watercolor"/);
      expect(watercolorPass).toContain(PORTRAIT_RING_BG.watercolor);

      store.actions.switchTheme('daylight');
      const daylightPass = renderInStore();
      expect(daylightPass).toMatch(/data-vector-icon="class_engineer"[^>]*data-theme="daylight"/);
      expect(daylightPass).toMatch(/data-portrait-agent="ara"[^>]*data-theme="daylight"/);

      // Explicit theme prop overrides WorkspaceProvider store theme
      const overridePass = renderInStore('cyber');
      expect(overridePass).toMatch(/data-vector-icon="class_engineer"[^>]*data-theme="cyber"/);
      expect(overridePass).toMatch(/data-portrait-agent="ara"[^>]*data-theme="cyber"/);
    } finally {
      store.dispose();
    }
  });
});

describe('ADR-0001 Declarative SVG & Zero-Emoji Source Audit', () => {
  const TARGET_SOURCE_FILES = [
    'src/engine/icons.ts',
    'src/components/icons/VectorIconSvg.tsx',
    'src/components/icons/FrontPortraitSvg.tsx',
  ];

  it('contains zero innerHTML, dangerouslySetInnerHTML, emoji, dingbats, or non-ASCII characters', () => {
    for (const relPath of TARGET_SOURCE_FILES) {
      const absPath = path.join(REPO_ROOT, relPath);
      const source = fs.readFileSync(absPath, 'utf8');

      expect(source, `${relPath} must not reference dangerouslySetInnerHTML`).not.toContain(
        'dangerouslySetInnerHTML',
      );
      expect(source, `${relPath} must not mutate innerHTML`).not.toContain('innerHTML');
      expect(
        FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(source),
        `${relPath} must contain zero emoji, dingbats, arrows, or variation selectors`,
      ).toBe(false);
      expect(
        /^[\x00-\x7F]*$/.test(source),
        `${relPath} must remain pure 7-bit ASCII`,
      ).toBe(true);
    }
  });
});

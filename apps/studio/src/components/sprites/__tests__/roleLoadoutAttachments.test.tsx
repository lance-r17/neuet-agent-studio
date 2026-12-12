import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { THEMES } from '../../../engine/themes';
import type {
  McpModuleId,
  PrimaryTerminalId,
  ThemeId,
} from '../../../engine/types';
import {
  McpWornLayer,
  type McpWornLayerProps,
  type McpWornSlotLayer,
  TerminalHeldItem,
  type TerminalHeldItemProps,
  TerminalWalkingFolio,
  type TerminalWalkingFolioProps,
} from '../RoleLoadoutAttachments';
import {
  type DeskDeploymentFacing,
  RoleDeskDeployment,
  type RoleDeskDeploymentProps,
} from '../../stage/RoleDeskDeployment';

const ALL_THEMES: ThemeId[] = ['daylight', 'watercolor', 'cyber'];

const ALL_TERMINALS: PrimaryTerminalId[] = [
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

const ALL_LAYERS: McpWornSlotLayer[] = ['back', 'front', 'head', 'waist'];
const ALL_DESK_FACINGS: DeskDeploymentFacing[] = ['nw', 'ne', 'sw', 'se'];

const EXPECTED_ACTIVE_STANDING_LAYERS: Record<McpModuleId, McpWornSlotLayer[]> = {
  mcp_comms: ['head'],
  mcp_memory: ['back', 'front'],
  mcp_sandbox: ['back', 'front'],
  mcp_api: ['waist'],
  mcp_search: ['head'],
  mcp_brand: ['back', 'front'],
  mcp_redteam: ['head'],
  mcp_stylus_bridge: ['front', 'waist'],
};

const FORBIDDEN_EMOJI_OR_CJK_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\u4E00-\\u9FFF]',
    '[\\uFE0F\\u200D]',
  ].join('|'),
  'u',
);

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../../..');

describe('RoleLoadoutAttachments (TerminalHeldItem, TerminalWalkingFolio, McpWornLayer)', () => {
  it('renders distinct, theme-reactive SVG for every PrimaryTerminalId in TerminalHeldItem and TerminalWalkingFolio', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      const heldFrontBodies = new Set<string>();
      const heldBackBodies = new Set<string>();
      const folioBodies = new Set<string>();

      for (const terminal of ALL_TERMINALS) {
        const heldFrontProps: TerminalHeldItemProps = { terminal, backView: false, T };
        const heldBackProps: TerminalHeldItemProps = { terminal, backView: true, T };
        const folioProps: TerminalWalkingFolioProps = { terminal, backView: false, T };

        const heldFrontHtml = renderToStaticMarkup(
          <svg>
            <TerminalHeldItem {...heldFrontProps} />
          </svg>,
        );
        const heldBackHtml = renderToStaticMarkup(
          <svg>
            <TerminalHeldItem {...heldBackProps} />
          </svg>,
        );
        const folioHtml = renderToStaticMarkup(
          <svg>
            <TerminalWalkingFolio {...folioProps} />
          </svg>,
        );

        for (const html of [heldFrontHtml, heldBackHtml, folioHtml]) {
          expect(html).toContain(T.ink);
          expect(html).toMatch(/<(polygon|rect|circle|polyline|line|path)\b/);
          expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(html)).toBe(false);
        }

        expect(heldFrontHtml).toContain(`data-held-terminal="${terminal}"`);
        expect(folioHtml).toContain(`data-walking-folio="${terminal}"`);

        heldFrontBodies.add(heldFrontHtml);
        heldBackBodies.add(heldBackHtml);
        folioBodies.add(folioHtml);
      }

      expect(heldFrontBodies.size).toBe(ALL_TERMINALS.length);
      expect(heldBackBodies.size).toBe(ALL_TERMINALS.length);
      expect(folioBodies.size).toBe(ALL_TERMINALS.length);
    }

    for (const terminal of ALL_TERMINALS) {
      const dayHtml = renderToStaticMarkup(
        <svg>
          <TerminalHeldItem terminal={terminal} T={THEMES.daylight} />
        </svg>,
      );
      const waterHtml = renderToStaticMarkup(
        <svg>
          <TerminalHeldItem terminal={terminal} T={THEMES.watercolor} />
        </svg>,
      );
      const cyberHtml = renderToStaticMarkup(
        <svg>
          <TerminalHeldItem terminal={terminal} T={THEMES.cyber} />
        </svg>,
      );
      expect(dayHtml).not.toBe(waterHtml);
      expect(waterHtml).not.toBe(cyberHtml);
      expect(dayHtml).not.toBe(cyberHtml);
    }
  });

  it('renders every McpModuleId on its calibrated worn layers and hides pack/rig layers when seated', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      const standingCombinedBodies = new Set<string>();

      for (const mcp of ALL_MCP_MODULES) {
        const activeLayersFound: McpWornSlotLayer[] = [];
        const moduleFragments: string[] = [];

        for (const layer of ALL_LAYERS) {
          const props: McpWornLayerProps = {
            mcp,
            layer,
            backView: false,
            isSeated: false,
            T,
          };
          const node = McpWornLayer(props);
          if (node !== null) {
            activeLayersFound.push(layer);
            const html = renderToStaticMarkup(<svg>{node}</svg>);
            expect(html).toContain(`data-mcp-worn="${mcp}"`);
            expect(html).toContain(`data-layer="${layer}"`);
            expect(html).toContain(T.ink);
            expect(html).toMatch(/<(polygon|rect|circle|polyline|line|path)\b/);
            expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(html)).toBe(false);
            moduleFragments.push(html);
          }

          if (layer !== 'front') {
            const backNode = McpWornLayer({
              mcp,
              layer,
              backView: true,
              isSeated: false,
              T,
            });
            if (EXPECTED_ACTIVE_STANDING_LAYERS[mcp].includes(layer)) {
              expect(backNode).not.toBeNull();
              const backHtml = renderToStaticMarkup(<svg>{backNode}</svg>);
              expect(backHtml).toContain(T.ink);
              expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(backHtml)).toBe(false);
            }
          }
        }

        expect(activeLayersFound).toEqual(EXPECTED_ACTIVE_STANDING_LAYERS[mcp]);
        standingCombinedBodies.add(moduleFragments.join('|'));

        const isHeadWorn = EXPECTED_ACTIVE_STANDING_LAYERS[mcp].includes('head');
        for (const layer of ALL_LAYERS) {
          const seatedNode = McpWornLayer({
            mcp,
            layer,
            backView: true,
            isSeated: true,
            T,
          });
          if (isHeadWorn && layer === 'head') {
            expect(seatedNode).not.toBeNull();
          } else {
            expect(seatedNode).toBeNull();
          }
        }
      }

      expect(standingCombinedBodies.size).toBe(ALL_MCP_MODULES.length);
    }
  });
});

describe('RoleDeskDeployment (src/components/stage/RoleDeskDeployment.tsx)', () => {
  it('renders distinct seated desk gear for all 5 terminals and all 8 MCP modules across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      const terminalBodies = new Set<string>();
      const mcpBodies = new Set<string>();

      for (const terminal of ALL_TERMINALS) {
        const props: RoleDeskDeploymentProps = {
          agentId: 'kai',
          terminal,
          mcp: 'mcp_sandbox',
          T,
          x: 12,
          y: -4,
          facing: 'se',
        };
        const html = renderToStaticMarkup(
          <svg>
            <RoleDeskDeployment {...props} />
          </svg>,
        );
        expect(html).toContain('data-testid="desk-deployment-kai"');
        expect(html).toContain(`data-terminal="${terminal}"`);
        expect(html).toContain('data-mcp="mcp_sandbox"');
        expect(html).toContain(T.ink);
        expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(html)).toBe(false);
        terminalBodies.add(html);
      }

      for (const mcp of ALL_MCP_MODULES) {
        const html = renderToStaticMarkup(
          <svg>
            <RoleDeskDeployment agentId="zoe" terminal="term_canvas" mcp={mcp} T={T} />
          </svg>,
        );
        expect(html).toContain('data-testid="desk-deployment-zoe"');
        expect(html).toContain('data-terminal="term_canvas"');
        expect(html).toContain(`data-mcp="${mcp}"`);
        expect(html).toContain(T.ink);
        expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(html)).toBe(false);
        mcpBodies.add(html);
      }

      expect(terminalBodies.size).toBe(ALL_TERMINALS.length);
      expect(mcpBodies.size).toBe(ALL_MCP_MODULES.length);
    }

    for (const facing of ALL_DESK_FACINGS) {
      const html = renderToStaticMarkup(
        <svg>
          <RoleDeskDeployment
            agentId="ara"
            terminal="term_dispatch"
            mcp="mcp_memory"
            T={THEMES.cyber}
            facing={facing}
          />
        </svg>,
      );
      expect(html).toContain(`data-facing="${facing}"`);
    }
  });

  it('enforces ADR-0001 declarative JSX and pure 7-bit ASCII across sprite and stage loadout files', () => {
    const files = [
      'apps/studio/src/components/sprites/RoleLoadoutAttachments.tsx',
      'apps/studio/src/components/stage/RoleDeskDeployment.tsx',
    ];
    for (const relPath of files) {
      const source = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      expect(source).not.toContain('innerHTML');
      expect(source).not.toContain('dangerouslySetInnerHTML');
      expect(source).not.toContain('React.FC');
      expect(FORBIDDEN_EMOJI_OR_CJK_RE.test(source)).toBe(false);
      expect(/^[\x00-\x7F]*$/.test(source)).toBe(true);
    }
  });
});

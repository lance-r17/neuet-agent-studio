import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { THEMES } from '../../../engine/themes';
import type {
  DeskDockingState,
  DeskScreenMode,
  DeskSideDockKind,
  ExecutionFieldKind,
  HoloConsensusState,
  RoomExecutionField,
  SpatialLoopPreset,
  StationCapability,
  ThemeId,
} from '../../../engine/types';
import {
  OutputOutboxStation,
  type OutputOutboxStationProps,
} from '../../furniture/OutputOutboxStation';
import { bindPropEvents } from '../../furniture/types';
import { AeroProbeOrbSvg } from '../AeroProbeOrbSvg';
import { SmartTransferSvg } from '../SmartTransferSvg';
import {
  ArcadeFuzzReadoutBadge,
  type ArcadeFuzzReadoutBadgeProps,
  BridgeLockStageBadge,
  type BridgeLockStageBadgeProps,
  type DeskScreenLayout,
  DeskScreenOverlay,
  type DeskScreenOverlayProps,
  DeskSideDockRig,
  type DeskSideDockRigProps,
  HoloConsensusOverlay,
  type HoloConsensusOverlayProps,
  RoomExecutionFieldOverlay,
  type RoomExecutionFieldOverlayProps,
  WhiteboardLiveRagBadge,
  type WhiteboardLiveRagBadgeProps,
} from '../SpatialLoopOverlays';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../../..');

const ZERO_EMOJI_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0\\u{1F504}]',
  ].join('|'),
  'u',
);

const BANNED_GLOSSARY_RE =
  /\b(?:deliverables?|auras?|buffs?|briefs?|artifacts?|packets?|popups?|zones?|widgets?)\b/i;

const STORE_IMPORT_RE = /\bfrom\s*['"`][^'"`]*\/store(?:\/[^'"`]*)?['"`]/;

const ALL_THEMES: readonly ThemeId[] = ['daylight', 'watercolor', 'cyber'];

const ALL_SCREEN_MODES: readonly DeskScreenMode[] = [
  'standby',
  'builder_sandbox',
  'builder_webhook',
  'dual_ui_code',
  'creator_brand',
  'creator_ab_forecast',
  'orchestrator_dag',
  'strategist_rag',
  'auditor_guardrail',
];

const ALL_SIDE_DOCKS: readonly DeskSideDockKind[] = [
  'none',
  'sandbox_rig',
  'webhook_node',
  'stylus_pad',
  'brand_tube',
  'memory_tube',
];

const ALL_DESK_LAYOUTS: readonly DeskScreenLayout[] = ['command', 'standard', 'focus'];

const ALL_FIELD_KINDS: readonly ExecutionFieldKind[] = [
  'high_reasoning',
  'redteam_fuzz',
  'memory_compaction',
];

function renderSvgFragment(node: ReactNode): string {
  return renderToStaticMarkup(<svg>{node}</svg>);
}

function assertCleanMarkup(markup: string): void {
  expect(ZERO_EMOJI_RE.test(markup)).toBe(false);
  expect(BANNED_GLOSSARY_RE.test(markup)).toBe(false);
}

describe('Phase 1 Spatial Loop Overlays & Output Outbox Station', () => {
  it('exercises StationCapability and SpatialLoopPreset type contracts exhaustively', () => {
    const capabilities: readonly StationCapability[] = [
      'command',
      'workstation',
      'pitch_board',
      'roundtable',
      'deep_focus',
      'fuzz_rig',
      'outbox',
      'compaction_lounge',
      'qa_review',
    ];
    const presets: readonly SpatialLoopPreset[] = [
      'sandbox',
      'relay',
      'consensus',
      'qa',
      'fields',
      'all',
    ];

    expect(capabilities).toHaveLength(9);
    expect(presets).toHaveLength(6);
  });

  it('renders all 9 DeskScreenModes across command, standard, and focus layouts, isDouble, inFocusSuite, and mcp_memory across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      for (const mode of ALL_SCREEN_MODES) {
        for (const layout of ALL_DESK_LAYOUTS) {
          const docking: DeskDockingState = {
            screenMode: mode,
            sideDock: mode === 'builder_sandbox' ? 'sandbox_rig' : 'none',
            inFocusSuite: layout === 'focus',
            roleId: mode === 'orchestrator_dag' ? 'orchestrator' : 'builder',
            mcpId: mode === 'orchestrator_dag' ? 'mcp_memory' : 'mcp_sandbox',
            accentColor: '#10b981',
          };
          const overlayProps: DeskScreenOverlayProps = {
            docking,
            layout,
            isDouble: layout === 'standard',
            T,
            theme,
            x: 12,
            y: -8,
          };
          const html = renderSvgFragment(<DeskScreenOverlay {...overlayProps} />);
          assertCleanMarkup(html);

          expect(html).toContain('data-testid="desk-screen-overlay"');
          expect(html).toContain(`data-screen-mode="${mode}"`);
          expect(html).toContain(`data-desk-layout="${layout}"`);
          expect(html).toContain(`data-focus-suite="${layout === 'focus' ? 'true' : 'false'}"`);

          if (layout === 'command') {
            expect(html).toContain('data-monitor-slot="left"');
            expect(html).toContain('data-monitor-slot="center"');
            expect(html).toContain('data-monitor-slot="right"');
          } else if (layout === 'standard') {
            expect(html).toContain('data-monitor-slot="primary"');
            expect(html).toContain('data-monitor-slot="secondary"');
          } else {
            expect(html).toContain('data-focus-trim="true"');
          }

          if (mode === 'orchestrator_dag') {
            expect(html).toContain('data-memory-ring="true"');
          }
        }
      }
    }
  });

  it('renders DeskSideDockRig for all 5 docked variants and returns empty markup for none', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      for (const sideDock of ALL_SIDE_DOCKS) {
        const rigProps: DeskSideDockRigProps = {
          sideDock,
          T,
          x: 24,
          y: 18,
          cableSide: sideDock === 'webhook_node' ? 'right' : 'left',
        };
        const html = renderToStaticMarkup(<DeskSideDockRig {...rigProps} />);
        assertCleanMarkup(html);

        if (sideDock === 'none') {
          expect(html).toBe('');
        } else {
          expect(html).toContain('data-testid="desk-side-dock-rig"');
          expect(html).toContain(`data-side-dock="${sideDock}"`);
        }
      }
    }
  });

  it('renders WhiteboardLiveRagBadge only when active across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      const inactiveProps: WhiteboardLiveRagBadgeProps = { active: false, T };
      expect(renderToStaticMarkup(<WhiteboardLiveRagBadge {...inactiveProps} />)).toBe('');

      const activeProps: WhiteboardLiveRagBadgeProps = { active: true, T, x: 40, y: -16 };
      const html = renderSvgFragment(<WhiteboardLiveRagBadge {...activeProps} />);
      assertCleanMarkup(html);
      expect(html).toContain('data-testid="whiteboard-live-rag-badge"');
      expect(html).toContain('LIVE RAG');
    }
  });

  it('renders HoloConsensusOverlay sectors, memory-boosted orchestrator accent, and conditional elevated prism', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];

      const soloConsensus: HoloConsensusState = {
        presentRoles: ['orchestrator'],
        hasMemoryBoost: false,
        consensusActive: false,
        memberCount: 1,
      };
      const soloProps: HoloConsensusOverlayProps = {
        consensus: soloConsensus,
        T,
        theme,
        cx: 100,
        cy: 50,
      };
      const soloHtml = renderSvgFragment(<HoloConsensusOverlay {...soloProps} />);
      assertCleanMarkup(soloHtml);
      expect(soloHtml).toContain('data-consensus-sector="orchestrator"');
      expect(soloHtml).toContain('#2563eb');
      expect(soloHtml).not.toContain('data-testid="holo-consensus-prism"');

      const multiConsensus: HoloConsensusState = {
        presentRoles: ['orchestrator', 'strategist', 'creator', 'builder', 'auditor'],
        hasMemoryBoost: true,
        consensusActive: true,
        memberCount: 5,
      };
      const multiProps: HoloConsensusOverlayProps = {
        consensus: multiConsensus,
        T,
        theme,
        cx: 100,
        cy: 50,
      };
      const multiHtml = renderSvgFragment(<HoloConsensusOverlay {...multiProps} />);
      assertCleanMarkup(multiHtml);
      expect(multiHtml).toContain('data-testid="holo-consensus-prism"');
      expect(multiHtml).toContain(
        'data-consensus-roles="orchestrator,strategist,creator,builder,auditor"',
      );
      expect(multiHtml).toContain('transform="translate(0, -22)"');
      expect(multiHtml).toContain('#8b5cf6');
      expect(multiHtml).toContain('#0891b2');
      expect(multiHtml).toContain('#db2777');
      expect(multiHtml).toContain('#10b981');
      expect(multiHtml).toContain('#d97706');
    }
  });

  it('renders unified AeroProbeOrbSvg across PASS, REVISE, and neutral verdicts across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      for (const verdict of ['PASS', 'REVISE', undefined] as const) {
        const html = renderSvgFragment(
          <AeroProbeOrbSvg
            id={`qa-${theme}-${verdict ?? 'neutral'}`}
            x={274}
            y={352}
            targetX={212}
            targetY={320}
            theme={theme}
            progress={0.72}
            verdict={verdict}
          />,
        );
        assertCleanMarkup(html);
        expect(html).toContain('data-testid="aero-probe-orb"');
        expect(html).toContain(`data-verdict="${verdict ?? 'neutral'}"`);
        if (verdict === 'PASS') {
          expect(html).toContain('QA PASS');
        } else if (verdict === 'REVISE') {
          expect(html).toContain('QA REVISE');
        }
      }
    }
  });

  it('renders RoomExecutionFieldOverlay across all 3 ExecutionFieldKinds in active and idle states', () => {
    const corners = [
      { x: 0, y: -36 },
      { x: 72, y: 0 },
      { x: 0, y: 36 },
      { x: -72, y: 0 },
    ];
    const roomKindByField: Record<ExecutionFieldKind, string> = {
      high_reasoning: 'focus',
      redteam_fuzz: 'maker',
      memory_compaction: 'lounge',
    };

    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      for (const kind of ALL_FIELD_KINDS) {
        const roomKind = roomKindByField[kind];
        for (const active of [true, false]) {
          const field: RoomExecutionField = {
            roomKey: '2_0',
            ru: 2,
            rv: 0,
            kind,
            active,
            label:
              kind === 'high_reasoning'
                ? 'HIGH-REASONING FOCUS'
                : kind === 'redteam_fuzz'
                  ? 'RED-TEAM STRESS FIELD'
                  : 'MEMORY COMPACT',
          };
          const fieldProps: RoomExecutionFieldOverlayProps = {
            field,
            roomKind,
            corners,
            T,
            theme,
          };
          const html = renderSvgFragment(<RoomExecutionFieldOverlay {...fieldProps} />);
          assertCleanMarkup(html);
          expect(html).toContain(`data-testid="execution-field-${roomKind}-2-0"`);
          expect(html).toContain(`data-field-kind="${kind}"`);
          expect(html).toContain(`data-field-active="${active ? 'true' : 'false'}"`);

          if (active) {
            expect(html).toContain('anim-field-pulse');
          } else {
            expect(html).not.toContain('anim-field-pulse');
          }

          if (kind === 'redteam_fuzz') {
            expect(html).toContain('data-testid="arcade-fuzz-readout"');
            expect(html).toContain('FUZZ RIG | 99.6% SAFE');

            const suppressedHtml = renderSvgFragment(
              <RoomExecutionFieldOverlay {...fieldProps} fuzzReadout="" />,
            );
            assertCleanMarkup(suppressedHtml);
            expect(suppressedHtml).not.toContain('data-testid="arcade-fuzz-readout"');

            const fgProps: ArcadeFuzzReadoutBadgeProps = {
              x: -307.2,
              y: -58.9,
              T,
              theme,
              active,
              label: 'FUZZ RIG · 99.6% SAFE',
            };
            const fgHtml = renderSvgFragment(<ArcadeFuzzReadoutBadge {...fgProps} />);
            assertCleanMarkup(fgHtml);
            expect(fgHtml).toContain('data-testid="arcade-fuzz-readout"');
            expect(fgHtml).toContain(`data-active="${active ? 'true' : 'false'}"`);
            expect(fgHtml).toContain('FUZZ RIG · 99.6% SAFE');
          }
        }
      }
    }
  });

  it('renders SmartTransferSvg for portal and parabolic drone transfers across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      for (const kind of ['portal', 'drone'] as const) {
        const html = renderSvgFragment(
          <SmartTransferSvg
            id={`xfer_${kind}_${theme}`}
            kind={kind}
            phase="transit"
            x={352}
            y={224}
            headingDeg={kind === 'drone' ? 28 : undefined}
            outputNumber={kind === 'drone' ? 12 : undefined}
            theme={theme}
            progress={0.52}
          />,
        );
        assertCleanMarkup(html);
        expect(html).toContain('data-testid="smart-transfer"');
        expect(html).toContain(`data-testid="smart-transfer-${kind}"`);
      }
    }
  });

  it('renders BridgeLockStageBadge with ui_lock icon in compact circle and labeled pill modes', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      const circleProps: BridgeLockStageBadgeProps = {
        x: 90,
        y: -40,
        T,
        theme,
        roomKey: '1-0',
      };
      const circleHtml = renderSvgFragment(<BridgeLockStageBadge {...circleProps} />);
      assertCleanMarkup(circleHtml);
      expect(circleHtml).toContain('data-testid="bridge-lock-badge-1-0"');
      expect(circleHtml).toContain('data-vector-icon="ui_lock"');

      const pillProps: BridgeLockStageBadgeProps = {
        x: 90,
        y: -40,
        T,
        theme,
        label: 'Bridge Locked',
      };
      const pillHtml = renderSvgFragment(<BridgeLockStageBadge {...pillProps} />);
      assertCleanMarkup(pillHtml);
      expect(pillHtml).toContain('data-testid="bridge-lock-badge"');
      expect(pillHtml).toContain('Bridge Locked');
    }
  });

  it('renders OutputOutboxStation across all 3 themes with Verified Archive plaque and prop event support', () => {
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      for (const active of [false, true]) {
        const outboxProps: OutputOutboxStationProps = {
          x: 180,
          y: 120,
          T,
          theme,
          outputCount: 8,
          active,
          roomAttr: '2,1',
          events: bindPropEvents(
            'boxes',
            'Verified Output Outbox · Click to inspect sealed Outputs',
            2,
            1,
            'outbox',
            () => {},
          ),
        };
        const html = renderSvgFragment(<OutputOutboxStation {...outboxProps} />);
        assertCleanMarkup(html);
        expect(html).toContain('data-prop="boxes"');
        expect(html).toContain('data-testid="output-outbox-station"');
        expect(html).toContain('data-output-count="8"');
        expect(html).toContain(`data-active="${active ? 'true' : 'false'}"`);
        expect(html).toContain('data-vector-icon="proto_handoff"');
        expect(html).toContain('OUTPUT #8');
        expect(html).toContain('Verified Archive');
        expect(html).toContain('role="button"');
        expect(html).toContain('tabindex="0"');
      }
    }
  });

  it('enforces zero store imports, zero emojis, and zero banned GLOSSARY words in Phase 1 source files', () => {
    const sourceFiles = [
      'apps/studio/src/components/stage/SpatialLoopOverlays.tsx',
      'apps/studio/src/components/furniture/OutputOutboxStation.tsx',
    ];

    for (const relPath of sourceFiles) {
      const raw = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      expect(ZERO_EMOJI_RE.test(raw), `Emoji or dingbat in ${relPath}`).toBe(false);
      expect(BANNED_GLOSSARY_RE.test(raw), `Banned glossary term in ${relPath}`).toBe(false);
      expect(STORE_IMPORT_RE.test(raw), `Store import in ${relPath}`).toBe(false);
      expect(raw.includes('React.FC'), `React.FC usage in ${relPath}`).toBe(false);
      expect(raw.includes('dangerouslySetInnerHTML'), `innerHTML in ${relPath}`).toBe(false);
    }

    const cssRaw = fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/src/index.css'), 'utf8');
    expect(cssRaw).toContain('.anim-dash');
    expect(cssRaw).toContain('.anim-field-pulse');
    expect(cssRaw).not.toContain('.anim-aura');
  });
});

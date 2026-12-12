import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createDefaultLoadout, PRESET_LAYOUTS } from '../../../engine/catalog';
import { TEAM_ICON_MAP } from '../../../engine/icons';
import { getRoomsCenterUV, wPt } from '../../../engine/isometric';
import { ROLES_SPEC } from '../../../engine/roles';
import { THEMES } from '../../../engine/themes';
import {
  computeFollowAgentCamera,
  computePortraitCamera,
  computeRoomsWorldBounds,
  type IsoStageBounds,
  PORTRAIT_AUTO_FIT_MAX_ZOOM,
  PORTRAIT_BREAKPOINT_PX,
  PORTRAIT_DOCK_HEIGHT,
  PORTRAIT_MAX_ZOOM,
  PORTRAIT_MIN_ZOOM,
  PORTRAIT_PEEK_SHEET_HEIGHT,
  PORTRAIT_TOP_BAR_HEIGHT,
  type PortraitCameraFrame,
  type PortraitFramingOptions,
} from '../../../engine/portraitFraming';
import type {
  AgentPose,
  AgentRuntimeState,
  MobileTabId,
  SheetDetent,
  ThemeId,
} from '../../../engine/types';
import {
  AgentHitTarget,
  type AgentHitTargetProps,
  AgentNamePill,
  type AgentNamePillProps,
  AgentSprite,
  type AgentSpriteProps,
  getAgentDepth,
} from '../../sprites/AgentSprite';
import {
  MOBILE_TAB_ORDER,
  MobileDock,
  type MobileDockProps,
} from '../MobileDock';
import { MobileTopBar, type MobileTopBarProps } from '../MobileTopBar';
import {
  resolveSwipeDetent,
  SHEET_DETENT_ORDER,
  SHEET_SWIPE_THRESHOLD_PX,
  SnapSheet,
  type SnapSheetProps,
  stepSheetDetent,
} from '../SnapSheet';

const ALL_THEMES: ThemeId[] = ['daylight', 'cyber', 'watercolor'];

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../../..');

const FORBIDDEN_EMOJI_OR_SYMBOL_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\u2190\\u2192\\u21BB\\u23F0\\u25CB\\u25CF\\u2600\\u2615\\u26A0\\u26A1\\u2713\\u2715\\u2726\\uFE0F]',
  ].join('|'),
  'u',
);

function findElementByProp(
  node: unknown,
  propName: string,
  expectedValue: unknown,
): React.ReactElement<Record<string, unknown>> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElementByProp(child, propName, expectedValue);
      if (found) return found;
    }
    return null;
  }
  if (React.isValidElement<Record<string, unknown>>(node)) {
    if (node.props[propName] === expectedValue) {
      return node;
    }
    return findElementByProp(node.props.children, propName, expectedValue);
  }
  return null;
}

function makeMockAgent(
  id: AgentRuntimeState['id'],
  pose: AgentPose = 'stand_mug',
  walking = false,
): AgentRuntimeState {
  return {
    id,
    u: 2.5,
    v: 3.0,
    z: 0,
    walkOriginU: 2.5,
    walkOriginV: 3.0,
    pose,
    facing: 'SE',
    status: 'READY',
    activity: 'Reviewing layout',
    bubble: null,
    stationKey: null,
    groupKey: null,
    chairSlot: null,
    arrivedAt: 1,
    path: walking ? [{ u: 3.5, v: 4.0 }] : [],
    walkPhase: 0.4,
    targetStation: null,
  };
}

describe('MobileTopBar Presentational Chrome', () => {
  it('renders squad pill, follow toggle, 3-theme switcher IDs, and liveClock across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      const props: MobileTopBarProps = {
        theme,
        squadLabel: 'Marketing team',
        squadIcon: TEAM_ICON_MAP.mkt,
        clockText: '09 : 41',
        onOpenSquads: () => {},
        onSwitchTheme: () => {},
        followSelected: theme === 'cyber',
        canFollow: theme !== 'watercolor',
        onToggleFollow: () => {},
      };

      const html = renderToStaticMarkup(<MobileTopBar {...props} />);
      expect(html).toContain('data-testid="mobile-top-bar"');
      expect(html).toContain(`data-theme="${theme}"`);
      expect(html).toContain('data-testid="mobile-squad-pill"');
      expect(html).toContain('Marketing team');
      expect(html).toContain('data-vector-icon="team_mkt"');
      expect(html).toContain('data-testid="mobile-follow-toggle"');
      expect(html).toContain('data-vector-icon="ui_follow"');
      expect(html).toContain('id="themeBtn-daylight"');
      expect(html).toContain('id="themeBtn-cyber"');
      expect(html).toContain('id="themeBtn-watercolor"');
      expect(html).toContain('id="liveClock"');
      expect(html).toContain('09 : 41');
      expect(html).toContain(THEMES[theme].ink);
      expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(html)).toBe(false);

      if (theme === 'watercolor') {
        expect(html).toMatch(/data-testid="mobile-follow-toggle"[^>]*disabled=""/);
      }
    }
  });

  it('dispatches squad open, theme switch, and follow callbacks accurately', () => {
    const onOpenSquads = vi.fn();
    const onSwitchTheme = vi.fn();
    const onToggleFollow = vi.fn();

    const tree = MobileTopBar({
      theme: 'daylight',
      squadLabel: 'Dev & QA team',
      squadIcon: TEAM_ICON_MAP.dev,
      clockText: '14 : 20',
      onOpenSquads,
      onSwitchTheme,
      followSelected: false,
      canFollow: true,
      onToggleFollow,
      className: 'custom-top',
    });

    const squadBtn = findElementByProp(tree, 'data-testid', 'mobile-squad-pill');
    expect(squadBtn).not.toBeNull();
    (squadBtn!.props.onClick as () => void)();
    expect(onOpenSquads).toHaveBeenCalledTimes(1);

    const cyberBtn = findElementByProp(tree, 'id', 'themeBtn-cyber');
    expect(cyberBtn).not.toBeNull();
    (cyberBtn!.props.onClick as () => void)();
    expect(onSwitchTheme).toHaveBeenCalledWith('cyber');

    const followBtn = findElementByProp(tree, 'data-testid', 'mobile-follow-toggle');
    expect(followBtn).not.toBeNull();
    (followBtn!.props.onClick as () => void)();
    expect(onToggleFollow).toHaveBeenCalledTimes(1);

    // Disabled follow button does not invoke onToggleFollow
    const disabledTree = MobileTopBar({
      theme: 'cyber',
      squadLabel: 'Dev & QA team',
      squadIcon: TEAM_ICON_MAP.dev,
      clockText: '14 : 20',
      onOpenSquads,
      onSwitchTheme,
      canFollow: false,
      onToggleFollow,
    });
    const disabledFollow = findElementByProp(disabledTree, 'data-testid', 'mobile-follow-toggle');
    (disabledFollow!.props.onClick as () => void)();
    expect(onToggleFollow).toHaveBeenCalledTimes(1);
  });
});

describe('MobileDock Symmetrical 5-Slot Center-Hero Navigation', () => {
  it('renders exact 5-slot order with live FrontPortraitSvg when Agent selected and ui_people fallback when null', () => {
    expect(MOBILE_TAB_ORDER).toEqual(['squads', 'build', 'stage', 'agent', 'dex']);

    for (const theme of ALL_THEMES) {
      const withSelectedProps: MobileDockProps = {
        theme,
        activeTab: 'stage',
        activeSquadIcon: TEAM_ICON_MAP.design,
        selectedAgentId: 'kai',
        onSelectTab: () => {},
      };

      const htmlWithAgent = renderToStaticMarkup(<MobileDock {...withSelectedProps} />);
      expect(htmlWithAgent).toContain('data-testid="mobile-dock"');
      expect(htmlWithAgent).toContain(`data-theme="${theme}"`);

      const slotMatches = Array.from(
        htmlWithAgent.matchAll(/data-testid="dock-([a-z]+)"/g),
        (m) => m[1],
      );
      expect(slotMatches).toEqual(['squads', 'build', 'stage', 'agent', 'dex']);

      expect(htmlWithAgent).toContain('data-vector-icon="team_design"');
      expect(htmlWithAgent).toContain('data-vector-icon="ui_puzzle"');
      expect(htmlWithAgent).toContain('data-vector-icon="ui_stage"');
      expect(htmlWithAgent).toContain('data-portrait-agent="kai"');
      expect(htmlWithAgent).not.toContain('data-vector-icon="ui_people"');
      expect(htmlWithAgent).toContain('data-vector-icon="ui_dex"');
      expect(htmlWithAgent).toContain('>Roles<');
      expect(htmlWithAgent).toMatch(/data-testid="dock-stage"[^>]*aria-current="page"/);
      expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(htmlWithAgent)).toBe(false);

      // Fallback when selectedAgentId is null
      const htmlWithoutAgent = renderToStaticMarkup(
        <MobileDock
          theme={theme}
          activeTab="agent"
          activeSquadIcon={TEAM_ICON_MAP.ops}
          selectedAgentId={null}
          onSelectTab={() => {}}
          className="dock-extra"
        />,
      );
      expect(htmlWithoutAgent).toContain('data-vector-icon="ui_people"');
      expect(htmlWithoutAgent).not.toContain('data-portrait-agent=');
      expect(htmlWithoutAgent).toMatch(/data-testid="dock-agent"[^>]*aria-current="page"/);
    }
  });

  it('invokes onSelectTab for each slot and optional onStageTap on center Stage hero', () => {
    const selectedTabs: MobileTabId[] = [];
    const onStageTap = vi.fn();

    const tree = MobileDock({
      theme: 'cyber',
      activeTab: 'squads',
      activeSquadIcon: TEAM_ICON_MAP.mkt,
      selectedAgentId: 'ara',
      onSelectTab: (tab) => selectedTabs.push(tab),
      onStageTap,
    });

    for (const tabId of MOBILE_TAB_ORDER) {
      const btn = findElementByProp(tree, 'data-testid', `dock-${tabId}`);
      expect(btn).not.toBeNull();
      (btn!.props.onClick as () => void)();
    }

    expect(selectedTabs).toEqual(['squads', 'build', 'stage', 'agent', 'dex']);
    expect(onStageTap).toHaveBeenCalledTimes(1);
  });
});

describe('SnapSheet 3-Detent Bottom Sheet & Swipe Stepping', () => {
  it('steps detents deterministically via stepSheetDetent and resolveSwipeDetent', () => {
    expect(SHEET_DETENT_ORDER).toEqual(['collapsed', 'peek', 'half', 'full']);
    expect(SHEET_SWIPE_THRESHOLD_PX).toBe(24);

    expect(stepSheetDetent('collapsed', 'up')).toBe('peek');
    expect(stepSheetDetent('peek', 'up')).toBe('half');
    expect(stepSheetDetent('half', 'up')).toBe('full');
    expect(stepSheetDetent('full', 'up')).toBe('full');

    expect(stepSheetDetent('full', 'down')).toBe('half');
    expect(stepSheetDetent('half', 'down')).toBe('peek');
    expect(stepSheetDetent('peek', 'down')).toBe('collapsed');
    expect(stepSheetDetent('collapsed', 'down')).toBe('collapsed');

    // Threshold jitter does not step
    expect(resolveSwipeDetent('peek', 400, 390)).toBe('peek');
    expect(resolveSwipeDetent('peek', 400, 412)).toBe('peek');

    // Upward / downward swipes beyond threshold step cleanly
    expect(resolveSwipeDetent('peek', 400, 360)).toBe('half');
    expect(resolveSwipeDetent('half', 300, 340)).toBe('peek');
  });

  it('renders all 4 detents across all 3 themes with chevron direction and close action', () => {
    for (const theme of ALL_THEMES) {
      for (const detent of SHEET_DETENT_ORDER) {
        const props: SnapSheetProps = {
          theme,
          detent,
          onDetentChange: () => {},
          title: 'Agent Inspector',
          headerExtra: <span data-testid="sheet-badge">READY</span>,
          onClose: () => {},
          dockClearance: detent !== 'collapsed',
        };

        const html = renderToStaticMarkup(
          <SnapSheet {...props}>
            <div>Sheet Body Content</div>
          </SnapSheet>,
        );

        expect(html).toContain('data-testid="snap-sheet"');
        expect(html).toContain(`data-sheet-detent="${detent}"`);
        expect(html).toContain(`data-theme="${theme}"`);
        expect(html).toContain('data-testid="sheet-handle"');
        expect(html).toContain('data-testid="sheet-detent-toggle"');
        expect(html).toContain('data-testid="sheet-close-btn"');
        expect(html).toContain('Agent Inspector');
        expect(html).toContain('Sheet Body Content');
        expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(html)).toBe(false);

        if (detent === 'full') {
          expect(html).toContain('data-vector-icon="ui_chevron_down"');
        } else {
          expect(html).toContain('data-vector-icon="ui_chevron_up"');
        }

        if (detent === 'collapsed') {
          expect(html).toContain('aria-hidden="true"');
        } else {
          expect(html).toContain('aria-hidden="false"');
        }
      }
    }
  });

  it('handles chevron button click, close click, pointer swipe, and touch swipe on sheet-handle', () => {
    const transitions: SheetDetent[] = [];
    const onClose = vi.fn();

    const peekTree = SnapSheet({
      theme: 'daylight',
      detent: 'peek',
      onDetentChange: (next) => transitions.push(next),
      title: 'Squads',
      onClose,
      className: 'custom-sheet',
    });

    // 1. Chevron toggle from peek -> half
    const toggleBtn = findElementByProp(peekTree, 'data-testid', 'sheet-detent-toggle');
    (toggleBtn!.props.onClick as () => void)();
    expect(transitions).toEqual(['half']);

    // 2. Close button
    const closeBtn = findElementByProp(peekTree, 'data-testid', 'sheet-close-btn');
    (closeBtn!.props.onClick as () => void)();
    expect(onClose).toHaveBeenCalledTimes(1);

    // 3. Pointer upward swipe on sheet-handle (peek -> half)
    const handleEl = findElementByProp(peekTree, 'data-testid', 'sheet-handle');
    const mockHandleTarget = {
      setPointerCapture: vi.fn(),
      releasePointerCapture: vi.fn(),
    };
    (handleEl!.props.onPointerDown as (ev: unknown) => void)({
      clientY: 500,
      pointerId: 1,
      currentTarget: mockHandleTarget,
    });
    (handleEl!.props.onPointerUp as (ev: unknown) => void)({
      clientY: 440,
      pointerId: 1,
      currentTarget: mockHandleTarget,
    });
    expect(transitions).toEqual(['half', 'half']);
    expect(mockHandleTarget.setPointerCapture).toHaveBeenCalledWith(1);
    expect(mockHandleTarget.releasePointerCapture).toHaveBeenCalledWith(1);

    // 4. Pointer cancel clears origin without firing onDetentChange
    (handleEl!.props.onPointerDown as (ev: unknown) => void)({
      clientY: 500,
      pointerId: 2,
      currentTarget: mockHandleTarget,
    });
    (handleEl!.props.onPointerCancel as (ev: unknown) => void)({
      pointerId: 2,
      currentTarget: mockHandleTarget,
    });
    (handleEl!.props.onPointerUp as (ev: unknown) => void)({
      clientY: 400,
      pointerId: 2,
      currentTarget: mockHandleTarget,
    });
    expect(transitions).toHaveLength(2);

    // 5. Touch downward swipe on full sheet (full -> half)
    const fullTree = SnapSheet({
      theme: 'watercolor',
      detent: 'full',
      onDetentChange: (next) => transitions.push(next),
    });
    const fullHandle = findElementByProp(fullTree, 'data-testid', 'sheet-handle');
    const touchTarget = {};
    (fullHandle!.props.onTouchStart as (ev: unknown) => void)({
      touches: [{ clientY: 160 }],
      currentTarget: touchTarget,
    });
    (fullHandle!.props.onTouchEnd as (ev: unknown) => void)({
      changedTouches: [{ clientY: 230 }],
      currentTarget: touchTarget,
    });
    expect(transitions).toEqual(['half', 'half', 'half']);
  });
});

describe('Portrait Isometric Camera Framing (portraitFraming.ts)', () => {
  it('computes 390x844 portrait framing capped at 2.4x auto-fit and clamps manual/follow zoom to [0.58, 4.0]', () => {
    expect(PORTRAIT_MIN_ZOOM).toBe(0.58);
    expect(PORTRAIT_AUTO_FIT_MAX_ZOOM).toBe(2.4);
    expect(PORTRAIT_MAX_ZOOM).toBe(4.0);
    expect(PORTRAIT_TOP_BAR_HEIGHT).toBe(44);
    expect(PORTRAIT_DOCK_HEIGHT).toBe(64);
    expect(PORTRAIT_PEEK_SHEET_HEIGHT).toBe(110);
    expect(PORTRAIT_BREAKPOINT_PX).toBe(768);

    // 2x2 Quad layout on 390x844 frames naturally > 1.85x and <= PORTRAIT_AUTO_FIT_MAX_ZOOM (2.4)
    const quadBounds = computeRoomsWorldBounds(PRESET_LAYOUTS.quad);
    expect(quadBounds.maxX - quadBounds.minX).toBeGreaterThan(680);
    const quadFrame: PortraitCameraFrame = computePortraitCamera(quadBounds, 390, 844);
    expect(quadFrame.zoom).toBeGreaterThan(1.85);
    expect(quadFrame.zoom).toBeLessThanOrEqual(PORTRAIT_AUTO_FIT_MAX_ZOOM);
    expect(Number.isFinite(quadFrame.panX)).toBe(true);
    expect(Number.isFinite(quadFrame.panY)).toBe(true);

    // 6-room Campus (mega) layout fits cleanly between [0.58, 2.4]
    const megaBounds = computeRoomsWorldBounds(PRESET_LAYOUTS.mega);
    const megaFrame = computePortraitCamera(megaBounds, 390, 844);
    expect(megaFrame.zoom).toBeGreaterThanOrEqual(PORTRAIT_MIN_ZOOM);
    expect(megaFrame.zoom).toBeLessThan(PORTRAIT_AUTO_FIT_MAX_ZOOM);

    // Sheet open in peek / half shifts panY upward so room stays framed above sheet
    const optsWithSheet: PortraitFramingOptions = {
      sheetHeightPx: PORTRAIT_PEEK_SHEET_HEIGHT,
    };
    const peekSheetFrame = computePortraitCamera(megaBounds, 390, 844, optsWithSheet);
    expect(peekSheetFrame.panY).toBeLessThan(megaFrame.panY);

    // Huge bounds clamp at PORTRAIT_MIN_ZOOM (0.58)
    const hugeBounds: IsoStageBounds = { minX: -2000, maxX: 2000, minY: -1200, maxY: 1200 };
    const minClamped = computePortraitCamera(hugeBounds, 390, 844);
    expect(minClamped.zoom).toBe(PORTRAIT_MIN_ZOOM);

    // Tiny / empty bounds clamp at PORTRAIT_AUTO_FIT_MAX_ZOOM (2.4) rather than over-zooming to 4.0
    const emptyBounds = computeRoomsWorldBounds([]);
    const maxClamped = computePortraitCamera(emptyBounds, 390, 844);
    expect(maxClamped.zoom).toBe(PORTRAIT_AUTO_FIT_MAX_ZOOM);

    // Follow-Agent camera helper preserves manual zoom up to 4.0 and clamps [0.58, 4.0]
    const center = getRoomsCenterUV(PRESET_LAYOUTS.quad);
    const agentPt = wPt(3.0, 4.5, 0, center);
    const followClose = computeFollowAgentCamera(agentPt, 3.2, 390, 844);
    expect(followClose.zoom).toBe(3.2);
    expect(followClose.panX).toBeCloseTo(-agentPt.x * 3.2, 1);

    const followHigh = computeFollowAgentCamera(agentPt, 5.2, 390, 844);
    expect(followHigh.zoom).toBe(PORTRAIT_MAX_ZOOM);
    expect(followHigh.panX).toBeCloseTo(-agentPt.x * PORTRAIT_MAX_ZOOM, 1);

    const followLow = computeFollowAgentCamera(agentPt, 0.3, 390, 844);
    expect(followLow.zoom).toBe(PORTRAIT_MIN_ZOOM);
  });
});

describe('AgentSprite Selected-Only Ring, Floor Dot & AgentHitTarget', () => {
  const center = getRoomsCenterUV(PRESET_LAYOUTS.quad);

  it('renders transparent r=22 AgentHitTarget with data-agent, stage-agent testid, and click/pointer handlers', () => {
    const onSelect = vi.fn();
    const onClick = vi.fn();
    const onPointerDown = vi.fn();

    const hitProps: AgentHitTargetProps = {
      ag: makeMockAgent('miro', 'sit_sofa'),
      center,
      onSelect,
      onClick,
      onPointerDown,
    };

    const svgHtml = renderToStaticMarkup(
      <svg>
        <AgentHitTarget {...hitProps} />
      </svg>,
    );
    expect(svgHtml).toContain('r="22"');
    expect(svgHtml).toContain('fill="transparent"');
    expect(svgHtml).toContain('data-agent="miro"');
    expect(svgHtml).toContain('data-testid="stage-agent-miro"');
    expect(svgHtml).toContain('cursor-pointer');

    const hitTree = AgentHitTarget({
      id: 'zoe',
      x: 42,
      y: -18,
      onSelect,
      onClick,
      onPointerDown,
    });
    const hitEl = findElementByProp(hitTree, 'data-testid', 'stage-agent-zoe');
    expect(hitEl).not.toBeNull();
    (hitEl!.props.onClick as (ev: unknown) => void)({ type: 'click' });
    (hitEl!.props.onPointerDown as (ev: unknown) => void)({ type: 'pointerdown' });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('zoe', { type: 'click' });
    expect(onPointerDown).toHaveBeenCalledTimes(1);
  });

  it('preserves default AgentNamePill behavior and swaps unselected pills to AgentHitTarget when selectedOnly=true', () => {
    const ag = makeMockAgent('kai', 'sit_desk');
    const loadout = createDefaultLoadout('kai');

    const defaultUnselectedProps: AgentNamePillProps = {
      ag,
      loadout,
      T: THEMES.cyber,
      center,
      isSelected: false,
      onSelect: () => {},
    };

    const defaultHtml = renderToStaticMarkup(
      <svg>
        <AgentNamePill {...defaultUnselectedProps} />
      </svg>,
    );
    expect(defaultHtml).toContain('Kai');
    expect(defaultHtml).toContain('data-agent="kai"');
    expect(defaultHtml).toContain('data-testid="stage-agent-kai"');

    const selectedOnlyUnselectedHtml = renderToStaticMarkup(
      <svg>
        <AgentNamePill {...defaultUnselectedProps} selectedOnly />
      </svg>,
    );
    expect(selectedOnlyUnselectedHtml).not.toContain('Kai');
    expect(selectedOnlyUnselectedHtml).toContain('r="22"');
    expect(selectedOnlyUnselectedHtml).toContain('fill="transparent"');
    expect(selectedOnlyUnselectedHtml).toContain('data-agent="kai"');
    expect(selectedOnlyUnselectedHtml).toContain('data-testid="stage-agent-kai"');

    const selectedOnlyActiveHtml = renderToStaticMarkup(
      <svg>
        <AgentNamePill {...defaultUnselectedProps} isSelected selectedOnly />
      </svg>,
    );
    expect(selectedOnlyActiveHtml).toContain('Kai');
  });

  it('renders showSelectionRing and 3px role-colored showFloorDot across poses and themes without altering defaults', () => {
    expect(Object.keys(ROLES_SPEC)).toHaveLength(5);

    const poses: AgentPose[] = ['sit_desk', 'sit_sofa', 'stand_mug'];
    for (const theme of ALL_THEMES) {
      const T = THEMES[theme];
      for (const pose of poses) {
        const ag = makeMockAgent('ara', pose);
        expect(getAgentDepth(ag)).toBeGreaterThan(0);
        const loadout = createDefaultLoadout('ara');

        // Default unselected: no selection ring, no floor dot
        const defaultProps: AgentSpriteProps = {
          ag,
          loadout,
          T,
          center,
          isSelected: false,
          onSelect: () => {},
          onHoverTip: () => {},
          onHideTip: () => {},
        };
        const defaultHtml = renderToStaticMarkup(
          <svg>
            <AgentSprite {...defaultProps} />
          </svg>,
        );
        expect(defaultHtml).not.toContain('data-selection-ring="true"');
        expect(defaultHtml).not.toContain('data-floor-dot="true"');

        // Mobile variant: showSelectionRing + showFloorDot
        const mobileVariantHtml = renderToStaticMarkup(
          <svg>
            <AgentSprite {...defaultProps} showSelectionRing showFloorDot />
          </svg>,
        );
        expect(mobileVariantHtml).toContain('data-selection-ring="true"');
        expect(mobileVariantHtml).toContain('data-floor-dot="true"');
        expect(mobileVariantHtml).toContain('r="3"');
        expect(mobileVariantHtml).toContain(ROLES_SPEC[loadout.role].color);
        expect(mobileVariantHtml).toContain(`stroke="${T.ink}"`);
      }
    }
  });
});

describe('CSS Freeze Gate, Safe-Area Rules & Zero-Store Presentational Isolation', () => {
  it('defines body[data-freeze="true"] disabling animations and transitions alongside safe-area rules in src/index.css', () => {
    const cssPath = path.join(REPO_ROOT, 'apps/studio/src/index.css');
    const css = fs.readFileSync(cssPath, 'utf8');

    expect(css).toContain('body[data-freeze="true"] *');
    expect(css).toContain('body[data-freeze="true"] *::before');
    expect(css).toContain('body[data-freeze="true"] *::after');
    expect(css).toContain('animation: none !important;');
    expect(css).toContain('transition: none !important;');
    expect(css).toContain('env(safe-area-inset-top');
    expect(css).toContain('env(safe-area-inset-bottom');
    expect(css).toContain('.mobile-top-bar');
    expect(css).toContain('.mobile-dock');
    expect(css).toContain('.mobile-dock-hero');
    expect(css).toContain('.snap-sheet[data-sheet-detent="peek"]');
    expect(css).toContain('.snap-sheet[data-sheet-detent="half"]');
    expect(css).toContain('.snap-sheet[data-sheet-detent="full"]');
  });

  it('keeps Phase 1 mobile files free of store imports, innerHTML, and non-ASCII characters', () => {
    const mobileFiles = [
      'apps/studio/src/components/mobile/MobileTopBar.tsx',
      'apps/studio/src/components/mobile/MobileDock.tsx',
      'apps/studio/src/components/mobile/SnapSheet.tsx',
      'apps/studio/src/engine/portraitFraming.ts',
    ];

    for (const relPath of mobileFiles) {
      const source = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      expect(source, `${relPath} must not import workspace store`).not.toContain('store/');
      expect(source, `${relPath} must not reference dangerouslySetInnerHTML`).not.toContain(
        'dangerouslySetInnerHTML',
      );
      expect(source, `${relPath} must not mutate innerHTML`).not.toContain('innerHTML');
      expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(source)).toBe(false);
      expect(/^[\x00-\x7F]*$/.test(source), `${relPath} must remain pure 7-bit ASCII`).toBe(true);
    }
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TEAM_ICON_MAP } from '../../../engine/icons';
import { THEMES } from '../../../engine/themes';
import type { DesktopInspectorTab, ThemeId } from '../../../engine/types';
import {
  BottomCommandDock,
  type BottomCommandDockProps,
} from '../BottomCommandDock';
import {
  EnvironmentIsland,
  type EnvironmentIslandProps,
} from '../EnvironmentIsland';
import {
  FloatingInspectorDock,
  type FloatingInspectorDockProps,
} from '../FloatingInspectorDock';
import {
  StudioSquadIsland,
  type StudioSquadIslandProps,
} from '../StudioSquadIsland';

const ALL_THEMES: ThemeId[] = ['daylight', 'cyber', 'watercolor'];

const ALL_INSPECTOR_TABS: DesktopInspectorTab[] = ['inspector', 'outputs', 'roster'];

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../../..');

const FORBIDDEN_EMOJI_OR_SYMBOL_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2190\\u2192\\u21BB\\u2212\\u23F0\\u25CB\\u25CF\\u2600\\u2615\\u26A0\\u26A1\\u2713\\u2715\\u2726]',
  ].join('|'),
  'u',
);

const FORBIDDEN_LEGACY_LABELS = [
  'Chat Rooms',
  'Build Roadmap',
  'Step 2+',
  '2.5D',
  '01 Warm Daylight',
  '03 Cyber Neon',
  '04 Botanical Watercolor',
] as const;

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

describe('StudioSquadIsland (Zone 1 - Top-Left)', () => {
  it('renders brand emblem, squad pill, legacy IDs, and collapsible drawer across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      for (const drawerOpen of [false, true]) {
        const props: StudioSquadIslandProps = {
          theme,
          squadTitle: 'Marketing team',
          squadIcon: TEAM_ICON_MAP.mkt,
          activeAgentCount: 5,
          maxAgentCount: 10,
          clockText: '14 : 25',
          drawerOpen,
          onToggleDrawer: () => {},
          className: 'zone-top-left',
        };

        const html = renderToStaticMarkup(
          <StudioSquadIsland {...props}>
            <div data-testid="mock-squad-content">Squad Preset List</div>
          </StudioSquadIsland>,
        );

        expect(html).toContain('data-testid="desktop-studio-island"');
        expect(html).toContain(`data-drawer-open="${String(drawerOpen)}"`);
        expect(html).toContain(`data-theme="${theme}"`);
        expect(html).toContain('desktop-island');
        expect(html).toContain('zone-top-left');
        expect(html).toContain('data-vector-icon="brand_neuet_studio"');
        expect(html).toContain('Neuet Studio');
        expect(html).toContain('data-testid="desktop-squad-toggle"');
        expect(html).toContain(`aria-expanded="${String(drawerOpen)}"`);
        expect(html).toContain('data-vector-icon="team_mkt"');
        expect(html).toContain('id="stageTeamTitle"');
        expect(html).toContain('Marketing team');
        expect(html).toContain('id="activeAgentCountPill"');
        expect(html).toContain('5/10');
        expect(html).toContain('id="liveClock"');
        expect(html).toContain('14 : 25');
        expect(html).toContain(THEMES[theme].ink);
        expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(html)).toBe(false);

        if (drawerOpen) {
          expect(html).toContain('data-vector-icon="ui_chevron_left"');
          expect(html).toContain('data-testid="desktop-squad-drawer"');
          expect(html).toContain('desktop-island-drawer');
          expect(html).toContain('Squad Preset List');
        } else {
          expect(html).toContain('data-vector-icon="ui_chevron_right"');
          expect(html).not.toContain('data-testid="desktop-squad-drawer"');
          expect(html).not.toContain('Squad Preset List');
        }
      }
    }
  });

  it('supports custom activeAgentCountLabel and invokes onToggleDrawer on click', () => {
    const onToggleDrawer = vi.fn();
    const tree = StudioSquadIsland({
      theme: 'cyber',
      squadTitle: 'Dev & QA team',
      squadIcon: TEAM_ICON_MAP.dev,
      activeAgentCount: 10,
      activeAgentCountLabel: '10 / 10',
      clockText: '16 : 42',
      drawerOpen: false,
      onToggleDrawer,
    });

    const toggleBtn = findElementByProp(tree, 'data-testid', 'desktop-squad-toggle');
    expect(toggleBtn).not.toBeNull();
    (toggleBtn!.props.onClick as () => void)();
    expect(onToggleDrawer).toHaveBeenCalledTimes(1);

    const html = renderToStaticMarkup(tree);
    expect(html).toContain('10 / 10');
  });
});

describe('EnvironmentIsland (Zone 2 - Top-Right)', () => {
  it('renders clean Daylight/Cyber/Watercolor theme pills, Space Edit, Roles, Help popover, and Build panel across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      const closedProps: EnvironmentIslandProps = {
        theme,
        buildOpen: false,
        helpOpen: false,
        onSwitchTheme: () => {},
        onToggleBuild: () => {},
        onOpenDex: () => {},
        onToggleHelp: () => {},
      };

      const closedHtml = renderToStaticMarkup(<EnvironmentIsland {...closedProps} />);
      expect(closedHtml).toContain('data-testid="desktop-environment-island"');
      expect(closedHtml).toContain('data-testid="desktop-environment-bar"');
      expect(closedHtml).toContain('data-build-open="false"');
      expect(closedHtml).toContain(`data-theme="${theme}"`);
      expect(closedHtml).toContain('desktop-island');
      expect(closedHtml).toContain('id="themeBtn-daylight"');
      expect(closedHtml).toContain('id="themeBtn-cyber"');
      expect(closedHtml).toContain('id="themeBtn-watercolor"');
      expect(closedHtml).toContain('>Daylight<');
      expect(closedHtml).toContain('>Cyber<');
      expect(closedHtml).toContain('>Watercolor<');
      expect(closedHtml).toMatch(new RegExp(`id="themeBtn-${theme}"[^>]*aria-pressed="true"`));
      expect(closedHtml).toContain('data-testid="desktop-space-edit-toggle"');
      expect(closedHtml).toContain('id="topSpliceBtnText">Edit Space<');
      expect(closedHtml).toContain('data-testid="desktop-dex-btn"');
      expect(closedHtml).toContain('id="synergyDexBtnLabel">Roles<');
      expect(closedHtml).toContain('data-testid="desktop-help-toggle"');
      expect(closedHtml).toContain('aria-label="Controls and keyboard shortcuts"');
      expect(closedHtml).toContain('data-vector-icon="ui_help"');
      expect(closedHtml).not.toContain('data-testid="desktop-help-popover"');
      expect(closedHtml).not.toContain('data-testid="desktop-build-panel"');
      expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(closedHtml)).toBe(false);

      const openHtml = renderToStaticMarkup(
        <EnvironmentIsland
          theme={theme}
          buildOpen
          helpOpen
          onSwitchTheme={() => {}}
          onToggleBuild={() => {}}
          onOpenDex={() => {}}
          onToggleHelp={() => {}}
          buildControlsSlot={<div data-testid="mock-build-controls">Floorplan Presets</div>}
          connectedModulesSlot={<div data-testid="mock-connected-modules">Connected Modules</div>}
          className="zone-top-right"
        />,
      );

      expect(openHtml).toContain('data-build-open="true"');
      expect(openHtml).toContain('id="topSpliceBtnText">Done<');
      expect(openHtml).toContain('id="synergyDexBtnLabel">Roles<');
      expect(openHtml).toContain('data-testid="desktop-help-popover"');
      expect(openHtml).toContain('Click floor or Agent to walk or inspect');
      expect(openHtml).toContain('Drag to pan');
      expect(openHtml).toContain('Scroll wheel to zoom');
      expect(openHtml).toContain('Toggle Squads');
      expect(openHtml).toContain('Toggle Inspector');
      expect(openHtml).toContain('Close overlays');
      expect(openHtml).toContain('data-testid="desktop-build-panel"');
      expect(openHtml).toContain('id="editModeBanner"');
      expect(openHtml).toContain('data-testid="desktop-space-edit-done"');
      expect(openHtml).toContain('Floorplan Presets');
      expect(openHtml).toContain('Connected Modules');
      expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(openHtml)).toBe(false);
    }
  });

  it('dispatches theme switch, Space Edit toggle/done, Dex open, and Help toggle callbacks accurately', () => {
    const onSwitchTheme = vi.fn();
    const onToggleBuild = vi.fn();
    const onDoneBuild = vi.fn();
    const onOpenDex = vi.fn();
    const onToggleHelp = vi.fn();

    const tree = EnvironmentIsland({
      theme: 'daylight',
      buildOpen: true,
      helpOpen: false,
      onSwitchTheme,
      onToggleBuild,
      onDoneBuild,
      onOpenDex,
      onToggleHelp,
      spaceEditLabel: 'Finish Edit',
      dexLabel: 'Synergy Dex (5/9)',
      editBannerText: 'Custom Space Edit Banner',
    });

    (findElementByProp(tree, 'id', 'themeBtn-watercolor')!.props.onClick as () => void)();
    expect(onSwitchTheme).toHaveBeenCalledWith('watercolor');

    (
      findElementByProp(tree, 'data-testid', 'desktop-space-edit-toggle')!.props
        .onClick as () => void
    )();
    expect(onToggleBuild).toHaveBeenCalledTimes(1);

    (
      findElementByProp(tree, 'data-testid', 'desktop-space-edit-done')!.props
        .onClick as () => void
    )();
    expect(onDoneBuild).toHaveBeenCalledTimes(1);

    (findElementByProp(tree, 'data-testid', 'desktop-dex-btn')!.props.onClick as () => void)();
    expect(onOpenDex).toHaveBeenCalledTimes(1);

    (findElementByProp(tree, 'data-testid', 'desktop-help-toggle')!.props.onClick as () => void)();
    expect(onToggleHelp).toHaveBeenCalledTimes(1);

    // Fallback: when onDoneBuild is omitted, Done button delegates to onToggleBuild
    const fallbackTree = EnvironmentIsland({
      theme: 'cyber',
      buildOpen: true,
      helpOpen: false,
      onSwitchTheme,
      onToggleBuild,
      onOpenDex,
      onToggleHelp,
    });
    (
      findElementByProp(fallbackTree, 'data-testid', 'desktop-space-edit-done')!.props
        .onClick as () => void
    )();
    expect(onToggleBuild).toHaveBeenCalledTimes(2);
  });
});

describe('FloatingInspectorDock (Zone 3 - Right Floating Island)', () => {
  it('renders collapsed expand pill and open ViewSwitcherPopover with Inspector/Outputs/Roster across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      const collapsedProps: FloatingInspectorDockProps = {
        theme,
        open: false,
        activeTab: 'inspector',
        activeAgentCount: 5,
        onOpenChange: () => {},
        onTabChange: () => {},
        inspectorSlot: <div>Inspector Content</div>,
        outputsSlot: <div>Outputs Content</div>,
        rosterSlot: <div>Roster Content</div>,
      };

      const collapsedHtml = renderToStaticMarkup(<FloatingInspectorDock {...collapsedProps} />);
      expect(collapsedHtml).toContain('data-testid="desktop-inspector-dock"');
      expect(collapsedHtml).toContain('data-inspector-open="false"');
      expect(collapsedHtml).toContain('data-inspector-tab="inspector"');
      expect(collapsedHtml).toContain(`data-theme="${theme}"`);
      expect(collapsedHtml).toContain('desktop-inspector-dock');
      expect(collapsedHtml).toContain('data-testid="desktop-inspector-expand"');
      expect(collapsedHtml).toContain('aria-label="Open inspector dock"');
      expect(collapsedHtml).toContain('data-vector-icon="ui_chevron_left"');
      expect(collapsedHtml).not.toContain('role="tablist"');
      expect(collapsedHtml).not.toContain('Inspector Content');
      expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(collapsedHtml)).toBe(false);

      for (const tab of ALL_INSPECTOR_TABS) {
        const openHtml = renderToStaticMarkup(
          <FloatingInspectorDock
            theme={theme}
            open
            activeTab={tab}
            activeAgentCount={7}
            maxAgentCount={10}
            pendingGateCount={tab === 'outputs' ? 0 : 1}
            outputCount={3}
            onOpenChange={() => {}}
            onTabChange={() => {}}
            onClickGateBadge={() => {}}
            inspectorSlot={<div data-testid="slot-inspector">Inspector Slot Body</div>}
            outputsSlot={<div data-testid="slot-outputs">Outputs Slot Body</div>}
            rosterSlot={<div data-testid="slot-roster">Roster Slot Body</div>}
            className="zone-right-dock"
          />,
        );

        expect(openHtml).toContain('data-inspector-open="true"');
        expect(openHtml).toContain(`data-inspector-tab="${tab}"`);
        expect(openHtml).not.toContain('role="tablist"');
        expect(openHtml).not.toContain('data-testid="desktop-tab-inspector"');
        expect(openHtml).toContain('data-testid="view-switcher"');
        expect(openHtml).toContain('data-testid="view-switcher-trigger"');
        expect(openHtml).toContain('data-testid="desktop-inspector-collapse"');
        expect(openHtml).toContain('aria-label="Collapse inspector dock"');
        expect(openHtml).toContain('data-vector-icon="ui_chevron_right"');
        expect(openHtml).toContain('role="tabpanel"');
        expect(openHtml).toContain('min-h-0 flex-1 overflow-y-auto');
        expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(openHtml)).toBe(false);

        if (tab === 'inspector') {
          expect(openHtml).toContain('Switch studio view: Inspector');
          expect(openHtml).toContain('data-testid="view-switcher-gate-pill"');
          expect(openHtml).toContain('Inspector Slot Body');
          expect(openHtml).not.toContain('Outputs Slot Body');
          expect(openHtml).not.toContain('Roster Slot Body');
        } else if (tab === 'outputs') {
          expect(openHtml).toContain('Switch studio view: Outputs');
          expect(openHtml).toContain('Outputs Slot Body');
          expect(openHtml).not.toContain('Inspector Slot Body');
          expect(openHtml).not.toContain('Roster Slot Body');
        } else {
          expect(openHtml).toContain('Switch studio view: Roster');
          expect(openHtml).toContain('data-testid="view-switcher-gate-pill"');
          expect(openHtml).toContain('Roster Slot Body');
          expect(openHtml).not.toContain('Inspector Slot Body');
        }
      }
    }
  });
});

describe('BottomCommandDock (Single-Row Bottom-Center Command & Camera Dock)', () => {
  it('renders commandSlot alongside Reset, Follow, ASCII -/+ zoom steppers, and Detail zoom across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      const props: BottomCommandDockProps = {
        theme,
        commandSlot: (
          <div data-testid="mock-command-composer">
            <span>@Squad</span>
          </div>
        ),
        onResetCamera: () => {},
        followSelected: theme === 'cyber',
        canFollow: theme !== 'watercolor',
        onToggleFollow: () => {},
        onZoomOut: () => {},
        onZoomIn: () => {},
        onZoomDetail: () => {},
        zoomPercent: theme === 'daylight' ? 125 : undefined,
        className: 'zone-bottom-dock',
      };

      const html = renderToStaticMarkup(<BottomCommandDock {...props} />);
      expect(html).toContain('data-testid="desktop-bottom-dock"');
      expect(html).toContain(`data-theme="${theme}"`);
      expect(html).toContain('aria-label="Workflow and camera controls"');
      expect(html).toContain('desktop-bottom-dock');
      expect(html).not.toContain('desktop-bottom-dock--two-row');
      expect(html).not.toContain('data-testid="quick-dispatch-bar"');
      expect(html).toContain('data-testid="mock-command-composer"');
      expect(html).toContain('data-testid="desktop-camera-reset"');
      expect(html).toContain('aria-label="Reset camera view"');
      expect(html).toContain('data-vector-icon="ui_reset_view"');
      expect(html).toContain('data-testid="desktop-follow-toggle"');
      expect(html).toContain('aria-label="Follow selected agent"');
      expect(html).toContain('data-vector-icon="ui_follow"');
      expect(html).toContain('data-testid="desktop-zoom-out"');
      expect(html).toContain('>-<');
      expect(html).toContain('data-testid="desktop-zoom-detail"');
      expect(html).toContain(theme === 'daylight' ? '125%' : '140% Detail');
      expect(html).toContain('data-testid="desktop-zoom-in"');
      expect(html).toContain('>+<');
      expect(html).not.toContain('Edit Space');
      expect(html).not.toContain('Manage team');
      expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(html)).toBe(false);

      if (theme === 'watercolor') {
        expect(html).toMatch(/data-testid="desktop-follow-toggle"[^>]*disabled=""/);
      }
    }
  });

  it('invokes camera reset, follow guard, zoom out, zoom detail, and zoom in callbacks', () => {
    const onResetCamera = vi.fn();
    const onToggleFollow = vi.fn();
    const onZoomOut = vi.fn();
    const onZoomDetail = vi.fn();
    const onZoomIn = vi.fn();

    const tree = BottomCommandDock({
      theme: 'daylight',
      onResetCamera,
      followSelected: false,
      canFollow: true,
      onToggleFollow,
      onZoomOut,
      onZoomIn,
      onZoomDetail,
      detailLabel: '140% Focus',
    });

    (findElementByProp(tree, 'data-testid', 'desktop-camera-reset')!.props.onClick as () => void)();
    (findElementByProp(tree, 'data-testid', 'desktop-follow-toggle')!.props.onClick as () => void)();
    (findElementByProp(tree, 'data-testid', 'desktop-zoom-out')!.props.onClick as () => void)();
    (findElementByProp(tree, 'data-testid', 'desktop-zoom-detail')!.props.onClick as () => void)();
    (findElementByProp(tree, 'data-testid', 'desktop-zoom-in')!.props.onClick as () => void)();

    expect(onResetCamera).toHaveBeenCalledTimes(1);
    expect(onToggleFollow).toHaveBeenCalledTimes(1);
    expect(onZoomOut).toHaveBeenCalledTimes(1);
    expect(onZoomDetail).toHaveBeenCalledTimes(1);
    expect(onZoomIn).toHaveBeenCalledTimes(1);

    // Disabled follow button does not fire onToggleFollow
    const disabledTree = BottomCommandDock({
      theme: 'cyber',
      onResetCamera,
      followSelected: false,
      canFollow: false,
      onToggleFollow,
      onZoomOut,
      onZoomIn,
      onZoomDetail,
    });
    (
      findElementByProp(disabledTree, 'data-testid', 'desktop-follow-toggle')!.props
        .onClick as () => void
    )();
    expect(onToggleFollow).toHaveBeenCalledTimes(1);

    // Phase B controls: Timeline toggle, + Prompt reclaim, Return to Live, corridorCompact
    const onToggleTimeline = vi.fn();
    const onReclaimPrompt = vi.fn();
    const onReturnToLive = vi.fn();
    const reclaimTree = BottomCommandDock({
      theme: 'daylight',
      timelineOpen: false,
      onToggleTimeline,
      commandDispatchLocked: true,
      hasActiveReplay: true,
      replayPaused: true,
      onReclaimPrompt,
      onReturnToLive,
      corridorCompact: false,
      onResetCamera,
      followSelected: false,
      canFollow: true,
      onToggleFollow,
      onZoomOut,
      onZoomIn,
      onZoomDetail,
    });

    (
      findElementByProp(reclaimTree, 'data-testid', 'desktop-timeline-toggle')!.props
        .onClick as () => void
    )();
    (
      findElementByProp(reclaimTree, 'data-testid', 'desktop-reclaim-prompt-btn')!.props
        .onClick as () => void
    )();
    (
      findElementByProp(reclaimTree, 'data-testid', 'desktop-replay-return-live-btn')!.props
        .onClick as () => void
    )();
    expect(onToggleTimeline).toHaveBeenCalledTimes(1);
    expect(onReclaimPrompt).toHaveBeenCalledTimes(1);
    expect(onReturnToLive).toHaveBeenCalledTimes(1);

    const compactHtml = renderToStaticMarkup(
      <BottomCommandDock
        theme="watercolor"
        timelineOpen
        onToggleTimeline={() => {}}
        commandDispatchLocked
        hasActiveReplay
        replayPaused={false}
        onReclaimPrompt={() => {}}
        onReturnToLive={() => {}}
        corridorCompact
        onResetCamera={() => {}}
        followSelected={false}
        canFollow
        onToggleFollow={() => {}}
        onZoomOut={() => {}}
        onZoomIn={() => {}}
        onZoomDetail={() => {}}
      />,
    );
    expect(compactHtml).toContain('data-corridor-compact="true"');
    expect(compactHtml).toContain('data-testid="desktop-reclaim-prompt-btn"');
    expect(compactHtml).not.toContain('data-testid="desktop-replay-return-live-btn"');
  });
});

describe('Composite Uniqueness, Glossary Cleanliness, Zero-Store & CSS Audit', () => {
  it('renders all 4 islands together with unique DOM IDs and zero banned legacy copy', () => {
    const compositeHtml = renderToStaticMarkup(
      <div>
        <StudioSquadIsland
          theme="cyber"
          squadTitle="Marketing team"
          squadIcon={TEAM_ICON_MAP.mkt}
          activeAgentCount={5}
          clockText="14 : 25"
          drawerOpen
          onToggleDrawer={() => {}}
        >
          <div>Squad Drawer Slot</div>
        </StudioSquadIsland>
        <EnvironmentIsland
          theme="cyber"
          buildOpen
          helpOpen
          onSwitchTheme={() => {}}
          onToggleBuild={() => {}}
          onOpenDex={() => {}}
          onToggleHelp={() => {}}
          buildControlsSlot={<div>Build Slot</div>}
          connectedModulesSlot={<div>Modules Slot</div>}
        />
        <FloatingInspectorDock
          theme="cyber"
          open
          activeTab="inspector"
          activeAgentCount={5}
          onOpenChange={() => {}}
          onTabChange={() => {}}
          inspectorSlot={<div>Inspector Slot</div>}
          rosterSlot={<div>Roster Slot</div>}
        />
        <BottomCommandDock
          theme="cyber"
          commandSlot={
            <div data-testid="mock-command-composer">
              <span>@Squad</span>
            </div>
          }
          onResetCamera={() => {}}
          followSelected={false}
          onToggleFollow={() => {}}
          onZoomOut={() => {}}
          onZoomIn={() => {}}
          onZoomDetail={() => {}}
        />
      </div>,
    );

    // Every id="..." attribute across the entire 4-island composite must be 100% unique
    const allIds = Array.from(compositeHtml.matchAll(/\bid="([^"]+)"/g), (m) => m[1]);
    expect(new Set(allIds).size).toBe(allIds.length);

    const requiredLegacyIds = [
      'stageTeamTitle',
      'activeAgentCountPill',
      'liveClock',
      'themeBtn-daylight',
      'themeBtn-cyber',
      'themeBtn-watercolor',
      'topSpliceBtnText',
      'synergyDexBtnLabel',
      'editModeBanner',
    ];
    for (const id of requiredLegacyIds) {
      expect(allIds).toContain(id);
    }

    for (const banned of FORBIDDEN_LEGACY_LABELS) {
      expect(compositeHtml).not.toContain(banned);
    }
    expect(compositeHtml).not.toMatch(/>\s*(?:01|03|04)\b/);
    expect(FORBIDDEN_EMOJI_OR_SYMBOL_RE.test(compositeHtml)).toBe(false);
  });

  it('keeps all 4 desktop island source files free of store imports, innerHTML, emoji, and non-ASCII characters', () => {
    const desktopFiles = [
      'apps/studio/src/components/desktop/StudioSquadIsland.tsx',
      'apps/studio/src/components/desktop/EnvironmentIsland.tsx',
      'apps/studio/src/components/desktop/FloatingInspectorDock.tsx',
      'apps/studio/src/components/desktop/BottomCommandDock.tsx',
    ];

    for (const relPath of desktopFiles) {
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

  it('defines Ligne Claire floating glass-island classes, safe-area clearance, and freeze gate in src/index.css', () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, 'apps/studio/src/index.css'), 'utf8');

    expect(css).toContain('.desktop-island');
    expect(css).toContain('.desktop-island-drawer');
    expect(css).toContain('.desktop-right-column');
    expect(css).toContain('.desktop-inspector-dock');
    expect(css).toContain('.desktop-bottom-dock');
    expect(css).toContain('.command-target-segment');
    expect(css).toContain('.mobile-stage-command-bar');
    expect(css).toContain('backdrop-filter: blur(12px)');
    expect(css).toContain('1.5px solid var(--ink)');
    expect(css).toContain('env(safe-area-inset-bottom');
    expect(css).toContain('body[data-freeze="true"] .desktop-island');
  });
});

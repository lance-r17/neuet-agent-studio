import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../App';
import { AGENT_ORDER } from '../../../engine/catalog';
import { ALL_VECTOR_ICON_IDS } from '../../../engine/icons';
import {
  PORTRAIT_AUTO_FIT_MAX_ZOOM,
  PORTRAIT_MAX_ZOOM,
  PORTRAIT_MIN_ZOOM,
} from '../../../engine/portraitFraming';
import { parseHarnessParams } from '../../../engine/urlHarness';
import {
  resolveVisibleAppHeight,
  useViewportMode,
} from '../../../hooks/useViewportMode';
import { createWorkspaceStore } from '../../../store/createWorkspaceStore';
import {
  computeMidpointPinchCamera,
  nextPinchZoom,
  TAP_MAX_TRAVEL_PX,
} from '../../stage/stageGestures';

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

function collectDuplicateHtmlIds(html: string): string[] {
  const counts = new Map<string, number>();
  for (const match of html.matchAll(/(?<=\s)id="([^"]+)"/g)) {
    const id = match[1];
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .filter(([, count]) => count > 1)
    .map(([id, count]) => `${id} (${count}x)`);
}

function assertNoLeakedVectorIconTokens(html: string) {
  const visibleText = html.replace(/<[^>]+>/g, ' ');
  for (const iconId of ALL_VECTOR_ICON_IDS) {
    expect(
      visibleText.includes(iconId),
      `Raw VectorIconId "${iconId}" leaked into visible text`,
    ).toBe(false);
  }
}

describe('URL Query Harness (parseHarnessParams & Store Initialization)', () => {
  it('parses all 11 query params cleanly and ignores invalid or malformed inputs without throwing', () => {
    expect(parseHarnessParams('')).toEqual({});
    expect(parseHarnessParams('???&&&=bad')).toEqual({});

    const full = parseHarnessParams(
      '?freeze=1&clock=09:42&theme=watercolor&preset=mega&agent=kai&splice=1&tab=build&detent=half&labels=all&inspector=collapsed&slot=mcp',
    );
    expect(full).toEqual({
      freeze: true,
      clock: '09:42',
      theme: 'watercolor',
      preset: 'mega',
      agent: 'kai',
      splice: true,
      tab: 'build',
      detent: 'half',
      labels: 'all',
      inspector: 'collapsed',
      slot: 'mcp',
    });

    const explicitFalse = parseHarnessParams(
      'freeze=0&splice=false&clock=23:59&labels=selected&inspector=open&slot=protocol',
    );
    expect(explicitFalse).toEqual({
      freeze: false,
      splice: false,
      clock: '23:59',
      labels: 'selected',
      inspector: 'open',
      slot: 'protocol',
    });

    const invalidIgnored = parseHarnessParams(
      '?freeze=maybe&clock=99:99&theme=sepia&preset=octagon&agent=unknown&splice=2&tab=settings&detent=quarter&labels=none&inspector=half&slot=primary',
    );
    expect(invalidIgnored).toEqual({});
  });

  it('maps Desktop floating-island state and URL harness params cleanly while keeping Mobile mappings intact', () => {
    const defaultStore = createWorkspaceStore({ autoAnimate: false });
    try {
      const st = defaultStore.getState();
      expect(st.inspectorOpen).toBe(true);
      expect(st.desktopInspectorTab).toBe('inspector');
      expect(st.squadDrawerOpen).toBe(false);
      expect(st.desktopHelpOpen).toBe(false);
      expect(st.mobileTab).toBe('stage');
      expect(st.sheetDetent).toBe('collapsed');

      defaultStore.actions.toggleSquadDrawer();
      expect(defaultStore.getState().squadDrawerOpen).toBe(true);
      defaultStore.actions.setSquadDrawerOpen(false);
      expect(defaultStore.getState().squadDrawerOpen).toBe(false);

      defaultStore.actions.toggleInspectorOpen();
      expect(defaultStore.getState().inspectorOpen).toBe(false);
      defaultStore.actions.setDesktopInspectorTab('roster');
      expect(defaultStore.getState().desktopInspectorTab).toBe('roster');
      expect(defaultStore.getState().inspectorOpen).toBe(true);
      defaultStore.actions.setInspectorOpen(false);
      expect(defaultStore.getState().inspectorOpen).toBe(false);

      defaultStore.actions.toggleDesktopHelpOpen();
      expect(defaultStore.getState().desktopHelpOpen).toBe(true);
      defaultStore.actions.setSquadDrawerOpen(true);
      defaultStore.actions.closeAllOverlays();
      expect(defaultStore.getState().desktopHelpOpen).toBe(false);
      expect(defaultStore.getState().squadDrawerOpen).toBe(false);
    } finally {
      defaultStore.dispose();
    }

    const collapsedStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?inspector=collapsed'),
    });
    const squadsStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?tab=squads'),
    });
    const buildStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?tab=build'),
    });
    const buildExplicitNoSpliceStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?tab=build&splice=0'),
    });
    const agentStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?agent=kai&tab=agent'),
    });

    try {
      expect(collapsedStore.getState().inspectorOpen).toBe(false);
      expect(collapsedStore.getState().mobileTab).toBe('stage');
      expect(collapsedStore.getState().sheetDetent).toBe('collapsed');

      expect(squadsStore.getState().squadDrawerOpen).toBe(true);
      expect(squadsStore.getState().mobileTab).toBe('squads');
      expect(squadsStore.getState().sheetDetent).toBe('half');

      expect(buildStore.getState().spliceMode).toBe(true);
      expect(buildStore.getState().mobileTab).toBe('build');
      expect(buildStore.getState().sheetDetent).toBe('half');

      expect(buildExplicitNoSpliceStore.getState().spliceMode).toBe(false);

      expect(agentStore.getState().selectedAgentId).toBe('kai');
      expect(agentStore.getState().inspectorOpen).toBe(true);
      expect(agentStore.getState().desktopInspectorTab).toBe('inspector');
      expect(agentStore.getState().mobileTab).toBe('agent');
      expect(agentStore.getState().sheetDetent).toBe('half');
    } finally {
      collapsedStore.dispose();
      squadsStore.dispose();
      buildStore.dispose();
      buildExplicitNoSpliceStore.dispose();
      agentStore.dispose();
    }
  });

  it('initializes createWorkspaceStore from HarnessParams, suppresses freeze toast timers, and tracks followSelectedAgent', () => {
    vi.useFakeTimers();
    try {
      const harness = parseHarnessParams(
        '?freeze=1&clock=09:42&theme=cyber&preset=quad&agent=kai&tab=dex&detent=half&labels=all',
      );
      const store = createWorkspaceStore({
        autoAnimate: true,
        harness,
      });

      const st = store.getState();
      expect(st.freeze).toBe(true);
      expect(st.pinnedClock).toBe('09:42');
      expect(st.theme).toBe('cyber');
      expect(st.presetId).toBe('quad');
      expect(st.selectedAgentId).toBe('kai');
      expect(st.activeAgentIds).toContain('kai');
      expect(st.agents.kai).toBeDefined();
      expect(st.mobileTab).toBe('dex');
      expect(st.sheetDetent).toBe('half');
      expect(st.roleCodexModalOpen).toBe(true);
      expect(st.labelsMode).toBe('all');

      // Under freeze=1, triggered toast remains visible past 2800ms auto-expiry window
      store.actions.switchTheme('daylight');
      expect(store.getState().toast.visible).toBe(true);
      vi.advanceTimersByTime(5000);
      expect(store.getState().toast.visible).toBe(true);

      store.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('handles mobile dock tab choreography, Stage re-tap recenter, Room Picker upper-half pan, and Follow Agent camera tracking', () => {
    let clockMs = 1_000;
    const store = createWorkspaceStore({
      autoAnimate: false,
      now: () => clockMs,
      initialPreset: 'quad',
    });

    try {
      store.actions.setStageViewportSize(390, 736);
      store.actions.framePortraitStage({ width: 390, height: 736, detent: 'collapsed' });
      expect(store.getState().camZoom).toBeGreaterThan(1.85);
      expect(store.getState().camZoom).toBeLessThanOrEqual(PORTRAIT_AUTO_FIT_MAX_ZOOM);

      // Store zoom actions clamp within [0.58, 4.0]
      store.actions.setCamera(0, 0, 5.5);
      expect(store.getState().camZoom).toBe(PORTRAIT_MAX_ZOOM);
      store.actions.stepZoom(0.5);
      expect(store.getState().camZoom).toBe(PORTRAIT_MAX_ZOOM);
      store.actions.setCamera(0, 0, 0.2);
      expect(store.getState().camZoom).toBe(PORTRAIT_MIN_ZOOM);
      store.actions.setCamera(0, 0, 2.2);

      // Opening Build tab opens sheet at half detent
      store.actions.selectMobileTab('build');
      expect(store.getState().mobileTab).toBe('build');
      expect(store.getState().sheetDetent).toBe('half');

      // First tap on Stage collapses sheet without recentering toast
      store.actions.setCamera(220, -140, 2.8);
      store.actions.selectMobileTab('stage');
      expect(store.getState().mobileTab).toBe('stage');
      expect(store.getState().sheetDetent).toBe('collapsed');
      expect(store.getState().camX).toBe(220);

      // Second tap on Stage (while already on stage + collapsed) recenters camera on selectedAgentId and preserves 2.8x zoom
      store.actions.selectMobileTab('stage');
      expect(store.getState().camX).not.toBe(220);
      expect(store.getState().camZoom).toBe(2.8);
      expect(store.getState().toast.text).toContain('Centered camera on Ara');

      // Mobile Room Picker opens Build sheet at half detent and clamps zoom to [0.58, 1.6]
      store.actions.openMobileRoomPicker(2, 0, 'add', 0, 0, true);
      expect(store.getState().spliceMode).toBe(true);
      expect(store.getState().mobileTab).toBe('build');
      expect(store.getState().sheetDetent).toBe('half');
      expect(store.getState().pickerTarget?.ru).toBe(2);
      expect(store.getState().camZoom).toBe(1.6);

      // Follow Selected Agent tracks agent movement during stepSimulation
      store.actions.setSheetDetent('collapsed');
      store.actions.toggleSpliceMode(false);
      store.actions.toggleFollowSelectedAgent(true);
      expect(store.getState().followSelectedAgent).toBe(true);
      const startCamX = store.getState().camX;
      const startCamY = store.getState().camY;

      store.actions.dispatchSelectedAgentTo('coffee');
      for (let i = 0; i < 60 && store.hasActiveSimulation(); i++) {
        clockMs += 100;
        store.stepSimulation(0.1, clockMs);
      }
      expect(
        store.getState().camX !== startCamX || store.getState().camY !== startCamY,
      ).toBe(true);
    } finally {
      store.dispose();
    }
  });
});

describe('Pinch-Zoom & Pointer Threshold Math (stageGestures.ts)', () => {
  it('computes pure nextPinchZoom clamped to [0.58, 4.0] and preserves midpoint world anchor', () => {
    expect(TAP_MAX_TRAVEL_PX).toBe(6);

    expect(nextPinchZoom(1.0, 100, 150)).toBe(1.5);
    expect(nextPinchZoom(1.5, 100, 200)).toBe(3.0);
    expect(nextPinchZoom(2.0, 100, 300)).toBe(PORTRAIT_MAX_ZOOM);
    expect(nextPinchZoom(1.0, 200, 50)).toBe(PORTRAIT_MIN_ZOOM);
    expect(nextPinchZoom(1.2, 0, 140)).toBe(1.2);
    expect(nextPinchZoom(1.2, 100, -10)).toBe(1.2);

    // Zero jump when curDist === startDist and midpoint is stationary
    const stationary = computeMidpointPinchCamera({
      startCamX: 24,
      startCamY: -18,
      startZoom: 1.1,
      startDist: 120,
      curDist: 120,
      startMidSvgX: 40,
      startMidSvgY: 60,
      curMidSvgX: 40,
      curMidSvgY: 60,
    });
    expect(stationary).toEqual({ camX: 24, camY: -18, zoom: 1.1 });

    // Spreading fingers keeps world point under midpoint invariant
    const spread = computeMidpointPinchCamera({
      startCamX: 24,
      startCamY: -18,
      startZoom: 1.0,
      startDist: 100,
      curDist: 150,
      startMidSvgX: 50,
      startMidSvgY: 90,
      curMidSvgX: 50,
      curMidSvgY: 90,
    });
    expect(spread.zoom).toBe(1.5);
    const worldBeforeX = (50 - 24) / 1.0;
    const worldAfterX = (50 - spread.camX) / spread.zoom;
    expect(worldAfterX).toBeCloseTo(worldBeforeX, 1);
  });
});

describe('Single-Mount Responsive Shell, useViewportMode & Selected-Only Nameplates', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves useViewportMode safely without window and switches between desktop and mobile via matchMedia', () => {
    const Probe: React.FC = () => {
      const mode = useViewportMode();
      return <span data-mode={mode} />;
    };

    // Node SSR / missing window fallback -> desktop
    expect(renderToStaticMarkup(<Probe />)).toContain('data-mode="desktop"');

    // Mock mobile (< 1024px) matchMedia
    vi.stubGlobal('window', {
      matchMedia: vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    expect(renderToStaticMarkup(<Probe />)).toContain('data-mode="mobile"');

    // Mock desktop (>= 1024px) matchMedia
    vi.stubGlobal('window', {
      matchMedia: vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    expect(renderToStaticMarkup(<Probe />)).toContain('data-mode="desktop"');
  });

  it('mounts exclusively DesktopShell or MobileShell with zero duplicate HTML IDs and zero leaked icon tokens', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      initialTheme: 'cyber',
    });

    try {
      store.actions.deployAllTenAgents();
      store.actions.toggleSpliceMode(true);
      store.actions.openRoomPicker(2, 0, 'add', 200, 200, true);
      store.actions.setManageTeamModalOpen(true);
      store.actions.setRoleCodexModalOpen(true);

      // 1. Desktop shell check across open floating-island drawers, auto-yielding Space Edit, tabs, and themes
      store.actions.setSquadDrawerOpen(true);
      store.actions.setDesktopHelpOpen(true);
      store.actions.setInspectorOpen(true);
      store.actions.toggleSlotDrawer('mcp');

      const bannedLegacyCopy = [
        'Step 2+',
        'Build Roadmap',
        '2.5D',
        '01 Warm Daylight',
        '03 Cyber Neon',
        '04 Botanical Watercolor',
        'Chat Rooms',
      ];

      // 1a. When Space Edit (buildOpen / spliceMode) is active on Desktop, FloatingInspectorDock yields cleanly
      for (const theme of ['daylight', 'cyber', 'watercolor'] as const) {
        store.actions.switchTheme(theme);
        const buildDesktopHtml = renderToStaticMarkup(
          <App store={store} viewportMode="desktop" />,
        );
        expect(buildDesktopHtml).toContain('id="stageViewport"');
        expect(buildDesktopHtml).toContain('data-viewport-mode="desktop"');
        expect(buildDesktopHtml).toContain('data-testid="desktop-right-column"');
        expect(buildDesktopHtml).toContain('data-testid="desktop-studio-island"');
        expect(buildDesktopHtml).toContain('data-drawer-open="true"');
        expect(buildDesktopHtml).toContain('data-testid="desktop-environment-island"');
        expect(buildDesktopHtml).toContain('data-testid="desktop-environment-bar"');
        expect(buildDesktopHtml).toContain('data-build-open="true"');
        expect(buildDesktopHtml).toContain('data-help-open="true"');
        expect(buildDesktopHtml).toContain('data-testid="desktop-build-panel"');
        expect(buildDesktopHtml).toContain('data-testid="desktop-help-popover"');
        expect(buildDesktopHtml).not.toContain('data-testid="desktop-inspector-dock"');
        expect(store.getState().inspectorOpen).toBe(true);
        expect(buildDesktopHtml).toContain('data-testid="desktop-bottom-dock"');
        expect(buildDesktopHtml).not.toContain('id="exploreHintPill"');
        for (const banned of bannedLegacyCopy) {
          expect(buildDesktopHtml).not.toContain(banned);
        }
        expect(collectDuplicateHtmlIds(buildDesktopHtml)).toEqual([]);
        expect(ZERO_EMOJI_RE.test(buildDesktopHtml)).toBe(false);
        assertNoLeakedVectorIconTokens(buildDesktopHtml);
      }

      // 1b. Exiting Space Edit restores FloatingInspectorDock cleanly alongside Help popover & Squad drawer
      store.actions.closeRoomPicker();
      store.actions.toggleSpliceMode(false);
      for (const tab of ['inspector', 'roster'] as const) {
        store.actions.setDesktopInspectorTab(tab);
        for (const theme of ['daylight', 'cyber', 'watercolor'] as const) {
          store.actions.switchTheme(theme);
          const desktopHtml = renderToStaticMarkup(<App store={store} viewportMode="desktop" />);
          expect(desktopHtml).toContain('id="stageViewport"');
          expect(desktopHtml).toContain('data-viewport-mode="desktop"');
          expect(desktopHtml).toContain('data-testid="desktop-studio-island"');
          expect(desktopHtml).toContain('data-drawer-open="true"');
          expect(desktopHtml).toContain('data-testid="desktop-environment-island"');
          expect(desktopHtml).toContain('data-build-open="false"');
          expect(desktopHtml).toContain('data-help-open="true"');
          expect(desktopHtml).toContain('data-testid="desktop-inspector-dock"');
          expect(desktopHtml).toContain('data-inspector-open="true"');
          expect(desktopHtml).toContain(`data-inspector-tab="${tab}"`);
          expect(desktopHtml).toContain('data-testid="desktop-bottom-dock"');
          expect(desktopHtml).not.toContain('id="exploreHintPill"');
          expect(desktopHtml).not.toContain('data-testid="mobile-shell"');
          expect(desktopHtml).not.toContain('data-testid="mobile-dock"');
          for (const banned of bannedLegacyCopy) {
            expect(desktopHtml).not.toContain(banned);
          }
          expect(collectDuplicateHtmlIds(desktopHtml)).toEqual([]);
          expect(ZERO_EMOJI_RE.test(desktopHtml)).toBe(false);
          assertNoLeakedVectorIconTokens(desktopHtml);
        }
      }

      // 1c. Collapsed inspector state produces zero duplicate IDs
      store.actions.setInspectorOpen(false);
      const collapsedDesktopHtml = renderToStaticMarkup(
        <App store={store} viewportMode="desktop" />,
      );
      expect(collapsedDesktopHtml).toContain('data-inspector-open="false"');
      expect(collapsedDesktopHtml).toContain('data-testid="desktop-inspector-expand"');
      expect(collectDuplicateHtmlIds(collapsedDesktopHtml)).toEqual([]);
      store.actions.setInspectorOpen(true);
      store.actions.setSquadDrawerOpen(false);
      store.actions.setDesktopHelpOpen(false);
      store.actions.toggleSpliceMode(true);

      // 2. Mobile shell checks across all 5 tabs & detents
      const mobileStates: Array<() => void> = [
        () => {
          store.actions.selectMobileTab('stage');
        },
        () => {
          store.actions.openMobilePeek();
        },
        () => {
          store.actions.selectMobileTab('agent');
          store.actions.toggleSlotDrawer('mcp');
        },
        () => {
          store.actions.selectMobileTab('squads');
          store.actions.setManageTeamModalOpen(false);
        },
        () => {
          store.actions.setManageTeamModalOpen(true);
        },
        () => {
          store.actions.closeRoomPicker();
          store.actions.selectMobileTab('build');
        },
        () => {
          store.actions.openMobileRoomPicker(2, 0, 'add', 0, 0, true);
        },
        () => {
          store.actions.selectMobileTab('dex');
        },
      ];

      for (const applyState of mobileStates) {
        applyState();
        for (const theme of ['daylight', 'cyber', 'watercolor'] as const) {
          store.actions.switchTheme(theme);
          const mobileHtml = renderToStaticMarkup(<App store={store} viewportMode="mobile" />);
          expect(mobileHtml).toContain('data-testid="mobile-shell"');
          expect(mobileHtml).toContain('data-testid="mobile-dock"');
          expect(mobileHtml).toContain('data-viewport-mode="mobile"');
          expect(mobileHtml).not.toContain('id="exploreHintPill"');
          expect(collectDuplicateHtmlIds(mobileHtml)).toEqual([]);
          expect(ZERO_EMOJI_RE.test(mobileHtml)).toBe(false);
          assertNoLeakedVectorIconTokens(mobileHtml);
        }
      }
    } finally {
      store.dispose();
    }
  });

  it('renders selected-only AgentNamePill by default on both shells and all pills when ?labels=all', () => {
    const selectedOnlyStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?agent=ara&labels=selected'),
    });
    const allLabelsStore = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?agent=ara&labels=all'),
    });

    try {
      selectedOnlyStore.actions.deployAllTenAgents();
      allLabelsStore.actions.deployAllTenAgents();

      for (const mode of ['desktop', 'mobile'] as const) {
        const selHtml = renderToStaticMarkup(
          <App store={selectedOnlyStore} viewportMode={mode} />,
        );
        // Every active agent has a unique stage-agent-<id> node in #agentLabelLayer
        for (const id of AGENT_ORDER) {
          expect(selHtml).toContain(`data-testid="stage-agent-${id}"`);
        }
        // Selected agent renders pill + selection ring; 9 unselected render r="22" hit targets + floor dots
        const hitTargetCircles = Array.from(
          selHtml.matchAll(/<circle[^>]*r="22"[^>]*data-testid="stage-agent-([a-z]+)"/g),
          (m) => m[1],
        );
        expect(hitTargetCircles).toHaveLength(9);
        expect(hitTargetCircles).not.toContain('ara');
        expect(selHtml).toContain('data-selection-ring="true"');
        expect(selHtml).toContain('data-floor-dot="true"');

        // With ?labels=all, zero r="22" hit-target replacements are used (all 10 render full pills)
        const allHtml = renderToStaticMarkup(<App store={allLabelsStore} viewportMode={mode} />);
        const allHitCircles = Array.from(
          allHtml.matchAll(/<circle[^>]*r="22"[^>]*data-testid="stage-agent-([a-z]+)"/g),
        );
        expect(allHitCircles).toHaveLength(0);
      }
    } finally {
      selectedOnlyStore.dispose();
      allLabelsStore.dispose();
    }
  });

  it('eliminates 100vh/h-screen shell traps and resolves live visualViewport height accurately across single and dual screens', () => {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(currentDir, '../../../..');

    const indexHtml = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
    const indexCss = fs.readFileSync(path.join(repoRoot, 'src/index.css'), 'utf8');
    const appSource = fs.readFileSync(path.join(repoRoot, 'src/App.tsx'), 'utf8');
    const mobileShellSource = fs.readFileSync(
      path.join(repoRoot, 'src/components/mobile/MobileShell.tsx'),
      'utf8',
    );
    const modalsSource = fs.readFileSync(
      path.join(repoRoot, 'src/components/panels/Modals.tsx'),
      'utf8',
    );

    // index.html and shell components never use h-screen or raw vh max-heights
    expect(indexHtml).not.toContain('h-screen');
    expect(indexHtml).toContain('class="app-root-shell"');
    expect(appSource).not.toContain('h-screen');
    expect(mobileShellSource).not.toContain('h-screen');
    expect(modalsSource).not.toMatch(/max-h-\[\d+vh\]/);

    // index.css locks #root to fixed live visible viewport height (--app-height -> 100dvh fallback)
    expect(indexCss).toContain('--app-height: 100dvh;');
    expect(indexCss).toContain('height: var(--app-height, 100dvh);');
    expect(indexCss).toContain('overscroll-behavior: none;');

    // Pure visualViewport height resolver tests
    expect(resolveVisibleAppHeight(0, null)).toBeNull();
    expect(resolveVisibleAppHeight(664, null)).toEqual({ heightPx: 664, offsetTopPx: 0 });
    expect(resolveVisibleAppHeight(844, { height: 844, offsetTop: 0, scale: 1 })).toEqual({
      heightPx: 844,
      offsetTopPx: 0,
    });

    // iOS Safari bottom toolbar / dual-screen chrome: floors fractional Retina height and clamps below 100lvh
    expect(resolveVisibleAppHeight(852, { height: 718.67, offsetTop: 0, scale: 1 })).toEqual({
      heightPx: 718,
      offsetTopPx: 0,
    });
    expect(resolveVisibleAppHeight(852, { height: 704.4, offsetTop: 44.8, scale: 1 })).toEqual({
      heightPx: 704,
      offsetTopPx: 44,
    });

    // Unfolding to taller dual-screen viewport grows cleanly
    expect(resolveVisibleAppHeight(900, { height: 900, offsetTop: 0, scale: 1 })).toEqual({
      heightPx: 900,
      offsetTopPx: 0,
    });

    // Browser accessibility pinch-zoom (scale > 1.02) preserves layout viewport height
    expect(resolveVisibleAppHeight(844, { height: 422, offsetTop: 120, scale: 2 })).toEqual({
      heightPx: 844,
      offsetTopPx: 0,
    });
  });
});

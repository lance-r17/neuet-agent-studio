import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  buildStudioThreadDag,
  compileThreadDagReplayPlan,
  computeFocusCameraForSnapshot,
  evaluateDagAtPlayhead,
  mapAxisPxToSimMs,
} from '../../../engine/choreography';
import {
  formatElapsedClock,
  formatWallClockHhMmSs,
} from '../../../engine/timelineFormatting';
import {
  computePortraitCamera,
  computeUsableStageRect,
  type UsableStageRect,
} from '../../../engine/portraitFraming';
import type {
  BlockLogEntry,
  DagTrackBlock,
  ReplaySessionState,
  StageWorldSnapshot,
  StudioThread,
  ThemeId,
} from '../../../engine/types';
import { parseHarnessParams } from '../../../engine/urlHarness';
import {
  TIMELINE_DOCK_STORAGE_KEY,
  readPersistedTimelineDockSide,
  resolveInitialDockOverrideFromSearch,
  writePersistedTimelineDockSide,
} from '../../../hooks/useTimelineDockPersistence';
import {
  MOBILE_LANDSCAPE_SIDE_SHEET_MAX_HEIGHT_PX,
  isShortLandscapeSideSheetBox,
} from '../../../hooks/useViewportMode';
import { createWorkspaceStore, selectDisplayedStage } from '../../../store/createWorkspaceStore';
import { BottomStudioDeck } from '../../desktop/BottomStudioDeck';
import { StudioRightWorkbench } from '../../desktop/StudioRightWorkbench';
import {
  bindNleScrollSync,
  StageTimelineDeck,
  syncNleBodyScrollTop,
  type StageTimelineLayoutMode,
  type TimelineAxisZoomLevel,
} from '../StageTimelineDeck';
import { TIMELINE_RAIL_PRESET_METRICS, type TimelineRailPreset } from '../TimelineTrackRail';

const ALL_THEMES: readonly ThemeId[] = ['daylight', 'cyber', 'watercolor'];

const FORBIDDEN_EMOJI_OR_ARROW_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2190\\u2192\\u21BB\\u2212\\u23F0\\u25CB\\u25CF\\u2713\\u2715\\u2726]',
  ].join('|'),
  'u',
);

function extractInlineWidthPx(openingTag: string): number | null {
  const styleMatch = /\bstyle="([^"]+)"/.exec(openingTag);
  if (!styleMatch) return null;
  const widthMatch = /(?:^|;)\s*width\s*:\s*(\d+(?:\.\d+)?)px(?:\s*;|$)/i.exec(styleMatch[1]);
  return widthMatch ? Number(widthMatch[1]) : null;
}

function expectRenderedRailWidthAgreement(html: string, preset: TimelineRailPreset): void {
  const expectedRailWidthPx = TIMELINE_RAIL_PRESET_METRICS[preset].railWidthPx;

  const railTagMatch = /<[a-z0-9-]+\b[^>]*data-testid="timeline-track-rail"[^>]*>/i.exec(html);
  expect(railTagMatch).not.toBeNull();
  const railTag = railTagMatch![0];
  expect(railTag).toContain(`data-rail-preset="${preset}"`);
  expect(railTag).toMatch(new RegExp(`\\bclass="[^"]*\\btimeline-rail--${preset}\\b[^"]*"`));

  const rulerCornerTagMatch =
    /<[a-z0-9-]+\b[^>]*class="[^"]*\btimeline-deck__rail-corner\b[^"]*"[^>]*>/i.exec(html);
  expect(rulerCornerTagMatch).not.toBeNull();
  const rulerCornerTag = rulerCornerTagMatch![0];

  const renderedRailWidthPx = extractInlineWidthPx(railTag);
  const renderedRulerCornerWidthPx = extractInlineWidthPx(rulerCornerTag);
  expect(renderedRailWidthPx).toBe(expectedRailWidthPx);
  expect(renderedRulerCornerWidthPx).toBe(expectedRailWidthPx);
  expect(renderedRulerCornerWidthPx).toBe(renderedRailWidthPx);
}

function buildMockLogs(baseIso: number): BlockLogEntry[] {
  return [
    {
      seq: 1,
      tsMs: baseIso + 1_200,
      offsetMs: 1_200,
      kind: 'comms',
      actorId: 'ara',
      summary: 'Coordinated phase handoff across Squad.',
    },
    {
      seq: 2,
      tsMs: baseIso + 1_200,
      offsetMs: 1_200,
      kind: 'tool_edit',
      actorId: 'kai',
      summary: 'Updated stage deck layout rules.',
    },
    {
      seq: 3,
      tsMs: baseIso + 2_500,
      offsetMs: 2_500,
      kind: 'command',
      actorId: 'kai',
      summary: 'Executed typecheck command.',
    },
    {
      seq: 4,
      tsMs: baseIso + 3_000,
      offsetMs: 3_000,
      kind: 'tool_read',
      actorId: 'miro',
      summary: 'Reviewed architecture dossier.',
    },
    {
      seq: 5,
      tsMs: baseIso + 4_000,
      offsetMs: 4_000,
      kind: 'test_check',
      actorId: 'zoe',
      summary: 'Ran visual contrast suite.',
    },
    {
      seq: 6,
      tsMs: baseIso + 5_000,
      offsetMs: 5_000,
      kind: 'git',
      actorId: 'kai',
      summary: 'Staged clean patch commit.',
    },
    {
      seq: 7,
      tsMs: baseIso + 3_720_400,
      offsetMs: 3_720_400, // +62:00.4 (verifies > 59 minute formatting)
      kind: 'verdict',
      actorId: 'leo',
      summary: 'Auditor approved Gate B after checks passed.',
    },
  ];
}

function createSyntheticRichDagThread(baseThread: StudioThread): StudioThread {
  const baseMs = Date.parse('2026-12-01T09:00:00.000Z');
  const iso = (offsetMs: number) => new Date(baseMs + offsetMs).toISOString();

  const containerBlock: DagTrackBlock = {
    blockId: 'blk_container',
    threadId: 'synthetic-dag',
    runId: 'synthetic-dag',
    parentContainerBlockId: undefined,
    isContainer: true,
    trackAgentId: 'ara',
    laneIndex: 0,
    role: 'orchestrator',
    phase: 'plan',
    eventType: 'run.started',
    station: 'Bridge',
    startedAt: iso(0),
    endedAt: iso(18_000),
    durationMs: 18_000,
    headline: 'Factory coordination span',
    summary: 'Container coordination span for parallel tasks.',
    fromAgentId: 'ara',
    targetAgentId: 'miro',
    logs: [],
  };

  const b1: DagTrackBlock = {
    blockId: 'blk_child_1',
    threadId: 'synthetic-dag',
    runId: 'synthetic-dag',
    parentContainerBlockId: 'blk_container',
    trackAgentId: 'ara',
    laneIndex: 0,
    role: 'orchestrator',
    phase: 'plan',
    eventType: 'task.assigned',
    station: 'Bridge',
    startedAt: iso(1_000),
    endedAt: iso(6_000),
    durationMs: 5_000,
    headline: 'Scope plan & dispatch',
    summary: 'Prepare initial brief and dispatch targets.',
    fromAgentId: 'ara',
    targetAgentId: 'miro',
    logs: buildMockLogs(baseMs + 1_000),
    logSummary: {
      total: 7,
      countsByKind: {
        comms: 1,
        tool_read: 1,
        tool_edit: 1,
        command: 1,
        test_check: 1,
        verdict: 1,
        git: 1,
      },
    },
    logCursor: 'opaque_cursor_page_2',
  };

  const b2: DagTrackBlock = {
    blockId: 'blk_overlap_1',
    threadId: 'synthetic-dag',
    runId: 'synthetic-dag',
    parentContainerBlockId: 'blk_container',
    trackAgentId: 'ara',
    laneIndex: 1,
    role: 'orchestrator',
    phase: 'review',
    eventType: 'hitl.requested',
    station: 'Bridge',
    startedAt: iso(2_000),
    endedAt: iso(7_500),
    durationMs: 5_500,
    headline: 'Track Gate status',
    summary: 'Confirm Gate clearance across active lanes.',
    fromAgentId: 'ara',
    targetAgentId: 'leo',
    logs: [],
  };

  const b3: DagTrackBlock = {
    blockId: 'blk_miro_1',
    threadId: 'synthetic-dag',
    runId: 'synthetic-dag',
    trackAgentId: 'miro',
    laneIndex: 0,
    role: 'strategist',
    phase: 'spec',
    eventType: 'dossier.relayed',
    station: 'Studio',
    startedAt: iso(8_000),
    endedAt: iso(14_000),
    durationMs: 6_000,
    headline: 'Write Spec Dossier',
    summary: 'Author specification dossier for engineering.',
    fromAgentId: 'miro',
    targetAgentId: 'kai',
    logs: [],
  };

  const b4AfterIdle: DagTrackBlock = {
    blockId: 'blk_kai_after_idle',
    threadId: 'synthetic-dag',
    runId: 'synthetic-dag',
    trackAgentId: 'kai',
    laneIndex: 0,
    role: 'builder',
    phase: 'build',
    eventType: 'tool.invoked',
    station: 'Bench',
    startedAt: iso(160_000),
    endedAt: iso(166_000),
    durationMs: 6_000,
    headline: 'Implement Phase B',
    summary: 'Implement shared workbench layout.',
    fromAgentId: 'kai',
    targetAgentId: 'leo',
    logs: [],
  };

  const dag = buildStudioThreadDag({
    timelineId: 'tl_synthetic_1',
    revision: 1,
    blocks: [containerBlock, b1, b2, b3, b4AfterIdle],
    causalEdges: [
      {
        edgeId: 'edge_fanout_1',
        fromBlockId: 'blk_child_1',
        fromAgentId: 'ara',
        toBlockId: 'blk_miro_1',
        toAgentId: 'miro',
        kind: 'dispatch',
        timestampMs: baseMs + 8_000,
      },
      {
        edgeId: 'edge_fanout_2',
        fromBlockId: 'blk_child_1',
        fromAgentId: 'ara',
        toBlockId: 'blk_kai_after_idle',
        toAgentId: 'kai',
        kind: 'dossier',
        timestampMs: baseMs + 160_000,
      },
    ],
  });

  return {
    ...baseThread,
    threadId: 'synthetic-dag',
    title: 'Synthetic Timeline Workbench Thread',
    squadId: 'factory',
    origin: 'recorded',
    status: 'completed',
    participantAgentIds: ['ara', 'miro', 'kai', 'leo'],
    entries: [],
    archivedOutputs: [],
    dag,
  };
}

describe('Phase B Dual-Dock Persistence, Viewport Boundary, and Framing Math', () => {
  it('guards localStorage access across SSR, denied storage, invalid values, and URL ?dock= precedence', () => {
    expect(TIMELINE_DOCK_STORAGE_KEY).toBe('nas.ui.timelineDockSide');
    expect(resolveInitialDockOverrideFromSearch('?dock=right')).toBe('right');
    expect(resolveInitialDockOverrideFromSearch('?dock=bottom')).toBe('bottom');
    expect(resolveInitialDockOverrideFromSearch('?dock=RIGHT')).toBeUndefined();
    expect(resolveInitialDockOverrideFromSearch('?dock=left')).toBeUndefined();

    // Missing / SSR storage returns null / false cleanly
    expect(readPersistedTimelineDockSide(null)).toBeNull();
    expect(writePersistedTimelineDockSide('right', false, null)).toBe(false);

    // Throwing storage never leaks exceptions
    const throwingStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('SecurityError');
      },
    };
    expect(readPersistedTimelineDockSide(throwingStorage)).toBeNull();
    expect(writePersistedTimelineDockSide('right', false, throwingStorage)).toBe(false);

    // Invalid persisted values are ignored; URL override prevents writes to storage
    const backed = new Map<string, string>([[TIMELINE_DOCK_STORAGE_KEY, 'top']]);
    const memoryStorage = {
      getItem: (k: string) => backed.get(k) ?? null,
      setItem: vi.fn((k: string, v: string) => {
        backed.set(k, v);
      }),
    };
    expect(readPersistedTimelineDockSide(memoryStorage)).toBeNull();
    expect(writePersistedTimelineDockSide('right', true, memoryStorage)).toBe(false);
    expect(memoryStorage.setItem).not.toHaveBeenCalled();

    expect(writePersistedTimelineDockSide('right', false, memoryStorage)).toBe(true);
    expect(readPersistedTimelineDockSide(memoryStorage)).toBe('right');

    // SSR/headless store initialization must never read or mutate window.localStorage
    const origWindow = (globalThis as { window?: unknown }).window;
    const localStorageSpy = {
      getItem: vi.fn(() => 'right'),
      setItem: vi.fn(),
    };
    (globalThis as { window?: unknown }).window = { localStorage: localStorageSpy };
    try {
      const store = createWorkspaceStore({ autoAnimate: false });
      try {
        expect(store.getState().timelineDockSide).toBe('bottom');
        expect(localStorageSpy.getItem).not.toHaveBeenCalled();
        expect(localStorageSpy.setItem).not.toHaveBeenCalled();
      } finally {
        store.dispose();
      }
    } finally {
      (globalThis as { window?: unknown }).window = origWindow;
    }
  });

  it('enforces exact < 480px visible-height predicate for Mobile landscape right split-sheet (Gate 1 e1375)', () => {
    expect(MOBILE_LANDSCAPE_SIDE_SHEET_MAX_HEIGHT_PX).toBe(480);
    expect(isShortLandscapeSideSheetBox(null)).toBe(false);
    expect(isShortLandscapeSideSheetBox({ widthPx: 390, heightPx: 844, offsetLeftPx: 0, offsetTopPx: 0 })).toBe(false);
    expect(isShortLandscapeSideSheetBox({ widthPx: 844, heightPx: 390, offsetLeftPx: 0, offsetTopPx: 0 })).toBe(true);
    expect(isShortLandscapeSideSheetBox({ widthPx: 844, heightPx: 479, offsetLeftPx: 0, offsetTopPx: 0 })).toBe(true);
    expect(isShortLandscapeSideSheetBox({ widthPx: 844, heightPx: 480, offsetLeftPx: 0, offsetTopPx: 0 })).toBe(false);
    expect(isShortLandscapeSideSheetBox({ widthPx: 669, heightPx: 547, offsetLeftPx: 0, offsetTopPx: 0 })).toBe(false);
  });

  it('shifts usable stage rect and focus camera away from right and bottom insets while keeping DAG checkpoints immutable', () => {
    const baseRect: UsableStageRect = computeUsableStageRect(1440, 900, {
      topInsetPx: 76,
      bottomInsetPx: 70,
      leftInsetPx: 0,
      rightInsetPx: 0,
    });
    const rightDockRect: UsableStageRect = computeUsableStageRect(1440, 900, {
      topInsetPx: 76,
      bottomInsetPx: 70,
      leftInsetPx: 0,
      rightInsetPx: 488,
    });
    expect(rightDockRect.width).toBeLessThan(baseRect.width);
    expect(rightDockRect.horizontalDeltaPx).toBe(-244);

    const bounds = { minX: -100, maxX: 100, minY: -80, maxY: 80 };
    const defaultCam = computePortraitCamera(bounds, 1440, 900, {
      topInsetPx: 76,
      bottomInsetPx: 70,
      minZoom: 1,
      maxZoom: 1,
    });
    const zeroDirectionalCam = computePortraitCamera(bounds, 1440, 900, {
      topInsetPx: 76,
      bottomInsetPx: 70,
      leftInsetPx: 0,
      rightInsetPx: 0,
      minZoom: 1,
      maxZoom: 1,
    });
    expect(zeroDirectionalCam).toEqual(defaultCam);

    const rightInsetCam = computePortraitCamera(bounds, 1440, 900, {
      topInsetPx: 76,
      bottomInsetPx: 70,
      leftInsetPx: 0,
      rightInsetPx: 488,
      minZoom: 1,
      maxZoom: 1,
    });
    const bottomInsetCam = computePortraitCamera(bounds, 1440, 900, {
      topInsetPx: 76,
      bottomInsetPx: 260,
      leftInsetPx: 0,
      rightInsetPx: 0,
      minZoom: 1,
      maxZoom: 1,
    });
    expect(rightInsetCam.panX).toBeLessThan(defaultCam.panX);
    expect(bottomInsetCam.panY).toBeLessThan(defaultCam.panY);

    const store = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?thread=factory-14&freeze=1'),
    });
    try {
      const factoryThread = store.getState().threadsById['factory-14']!;
      const stageSnap: StageWorldSnapshot = selectDisplayedStage(store.getState());
      const plan = compileThreadDagReplayPlan(factoryThread)!;
      const evalBase = evaluateDagAtPlayhead(plan, factoryThread.dag!.timeMap.simStartMs + 2_000, {
        isReplay: true,
        viewportSize: { width: 1440, height: 900 },
        viewportMode: 'desktop',
      });
      const evalRight = evaluateDagAtPlayhead(plan, factoryThread.dag!.timeMap.simStartMs + 2_000, {
        isReplay: true,
        viewportSize: { width: 1440, height: 900 },
        viewportMode: 'desktop',
        chromeInsets: { topInsetPx: 76, bottomInsetPx: 70, leftInsetPx: 0, rightInsetPx: 490 },
      });
      expect(evalRight.workingStage.agents).toEqual(evalBase.workingStage.agents);
      expect(evalRight.focusCamera.camX).toBeLessThan(evalBase.focusCamera.camX);

      const sampleActs = plan.blocksInTopoOrder[0]?.acts ?? [];
      expect(sampleActs.length).toBeGreaterThan(0);
      const snapFocusBase = computeFocusCameraForSnapshot(
        stageSnap,
        sampleActs,
        { width: 1440, height: 900 },
        'desktop',
        { topInsetPx: 76, bottomInsetPx: 70, leftInsetPx: 0, rightInsetPx: 0 },
      );
      const snapFocusBottom = computeFocusCameraForSnapshot(
        stageSnap,
        sampleActs,
        { width: 1440, height: 900 },
        'desktop',
        { topInsetPx: 76, bottomInsetPx: 290, leftInsetPx: 0, rightInsetPx: 0 },
      );
      expect(snapFocusBottom.camY).toBeLessThan(snapFocusBase.camY);
    } finally {
      store.dispose();
    }
  });
});

describe('StageTimelineDeck, BottomStudioDeck & StudioRightWorkbench Shared Integration', () => {
  it('renders StageTimelineDeck across 3 themes, 3 rail presets, nested clips, Idle Fold, causal edges, ordered logs, and zero fetch calls', () => {
    const fetchSpy = vi.fn();
    const origFetch = globalThis.fetch;
    (globalThis as { fetch?: unknown }).fetch = fetchSpy;

    const store = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?thread=factory-14&freeze=1'),
    });

    try {
      const factoryThread = store.getState().threadsById['factory-14']!;
      const stageSnap = selectDisplayedStage(store.getState());
      const richThread = createSyntheticRichDagThread(factoryThread);
      const baseMs = Date.parse('2026-12-01T09:00:00.000Z');
      const replayStub: ReplaySessionState = {
        timelineId: richThread.dag!.timelineId,
        timelineRevision: 1,
        threadId: richThread.threadId,
        entryId: 'blk_child_1',
        turnIndex: 1,
        totalTurns: 4,
        sourceDurationMs: 5_000,
        sourceElapsedMs: 1_500,
        sourceOutputKind: undefined,
        actorLabel: 'Ara',
        targetLabel: 'Miro',
        playheadSimMs: baseMs + 2_500,
        selectedDagBlockId: 'blk_child_1',
        activeDagBlockIds: ['blk_child_1', 'blk_overlap_1'],
        mode: 'flow',
        speed: 3,
        progress: 0.5,
        paused: false,
        enterGlide: null,
        pendingHoldMs: 0,
        workingStage: stageSnap,
        liveCameraBookmark: { camX: 0, camY: 0, camZoom: 1 },
        unseenLiveEvents: 0,
        pendingLiveGateAlert: null,
      };

      const layoutPresets: ReadonlyArray<{ preset: TimelineRailPreset; mode: StageTimelineLayoutMode }> = [
        { preset: 'desktop_bottom', mode: 'horizontal_split' },
        { preset: 'desktop_right', mode: 'vertical_split' },
        { preset: 'mobile_sticky', mode: 'mobile_half' },
        { preset: 'mobile_sticky', mode: 'mobile_full' },
        { preset: 'mobile_sticky', mode: 'mobile_landscape_right' },
      ];
      const zoomLevelCheck: TimelineAxisZoomLevel = 1;
      expect(zoomLevelCheck).toBe(1);

      const desktopBottomRailWidthPx = TIMELINE_RAIL_PRESET_METRICS.desktop_bottom.railWidthPx;
      const desktopRightRailWidthPx = TIMELINE_RAIL_PRESET_METRICS.desktop_right.railWidthPx;
      const mobileStickyRailWidthPx = TIMELINE_RAIL_PRESET_METRICS.mobile_sticky.railWidthPx;

      for (const widthPx of [
        desktopBottomRailWidthPx,
        desktopRightRailWidthPx,
        mobileStickyRailWidthPx,
      ]) {
        expect(Number.isInteger(widthPx)).toBe(true);
        expect(widthPx).toBeGreaterThan(0);
      }
      expect(desktopBottomRailWidthPx).toBeGreaterThan(desktopRightRailWidthPx);
      expect(desktopRightRailWidthPx).toBeGreaterThan(mobileStickyRailWidthPx);
      expect(mobileStickyRailWidthPx).toBeGreaterThan(0);
      expect(richThread.dag!.timeMap.segments.some((s) => s.kind === 'idle_fold')).toBe(true);

      for (const theme of ALL_THEMES) {
        for (const { preset, mode } of layoutPresets) {
          const html = renderToStaticMarkup(
            <StageTimelineDeck
              theme={theme}
              thread={richThread}
              replaySession={replayStub}
              railPreset={preset}
              interactionMode={mode.startsWith('mobile') ? 'mobile_two_tap' : 'desktop'}
              layoutMode={mode}
              splitRatioPct={62}
              upperHeightPx={276}
              maxUpperHeightPx={420}
              onSelectDagBlock={() => {}}
              onSetPlayheadSimMs={() => {}}
              onSeekLegacyReplay={() => {}}
              onSetReplayMode={() => {}}
              onOpenMobileFullLogs={() => {}}
            />,
          );

          expect(html).toContain('data-testid="stage-timeline-deck"');
          expect(html).toContain(`data-layout-mode="${mode}"`);
          expect(html).toContain('data-testid="timeline-zoom-fit"');
          expect(html).toContain('data-testid="timeline-zoom-2x"');
          expect(html).toContain('data-testid="timeline-zoom-4x"');
          expect(html).toContain('data-testid="stage-replay-mode-flow"');
          expect(html).toContain('data-testid="timeline-rail-row-ara"');
          expect(html).toContain('data-testid="timeline-rail-row-kai"');
          expect(html).toContain('data-testid="timeline-rail-expand-ara"');
          expect(html).toContain('x2');
          expect(html).toContain('data-testid="timeline-causal-overlay"');
          expect(html).toContain('data-link-mode="focus"');
          expect(html).toContain('data-focused-block-id=""');
          expect(html).not.toContain('data-causal-mode=');
          expect(html).toContain('data-testid="timeline-links-off"');
          expect(html).toContain('data-testid="timeline-links-focus"');
          expect(html).toContain('data-testid="timeline-links-all"');
          expect(html).toContain('data-testid="timeline-playhead-cap"');
          expect(html).toContain('data-testid="timeline-lane-ara"');
          expect(html).toContain('timeline-idle-fold');
          expect(html).toContain('data-testid="timeline-idle-fold-hud"');
          expect(FORBIDDEN_EMOJI_OR_ARROW_RE.test(html)).toBe(false);
          expectRenderedRailWidthAgreement(html, preset);

          if (mode === 'mobile_half') {
            expect(html).toContain('data-testid="mobile-timeline-open-logs-btn"');
            expect(html).toContain('Logs (7)');
          } else {
            expect(html).toContain('data-testid="block-log-panel"');
            expect(html).toContain('data-log-scope="role"');
            expect(html).toContain('Whole Thread');
            expect(html).toContain('data-testid="block-log-chapter-');
            expect(html).toContain('data-testid="block-log-filter-all"');
            expect(html).toContain('data-testid="block-log-filter-comms"');
            expect(html).toContain('data-testid="block-log-filter-edits"');
            expect(html).toContain('data-testid="block-log-filter-tests"');
            expect(html).toContain('data-testid="block-log-filter-verdict"');
            expect(html).not.toContain('opaque_cursor_page_2');
            // Visible .block-log-panel__offset renders UTC HH:MM:SS (10:02:01) while title retains +62:00.4 offset
            const offsetSpans = Array.from(
              html.matchAll(
                /<span\b[^>]*class="[^"]*block-log-panel__offset[^"]*"[^>]*>([^<]*)<\/span>/g,
              ),
            );
            const lateSpan = offsetSpans.find((m) => m[1] === '10:02:01');
            expect(lateSpan).toBeDefined();
            expect(lateSpan![0]).toContain('title="2026-12-01 10:02:01 UTC (+62:00.4 in clip)"');
            expect(offsetSpans.some((m) => m[1].includes('+62:00.4'))).toBe(false);
            // Ascending (tsMs, seq) verification: seq 1 precedes seq 2 at identical timestamp
            const posA = html.indexOf('Coordinated phase handoff across Squad.');
            const posB = html.indexOf('Updated stage deck layout rules.');
            const posLate = html.indexOf('Auditor approved Gate B after checks passed.');
            expect(posA).toBeGreaterThan(-1);
            expect(posB).toBeGreaterThan(posA);
            expect(posLate).toBeGreaterThan(posB);
          }
        }
      }

      // Real #45 thread DAG check: exact 5 Factory actors, zero fabricated placeholder actors
      expect(factoryThread.dag).toBeDefined();
      const factoryHtml = renderToStaticMarkup(
        <StageTimelineDeck
          theme="daylight"
          thread={factoryThread}
          replaySession={null}
          railPreset="desktop_bottom"
          interactionMode="desktop"
          layoutMode="horizontal_split"
          onSelectDagBlock={() => {}}
          onSetPlayheadSimMs={() => {}}
        />,
      );
      expect(factoryHtml).toContain('data-testid="timeline-rail-row-leo"');
      expect(factoryHtml).toContain('data-testid="timeline-rail-row-ara"');
      expect(factoryHtml).toContain('data-testid="timeline-rail-row-miro"');
      expect(factoryHtml).toContain('data-testid="timeline-rail-row-kai"');
      expect(factoryHtml).toContain('data-testid="timeline-rail-row-zoe"');

      // Empty DAG + legacy point-only fallback
      const emptyThread: StudioThread = {
        ...richThread,
        dag: undefined,
      };
      const legacyHtml = renderToStaticMarkup(
        <StageTimelineDeck
          theme="cyber"
          thread={emptyThread}
          replaySession={{ ...replayStub, timelineId: 'legacy' }}
          railPreset="desktop_bottom"
          interactionMode="desktop"
          layoutMode="horizontal_split"
          onSelectDagBlock={() => {}}
          onSetPlayheadSimMs={() => {}}
          onSeekLegacyReplay={() => {}}
        />,
      );
      expect(legacyHtml).toContain('data-testid="timeline-empty-dag"');
      expect(legacyHtml).toContain('data-testid="timeline-legacy-scrubber"');
      expect(legacyHtml).toContain('data-testid="block-log-empty-no-selection"');
      expect(legacyHtml).not.toContain('data-testid="timeline-causal-overlay"');

      // BottomStudioDeck and StudioRightWorkbench full workbench headers + splitters + full-height non-timeline views
      const bottomDeckHtml = renderToStaticMarkup(
        <BottomStudioDeck
          theme="daylight"
          thread={richThread}
          replaySession={replayStub}
          heightPx={288}
          maxHeightPx={320}
          splitRatioPct={62}
          logsFolded={false}
          threadViewOpen={false}
          commandDispatchLocked
          onHeightChange={() => {}}
          onSplitRatioChange={() => {}}
          onToggleLogsFolded={() => {}}
          onToggleThreadView={() => {}}
          onDockSideChange={() => {}}
          onCloseTimeline={() => {}}
          onSelectDagBlock={() => {}}
          onSetPlayheadSimMs={() => {}}
          onSeekLegacyReplay={() => {}}
          onSetReplayMode={() => {}}
          onSetReplaySpeed={() => {}}
          onPrevTurn={() => {}}
          onNextTurn={() => {}}
          onTogglePlayback={() => {}}
          onRestartReplay={() => {}}
          onReturnToLive={() => {}}
          onReclaimPrompt={() => {}}
        />,
      );
      expect(bottomDeckHtml).toContain('data-testid="bottom-studio-deck"');
      expect(bottomDeckHtml).toContain('data-testid="bottom-deck-height-splitter"');
      expect(bottomDeckHtml).toContain('data-testid="bottom-deck-splitter"');
      expect(bottomDeckHtml).toContain('role="separator"');
      expect(bottomDeckHtml).toContain('aria-orientation="vertical"');
      expect(bottomDeckHtml).toContain('aria-orientation="horizontal"');
      expect(bottomDeckHtml).toContain('data-testid="stage-replay-speed-0.5"');
      expect(bottomDeckHtml).toContain('data-testid="stage-replay-speed-1"');
      expect(bottomDeckHtml).toContain('data-testid="stage-replay-speed-2"');
      expect(bottomDeckHtml).toContain('data-testid="stage-replay-speed-3"');
      expect(bottomDeckHtml).toContain('data-testid="stage-replay-speed-4"');
      expect(bottomDeckHtml).toContain('data-testid="workbench-timecode"');
      expect(bottomDeckHtml).toContain('data-testid="stage-replay-return-live"');
      expect(bottomDeckHtml).toContain('data-testid="dock-switch-bottom"');
      expect(bottomDeckHtml).toContain('data-testid="dock-switch-right"');
      expectRenderedRailWidthAgreement(bottomDeckHtml, 'desktop_bottom');

      const bottomReclaimHtml = renderToStaticMarkup(
        <BottomStudioDeck
          theme="daylight"
          thread={richThread}
          replaySession={null}
          heightPx={288}
          maxHeightPx={320}
          splitRatioPct={62}
          logsFolded={false}
          threadViewOpen={false}
          commandDispatchLocked
          onHeightChange={() => {}}
          onSplitRatioChange={() => {}}
          onToggleLogsFolded={() => {}}
          onToggleThreadView={() => {}}
          onDockSideChange={() => {}}
          onCloseTimeline={() => {}}
          onSelectDagBlock={() => {}}
          onSetPlayheadSimMs={() => {}}
          onSeekLegacyReplay={() => {}}
          onSetReplayMode={() => {}}
          onSetReplaySpeed={() => {}}
          onPrevTurn={() => {}}
          onNextTurn={() => {}}
          onTogglePlayback={() => {}}
          onRestartReplay={() => {}}
          onReturnToLive={() => {}}
          onReclaimPrompt={() => {}}
        />,
      );
      expect(bottomReclaimHtml).toContain('data-testid="desktop-reclaim-prompt-btn"');
      expect(bottomReclaimHtml).toContain('+ Prompt');

      const rightInspectorHtml = renderToStaticMarkup(
        <StudioRightWorkbench
          theme="watercolor"
          open
          activeView="inspector"
          thread={richThread}
          replaySession={replayStub}
          activeAgentCount={5}
          pendingGateCount={1}
          outputCount={2}
          compact
          customWidthPx={null}
          maxCustomWidthPx={440}
          upperHeightPx={276}
          maxUpperHeightPx={420}
          logsFolded={false}
          threadViewOpen={false}
          onOpenChange={() => {}}
          onSelectView={() => {}}
          onClickGateBadge={() => {}}
          onDockSideChange={() => {}}
          onCloseTimeline={() => {}}
          onCustomWidthChange={() => {}}
          onUpperHeightChange={() => {}}
          onToggleLogsFolded={() => {}}
          onToggleThreadView={() => {}}
          onSelectDagBlock={() => {}}
          onSetPlayheadSimMs={() => {}}
          onSeekLegacyReplay={() => {}}
          onSetReplayMode={() => {}}
          onSetReplaySpeed={() => {}}
          onPrevTurn={() => {}}
          onNextTurn={() => {}}
          onTogglePlayback={() => {}}
          onRestartReplay={() => {}}
          onReturnToLive={() => {}}
          inspectorSlot={<div data-testid="right-inspector-body">Full Height Inspector</div>}
          outputsSlot={<div>Outputs Body</div>}
          rosterSlot={<div>Roster Body</div>}
        />,
      );
      expect(rightInspectorHtml).toContain('data-testid="studio-right-workbench"');
      expect(rightInspectorHtml).toContain('data-testid="view-switcher-trigger"');
      expect(rightInspectorHtml).toContain('data-testid="view-switcher-gate-pill"');
      expect(rightInspectorHtml).toContain('data-testid="right-inspector-body"');
      expect(rightInspectorHtml).not.toContain('data-testid="stage-timeline-deck"');

      // Concurrent compact header flags (pendingGateCount + completed replaySession) & pointer-inert clip slot CSS contract
      const concurrentReplaySession: ReplaySessionState = {
        ...replayStub,
        paused: true,
        progress: 1,
        playheadSimMs: richThread.dag?.timeMap.simEndMs ?? replayStub.playheadSimMs,
      };
      const compactConcurrentHtml = renderToStaticMarkup(
        <StudioRightWorkbench
          theme="daylight"
          open
          activeView="timeline"
          thread={richThread}
          replaySession={concurrentReplaySession}
          activeAgentCount={5}
          maxAgentCount={10}
          pendingGateCount={1}
          outputCount={2}
          compact
          customWidthPx={null}
          maxCustomWidthPx={440}
          upperHeightPx={276}
          maxUpperHeightPx={420}
          logsFolded={false}
          threadViewOpen={false}
          onOpenChange={() => {}}
          onSelectView={() => {}}
          onClickGateBadge={() => {}}
          onDockSideChange={() => {}}
          onCloseTimeline={() => {}}
          onCustomWidthChange={() => {}}
          onUpperHeightChange={() => {}}
          onToggleLogsFolded={() => {}}
          onToggleThreadView={() => {}}
          onSelectDagBlock={() => {}}
          onSetPlayheadSimMs={() => {}}
          onSeekLegacyReplay={() => {}}
          onSetReplayMode={() => {}}
          onSetReplaySpeed={() => {}}
          onPrevTurn={() => {}}
          onNextTurn={() => {}}
          onTogglePlayback={() => {}}
          onRestartReplay={() => {}}
          onReturnToLive={() => {}}
          inspectorSlot={<div>Inspector</div>}
          outputsSlot={<div>Outputs</div>}
          rosterSlot={<div>Roster</div>}
        />,
      );
      expect(compactConcurrentHtml).toContain('data-has-replay="true"');
      expect(compactConcurrentHtml).toContain('data-has-gate="true"');
      expect(compactConcurrentHtml).toContain('data-testid="view-switcher-trigger"');
      expect(compactConcurrentHtml).toContain('data-testid="view-switcher-gate-pill"');
      expect(compactConcurrentHtml).toContain('data-testid="stage-replay-toggle"');
      expect(compactConcurrentHtml).toContain('data-testid="stage-replay-restart"');
      expectRenderedRailWidthAgreement(compactConcurrentHtml, 'desktop_right');

      const layoutCss = fs.readFileSync(
        path.resolve(__dirname, '../timelineLayout.css'),
        'utf8',
      );
      expect(layoutCss).toMatch(/\.timeline-deck__clip-slot\s*\{[^}]*pointer-events:\s*none/s);
      expect(layoutCss).toMatch(/\.timeline-deck__clip-slot\s*>\s*\*\s*\{[^}]*pointer-events:\s*auto/s);

      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      store.dispose();
      (globalThis as { fetch?: unknown }).fetch = origFetch;
    }
  });

  it('enforces 38px collapsed row height, 59m59s/60m00s rollover, factory-14 UTC clocks, midnight spans, synthetic non-epoch omission & multi-segment fold grouping', () => {
    // 1. Exact 38px rail metrics & rendered rail/lane height agreement across all 3 rail presets
    expect(TIMELINE_RAIL_PRESET_METRICS.desktop_bottom.minRowHeightPx).toBe(38);
    expect(TIMELINE_RAIL_PRESET_METRICS.desktop_right.minRowHeightPx).toBe(38);
    expect(TIMELINE_RAIL_PRESET_METRICS.mobile_sticky.minRowHeightPx).toBe(38);

    // 2. 59m59s / 60m00s rollover boundary
    expect(formatElapsedClock(3_599_000)).toBe('59:59');
    expect(formatElapsedClock(3_600_000)).toBe('1:00:00');
    expect(formatElapsedClock(22_221_000)).toBe('6:10:21');

    // 3. Real factory-14 UTC clocks & ?clock independence across themes & docks
    const storeClockA = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?thread=factory-14&replay=1&freeze=1&clock=09:42'),
    });
    const storeClockB = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?thread=factory-14&replay=1&freeze=1&clock=23:11'),
    });
    try {
      for (const store of [storeClockA, storeClockB]) {
        const state = store.getState();
        const factoryThread = state.threadsById['factory-14']!;
        const replaySession = state.replaySession!;

        for (const [preset, mode] of [
          ['desktop_bottom', 'horizontal_split'],
          ['desktop_right', 'vertical_split'],
          ['mobile_sticky', 'mobile_half'],
        ] as const) {
          const deckHtml = renderToStaticMarkup(
            <StageTimelineDeck
              theme="daylight"
              thread={factoryThread}
              replaySession={replaySession}
              railPreset={preset}
              interactionMode={preset === 'mobile_sticky' ? 'mobile_two_tap' : 'desktop'}
              layoutMode={mode}
              onSelectDagBlock={() => {}}
              onSetPlayheadSimMs={() => {}}
            />,
          );
          expect(deckHtml).toContain('data-testid="timeline-date-badge"');
          expect(deckHtml).toContain('Dec 01');
          expect(deckHtml).toContain('06:56');
          expect(deckHtml).toContain('13:07');
          expect(deckHtml).toContain('min-height:38px');
          expect(deckHtml).toContain('height:38px');
          expect(deckHtml).not.toMatch(/\b(74:15|238:33|370:21|380m)\b/);

          if (preset === 'desktop_bottom') {
            expect(deckHtml).toContain('<span>Cast</span>');
          } else {
            expect(deckHtml).not.toContain('<span>Cast</span>');
          }

          if (mode !== 'mobile_half') {
            expect(deckHtml).toContain('Active 5h 06m');
            expect(deckHtml).toMatch(/class="block-log-panel__chapter-time"[^>]*>\d{2}:\d{2}:\d{2} \(/);
          }
        }

        const bottomHtml = renderToStaticMarkup(
          <BottomStudioDeck
            theme="daylight"
            thread={factoryThread}
            replaySession={replaySession}
            heightPx={288}
            maxHeightPx={320}
            splitRatioPct={62}
            logsFolded={false}
            threadViewOpen={false}
            onHeightChange={() => {}}
            onSplitRatioChange={() => {}}
            onToggleLogsFolded={() => {}}
            onToggleThreadView={() => {}}
            onDockSideChange={() => {}}
            onCloseTimeline={() => {}}
            onSelectDagBlock={() => {}}
            onSetPlayheadSimMs={() => {}}
            onSeekLegacyReplay={() => {}}
            onSetReplayMode={() => {}}
            onSetReplaySpeed={() => {}}
            onPrevTurn={() => {}}
            onNextTurn={() => {}}
            onTogglePlayback={() => {}}
            onRestartReplay={() => {}}
            onReturnToLive={() => {}}
          />,
        );
        const expectedPlayheadClock = formatWallClockHhMmSs(replaySession.playheadSimMs!);
        expect(bottomHtml).toContain('data-testid="workbench-timecode"');
        expect(bottomHtml).toContain(`${expectedPlayheadClock} / 13:07:06`);

        const bottomAtStartHtml = renderToStaticMarkup(
          <BottomStudioDeck
            theme="daylight"
            thread={factoryThread}
            replaySession={{
              ...replaySession,
              playheadSimMs: factoryThread.dag!.timeMap.simStartMs,
            }}
            heightPx={288}
            maxHeightPx={320}
            splitRatioPct={62}
            logsFolded={false}
            threadViewOpen={false}
            onHeightChange={() => {}}
            onSplitRatioChange={() => {}}
            onToggleLogsFolded={() => {}}
            onToggleThreadView={() => {}}
            onDockSideChange={() => {}}
            onCloseTimeline={() => {}}
            onSelectDagBlock={() => {}}
            onSetPlayheadSimMs={() => {}}
            onSeekLegacyReplay={() => {}}
            onSetReplayMode={() => {}}
            onSetReplaySpeed={() => {}}
            onPrevTurn={() => {}}
            onNextTurn={() => {}}
            onTogglePlayback={() => {}}
            onRestartReplay={() => {}}
            onReturnToLive={() => {}}
          />,
        );
        expect(bottomAtStartHtml).toContain('06:56:45 / 13:07:06');

        const rightHtml = renderToStaticMarkup(
          <StudioRightWorkbench
            theme="cyber"
            open
            activeView="timeline"
            thread={factoryThread}
            replaySession={replaySession}
            activeAgentCount={5}
            maxAgentCount={10}
            pendingGateCount={0}
            outputCount={0}
            compact={false}
            customWidthPx={null}
            maxCustomWidthPx={480}
            upperHeightPx={276}
            maxUpperHeightPx={420}
            logsFolded={false}
            threadViewOpen={false}
            onOpenChange={() => {}}
            onSelectView={() => {}}
            onDockSideChange={() => {}}
            onCloseTimeline={() => {}}
            onCustomWidthChange={() => {}}
            onUpperHeightChange={() => {}}
            onToggleLogsFolded={() => {}}
            onToggleThreadView={() => {}}
            onSelectDagBlock={() => {}}
            onSetPlayheadSimMs={() => {}}
            onSeekLegacyReplay={() => {}}
            onSetReplayMode={() => {}}
            onSetReplaySpeed={() => {}}
            onPrevTurn={() => {}}
            onNextTurn={() => {}}
            onTogglePlayback={() => {}}
            onRestartReplay={() => {}}
            onReturnToLive={() => {}}
            inspectorSlot={<div />}
            outputsSlot={<div />}
            rosterSlot={<div />}
          />,
        );
        expect(rightHtml).toContain(`>${expectedPlayheadClock}<`);
      }

      // 4. <10m epoch trace second-precision ruler & midnight UTC range across all 3 rail presets
      const baseThread = storeClockA.getState().threadsById['factory-14']!;
      const shortRichThread = createSyntheticRichDagThread(baseThread);
      const shortHtml = renderToStaticMarkup(
        <StageTimelineDeck
          theme="daylight"
          thread={shortRichThread}
          replaySession={null}
          railPreset="desktop_bottom"
          interactionMode="desktop"
          layoutMode="horizontal_split"
          onSelectDagBlock={() => {}}
          onSetPlayheadSimMs={() => {}}
        />,
      );
      expect(shortHtml).toContain('09:00:01');
      expect(shortHtml).toContain('09:02:46');

      const midnightStartMs = Date.parse('2026-12-01T23:50:00.000Z');
      const midnightEndMs = Date.parse('2026-12-02T00:15:00.000Z');
      const midnightBlocks: DagTrackBlock[] = [
        {
          blockId: 'mid_1',
          threadId: 'midnight-thread',
          runId: 'midnight-thread',
          trackAgentId: 'ara',
          laneIndex: 0,
          role: 'orchestrator',
          phase: 'plan',
          eventType: 'task.assigned',
          station: 'Bridge',
          startedAt: new Date(midnightStartMs).toISOString(),
          endedAt: new Date(midnightStartMs + 120_000).toISOString(),
          durationMs: 120_000,
          headline: 'Start before UTC midnight',
          summary: 'Midnight crossing block 1.',
          logs: [],
        },
        {
          blockId: 'mid_2',
          threadId: 'midnight-thread',
          runId: 'midnight-thread',
          trackAgentId: 'kai',
          laneIndex: 0,
          role: 'builder',
          phase: 'build',
          eventType: 'tool.invoked',
          station: 'Bench',
          startedAt: new Date(midnightEndMs - 120_000).toISOString(),
          endedAt: new Date(midnightEndMs).toISOString(),
          durationMs: 120_000,
          headline: 'Finish after UTC midnight',
          summary: 'Midnight crossing block 2.',
          logs: [],
        },
      ];
      const midnightDag = buildStudioThreadDag({
        timelineId: 'tl_midnight',
        revision: 1,
        blocks: midnightBlocks,
        causalEdges: [],
      });
      const midnightThread: StudioThread = {
        ...baseThread,
        threadId: 'midnight-thread',
        participantAgentIds: ['ara', 'kai'],
        dag: midnightDag,
      };
      for (const [preset, mode] of [
        ['desktop_bottom', 'horizontal_split'],
        ['desktop_right', 'vertical_split'],
        ['mobile_sticky', 'mobile_half'],
      ] as const) {
        const midHtml = renderToStaticMarkup(
          <StageTimelineDeck
            theme="daylight"
            thread={midnightThread}
            replaySession={null}
            railPreset={preset}
            interactionMode={preset === 'mobile_sticky' ? 'mobile_two_tap' : 'desktop'}
            layoutMode={mode}
            onSelectDagBlock={() => {}}
            onSetPlayheadSimMs={() => {}}
          />,
        );
        expect(midHtml).toContain('data-testid="timeline-date-badge"');
        expect(midHtml).toContain('title="Dec 01 - Dec 02"');
        if (preset === 'mobile_sticky') {
          expect(midHtml).toContain('timeline-deck__date-badge--stacked');
          expect(midHtml).toContain('<span>Dec 01</span><span class="timeline-deck__date-sep"> - </span><span>Dec 02</span>');
        } else {
          expect(midHtml).toContain('>Dec 01 - Dec 02<');
        }
      }

      // 5. Synthetic non-epoch run omits timeline-date-badge and applies H:MM:SS rollover (>= 60m)
      const longSpanMs = 22_221_000; // 6h 10m 21s (370:21 without hour rollover)
      const syntheticLongDag: StudioThread['dag'] = {
        timelineId: 'tl_synth_non_epoch',
        revision: 1,
        blocks: [
          {
            blockId: 'syn_1',
            threadId: 'synth-long',
            runId: 'synth-long',
            trackAgentId: 'ara',
            laneIndex: 0,
            role: 'orchestrator',
            phase: 'plan',
            eventType: 'task.assigned',
            station: 'Bridge',
            startedAt: new Date(10_000).toISOString(),
            endedAt: new Date(4_465_000).toISOString(), // 74m 15s (never 74:15)
            durationMs: 4_455_000,
            headline: 'Long synthetic non-epoch block',
            summary: 'Verifies hour rollover without epoch.',
            logs: [],
          },
          {
            blockId: 'syn_2',
            threadId: 'synth-long',
            runId: 'synth-long',
            trackAgentId: 'kai',
            laneIndex: 0,
            role: 'builder',
            phase: 'build',
            eventType: 'tool.invoked',
            station: 'Bench',
            startedAt: new Date(longSpanMs - 60_000).toISOString(),
            endedAt: new Date(longSpanMs + 10_000).toISOString(),
            durationMs: 70_000,
            headline: 'Tail synthetic non-epoch block',
            summary: 'Ends at 6h 10m 21s.',
            logs: [],
          },
        ],
        causalEdges: [],
        timeMap: {
          simStartMs: 10_000,
          simEndMs: 10_000 + longSpanMs,
          totalSimMs: longSpanMs,
          totalAxisPx: 800,
          totalPlaybackMsAt3x: 4000,
          minSpanPx: 12,
          boundariesSimMs: [],
          markerSimMs: [],
          segments: [
            {
              index: 0,
              simStartMs: 10_000,
              simEndMs: 4_465_000,
              axisStartPx: 0,
              axisEndPx: 300,
              playbackStartMs: 0,
              playbackEndMs: 1500,
              kind: 'active',
              activeBlockIds: ['syn_1'],
            },
            // Multi-segment idle_fold sharing foldGroupId='fold_multi' across 04:00:00 total gap
            {
              index: 1,
              simStartMs: 4_465_000,
              simEndMs: 10_000_000,
              axisStartPx: 300,
              axisEndPx: 312,
              playbackStartMs: 1500,
              playbackEndMs: 1675,
              kind: 'idle_fold',
              activeBlockIds: [],
              foldGroupId: 'fold_multi',
            },
            {
              index: 2,
              simStartMs: 10_000_000,
              simEndMs: 10_000 + longSpanMs - 60_000,
              axisStartPx: 312,
              axisEndPx: 324,
              playbackStartMs: 1675,
              playbackEndMs: 1850,
              kind: 'idle_fold',
              activeBlockIds: [],
              foldGroupId: 'fold_multi',
            },
            {
              index: 3,
              simStartMs: 10_000 + longSpanMs - 60_000,
              simEndMs: 10_000 + longSpanMs,
              axisStartPx: 324,
              axisEndPx: 800,
              playbackStartMs: 1850,
              playbackEndMs: 4000,
              kind: 'active',
              activeBlockIds: ['syn_2'],
            },
          ],
        },
      };
      const synthThread: StudioThread = {
        ...baseThread,
        threadId: 'synth-long',
        participantAgentIds: ['ara', 'kai'],
        dag: syntheticLongDag,
      };
      const synthReplay: ReplaySessionState = {
        ...storeClockA.getState().replaySession!,
        timelineId: 'tl_synth_non_epoch',
        threadId: 'synth-long',
        playheadSimMs: 4_465_000,
        sourceElapsedMs: 4_455_000,
        sourceDurationMs: longSpanMs,
      };
      const synthHtml = renderToStaticMarkup(
        <BottomStudioDeck
          theme="daylight"
          thread={synthThread}
          replaySession={synthReplay}
          heightPx={288}
          maxHeightPx={320}
          splitRatioPct={62}
          logsFolded={false}
          threadViewOpen={false}
          onHeightChange={() => {}}
          onSplitRatioChange={() => {}}
          onToggleLogsFolded={() => {}}
          onToggleThreadView={() => {}}
          onDockSideChange={() => {}}
          onCloseTimeline={() => {}}
          onSelectDagBlock={() => {}}
          onSetPlayheadSimMs={() => {}}
          onSeekLegacyReplay={() => {}}
          onSetReplayMode={() => {}}
          onSetReplaySpeed={() => {}}
          onPrevTurn={() => {}}
          onNextTurn={() => {}}
          onTogglePlayback={() => {}}
          onRestartReplay={() => {}}
          onReturnToLive={() => {}}
        />,
      );
      expect(synthHtml).not.toContain('data-testid="timeline-date-badge"');
      expect(synthHtml).toContain('1:14:15 / 6:10:21');
      expect(synthHtml).toContain('Active 1h 14m');
      expect(synthHtml).not.toMatch(/\b(74:15|238:33|370:21|380m)\b/);

      // 6. Multi-segment foldGroupId min/max UTC range aggregation across epoch gap
      const foldStart = Date.parse('2026-12-01T08:00:00.000Z');
      const foldMid = Date.parse('2026-12-01T09:15:00.000Z');
      const foldEnd = Date.parse('2026-12-01T10:30:00.000Z');
      const multiFoldThread: StudioThread = {
        ...baseThread,
        threadId: 'multi-fold-utc',
        participantAgentIds: ['ara'],
        dag: {
          timelineId: 'tl_multi_fold_utc',
          revision: 1,
          blocks: [
            {
              blockId: 'mf_1',
              threadId: 'multi-fold-utc',
              runId: 'multi-fold-utc',
              trackAgentId: 'ara',
              laneIndex: 0,
              role: 'orchestrator',
              phase: 'plan',
              eventType: 'task.assigned',
              station: 'Bridge',
              startedAt: new Date(foldStart - 30_000).toISOString(),
              endedAt: new Date(foldStart).toISOString(),
              durationMs: 30_000,
              headline: 'Before split fold',
              summary: 'Pre-fold clip.',
              logs: [],
            },
            {
              blockId: 'mf_2',
              threadId: 'multi-fold-utc',
              runId: 'multi-fold-utc',
              trackAgentId: 'ara',
              laneIndex: 0,
              role: 'orchestrator',
              phase: 'review',
              eventType: 'qa.completed',
              station: 'Bridge',
              startedAt: new Date(foldEnd).toISOString(),
              endedAt: new Date(foldEnd + 30_000).toISOString(),
              durationMs: 30_000,
              headline: 'After split fold',
              summary: 'Post-fold clip.',
              logs: [],
            },
          ],
          causalEdges: [],
          timeMap: {
            simStartMs: foldStart - 30_000,
            simEndMs: foldEnd + 30_000,
            totalSimMs: foldEnd - foldStart + 60_000,
            totalAxisPx: 600,
            totalPlaybackMsAt3x: 2000,
            minSpanPx: 12,
            boundariesSimMs: [],
            markerSimMs: [],
            segments: [
              {
                index: 0,
                simStartMs: foldStart - 30_000,
                simEndMs: foldStart,
                axisStartPx: 0,
                axisEndPx: 280,
                playbackStartMs: 0,
                playbackEndMs: 800,
                kind: 'active',
                activeBlockIds: ['mf_1'],
              },
              {
                index: 1,
                simStartMs: foldStart,
                simEndMs: foldMid,
                axisStartPx: 280,
                axisEndPx: 292,
                playbackStartMs: 800,
                playbackEndMs: 975,
                kind: 'idle_fold',
                activeBlockIds: [],
                foldGroupId: 'fold_span_utc',
              },
              {
                index: 2,
                simStartMs: foldMid,
                simEndMs: foldEnd,
                axisStartPx: 292,
                axisEndPx: 304,
                playbackStartMs: 975,
                playbackEndMs: 1150,
                kind: 'idle_fold',
                activeBlockIds: [],
                foldGroupId: 'fold_span_utc',
              },
              {
                index: 3,
                simStartMs: foldEnd,
                simEndMs: foldEnd + 30_000,
                axisStartPx: 304,
                axisEndPx: 600,
                playbackStartMs: 1150,
                playbackEndMs: 2000,
                kind: 'active',
                activeBlockIds: ['mf_2'],
              },
            ],
          },
        },
      };
      const multiFoldHtml = renderToStaticMarkup(
        <StageTimelineDeck
          theme="daylight"
          thread={multiFoldThread}
          replaySession={null}
          railPreset="desktop_bottom"
          interactionMode="desktop"
          layoutMode="horizontal_split"
          onSelectDagBlock={() => {}}
          onSetPlayheadSimMs={() => {}}
        />,
      );
      expect(multiFoldHtml).toContain('08:00:00 - 10:30:00');
      expect(multiFoldHtml).toContain('+2h 30m');
    } finally {
      storeClockA.dispose();
      storeClockB.dispose();
    }
  });

  it('clamps 9x16 playhead cap within ruler bounds and dodges first/trailing/intermediate ruler ticks with 0px overlap across startup, t=0, t=end, themes, and presets', () => {
    const extractCssNumberPx = (openingTag: string, prop: string): number | null => {
      const styleMatch = /\bstyle="([^"]+)"/.exec(openingTag);
      if (!styleMatch) return null;
      const escaped = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const propMatch = new RegExp(`(?:^|;)\\s*${escaped}\\s*:\\s*(-?\\d+(?:\\.\\d+)?)px(?:\\s*;|$)`, 'i').exec(
        styleMatch[1],
      );
      return propMatch ? Number(propMatch[1]) : null;
    };

    const parseTickTags = (html: string, axisWidthPx: number) => {
      const matches = Array.from(
        html.matchAll(/<span\b([^>]*class="[^"]*\btimeline-deck__ruler-tick\b[^"]*"[^>]*)>([^<]*)<\/span>/g),
      );
      return matches.map((m) => {
        const attrs = m[1];
        const label = m[2];
        const edgeMatch = /\bdata-tick-edge="(start|end)"/.exec(attrs);
        const anchorMatch = /\bdata-tick-anchor="(left|right|center)"/.exec(attrs);
        const edge = edgeMatch ? (edgeMatch[1] as 'start' | 'end') : undefined;
        const anchor = (anchorMatch ? anchorMatch[1] : 'center') as 'left' | 'right' | 'center';
        const leftPx = extractCssNumberPx(attrs, 'left');
        const rightPx = extractCssNumberPx(attrs, 'right');
        const estW = Math.ceil(label.length * 6.2) + 14;
        let boxLeft = 0;
        let boxRight = estW;
        if (anchor === 'left' && leftPx !== null) {
          boxLeft = leftPx;
          boxRight = leftPx + estW;
        } else if (anchor === 'right' && rightPx !== null) {
          boxRight = axisWidthPx - rightPx;
          boxLeft = boxRight - estW;
        } else if (leftPx !== null) {
          boxLeft = leftPx - estW / 2;
          boxRight = leftPx + estW / 2;
        }
        return { label, edge, anchor, leftPx, rightPx, boxLeft, boxRight };
      });
    };

    const assertZeroOverlapAndClampedRuler = (
      html: string,
      opts: { expectedStart: string; expectedEnd: string; expectStartDodgedRight?: boolean; expectEndDodgedLeft?: boolean; expectCapEdge?: 'start' | 'end' },
    ) => {
      const canvasMatch = /<div\b[^>]*class="[^"]*\btimeline-deck__canvas\b[^"]*"[^>]*>/i.exec(html);
      const capMatch = /<span\b[^>]*data-testid="timeline-playhead-cap"[^>]*>/i.exec(html);
      const phMatch = /<div\b[^>]*data-testid="timeline-playhead"[^>]*>/i.exec(html);
      expect(canvasMatch).not.toBeNull();
      expect(capMatch).not.toBeNull();
      expect(phMatch).not.toBeNull();

      const axisWidthPx = extractCssNumberPx(canvasMatch![0], 'width')!;
      const capCenterPx = extractCssNumberPx(capMatch![0], 'left')!;
      const stemOffsetPx = extractCssNumberPx(capMatch![0], '--playhead-stem-offset')!;
      const lineCenterPx = extractCssNumberPx(phMatch![0], 'left')!;

      expect(capCenterPx).toBeGreaterThanOrEqual(4.5);
      expect(capCenterPx).toBeLessThanOrEqual(axisWidthPx - 4.5);
      expect(lineCenterPx).toBeGreaterThanOrEqual(1);
      expect(lineCenterPx).toBeLessThanOrEqual(axisWidthPx - 1);
      expect(stemOffsetPx).toBeCloseTo(lineCenterPx - capCenterPx, 2);

      if (opts.expectCapEdge === 'start') {
        expect(capCenterPx).toBe(4.5);
        expect(lineCenterPx).toBe(1);
      } else if (opts.expectCapEdge === 'end') {
        expect(capCenterPx).toBe(axisWidthPx - 4.5);
        expect(lineCenterPx).toBe(axisWidthPx - 1);
      }

      const avoidLeft = capCenterPx - 4.5 - 4;
      const avoidRight = capCenterPx + 4.5 + 4;
      const ticks = parseTickTags(html, axisWidthPx);
      const startTick = ticks.find((t) => t.edge === 'start');
      const endTick = ticks.find((t) => t.edge === 'end');
      expect(startTick).toBeDefined();
      expect(endTick).toBeDefined();
      expect(startTick!.label).toBe(opts.expectedStart);
      expect(endTick!.label).toBe(opts.expectedEnd);

      if (opts.expectStartDodgedRight) {
        expect(startTick!.anchor).toBe('left');
        expect(startTick!.boxLeft).toBeGreaterThanOrEqual(avoidRight - 0.01);
      }
      if (opts.expectEndDodgedLeft) {
        expect(endTick!.anchor).toBe('right');
        expect(endTick!.boxRight).toBeLessThanOrEqual(avoidLeft + 0.01);
      }

      for (const tick of ticks) {
        expect(tick.boxLeft).toBeGreaterThanOrEqual(2 - 0.01);
        expect(tick.boxRight).toBeLessThanOrEqual(axisWidthPx - 2 + 0.01);
        const overlapsCap = tick.boxRight > avoidLeft + 0.01 && tick.boxLeft < avoidRight - 0.01;
        expect(overlapsCap).toBe(false);
      }
      for (let i = 0; i < ticks.length - 1; i += 1) {
        expect(ticks[i + 1].boxLeft - ticks[i].boxRight).toBeGreaterThanOrEqual(6 - 0.05);
      }
    };

    const store = createWorkspaceStore({
      autoAnimate: false,
      harness: parseHarnessParams('?thread=factory-14&replay=1&freeze=1&clock=09:42'),
    });
    try {
      const factoryThread = store.getState().threadsById['factory-14']!;
      const replaySession = store.getState().replaySession!;
      const timeMap = factoryThread.dag!.timeMap;
      const middleSimMs = mapAxisPxToSimMs(timeMap, Math.round(timeMap.totalAxisPx * 0.35));

      for (const theme of ALL_THEMES) {
        for (const [preset, mode] of [
          ['desktop_bottom', 'horizontal_split'],
          ['desktop_right', 'vertical_split'],
          ['mobile_sticky', 'mobile_half'],
        ] as const) {
          const cases: Array<{
            playheadSimMs: number;
            expectStartDodgedRight?: boolean;
            expectEndDodgedLeft?: boolean;
            expectCapEdge?: 'start' | 'end';
          }> = [
            { playheadSimMs: replaySession.playheadSimMs!, expectStartDodgedRight: true },
            { playheadSimMs: timeMap.simStartMs, expectStartDodgedRight: true, expectCapEdge: 'start' },
            { playheadSimMs: timeMap.simEndMs, expectEndDodgedLeft: true, expectCapEdge: 'end' },
            { playheadSimMs: middleSimMs },
          ];
          for (const testCase of cases) {
            const html = renderToStaticMarkup(
              <StageTimelineDeck
                theme={theme}
                thread={factoryThread}
                replaySession={{ ...replaySession, playheadSimMs: testCase.playheadSimMs }}
                railPreset={preset}
                interactionMode={preset === 'mobile_sticky' ? 'mobile_two_tap' : 'desktop'}
                layoutMode={mode}
                onSelectDagBlock={() => {}}
                onSetPlayheadSimMs={() => {}}
              />,
            );
            assertZeroOverlapAndClampedRuler(html, {
              expectedStart: '06:56',
              expectedEnd: '13:07',
              ...testCase,
            });
          }
        }
      }

      // Second-precision (<10m epoch) edge & startup checks
      const shortRichThread = createSyntheticRichDagThread(factoryThread);
      const shortTimeMap = shortRichThread.dag!.timeMap;
      for (const playheadSimMs of [
        shortTimeMap.simStartMs + 2_500,
        shortTimeMap.simStartMs,
        shortTimeMap.simEndMs,
      ]) {
        const shortHtml = renderToStaticMarkup(
          <StageTimelineDeck
            theme="daylight"
            thread={shortRichThread}
            replaySession={{ ...replaySession, timelineId: shortRichThread.dag!.timelineId, threadId: shortRichThread.threadId, playheadSimMs }}
            railPreset="desktop_bottom"
            interactionMode="desktop"
            layoutMode="horizontal_split"
            onSelectDagBlock={() => {}}
            onSetPlayheadSimMs={() => {}}
          />,
        );
        assertZeroOverlapAndClampedRuler(shortHtml, {
          expectedStart: '09:00:01',
          expectedEnd: '09:02:46',
          expectStartDodgedRight: playheadSimMs === shortTimeMap.simStartMs,
          expectEndDodgedLeft: playheadSimMs === shortTimeMap.simEndMs,
          expectCapEdge:
            playheadSimMs === shortTimeMap.simStartMs
              ? 'start'
              : playheadSimMs === shortTimeMap.simEndMs
                ? 'end'
                : undefined,
        });
      }
    } finally {
      store.dispose();
    }
  });

  it('synchronizes --nle-scroll-top across inner rail/grid ResizeObserver growth, native passive scroll events, and persistent layout commits', () => {
    const observedTargets: Element[] = [];
    const callbacks: ResizeObserverCallback[] = [];
    let disconnected = false;
    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        callbacks.push(cb);
      }
      observe(target: Element) {
        observedTargets.push(target);
      }
      unobserve() {}
      disconnect() {
        disconnected = true;
      }
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver);

    try {
      const styleMap = new Map<string, string>();
      const listeners = new Map<string, Array<{ fn: EventListenerOrEventListenerObject; options: unknown }>>();
      const railEl = { className: 'timeline-deck__rail-col' } as unknown as Element;
      const gridEl = { className: 'timeline-deck__track-grid' } as unknown as Element;

      const bodyState = {
        clientHeight: 217,
        scrollHeight: 217,
        scrollTop: 0,
      };
      const bodyEl = {
        get clientHeight() {
          return bodyState.clientHeight;
        },
        get scrollHeight() {
          return bodyState.scrollHeight;
        },
        get scrollTop() {
          return bodyState.scrollTop;
        },
        set scrollTop(v: number) {
          bodyState.scrollTop = v;
        },
        style: {
          setProperty(name: string, value: string) {
            styleMap.set(name, value);
          },
          getPropertyValue(name: string) {
            return styleMap.get(name) ?? '';
          },
        },
        querySelector(sel: string) {
          if (sel === '.timeline-deck__rail-col') return railEl;
          if (sel === '.timeline-deck__track-grid') return gridEl;
          return null;
        },
        addEventListener(type: string, fn: EventListenerOrEventListenerObject, options?: unknown) {
          const list = listeners.get(type) ?? [];
          list.push({ fn, options });
          listeners.set(type, list);
        },
        removeEventListener(type: string, fn: EventListenerOrEventListenerObject) {
          const list = listeners.get(type) ?? [];
          listeners.set(
            type,
            list.filter((entry) => entry.fn !== fn),
          );
        },
        dispatchEvent(ev: { type: string }) {
          for (const entry of listeners.get(ev.type) ?? []) {
            if (typeof entry.fn === 'function') entry.fn(ev as Event);
          }
          return true;
        },
      } as unknown as HTMLElement;

      let syncCalls = 0;
      const cleanup = bindNleScrollSync(bodyEl, () => {
        syncCalls += 1;
        syncNleBodyScrollTop(bodyEl);
      });

      expect(syncCalls).toBe(1);
      expect(styleMap.get('--nle-scroll-top')).toBe('0px');
      expect(observedTargets).toEqual([bodyEl, railEl, gridEl]);
      expect(listeners.get('scroll')).toHaveLength(1);
      expect(listeners.get('scroll')![0].options).toEqual({ passive: true });

      // Simulate Ara x2 expansion: inner scrollHeight grows from 217 -> 250 while outer clientHeight stays 217
      bodyState.scrollHeight = 250;
      bodyState.scrollTop = 33;
      callbacks[0]([], {} as ResizeObserver);
      expect(styleMap.get('--nle-scroll-top')).toBe('33px');

      // Native passive scroll event updates --nle-scroll-top synchronously
      bodyState.scrollTop = 18;
      bodyEl.dispatchEvent(new Event('scroll'));
      expect(styleMap.get('--nle-scroll-top')).toBe('18px');

      // Reset to 0 updates to 0px
      bodyState.scrollTop = 0;
      bodyEl.dispatchEvent(new Event('scroll'));
      expect(styleMap.get('--nle-scroll-top')).toBe('0px');

      // Cleanup detaches ResizeObserver and scroll listener cleanly
      cleanup();
      expect(disconnected).toBe(true);
      expect(listeners.get('scroll')).toEqual([]);

      // StageTimelineDeck source performs unconditional layout-commit sync without tearing down on totalHeightPx
      const deckSrc = fs.readFileSync(
        path.resolve(__dirname, '..', 'StageTimelineDeck.tsx'),
        'utf8',
      );
      expect(deckSrc).toMatch(/useIsomorphicLayoutEffect\(\(\)\s*=>\s*\{\s*syncNleScrollTop\(\);/);
      expect(deckSrc).toContain('bindNleScrollSync(bodyEl');
      expect(deckSrc).not.toMatch(/ro\.disconnect\(\);\s*\},\s*\[[^\]]*trackData\.totalHeightPx/s);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ALL_VECTOR_ICON_IDS } from '../../../engine/icons';
import { ROLES_SPEC } from '../../../engine/roles';
import { THEMES } from '../../../engine/themes';
import {
  REAL_EPOCH_FLOOR_MS,
  formatDurationSummary,
  formatElapsedClock,
  formatUtcDateBadge,
  formatWallClockHhMm,
  formatWallClockHhMmSs,
} from '../../../engine/timelineFormatting';
import type {
  BlockLogEntry,
  BlockLogKind,
  DagCausalEdge,
  DagTrackBlock,
  ThemeId,
  ThemePalette,
} from '../../../engine/types';
import { scanSourceForViewportViolations } from '../../../engine/__tests__/viewportContainmentGate.test';
import {
  ViewSwitcherPopover,
  type ViewSwitcherOption,
  type ViewSwitcherPopoverProps,
  type WorkbenchViewId,
} from '../../desktop/ViewSwitcherPopover';
import {
  BlockLogPanel,
  filterBlockLogEntries,
  formatLogOffsetMs,
  formatLogStartTimestamp,
  type BlockLogFilterId,
  type BlockLogPanelProps,
} from '../BlockLogPanel';
import {
  TimelineCausalOverlay,
  type TimelineCausalAnchor,
  type TimelineCausalOverlayProps,
} from '../TimelineCausalOverlay';
import {
  TimelineClip,
  TimelineIdleFoldBridge,
  TimelineNestedClip,
  type TimelineClipProps,
  type TimelineIdleFoldBridgeProps,
  type TimelineInteractionMode,
  type TimelineNestedClipProps,
} from '../TimelineClip';
import {
  TIMELINE_RAIL_PRESET_METRICS,
  TimelineTrackRail,
  type TimelineRailPreset,
  type TimelineTrackRailProps,
  type TimelineTrackRailRow,
} from '../TimelineTrackRail';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../../..');

const ALL_THEMES: readonly ThemeId[] = ['daylight', 'cyber', 'watercolor'];

const ZERO_EMOJI_OR_ARROW_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2190-\\u21FF]',
    '[\\u4E00-\\u9FFF\\u3040-\\u30FF]',
  ].join('|'),
  'u',
);

const RAW_ENUM_TOKEN_RE =
  /\b(?:tool_edit|test_check|tool_read|needs_you|(?:term|mcp|proto|role)_[a-z0-9_]+|orchestrator|builder|strategist|creator|auditor)\b/;

const GLOSSARY_AVOID_RE =
  /\b(?:map|seat|seats|worker|workers|bot|bots|packet|packets|file|files|brief|briefs|deliverable|deliverables|result|results|artifact|artifacts|popup|popups|channel|channels|aura|auras|buff|buffs|zone|zones|widget|widgets|chat room|tile|tiles|build)\b/i;

function makeBlock(overrides: Partial<DagTrackBlock> = {}): DagTrackBlock {
  return {
    blockId: 'blk-1',
    threadId: 'factory-32',
    runId: 'run-32',
    trackAgentId: 'kai',
    role: 'builder',
    phase: 'implementation',
    eventType: 'task.assigned',
    startedAt: '2026-12-07T04:00:00Z',
    endedAt: '2026-12-07T04:00:12Z',
    durationMs: 12_000,
    laneIndex: 0,
    station: 'workstation',
    headline: 'Implement timeline kit',
    summary: 'Author additive timeline views and tests',
    ...overrides,
  };
}

function makeCausalEdge(overrides: Partial<DagCausalEdge> = {}): DagCausalEdge {
  return {
    edgeId: 'edge-1',
    fromBlockId: 'blk-1',
    fromAgentId: 'miro',
    toBlockId: 'blk-2',
    toAgentId: 'kai',
    kind: 'dossier',
    transferMode: 'drone',
    timestampMs: 1200,
    ...overrides,
  };
}

function makeLogEntry(overrides: Partial<BlockLogEntry> = {}): BlockLogEntry {
  return {
    seq: 1,
    tsMs: 1_733_544_001_000,
    offsetMs: 1200,
    kind: 'comms',
    actorId: 'kai',
    summary: 'Accepted Dossier handoff',
    ...overrides,
  };
}

function findElements(
  node: ReactNode,
  predicate: (el: ReactElement<Record<string, unknown>>) => boolean,
): ReactElement<Record<string, unknown>>[] {
  const matches: ReactElement<Record<string, unknown>>[] = [];
  const visit = (cur: ReactNode) => {
    if (Array.isArray(cur)) {
      for (const child of cur) visit(child);
      return;
    }
    if (!isValidElement(cur)) {
      return;
    }
    const el = cur as ReactElement<Record<string, unknown>>;
    if (predicate(el)) {
      matches.push(el);
    }
    const children = el.props?.children as ReactNode;
    if (children !== undefined) {
      visit(children);
    }
  };
  visit(node);
  return matches;
}

function findByTestId(
  node: ReactNode,
  testId: string,
): ReactElement<Record<string, unknown>> {
  const hits = findElements(node, (el) => el.props?.['data-testid'] === testId);
  expect(hits.length, `Expected element with data-testid="${testId}"`).toBeGreaterThan(0);
  return hits[0];
}

function assertCleanVisibleText(html: string, label: string) {
  const visible = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  expect(ZERO_EMOJI_OR_ARROW_RE.test(html), `Emoji/arrow/CJK in ${label}`).toBe(false);
  expect(RAW_ENUM_TOKEN_RE.test(visible), `Raw enum token in ${label}: ${visible}`).toBe(false);
  expect(GLOSSARY_AVOID_RE.test(visible), `Glossary avoid term in ${label}: ${visible}`).toBe(
    false,
  );
  for (const iconId of ALL_VECTOR_ICON_IDS) {
    expect(visible.includes(iconId), `Leaked iconId ${iconId} in ${label}`).toBe(false);
  }
}

describe('Stage 2 Phase A Dual-Dock Timeline Presentation Kit', () => {
  it('renders ViewSwitcherPopover for 4-view Right Dock and 3-view Bottom Dock with external Gate pill and semantic buttons', () => {
    const rightOptions: ViewSwitcherOption[] = [
      { id: 'timeline', label: 'Timeline', icon: 'ui_roadmap', shortcutHint: '1', altShortcutHint: 'Alt+1' },
      { id: 'inspector', label: 'Inspector', icon: 'ui_guide', shortcutHint: '2', altShortcutHint: 'Alt+2' },
      { id: 'outputs', label: 'Outputs', icon: 'prop_boxes', countLabel: '2', shortcutHint: '3', altShortcutHint: 'Alt+3' },
      { id: 'roster', label: 'Roster', icon: 'ui_people', countLabel: '5/10', shortcutHint: '4', altShortcutHint: 'Alt+4' },
    ];
    const bottomOptions: ViewSwitcherOption[] = rightOptions.slice(1);

    for (const theme of ALL_THEMES) {
      const activeView: WorkbenchViewId = 'timeline';
      const rightProps: ViewSwitcherPopoverProps = {
        theme,
        activeView,
        options: rightOptions,
        open: true,
        compact: true,
        pendingGateCount: 2,
        reducedMotion: theme === 'cyber',
        onOpenChange: () => {},
        onSelectView: () => {},
        onClickGateBadge: () => {},
      };
      const rightHtml = renderToStaticMarkup(<ViewSwitcherPopover {...rightProps} />);
      expect(rightHtml).toContain('data-testid="view-switcher-trigger"');
      expect(rightHtml).toContain('data-testid="view-switcher-popover"');
      expect(rightHtml).toContain('data-testid="view-switcher-gate-pill"');
      expect(rightHtml).toContain('Gate · 2');
      expect(rightHtml).toContain('Alt+1');
      expect(rightHtml).toContain('data-testid="view-switcher-active-timeline"');
      expect(rightHtml).not.toContain('<select');
      expect(rightHtml).not.toContain('role="menu"');

      // Ensure Gate pill sits strictly outside the trigger button markup
      const triggerEndIdx = rightHtml.indexOf('</button>');
      const gateIdx = rightHtml.indexOf('data-testid="view-switcher-gate-pill"');
      expect(triggerEndIdx).toBeGreaterThan(-1);
      expect(gateIdx).toBeGreaterThan(triggerEndIdx);

      // Ensure useId() sanitized ID has no colon
      const ariaControlsMatch = /aria-controls="([^"]+)"/.exec(rightHtml);
      expect(ariaControlsMatch?.[1]).toBeTruthy();
      expect(ariaControlsMatch?.[1]).not.toContain(':');

      assertCleanVisibleText(rightHtml, `ViewSwitcherPopover-right-${theme}`);

      const bottomHtml = renderToStaticMarkup(
        <ViewSwitcherPopover
          theme={theme}
          activeView="inspector"
          options={bottomOptions}
          open={false}
          onOpenChange={() => {}}
          onSelectView={() => {}}
        />,
      );
      expect(bottomHtml).not.toContain('data-testid="view-switcher-popover"');
      expect(bottomHtml).not.toContain('data-testid="view-switcher-gate-pill"');
      assertCleanVisibleText(bottomHtml, `ViewSwitcherPopover-bottom-${theme}`);
    }
  });

  it('handles ViewSwitcherPopover selection, Gate badge, and Escape focus restoration', () => {
    const focusSpy = vi.fn();
    const onOpenChange = vi.fn();
    const onSelectView = vi.fn();
    const onClickGateBadge = vi.fn();
    const capturedEffects: Array<() => void | (() => void)> = [];

    const idSpy = vi.spyOn(React, 'useId').mockReturnValue(':r42:');
    const refSpy = vi.spyOn(React, 'useRef').mockReturnValue({
      current: { focus: focusSpy } as unknown as HTMLButtonElement,
    });
    const effectSpy = vi.spyOn(React, 'useEffect').mockImplementation((cb) => {
      capturedEffects.push(cb);
    });

    try {
      const options: ViewSwitcherOption[] = [
        { id: 'timeline', label: 'Timeline', icon: 'ui_roadmap', shortcutHint: '1' },
        { id: 'outputs', label: 'Outputs', icon: 'prop_boxes', countLabel: '1', shortcutHint: '3' },
      ];
      const tree = ViewSwitcherPopover({
        theme: 'daylight',
        activeView: 'timeline',
        options,
        open: true,
        pendingGateCount: 1,
        onOpenChange,
        onSelectView,
        onClickGateBadge,
      });

      const popover = findByTestId(tree, 'view-switcher-popover');
      expect(String(popover.props.id)).toBe('view-switcher-popover-_r42_');

      const gateBtn = findByTestId(tree, 'view-switcher-gate-pill');
      (gateBtn.props.onClick as () => void)();
      expect(onClickGateBadge).toHaveBeenCalledTimes(1);

      const outputsOption = findByTestId(tree, 'view-switcher-option-outputs');
      (outputsOption.props.onClick as () => void)();
      expect(onSelectView).toHaveBeenCalledWith('outputs');
      expect(onOpenChange).toHaveBeenCalledWith(false);

      const rootDiv = findByTestId(tree, 'view-switcher');
      const preventDefault = vi.fn();
      const stopPropagation = vi.fn();
      (rootDiv.props.onKeyDown as (ev: unknown) => void)({
        key: 'Escape',
        preventDefault,
        stopPropagation,
      });
      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(stopPropagation).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledTimes(2);
      expect(focusSpy).toHaveBeenCalledTimes(1);
      expect(capturedEffects.length).toBe(1);

      const listeners = new Map<string, (ev: unknown) => void>();
      const prevWindow = (globalThis as { window?: unknown }).window;
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: {
          addEventListener: (name: string, fn: (ev: unknown) => void) => listeners.set(name, fn),
          removeEventListener: (name: string) => listeners.delete(name),
        },
      });
      try {
        const cleanup = capturedEffects[0]();
        const winKeyDown = listeners.get('keydown');
        expect(typeof winKeyDown).toBe('function');
        const winPrevent = vi.fn();
        winKeyDown?.({ key: 'Escape', defaultPrevented: false, preventDefault: winPrevent });
        expect(winPrevent).toHaveBeenCalledTimes(1);
        expect(onOpenChange).toHaveBeenCalledTimes(3);
        expect(focusSpy).toHaveBeenCalledTimes(2);
        if (typeof cleanup === 'function') cleanup();
        expect(listeners.has('keydown')).toBe(false);
      } finally {
        Object.defineProperty(globalThis, 'window', {
          configurable: true,
          writable: true,
          value: prevWindow,
        });
      }
    } finally {
      idSpy.mockRestore();
      refSpy.mockRestore();
      effectSpy.mockRestore();
    }
  });

  it('renders TimelineTrackRail across all 3 presets and themes with FrontPortraitSvg, untruncated desktop roles, and overlap toggles', () => {
    const rows: TimelineTrackRailRow[] = [
      {
        agentId: 'ara',
        agentName: 'Ara',
        roleId: 'orchestrator',
        roleLabel: ROLES_SPEC.orchestrator.name,
        roleColor: ROLES_SPEC.orchestrator.color,
        blockCount: 3,
        overlapCount: 2,
        expanded: false,
        selected: true,
      },
      {
        agentId: 'miro',
        agentName: 'Miro',
        roleId: 'strategist',
        roleLabel: ROLES_SPEC.strategist.name,
        roleColor: ROLES_SPEC.strategist.color,
        blockCount: 2,
      },
      {
        agentId: 'zoe',
        agentName: 'Zoe',
        roleId: 'creator',
        roleLabel: ROLES_SPEC.creator.name,
        roleColor: ROLES_SPEC.creator.color,
        blockCount: 2,
      },
      {
        agentId: 'kai',
        agentName: 'Kai',
        roleId: 'builder',
        roleLabel: ROLES_SPEC.builder.name,
        roleColor: ROLES_SPEC.builder.color,
        blockCount: 4,
        overlapCount: 2,
      },
      {
        agentId: 'leo',
        agentName: 'Leo',
        roleId: 'auditor',
        roleLabel: ROLES_SPEC.auditor.name,
        roleColor: ROLES_SPEC.auditor.color,
        blockCount: 2,
        dimmed: true,
      },
    ];

    const presets: readonly TimelineRailPreset[] = [
      'desktop_bottom',
      'desktop_right',
      'mobile_sticky',
    ];
    expect(TIMELINE_RAIL_PRESET_METRICS.desktop_bottom).toEqual({
      railWidthPx: 168,
      portraitSizePx: 26,
      minRowHeightPx: 38,
    });
    expect(TIMELINE_RAIL_PRESET_METRICS.desktop_right).toEqual({
      railWidthPx: 112,
      portraitSizePx: 22,
      minRowHeightPx: 38,
    });
    expect(TIMELINE_RAIL_PRESET_METRICS.mobile_sticky).toEqual({
      railWidthPx: 46,
      portraitSizePx: 26,
      minRowHeightPx: 38,
    });

    for (const preset of presets) {
      for (const theme of ALL_THEMES) {
        const railProps: TimelineTrackRailProps = {
          theme,
          preset,
          rows,
          reducedMotion: true,
          onSelectAgent: () => {},
          onToggleExpand: () => {},
        };
        const html = renderToStaticMarkup(<TimelineTrackRail {...railProps} />);
        expect(html).toContain('data-testid="timeline-track-rail"');
        expect(html).toContain(`data-rail-preset="${preset}"`);
        expect(html).toContain('data-portrait-agent="ara"');
        expect(html).toContain('data-portrait-agent="miro"');
        expect(html).toContain('data-portrait-agent="zoe"');
        expect(html).toContain('data-portrait-agent="kai"');
        expect(html).toContain('data-portrait-agent="leo"');
        expect(html).toContain('data-testid="timeline-rail-expand-ara"');
        expect(html).toContain('data-testid="timeline-rail-expand-kai"');
        expect(html).toContain('data-dimmed="true"');
        expect(html).toContain('x2');
        expect(html).toContain(`width:${TIMELINE_RAIL_PRESET_METRICS[preset].railWidthPx}px`);
        if (preset === 'desktop_bottom' || preset === 'desktop_right') {
          for (const roleName of ['Orchestrator', 'Strategist', 'Creator', 'Builder', 'Auditor']) {
            expect(html).toContain(`>${roleName}<`);
          }
        }
        assertCleanVisibleText(html, `TimelineTrackRail-${preset}-${theme}`);
      }
    }

    const onSelectAgent = vi.fn();
    const onToggleExpand = vi.fn();
    const tree = TimelineTrackRail({
      theme: 'cyber',
      preset: 'desktop_right',
      rows,
      onSelectAgent,
      onToggleExpand,
    });
    const selectBtn = findByTestId(tree, 'timeline-rail-select-kai');
    expect(findElements(selectBtn, (el) => el.type === 'button')).toHaveLength(1);
    (selectBtn.props.onClick as () => void)();
    expect(onSelectAgent).toHaveBeenCalledWith('kai');

    const expandBtn = findByTestId(tree, 'timeline-rail-expand-ara');
    (expandBtn.props.onClick as () => void)();
    expect(onToggleExpand).toHaveBeenCalledWith('ara');
  });

  it('renders Option A NLE clips, collapsed pulse strip, pure stealth Idle Fold, and Desktop vs Mobile 2-Stage Tap separation', () => {
    const passBlock = makeBlock({
      blockId: 'blk-pass',
      trackAgentId: 'leo',
      role: 'auditor',
      eventType: 'qa.completed',
      verdict: 'PASS',
      headline: 'Verify export gates',
    });
    const specBlock = makeBlock({
      blockId: 'blk-spec',
      trackAgentId: 'miro',
      role: 'strategist',
      phase: 'spec',
      eventType: 'dossier.relayed',
      headline: 'Author Dossier spec',
    });
    const phase1Block = makeBlock({
      blockId: 'blk-p1',
      trackAgentId: 'zoe',
      role: 'creator',
      phase: 'phase_1',
      eventType: 'tool.invoked',
      headline: 'Touch pan shell',
    });
    const sealedBlock = makeBlock({
      blockId: 'blk-sealed',
      trackAgentId: 'ara',
      role: 'orchestrator',
      eventType: 'output.archived',
      headline: 'Merged and sealed',
    });
    const reviseMilestone = makeBlock({
      blockId: 'blk-revise',
      trackAgentId: 'leo',
      role: 'auditor',
      eventType: 'qa.completed',
      verdict: 'REVISE',
      isMilestone: true,
      durationMs: 0,
      headline: 'Request spacing fix',
    });
    const gateMilestone = makeBlock({
      blockId: 'blk-gate',
      trackAgentId: 'ara',
      role: 'orchestrator',
      eventType: 'hitl.requested',
      isMilestone: true,
      durationMs: 0,
      headline: 'Approval Gate',
    });

    const roleGradientPairs: ReadonlyArray<{
      role: DagTrackBlock['role'];
      agentId: DagTrackBlock['trackAgentId'];
      gradTop: string;
      color: string;
    }> = [
      { role: 'orchestrator', agentId: 'ara', gradTop: '#3b82f6', color: '#2563eb' },
      { role: 'strategist', agentId: 'miro', gradTop: '#06b6d4', color: '#0891b2' },
      { role: 'creator', agentId: 'zoe', gradTop: '#ec4899', color: '#db2777' },
      { role: 'builder', agentId: 'kai', gradTop: '#34d399', color: '#10b981' },
      { role: 'auditor', agentId: 'leo', gradTop: '#f59e0b', color: '#d97706' },
    ];
    for (const pair of roleGradientPairs) {
      const gradHtml = renderToStaticMarkup(
        <TimelineClip
          block={makeBlock({
            blockId: `blk-${pair.role}`,
            trackAgentId: pair.agentId,
            role: pair.role,
          })}
          leftPx={0}
          widthPx={130}
          theme="daylight"
          expandedSubLane
          dimmed
        />,
      );
      expect(gradHtml).toContain(`--timeline-clip-grad-top:${pair.gradTop}`);
      expect(gradHtml).toContain(`--timeline-clip-role-color:${pair.color}`);
      expect(gradHtml).toContain('data-sublane="true"');
      expect(gradHtml).toContain('data-dimmed="true"');
      expect(gradHtml).toContain('class="timeline-clip__icon-chip"');
      expect(gradHtml).toContain('class="timeline-clip__trim-ear"');
    }

    for (const theme of ALL_THEMES) {
      const clipProps: TimelineClipProps = {
        block: passBlock,
        leftPx: 20,
        widthPx: 140,
        theme,
        selected: true,
        spotlightActive: true,
      };
      const passHtml = renderToStaticMarkup(<TimelineClip {...clipProps} />);
      expect(passHtml).toContain('data-clip-badge="pass"');
      expect(passHtml).toContain('PASS');
      expect(passHtml).toContain('class="timeline-clip__trim-ear"');
      expect(passHtml).toContain('class="timeline-clip__icon-chip"');
      assertCleanVisibleText(passHtml, `TimelineClip-pass-${theme}`);

      const specHtml = renderToStaticMarkup(
        <TimelineClip block={specBlock} leftPx={0} widthPx={120} theme={theme} />,
      );
      expect(specHtml).toContain('>SPEC<');
      assertCleanVisibleText(specHtml, `TimelineClip-spec-${theme}`);

      const phase1Html = renderToStaticMarkup(
        <TimelineClip block={phase1Block} leftPx={0} widthPx={120} theme={theme} />,
      );
      expect(phase1Html).toContain('>PHASE 1<');
      assertCleanVisibleText(phase1Html, `TimelineClip-phase1-${theme}`);

      const sealedHtml = renderToStaticMarkup(
        <TimelineClip block={sealedBlock} leftPx={0} widthPx={120} theme={theme} />,
      );
      expect(sealedHtml).toContain('SEALED');
      assertCleanVisibleText(sealedHtml, `TimelineClip-sealed-${theme}`);

      const concurrentClipHtml = renderToStaticMarkup(
        <TimelineClip
          block={makeBlock({ blockId: 'blk-conc', headline: 'Parallel batch' })}
          leftPx={0}
          widthPx={150}
          concurrentCount={2}
          theme={theme}
        />,
      );
      expect(concurrentClipHtml).toContain('data-concurrent-collapsed="true"');
      expect(concurrentClipHtml).toContain('data-testid="timeline-clip-pulse-blk-conc"');
      expect(concurrentClipHtml).toContain('x2');
      assertCleanVisibleText(concurrentClipHtml, `TimelineClip-concurrent-${theme}`);

      const reviseHtml = renderToStaticMarkup(
        <TimelineClip
          block={reviseMilestone}
          leftPx={170}
          widthPx={8}
          theme={theme}
          isMilestone
        />,
      );
      expect(reviseHtml).toContain('data-milestone-diamond="true"');
      expect(reviseHtml).toContain('data-clip-badge="revise"');
      expect(reviseHtml).toContain('REVISE');
      expect(reviseHtml).toContain('width:20px');
      assertCleanVisibleText(reviseHtml, `TimelineClip-revise-${theme}`);

      const gateHtml = renderToStaticMarkup(
        <TimelineClip block={gateMilestone} leftPx={210} widthPx={18} theme={theme} />,
      );
      expect(gateHtml).toContain('data-clip-badge="gate"');
      expect(gateHtml).toContain('NEEDS YOU');
      assertCleanVisibleText(gateHtml, `TimelineClip-gate-${theme}`);

      const nestedCollapsedHtml = renderToStaticMarkup(
        <TimelineNestedClip
          block={makeBlock({ blockId: 'blk-parent-col', isContainer: true, headline: 'Stage handoff' })}
          leftPx={10}
          widthPx={180}
          childCount={2}
          expanded={false}
          theme={theme}
          onToggleExpand={() => {}}
        />,
      );
      expect(nestedCollapsedHtml).toContain('data-concurrent-collapsed="true"');
      expect(nestedCollapsedHtml).toContain('data-testid="timeline-nested-pulse-blk-parent-col"');
      expect(nestedCollapsedHtml).toContain('class="timeline-clip__trim-ear"');
      expect(nestedCollapsedHtml).not.toContain('data-testid="timeline-nested-sublanes-blk-parent-col"');
      assertCleanVisibleText(nestedCollapsedHtml, `TimelineNestedClip-collapsed-${theme}`);

      const nestedProps: TimelineNestedClipProps = {
        block: makeBlock({ blockId: 'blk-parent', isContainer: true, headline: 'Phase A batch' }),
        leftPx: 10,
        widthPx: 220,
        childCount: 3,
        expanded: true,
        theme,
        onToggleExpand: () => {},
        children: <TimelineClip block={passBlock} leftPx={0} widthPx={120} theme={theme} />,
      };
      const nestedHtml = renderToStaticMarkup(<TimelineNestedClip {...nestedProps} />);
      expect(nestedHtml).toContain('data-testid="timeline-nested-clip-blk-parent"');
      expect(nestedHtml).toContain('data-expanded="true"');
      expect(nestedHtml).toContain('data-testid="timeline-nested-sublanes-blk-parent"');
      expect(nestedHtml).toContain('x3');
      assertCleanVisibleText(nestedHtml, `TimelineNestedClip-${theme}`);

      const foldProps: TimelineIdleFoldBridgeProps = {
        foldGroupId: 'fold-1',
        leftPx: 260,
        durationMs: 14_200,
        theme,
        heightPx: 120,
        reducedMotion: true,
      };
      const foldHtml = renderToStaticMarkup(<TimelineIdleFoldBridge {...foldProps} />);
      expect(foldHtml).toContain('data-testid="timeline-idle-fold-fold-1"');
      expect(foldHtml).toContain('data-stealth="true"');
      expect(foldHtml).toContain('data-revealed="false"');
      expect(foldHtml).toContain('data-visible="false"');
      expect(foldHtml).toContain('class="timeline-idle-fold__veil"');
      expect(foldHtml).not.toContain('timeline-idle-fold__hatch');
      expect(foldHtml).not.toContain('timeline-idle-fold__badge');
      expect(foldHtml).toContain('width:24px');
      expect(foldHtml).toContain('Idle Fold');
      expect(foldHtml).toContain('+14.2s');
      assertCleanVisibleText(foldHtml, `TimelineIdleFoldBridge-${theme}`);

      const foldExternalHtml = renderToStaticMarkup(
        <TimelineIdleFoldBridge {...foldProps} externalHud />,
      );
      expect(foldExternalHtml).not.toContain('data-idle-fold-hud="true"');

      const foldRulerHtml = renderToStaticMarkup(
        <TimelineIdleFoldBridge {...foldProps} variant="ruler" revealed />,
      );
      expect(foldRulerHtml).toContain('data-testid="timeline-idle-fold-ruler-fold-1"');
      expect(foldRulerHtml).toContain('data-fold-variant="ruler"');
      expect(foldRulerHtml).toContain('data-revealed="true"');
      expect(foldRulerHtml).toContain('class="timeline-idle-fold__ruler-notch"');

      const foldHudHtml = renderToStaticMarkup(
        <TimelineIdleFoldBridge
          {...foldProps}
          variant="hud"
          revealed
          timeRangeLabel="01:12 -> 01:31"
          summaryLabel="Owner Gate Wait"
          hudStyle={{ left: '120px', top: '40px' }}
        />,
      );
      expect(foldHudHtml).toContain('data-testid="timeline-idle-fold-hud"');
      expect(foldHudHtml).toContain('data-visible="true"');
      expect(foldHudHtml).toContain('01:12 -&gt; 01:31');
      expect(foldHudHtml).toContain('Owner Gate Wait');
      assertCleanVisibleText(foldHudHtml, `TimelineIdleFoldHud-${theme}`);

      const longFoldHudHtml = renderToStaticMarkup(
        <TimelineIdleFoldBridge
          {...foldProps}
          durationMs={3_900_000}
          variant="hud"
          revealed
          timeRangeLabel="06:56:45 - 08:01:45"
          summaryLabel="Owner Gate Wait"
        />,
      );
      expect(longFoldHudHtml).toContain('+1h 05m');
      expect(longFoldHudHtml).toContain('class="timeline-idle-fold__hud-range"');
      expect(longFoldHudHtml).toContain('06:56:45 - 08:01:45');
      expect(longFoldHudHtml).toContain('class="timeline-idle-fold__hud-summary"');
      assertCleanVisibleText(longFoldHudHtml, `TimelineIdleFoldHud-long-${theme}`);

      const longClipHtml = renderToStaticMarkup(
        <TimelineClip
          block={makeBlock({ blockId: 'blk-long', durationMs: 22_820_000 })}
          leftPx={24}
          widthPx={220}
          theme={theme}
        />,
      );
      expect(longClipHtml).toContain('6h 20m');
      expect(longClipHtml).not.toContain('380m');
      assertCleanVisibleText(longClipHtml, `TimelineClip-long-${theme}`);
    }

    // Pure Stealth Idle Fold hover, focus, tap reveal, ruler stopPropagation, and zero-rebuild HUD updates
    const foldStates = new Map<string, Array<[boolean, (v: boolean) => void]>>();
    let foldStateKey = 'seam-fold-1';
    let foldStateIdx = 0;
    const foldStateSpy = vi.spyOn(React, 'useState').mockImplementation(((init: unknown) => {
      let slots = foldStates.get(foldStateKey);
      if (!slots) {
        slots = [];
        foldStates.set(foldStateKey, slots);
      }
      const idx = foldStateIdx++;
      if (idx >= slots.length) {
        const tuple: [boolean, (v: boolean) => void] = [
          Boolean(init),
          (nextVal: boolean) => {
            tuple[0] = nextVal;
          },
        ];
        slots.push(tuple);
      }
      return slots[idx];
    }) as typeof React.useState);

    try {
      const onRevealChange = vi.fn();
      foldStateKey = 'seam-fold-1';
      foldStateIdx = 0;
      const seamTree = TimelineIdleFoldBridge({
        foldGroupId: 'fold-1',
        leftPx: 140,
        durationMs: 1_122_000,
        theme: 'daylight',
        onRevealChange,
      });
      const seamBtn = findByTestId(seamTree, 'timeline-idle-fold-fold-1');
      (seamBtn.props.onPointerEnter as (ev: unknown) => void)({ pointerType: 'touch' });
      expect(onRevealChange).not.toHaveBeenCalled();
      (seamBtn.props.onPointerEnter as (ev: unknown) => void)({ pointerType: 'mouse' });
      expect(onRevealChange).toHaveBeenCalledWith('fold-1', true, 'hover');
      (seamBtn.props.onPointerLeave as (ev: unknown) => void)({ pointerType: 'mouse' });
      expect(onRevealChange).toHaveBeenCalledWith('fold-1', false, 'hover');
      (seamBtn.props.onFocus as () => void)();
      expect(onRevealChange).toHaveBeenCalledWith('fold-1', true, 'focus');
      (seamBtn.props.onBlur as () => void)();
      expect(onRevealChange).toHaveBeenCalledWith('fold-1', false, 'focus');
      const seamClickStop = vi.fn();
      (seamBtn.props.onClick as (ev: unknown) => void)({ stopPropagation: seamClickStop });
      expect(seamClickStop).toHaveBeenCalledTimes(1);
      expect(onRevealChange).toHaveBeenCalledWith('fold-1', true, 'tap');

      foldStateKey = 'ruler-fold-1';
      foldStateIdx = 0;
      const rulerTree = TimelineIdleFoldBridge({
        foldGroupId: 'fold-1',
        leftPx: 140,
        durationMs: 1_122_000,
        theme: 'daylight',
        variant: 'ruler',
        onRevealChange,
      });
      const rulerBtn = findByTestId(rulerTree, 'timeline-idle-fold-ruler-fold-1');
      const rulerDownStop = vi.fn();
      (rulerBtn.props.onPointerDown as (ev: unknown) => void)({ stopPropagation: rulerDownStop });
      expect(rulerDownStop).toHaveBeenCalledTimes(1);

      // Persistent HUD node updates coordinates and content in place without changing element type/testid across pointermove
      foldStateKey = 'hud-persistent-1';
      foldStateIdx = 0;
      const hudFrame1 = findByTestId(
        TimelineIdleFoldBridge({
          foldGroupId: 'fold-1',
          leftPx: 140,
          durationMs: 1_122_000,
          theme: 'daylight',
          variant: 'hud',
          revealed: true,
          timeRangeLabel: '01:12 -> 01:31',
          hudStyle: { left: '120px', top: '42px' },
        }),
        'timeline-idle-fold-hud',
      );
      foldStateIdx = 0;
      const hudFrame2 = findByTestId(
        TimelineIdleFoldBridge({
          foldGroupId: 'fold-2',
          leftPx: 260,
          durationMs: 256_000,
          theme: 'daylight',
          variant: 'hud',
          revealed: true,
          timeRangeLabel: '02:04 -> 02:08',
          hudStyle: { left: '240px', top: '48px' },
        }),
        'timeline-idle-fold-hud',
      );
      expect(hudFrame1.type).toBe(hudFrame2.type);
      expect(hudFrame1.props['data-testid']).toBe('timeline-idle-fold-hud');
      expect(hudFrame2.props['data-testid']).toBe('timeline-idle-fold-hud');
      expect(hudFrame1.props['data-fold-group-id']).toBe('fold-1');
      expect(hudFrame2.props['data-fold-group-id']).toBe('fold-2');
      expect((hudFrame2.props.style as Record<string, string>).left).toBe('240px');
    } finally {
      foldStateSpy.mockRestore();
    }

    // Desktop vs Mobile 2-Stage Tap separation
    const desktopMode: TimelineInteractionMode = 'desktop';
    const onPreviewDesktop = vi.fn();
    const onSelectDesktop = vi.fn();
    const onActivateDesktop = vi.fn();
    const slotRefs = new Map<string, Array<{ current: unknown }>>();
    let activeKey = 'desktop-blk-pass';
    let slotIdx = 0;
    const clipRefSpy = vi.spyOn(React, 'useRef').mockImplementation((initialValue) => {
      let slots = slotRefs.get(activeKey);
      if (!slots) {
        slots = [];
        slotRefs.set(activeKey, slots);
      }
      const idx = slotIdx++;
      if (idx >= slots.length) {
        slots.push({ current: initialValue });
      }
      return slots[idx];
    });

    try {
      activeKey = 'desktop-blk-pass';
      slotIdx = 0;
      const desktopClipTree = TimelineClip({
        block: passBlock,
        leftPx: 0,
        widthPx: 120,
        theme: 'daylight',
        interactionMode: desktopMode,
        onPreviewBlock: onPreviewDesktop,
        onSelectBlock: onSelectDesktop,
        onActivateBlock: onActivateDesktop,
      });
      const desktopBtn = findByTestId(desktopClipTree, 'timeline-clip-blk-pass');
      (desktopBtn.props.onPointerEnter as (ev: unknown) => void)({ pointerType: 'touch' });
      expect(onPreviewDesktop).not.toHaveBeenCalled();
      (desktopBtn.props.onPointerEnter as (ev: unknown) => void)({ pointerType: 'mouse' });
      expect(onPreviewDesktop).toHaveBeenCalledWith('blk-pass');
      (desktopBtn.props.onClick as (ev: unknown) => void)({ detail: 1 });
      expect(onSelectDesktop).toHaveBeenCalledWith('blk-pass');
      expect(onActivateDesktop).toHaveBeenCalledWith('blk-pass');

      // Nested clip collapsed + toggle callback
      const onToggleExpand = vi.fn();
      const collapsedNested = TimelineNestedClip({
        block: makeBlock({ blockId: 'blk-nest' }),
        leftPx: 0,
        widthPx: 100,
        childCount: 2,
        expanded: false,
        theme: 'watercolor',
        onToggleExpand,
      });
      expect(
        findElements(
          collapsedNested,
          (el) => el.props?.['data-testid'] === 'timeline-nested-sublanes-blk-nest',
        ),
      ).toHaveLength(0);
      const toggleBtn = findByTestId(collapsedNested, 'timeline-nested-expand-blk-nest');
      (toggleBtn.props.onClick as () => void)();
      expect(onToggleExpand).toHaveBeenCalledWith('blk-nest');
    } finally {
      clipRefSpy.mockRestore();
    }
  });

  it('guards mobile_two_tap across stateful pointerEnter(touch) -> pointerDown -> focus -> pointerUp -> click sequences and preserves keyboard focus/activation', () => {
    const clipA = makeBlock({ blockId: 'blk-a', headline: 'Clip A' });
    const clipB = makeBlock({ blockId: 'blk-b', headline: 'Clip B' });
    const clipC = makeBlock({ blockId: 'blk-c', headline: 'Clip C' });
    const clipD = makeBlock({ blockId: 'blk-d', headline: 'Clip D' });
    const mobileMode: TimelineInteractionMode = 'mobile_two_tap';

    let previewedBlockId: string | null = null;
    let selectedBlockId: string | null = null;

    const onPreviewBlock = vi.fn((blockId: string) => {
      previewedBlockId = blockId;
    });
    const onSelectBlock = vi.fn((blockId: string) => {
      selectedBlockId = blockId;
    });
    const onActivateBlock = vi.fn((blockId: string) => {
      selectedBlockId = blockId;
    });

    const clipRefs = new Map<string, Array<{ current: unknown }>>();
    let renderKey = '';
    let hookIndex = 0;
    const refSpy = vi.spyOn(React, 'useRef').mockImplementation((initialValue) => {
      let slots = clipRefs.get(renderKey);
      if (!slots) {
        slots = [];
        clipRefs.set(renderKey, slots);
      }
      const idx = hookIndex++;
      if (idx >= slots.length) {
        slots.push({ current: initialValue });
      }
      return slots[idx];
    });

    const renderStatefulClip = (block: DagTrackBlock) => {
      renderKey = block.blockId;
      hookIndex = 0;
      const tree = TimelineClip({
        block,
        leftPx: 0,
        widthPx: 120,
        theme: 'daylight',
        interactionMode: mobileMode,
        previewed: previewedBlockId === block.blockId,
        selected: selectedBlockId === block.blockId,
        onPreviewBlock,
        onSelectBlock,
        onActivateBlock,
      });
      return findByTestId(tree, `timeline-clip-${block.blockId}`);
    };

    const runTouchTapSequence = (block: DagTrackBlock) => {
      const btnEnter = renderStatefulClip(block);
      (btnEnter.props.onPointerEnter as (ev: unknown) => void)({ pointerType: 'touch' });

      const btnDown = renderStatefulClip(block);
      (btnDown.props.onPointerDown as (ev: unknown) => void)({ pointerType: 'touch' });

      const btnFocus = renderStatefulClip(block);
      (btnFocus.props.onFocus as () => void)();

      // pointerUp precedes click in real Chromium touch sequences; verify re-render before click
      const btnUp = renderStatefulClip(block);
      (btnUp.props.onPointerUp as ((ev: unknown) => void) | undefined)?.({ pointerType: 'touch' });

      const btnClick = renderStatefulClip(block);
      (btnClick.props.onClick as (ev: unknown) => void)({ detail: 1 });

      return renderStatefulClip(block);
    };

    try {
      // 1. Tap 1 on initially unpreviewed clip A: previews only, zero select/activate
      const afterTap1A = runTouchTapSequence(clipA);
      expect(afterTap1A.props['data-previewed']).toBe('true');
      expect(afterTap1A.props['data-selected']).toBe('false');
      expect(onPreviewBlock).toHaveBeenCalledTimes(1);
      expect(onPreviewBlock).toHaveBeenCalledWith('blk-a');
      expect(onSelectBlock).not.toHaveBeenCalled();
      expect(onActivateBlock).not.toHaveBeenCalled();

      // 2. Tap 2 on now-previewed clip A: commits select & activate
      const afterTap2A = runTouchTapSequence(clipA);
      expect(afterTap2A.props['data-previewed']).toBe('true');
      expect(afterTap2A.props['data-selected']).toBe('true');
      expect(onSelectBlock).toHaveBeenCalledTimes(1);
      expect(onSelectBlock).toHaveBeenCalledWith('blk-a');
      expect(onActivateBlock).toHaveBeenCalledTimes(1);
      expect(onActivateBlock).toHaveBeenCalledWith('blk-a');

      // 3. Switching to clip B after clip A was previewed: Tap 1 previews B only, Tap 2 selects B
      (afterTap2A.props.onBlur as () => void)();
      const afterTap1B = runTouchTapSequence(clipB);
      expect(afterTap1B.props['data-previewed']).toBe('true');
      expect(afterTap1B.props['data-selected']).toBe('false');
      expect(onPreviewBlock).toHaveBeenLastCalledWith('blk-b');
      expect(onSelectBlock).toHaveBeenCalledTimes(1);
      expect(onActivateBlock).toHaveBeenCalledTimes(1);

      const afterTap2B = runTouchTapSequence(clipB);
      expect(afterTap2B.props['data-selected']).toBe('true');
      expect(onSelectBlock).toHaveBeenCalledTimes(2);
      expect(onSelectBlock).toHaveBeenLastCalledWith('blk-b');
      expect(onActivateBlock).toHaveBeenCalledTimes(2);
      expect(onActivateBlock).toHaveBeenLastCalledWith('blk-b');

      // 4. Cancelled pointer drag-out resets press guard; keyboard Tab focus + Enter/Space + click(detail: 0) commit
      const btnCStart = renderStatefulClip(clipC);
      (btnCStart.props.onPointerDown as (ev: unknown) => void)({ pointerType: 'touch' });
      const btnCCancel = renderStatefulClip(clipC);
      (btnCCancel.props.onPointerCancel as () => void)();
      const btnCBlur = renderStatefulClip(clipC);
      (btnCBlur.props.onBlur as () => void)();

      const previewsBeforeTab = onPreviewBlock.mock.calls.length;
      const btnCTabFocus = renderStatefulClip(clipC);
      (btnCTabFocus.props.onFocus as () => void)();
      expect(onPreviewBlock).toHaveBeenCalledTimes(previewsBeforeTab + 1);
      expect(onPreviewBlock).toHaveBeenLastCalledWith('blk-c');
      expect(onSelectBlock).toHaveBeenCalledTimes(2);

      const enterPrevent = vi.fn();
      const btnCEnter = renderStatefulClip(clipC);
      (btnCEnter.props.onKeyDown as (ev: unknown) => void)({
        key: 'Enter',
        preventDefault: enterPrevent,
      });
      expect(enterPrevent).toHaveBeenCalledTimes(1);
      expect(onSelectBlock).toHaveBeenCalledTimes(3);
      expect(onSelectBlock).toHaveBeenLastCalledWith('blk-c');
      expect(onActivateBlock).toHaveBeenCalledTimes(3);
      expect(onActivateBlock).toHaveBeenLastCalledWith('blk-c');

      const spacePrevent = vi.fn();
      const btnCSpace = renderStatefulClip(clipC);
      (btnCSpace.props.onKeyDown as (ev: unknown) => void)({
        key: ' ',
        preventDefault: spacePrevent,
      });
      expect(spacePrevent).toHaveBeenCalledTimes(1);
      expect(onSelectBlock).toHaveBeenCalledTimes(4);
      expect(onActivateBlock).toHaveBeenCalledTimes(4);

      // Keyboard-triggered click (detail === 0) on unpreviewed clip D commits immediately
      const btnDKeyboardClick = renderStatefulClip(clipD);
      (btnDKeyboardClick.props.onClick as (ev: unknown) => void)({ detail: 0 });
      expect(onSelectBlock).toHaveBeenCalledTimes(5);
      expect(onSelectBlock).toHaveBeenLastCalledWith('blk-d');
      expect(onActivateBlock).toHaveBeenCalledTimes(5);
      expect(onActivateBlock).toHaveBeenLastCalledWith('blk-d');
    } finally {
      refSpy.mockRestore();
    }
  });

  it('renders TimelineCausalOverlay with 1:1 Bezier cables, shared Vertical Sync-Bus Couplers, and ASCII defs IDs', () => {
    const anchors: TimelineCausalAnchor[] = [
      {
        edge: makeCausalEdge({ edgeId: 'e-bez', kind: 'qa_feedback' }),
        fromX: 40,
        fromY: 20,
        toX: 160,
        toY: 60,
        highlighted: true,
        activePipProgress: 0.5,
      },
      {
        edge: makeCausalEdge({ edgeId: 'e-bus-1', kind: 'dispatch' }),
        fromX: 180,
        fromY: 20,
        toX: 280,
        toY: 70,
        busGroupKey: 'fanout-1',
        activePipProgress: 0.35,
      },
      {
        edge: makeCausalEdge({ edgeId: 'e-bus-2', kind: 'dossier' }),
        fromX: 180,
        fromY: 20,
        toX: 300,
        toY: 110,
        busGroupKey: 'fanout-1',
        dimmed: true,
      },
    ];

    for (const theme of ALL_THEMES) {
      const customPalette: ThemePalette = THEMES[theme];
      const props: TimelineCausalOverlayProps = {
        theme,
        T: customPalette,
        widthPx: 400,
        heightPx: 160,
        anchors,
        reducedMotion: theme === 'watercolor',
      };
      const html = renderToStaticMarkup(<TimelineCausalOverlay {...props} />);
      expect(html).toContain('data-testid="timeline-causal-overlay"');
      expect(html).toContain('pointer-events="none"');
      expect(html).toContain('data-causal-mode="bezier"');
      expect(html).toContain('data-causal-bus="fanout-1"');
      expect(html).toContain('data-causal-mode="sync_bus"');
      expect(html).toContain('data-causal-pip="e-bez"');
      expect(html).toContain('data-causal-pip="e-bus-1"');

      // Every <defs> / marker ID must be pure ASCII with ZERO colons
      const defsIds = [...html.matchAll(/<marker[^>]+id="([^"]+)"/g)].map((m) => m[1]);
      expect(defsIds).toHaveLength(3);
      for (const id of defsIds) {
        expect(id).not.toContain(':');
        expect(/^[a-zA-Z0-9_-]+$/.test(id)).toBe(true);
      }
      assertCleanVisibleText(html, `TimelineCausalOverlay-${theme}`);
    }

    // Link modes: Off, Focus at rest (0 paths), Focus with focusedBlockId (1-hop S-splines only)
    const focusAnchors: TimelineCausalAnchor[] = [
      {
        edge: makeCausalEdge({
          edgeId: 'e-up',
          fromBlockId: 'blk-0',
          toBlockId: 'blk-2',
          kind: 'dispatch',
        }),
        fromRole: 'orchestrator',
        fromX: 20,
        fromY: 20,
        toX: 120,
        toY: 60,
        busGroupKey: 'fanout-0',
      },
      {
        edge: makeCausalEdge({
          edgeId: 'e-down',
          fromBlockId: 'blk-2',
          toBlockId: 'blk-3',
          kind: 'dossier',
        }),
        fromRole: 'builder',
        fromX: 180,
        fromY: 60,
        toX: 260,
        toY: 100,
        busGroupKey: 'fanout-2',
        activePipProgress: 0.4,
      },
      {
        edge: makeCausalEdge({
          edgeId: 'e-unrelated',
          fromBlockId: 'blk-8',
          toBlockId: 'blk-9',
          kind: 'seal',
        }),
        fromRole: 'auditor',
        fromX: 280,
        fromY: 100,
        toX: 360,
        toY: 20,
      },
    ];

    const offHtml = renderToStaticMarkup(
      <TimelineCausalOverlay
        theme="daylight"
        widthPx={400}
        heightPx={160}
        anchors={focusAnchors}
        linkMode="off"
        focusedBlockId="blk-2"
      />,
    );
    expect(offHtml).toContain('data-link-mode="off"');
    expect(offHtml).not.toContain('data-causal-mode=');
    expect(offHtml).not.toContain('data-causal-bus=');

    const focusRestHtml = renderToStaticMarkup(
      <TimelineCausalOverlay
        theme="daylight"
        widthPx={400}
        heightPx={160}
        anchors={focusAnchors}
        linkMode="focus"
        focusedBlockId={null}
      />,
    );
    expect(focusRestHtml).toContain('data-link-mode="focus"');
    expect(focusRestHtml).not.toContain('data-causal-mode=');
    expect(focusRestHtml).not.toContain('data-causal-bus=');

    const focusActiveHtml = renderToStaticMarkup(
      <TimelineCausalOverlay
        theme="daylight"
        widthPx={400}
        heightPx={160}
        anchors={focusAnchors}
        linkMode="focus"
        focusedBlockId="blk-2"
      />,
    );
    expect(focusActiveHtml).toContain('data-edge-id="e-up"');
    expect(focusActiveHtml).toContain('data-edge-id="e-down"');
    expect(focusActiveHtml).not.toContain('data-edge-id="e-unrelated"');
    expect(focusActiveHtml).not.toContain('data-causal-mode="sync_bus"');
    expect(focusActiveHtml).toContain('stroke-width="2.2"');
    expect(focusActiveHtml).toContain('stroke="#2563eb"');
    expect(focusActiveHtml).toContain('stroke="#10b981"');
    expect(focusActiveHtml).toContain('data-causal-endpoint="e-up"');
    expect(focusActiveHtml).toContain('data-causal-pip="e-down"');
    assertCleanVisibleText(focusActiveHtml, 'TimelineCausalOverlay-focus-active');
  });

  it('exercises pure UTC wall-clock, date badge, elapsed clock, and hour-aware duration formatters', () => {
    expect(REAL_EPOCH_FLOOR_MS).toBe(Date.UTC(2000, 0, 1, 0, 0, 0));

    const startEpoch = Date.UTC(2026, 11, 1, 6, 56, 45);
    const endEpoch = Date.UTC(2026, 11, 1, 13, 7, 6);
    const nextDayEpoch = Date.UTC(2026, 11, 2, 0, 15, 0);

    expect(formatWallClockHhMm(startEpoch)).toBe('06:56');
    expect(formatWallClockHhMm(endEpoch)).toBe('13:07');
    expect(formatWallClockHhMm(REAL_EPOCH_FLOOR_MS + 5_000)).toBe('00:00');
    expect(formatWallClockHhMm(Number.NaN)).toBe('00:00');
    expect(formatWallClockHhMm(Number.POSITIVE_INFINITY)).toBe('00:00');
    expect(formatWallClockHhMm(Number.NEGATIVE_INFINITY)).toBe('00:00');
    expect(formatWallClockHhMm(1e20)).toBe('00:00');
    expect(formatWallClockHhMm(-1e20)).toBe('00:00');

    expect(formatWallClockHhMmSs(startEpoch)).toBe('06:56:45');
    expect(formatWallClockHhMmSs(endEpoch)).toBe('13:07:06');
    expect(formatWallClockHhMmSs(REAL_EPOCH_FLOOR_MS + 5_000)).toBe('00:00:05');
    expect(formatWallClockHhMmSs(Number.NaN)).toBe('00:00:00');
    expect(formatWallClockHhMmSs(Number.POSITIVE_INFINITY)).toBe('00:00:00');
    expect(formatWallClockHhMmSs(1e20)).toBe('00:00:00');
    expect(formatWallClockHhMmSs(-1e20)).toBe('00:00:00');

    expect(formatUtcDateBadge(startEpoch)).toBe('Dec 01');
    expect(formatUtcDateBadge(startEpoch, endEpoch)).toBe('Dec 01');
    expect(formatUtcDateBadge(startEpoch, nextDayEpoch)).toBe('Dec 01 - Dec 02');
    expect(formatUtcDateBadge(REAL_EPOCH_FLOOR_MS)).toBe('Jan 01');
    expect(formatUtcDateBadge(startEpoch, 120_000)).toBe('Dec 01');
    expect(formatUtcDateBadge(REAL_EPOCH_FLOOR_MS - 1)).toBe('');
    expect(formatUtcDateBadge(0)).toBe('');
    expect(formatUtcDateBadge(Number.NaN)).toBe('');
    expect(formatUtcDateBadge(1e20)).toBe('');

    expect(formatElapsedClock(Number.NaN)).toBe('00:00');
    expect(formatElapsedClock(-5_000)).toBe('00:00');
    expect(formatElapsedClock(0)).toBe('00:00');
    expect(formatElapsedClock(3_599_000)).toBe('59:59');
    expect(formatElapsedClock(3_600_000)).toBe('1:00:00');
    expect(formatElapsedClock(4_455_000)).toBe('1:14:15');
    expect(formatElapsedClock(14_313_000)).toBe('3:58:33');
    expect(formatElapsedClock(22_221_000)).toBe('6:10:21');

    expect(formatDurationSummary(Number.NaN)).toBe('0ms');
    expect(formatDurationSummary(-100)).toBe('0ms');
    expect(formatDurationSummary(0)).toBe('0ms');
    expect(formatDurationSummary(450)).toBe('450ms');
    expect(formatDurationSummary(14_200)).toBe('14.2s');
    expect(formatDurationSummary(3_599_000)).toBe('59m 59s');
    expect(formatDurationSummary(3_600_000)).toBe('1h 00m');
    expect(formatDurationSummary(3_900_000)).toBe('1h 05m');
    expect(formatDurationSummary(11_528_000)).toBe('3h 12m');
    expect(formatDurationSummary(18_360_000)).toBe('5h 06m');
    expect(formatDurationSummary(22_820_000)).toBe('6h 20m');
  });

  it('exercises BlockLogPanel helpers, all 7 BlockLogKinds, clean badges, and all 3 truthful empty/footer states', () => {
    expect(formatLogOffsetMs(-150)).toBe('+00:00.0');
    expect(formatLogOffsetMs(0)).toBe('+00:00.0');
    expect(formatLogOffsetMs(4350)).toBe('+00:04.3');
    expect(formatLogOffsetMs(59_999)).toBe('+00:59.9');
    expect(formatLogOffsetMs(7_504_200)).toBe('+125:04.2');

    const epochLogTs = Date.UTC(2026, 11, 1, 10, 2, 1);
    expect(formatLogStartTimestamp({ tsMs: epochLogTs, offsetMs: 3_720_400 })).toBe('10:02:01');
    expect(formatLogStartTimestamp({ tsMs: 75_000, offsetMs: 5_000 })).toBe('01:15');
    expect(formatLogStartTimestamp({ tsMs: 4_455_000, offsetMs: 5_000 })).toBe('1:14:15');
    expect(formatLogStartTimestamp({ tsMs: 0, offsetMs: 4_350 })).toBe('+00:04.3');
    expect(formatLogStartTimestamp({ tsMs: -100, offsetMs: 4_350 })).toBe('+00:04.3');
    expect(formatLogStartTimestamp({ tsMs: Number.NaN, offsetMs: 4_350 })).toBe('+00:04.3');
    expect(formatLogStartTimestamp({ tsMs: Number.POSITIVE_INFINITY, offsetMs: 4_350 })).toBe(
      '+00:04.3',
    );

    const allKinds: readonly BlockLogKind[] = [
      'comms',
      'tool_read',
      'tool_edit',
      'command',
      'test_check',
      'verdict',
      'git',
    ];
    const unsortedEntries: BlockLogEntry[] = allKinds
      .map((kind, idx) =>
        makeLogEntry({
          seq: allKinds.length - idx,
          tsMs: 2000 + (allKinds.length - idx) * 100,
          offsetMs: (allKinds.length - idx) * 1000,
          kind,
          summary: `Logged ${kind.replace('_', ' ')} step`,
          targetRef: idx === 2 ? 'TimelineClip.tsx' : undefined,
          outcome: idx === 0 ? 'ok' : idx === 3 ? 'warn' : idx === 4 ? 'fail' : undefined,
        }),
      )
      .reverse();

    // Tie-break by seq when tsMs matches
    const tiedEntries: BlockLogEntry[] = [
      makeLogEntry({ seq: 9, tsMs: 5000, offsetMs: 5000, kind: 'comms', summary: 'Second' }),
      makeLogEntry({ seq: 3, tsMs: 5000, offsetMs: 5000, kind: 'comms', summary: 'First' }),
    ];
    expect(filterBlockLogEntries(tiedEntries, 'all').map((e) => e.seq)).toEqual([3, 9]);

    const filters: readonly BlockLogFilterId[] = ['all', 'comms', 'edits', 'tests', 'verdict'];
    expect(filterBlockLogEntries(unsortedEntries, 'all')).toHaveLength(7);
    expect(filterBlockLogEntries(unsortedEntries, 'comms').map((e) => e.kind)).toEqual(['comms']);
    expect(filterBlockLogEntries(unsortedEntries, 'edits').map((e) => e.kind)).toEqual([
      'tool_edit',
    ]);
    expect(filterBlockLogEntries(unsortedEntries, 'tests').map((e) => e.kind)).toEqual([
      'test_check',
    ]);
    expect(filterBlockLogEntries(unsortedEntries, 'verdict').map((e) => e.kind)).toEqual([
      'verdict',
    ]);

    for (const theme of ALL_THEMES) {
      // State 1: selectedBlock === null
      const noSelProps: BlockLogPanelProps = {
        theme,
        selectedBlock: null,
        entries: unsortedEntries,
        activeFilter: 'all',
        onFilterChange: () => {},
      };
      const noSelHtml = renderToStaticMarkup(<BlockLogPanel {...noSelProps} />);
      expect(noSelHtml).toContain('data-testid="block-log-empty-no-selection"');
      assertCleanVisibleText(noSelHtml, `BlockLogPanel-noSel-${theme}`);

      // State 2: selected block with 0 matching entries
      const noEntriesHtml = renderToStaticMarkup(
        <BlockLogPanel
          theme={theme}
          selectedBlock={{
            id: 'blk-1',
            agentId: 'kai',
            agentName: 'Kai',
            roleLabel: 'Builder',
            title: 'Implement timeline views',
          }}
          entries={[]}
          activeFilter="all"
          onFilterChange={() => {}}
        />,
      );
      expect(noEntriesHtml).toContain('data-testid="block-log-empty-no-entries"');
      assertCleanVisibleText(noEntriesHtml, `BlockLogPanel-noEntries-${theme}`);

      // State 3: full entries + hasMoreCursor disabled footer without cursor leak
      const fullHtml = renderToStaticMarkup(
        <BlockLogPanel
          theme={theme}
          selectedBlock={{
            id: 'blk-1',
            agentId: 'kai',
            agentName: 'Kai',
            roleLabel: 'Builder',
            title: 'Implement timeline kit',
            summary: 'All 7 log categories verified',
            durationLabel: '12.0s',
          }}
          entries={unsortedEntries}
          activeFilter="all"
          hasMoreCursor
          compact={theme === 'cyber'}
          reducedMotion={theme === 'watercolor'}
          onFilterChange={() => {}}
        />,
      );
      expect(fullHtml).toContain('data-testid="block-log-more-disabled"');
      expect(fullHtml).toContain('disabled=""');
      expect(fullHtml).toContain('More logs not available in this release');
      expect(fullHtml).toContain('Comms');
      expect(fullHtml).toContain('Read');
      expect(fullHtml).toContain('Edit');
      expect(fullHtml).toContain('Cmd');
      expect(fullHtml).toContain('Check');
      expect(fullHtml).toContain('Verdict');
      expect(fullHtml).toContain('Git');
      expect(fullHtml).toContain('OK');
      expect(fullHtml).toContain('WARN');
      expect(fullHtml).toContain('FAIL');
      assertCleanVisibleText(fullHtml, `BlockLogPanel-full-${theme}`);
    }

    const onFilterChange = vi.fn();
    for (const f of filters) {
      const panelTree = BlockLogPanel({
        theme: 'daylight',
        selectedBlock: {
          id: 'blk-1',
          agentId: 'kai',
          agentName: 'Kai',
          roleLabel: 'Builder',
          title: 'Test filters',
        },
        entries: unsortedEntries,
        activeFilter: 'all',
        onFilterChange,
      });
      const filterBtn = findByTestId(panelTree, `block-log-filter-${f}`);
      (filterBtn.props.onClick as () => void)();
      expect(onFilterChange).toHaveBeenCalledWith(f);
    }

    // Whole-Thread Role Logs scope with interleaved chronological chapter headers + 1-click return
    const roleChapters = [
      {
        blockId: 'blk-ara-1',
        chapterIndex: 1,
        headline: 'Intake and Scope',
        startSimMs: 1_000,
        startTimeLabel: '00:01',
        entries: [
          makeLogEntry({
            seq: 1,
            tsMs: 1_733_544_001_000,
            offsetMs: 1_000,
            kind: 'comms',
            actorId: 'ara',
            summary: 'Opened thread intake',
          }),
          makeLogEntry({
            seq: 3,
            tsMs: 1_733_544_004_000,
            offsetMs: 4_000,
            kind: 'verdict',
            actorId: 'ara',
            summary: 'Sealed Gate handoff',
            outcome: 'ok',
          }),
        ],
      },
      {
        blockId: 'blk-ara-2',
        chapterIndex: 2,
        headline: 'Watch Parallel Lane',
        startSimMs: 2_000,
        startTimeLabel: '00:02',
        entries: [
          makeLogEntry({
            seq: 2,
            tsMs: 1_733_544_002_500,
            offsetMs: 2_500,
            kind: 'tool_edit',
            actorId: 'ara',
            summary: 'Updated worktree checklist',
          }),
        ],
      },
    ];

    for (const theme of ALL_THEMES) {
      const roleHtml = renderToStaticMarkup(
        <BlockLogPanel
          theme={theme}
          logScope="role"
          selectedBlock={null}
          roleSummary={{
            agentId: 'ara',
            agentName: 'Ara',
            roleTitle: 'Orchestrator',
            roleColor: '#2563eb',
            clipCount: 2,
            logCount: 3,
            totalDurationLabel: '14.0s',
          }}
          chapters={roleChapters}
          entries={[]}
          activeFilter="all"
          onFilterChange={() => {}}
          onSelectChapter={() => {}}
        />,
      );
      expect(roleHtml).toContain('data-log-scope="role"');
      expect(roleHtml).toContain('Ara · Orchestrator Thread Logs');
      expect(roleHtml).toContain('Whole Thread · 2 Clips / 3 Logs');
      expect(roleHtml).toContain('data-testid="block-log-chapter-blk-ara-1"');
      expect(roleHtml).toContain('data-testid="block-log-chapter-blk-ara-2"');
      expect(roleHtml).toContain('data-testid="block-log-chapter-blk-ara-1-cont-2"');
      expect(roleHtml).toContain('data-chapter-continued="true"');
      const idx1 = roleHtml.indexOf('Opened thread intake');
      const idx2 = roleHtml.indexOf('Updated worktree checklist');
      const idx3 = roleHtml.indexOf('Sealed Gate handoff');
      expect(idx1).toBeGreaterThan(-1);
      expect(idx2).toBeGreaterThan(idx1);
      expect(idx3).toBeGreaterThan(idx2);
      assertCleanVisibleText(roleHtml, `BlockLogPanel-role-${theme}`);

      const clipWithBackHtml = renderToStaticMarkup(
        <BlockLogPanel
          theme={theme}
          logScope="clip"
          selectedBlock={{
            id: 'blk-ara-1',
            agentId: 'ara',
            agentName: 'Ara',
            roleLabel: 'Orchestrator',
            title: 'Intake and Scope',
          }}
          roleSummary={{
            agentId: 'ara',
            agentName: 'Ara',
            roleTitle: 'Orchestrator',
            clipCount: 2,
            logCount: 3,
          }}
          entries={roleChapters[0].entries}
          activeFilter="all"
          onFilterChange={() => {}}
          onBackToRoleLogs={() => {}}
        />,
      );
      expect(clipWithBackHtml).toContain('data-log-scope="clip"');
      expect(clipWithBackHtml).toContain('data-testid="block-log-back-to-role"');
      expect(clipWithBackHtml).toContain('All Ara Logs (3)');
      assertCleanVisibleText(clipWithBackHtml, `BlockLogPanel-clipBack-${theme}`);
    }

    const onSelectChapter = vi.fn();
    const onBackToRoleLogs = vi.fn();
    const roleTree = BlockLogPanel({
      theme: 'daylight',
      logScope: 'role',
      selectedBlock: null,
      roleSummary: {
        agentId: 'ara',
        agentName: 'Ara',
        roleTitle: 'Orchestrator',
        clipCount: 2,
        logCount: 3,
      },
      chapters: roleChapters,
      entries: [],
      activeFilter: 'verdict',
      onFilterChange: () => {},
      onSelectChapter,
    });
    expect(findElements(roleTree, (el) => el.props?.['data-log-kind'] !== undefined)).toHaveLength(1);
    const chBtn = findByTestId(roleTree, 'block-log-chapter-blk-ara-1');
    (chBtn.props.onClick as () => void)();
    expect(onSelectChapter).toHaveBeenCalledWith('blk-ara-1', 1_000);

    const clipBackTree = BlockLogPanel({
      theme: 'daylight',
      logScope: 'clip',
      selectedBlock: {
        id: 'blk-ara-1',
        agentId: 'ara',
        agentName: 'Ara',
        roleLabel: 'Orchestrator',
        title: 'Intake and Scope',
      },
      entries: roleChapters[0].entries,
      activeFilter: 'all',
      onFilterChange: () => {},
      onBackToRoleLogs,
    });
    const backBtn = findByTestId(clipBackTree, 'block-log-back-to-role');
    (backBtn.props.onClick as () => void)();
    expect(onBackToRoleLogs).toHaveBeenCalledTimes(1);

    // Per-event UTC occurrence start clock, synthetic elapsed clock, and fallback tooltip parity
    const clockSampleEntries: BlockLogEntry[] = [
      makeLogEntry({
        seq: 11,
        tsMs: Date.UTC(2026, 11, 1, 10, 2, 1),
        offsetMs: 3_720_400,
        kind: 'comms',
        summary: 'Real UTC epoch entry',
      }),
      makeLogEntry({
        seq: 12,
        tsMs: 75_000,
        offsetMs: 5_000,
        kind: 'test_check',
        summary: 'Synthetic elapsed entry',
      }),
      makeLogEntry({
        seq: 13,
        tsMs: 0,
        offsetMs: 4_350,
        kind: 'verdict',
        summary: 'Zero timestamp fallback entry',
      }),
    ];

    const clockHtml = renderToStaticMarkup(
      <BlockLogPanel
        theme="daylight"
        logScope="clip"
        selectedBlock={{
          id: 'blk-clock',
          agentId: 'kai',
          agentName: 'Kai',
          roleLabel: 'Builder',
          title: 'Clock verification',
        }}
        entries={clockSampleEntries}
        activeFilter="all"
        onFilterChange={() => {}}
      />,
    );
    expect(clockHtml).toContain('title="2026-12-01 10:02:01 UTC (+62:00.4 in clip)"');
    expect(clockHtml).toContain('>10:02:01<');
    expect(clockHtml).toContain('title="01:15 elapsed (+00:05.0 in clip)"');
    expect(clockHtml).toContain('>01:15<');
    expect(clockHtml).toContain('title="+00:04.3 in clip"');
    expect(clockHtml).toContain('>+00:04.3<');
    expect(clockHtml).not.toContain('1970-01-01');
    assertCleanVisibleText(clockHtml, 'BlockLogPanel-clocks');

    const clockTree = BlockLogPanel({
      theme: 'daylight',
      logScope: 'clip',
      selectedBlock: {
        id: 'blk-clock',
        agentId: 'kai',
        agentName: 'Kai',
        roleLabel: 'Builder',
        title: 'Clock verification',
      },
      entries: clockSampleEntries,
      activeFilter: 'all',
      onFilterChange: () => {},
    });
    const offsetNodes = findElements(
      clockTree,
      (el) => el.props?.className === 'block-log-panel__offset',
    );
    expect(offsetNodes).toHaveLength(3);
    expect(offsetNodes.map((n) => n.props.children)).toEqual([
      '+00:04.3',
      '01:15',
      '10:02:01',
    ]);
    expect(offsetNodes.map((n) => n.props.title)).toEqual([
      '+00:04.3 in clip',
      '01:15 elapsed (+00:05.0 in clip)',
      '2026-12-01 10:02:01 UTC (+62:00.4 in clip)',
    ]);
  });

  it('enforces Option A CSS, pure stealth Idle Fold CSS, Hard Rule 13, layering, zero-emoji, zero-innerHTML, and clean-copy invariants across all Phase A files', () => {
    const phaseAFiles = [
      'apps/studio/src/engine/timelineFormatting.ts',
      'apps/studio/src/components/desktop/ViewSwitcherPopover.tsx',
      'apps/studio/src/components/timeline/TimelineTrackRail.tsx',
      'apps/studio/src/components/timeline/TimelineClip.tsx',
      'apps/studio/src/components/timeline/TimelineCausalOverlay.tsx',
      'apps/studio/src/components/timeline/BlockLogPanel.tsx',
      'apps/studio/src/components/timeline/timelinePresentation.css',
    ];

    const hostHomeRe = new RegExp(['/', 'home', '/', 'node', '/'].join(''));
    const hostUsersRe = new RegExp(['/', 'Users', '/'].join(''));
    const hostWorkspacesRe = new RegExp(['/', 'workspaces', '/'].join(''));
    const sqliteRe = new RegExp(['\\.', 'sqlite\\b'].join(''), 'i');
    const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

    for (const relPath of phaseAFiles) {
      const source = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
      expect(scanSourceForViewportViolations(relPath, source)).toEqual([]);
      expect(ZERO_EMOJI_OR_ARROW_RE.test(source), `Emoji/arrow/CJK in ${relPath}`).toBe(false);
      expect(source).not.toMatch(/innerHTML|dangerouslySetInnerHTML|<canvas\b/i);
      expect(source).not.toMatch(/src\/store\//);
      expect(source).not.toMatch(/\buseWorkspaceStore\b/);
      expect(source).not.toMatch(/\bReact\.FC\b/);
      expect(source).not.toMatch(/\bexport\s+default\b/);
      expect(source).not.toMatch(/\d*\.?\d+(?:s|l|d)?v[wh]\b/);
      expect(source).not.toMatch(hostHomeRe);
      expect(source).not.toMatch(hostUsersRe);
      expect(source).not.toMatch(hostWorkspacesRe);
      expect(source).not.toMatch(sqliteRe);
      expect(source).not.toMatch(uuidRe);

      if (relPath.endsWith('.css')) {
        expect(source).not.toMatch(/@media\b/);
        expect(source).not.toMatch(/\bposition\s*:\s*fixed\b/);
        expect(source).not.toMatch(/repeating-linear-gradient/);
        expect(source).not.toMatch(/timeline-idle-fold__hatch/);
        expect(source).toMatch(/\.timeline-clip\s*\{[^}]*height:\s*28px;[^}]*border-radius:\s*9px;/s);
        expect(source).toMatch(/\.timeline-clip\[data-sublane="true"\][^{]*\{[^}]*height:\s*27px;/s);
        expect(source).toMatch(/\.timeline-clip\s*\{[^}]*pointer-events:\s*auto;/);
        expect(source).toMatch(/\.timeline-nested-clip\s*\{[^}]*pointer-events:\s*auto;/);
        expect(source).toMatch(/\.timeline-clip\[data-dimmed="true"\]\s*\{[^}]*opacity:\s*0\.32;/s);
        expect(source).toMatch(/\.timeline-clip\[data-selected="true"\][^{]*\{[^}]*#f97316/s);
        expect(source).toMatch(/\.timeline-idle-fold\s*\{[^}]*z-index:\s*3;/s);
        expect(source).toMatch(/\.timeline-idle-fold__veil\s*\{[^}]*opacity:\s*0;/s);
        expect(source).toMatch(/\.timeline-idle-fold--ruler\s*\{[^}]*z-index:\s*6;/s);
        expect(source).toMatch(/\.timeline-idle-fold__hud\s*\{[^}]*position:\s*absolute;[^}]*border:\s*1\.5px solid #f97316;[^}]*background:\s*rgba\(19,\s*22,\s*31,\s*0\.95\);[^}]*z-index:\s*30;[^}]*opacity:\s*0;/s);
        expect(source).toMatch(/\.timeline-idle-fold__hud-range\s*\{[^}]*white-space:\s*nowrap;/s);
        expect(source).toMatch(/\.block-log-panel__offset\s*\{[^}]*font-variant-numeric:\s*tabular-nums;[^}]*white-space:\s*nowrap;/s);
        expect(source).toMatch(/\.timeline-rail__row\s*\{[^}]*box-sizing:\s*border-box;/s);
        expect(GLOSSARY_AVOID_RE.test(source), `Glossary avoid term in CSS ${relPath}`).toBe(
          false,
        );
      }
    }
  });
});

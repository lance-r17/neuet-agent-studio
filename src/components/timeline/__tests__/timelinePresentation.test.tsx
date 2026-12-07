import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ALL_VECTOR_ICON_IDS } from '../../../engine/icons';
import { ROLES_SPEC } from '../../../engine/roles';
import { THEMES } from '../../../engine/themes';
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
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../..');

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

  it('renders TimelineTrackRail across all 3 presets and themes with FrontPortraitSvg and overlap toggles', () => {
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
        agentId: 'kai',
        agentName: 'Kai',
        roleId: 'builder',
        roleLabel: ROLES_SPEC.builder.name,
        roleColor: ROLES_SPEC.builder.color,
        blockCount: 4,
      },
    ];

    const presets: readonly TimelineRailPreset[] = [
      'desktop_bottom',
      'desktop_right',
      'mobile_sticky',
    ];
    expect(TIMELINE_RAIL_PRESET_METRICS.desktop_bottom).toEqual({
      railWidthPx: 104,
      portraitSizePx: 24,
      minRowHeightPx: 40,
    });
    expect(TIMELINE_RAIL_PRESET_METRICS.desktop_right).toEqual({
      railWidthPx: 64,
      portraitSizePx: 22,
      minRowHeightPx: 38,
    });
    expect(TIMELINE_RAIL_PRESET_METRICS.mobile_sticky).toEqual({
      railWidthPx: 44,
      portraitSizePx: 26,
      minRowHeightPx: 36,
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
        expect(html).toContain('data-portrait-agent="kai"');
        expect(html).toContain('data-testid="timeline-rail-expand-ara"');
        expect(html).toContain('x2');
        expect(html).toContain(`width:${TIMELINE_RAIL_PRESET_METRICS[preset].railWidthPx}px`);
        assertCleanVisibleText(html, `TimelineTrackRail-${preset}-${theme}`);
      }
    }

    const onSelectAgent = vi.fn();
    const onToggleExpand = vi.fn();
    const tree = TimelineTrackRail({
      theme: 'cyber',
      preset: 'desktop_bottom',
      rows,
      onSelectAgent,
      onToggleExpand,
    });
    const selectBtn = findByTestId(tree, 'timeline-rail-select-kai');
    (selectBtn.props.onClick as () => void)();
    expect(onSelectAgent).toHaveBeenCalledWith('kai');

    const expandBtn = findByTestId(tree, 'timeline-rail-expand-ara');
    (expandBtn.props.onClick as () => void)();
    expect(onToggleExpand).toHaveBeenCalledWith('ara');
  });

  it('renders TimelineClip, TimelineNestedClip, and TimelineIdleFoldBridge with Desktop vs Mobile 2-Stage Tap separation', () => {
    const passBlock = makeBlock({
      blockId: 'blk-pass',
      trackAgentId: 'leo',
      role: 'auditor',
      eventType: 'qa.completed',
      verdict: 'PASS',
      headline: 'Verify export gates',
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
      assertCleanVisibleText(passHtml, `TimelineClip-pass-${theme}`);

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
      expect(foldHtml).toContain('width:24px');
      expect(foldHtml).toContain('Idle Fold');
      expect(foldHtml).toContain('+14.2s');
      assertCleanVisibleText(foldHtml, `TimelineIdleFoldBridge-${theme}`);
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
  });

  it('exercises BlockLogPanel helpers, all 7 BlockLogKinds, clean badges, and all 3 truthful empty/footer states', () => {
    expect(formatLogOffsetMs(-150)).toBe('+00:00.0');
    expect(formatLogOffsetMs(0)).toBe('+00:00.0');
    expect(formatLogOffsetMs(4350)).toBe('+00:04.3');
    expect(formatLogOffsetMs(59_999)).toBe('+00:59.9');
    expect(formatLogOffsetMs(7_504_200)).toBe('+125:04.2');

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
  });

  it('enforces Hard Rule 13, layering, zero-emoji, zero-innerHTML, and clean-copy invariants across all 7 Phase A files', () => {
    const phaseAFiles = [
      'src/components/desktop/ViewSwitcherPopover.tsx',
      'src/components/timeline/TimelineTrackRail.tsx',
      'src/components/timeline/TimelineClip.tsx',
      'src/components/timeline/TimelineCausalOverlay.tsx',
      'src/components/timeline/BlockLogPanel.tsx',
      'src/components/timeline/timelinePresentation.css',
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
        expect(source).toMatch(/\.timeline-clip\s*\{[^}]*pointer-events:\s*auto;/);
        expect(source).toMatch(/\.timeline-nested-clip\s*\{[^}]*pointer-events:\s*auto;/);
        expect(GLOSSARY_AVOID_RE.test(source), `Glossary avoid term in CSS ${relPath}`).toBe(
          false,
        );
      }
    }
  });
});

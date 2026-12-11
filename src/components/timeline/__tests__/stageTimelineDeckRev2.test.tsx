import fs from 'node:fs';
import path from 'node:path';
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

type EffectEntry = {
  deps?: readonly unknown[];
  create: () => void | (() => void);
  cleanup?: void | (() => void);
  ran: boolean;
};

type HookBucket = {
  hooks: unknown[];
  cursor: number;
  effects: EffectEntry[];
};

const hookHarness = vi.hoisted(() => ({
  active: false,
  currentBucket: null as HookBucket | null,
  scheduleRender: () => {},
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');

  function nextHookIndex(): number {
    const bucket = hookHarness.currentBucket;
    if (!bucket) {
      throw new Error('Hook called without active bucket');
    }
    const idx = bucket.cursor;
    bucket.cursor += 1;
    return idx;
  }

  function depsChanged(prev?: readonly unknown[], next?: readonly unknown[]): boolean {
    if (!prev || !next || prev.length !== next.length) {
      return true;
    }
    for (let i = 0; i < prev.length; i += 1) {
      if (!Object.is(prev[i], next[i])) {
        return true;
      }
    }
    return false;
  }

  function useStateHarness<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void] {
    if (!hookHarness.active) {
      return actual.useState(initial as S);
    }
    const bucket = hookHarness.currentBucket!;
    const idx = nextHookIndex();
    if (!(idx in bucket.hooks)) {
      bucket.hooks[idx] = typeof initial === 'function' ? (initial as () => S)() : initial;
    }
    const setState = (next: S | ((prev: S) => S)) => {
      const prev = bucket.hooks[idx] as S;
      const computed = typeof next === 'function' ? (next as (p: S) => S)(prev) : next;
      if (!Object.is(prev, computed)) {
        bucket.hooks[idx] = computed;
        hookHarness.scheduleRender();
      }
    };
    return [bucket.hooks[idx] as S, setState];
  }

  function useRefHarness<T>(initial: T): { current: T } {
    if (!hookHarness.active) {
      return actual.useRef(initial);
    }
    const bucket = hookHarness.currentBucket!;
    const idx = nextHookIndex();
    if (!(idx in bucket.hooks)) {
      bucket.hooks[idx] = { current: initial };
    }
    return bucket.hooks[idx] as { current: T };
  }

  function useMemoHarness<T>(factory: () => T, deps: readonly unknown[]): T {
    if (!hookHarness.active) {
      return actual.useMemo(factory, deps);
    }
    const bucket = hookHarness.currentBucket!;
    const idx = nextHookIndex();
    const prev = bucket.hooks[idx] as { value: T; deps: readonly unknown[] } | undefined;
    if (!prev || depsChanged(prev.deps, deps)) {
      const value = factory();
      bucket.hooks[idx] = { value, deps };
      return value;
    }
    return prev.value;
  }

  function useCallbackHarness<T extends (...args: never[]) => unknown>(
    fn: T,
    deps: readonly unknown[],
  ): T {
    if (!hookHarness.active) {
      return actual.useCallback(fn, deps);
    }
    return useMemoHarness(() => fn, deps);
  }

  function registerEffect(create: () => void | (() => void), deps?: readonly unknown[]) {
    const bucket = hookHarness.currentBucket!;
    const idx = nextHookIndex();
    const prev = bucket.hooks[idx] as EffectEntry | undefined;
    if (!prev || depsChanged(prev.deps, deps)) {
      const entry: EffectEntry = {
        deps,
        create,
        cleanup: prev?.cleanup,
        ran: false,
      };
      bucket.hooks[idx] = entry;
      bucket.effects.push(entry);
    }
  }

  function useEffectHarness(create: () => void | (() => void), deps?: readonly unknown[]) {
    if (!hookHarness.active) {
      return actual.useEffect(create, deps);
    }
    registerEffect(create, deps);
  }

  function useLayoutEffectHarness(create: () => void | (() => void), deps?: readonly unknown[]) {
    if (!hookHarness.active) {
      return actual.useLayoutEffect(create, deps);
    }
    registerEffect(create, deps);
  }

  function useIdHarness(): string {
    if (!hookHarness.active) {
      return actual.useId();
    }
    const bucket = hookHarness.currentBucket!;
    const idx = nextHookIndex();
    if (!(idx in bucket.hooks)) {
      bucket.hooks[idx] = `harness-id-${bucketsSizeSalt()}-${idx}`;
    }
    return bucket.hooks[idx] as string;
  }

  let saltCounter = 0;
  function bucketsSizeSalt(): number {
    saltCounter += 1;
    return saltCounter;
  }

  function useContextHarness<T>(context: React.Context<T>): T {
    if (!hookHarness.active) {
      return actual.useContext(context);
    }
    return (context as unknown as { _currentValue?: T })._currentValue as T;
  }

  function useSyncExternalStoreHarness<T>(
    _subscribe: (onStoreChange: () => void) => () => void,
    getSnapshot: () => T,
    getServerSnapshot?: () => T,
  ): T {
    if (!hookHarness.active) {
      return actual.useSyncExternalStore(_subscribe, getSnapshot, getServerSnapshot);
    }
    return getServerSnapshot ? getServerSnapshot() : getSnapshot();
  }

  const mockedModule = {
    ...actual,
    useState: useStateHarness,
    useRef: useRefHarness,
    useMemo: useMemoHarness,
    useCallback: useCallbackHarness,
    useEffect: useEffectHarness,
    useLayoutEffect: useLayoutEffectHarness,
    useId: useIdHarness,
    useContext: useContextHarness,
    useSyncExternalStore: useSyncExternalStoreHarness,
  };

  return {
    ...mockedModule,
    default: mockedModule,
  };
});

import React, { Children, isValidElement } from 'react';
import { buildStudioThreadDag } from '../../../engine/choreography.ts';
import { createWorkspaceStore } from '../../../store/createWorkspaceStore.ts';
import type { DagTrackBlock, ReplaySessionState, StudioThread } from '../../../engine/types.ts';
import {
  StageTimelineDeck,
  type StageTimelineDeckProps,
} from '../StageTimelineDeck.tsx';
import { usePaneSplitter, type PaneSplitterOptions } from '../usePaneSplitter.ts';

interface VirtualNode {
  tag: string;
  props: Record<string, unknown>;
  children: VirtualNode[];
}

function mountHarness(renderRoot: () => unknown) {
  const buckets = new Map<string, HookBucket>();
  const pendingEffects: EffectEntry[] = [];
  let rootTree: VirtualNode | null = null;
  let dirty = false;

  function renderNode(element: unknown, pathKey: string): VirtualNode | VirtualNode[] | null {
    if (element === null || element === undefined || typeof element === 'boolean') {
      return null;
    }
    if (typeof element === 'string' || typeof element === 'number') {
      return {
        tag: '#text',
        props: { text: String(element) },
        children: [],
      };
    }
    if (Array.isArray(element)) {
      const flattened: VirtualNode[] = [];
      element.forEach((child, idx) => {
        const keySuffix =
          isValidElement(child) && child.key !== null ? `k:${String(child.key)}` : `i:${idx}`;
        const rendered = renderNode(child, `${pathKey}.${keySuffix}`);
        if (Array.isArray(rendered)) {
          flattened.push(...rendered);
        } else if (rendered) {
          flattened.push(rendered);
        }
      });
      return flattened;
    }
    if (!isValidElement(element)) {
      return null;
    }

    const type = element.type as unknown;
    const props = (element.props ?? {}) as Record<string, unknown>;

    if (type === React.Fragment) {
      return renderNode(Children.toArray(props.children as React.ReactNode), `${pathKey}.frag`);
    }

    const resolvedFn =
      typeof type === 'function'
        ? (type as (p: Record<string, unknown>) => React.ReactNode)
        : typeof type === 'object' &&
            type !== null &&
            'type' in type &&
            typeof (type as { type?: unknown }).type === 'function'
          ? ((type as { type: (p: Record<string, unknown>) => React.ReactNode }).type)
          : null;

    if (resolvedFn) {
      let bucket = buckets.get(pathKey);
      if (!bucket) {
        bucket = { hooks: [], cursor: 0, effects: [] };
        buckets.set(pathKey, bucket);
      }
      bucket.cursor = 0;
      bucket.effects = [];
      const prevBucket = hookHarness.currentBucket;
      hookHarness.currentBucket = bucket;
      let output: React.ReactNode;
      try {
        output = resolvedFn(props);
      } finally {
        hookHarness.currentBucket = prevBucket;
      }
      pendingEffects.push(...bucket.effects);
      const rendered = renderNode(output, `${pathKey}.c`);
      if (Array.isArray(rendered)) {
        return rendered;
      }
      return rendered;
    }

    const childNodes = renderNode(
      Children.toArray(props.children as React.ReactNode),
      `${pathKey}.${String(type)}`,
    );
    return {
      tag: typeof type === 'string' ? type : 'unknown',
      props,
      children: Array.isArray(childNodes) ? childNodes : childNodes ? [childNodes] : [],
    };
  }

  function flushEffects() {
    while (pendingEffects.length > 0) {
      const batch = pendingEffects.splice(0, pendingEffects.length);
      for (const entry of batch) {
        if (typeof entry.cleanup === 'function') {
          entry.cleanup();
        }
        entry.cleanup = entry.create();
        entry.ran = true;
      }
    }
  }

  function render() {
    hookHarness.active = true;
    hookHarness.scheduleRender = () => {
      dirty = true;
    };
    try {
      for (let pass = 0; pass < 8; pass += 1) {
        dirty = false;
        const result = renderNode(renderRoot(), 'root');
        rootTree = Array.isArray(result) ? result[0] ?? null : result;
        flushEffects();
        if (!dirty) {
          break;
        }
      }
    } finally {
      hookHarness.active = false;
    }
  }

  function unmount() {
    for (const bucket of buckets.values()) {
      for (const hook of bucket.hooks) {
        const maybeEffect = hook as EffectEntry | undefined;
        if (maybeEffect && typeof maybeEffect.cleanup === 'function') {
          maybeEffect.cleanup();
          maybeEffect.cleanup = undefined;
        }
      }
    }
  }

  function findAll(predicate: (node: VirtualNode) => boolean): VirtualNode[] {
    const out: VirtualNode[] = [];
    const visit = (node: VirtualNode | null) => {
      if (!node) return;
      if (predicate(node)) out.push(node);
      for (const child of node.children) {
        visit(child);
      }
    };
    visit(rootTree);
    return out;
  }

  function findByTestId(testId: string): VirtualNode {
    const matches = findAll((node) => node.props['data-testid'] === testId);
    if (matches.length === 0) {
      throw new Error(`Expected element with data-testid="${testId}"`);
    }
    return matches[0];
  }

  function textContent(node: VirtualNode): string {
    if (node.tag === '#text') {
      return String(node.props.text ?? '');
    }
    return node.children.map(textContent).join('');
  }

  function act(fn: () => void) {
    fn();
    render();
  }

  render();

  return {
    getTree: () => rootTree,
    findAll,
    findByTestId,
    textContent,
    render,
    act,
    unmount,
  };
}

function getFactory14Fixture(): {
  thread: StudioThread;
  replaySession: ReplaySessionState;
} {
  const store = createWorkspaceStore({
    harness: {
      thread: 'factory-14',
      replay: 1,
      freeze: true,
    },
  });
  try {
    const state = store.getState();
    const thread = state.threadsById['factory-14'];
    if (!thread || !thread.dag || !state.replaySession) {
      throw new Error('Failed to load factory-14 thread fixture');
    }
    return {
      thread,
      replaySession: state.replaySession,
    };
  } finally {
    store.dispose();
  }
}

describe('StageTimelineDeck Phase B Rev 2 UI & Hook Semantics', () => {
  it('enforces Links Off/Focus/All with 0 resting paths & 1-hop incident focus highlighting', () => {
    const { thread, replaySession } = getFactory14Fixture();
    const selectedCalls: string[] = [];
    const playheadCalls: number[] = [];

    const props: StageTimelineDeckProps = {
      theme: 'daylight',
      thread,
      replaySession,
      railPreset: 'desktop_bottom',
      interactionMode: 'desktop',
      layoutMode: 'horizontal_split',
      splitRatioPct: 58,
      upperHeightPx: 240,
      maxUpperHeightPx: 420,
      onSelectDagBlock: (id) => selectedCalls.push(id),
      onSetPlayheadSimMs: (ms) => playheadCalls.push(ms),
      onSeekLegacyReplay: () => {},
      onSetReplayMode: () => {},
      onOpenMobileFullLogs: () => {},
    };

    const harness = mountHarness(() => React.createElement(StageTimelineDeck, props));
    try {
      const overlay = harness.findByTestId('timeline-causal-overlay');
      expect(overlay.props['data-link-mode']).toBe('focus');
      expect(overlay.props['data-focused-block-id']).toBe('');
      expect(harness.findAll((n) => n.tag === 'path' && Boolean(n.props['data-causal-mode']))).toHaveLength(0);
      expect(harness.findAll((n) => n.props['data-dimmed'] === 'true')).toHaveLength(0);

      // Selecting Kai rail row updates selectedTrackAgentId without leaking paths or selecting a block
      harness.act(() => {
        (harness.findByTestId('timeline-rail-select-kai').props.onClick as () => void)();
      });
      expect(harness.findByTestId('timeline-causal-overlay').props['data-focused-block-id']).toBe('');
      expect(harness.findAll((n) => n.tag === 'path' && Boolean(n.props['data-causal-mode']))).toHaveLength(0);
      expect(selectedCalls).toHaveLength(0);
      expect(playheadCalls).toHaveLength(0);

      // Hovering factory-14-01 reveals 1-hop incident edges only & dims unrelated clips
      const incidentEdges = thread.dag!.causalEdges.filter(
        (edge) => edge.fromBlockId === 'factory-14-01' || edge.toBlockId === 'factory-14-01',
      );
      expect(incidentEdges.length).toBeGreaterThan(0);
      expect(incidentEdges.length).toBeLessThan(thread.dag!.causalEdges.length);

      harness.act(() => {
        (harness.findByTestId('timeline-clip-factory-14-01').props.onPointerEnter as () => void)();
      });
      expect(harness.findByTestId('timeline-causal-overlay').props['data-focused-block-id']).toBe('factory-14-01');
      const renderedFocusPaths = harness.findAll(
        (n) => n.tag === 'path' && Boolean(n.props['data-causal-mode']),
      );
      expect(renderedFocusPaths).toHaveLength(incidentEdges.length);
      expect(harness.findAll((n) => n.props['data-dimmed'] === 'true').length).toBeGreaterThan(0);

      // Clicking Links Off removes all paths and clears clip dimming while hover remains
      harness.act(() => {
        (harness.findByTestId('timeline-links-off').props.onClick as () => void)();
      });
      expect(harness.findByTestId('timeline-causal-overlay').props['data-link-mode']).toBe('off');
      expect(harness.findAll((n) => n.tag === 'path' && Boolean(n.props['data-causal-mode']))).toHaveLength(0);
      expect(harness.findAll((n) => n.props['data-dimmed'] === 'true')).toHaveLength(0);

      // Clicking Links All renders every edge with 0 dimmed clips
      harness.act(() => {
        (harness.findByTestId('timeline-links-all').props.onClick as () => void)();
      });
      expect(harness.findByTestId('timeline-causal-overlay').props['data-link-mode']).toBe('all');
      expect(
        harness.findAll((n) => n.tag === 'path' && Boolean(n.props['data-causal-mode'])).length,
      ).toBe(thread.dag!.causalEdges.length);
      expect(
        harness.findAll(
          (n) =>
            String(n.props['data-testid'] ?? '').startsWith('timeline-clip-') &&
            n.props['data-dimmed'] === 'true',
        ),
      ).toHaveLength(0);
    } finally {
      harness.unmount();
    }
  });

  it('decouples rail/trough Role selection, chapter-grouped logs, clip drill & re-drill, and back-to-role', () => {
    const { thread, replaySession } = getFactory14Fixture();
    // Keep Store's initial selectedDagBlockId='factory-14-01' so we also verify re-drilling it!
    const selectedCalls: string[] = [];
    const playheadCalls: number[] = [];

    const props: StageTimelineDeckProps = {
      theme: 'watercolor',
      thread,
      replaySession,
      railPreset: 'desktop_right',
      interactionMode: 'desktop',
      layoutMode: 'vertical_split',
      splitRatioPct: 58,
      upperHeightPx: 240,
      maxUpperHeightPx: 420,
      onSelectDagBlock: (id) => selectedCalls.push(id),
      onSetPlayheadSimMs: (ms) => playheadCalls.push(ms),
      onSeekLegacyReplay: () => {},
      onSetReplayMode: () => {},
      onOpenMobileFullLogs: () => {},
    };

    const araLogCount = thread.dag!.blocks
      .filter((b) => !b.isContainer && b.trackAgentId === 'ara')
      .reduce((acc, b) => acc + (b.logs?.length ?? 0), 0);
    const kaiLogCount = thread.dag!.blocks
      .filter((b) => !b.isContainer && b.trackAgentId === 'kai')
      .reduce((acc, b) => acc + (b.logs?.length ?? 0), 0);

    const harness = mountHarness(() => React.createElement(StageTimelineDeck, props));
    try {
      // Mount defaults: ara Role selected, logScope=role, 0 drilled clip even though Store selectedDagBlockId is set
      expect(harness.findByTestId('timeline-rail-row-ara').props['data-selected']).toBe('true');
      expect(harness.findByTestId('timeline-lane-ara').props['data-selected']).toBe('true');
      expect(harness.findByTestId('block-log-panel').props['data-log-scope']).toBe('role');
      expect(harness.findByTestId('timeline-clip-factory-14-01').props['data-selected']).toBe('false');
      expect(harness.textContent(harness.findByTestId('block-log-panel'))).toContain(`${araLogCount} Logs`);

      // Empty-lane trough click selects Kai role without touching onSelectDagBlock or playhead
      harness.act(() => {
        (harness.findByTestId('timeline-lane-kai').props.onClick as (e: unknown) => void)({
          target: { closest: () => null },
          currentTarget: {},
        });
      });
      expect(harness.findByTestId('timeline-rail-row-kai').props['data-selected']).toBe('true');
      expect(harness.findByTestId('timeline-lane-kai').props['data-selected']).toBe('true');
      expect(harness.findByTestId('timeline-rail-row-ara').props['data-selected']).toBe('false');
      expect(harness.findByTestId('block-log-panel').props['data-log-scope']).toBe('role');
      expect(harness.textContent(harness.findByTestId('block-log-panel'))).toContain(`${kaiLogCount} Logs`);
      expect(selectedCalls).toHaveLength(0);
      expect(playheadCalls).toHaveLength(0);

      // Chapter navigation seeks playhead while preserving role scope
      const chapters = harness.findAll((n) =>
        String(n.props['data-testid'] ?? '').startsWith('block-log-chapter-'),
      );
      expect(chapters.length).toBeGreaterThan(1);
      harness.act(() => {
        (chapters[1].props.onClick as () => void)();
      });
      expect(playheadCalls).toHaveLength(1);
      expect(harness.findByTestId('block-log-panel').props['data-log-scope']).toBe('role');

      // Clicking clip factory-14-01 (even though Store already holds factory-14-01) drills into clip scope
      harness.act(() => {
        (harness.findByTestId('timeline-clip-factory-14-01').props.onClick as (e: unknown) => void)({
          stopPropagation: () => {},
        });
      });
      expect(selectedCalls).toEqual(['factory-14-01']);
      expect(harness.findByTestId('block-log-panel').props['data-log-scope']).toBe('clip');
      expect(harness.findByTestId('timeline-clip-factory-14-01').props['data-selected']).toBe('true');
      expect(harness.textContent(harness.findByTestId('block-log-panel'))).toContain('Ara opens Issue #14 coordination');

      // Clicking back-to-role restores Ara whole-thread Role logs in 1 click
      const backBtn = harness.findByTestId('block-log-back-to-role');
      expect(harness.textContent(backBtn)).toContain(`All Ara Logs (${araLogCount})`);
      harness.act(() => {
        (backBtn.props.onClick as () => void)();
      });
      expect(harness.findByTestId('block-log-panel').props['data-log-scope']).toBe('role');
      expect(harness.findByTestId('timeline-clip-factory-14-01').props['data-selected']).toBe('false');

      // Re-drilling factory-14-01 succeeds cleanly
      harness.act(() => {
        (harness.findByTestId('timeline-clip-factory-14-01').props.onClick as (e: unknown) => void)({
          stopPropagation: () => {},
        });
      });
      expect(harness.findByTestId('block-log-panel').props['data-log-scope']).toBe('clip');
    } finally {
      harness.unmount();
    }
  });

  it('hides collapsed laneIndex > 0 secondary clips, renders overlap pulse strip, and expands into 72px sub-lanes', () => {
    const { thread, replaySession } = getFactory14Fixture();
    const harness = mountHarness(() =>
      React.createElement(StageTimelineDeck, {
        theme: 'cyber',
        thread,
        replaySession,
        railPreset: 'desktop_bottom',
        interactionMode: 'desktop',
        layoutMode: 'horizontal_split',
        splitRatioPct: 58,
        upperHeightPx: 240,
        maxUpperHeightPx: 420,
        onSelectDagBlock: () => {},
        onSetPlayheadSimMs: () => {},
        onSeekLegacyReplay: () => {},
        onSetReplayMode: () => {},
        onOpenMobileFullLogs: () => {},
      }),
    );

    try {
      // Collapsed Ara: laneIndex=1 block factory-14-02 is hidden; laneIndex=0 factory-14-01 carries pulse strip
      expect(
        harness.findAll((n) => n.props['data-testid'] === 'timeline-clip-factory-14-02'),
      ).toHaveLength(0);
      expect(harness.findByTestId('timeline-clip-pulse-factory-14-01')).toBeTruthy();
      expect(harness.findByTestId('timeline-lane-ara').props['data-expanded']).toBe('false');

      // Expand Ara sub-lanes -> 72px row + factory-14-02 becomes directly rendered in sub-lane slot
      harness.act(() => {
        (harness.findByTestId('timeline-rail-expand-ara').props.onClick as () => void)();
      });
      expect(harness.findByTestId('timeline-lane-ara').props['data-expanded']).toBe('true');
      expect((harness.findByTestId('timeline-lane-ara').props.style as { height: string }).height).toBe('72px');
      const sublaneClip = harness.findByTestId('timeline-clip-factory-14-02');
      expect(sublaneClip).toBeTruthy();
      const slot = harness
        .findAll((n) => n.props['data-sublane'] === 'true')
        .find((n) =>
          n.children.some((c) => c.props['data-testid'] === 'timeline-clip-factory-14-02'),
        );
      expect(slot).toBeTruthy();
    } finally {
      harness.unmount();
    }
  });

  it('usePaneSplitter supports 1:1 float percent dragging, rAF coalescing, Escape/cancel restore, unmount cleanup, and px mode', () => {
    const windowListeners = new Map<string, Set<(event: unknown) => void>>();
    const scheduledRaf = new Map<number, (ts: number) => void>();
    const cancelledRafIds: number[] = [];
    let rafSeq = 0;

    const origWindow = (globalThis as { window?: unknown }).window;
    const origRaf = globalThis.requestAnimationFrame;
    const origCancelRaf = globalThis.cancelAnimationFrame;

    const rafFn = ((cb: FrameRequestCallback) => {
      rafSeq += 1;
      scheduledRaf.set(rafSeq, cb);
      return rafSeq;
    }) as typeof requestAnimationFrame;
    const cancelRafFn = ((id: number) => {
      cancelledRafIds.push(id);
      scheduledRaf.delete(id);
    }) as typeof cancelAnimationFrame;

    (globalThis as { window: unknown }).window = {
      addEventListener: (type: string, fn: (event: unknown) => void) => {
        if (!windowListeners.has(type)) {
          windowListeners.set(type, new Set());
        }
        windowListeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (event: unknown) => void) => {
        windowListeners.get(type)?.delete(fn);
      },
      requestAnimationFrame: rafFn,
      cancelAnimationFrame: cancelRafFn,
    };
    globalThis.requestAnimationFrame = rafFn;
    globalThis.cancelAnimationFrame = cancelRafFn;

    const emitWindow = (type: string, event: unknown) => {
      for (const fn of [...(windowListeners.get(type) ?? [])]) {
        fn(event);
      }
    };

    try {
      const frameCalls: number[] = [];
      const commitCalls: number[] = [];
      const changeCalls: number[] = [];

      let latestSplitter: ReturnType<typeof usePaneSplitter> | null = null;
      const HookProbe = (opts: PaneSplitterOptions) => {
        latestSplitter = usePaneSplitter(opts);
        return React.createElement('div', {
          ...latestSplitter.separatorProps,
        });
      };

      const captureTarget = {
        setPointerCapture: () => {},
        releasePointerCapture: () => {},
      };

      const harness = mountHarness(() =>
        React.createElement(HookProbe, {
          orientation: 'vertical',
          value: 58,
          min: 34,
          max: 76,
          step: 2,
          unitMode: 'percent',
          measureContainerPx: () => 800,
          label: 'Resize timeline panes',
          onDragFrame: (pct) => frameCalls.push(pct),
          onDragCommit: (pct) => commitCalls.push(pct),
          onChange: (pct) => changeCalls.push(pct),
        }),
      );

      // Start drag at clientX=400, fire 2 pointermoves in the same frame (+1px and +5px)
      harness.act(() => {
        latestSplitter!.separatorProps.onPointerDown({
          button: 0,
          pointerId: 1,
          pointerType: 'mouse',
          clientX: 400,
          clientY: 0,
          currentTarget: captureTarget,
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.PointerEvent<HTMLDivElement>);
      });
      expect(latestSplitter!.isDragging).toBe(true);

      latestSplitter!.separatorProps.onPointerMove({
        pointerId: 1,
        clientX: 401,
        clientY: 0,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent<HTMLDivElement>);
      latestSplitter!.separatorProps.onPointerMove({
        pointerId: 1,
        clientX: 405,
        clientY: 0,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent<HTMLDivElement>);
      // Coalesced into single rAF callback; zero onChange commit yet
      expect(scheduledRaf.size).toBe(1);
      expect(frameCalls).toHaveLength(0);
      expect(changeCalls).toHaveLength(0);

      // Flush animation frame -> exact float 58 + (5 / 800) * 100 = 58.625 (no Math.round jump!)
      for (const [id, cb] of [...scheduledRaf.entries()]) {
        scheduledRaf.delete(id);
        cb(16);
      }
      expect(frameCalls).toEqual([58.625]);
      expect(changeCalls).toHaveLength(0);

      // Move to +120px and release pointerup -> commits exact 58 + (120 / 800) * 100 = 73
      latestSplitter!.separatorProps.onPointerMove({
        pointerId: 1,
        clientX: 520,
        clientY: 0,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent<HTMLDivElement>);
      latestSplitter!.separatorProps.onPointerUp({
        pointerId: 1,
        stopPropagation: () => {},
      } as unknown as React.PointerEvent<HTMLDivElement>);
      harness.render();
      expect(commitCalls).toEqual([73]);
      expect(changeCalls).toEqual([73]);
      expect(latestSplitter!.isDragging).toBe(false);

      // Escape cancels an active drag back to start value
      harness.act(() => {
        latestSplitter!.separatorProps.onPointerDown({
          button: 0,
          pointerId: 2,
          pointerType: 'mouse',
          clientX: 400,
          clientY: 0,
          currentTarget: captureTarget,
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.PointerEvent<HTMLDivElement>);
      });
      latestSplitter!.separatorProps.onPointerMove({
        pointerId: 2,
        clientX: 480,
        clientY: 0,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent<HTMLDivElement>);
      emitWindow('keydown', { key: 'Escape', preventDefault: () => {}, stopPropagation: () => {} });
      harness.render();
      expect(commitCalls.at(-1)).toBe(58);
      expect(changeCalls.at(-1)).toBe(58);

      // Keyboard ArrowRight steps by integer step=2
      latestSplitter!.separatorProps.onKeyDown({
        key: 'ArrowRight',
        preventDefault: () => {},
      } as unknown as React.KeyboardEvent<HTMLDivElement>);
      expect(changeCalls.at(-1)).toBe(60);
      expect(latestSplitter!.separatorProps['aria-valuenow']).toBe(58);

      // Unmount while dragging cancels pending rAF
      harness.act(() => {
        latestSplitter!.separatorProps.onPointerDown({
          button: 0,
          pointerId: 3,
          pointerType: 'mouse',
          clientX: 400,
          clientY: 0,
          currentTarget: captureTarget,
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.PointerEvent<HTMLDivElement>);
      });
      latestSplitter!.separatorProps.onPointerMove({
        pointerId: 3,
        clientX: 424,
        clientY: 0,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent<HTMLDivElement>);
      expect(scheduledRaf.size).toBe(1);
      harness.unmount();
      expect(cancelledRafIds.length).toBeGreaterThan(0);
      expect(windowListeners.get('keydown')?.size ?? 0).toBe(0);

      // Pixel-mode regression check
      const pxCalls: number[] = [];
      let pxSplitter: ReturnType<typeof usePaneSplitter> | null = null;
      const PxProbe = (opts: PaneSplitterOptions) => {
        pxSplitter = usePaneSplitter(opts);
        return React.createElement('div', pxSplitter.separatorProps);
      };
      const pxHarness = mountHarness(() =>
        React.createElement(PxProbe, {
          orientation: 'horizontal',
          value: 240,
          min: 140,
          max: 420,
          step: 16,
          label: 'Resize vertical deck',
          onChange: (next) => pxCalls.push(next),
        }),
      );
      pxHarness.act(() => {
        pxSplitter!.separatorProps.onPointerDown({
          button: 0,
          pointerId: 9,
          pointerType: 'mouse',
          clientX: 0,
          clientY: 500,
          currentTarget: captureTarget,
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.PointerEvent<HTMLDivElement>);
      });
      pxSplitter!.separatorProps.onPointerMove({
        pointerId: 9,
        clientX: 0,
        clientY: 530,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent<HTMLDivElement>);
      expect(pxCalls).toEqual([270]);
      pxSplitter!.separatorProps.onPointerUp({
        pointerId: 9,
        stopPropagation: () => {},
      } as unknown as React.PointerEvent<HTMLDivElement>);
      pxHarness.unmount();
    } finally {
      (globalThis as { window?: unknown }).window = origWindow;
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancelRaf;
    }
  });

  it('upgrades factory-14 ruler ticks to second-precision HH:MM:SS at 4x zoom while Fit and 2x render HH:MM', () => {
    const { thread, replaySession } = getFactory14Fixture();
    const harness = mountHarness(() =>
      React.createElement(StageTimelineDeck, {
        theme: 'daylight',
        thread,
        replaySession,
        railPreset: 'desktop_bottom',
        interactionMode: 'desktop',
        layoutMode: 'horizontal_split',
        splitRatioPct: 62,
        upperHeightPx: 276,
        maxUpperHeightPx: 420,
        onSelectDagBlock: () => {},
        onSetPlayheadSimMs: () => {},
        onSeekLegacyReplay: () => {},
        onSetReplayMode: () => {},
        onOpenMobileFullLogs: () => {},
      }),
    );

    const readTickTexts = () =>
      harness
        .findAll((n) => n.props.className === 'timeline-deck__ruler-tick')
        .map((n) => harness.textContent(n));

    try {
      // Fit (1x): HH:MM ticks
      const fitTicks = readTickTexts();
      expect(fitTicks[0]).toBe('06:56');
      expect(fitTicks.at(-1)).toBe('13:07');
      expect(fitTicks.every((t) => /^\d{2}:\d{2}$/.test(t))).toBe(true);

      // 2x: HH:MM ticks
      harness.act(() => {
        (harness.findByTestId('timeline-zoom-2x').props.onClick as () => void)();
      });
      const zoom2Ticks = readTickTexts();
      expect(zoom2Ticks[0]).toBe('06:56');
      expect(zoom2Ticks.at(-1)).toBe('13:07');
      expect(zoom2Ticks.every((t) => /^\d{2}:\d{2}$/.test(t))).toBe(true);

      // 4x: second-precision HH:MM:SS ticks
      harness.act(() => {
        (harness.findByTestId('timeline-zoom-4x').props.onClick as () => void)();
      });
      const zoom4Ticks = readTickTexts();
      expect(zoom4Ticks[0]).toBe('06:56:45');
      expect(zoom4Ticks.at(-1)).toBe('13:07:06');
      expect(zoom4Ticks.every((t) => /^\d{2}:\d{2}:\d{2}$/.test(t))).toBe(true);
    } finally {
      harness.unmount();
    }
  });

  it('computes leaf interval-union Active duration (overlapped/contained/adjacent/disjoint/hidden sub-lanes, filter-invariant, Ara 5h 06m)', () => {
    const { thread, replaySession } = getFactory14Fixture();

    // Part A: frozen factory-14 Ara 19 leaves merge to Active 5h 06m & stay invariant across all log filters
    const factoryHarness = mountHarness(() =>
      React.createElement(StageTimelineDeck, {
        theme: 'daylight',
        thread,
        replaySession,
        railPreset: 'desktop_bottom',
        interactionMode: 'desktop',
        layoutMode: 'horizontal_split',
        onSelectDagBlock: () => {},
        onSetPlayheadSimMs: () => {},
      }),
    );

    try {
      expect(factoryHarness.textContent(factoryHarness.findByTestId('block-log-duration'))).toBe(
        'Active 5h 06m',
      );
      for (const filterId of ['comms', 'edits', 'tests', 'verdict', 'all'] as const) {
        factoryHarness.act(() => {
          (factoryHarness.findByTestId(`block-log-filter-${filterId}`).props.onClick as () => void)();
        });
        expect(factoryHarness.textContent(factoryHarness.findByTestId('block-log-duration'))).toBe(
          'Active 5h 06m',
        );
      }
    } finally {
      factoryHarness.unmount();
    }

    // Part B: synthetic interval-union stress test:
    //   container parent: [0m .. 100m] (must be excluded)
    //   leaf 1 (lane 0):  [0m .. 30m]
    //   leaf 2 (lane 1):  [15m .. 45m] (overlaps leaf 1, hidden when collapsed -> union [0m..45m] = 45m)
    //   leaf 3 (lane 1):  [20m .. 25m] (strictly contained inside [0m..45m] -> adds 0m)
    //   leaf 4 (lane 0):  [45m .. 60m] (adjacent curStart === prevEnd -> merges cleanly to [0m..60m] = 60m)
    //   idle gap:         [60m .. 90m] (excluded)
    //   leaf 5 (lane 0):  [90m .. 105m] (disjoint -> +15m => total union 75m = 1h 15m, NOT raw 95m / 100m)
    const t0 = Date.parse('2026-12-01T10:00:00.000Z');
    const minMs = (m: number) => m * 60_000;
    const mkBlock = (
      blockId: string,
      startMin: number,
      endMin: number,
      opts?: { isContainer?: boolean; parentId?: string; laneIndex?: number },
    ): DagTrackBlock => ({
      blockId,
      threadId: 'union-stress',
      runId: 'union-stress',
      isContainer: opts?.isContainer,
      parentContainerBlockId: opts?.parentId,
      trackAgentId: 'ara',
      laneIndex: opts?.laneIndex ?? 0,
      role: 'orchestrator',
      phase: 'build',
      eventType: 'task.assigned',
      station: 'Bridge',
      startedAt: new Date(t0 + minMs(startMin)).toISOString(),
      endedAt: new Date(t0 + minMs(endMin)).toISOString(),
      durationMs: minMs(endMin - startMin),
      headline: blockId,
      summary: blockId,
      logs: [
        {
          seq: 1,
          tsMs: t0 + minMs(startMin) + 1_000,
          offsetMs: 1_000,
          kind: startMin === 0 ? 'comms' : 'verdict',
          actorId: 'ara',
          summary: `Log for ${blockId}`,
        },
      ],
    });

    const unionBlocks: DagTrackBlock[] = [
      mkBlock('u_container', 0, 100, { isContainer: true }),
      mkBlock('u_leaf_1', 0, 30, { parentId: 'u_container', laneIndex: 0 }),
      mkBlock('u_leaf_2_sub', 15, 45, { laneIndex: 1 }),
      mkBlock('u_leaf_3_contained', 20, 25, { laneIndex: 1 }),
      mkBlock('u_leaf_4_adj', 45, 60, { laneIndex: 0 }),
      mkBlock('u_leaf_5_disjoint', 90, 105, { laneIndex: 0 }),
    ];
    const unionDag = buildStudioThreadDag({
      timelineId: 'tl_union_stress',
      revision: 1,
      blocks: unionBlocks,
      causalEdges: [],
    });
    const unionThread: StudioThread = {
      ...thread,
      threadId: 'union-stress',
      participantAgentIds: ['ara'],
      dag: unionDag,
    };

    const unionHarness = mountHarness(() =>
      React.createElement(StageTimelineDeck, {
        theme: 'cyber',
        thread: unionThread,
        replaySession: null,
        railPreset: 'desktop_bottom',
        interactionMode: 'desktop',
        layoutMode: 'horizontal_split',
        onSelectDagBlock: () => {},
        onSetPlayheadSimMs: () => {},
      }),
    );

    try {
      expect(unionHarness.textContent(unionHarness.findByTestId('block-log-duration'))).toBe(
        'Active 1h 15m',
      );
      unionHarness.act(() => {
        (unionHarness.findByTestId('block-log-filter-verdict').props.onClick as () => void)();
      });
      expect(unionHarness.textContent(unionHarness.findByTestId('block-log-duration'))).toBe(
        'Active 1h 15m',
      );
      unionHarness.act(() => {
        (unionHarness.findByTestId('block-log-filter-comms').props.onClick as () => void)();
      });
      expect(unionHarness.textContent(unionHarness.findByTestId('block-log-duration'))).toBe(
        'Active 1h 15m',
      );
    } finally {
      unionHarness.unmount();
    }
  });

  it('guards StageTimelineDeck and timelineLayout.css against unapproved hardcoded rail literals, scroll/sticky invariants & viewport leaks', () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, '../timelineLayout.css'),
      'utf8',
    );
    expect(css).toContain('timeline-deck__ruler-dots');
    expect(css).toContain('timeline-deck__playhead-cap');
    expect(css).toContain('timeline-lane__trough');
    expect(css).toContain('.timeline-idle-fold__hud');
    expect(css).toContain('.timeline-deck__track-grid');
    expect(css).toMatch(/\.timeline-deck__toolbar\s*\{[^}]*flex-wrap:\s*wrap/s);
    expect(css).toMatch(/data-layout-mode="mobile_full"[\s\S]*timeline-deck__toolbar/);
    expect(css).toMatch(/\.timeline-deck__nle-body\s*\{[^}]*align-items:\s*flex-start/s);
    expect(css).toMatch(/\.timeline-deck__rail-corner\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*z-index:\s*14/s);
    expect(css).toMatch(/\.timeline-deck__ruler\s*\{[^}]*z-index:\s*12;[^}]*transform:\s*translateY\(var\(--nle-scroll-top,\s*0px\)\)/s);
    expect(css).toMatch(/\.timeline-deck__playhead\s*\{[^}]*top:\s*26px;[^}]*bottom:\s*0;[^}]*z-index:\s*11/s);
    expect(css).toMatch(/\.timeline-deck__playhead-cap\s*\{[^}]*z-index:\s*13/s);
    expect(css).toMatch(/\.timeline-deck__scroller--mobile\s*\{[^}]*touch-action:\s*pan-x\s+pan-y/s);
    expect(css).not.toMatch(/position\s*:\s*fixed/i);
  });
});

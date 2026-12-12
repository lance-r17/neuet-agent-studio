import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

interface EffectRecord {
  deps?: readonly unknown[];
  create: () => void | (() => void);
  cleanup?: void | (() => void);
}

interface HookBucket {
  hooks: unknown[];
  cursor: number;
  effects: EffectRecord[];
}

const hookHarness = vi.hoisted(() => ({
  active: false,
  currentBucket: null as HookBucket | null,
  scheduleRender: () => {},
  idCounter: 0,
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');

  function nextHookIndex(): number {
    const bucket = hookHarness.currentBucket;
    if (!bucket) {
      throw new Error('Hook invoked without active bucket');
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

  function useEffectHarness(create: () => void | (() => void), deps?: readonly unknown[]) {
    if (!hookHarness.active) {
      return actual.useEffect(create, deps);
    }
    const bucket = hookHarness.currentBucket!;
    const idx = nextHookIndex();
    const prev = bucket.hooks[idx] as EffectRecord | undefined;
    if (!prev || depsChanged(prev.deps, deps)) {
      const entry: EffectRecord = {
        deps,
        create,
        cleanup: prev?.cleanup,
      };
      bucket.hooks[idx] = entry;
      bucket.effects.push(entry);
    }
  }

  function useIdHarness(): string {
    if (!hookHarness.active) {
      return actual.useId();
    }
    const bucket = hookHarness.currentBucket!;
    const idx = nextHookIndex();
    if (!(idx in bucket.hooks)) {
      hookHarness.idCounter += 1;
      bucket.hooks[idx] = `:r${hookHarness.idCounter}:`;
    }
    return bucket.hooks[idx] as string;
  }

  const mockedModule = {
    ...actual,
    useState: useStateHarness,
    useRef: useRefHarness,
    useEffect: useEffectHarness,
    useId: useIdHarness,
  };

  return {
    ...mockedModule,
    default: mockedModule,
  };
});

import React, { Children, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  RuntimeConnectionChrome,
  type RuntimeConnectionChromeProps,
  type RuntimeConnectionPhase,
  type RuntimePairTargetPayload,
  type RuntimeTargetSummary,
  type RuntimeThemeId,
} from '../RuntimeConnectionChrome';

interface VirtualElement {
  tag: string;
  props: Record<string, unknown>;
  children: VirtualElement[];
}

interface MockDomElement {
  tag: string;
  testId?: string;
  focus: ReturnType<typeof vi.fn>;
  contains: (candidate: unknown) => boolean;
}

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const COMPONENT_PATH = path.resolve(CURRENT_DIR, '../RuntimeConnectionChrome.tsx');
const STYLESHEET_PATH = path.resolve(CURRENT_DIR, '../runtimeConnectionChrome.css');
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../../..');
const GLOSSARY_PATH = path.join(REPO_ROOT, 'GLOSSARY.md');

const ALL_THEMES: readonly RuntimeThemeId[] = ['daylight', 'cyber', 'watercolor'];

const FORBIDDEN_EMOJI_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0]',
  ].join('|'),
  'u',
);

function mountComponent(initialProps: RuntimeConnectionChromeProps) {
  const buckets: Record<string, HookBucket> = {};
  const pendingEffects: EffectRecord[] = [];
  const activeCleanups: Array<() => void> = [];
  const domRefs: Record<string, MockDomElement> = {};
  let currentProps = initialProps;
  let rootTree: VirtualElement | null = null;
  let dirty = false;
  let insideMarker: object = { kind: 'inside' };

  function getOrCreateMockDom(testId: string, tag: string): MockDomElement {
    const existing = domRefs[testId];
    if (existing) {
      return existing;
    }
    const created: MockDomElement = {
      tag,
      testId,
      focus: vi.fn(),
      contains: (candidate: unknown) => candidate === created || candidate === insideMarker,
    };
    domRefs[testId] = created;
    return created;
  }

  function renderTree(element: unknown, pathKey: string): VirtualElement | VirtualElement[] | null {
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
      const flattened: VirtualElement[] = [];
      for (let i = 0; i < element.length; i += 1) {
        const child = element[i];
        const keySuffix =
          isValidElement(child) && child.key !== null ? `k:${String(child.key)}` : `i:${i}`;
        const rendered = renderTree(child, `${pathKey}.${keySuffix}`);
        if (Array.isArray(rendered)) {
          flattened.push(...rendered);
        } else if (rendered) {
          flattened.push(rendered);
        }
      }
      return flattened;
    }
    if (!isValidElement(element)) {
      return null;
    }

    const type = element.type as unknown;
    const props = (element.props ?? {}) as Record<string, unknown>;

    if (type === React.Fragment) {
      return renderTree(Children.toArray(props.children as ReactNode), `${pathKey}.frag`);
    }

    if (typeof type === 'function') {
      let bucket = buckets[pathKey];
      if (!bucket) {
        bucket = { hooks: [], cursor: 0, effects: [] };
        buckets[pathKey] = bucket;
      }
      bucket.cursor = 0;
      bucket.effects = [];
      const prevBucket = hookHarness.currentBucket;
      hookHarness.currentBucket = bucket;
      let output: ReactNode;
      try {
        output = (type as (p: Record<string, unknown>) => ReactNode)(props);
      } finally {
        hookHarness.currentBucket = prevBucket;
      }
      pendingEffects.push(...bucket.effects);
      return renderTree(output, `${pathKey}.c`);
    }

    const tag = typeof type === 'string' ? type : 'unknown';
    const refProp = props.ref as { current: unknown } | undefined;
    const testId = typeof props['data-testid'] === 'string' ? props['data-testid'] : pathKey;
    if (refProp && typeof refProp === 'object' && 'current' in refProp) {
      refProp.current = getOrCreateMockDom(testId, tag);
    }

    const childRendered = renderTree(
      Children.toArray(props.children as ReactNode),
      `${pathKey}.${tag}`,
    );
    return {
      tag,
      props,
      children: Array.isArray(childRendered)
        ? childRendered
        : childRendered
          ? [childRendered]
          : [],
    };
  }

  function flushEffects() {
    while (pendingEffects.length > 0) {
      const batch = pendingEffects.splice(0, pendingEffects.length);
      for (const entry of batch) {
        if (typeof entry.cleanup === 'function') {
          entry.cleanup();
        }
        const cleanup = entry.create();
        entry.cleanup = cleanup;
        if (typeof cleanup === 'function') {
          activeCleanups.push(cleanup);
        }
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
        const tree = renderTree(<RuntimeConnectionChrome {...currentProps} />, 'root');
        rootTree = Array.isArray(tree) ? (tree[0] ?? null) : tree;
        flushEffects();
        if (!dirty) {
          break;
        }
      }
    } finally {
      hookHarness.active = false;
    }
  }

  function findAll(predicate: (el: VirtualElement) => boolean): VirtualElement[] {
    const matches: VirtualElement[] = [];
    const visit = (cur: VirtualElement | null) => {
      if (!cur) return;
      if (predicate(cur)) {
        matches.push(cur);
      }
      for (const child of cur.children) {
        visit(child);
      }
    };
    visit(rootTree);
    return matches;
  }

  function queryByTestId(testId: string): VirtualElement | null {
    const hits = findAll((el) => el.props['data-testid'] === testId);
    return hits[0] ?? null;
  }

  function getByTestId(testId: string): VirtualElement {
    const hit = queryByTestId(testId);
    expect(hit, `Expected element with data-testid="${testId}"`).not.toBeNull();
    return hit!;
  }

  function getText(el: VirtualElement | null): string {
    if (!el) return '';
    if (el.tag === '#text') return String(el.props.text ?? '');
    const parts: string[] = [];
    for (const child of el.children) {
      parts.push(getText(child));
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function act(fn: () => void) {
    hookHarness.active = true;
    hookHarness.scheduleRender = () => {
      dirty = true;
    };
    try {
      fn();
    } finally {
      hookHarness.active = false;
    }
    if (dirty) {
      render();
    }
  }

  function updateProps(next: Partial<RuntimeConnectionChromeProps>) {
    currentProps = { ...currentProps, ...next };
    render();
  }

  function unmount() {
    while (activeCleanups.length > 0) {
      const cleanup = activeCleanups.pop();
      cleanup?.();
    }
  }

  render();

  return {
    render,
    act,
    updateProps,
    unmount,
    findAll,
    queryByTestId,
    getByTestId,
    getText,
    getDomRef: (testId: string) => domRefs[testId],
    insideTarget: insideMarker,
  };
}

function createBaseProps(
  overrides: Partial<RuntimeConnectionChromeProps> = {},
): RuntimeConnectionChromeProps {
  return {
    theme: 'daylight',
    liveEnabled: false,
    phase: 'demo',
    popoverOpen: false,
    runtimeUrl: 'http://127.0.0.1:4174',
    onTogglePopover: vi.fn(),
    onClosePopover: vi.fn(),
    onToggleLive: vi.fn(),
    onApplyRuntimeUrl: vi.fn(),
    ...overrides,
  };
}

function withStorageSpies<T>(fn: (spies: {
  localSet: ReturnType<typeof vi.fn>;
  sessionSet: ReturnType<typeof vi.fn>;
}) => T): T {
  const localSet = vi.fn();
  const sessionSet = vi.fn();
  const prevLocal = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const prevSession = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: { setItem: localSet, getItem: vi.fn(() => null), removeItem: vi.fn() },
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    writable: true,
    value: { setItem: sessionSet, getItem: vi.fn(() => null), removeItem: vi.fn() },
  });

  try {
    return fn({ localSet, sessionSet });
  } finally {
    if (prevLocal) {
      Object.defineProperty(globalThis, 'localStorage', prevLocal);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
    if (prevSession) {
      Object.defineProperty(globalThis, 'sessionStorage', prevSession);
    } else {
      delete (globalThis as Record<string, unknown>).sessionStorage;
    }
  }
}

function withMockDocument<T>(
  fn: (doc: {
    dispatch: (name: string, event: Record<string, unknown>) => void;
    listenerCount: (name: string) => number;
  }) => T,
): T {
  const listeners: Record<string, Array<(ev: Record<string, unknown>) => void>> = {};
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    writable: true,
    value: {
      addEventListener: (name: string, listener: (ev: Record<string, unknown>) => void) => {
        if (!listeners[name]) listeners[name] = [];
        listeners[name].push(listener);
      },
      removeEventListener: (name: string, listener: (ev: Record<string, unknown>) => void) => {
        if (!listeners[name]) return;
        listeners[name] = listeners[name].filter((item) => item !== listener);
      },
    },
  });

  try {
    return fn({
      dispatch: (name, event) => {
        for (const handler of [...(listeners[name] ?? [])]) {
          handler(event);
        }
      },
      listenerCount: (name) => (listeners[name] ?? []).length,
    });
  } finally {
    if (prevDocument) {
      Object.defineProperty(globalThis, 'document', prevDocument);
    } else {
      delete (globalThis as Record<string, unknown>).document;
    }
  }
}

function parseGlossaryAvoidPatterns(glossaryMarkdown: string): Array<{
  owner: string;
  term: string;
  regex: RegExp;
}> {
  const canonicalOwners = new Set<string>();
  const lines = glossaryMarkdown.replace(/\r\n/g, '\n').split('\n');

  for (const rawLine of lines) {
    const ownerMatch = /^\*\*([^*]+)\*\*\s*:/.exec(rawLine.trim());
    if (ownerMatch) {
      canonicalOwners.add(ownerMatch[1].trim().toLowerCase());
    }
  }

  const compiled: Array<{ owner: string; term: string; regex: RegExp }> = [];
  let currentOwner = '';

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const ownerMatch = /^\*\*([^*]+)\*\*\s*:/.exec(trimmed);
    if (ownerMatch) {
      currentOwner = ownerMatch[1].trim();
      continue;
    }
    const avoidMatch = /^_Avoid_\s*:\s*(.+)$/.exec(trimmed);
    if (!avoidMatch || !currentOwner) {
      continue;
    }
    for (const rawItem of avoidMatch[1].split(',')) {
      const term = rawItem.trim().replace(/\s+/g, ' ');
      const lower = term.toLowerCase();
      if (!lower || canonicalOwners.has(lower)) {
        continue;
      }
      const escapedParts: string[] = [];
      for (const part of lower.split(' ')) {
        escapedParts.push(part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      }
      const escaped = escapedParts.join('\\s+');
      compiled.push({
        owner: currentOwner,
        term,
        regex: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${escaped})(?![\\p{L}\\p{N}_])`, 'giu'),
      });
    }
  }
  return compiled;
}

describe('RuntimeConnectionChrome - Demo Default, Live Phases & Theme Matrix', () => {
  it('renders Demo default pill, Live Backend switch off, and popover open/close controls', () => {
    const onTogglePopover = vi.fn();
    const onClosePopover = vi.fn();
    const onToggleLive = vi.fn();

    const mounted = mountComponent(
      createBaseProps({
        liveEnabled: false,
        phase: 'connected',
        popoverOpen: false,
        activeTargetLabel: 'Hidden When Demo',
        onTogglePopover,
        onClosePopover,
        onToggleLive,
      }),
    );

    const pill = mounted.getByTestId('runtime-pill');
    expect(pill.props['aria-expanded']).toBe(false);
    expect(pill.props['aria-controls']).toBeUndefined();
    expect(pill.props['data-phase']).toBe('demo');
    expect(pill.props['data-live']).toBe('false');
    expect(pill.props['data-theme']).toBe('daylight');
    expect(mounted.getText(pill)).toBe('Demo');
    expect(mounted.queryByTestId('runtime-pill-target')).toBeNull();
    expect(mounted.queryByTestId('runtime-connection-popover')).toBeNull();

    mounted.act(() => {
      (pill.props.onClick as () => void)();
    });
    expect(onTogglePopover).toHaveBeenCalledTimes(1);

    mounted.updateProps({
      popoverOpen: true,
      maxWidthPx: 288,
      maxHeightPx: 410,
      footerSlot: <div data-testid="custom-footer-slot">Runtime Metadata</div>,
    });

    const openPill = mounted.getByTestId('runtime-pill');
    const popover = mounted.getByTestId('runtime-connection-popover');
    expect(openPill.props['aria-expanded']).toBe(true);
    expect(openPill.props['aria-controls']).toBe(popover.props.id);
    expect(String(popover.props.id)).not.toContain(':');
    expect(popover.props['data-phase']).toBe('demo');
    expect((popover.props.style as Record<string, string>)['--runtime-popover-max-w']).toBe('288px');
    expect((popover.props.style as Record<string, string>)['--runtime-popover-max-h']).toBe('410px');
    expect(mounted.getText(mounted.getByTestId('custom-footer-slot'))).toBe('Runtime Metadata');

    const liveSwitch = mounted.getByTestId('runtime-live-toggle');
    expect(liveSwitch.props.role).toBe('switch');
    expect(liveSwitch.props['aria-checked']).toBe(false);
    expect(liveSwitch.props['aria-label']).toBe('Live Backend');

    mounted.act(() => {
      (liveSwitch.props.onClick as () => void)();
    });
    expect(onToggleLive).toHaveBeenCalledWith(true);

    const closeBtn = mounted.getByTestId('runtime-popover-close');
    expect(closeBtn.props['aria-label']).toBe('Close runtime connection panel');
    mounted.act(() => {
      (closeBtn.props.onClick as () => void)();
    });
    expect(onClosePopover).toHaveBeenCalledTimes(1);

    mounted.unmount();
  });

  it('renders all 4 live phases across daylight, cyber, and watercolor themes with clean SVG IDs', () => {
    const cases: ReadonlyArray<{
      phase: RuntimeConnectionPhase;
      expectedLabel: string;
      readOnlyReason?: string;
      errorMessage?: string;
      degradedSources?: ReadonlyArray<string>;
      activeTargetLabel?: string;
    }> = [
      { phase: 'connecting', expectedLabel: 'Connecting...' },
      { phase: 'connected', expectedLabel: 'Connected', activeTargetLabel: 'Studio Local' },
      {
        phase: 'read_only',
        expectedLabel: 'Read only',
        readOnlyReason: 'Viewer session lacks write approval.',
      },
      {
        phase: 'unavailable',
        expectedLabel: 'Unavailable',
        errorMessage: 'Cannot reach runtime origin.',
        degradedSources: ['Telemetry Stream', 'Git Bridge'],
      },
    ];

    for (const theme of ALL_THEMES) {
      for (const tc of cases) {
        const html = renderToStaticMarkup(
          <RuntimeConnectionChrome
            {...createBaseProps({
              theme,
              liveEnabled: true,
              phase: tc.phase,
              popoverOpen: true,
              activeTargetId: 'opaque-secret-id-999',
              activeTargetLabel: tc.activeTargetLabel,
              readOnlyReason: tc.readOnlyReason,
              errorMessage: tc.errorMessage,
              degradedSources: tc.degradedSources,
              onRetry: () => {},
            })}
          />,
        );

        expect(html).toContain(`data-theme="${theme}"`);
        expect(html).toContain(`data-phase="${tc.phase}"`);
        expect(html).toContain('data-live="true"');
        expect(html).toContain(tc.expectedLabel);
        expect(html).toContain('Runtime Connection');
        expect(html).not.toContain('opaque-secret-id-999');
        expect(html).not.toContain('<img');
        expect(FORBIDDEN_EMOJI_RE.test(html)).toBe(false);

        const gradientMatch = /<linearGradient[^>]*\bid="([^"]+)"/.exec(html);
        expect(gradientMatch?.[1]).toBeTruthy();
        expect(/^[a-zA-Z0-9_-]+$/.test(gradientMatch![1])).toBe(true);

        if (tc.activeTargetLabel) {
          expect(html).toContain('data-testid="runtime-pill-target"');
          expect(html).toContain(tc.activeTargetLabel);
        }
        if (tc.phase === 'read_only') {
          expect(html).toContain('data-testid="runtime-readonly-banner"');
          expect(html).toContain(tc.readOnlyReason!);
        }
        if (tc.phase === 'unavailable') {
          expect(html).toContain('data-testid="runtime-error-banner"');
          expect(html).toContain(tc.errorMessage!);
          expect(html).toContain('data-testid="runtime-retry-btn"');
          expect(html).toContain('data-testid="runtime-degraded-sources"');
          expect(html).toContain('Telemetry Stream');
          expect(html).toContain('Git Bridge');
        }
      }
    }
  });

  it('uses fallback read-only explanation when readOnlyReason is omitted and fires onRetry and URL updates', () => {
    const onRetry = vi.fn();
    const onApplyRuntimeUrl = vi.fn();

    const mounted = mountComponent(
      createBaseProps({
        liveEnabled: true,
        phase: 'read_only',
        isReadOnly: true,
        popoverOpen: true,
        runtimeUrl: 'http://127.0.0.1:4174',
        onRetry,
        onApplyRuntimeUrl,
      }),
    );

    const readonlyBanner = mounted.getByTestId('runtime-readonly-banner');
    expect(mounted.getText(readonlyBanner)).toContain('read-only mode');

    mounted.updateProps({
      phase: 'unavailable',
      isReadOnly: false,
      runtimeUrl: 'http://127.0.0.1:4199',
    });

    const urlInput = mounted.getByTestId('runtime-url-input');
    expect(urlInput.props.value).toBe('http://127.0.0.1:4199');
    expect(urlInput.props.autoComplete).toBe('off');
    expect(urlInput.props.spellCheck).toBe(false);

    mounted.act(() => {
      (urlInput.props.onChange as (ev: { target: { value: string } }) => void)({
        target: { value: '  http://127.0.0.1:5200  ' },
      });
    });

    const applyBtn = mounted.getByTestId('runtime-url-apply');
    mounted.act(() => {
      (applyBtn.props.onClick as (ev: { preventDefault: () => void }) => void)({
        preventDefault: vi.fn(),
      });
    });
    expect(onApplyRuntimeUrl).toHaveBeenCalledWith('http://127.0.0.1:5200');

    const retryBtn = mounted.getByTestId('runtime-retry-btn');
    mounted.act(() => {
      (retryBtn.props.onClick as () => void)();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);

    mounted.unmount();
  });
});

describe('RuntimeConnectionChrome - Capability-Gated Targets & Write-Only Secret Security', () => {
  const sampleTargets: RuntimeTargetSummary[] = [
    { id: 'local-default', label: 'Local Runtime', kind: 'local', reachable: true },
    { id: 'paired-studio', label: 'Lab Studio', kind: 'paired', reachable: true },
    { id: 'paired-offline', label: 'Standby Host', kind: 'paired', reachable: false },
  ];

  it('hides Targets and + Pair unless liveEnabled && supportsPairing, and handles target selection, removal, and unreachable chips', () => {
    const onSelectTarget = vi.fn();
    const onRemoveTarget = vi.fn();

    const mounted = mountComponent(
      createBaseProps({
        liveEnabled: false,
        phase: 'connected',
        popoverOpen: true,
        supportsPairing: true,
        targets: sampleTargets,
        activeTargetId: 'local-default',
        onSelectTarget,
        onRemoveTarget,
      }),
    );

    expect(mounted.queryByTestId('runtime-pair-toggle')).toBeNull();
    expect(mounted.queryByTestId('runtime-target-chip-local-default')).toBeNull();

    mounted.updateProps({ liveEnabled: true, supportsPairing: false });
    expect(mounted.queryByTestId('runtime-pair-toggle')).toBeNull();
    expect(mounted.queryByTestId('runtime-target-chip-local-default')).toBeNull();

    mounted.updateProps({ liveEnabled: true, supportsPairing: true });
    expect(mounted.queryByTestId('runtime-pair-toggle')).not.toBeNull();

    const localChip = mounted.getByTestId('runtime-target-chip-local-default');
    const pairedChip = mounted.getByTestId('runtime-target-chip-paired-studio');
    const offlineChip = mounted.getByTestId('runtime-target-chip-paired-offline');

    expect(localChip.props['aria-pressed']).toBe(true);
    expect(pairedChip.props['aria-pressed']).toBe(false);
    expect(offlineChip.props.disabled).toBe(true);
    expect(offlineChip.props['data-reachable']).toBe('false');
    expect(mounted.queryByTestId('runtime-target-remove-local-default')).toBeNull();
    expect(mounted.queryByTestId('runtime-target-remove-paired-studio')).not.toBeNull();
    expect(mounted.queryByTestId('runtime-target-remove-paired-offline')).not.toBeNull();

    mounted.act(() => {
      (pairedChip.props.onClick as () => void)();
      (offlineChip.props.onClick as () => void)();
    });
    expect(onSelectTarget).toHaveBeenCalledTimes(1);
    expect(onSelectTarget).toHaveBeenCalledWith('paired-studio');

    const removeOfflineBtn = mounted.getByTestId('runtime-target-remove-paired-offline');
    mounted.act(() => {
      (removeOfflineBtn.props.onClick as () => void)();
    });
    expect(onRemoveTarget).toHaveBeenCalledWith('paired-offline');

    mounted.unmount();
  });

  it('synchronously clears pairingUri and alias BEFORE onPairTarget resolves, handles rejection and sync throw, and never writes storage', async () => {
    await withStorageSpies(async ({ localSet, sessionSet }) => {
      let resolvePending!: () => void;
      const pendingPromise = new Promise<void>((resolve) => {
        resolvePending = resolve;
      });
      let observedUriDuringCallback: string | null = null;
      let observedAliasDuringCallback: string | null = null;

      const receivedPayloads: RuntimePairTargetPayload[] = [];
      const onPairTarget = vi.fn((payload: RuntimePairTargetPayload) => {
        receivedPayloads.push(payload);
        // Re-render snapshot immediately while promise is still unresolved.
        mounted.render();
        observedUriDuringCallback = String(
          mounted.getByTestId('runtime-pairing-uri-input').props.value,
        );
        observedAliasDuringCallback = String(
          mounted.getByTestId('runtime-pairing-alias-input').props.value,
        );
        return pendingPromise;
      });

      const mounted = mountComponent(
        createBaseProps({
          liveEnabled: true,
          phase: 'connected',
          popoverOpen: true,
          supportsPairing: true,
          pairingSchemeHint: 'neuet-pair://host#secret',
          onPairTarget,
        }),
      );

      mounted.act(() => {
        (mounted.getByTestId('runtime-pair-toggle').props.onClick as () => void)();
      });

      const uriInput = mounted.getByTestId('runtime-pairing-uri-input');
      const aliasInput = mounted.getByTestId('runtime-pairing-alias-input');
      expect(uriInput.props.type).toBe('password');
      expect(uriInput.props.autoComplete).toBe('new-password');
      expect(uriInput.props.placeholder).toBe('neuet-pair://host#secret');
      expect(mounted.getByTestId('runtime-pair-submit').props.disabled).toBe(true);

      mounted.act(() => {
        (uriInput.props.onChange as (ev: { target: { value: string } }) => void)({
          target: { value: '  neuet-pair://lab.local#tok_secret_123  ' },
        });
        (aliasInput.props.onChange as (ev: { target: { value: string } }) => void)({
          target: { value: '  Lab Main  ' },
        });
      });

      expect(mounted.getByTestId('runtime-pair-submit').props.disabled).toBe(false);

      // Submit while promise stays pending
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pair-submit').props.onClick as (ev: {
            preventDefault: () => void;
          }) => void
        )({ preventDefault: vi.fn() });
      });

      expect(onPairTarget).toHaveBeenCalledTimes(1);
      expect(receivedPayloads).toEqual([
        {
          pairingUri: 'neuet-pair://lab.local#tok_secret_123',
          alias: 'Lab Main',
        },
      ]);
      expect(onPairTarget).toHaveBeenCalledWith({
        pairingUri: 'neuet-pair://lab.local#tok_secret_123',
        alias: 'Lab Main',
      });
      expect(observedUriDuringCallback).toBe('');
      expect(observedAliasDuringCallback).toBe('');
      expect(mounted.getByTestId('runtime-pairing-uri-input').props.value).toBe('');
      expect(mounted.getByTestId('runtime-pairing-alias-input').props.value).toBe('');

      resolvePending();
      await pendingPromise;

      // Rejected promise must still leave drafts cleared without surfacing secret
      const rejectingPair = vi.fn(() => Promise.reject(new Error('pair rejected')));
      mounted.updateProps({ onPairTarget: rejectingPair });

      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pairing-uri-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'neuet-pair://reject#secret_456' } });
      });
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pair-submit').props.onClick as (ev: {
            preventDefault: () => void;
          }) => void
        )({ preventDefault: vi.fn() });
      });
      await Promise.resolve();
      expect(rejectingPair).toHaveBeenCalledWith({
        pairingUri: 'neuet-pair://reject#secret_456',
        alias: undefined,
      });
      expect(mounted.getByTestId('runtime-pairing-uri-input').props.value).toBe('');
      expect(mounted.getByTestId('runtime-pairing-alias-input').props.value).toBe('');

      // Synchronous throw must also leave drafts cleared safely
      const throwingPair = vi.fn(() => {
        throw new Error('sync pair failure');
      });
      mounted.updateProps({ onPairTarget: throwingPair });
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pairing-uri-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'neuet-pair://throw#secret_789' } });
      });
      expect(() => {
        mounted.act(() => {
          (
            mounted.getByTestId('runtime-pair-submit').props.onClick as (ev: {
              preventDefault: () => void;
            }) => void
          )({ preventDefault: vi.fn() });
        });
      }).not.toThrow();
      expect(mounted.getByTestId('runtime-pairing-uri-input').props.value).toBe('');

      // Disabled when submittingPair is true
      mounted.updateProps({ submittingPair: true });
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pairing-uri-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'neuet-pair://busy#tok' } });
      });
      expect(mounted.getByTestId('runtime-pair-submit').props.disabled).toBe(true);

      expect(localSet).not.toHaveBeenCalled();
      expect(sessionSet).not.toHaveBeenCalled();
      mounted.unmount();
    });
  });

  it('clears pairing drafts on + Pair collapse, popover close, and liveEnabled -> false', () => {
    withStorageSpies(({ localSet, sessionSet }) => {
      const mounted = mountComponent(
        createBaseProps({
          liveEnabled: true,
          phase: 'connected',
          popoverOpen: true,
          supportsPairing: true,
          onPairTarget: vi.fn(),
        }),
      );

      const openAndFill = (uri: string, alias: string) => {
        mounted.act(() => {
          (mounted.getByTestId('runtime-pair-toggle').props.onClick as () => void)();
        });
        mounted.act(() => {
          (
            mounted.getByTestId('runtime-pairing-uri-input').props.onChange as (ev: {
              target: { value: string };
            }) => void
          )({ target: { value: uri } });
          (
            mounted.getByTestId('runtime-pairing-alias-input').props.onChange as (ev: {
              target: { value: string };
            }) => void
          )({ target: { value: alias } });
        });
      };

      // 1. Collapse via + Pair toggle
      openAndFill('neuet-pair://collapse#sec1', 'Alpha');
      mounted.act(() => {
        (mounted.getByTestId('runtime-pair-toggle').props.onClick as () => void)();
      });
      expect(mounted.queryByTestId('runtime-pair-form')).toBeNull();
      mounted.act(() => {
        (mounted.getByTestId('runtime-pair-toggle').props.onClick as () => void)();
      });
      expect(mounted.getByTestId('runtime-pairing-uri-input').props.value).toBe('');
      expect(mounted.getByTestId('runtime-pairing-alias-input').props.value).toBe('');

      // 2. Popover close transition
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pairing-uri-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'neuet-pair://close#sec2' } });
        (
          mounted.getByTestId('runtime-pairing-alias-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'Beta' } });
      });
      mounted.updateProps({ popoverOpen: false });
      mounted.updateProps({ popoverOpen: true });
      expect(mounted.queryByTestId('runtime-pair-form')).toBeNull();
      mounted.act(() => {
        (mounted.getByTestId('runtime-pair-toggle').props.onClick as () => void)();
      });
      expect(mounted.getByTestId('runtime-pairing-uri-input').props.value).toBe('');
      expect(mounted.getByTestId('runtime-pairing-alias-input').props.value).toBe('');

      // 3. liveEnabled -> false transition
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pairing-uri-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'neuet-pair://liveoff#sec3' } });
      });
      mounted.updateProps({ liveEnabled: false });
      mounted.updateProps({ liveEnabled: true });
      expect(mounted.queryByTestId('runtime-pair-form')).toBeNull();
      mounted.act(() => {
        (mounted.getByTestId('runtime-pair-toggle').props.onClick as () => void)();
      });
      expect(mounted.getByTestId('runtime-pairing-uri-input').props.value).toBe('');
      expect(mounted.getByTestId('runtime-pairing-alias-input').props.value).toBe('');

      expect(localSet).not.toHaveBeenCalled();
      expect(sessionSet).not.toHaveBeenCalled();
      mounted.unmount();
    });
  });

  it('masks optional session auth token, clears synchronously before callback and on close/live-off, with zero storage writes', async () => {
    await withStorageSpies(async ({ localSet, sessionSet }) => {
      const hiddenMount = mountComponent(createBaseProps({ popoverOpen: true }));
      expect(hiddenMount.queryByTestId('runtime-auth-token-input')).toBeNull();
      hiddenMount.unmount();

      let observedTokenDuringCallback: string | null = null;
      const onApplyAuthToken = vi.fn(() => {
        mounted.render();
        observedTokenDuringCallback = String(
          mounted.getByTestId('runtime-auth-token-input').props.value,
        );
        return Promise.reject(new Error('auth rejected'));
      });

      const mounted = mountComponent(
        createBaseProps({
          liveEnabled: true,
          phase: 'connected',
          popoverOpen: true,
          hasAuthToken: true,
          onApplyAuthToken,
        }),
      );

      const tokenInput = mounted.getByTestId('runtime-auth-token-input');
      expect(tokenInput.props.type).toBe('password');
      expect(tokenInput.props.autoComplete).toBe('new-password');

      mounted.act(() => {
        (tokenInput.props.onChange as (ev: { target: { value: string } }) => void)({
          target: { value: '  bearer_top_secret_xyz  ' },
        });
      });

      mounted.act(() => {
        (
          mounted.getByTestId('runtime-auth-token-apply').props.onClick as (ev: {
            preventDefault: () => void;
          }) => void
        )({ preventDefault: vi.fn() });
      });
      await Promise.resolve();

      expect(onApplyAuthToken).toHaveBeenCalledWith('bearer_top_secret_xyz');
      expect(observedTokenDuringCallback).toBe('');
      expect(mounted.getByTestId('runtime-auth-token-input').props.value).toBe('');

      // Cleared on liveEnabled -> false
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-auth-token-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'draft_before_live_off' } });
      });
      mounted.updateProps({ liveEnabled: false });
      expect(mounted.getByTestId('runtime-auth-token-input').props.value).toBe('');

      // Cleared on popover close
      mounted.updateProps({ liveEnabled: true });
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-auth-token-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'draft_before_close' } });
      });
      mounted.updateProps({ popoverOpen: false });
      mounted.updateProps({ popoverOpen: true });
      expect(mounted.getByTestId('runtime-auth-token-input').props.value).toBe('');

      expect(localSet).not.toHaveBeenCalled();
      expect(sessionSet).not.toHaveBeenCalled();
      mounted.unmount();
    });
  });

  it('preserves newer auth token and target pairing drafts edited while an earlier async request rejects late', async () => {
    await withStorageSpies(async ({ localSet, sessionSet }) => {
      let rejectAuthA: ((reason?: unknown) => void) | null = null;
      const onApplyAuthToken = vi.fn(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectAuthA = reject;
          }),
      );
      let rejectPairA: ((reason?: unknown) => void) | null = null;
      const onPairTarget = vi.fn(
        (_payload: RuntimePairTargetPayload) =>
          new Promise<void>((_resolve, reject) => {
            rejectPairA = reject;
          }),
      );

      const mounted = mountComponent(
        createBaseProps({
          liveEnabled: true,
          phase: 'connected',
          popoverOpen: true,
          supportsPairing: true,
          onApplyAuthToken,
          onPairTarget,
        }),
      );

      // 1. Auth token flow: submit A (pending) -> clears synchronously -> type B -> reject A -> B remains intact
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-auth-token-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'token-A' } });
      });
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-auth-token-apply').props.onClick as (ev: {
            preventDefault: () => void;
          }) => void
        )({ preventDefault: vi.fn() });
      });
      expect(onApplyAuthToken).toHaveBeenCalledWith('token-A');
      expect(mounted.getByTestId('runtime-auth-token-input').props.value).toBe('');

      mounted.act(() => {
        (
          mounted.getByTestId('runtime-auth-token-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'token-B' } });
      });
      expect(mounted.getByTestId('runtime-auth-token-input').props.value).toBe('token-B');

      rejectAuthA!(new Error('late auth rejection'));
      await Promise.resolve();
      await Promise.resolve();
      mounted.render();
      expect(mounted.getByTestId('runtime-auth-token-input').props.value).toBe('token-B');

      // 2. Target pairing flow: submit URI/alias A (pending) -> clears synchronously -> type B -> reject A -> B remains intact
      mounted.act(() => {
        (mounted.getByTestId('runtime-pair-toggle').props.onClick as () => void)();
      });
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pairing-uri-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'neuet-pair://host-a#secretA' } });
        (
          mounted.getByTestId('runtime-pairing-alias-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'Alias A' } });
      });
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pair-submit').props.onClick as (ev: {
            preventDefault: () => void;
          }) => void
        )({ preventDefault: vi.fn() });
      });
      expect(onPairTarget).toHaveBeenCalledWith({
        pairingUri: 'neuet-pair://host-a#secretA',
        alias: 'Alias A',
      });
      expect(mounted.getByTestId('runtime-pairing-uri-input').props.value).toBe('');
      expect(mounted.getByTestId('runtime-pairing-alias-input').props.value).toBe('');

      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pairing-uri-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'neuet-pair://host-b#secretB' } });
        (
          mounted.getByTestId('runtime-pairing-alias-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'Alias B' } });
      });
      expect(mounted.getByTestId('runtime-pairing-uri-input').props.value).toBe(
        'neuet-pair://host-b#secretB',
      );
      expect(mounted.getByTestId('runtime-pairing-alias-input').props.value).toBe('Alias B');

      rejectPairA!(new Error('late pair rejection'));
      await Promise.resolve();
      await Promise.resolve();
      mounted.render();
      expect(mounted.getByTestId('runtime-pairing-uri-input').props.value).toBe(
        'neuet-pair://host-b#secretB',
      );
      expect(mounted.getByTestId('runtime-pairing-alias-input').props.value).toBe('Alias B');

      expect(localSet).not.toHaveBeenCalled();
      expect(sessionSet).not.toHaveBeenCalled();
      mounted.unmount();
    });
  });
});

describe('RuntimeConnectionChrome - Keyboard, Focus & Dismissal Isolation', () => {
  it('closes on Escape with focus restoration to runtime-pill, dismisses on outside pointerdown, and isolates input keys', () => {
    withMockDocument((doc) => {
      const onClosePopover = vi.fn();

      const mounted = mountComponent(
        createBaseProps({
          liveEnabled: true,
          phase: 'connected',
          popoverOpen: true,
          supportsPairing: true,
          onApplyAuthToken: vi.fn(),
          onPairTarget: vi.fn(),
          onClosePopover,
        }),
      );

      mounted.act(() => {
        (mounted.getByTestId('runtime-pair-toggle').props.onClick as () => void)();
      });

      expect(doc.listenerCount('pointerdown')).toBe(1);
      expect(doc.listenerCount('keydown')).toBe(1);

      // Typing [, ], and spacebar inside every input stops propagation to parent listeners
      const inputTestIds = [
        'runtime-url-input',
        'runtime-auth-token-input',
        'runtime-pairing-uri-input',
        'runtime-pairing-alias-input',
      ];
      const isolatedKeys = ['[', ']', ' '];

      for (const inputId of inputTestIds) {
        const inputEl = mounted.getByTestId(inputId);
        for (const key of isolatedKeys) {
          const stopPropagation = vi.fn();
          const preventDefault = vi.fn();
          mounted.act(() => {
            (inputEl.props.onKeyDown as (ev: Record<string, unknown>) => void)({
              key,
              stopPropagation,
              preventDefault,
            });
          });
          expect(stopPropagation, `${inputId} must isolate key "${key}"`).toHaveBeenCalledTimes(1);
          expect(preventDefault).not.toHaveBeenCalled();
        }
      }
      expect(onClosePopover).not.toHaveBeenCalled();

      // Inside pointerdown does NOT close popover
      mounted.act(() => {
        doc.dispatch('pointerdown', { target: mounted.insideTarget });
      });
      expect(onClosePopover).not.toHaveBeenCalled();

      // Outside pointerdown closes popover
      const pillDom = mounted.getDomRef('runtime-pill');
      expect(pillDom).toBeDefined();
      mounted.act(() => {
        doc.dispatch('pointerdown', { target: { kind: 'outside' } });
      });
      expect(onClosePopover).toHaveBeenCalledTimes(1);

      // Re-open + Pair and verify Escape inside input closes popover, clears drafts, and restores focus to runtime-pill
      mounted.act(() => {
        (mounted.getByTestId('runtime-pair-toggle').props.onClick as () => void)();
      });
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pairing-uri-input').props.onChange as (ev: {
            target: { value: string };
          }) => void
        )({ target: { value: 'neuet-pair://esc-input#sec' } });
      });
      const inputEscPrevent = vi.fn();
      const inputEscStop = vi.fn();
      mounted.act(() => {
        (
          mounted.getByTestId('runtime-pairing-uri-input').props.onKeyDown as (
            ev: Record<string, unknown>,
          ) => void
        )({
          key: 'Escape',
          preventDefault: inputEscPrevent,
          stopPropagation: inputEscStop,
        });
      });
      expect(inputEscPrevent).toHaveBeenCalledTimes(1);
      expect(inputEscStop).toHaveBeenCalledTimes(1);
      expect(onClosePopover).toHaveBeenCalledTimes(2);
      expect(pillDom!.focus).toHaveBeenCalledTimes(1);
      expect(mounted.queryByTestId('runtime-pair-form')).toBeNull();

      // Synthetic Escape on root closes popover and restores focus to runtime-pill
      const escPrevent = vi.fn();
      const escStop = vi.fn();
      mounted.act(() => {
        (mounted.getByTestId('runtime-chrome').props.onKeyDown as (ev: Record<string, unknown>) => void)({
          key: 'Escape',
          preventDefault: escPrevent,
          stopPropagation: escStop,
        });
      });
      expect(escPrevent).toHaveBeenCalledTimes(1);
      expect(escStop).toHaveBeenCalledTimes(1);
      expect(onClosePopover).toHaveBeenCalledTimes(3);
      expect(pillDom!.focus).toHaveBeenCalledTimes(2);

      // Document-level Escape also closes popover and restores focus to runtime-pill
      const docEscPrevent = vi.fn();
      mounted.act(() => {
        doc.dispatch('keydown', {
          key: 'Escape',
          defaultPrevented: false,
          preventDefault: docEscPrevent,
        });
      });
      expect(docEscPrevent).toHaveBeenCalledTimes(1);
      expect(onClosePopover).toHaveBeenCalledTimes(4);
      expect(pillDom!.focus).toHaveBeenCalledTimes(3);

      // Closing popover removes document listeners cleanly
      mounted.updateProps({ popoverOpen: false });
      expect(doc.listenerCount('pointerdown')).toBe(0);
      expect(doc.listenerCount('keydown')).toBe(0);

      mounted.unmount();
    });
  });
});

describe('RuntimeConnectionChrome - Static Source, Containment & Glossary Audits', () => {
  it('enforces zero emojis, pure 7-bit ASCII, strict import isolation, and zero storage/innerHTML usage', () => {
    const tsxSource = fs.readFileSync(COMPONENT_PATH, 'utf8');
    const cssSource = fs.readFileSync(STYLESHEET_PATH, 'utf8');
    const testSource = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');

    for (const [label, source] of [
      ['RuntimeConnectionChrome.tsx', tsxSource],
      ['runtimeConnectionChrome.css', cssSource],
      ['RuntimeConnectionChrome.test.tsx', testSource],
    ] as const) {
      expect(FORBIDDEN_EMOJI_RE.test(source), `Emoji violation in ${label}`).toBe(false);
      expect(/^[\x00-\x7F]*$/.test(source), `Non-ASCII violation in ${label}`).toBe(true);
    }

    // Strict import isolation: only 'react' and './runtimeConnectionChrome.css'
    const importSpecifiers: string[] = [];
    for (const match of tsxSource.matchAll(/\bimport[\s\S]*?(?:from\s+)?['"]([^'"]+)['"]\s*;/g)) {
      importSpecifiers.push(match[1]);
    }
    expect(importSpecifiers).toEqual(['react', './runtimeConnectionChrome.css']);

    // Zero innerHTML, storage, or console leaks
    expect(tsxSource).not.toContain('dangerouslySetInnerHTML');
    expect(tsxSource).not.toContain('innerHTML');
    expect(tsxSource).not.toContain('localStorage');
    expect(tsxSource).not.toContain('sessionStorage');
    expect(tsxSource).not.toContain('console.');
  });

  it('enforces Hard Rule 13 2D visual-viewport containment lock on both TSX and CSS', () => {
    const tsxSource = fs.readFileSync(COMPONENT_PATH, 'utf8');
    const cssSource = fs.readFileSync(STYLESHEET_PATH, 'utf8');

    const bannedPatterns: ReadonlyArray<{ label: string; regex: RegExp }> = [
      { label: 'position: fixed', regex: /\bposition\s*:\s*['"]?fixed\b/i },
      { label: 'Tailwind fixed utility', regex: /className\s*=\s*["'`][^"'`]*\bfixed\b/ },
      { label: 'raw vw/svw/lvw/dvw unit', regex: /\b\d+(?:\.\d+)?(?:s|l|d)?vw\b/i },
      { label: 'Tailwind w-screen', regex: /\b(?:min-|max-)?w-screen\b/ },
      { label: 'CSS @media query', regex: /@media\b/i },
      { label: 'Tailwind breakpoint prefix', regex: /(?<![-\w])(?:sm|md|lg|xl|2xl):/ },
    ];

    for (const [label, source] of [
      ['RuntimeConnectionChrome.tsx', tsxSource],
      ['runtimeConnectionChrome.css', cssSource],
    ] as const) {
      for (const rule of bannedPatterns) {
        expect(rule.regex.test(source), `${rule.label} found in ${label}`).toBe(false);
      }
    }

    // Confirm required popover width formula, absolute positioning, and reduced-motion/freeze rules
    expect(cssSource).toContain('position: absolute;');
    expect(cssSource).toContain('width: min(300px, var(--runtime-popover-max-w, calc(100% - 24px)));');
    expect(cssSource).toContain('overflow-y: auto;');
    expect(cssSource).toContain('[data-theme="daylight"]');
    expect(cssSource).toContain('[data-theme="cyber"]');
    expect(cssSource).toContain('[data-theme="watercolor"]');
    expect(cssSource).toContain('[data-reduced-motion="true"]');
    expect(cssSource).toContain('body[data-freeze="true"]');
  });

  it('contains zero GLOSSARY.md avoid terms in TSX, CSS, and rendered HTML', () => {
    const glossaryMarkdown = fs.readFileSync(GLOSSARY_PATH, 'utf8');
    const avoidRules = parseGlossaryAvoidPatterns(glossaryMarkdown);
    expect(avoidRules.length).toBeGreaterThan(20);

    const tsxSource = fs.readFileSync(COMPONENT_PATH, 'utf8');
    const cssSource = fs.readFileSync(STYLESHEET_PATH, 'utf8');
    const renderedHtml = renderToStaticMarkup(
      <RuntimeConnectionChrome
        {...createBaseProps({
          theme: 'cyber',
          liveEnabled: true,
          phase: 'read_only',
          popoverOpen: true,
          supportsPairing: true,
          activeTargetId: 'local-1',
          activeTargetLabel: 'Local Studio',
          targets: [{ id: 'local-1', label: 'Local Studio', kind: 'local', reachable: true }],
          degradedSources: ['Telemetry'],
          errorMessage: 'Origin unreachable',
          showAuthTokenInput: true,
          hasAuthToken: true,
          onRetry: () => {},
          onApplyAuthToken: () => {},
          onPairTarget: () => {},
        })}
      />,
    );

    const visibleText = renderedHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

    for (const [label, content] of [
      ['RuntimeConnectionChrome.tsx', tsxSource],
      ['runtimeConnectionChrome.css', cssSource],
      ['rendered visible text', visibleText],
    ] as const) {
      const hits: string[] = [];
      for (const rule of avoidRules) {
        rule.regex.lastIndex = 0;
        const match = rule.regex.exec(content);
        if (match) {
          hits.push(`${rule.term} (${rule.owner}) -> "${match[0]}"`);
        }
      }
      expect(hits, `GLOSSARY avoid leaks in ${label}`).toEqual([]);
    }
  });
});

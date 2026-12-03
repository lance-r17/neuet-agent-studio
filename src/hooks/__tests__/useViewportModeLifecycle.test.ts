import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachVisualViewportCssVarsSync,
  getViewportModeSnapshot,
  subscribeViewportEvents,
  type VisualViewportLike,
} from '../useViewportMode';

interface ListenerRecord {
  listener: EventListenerOrEventListenerObject;
  options?: boolean | AddEventListenerOptions;
}

class TrackedEventTarget {
  private readonly inner = new EventTarget();
  private readonly records = new Map<string, Set<ListenerRecord>>();

  addEventListener = (
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void => {
    if (!listener) return;
    let bucket = this.records.get(type);
    if (!bucket) {
      bucket = new Set();
      this.records.set(type, bucket);
    }
    bucket.add({ listener, options });
    this.inner.addEventListener(type, listener, options);
  };

  removeEventListener = (
    type: string,
    listener: EventListenerOrEventListenerObject | null,
  ): void => {
    if (!listener) return;
    const bucket = this.records.get(type);
    if (bucket) {
      for (const rec of bucket) {
        if (rec.listener === listener) {
          bucket.delete(rec);
        }
      }
      if (bucket.size === 0) {
        this.records.delete(type);
      }
    }
    this.inner.removeEventListener(type, listener);
  };

  dispatchEvent = (event: Event): boolean => this.inner.dispatchEvent(event);

  activeCount(type?: string): number {
    if (type !== undefined) {
      return this.records.get(type)?.size ?? 0;
    }
    let total = 0;
    for (const bucket of this.records.values()) {
      total += bucket.size;
    }
    return total;
  }
}

interface EnvConfig {
  innerWidth?: number;
  innerHeight?: number;
  clientWidth?: number;
  clientHeight?: number;
  vvWidth?: number;
  vvHeight?: number;
  vvOffsetLeft?: number;
  vvOffsetTop?: number;
  vvScale?: number;
  visibilityState?: DocumentVisibilityState;
  includeScreenOrientation?: boolean;
  screenObj?: unknown;
}

function createMockViewportEnv(config: EnvConfig = {}) {
  const winTarget = new TrackedEventTarget();
  const docTarget = new TrackedEventTarget();
  const vvTarget = new TrackedEventTarget();
  const orientationTarget = new TrackedEventTarget();

  const cssVars = new Map<string, string>();
  const setProperty = vi.fn((key: string, val: string) => {
    cssVars.set(key, val);
  });
  const bodyAttrs = new Map<string, string>();
  const bodySetAttribute = vi.fn((k: string, v: string) => bodyAttrs.set(k, v));
  const bodyRemoveAttribute = vi.fn((k: string) => bodyAttrs.delete(k));

  const state = {
    innerWidth: config.innerWidth ?? 669,
    innerHeight: config.innerHeight ?? 547,
    clientWidth: config.clientWidth ?? 871,
    clientHeight: config.clientHeight ?? 547,
    dvhProbeHeight: config.innerHeight ?? 547,
    scrollX: 0,
    scrollY: 0,
    visibilityState: (config.visibilityState ?? 'visible') as DocumentVisibilityState,
    vv: {
      width: config.vvWidth ?? 669,
      height: config.vvHeight ?? 547,
      offsetLeft: config.vvOffsetLeft ?? 0,
      offsetTop: config.vvOffsetTop ?? 0,
      scale: config.vvScale ?? 1,
    } satisfies VisualViewportLike,
  };

  const scrollTo = vi.fn((x: number, y: number) => {
    state.scrollX = x;
    state.scrollY = y;
  });

  const mockVv = {
    get width() {
      return state.vv.width;
    },
    get height() {
      return state.vv.height;
    },
    get offsetLeft() {
      return state.vv.offsetLeft;
    },
    get offsetTop() {
      return state.vv.offsetTop;
    },
    get scale() {
      return state.vv.scale;
    },
    addEventListener: vvTarget.addEventListener,
    removeEventListener: vvTarget.removeEventListener,
    dispatchEvent: vvTarget.dispatchEvent,
  };

  const mockScreenOrientation = {
    addEventListener: orientationTarget.addEventListener,
    removeEventListener: orientationTarget.removeEventListener,
    dispatchEvent: orientationTarget.dispatchEvent,
  };

  const screenValue =
    'screenObj' in config
      ? config.screenObj
      : config.includeScreenOrientation === false
        ? {}
        : { orientation: mockScreenOrientation };

  const mockWin = {
    get innerWidth() {
      return state.innerWidth;
    },
    get innerHeight() {
      return state.innerHeight;
    },
    get scrollX() {
      return state.scrollX;
    },
    set scrollX(val: number) {
      state.scrollX = val;
    },
    get scrollY() {
      return state.scrollY;
    },
    set scrollY(val: number) {
      state.scrollY = val;
    },
    scrollTo,
    visualViewport: mockVv,
    screen: screenValue,
    requestAnimationFrame: (cb: FrameRequestCallback) =>
      setTimeout(() => cb(16), 16) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    addEventListener: winTarget.addEventListener,
    removeEventListener: winTarget.removeEventListener,
    dispatchEvent: winTarget.dispatchEvent,
  };

  const scrollingElement = { scrollLeft: 0, scrollTop: 0 };

  const mockDoc = {
    get visibilityState() {
      return state.visibilityState;
    },
    documentElement: {
      get clientWidth() {
        return state.clientWidth;
      },
      get clientHeight() {
        return state.clientHeight;
      },
      style: {
        setProperty,
        getPropertyValue: (k: string) => cssVars.get(k) ?? '',
      },
    },
    scrollingElement,
    body: {
      setAttribute: bodySetAttribute,
      removeAttribute: bodyRemoveAttribute,
      appendChild: vi.fn(),
    },
    createElement: () => ({
      get clientHeight() {
        return state.dvhProbeHeight;
      },
      style: { cssText: '' },
      setAttribute: vi.fn(),
      remove: vi.fn(),
    }),
    addEventListener: docTarget.addEventListener,
    removeEventListener: docTarget.removeEventListener,
    dispatchEvent: docTarget.dispatchEvent,
  };

  vi.stubGlobal('window', mockWin);
  vi.stubGlobal('document', mockDoc);
  class MockResizeObserver {
    observe = vi.fn();
    disconnect = vi.fn();
  }
  vi.stubGlobal('ResizeObserver', MockResizeObserver);

  return {
    state,
    cssVars,
    bodyAttrs,
    setProperty,
    bodySetAttribute,
    bodyRemoveAttribute,
    scrollTo,
    scrollingElement,
    winTarget,
    docTarget,
    vvTarget,
    orientationTarget,
    quietlyPatch(patch: {
      innerWidth?: number;
      innerHeight?: number;
      clientWidth?: number;
      clientHeight?: number;
      dvhProbeHeight?: number;
      vvWidth?: number;
      vvHeight?: number;
      vvOffsetLeft?: number;
      vvOffsetTop?: number;
      vvScale?: number;
    }) {
      if (patch.innerWidth !== undefined) state.innerWidth = patch.innerWidth;
      if (patch.innerHeight !== undefined) state.innerHeight = patch.innerHeight;
      if (patch.clientWidth !== undefined) state.clientWidth = patch.clientWidth;
      if (patch.clientHeight !== undefined) state.clientHeight = patch.clientHeight;
      if (patch.dvhProbeHeight !== undefined) state.dvhProbeHeight = patch.dvhProbeHeight;
      if (patch.vvWidth !== undefined) state.vv.width = patch.vvWidth;
      if (patch.vvHeight !== undefined) state.vv.height = patch.vvHeight;
      if (patch.vvOffsetLeft !== undefined) state.vv.offsetLeft = patch.vvOffsetLeft;
      if (patch.vvOffsetTop !== undefined) state.vv.offsetTop = patch.vvOffsetTop;
      if (patch.vvScale !== undefined) state.vv.scale = patch.vvScale;
    },
  };
}

describe('useViewportMode & attachVisualViewportCssVarsSync Async Lifecycle Re-Sync', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('recovers from quiet geometry mutations (without resize) across pageshow, focus, visibilitychange, screen.orientation.change, and orientationchange', () => {
    vi.useFakeTimers();
    const env = createMockViewportEnv({
      innerWidth: 669,
      innerHeight: 547,
      clientWidth: 871,
      clientHeight: 547,
      vvWidth: 669,
      vvHeight: 547,
    });

    const onModeChange = vi.fn();
    const detachCss = attachVisualViewportCssVarsSync();
    const unsubMode = subscribeViewportEvents(onModeChange);

    try {
      expect(env.cssVars.get('--app-width')).toBe('669px');
      expect(env.cssVars.get('--app-height')).toBe('547px');
      expect(getViewportModeSnapshot()).toBe('mobile');

      // 1. pageshow (BFCache / tab restore): 669x547 -> 669x749 without firing resize
      env.quietlyPatch({ innerHeight: 749, vvHeight: 749 });
      env.winTarget.dispatchEvent(new Event('pageshow'));
      expect(env.cssVars.get('--app-height')).toBe('749px');
      expect(onModeChange).toHaveBeenCalledTimes(1);

      // Delayed settle update at +200ms (after 120ms pass, before 300ms pass) proves fresh reads (no stale closure)
      vi.advanceTimersByTime(200);
      env.quietlyPatch({ innerHeight: 547, vvHeight: 547 });
      vi.advanceTimersByTime(140);
      expect(env.cssVars.get('--app-height')).toBe('547px');
      expect(onModeChange).toHaveBeenCalledTimes(2);

      // 2. focus: stale clientWidth=871 + quiet vv expansion 547 -> 749 -> clamp back to 547
      env.quietlyPatch({ clientWidth: 871, innerHeight: 749, vvWidth: 669, vvHeight: 749 });
      env.winTarget.dispatchEvent(new Event('focus'));
      expect(env.cssVars.get('--app-width')).toBe('669px');
      expect(env.cssVars.get('--app-height')).toBe('749px');
      vi.advanceTimersByTime(80);
      env.quietlyPatch({ innerHeight: 547, vvHeight: 547 });
      vi.advanceTimersByTime(60);
      expect(env.cssVars.get('--app-height')).toBe('547px');
      vi.advanceTimersByTime(220);

      // 3. visibilitychange -> visible: bidirectional mobile (669px <= 768px) <-> desktop (1280px > 768px) crossing
      env.quietlyPatch({
        innerWidth: 1280,
        innerHeight: 800,
        clientWidth: 1280,
        clientHeight: 800,
        dvhProbeHeight: 800,
        vvWidth: 1280,
        vvHeight: 800,
      });
      env.state.visibilityState = 'visible';
      env.docTarget.dispatchEvent(new Event('visibilitychange'));
      expect(env.cssVars.get('--app-width')).toBe('1280px');
      expect(env.cssVars.get('--app-height')).toBe('800px');
      expect(getViewportModeSnapshot()).toBe('desktop');
      vi.advanceTimersByTime(340);

      // 4. screen.orientation.change: desktop (1280x800) -> mobile CriOS (669x547 with stale 871 clientWidth)
      env.quietlyPatch({
        innerWidth: 669,
        innerHeight: 547,
        clientWidth: 871,
        clientHeight: 547,
        dvhProbeHeight: 547,
        vvWidth: 669,
        vvHeight: 547,
      });
      env.orientationTarget.dispatchEvent(new Event('change'));
      expect(env.cssVars.get('--app-width')).toBe('669px');
      expect(env.cssVars.get('--app-height')).toBe('547px');
      expect(getViewportModeSnapshot()).toBe('mobile');
      vi.advanceTimersByTime(340);

      // 5. window orientationchange across exact 1023 <-> 1024 desktop boundary with +80ms/+200ms settle updates
      env.quietlyPatch({
        innerWidth: 1024,
        innerHeight: 664,
        clientWidth: 1024,
        clientHeight: 664,
        dvhProbeHeight: 664,
        vvWidth: 1024,
        vvHeight: 664,
      });
      env.winTarget.dispatchEvent(new Event('orientationchange'));
      expect(getViewportModeSnapshot()).toBe('desktop');
      expect(env.cssVars.get('--app-width')).toBe('1024px');

      vi.advanceTimersByTime(80);
      env.quietlyPatch({
        innerWidth: 1023,
        innerHeight: 664,
        clientWidth: 1023,
        vvWidth: 1023,
        vvHeight: 664,
      });
      vi.advanceTimersByTime(60);
      expect(getViewportModeSnapshot()).toBe('mobile');
      expect(env.cssVars.get('--app-width')).toBe('1023px');

      vi.advanceTimersByTime(80);
      env.quietlyPatch({
        innerWidth: 669,
        innerHeight: 547,
        clientWidth: 871,
        vvWidth: 669,
        vvHeight: 547,
      });
      vi.advanceTimersByTime(100);
      expect(env.cssVars.get('--app-width')).toBe('669px');
      expect(env.cssVars.get('--app-height')).toBe('547px');
      expect(env.bodyAttrs.has('data-rotating')).toBe(false);
    } finally {
      detachCss();
      unsubMode();
    }
  });

  it('ignores visibilitychange while hidden and recovers once document becomes visible', () => {
    vi.useFakeTimers();
    const env = createMockViewportEnv({
      innerWidth: 669,
      innerHeight: 547,
      clientWidth: 871,
      clientHeight: 547,
      vvWidth: 669,
      vvHeight: 547,
      visibilityState: 'hidden',
    });

    const onModeChange = vi.fn();
    const detachCss = attachVisualViewportCssVarsSync();
    const unsubMode = subscribeViewportEvents(onModeChange);

    try {
      const writesAtMount = env.setProperty.mock.calls.length;

      env.quietlyPatch({ innerHeight: 749, vvHeight: 749 });
      env.docTarget.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(400);

      expect(env.setProperty).toHaveBeenCalledTimes(writesAtMount);
      expect(onModeChange).toHaveBeenCalledTimes(0);
      expect(env.cssVars.get('--app-height')).toBe('547px');

      env.state.visibilityState = 'visible';
      env.docTarget.dispatchEvent(new Event('visibilitychange'));
      expect(env.cssVars.get('--app-height')).toBe('749px');
      expect(onModeChange).toHaveBeenCalledTimes(1);
    } finally {
      detachCss();
      unsubMode();
    }
  });

  it('triggers zero CSS mutations, zero mode callbacks, and zero scrollTo on steady-state focus/pageshow/visibilitychange', () => {
    vi.useFakeTimers();
    const env = createMockViewportEnv({
      innerWidth: 669,
      innerHeight: 547,
      clientWidth: 871,
      clientHeight: 547,
      vvWidth: 669,
      vvHeight: 547,
    });

    const onModeChange = vi.fn();
    const detachCss = attachVisualViewportCssVarsSync();
    const unsubMode = subscribeViewportEvents(onModeChange);

    try {
      const initialWrites = env.setProperty.mock.calls.length;
      env.state.scrollX = 18;
      env.state.scrollY = 48;
      env.scrollTo.mockClear();
      env.bodySetAttribute.mockClear();

      env.winTarget.dispatchEvent(new Event('focus'));
      env.winTarget.dispatchEvent(new Event('pageshow'));
      env.state.visibilityState = 'visible';
      env.docTarget.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(400);

      expect(env.setProperty).toHaveBeenCalledTimes(initialWrites);
      expect(onModeChange).toHaveBeenCalledTimes(0);
      expect(env.scrollTo).toHaveBeenCalledTimes(0);
      expect(env.bodySetAttribute).toHaveBeenCalledTimes(0);
      expect(env.state.scrollY).toBe(48);
    } finally {
      detachCss();
      unsubMode();
    }
  });

  it('handles missing window.screen and missing screen.orientation gracefully without throwing', () => {
    vi.useFakeTimers();

    for (const screenObj of [undefined, {}]) {
      const env = createMockViewportEnv({ screenObj });
      const onChange = vi.fn();
      const detachCss = attachVisualViewportCssVarsSync();
      const unsubMode = subscribeViewportEvents(onChange);

      env.quietlyPatch({ innerHeight: 749, vvHeight: 749 });
      env.winTarget.dispatchEvent(new Event('focus'));
      expect(env.cssVars.get('--app-height')).toBe('749px');
      expect(onChange).toHaveBeenCalledTimes(1);

      detachCss();
      unsubMode();
      expect(env.winTarget.activeCount()).toBe(0);
      expect(env.docTarget.activeCount()).toBe(0);
      expect(env.vvTarget.activeCount()).toBe(0);
      vi.unstubAllGlobals();
    }
  });

  it('removes all listeners and cancels all pending rAF/timeout handles across StrictMode double mount/unmount', () => {
    vi.useFakeTimers();
    const env = createMockViewportEnv();
    const onChange = vi.fn();

    // First StrictMode mount -> wake -> cleanup
    const detach1 = attachVisualViewportCssVarsSync();
    const unsub1 = subscribeViewportEvents(onChange);
    env.winTarget.dispatchEvent(new Event('focus'));
    env.winTarget.dispatchEvent(new Event('orientationchange'));
    expect(env.winTarget.activeCount()).toBeGreaterThan(0);
    expect(env.docTarget.activeCount('visibilitychange')).toBe(2);
    expect(env.orientationTarget.activeCount('change')).toBe(2);
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    detach1();
    unsub1();
    expect(env.winTarget.activeCount()).toBe(0);
    expect(env.docTarget.activeCount()).toBe(0);
    expect(env.vvTarget.activeCount()).toBe(0);
    expect(env.orientationTarget.activeCount()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);

    // Second StrictMode mount -> wake -> unmount -> late timer verification
    const detach2 = attachVisualViewportCssVarsSync();
    const unsub2 = subscribeViewportEvents(onChange);
    env.quietlyPatch({ innerHeight: 749, vvHeight: 749 });
    env.winTarget.dispatchEvent(new Event('pageshow'));
    env.docTarget.dispatchEvent(new Event('visibilitychange'));
    env.orientationTarget.dispatchEvent(new Event('change'));

    const writesBeforeUnmount = env.setProperty.mock.calls.length;
    const changesBeforeUnmount = onChange.mock.calls.length;

    detach2();
    unsub2();

    expect(env.winTarget.activeCount()).toBe(0);
    expect(env.docTarget.activeCount()).toBe(0);
    expect(env.vvTarget.activeCount()).toBe(0);
    expect(env.orientationTarget.activeCount()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(env.bodyAttrs.has('data-rotating')).toBe(false);

    env.quietlyPatch({ innerHeight: 900, vvHeight: 900 });
    vi.advanceTimersByTime(1000);
    expect(env.setProperty).toHaveBeenCalledTimes(writesBeforeUnmount);
    expect(onChange).toHaveBeenCalledTimes(changesBeforeUnmount);
  });
});

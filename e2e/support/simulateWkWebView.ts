import type { Page } from '@playwright/test';

export interface SimulatedVisualViewportPatch {
  width?: number;
  height?: number;
  offsetLeft?: number;
  offsetTop?: number;
  pageLeft?: number;
  pageTop?: number;
  scale?: number;
}

export interface SimulatedVisualViewportOptions {
  emitEvents?: boolean;
}

export interface SimulatedWindowMetricsPatch {
  innerWidth?: number;
  innerHeight?: number;
  outerWidth?: number;
  outerHeight?: number;
  clientWidth?: number;
  clientHeight?: number;
}

declare global {
  interface Window {
    __nasSetSimulatedVisualViewport?: (
      patch: SimulatedVisualViewportPatch,
      options?: SimulatedVisualViewportOptions,
    ) => void;
    __nasSetSimulatedWindowMetrics?: (patch: SimulatedWindowMetricsPatch) => void;
  }
}

/**
 * Installs a deterministic `EventTarget`-backed `window.visualViewport` shim before page scripts
 * execute so Playwright can simulate iOS Chrome (`WKWebView`) dual-monitor divergence where
 * `window.innerWidth` / layout viewport exceeds `window.visualViewport.width`.
 */
export async function installSimulatedVisualViewport(
  page: Page,
  initial: Required<Pick<SimulatedVisualViewportPatch, 'width' | 'height'>> &
    SimulatedVisualViewportPatch,
): Promise<void> {
  await page.addInitScript((init) => {
    const target = new EventTarget();
    const state = {
      width: init.width,
      height: init.height,
      offsetLeft: init.offsetLeft ?? 0,
      offsetTop: init.offsetTop ?? 0,
      pageLeft: init.pageLeft ?? init.offsetLeft ?? 0,
      pageTop: init.pageTop ?? init.offsetTop ?? 0,
      scale: init.scale ?? 1,
      onresize: null as ((ev: Event) => void) | null,
      onscroll: null as ((ev: Event) => void) | null,
    };

    const fakeVv = {
      get width() {
        return state.width;
      },
      get height() {
        return state.height;
      },
      get offsetLeft() {
        return state.offsetLeft;
      },
      get offsetTop() {
        return state.offsetTop;
      },
      get pageLeft() {
        return state.pageLeft;
      },
      get pageTop() {
        return state.pageTop;
      },
      get scale() {
        return state.scale;
      },
      get onresize() {
        return state.onresize;
      },
      set onresize(fn: ((ev: Event) => void) | null) {
        state.onresize = fn;
      },
      get onscroll() {
        return state.onscroll;
      },
      set onscroll(fn: ((ev: Event) => void) | null) {
        state.onscroll = fn;
      },
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    };

    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      enumerable: true,
      get: () => fakeVv as unknown as VisualViewport,
    });

    window.__nasSetSimulatedVisualViewport = (patch, options) => {
      if (patch.width !== undefined) state.width = patch.width;
      if (patch.height !== undefined) state.height = patch.height;
      if (patch.offsetLeft !== undefined) {
        state.offsetLeft = patch.offsetLeft;
        if (patch.pageLeft === undefined) state.pageLeft = patch.offsetLeft;
      }
      if (patch.offsetTop !== undefined) {
        state.offsetTop = patch.offsetTop;
        if (patch.pageTop === undefined) state.pageTop = patch.offsetTop;
      }
      if (patch.pageLeft !== undefined) state.pageLeft = patch.pageLeft;
      if (patch.pageTop !== undefined) state.pageTop = patch.pageTop;
      if (patch.scale !== undefined) state.scale = patch.scale;

      if (options?.emitEvents === false) {
        return;
      }

      const resizeEv = new Event('resize');
      target.dispatchEvent(resizeEv);
      state.onresize?.(resizeEv);

      const scrollEv = new Event('scroll');
      target.dispatchEvent(scrollEv);
      state.onscroll?.(scrollEv);
    };
  }, initial);
}

export async function setVisualViewport(
  page: Page,
  patch: SimulatedVisualViewportPatch,
  options?: SimulatedVisualViewportOptions,
): Promise<void> {
  await page.evaluate(
    ({ nextPatch, nextOptions }) => {
      window.__nasSetSimulatedVisualViewport?.(nextPatch, nextOptions);
    },
    { nextPatch: patch, nextOptions: options },
  );
}

export async function setSimulatedVisualViewport(
  page: Page,
  patch: SimulatedVisualViewportPatch,
  options?: SimulatedVisualViewportOptions,
): Promise<void> {
  await setVisualViewport(page, patch, options);
}

/**
 * Simulates `window.innerWidth`/`innerHeight`, `window.outerWidth`/`outerHeight`, and optional
 * `document.documentElement.clientWidth`/`clientHeight` independently of Chromium's layout viewport
 * so Playwright can reproduce iOS Chrome (`WKWebView`) swapped-layout portrait states
 * (`client: 871x547`, `outer: 669x871`, `inner: 669x547`) and quiet async geometry updates.
 */
export async function installSimulatedWindowMetrics(
  page: Page,
  initial: SimulatedWindowMetricsPatch,
): Promise<void> {
  await page.addInitScript((init) => {
    const state = {
      innerWidth: init.innerWidth,
      innerHeight: init.innerHeight,
      outerWidth: init.outerWidth,
      outerHeight: init.outerHeight,
      clientWidth: init.clientWidth,
      clientHeight: init.clientHeight,
    };

    for (const key of ['innerWidth', 'innerHeight', 'outerWidth', 'outerHeight'] as const) {
      if (state[key] !== undefined) {
        Object.defineProperty(window, key, {
          configurable: true,
          enumerable: true,
          get: () => state[key],
        });
      }
    }

    const applyClientGetters = () => {
      const docEl = document.documentElement;
      if (!docEl) return;
      for (const key of ['clientWidth', 'clientHeight'] as const) {
        if (state[key] !== undefined) {
          Object.defineProperty(docEl, key, {
            configurable: true,
            enumerable: true,
            get: () => state[key],
          });
        }
      }
    };

    if (document.documentElement) {
      applyClientGetters();
    } else {
      document.addEventListener('DOMContentLoaded', applyClientGetters, { once: true });
    }

    window.__nasSetSimulatedWindowMetrics = (patch) => {
      for (const key of ['innerWidth', 'innerHeight', 'outerWidth', 'outerHeight'] as const) {
        if (patch[key] !== undefined) {
          if (state[key] === undefined) {
            Object.defineProperty(window, key, {
              configurable: true,
              enumerable: true,
              get: () => state[key],
            });
          }
          state[key] = patch[key];
        }
      }
      for (const key of ['clientWidth', 'clientHeight'] as const) {
        if (patch[key] !== undefined) {
          const hadProp = state[key] !== undefined;
          state[key] = patch[key];
          if (!hadProp && document.documentElement) {
            Object.defineProperty(document.documentElement, key, {
              configurable: true,
              enumerable: true,
              get: () => state[key],
            });
          }
        }
      }
    };
  }, initial);
}

export async function setSimulatedWindowMetrics(
  page: Page,
  patch: SimulatedWindowMetricsPatch,
): Promise<void> {
  await page.evaluate((nextPatch) => {
    window.__nasSetSimulatedWindowMetrics?.(nextPatch);
  }, patch);
}

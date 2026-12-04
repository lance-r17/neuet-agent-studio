import type { BrowserContext, Page } from '@playwright/test';
import { installSimulatedVisualViewportInitScript } from '../../scripts/lib/simulate-visual-viewport.mjs';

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
  target: Page | BrowserContext,
  initial: Required<Pick<SimulatedVisualViewportPatch, 'width' | 'height'>> &
    SimulatedVisualViewportPatch,
): Promise<void> {
  await target.addInitScript(installSimulatedVisualViewportInitScript, initial);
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

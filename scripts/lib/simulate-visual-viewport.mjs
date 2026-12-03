/**
 * @typedef {Object} SimulatedVisualViewportInit
 * @property {number} width
 * @property {number} height
 * @property {number} [offsetLeft]
 * @property {number} [offsetTop]
 * @property {number} [pageLeft]
 * @property {number} [pageTop]
 * @property {number} [scale]
 */

/**
 * @typedef {Object} SimulatedVisualViewportUpdateOptions
 * @property {boolean} [emitEvents]
 */

/**
 * Self-contained browser init script installing an `EventTarget`-backed `window.visualViewport`
 * shim and `window.__nasSetSimulatedVisualViewport(patch, options)` controller.
 * Keeps zero closures over module scope so Playwright `addInitScript` serializes it directly.
 *
 * @param {SimulatedVisualViewportInit} init
 * @returns {void}
 */
export function installSimulatedVisualViewportInitScript(init) {
  const target = new EventTarget();
  const state = {
    width: init.width,
    height: init.height,
    offsetLeft: init.offsetLeft ?? 0,
    offsetTop: init.offsetTop ?? 0,
    pageLeft: init.pageLeft ?? init.offsetLeft ?? 0,
    pageTop: init.pageTop ?? init.offsetTop ?? 0,
    scale: init.scale ?? 1,
    /** @type {((ev: Event) => void) | null} */
    onresize: null,
    /** @type {((ev: Event) => void) | null} */
    onscroll: null,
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
    /** @param {((ev: Event) => void) | null} fn */
    set onresize(fn) {
      state.onresize = fn;
    },
    get onscroll() {
      return state.onscroll;
    },
    /** @param {((ev: Event) => void) | null} fn */
    set onscroll(fn) {
      state.onscroll = fn;
    },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  };

  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    enumerable: true,
    get: () => /** @type {VisualViewport} */ (/** @type {unknown} */ (fakeVv)),
  });

  /** @type {Window & { __nasSetSimulatedVisualViewport?: (patch: Partial<SimulatedVisualViewportInit>, options?: SimulatedVisualViewportUpdateOptions) => void }} */ (
    window
  ).__nasSetSimulatedVisualViewport = (patch, options) => {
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

    if (options && options.emitEvents === false) {
      return;
    }

    const resizeEv = new Event('resize');
    target.dispatchEvent(resizeEv);
    if (state.onresize) state.onresize(resizeEv);

    const scrollEv = new Event('scroll');
    target.dispatchEvent(scrollEv);
    if (state.onscroll) state.onscroll(scrollEv);
  };
}

# WKWebView 2D Containment Audit Card

Load when auditing `src/index.css`, `src/hooks/useViewportMode.ts`, `MobileShell`, `DesktopShell`, or viewport/keyboard interactions.

## Checklist

1. **Hard Rule 13 6-Rule Source Gate (`viewportContainmentGate.test.ts`)**:
   - Verify the permanent allowlist stays locked at **2 entries** (`F1` `#root.app-root-shell` and `F9` zero-width `100dvh` probe). Any new `position: fixed`, Tailwind `fixed`, raw `*vw` unit (outside `var(--app-width, 100dvw)`), `w-screen`, `@media`, or `sm:`-`2xl:` breakpoint prefix must fail.
   - Verify shell compaction and overlay sizing use shell mode + `@container desktop-shell` (`cqw`) and `position: absolute` inside `#root`.
2. **Physical iOS `WKWebView` Hardware Invariants**:
   - Confirm `html, body` keeps `height: 100%; overflow-y: hidden` (never bound to `--app-height`, which causes `5.1 Hz` toolbar oscillation against stuck `clientHeight`).
   - Confirm `resolveVisibleAppBox` clamps `heightPx <= vv.height` (preventing native UIKit compositing clip from hiding bottom dock controls) and excludes `documentElement.clientWidth` from `minPositive` width clamping (preventing narrow-to-wide ratcheting).
   - Verify Playwright E2E covers simulated `WKWebView` divergence (`e2e/support/simulateWkWebView.ts`).
3. **Soft-Keyboard & Portrait Reframe Guard**:
   - Whenever a PR adds or alters `<input>` / `<textarea>` / `[contenteditable]` surfaces on Mobile, verify `isTextEntryElementFocused` suppresses `portraitSizeSettled` camera reframe while typing.
4. **Live Hardware Telemetry Prerequisite**:
   - On physical-device viewport regressions, reject speculative sizing edits lacking live `?debugViewport=1` measurements before implementation.

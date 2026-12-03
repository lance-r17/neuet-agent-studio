# NAS-Web Domain Adapter (`H_env`)

Frontend, rendering, visual-evidence, and container-preview rules specific to the Neuet Agent Studio web application.

---

## Conditional Load Trigger

Load this adapter **only** when a ticket/PR touches (or may plausibly affect):
- `src/components/**`, `src/index.css`, `index.html`, `public/**`, `e2e/**`, `docs/reference/**`, or `docs/factory/traces/**`
- `src/engine/`, `src/store/`, or `src/hooks/` paths influencing stage rendering, layout, viewport sizing, URL harness parameters, or UI interaction.
- When impact is uncertain, load this adapter. Pure tooling, CI, or documentation PRs (zero render delta) may omit it after confirming an explicit **Hard Rule 9 Visual-Evidence Exemption**.

---

## 1. Art, Emoji & Keyed-Asset Contracts (`ADR-0001`)

- **Ligne Claire Declarative SVG**: Crisp uniform ink strokes (`T.ink`), theme-reactive tokens across Daylight, Cyber Neon, and Botanical Watercolor, pixel-accurate depth sorting (`u + v`), zero `innerHTML` string injection, and ASCII-sanitized React 19 `useId()` tokens for SVG `<clipPath>` IDs.
- **Zero-Emoji & Keyed-Asset Contract**:
  1. Exhaustive `Record<DomainId, AssetKey>` -> `Record<AssetKey, Renderer>` lookup tables (zero untyped fallbacks; guarded by `src/engine/__tests__/zeroEmojiGate.test.tsx` and `pnpm check:zero-emoji`).
  2. Rendered `<App />` leaked-token assertion checking stripped HTML has zero raw enum/icon IDs and zero `GLOSSARY.md` `_Avoid_` leaks (`scripts/lib/glossary-guard.mjs`).
  3. Shared UI/state contract unions belong in `src/engine/types.ts` (never `components/`, guarded by `src/engine/__tests__/layering.test.ts`).

---

## 2. Hard Rules 9, 11 & 13 (Visual, Overlap & 2D Viewport Guards)

- **Hard Rule 9 — Deterministic Desktop + Mobile Visual PR Evidence (`pnpm ui:evidence`)**:
  - Run `pnpm ui:evidence --publish-pr <PR#>` (`1440x900` + `390x844`, `?freeze=1&clock=09:42`) to publish Before (`origin/main`) vs. After (`HEAD`) PNGs exclusively to orphan branch `ui-evidence/pr-<PR#>` and embed the `Before | After | Pixel Diff %` table in the PR body before Gate 2.
  - Include `>= 1` same-theme control scene (or untouched-shell `~0.00%` control scenes under the **Redesign-PR Control Clause**). Pixel-diff consecutive `After` shots across revision loops whenever URL-harness shifts inflate baseline diff percentages.
- **Hard Rule 11 — Floating Chrome Pairwise Non-Overlap (`boundingBox()`)**:
  - Register every new/changed floating surface `data-testid` in `DESKTOP_FLOATING_SURFACE_TEST_IDS` and assert pairwise `boundingBox()` non-overlap via `assertZeroDesktopSurfaceOverlap` (`e2e/parity.spec.ts`) at `1440x900` and `1024x664`, plus `390x844` when also rendered in `<MobileShell>`, paired with multimodal PNG crop inspection (`audit-checks/visual-overlap-crop.md`). Keep stage readout badges in `#stageBadgeForegroundLayer` above `#depthSortedLayer` (`count === 1`).
- **Hard Rule 13 — 2D Visual-Viewport Containment (`WKWebView` Lock)**:
  - `#root.app-root-shell` (`var(--app-width, 100dvw)` x `var(--app-height, 100dvh)` at `var(--app-offset-left, 0px)`, `var(--app-offset-top, 0px)`) and the zero-width 1D `100dvh` probe (`src/hooks/useViewportMode.ts`) are the sole `position: fixed` elements (`viewportContainmentGate.test.ts` 2-entry allowlist).
  - Descendant overlays use `position: absolute` inside `#root` and `@container desktop-shell` (`cqw`), with zero raw `vw`/`svw`/`lvw`/`dvw`, `w-screen`, `@media`, or `sm:`-`2xl:` breakpoints. Cover shell changes with simulated `WKWebView` divergence E2E (`e2e/support/simulateWkWebView.ts`).

---

## 3. Devcontainer & Live Preview Ops

- **Chromium OS Libraries**: After devcontainer rebuilds, restore stripped shared libs via `sudo env PATH="$PATH" pnpm exec playwright install-deps chromium` (or `https://deb.debian.org` + `--no-install-recommends`).
- **Preview Preflight (`pnpm preview:preflight`)**: Verifies headless Chromium launch and HTTP `200` on both `http://localhost:5173/neuet-agent-studio/` and Tailscale (`curl --resolve orca-devcontainer.taila12076.ts.net:5173:127.0.0.1`) before Gate 2.

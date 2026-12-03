# Visual Overlap, Foreground Layer & Crop Card

Load when auditing `<IsoCanvas>`, stage-anchored badges, floating chrome, `ApprovalGateOverlayCard`, or `createWorkspaceStore` choreography.

## Checklist

1. **Foreground Stage Readout Layer (`#stageBadgeForegroundLayer`)**:
   - Verify active stage readout badges render strictly once (`count === 1`) inside `#stageBadgeForegroundLayer` above `#depthSortedLayer`, never buried inside `#executionFieldLayer` or back-wall furniture groups where standing **Agents**, status indicators (`[data-agent-bubble]`), Cyber neon signs, or **Output Outbox** plaques occlude them.
2. **2x-3x Multimodal PNG Crop Inspection**:
   - Inspect both `daylight` and `cyber` PNGs at `2x`-`3x` zoom using `pngjs` (from repo `node_modules`; no Python PIL on container host).
   - Check specifically for intersections between badges/cards and standing **Agent** hair, `[data-agent-bubble]`, `qa-scan-stamp-*`, neon signage, and adjacent **Stations**.
3. **Hard Rule 11 Pairwise `boundingBox()` Coverage**:
   - Confirm `toBeVisible()` is paired with `assertZeroDesktopSurfaceOverlap` (`e2e/parity.spec.ts`) across all reachable open-state combinations at both `1440x900` and `1024x664`, plus `390x844` when the surface renders inside `<MobileShell>`.
   - Verify stage-anchored overlays clamp via `softObstacles` (`#isoSvg [data-agent]`, `[data-agent-pill]`, `qa-scan-stamp-*`) without leaving fixed chrome boundaries.
4. **60fps Animated Store Choreographer Race Guard**:
   - Confirm store tests exercise `createWorkspaceStore({ autoAnimate: true })` stepped at `1/60s` frames so in-flight **Dossier** relays cannot overwrite paused `NEEDS YOU` **Approval Gate** status after `hitl.requested` triggers.

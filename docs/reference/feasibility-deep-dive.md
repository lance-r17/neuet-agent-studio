# Neuet Agent Studio · Feasibility Deep Dive & Enhancement Reference

> Persisted architecture and design handoff reference for `neuet-agent-studio`, synthesizing the Step 2+ baseline audit, the approved v3.0 Role/MCP Blueprint, and the Step 3 product workflow requirements.

## 1. Reference Artifacts in This Directory

- [`legacy-workspace-step2.html`](./legacy-workspace-step2.html): The 5,378-line working Step 2+ prototype establishing the 2:1 isometric projection (`UW=32, UH=16`, `ROOM_S=5.5`), 3 Ligne Claire art themes (`01 Warm Daylight`, `03 Cyber Neon`, `04 Botanical Watercolor`), 6 spliceable **Room Modules** with auto-merging cutaway walls, split-foreground sofa occlusion, 10 multi-directional **Agent** sprites with contralateral walk cycles, cross-room A* pathfinding, and mutual **Slot** coordination.
- [`role-loadout-blueprints-v3.html`](./role-loadout-blueprints-v3.html): The approved v3.0 specification establishing the **Zero-Emoji** visual standard (23+ bespoke Ligne Claire SVG icons + 10 front-facing 2D character portraits across all 3 themes), the 5 governing AI **Roles** (*Orchestrator*, *Builder*, *Strategist*, *Creator*, *Auditor*) with locked primary terminals and whitelisted **MCP Modules** / **Protocols**, and the 6 core A+B+C spatial loops.

See [`../../GLOSSARY.md`](../../GLOSSARY.md) for canonical domain terminology and [`../adr/`](../adr/) for Architectural Decision Records.

---

## 2. Key Engineering Findings & Resolved Edge Cases

1. **60fps SVG Rendering (`ADR-0001`)**:
   - The legacy HTML prototype regenerated ~150–200 KB of SVG markup via `innerHTML` on every `requestAnimationFrame` tick during **Agent** movement, dropping native click events between `mousedown` and `mouseup` and resetting CSS keyframe animations.
   - Resolved by porting the stage to declarative, keyed React `<svg>` components backed by pure TypeScript engine modules (`src/engine/`) and slice-subscribed `useSyncExternalStore` state.
2. **Bidirectional Dual-Spec Whitelists (v3.0 Spec Clarification)**:
   - `UI-Code Dual Bridge` (`mcp_stylus_bridge`) is whitelisted for both `Builder` (SWE → UI) and `Creator` (UI → Code, enabling Zoe's default **Loadout**).
   - `Roundtable Consensus` (`proto_consensus`) is included in `Creator`'s allowed **Protocols** (enabling Luna's default **Loadout**).
3. **Dynamic `Floorplan` Graph Integrity & Capability Fallbacks**:
   - Removing a bridge **Room Module** in Space Edit Mode must be blocked when removal would split the **Floorplan** into disconnected islands, ensuring cross-room A* **Dossier** relays always remain reachable.
   - When users configure compact 3- or 4-module **Floorplans** that omit optional modules (`Focus Suite` or `Arcade & Supply`), workflows gracefully fall back to the `Command Desk` while surfacing a hint that snapping the specialized module unlocks its **Execution Field**.
   - In `Arcade & Supply`, the supply parcel corner upgrades into the interactive isometric **Deliverable Outbox** **Station** (`OUTPUT #N`), aligning with Room 06 of the v3.0 floorplan.
4. **Decoupling Walk Time from AI/MCP Latency (`ADR-0002`)**:
   - Walking across two **Room Modules** takes ~3 seconds, whereas real LLM and **MCP Module** execution takes 1–60+ seconds, and GitHub Pages hosts static assets only.
   - Resolved via an event-driven `AgentRuntimeAdapter` seam (`task.assigned`, `tool.invoked`, `dossier.relayed`, `qa.completed`, `hitl.requested`, `output.archived`) supporting both a static in-browser `MockScenarioAdapter` (default on GitHub Pages) and a `LiveSseAdapter` connected to a Node/TypeScript orchestration server.

---

## 3. Distilled Step 3 Product Loop Requirements

From the original design progression, Step 3 completes the interactive multi-agent business loop on top of the 2.5D stage:

1. **Floating `NEEDS YOU` Approval Gate**:
   - Rendered as a crisp HTML overlay card anchored to the **Agent**'s projected screen coordinates (`cameraGroup.getScreenCTM()`) so typography and buttons remain legible at any camera zoom.
   - Displays the **Agent**'s 2D front-facing portrait, `NEEDS YOU` badge, QA verification tag, concise summary, `Review Draft` action, and `Approve & Publish` action.
2. **Right-Sidebar Workspace Tabs (`Thread` · `Outputs` · `Inspector`)**:
   - **`Thread`**: Live chronological stream of **Squad** task decomposition, **MCP Module** tool calls (using Zero-Emoji vector icons), cross-room **Dossier** relays, QA verification results, and inline **Approval Gate** cards.
   - **`Outputs`**: Archive of human-approved **Outputs** (`OUTPUT #1..N`) with structured preview/inspection drawer.
   - **`Inspector`**: Selected **Agent**'s 2D front portrait, 5-**Role** switcher, locked primary terminal, whitelisted **MCP Module** picker (displaying lock reasons for cross-role blocked tools), **Protocol** slot, and active **Station** / **Execution Field** status.
3. **Bottom `@Agent` Command & Dispatch Bar**:
   - Natural-language task prompt input with `@Agent` / `@Squad` target pill (featuring the 2D front portrait and **Role** badge) plus vector quick-dispatch **Station** chips.

# Neuet Agent Studio

An interactive **2.5D Ligne Claire Modular Office Workspace** where specialized AI **Agents** collaborate across spliceable **Room Modules**, built with **React 19 + TypeScript + Vite + Tailwind CSS**.

## Live Demo & Side-by-Side Reference Parity

- **Live React App (GitHub Pages)**: <https://lance-r17.github.io/neuet-agent-studio/>
- **Legacy Step 2+ HTML Prototype (1:1 Parity Baseline)**: <https://lance-r17.github.io/neuet-agent-studio/reference/legacy-workspace-step2.html>
- **Approved v3.0 Role & MCP Spatial Blueprint**: <https://lance-r17.github.io/neuet-agent-studio/reference/role-loadout-blueprints-v3.html>

## Documentation & Architecture

- [`GLOSSARY.md`](./GLOSSARY.md) — Canonical domain vocabulary (**Floorplan**, **Room Module**, **Station**, **Slot**, **Prop**, **Squad**, **Agent**, **Loadout**, **Role**, **MCP Module**, **Protocol**, **Execution Field**, **Dossier**, **Approval Gate**, **Output**).
- [`docs/adr/0001-declarative-svg-isometric-stage.md`](./docs/adr/0001-declarative-svg-isometric-stage.md) — Why the 2.5D isometric stage uses declarative depth-sorted React `<svg>` components instead of raw `innerHTML` string concatenation or Canvas/WebGL.
- [`docs/adr/0002-dual-mode-event-driven-agent-runtime.md`](./docs/adr/0002-dual-mode-event-driven-agent-runtime.md) — Dual-mode `AgentRuntimeAdapter` boundary decoupling spatial walk choreography from asynchronous AI/MCP execution while keeping GitHub Pages self-contained.
- [`docs/reference/feasibility-deep-dive.md`](./docs/reference/feasibility-deep-dive.md) — Full feasibility audit and Step 3 product loop reference.

## Progressive Roadmap

1. **[Issue #1](https://github.com/lance-r17/neuet-agent-studio/issues/1)**: Convert Step 2+ 2.5D HTML prototype to React + TypeScript with 1:1 parity & GitHub Pages CI/CD.
2. **[Issue #2](https://github.com/lance-r17/neuet-agent-studio/issues/2)**: Zero-Emoji Ligne Claire Vector SVG Kit & 10 Front-Facing 2D Character Portraits.
3. **[Issue #3](https://github.com/lance-r17/neuet-agent-studio/issues/3)**: Replace unconstrained Roguelike gear with 5 Role-Locked **Loadouts** & **MCP Module** Whitelists.
4. **[Issue #4](https://github.com/lance-r17/neuet-agent-studio/issues/4)**: Implement A+B+C 2.5D Spatial Loops, **Execution Fields**, Deliverable Outbox & Topology Guards.
5. **[Issue #5](https://github.com/lance-r17/neuet-agent-studio/issues/5)**: Build Step 3 **Approval Gate** Overlay, `Thread`/`Outputs` Sidebar & `@Agent` Dispatch via `MockScenarioAdapter`.
6. **[Issue #6](https://github.com/lance-r17/neuet-agent-studio/issues/6)**: Add Live Multi-Agent Orchestration Backend, Persistent HITL Checkpoints & Scoped MCP Runtime.

## Local Development

```bash
pnpm install
pnpm dev          # Start local dev server
pnpm typecheck    # TypeScript strict check
pnpm test         # Run Vitest engine unit tests
pnpm build        # Production build (emits dist/ + dist/reference/)
pnpm test:e2e     # Run Playwright headless parity E2E suite
```

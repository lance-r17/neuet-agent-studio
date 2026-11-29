# Decouple Spatial Choreography from AI Execution via a Dual-Mode Event Runtime Adapter

We connect the 2.5D office workspace to workflow execution through an event-driven `AgentRuntimeAdapter` boundary (`task.assigned`, `tool.invoked`, `dossier.relayed`, `qa.completed`, `hitl.requested`, `output.archived`) with two interchangeable implementations: an in-browser `MockScenarioAdapter` and a backend `LiveSseAdapter`. Walking across two **Room Modules** takes ~3 seconds while real LLM and **MCP Module** calls take anywhere from 1 to 60+ seconds, and GitHub Pages can only host static assets without server processes or secret API keys.

## Considered Options

- **Dual-mode event-driven `AgentRuntimeAdapter` (Chosen)**: Keeps the GitHub Pages deployment permanently playable and self-contained via `MockScenarioAdapter`, allows **Agents** to walk in parallel with live backend streaming via `LiveSseAdapter` without blocking LLM throughput on animation timers, and lets **Approval Gates** (`NEEDS YOU`) work identically in both modes.
- **Direct imperative timers in UI components, replaced later by API calls**: Faster for a throwaway mockup, but couples spatial choreography to mock timers and forces a rewrite when real backend streaming arrives.
- **Backend-mandatory architecture**: Simplifies runtime into a single server path, but breaks standalone static verification on GitHub Pages whenever no backend server or API credentials are running.

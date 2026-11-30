# Operate a Self-Hosting Five-Role Software Factory Over Portable Repo Contracts

We evolve **Neuet Agent Studio** through a self-hosting **Software Factory** mapped 1:1 onto the studio's five canonical **Roles** (*Orchestrator*, *Strategist*, *Creator*, *Builder*, and *Auditor*), exchanging repo-owned **Dossiers**, pausing at human **Approval Gates**, and recording post-ticket **Field Reports** — hosted initially on Orca Bots (`antigravity` + `pi`) with isolated child git worktrees and graduating later to our own native TypeScript runtime. Building an AI-agent workspace with a disconnected ad-hoc DevOps script pipeline would waste the chance to dogfood our own **Role**, **Dossier**, and **Approval Gate** abstractions under real SDLC pressure, whereas hard-coding workflow contracts inside `~/.orca/bots/` SQLite state would lock the factory into Orca's host internals instead of feeding our own product roadmap.

## Considered Options

- **Unified 5-Role Software Factory over repo-owned contracts, hosted on Orca Bots first (Chosen)**:
  - Uses one Ubiquitous Language (`GLOSSARY.md`) across both the 2.5D studio product and the real SDLC **Squad** (`NAS Orchestrator (Ara)`, `NAS Strategist (Miro)`, `NAS Creator (Zoe)`, `NAS Builder (Kai)`, `NAS Auditor (Leo)`).
  - Splits engines across `antigravity` (*Ara, Zoe, Kai*) and `pi` (*Miro, Leo*) so every pull request built in an isolated child worktree receives cross-harness adversarial review before reaching the human Merge & Live-Preview **Approval Gate**.
  - Keeps canonical **Role** charters, **Dossier** schemas, `ADR-0002` JSONL runtime traces, and **Field Reports** inside `docs/factory/` in git so real factory runs can later be replayed visually on `<IsoCanvas>` (Issue #5) and executed directly by our native framework (Issue #6).
- **Single coordinator bot spawning nameless ephemeral workers**: Simpler initial setup, but discards persistent per-**Role** institutional memory (`MEMORY.md`), loses cross-engine adversarial separation between *Builder* and *Auditor*, and fails to exercise multi-role **Dossier** handoffs.
- **Shared multi-bot group chat (`~/.orca/bots/group-*`) as the primary execution bus**: Easy to watch as a single stream, but mixes verbose build logs into a rolling 24k shared context window across all bots and risks `@mention` loops; Hub-and-Spoke `orca orchestration send --type handoff` anchored on a shared Bot Item keeps context clean and enforces hard quality gates.
- **Build a custom multi-agent orchestrator before Issue #2**: Premature infrastructure investment before real sprint **Field Reports** reveal which handoff schemas, topology guards, and **Approval Gate** payloads matter most in practice.

## Consequences

- **Single-Flight Queue Discipline**: At most one `factory:in-flight` pull request runs at a time so port `5173` Tailscale previews and `main` merges remain deterministic; idle polling uses local zero-token shell `--precheck` commands rather than Orca Cloud webhooks.
- **Explicit Coordinator Quality Gate**: Because Orca child-worktree workers cannot hand off directly to peer bots and report `worker_done --outcome succeeded` even when uncovering P0 review defects, *Ara (Orchestrator)* inspects *Leo (Auditor)*'s structured **Dossier** verdict before either looping back to *Builder*/*Creator* or opening a human `Needs you` **Approval Gate**.
- **Mandatory Experience Backfill**: Every merged factory cycle closes with a **Field Report** (`docs/factory/field-reports/`) that backfills concrete multi-agent lessons into **Role** `MEMORY.md`, `factory-backfill` GitHub issues, and `ADR-0002` scenario fixtures.

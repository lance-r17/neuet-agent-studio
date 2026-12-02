# Neuet Agent Studio — 5-Role Software Factory Runbook

This directory (`docs/factory/`) is the **portable, repo-owned source of truth** for the self-hosting **Software Factory** that builds and evolves `neuet-agent-studio` ([ADR-0003](../adr/0003-self-hosting-five-role-software-factory.md)).

 Orca Bots (`~/.orca/bots/nas-*`) act as **Stage-1 host adapters** over these contracts; our future native agent framework (Issue #6) will execute the exact same **Role** charters, **Dossier** handoffs, **Approval Gate** payloads, and `ADR-0002` runtime events directly.

---

## 1. The 5-Role NAS Squad

| Orca Bot Name | Studio Persona | Governing Role | Default Host Engine | Core SDLC Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **`NAS Orchestrator (Ara)`** | **Ara** | *Orchestrator* | `antigravity` | Owns the Single-Flight Queue, creates the shared Bot Item ledger, routes **Dossiers** hub-and-spoke across Roles, enforces *Auditor* PASS/FAIL loops, raises human `Needs you` **Approval Gates**, and closes cycles with **Field Reports**. |
| **`NAS Strategist (Miro)`** | **Miro** | *Strategist* | `pi` | Audits issue scope against [GLOSSARY.md](../../GLOSSARY.md) & `docs/adr/`, resolves ambiguities (or triggers **Gate 1: Spec Gate**), and produces the actionable **Spec Dossier**. |
| **`NAS Creator (Zoe)`** | **Zoe** | *Creator* | `antigravity` | Designs and implements 2.5D Ligne Claire vector SVGs, character portraits, `<IsoCanvas>` visual choreography, theme tokens, and UI layout fidelity inside isolated child git worktrees. |
| **`NAS Builder (Kai)`** | **Kai** | *Builder* | `antigravity` | Implements TypeScript engine/pathfinding/blueprint logic, `createWorkspaceStore` state transitions, Vitest TDD suites, and Playwright E2E tests inside isolated child git worktrees; opens/updates the branch PR. |
| **`NAS Auditor (Leo)`** | **Leo** | *Auditor* | `pi` | Runs an independent cross-harness two-axis review (Spec compliance + Repo coding standards), verifies `pnpm typecheck && pnpm test && pnpm test:e2e` + live port `5173` Tailscale preview, emits a `PASS` / `REVISE` **Audit Dossier**, and drafts the post-merge **Field Report**. |

Default engines follow `ADR-0003`; the live assignment is whatever `orca bot list` shows. Any deviation follows Hard Rule 12.

---

## 2. End-to-End SDLC Pipeline & Approval Gates

```mermaid
flowchart TD
    Q["GitHub Issue (ready-for-agent + factory:queued or Manual Chat Trigger)"] --> ARA["NAS Orchestrator (Ara)<br/>Claims Single-Flight Slot + Creates Bot Item"]
    ARA -->|"handoff: Spec Check"| MIRO["NAS Strategist (Miro)"]
    MIRO -->|"Ambiguous / ADR Tradeoff"| GATE1["Approval Gate 1: Spec Gate (Needs you)"]
    GATE1 -->|"Human Answers"| MIRO
    MIRO -->|"Spec Dossier Ready"| ARA
    ARA -->|"handoff: Build in Child Worktree"| BUILD["NAS Creator (Zoe) & NAS Builder (Kai)<br/>Isolated Child Worktree + PR Open/Update"]
    BUILD -->|"Implementation Dossier"| ARA
    ARA -->|"handoff: Cross-Engine Audit"| LEO["NAS Auditor (Leo)<br/>Cross-Engine Spec + Standards Review + Tests + 5173 Preview Check"]
    LEO -->|"Verdict: REVISE"| ARA
    ARA -->|"Revision Loop"| BUILD
    LEO -->|"Verdict: PASS"| GATE2["Approval Gate 2: Merge & Live-Preview Gate (Needs you)<br/>PR Link + Local/Tailscale URLs + Audit Summary"]
    GATE2 -->|"Human Approves & Merges"| RETRO["Post-Ticket Field Report (#NNNN)<br/>MEMORY.md + docs/factory/field-reports/ + factory-backfill Issues + ADR-0002 Trace"]
```

### Hard Runtime Rules (Orca Stage-1 Host)
1. **Zero Repo Edits in Bot Homes**: Bots never clone or edit code inside `~/.orca/bots/<slug>/`. All code reads/writes run inside isolated child git worktrees spawned via `orca orchestration worker-start --environment local --worktree new-child` (or on a dedicated `feat/issue-<N>-*` worktree).
2. **Hub-and-Spoke Handoffs Only**: In `orcad`, child-worktree workers cannot call `orchestration send --to bot:<other> --type handoff` (`BOT_REQUEST_WORKER_HANDOFF_REFUSAL`). Workers report `worker_done` to their owning **Role** bot; **Role** bots send structured **Dossiers** back to **`NAS Orchestrator (Ara)`** via `orca orchestration send --to "bot:NAS Orchestrator (Ara)" --item <item_id> --type handoff`.
3. **Explicit Coordinator Quality Gate**: Because a review worker uncovering P0 bugs still finishes `worker_done --outcome succeeded`, **Ara** must read **Leo**'s **Audit Dossier** `verdict` (`PASS` vs `REVISE`) before advancing to **Gate 2**.
4. **Single-Flight Queue**: Never run more than **1** `factory:in-flight` ticket/PR simultaneously unless the owner explicitly requests parallel worktrees. This keeps `main` rebases clean and guarantees port `5173` (`http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/`) points unambiguously to the candidate branch under review.
5. **Two Mandatory Human Approval Gates**:
   - **Gate 1 — Spec Gate**: Triggered before coding *only* if the issue lacks `ready-for-agent` or *Miro* surfaces an unresolved domain/ADR tradeoff.
   - **Gate 2 — Merge & Live-Preview Gate**: Triggered after *Leo (Auditor)* records `verdict: PASS` on an open PR with green `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, and live port `5173` preview links. **No bot or worker may ever run `gh pr merge` without explicit owner approval on Gate 2.**
6. **Scoped Child-Worktree Trust Policy**: On the Stage-1 host, the owner adds `/home/node/orca/workspaces` to `trustedWorkspaces` in `~/.gemini/antigravity-cli/settings.json` so Orca-managed child worktrees are pre-trusted for routine file edits and test runs without per-action prompt interruptions, while `main` push and PR merge remain strictly gated behind **Approval Gate 2** (`NEEDS YOU`). Because `orca orchestration worker-start` has no per-dispatch trust flag today, this directory-scoped boundary serves as the Stage-1 rehearsal for Issue #6's `LiveSseAdapter` / `mcp_sandbox` separation between low-risk per-dispatch tool execution trust and high-leverage human **Approval Gates**.
7. **Multi-Role Sequential Branch Handoff**: When sequential **Roles** collaborate on one shared feature branch across separate child worktrees (e.g., *Creator* Phase 2A → *Builder* Phase 2B, or revision loops):
   - The upstream **Role** pushes the remote feature branch (`feat/issue-<N>-...`) to `origin`.
   - The downstream **Role** **never** runs `git checkout -B <branch>` (the upstream sibling child worktree still holds that local branch checked out and locked). Instead, inside its own child worktree, it runs:
     1. `git fetch origin`
     2. `git reset --hard origin/<branch>` (on its own child-worktree local branch)
     3. `git push -u origin HEAD:<branch>`
8. **Host Bot Contract Sync (`sync-nas-bots.sh`)**: Any PR modifying `docs/factory/bots/` or `docs/factory/skills/` requires running `bash scripts/sync-nas-bots.sh` post-merge on the host (from fast-forwarded `main`) so `~/.orca/bots/nas-*` stay synchronized with repo-owned **Software Factory** charters and protocols.
9. **Deterministic Desktop + Mobile Visual PR Evidence (`pnpm ui:evidence`)**: Every UI-touching PR must run `pnpm ui:evidence --publish-pr <PR#>` to capture the canonical 8-shot Desktop (`1440x900`) + Mobile (`390x844`) Before (`origin/main`) vs. After (`HEAD`) matrix with `?freeze=1&clock=09:42`, push binary PNGs exclusively to the unmerged orphan branch `ui-evidence/pr-<PR#>` (keeping `main` 100% free of screenshot bloat), and embed the `Before | After | Pixel Diff %` Markdown table matching the PR's current `HEAD` SHA before advancing to **Approval Gate 2**. Every evidence matrix must include **≥1 same-theme control scene** whose URL parameters resolve identically on `origin/main` (e.g., `inspector-cyber`), and whenever URL-harness param shifts inflate Before-vs-After baseline diffs (~86–89%), revision loops must also pixel-diff **consecutive After shots** (`old-After` vs `new-After`) to verify incremental visual deltas. **Redesign-PR Control Clause**: For intentional full-shell redesign PRs (e.g., PR #19's Desktop floating-island shell, ~13–16% diff on every redesigned scene), **unchanged-shell control scenes (`~0.00%` diff)** (the same canonical scenes captured on the untouched viewport/shell, e.g., all Mobile `390x844` scenes at `0.00%`) are a valid control class satisfying the control requirement. The PR body must (1) name which shell is redesigned vs. held as control, (2) show the control scenes at `~0.00%` (any non-zero control diff must be explained or fixed), and (3) rely on Hard Rule 11 plus multimodal PNG inspection, not diff %, to judge the redesigned surfaces.
10. **Retained-Session Revision Reuse**: Mid-cycle *Auditor* (`REVISE`) and **Approval Gate 2** revision loops default to follow-up dispatches on the still-open child-worktree worker session (`orca orchestration send --to dispatch:<id>`) instead of spawning a fresh `worker-start` session (0 manual approval prompts on retained follow-up sessions vs. 71 across fresh Phase 1+2 sessions even with `trustedWorkspaces` + `agentMode: auto`); spawn a fresh worker only if the retained session has closed.
11. **Floating Chrome Pairwise Non-Overlap Guard**: Any PR that introduces or modifies floating chrome (`position: fixed`/`absolute` islands, docks, drawers, popovers, sidebars, command bars, and stage-anchored overlays, including Issue `#5`'s `NEEDS YOU` **Approval Gate** cards and `Thread` / `Outputs` sidebar panels) must pair `pnpm ui:evidence` multimodal PNG inspection (Hard Rule 9) with Playwright **pairwise `boundingBox()` non-overlap assertions at both `1440×900` and `1024×664`**, plus **`390×844` when the surface also renders in `<MobileShell>`**. `toBeVisible()` alone is insufficient: it does not detect z-index stacking collisions (PR #19: `desktop-build-panel` `z-30` over `FloatingInspectorDock` `z-[26]` passed 61/61 Vitest + 9/9 E2E). Register every new surface's `data-testid` in `DESKTOP_FLOATING_SURFACE_TEST_IDS` and assert via `assertZeroDesktopSurfaceOverlap` (`e2e/parity.spec.ts`) across each mutually reachable open-state combination; stage-anchored overlays (camera-tracked via `getScreenCTM()`) are asserted against fixed chrome at the deterministic default camera framing (`?freeze=1`).
12. **Owner-Approved Cross-Engine Fallback (Quota / Provider Outage)**: When a **Role**'s host engine is unavailable mid-cycle (e.g., `429 exceeded_current_quota_error`, provider outage, or a model removed), the **Role** reports the error to `NAS Orchestrator (Ara)`, and **Ara** sets the Bot Item to `Needs you` with explicit options: (a) wait for quota reset / top-up, (b) owner switches the bot's engine/provider/model, or (c) owner authorizes an **independent fallback session** on an alternate engine. **Never substitute engines silently, never skip or shortcut the audit, and never let a *Builder*/*Creator* session audit its own PR.** A fallback *Auditor* session must be fresh (no shared context with the implementing sessions), read-only, and run the full two-axis Spec + Standards review, the verification commands, Hard Rule 9 multimodal PNG inspection and Hard Rule 11. Its **Audit Verdict Dossier** records `Audit Engine: <engine> (owner-approved fallback, Item #<n>)`, and the cycle's **Field Report** names the fallback in *Participating Squad*. The same protocol covers the *Strategist* Spec Check. Reference precedent: Issue #18 / PR #19 (Item #11), where the fallback audit caught a real floating-chrome overlap.
13. **2D Visual-Viewport Containment Rule**: `#root.app-root-shell` is the sole `position: fixed` root (`width: var(--app-width, 100dvw); height: var(--app-height, 100dvh); top: var(--app-offset-top, 0px); left: var(--app-offset-left, 0px)`) alongside the zero-width 1D `100dvh` `ResizeObserver` probe in `src/hooks/useViewportMode.ts`; every descendant overlay, modal, popover, dock, and tooltip uses `position: absolute` inside `#root`. Never use raw `vw`/`svw`/`lvw`/`dvw` units (other than `var(--app-width, 100dvw)`), `w-screen`, or viewport media queries (`sm:`/`lg:`/`@media`) for shell compaction or layout breakpoints — drive compaction from shell mode + `@container desktop-shell` container queries instead. Enforced permanently by `src/engine/__tests__/viewportContainmentGate.test.ts` (exact 2-entry allowlist) and simulated `WKWebView` dual-monitor divergence Playwright E2E checks (`e2e/support/simulateWkWebView.ts`).

### Post-Merge Teardown (Orchestrator)

Executed by **`NAS Orchestrator (Ara)`** **only after Approval Gate 2 merge** (never mid-cycle while **Roles** or *Auditor* may still inspect child worktrees):

1. **Confirm PR merged on GitHub**: Verify `gh pr view <PR> --json state -q .state` returns `MERGED` (do **not** gate on `git branch --merged`, because squash merges rewrite commit SHAs).
2. **Check child worktree cleanliness**: Verify every cycle child worktree has an empty `git status --porcelain`; if any worktree is dirty, **stop and ask** — never discard uncommitted changes.
3. **Hand off port `5173` preview back to `main` first**: Fast-forward `/workspaces/projects/experiments/neuet-agent-studio` (`git pull --ff-only`) and restart or re-point the `neuet-studio` port `5173` Orca PTY on `main` *before* deleting the child worktree currently serving the preview.
4. **Remove cycle child worktrees**: Delete each cycle child worktree via `orca worktree rm --worktree <selector> --delete-branch`.
5. **Prune squash-merged local & visual-evidence orphan branches**: Delete any leftover squash-merged local feature branches (`git branch -D <branch>`) and prune any `ui-evidence/pr-<PR>` orphan branches both locally (`git branch -D ui-evidence/pr-<PR>`) and on `origin` (`git push origin --delete ui-evidence/pr-<PR>`) only after step 1 confirmed `MERGED`.
6. **Verify clean workspace table**: Run `orca worktree ps` and `git worktree list` to confirm no cycle child worktrees remain.

---

## 3. Devcontainer & Preview Ops

- **Playwright Chromium OS Shared Libraries**: After a devcontainer rebuild, cached Playwright browser binaries persist while container OS libraries (`libatk-1.0.so.0`, etc.) reset. Restore them with:
  ```bash
  sudo env PATH="$PATH" pnpm exec playwright install-deps chromium
  ```
- **Container-Local `.ts.net` Fake-IP DNS Loopback Check**: Inside Docker, container DNS resolves `*.ts.net` hostnames to Tailscale fake-IPs (`198.18.x.x`), causing naive self-curls to fail even while external Tailscale peers reach `0.0.0.0:5173`. Always pin loopback (`127.0.0.1`) when verifying Tailscale `Host`-header routing from inside the container:
  ```bash
  curl --resolve orca-devcontainer.taila12076.ts.net:5173:127.0.0.1 -I http://orca-devcontainer.taila12076.ts.net:5173/neuet-agent-studio/
  ```
- **Automated Preflight (`pnpm preview:preflight`)**: Run `pnpm preview:preflight` (`bash scripts/preview-preflight.sh`, supporting `PREVIEW_PORT` and `TAILSCALE_HOST` overrides) to verify headless Chromium launch and HTTP `200` responses on both `localhost` and `.ts.net` before opening **Approval Gate 2**.
- **2D Visual-Viewport Lock & `100dvh` Probe Pattern (`useVisualViewportCssVars` / `resolveVisibleAppBox`)**: Never size fixed shells with raw `100vh`/`100lvh` or `100vw` (iOS Safari browser chrome traps height at the large layout viewport, and iOS Chrome `WKWebView` dual-monitor mode leaves the CSS layout viewport wider than `window.visualViewport.width`). Pair `resolveVisibleAppBox` (`window.visualViewport` + a hidden zero-width 1D `100dvh` `ResizeObserver` probe + accessibility pinch-zoom scale guard `|scale - 1| <= 0.02`, see `src/hooks/useViewportMode.ts`) driving `--app-width`, `--app-height`, `--app-offset-left`, and `--app-offset-top` on `#root.app-root-shell` — mandated by Hard Rule 13 across all Issues `#4`–`#6` floating chrome and overlays.

---

## 4. Keyed-Asset Contract Pattern

All typed visual kits, **Role** emblems, **Loadout** catalogs, **MCP Modules**, **Protocols**, and **Room Module** registries (Issues `#3`–`#5`) must follow the two-layer contract proven by Issue #2's `VectorIconId` kit (`src/engine/icons.ts`, `src/components/icons/VectorIconSvg.tsx`, and `src/engine/__tests__/zeroEmojiGate.test.tsx`):

1. **Exhaustive Compile-Time Maps (`Record<DomainId, AssetKey>`)**: Every domain union (`DomainId`) must map to its typed `AssetKey` through a total `Record<DomainId, AssetKey>` paired with an exhaustive renderer table (`Record<AssetKey, Renderer>`), eliminating untyped string fallbacks.
2. **Rendered-`<App />` Leaked-Token Assertions**: Pair every keyed-asset migration with a static markup test (`renderToStaticMarkup(<App store={store} />)` with HTML tags stripped) asserting that no raw `AssetKey` token ever leaks into visible UI text via string interpolation.
3. **Static Unused-Export Guard (`pnpm check:exports`)**: `knip` runs locally and in `.github/workflows/deploy-pages.yml` immediately after `pnpm typecheck` so dead alias exports fail verification automatically.
4. **Shared State/UI Contract Unions (`src/engine/types.ts`)**: Shared state/UI contract unions (`MobileTabId`, `SheetDetent`, etc.) belong in `src/engine/types.ts` from day one so `store/` and `engine/` never import upward from `components/`.

---

## 5. Experience Backfill Loop (3 Outputs per Ticket)

Every completed ticket must leave behind:
1. **Role `MEMORY.md` Entry**: One dated, high-signal operational lesson per affected bot (managed with `orca bot memory forget` when superseded).
2. **Field Report (`docs/factory/field-reports/NNNN-<slug>.md`)**: Written from [field-report.template.md](./schemas/field-report.template.md), capturing what worked, where handoffs or tools had friction, and concrete **Product Backfill Actions** (either updating open Issues `#3`–`#6` or filing a new `factory-backfill` GitHub issue).
3. **`ADR-0002` Runtime Event Trace (`docs/factory/traces/issue-<N>.jsonl`)**: Append-only JSONL log using `AgentRuntimeAdapter` event types (`task.assigned`, `tool.invoked`, `dossier.relayed`, `qa.completed`, `hitl.requested`, `output.archived`) so Neuet Agent Studio can visually replay its own **Software Factory** sprints on the 2.5D **Floorplan**.

---

## 6. Three-Stage Graduation Roadmap

- **Stage 1 — Orca Bot Host Runtime (Active Now, Issues #2–#4)**:
  5 `NAS` Orca Bots execute `docs/factory/` contracts over `orcad`, generating real **Dossiers**, **Field Reports**, and `ADR-0002` JSONL traces.
- **Stage 2 — Visual Self-Observation Bridge (Issue #5)**:
  `MockScenarioAdapter` loads `docs/factory/traces/issue-*.jsonl` so you can watch *Ara*, *Miro*, *Zoe*, *Kai*, and *Leo* physically walk the 2.5D Ligne Claire **Floorplan**, relay **Dossiers**, and raise `NEEDS YOU` **Approval Gates** from real historical sprints.
- **Stage 3 — Native Studio Agent Framework (Issue #6)**:
  `LiveSseAdapter` + our lightweight TypeScript multi-agent runner execute `docs/factory/bots/*/SOUL.md` and `docs/factory/schemas/*` natively inside Neuet Agent Studio with scoped **MCP Modules** and persistent SQLite **Approval Gate** checkpoints.

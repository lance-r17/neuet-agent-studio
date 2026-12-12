import { describe, expect, it, vi } from 'vitest';
import type {
  RuntimeCapabilities,
  RuntimeReplayListResponse,
  RuntimeReplayTimelineResponse,
  RuntimeTargetCapabilities,
} from '@nas/shared-contracts';
import { createWorkspaceStore } from '../createWorkspaceStore';

describe('Runtime Connection Store Integration', () => {
  it('makes 0 network calls on initial default load (liveEnabled: false) and preserves offline Demo', () => {
    const fetchSpy = vi.fn();
    const store = createWorkspaceStore({
      autoAnimate: false,
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });

    const st = store.getState();
    expect(st.liveEnabled).toBe(false);
    expect(st.runtimePhase).toBe('demo');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Standalone mock scenario runs cleanly with zero network requests
    store.actions.runScenarioPreset('launch_campaign');
    store.stepSimulation(0.25);
    expect(fetchSpy).not.toHaveBeenCalled();
    store.dispose();
  });

  it('connects SSE, loads historical replays without mutating live gate, handles dossier.relayed to:archive + safe provenance, read-only locks, and zero-storage pairing', async () => {
    const encoder = new TextEncoder();
    const origLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
    const localStorageSetSpy = vi.fn();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { setItem: localStorageSetSpy, getItem: () => null },
    });
    const caps: RuntimeCapabilities = {
      mode: 'orca_bots_interactive',
      canStartRuns: true,
      canResolveGates: true,
      supportsLiveStream: true,
      hasHistoricalReplays: true,
      targets: {
        supportsPairing: true,
        activeTargetId: 'local-host',
        activeTargetLabel: 'Local Host',
        items: [{ id: 'local-host', label: 'Local Host', kind: 'local', reachable: true }],
        pairingSchemeHint: 'orca://pair/...',
      },
    };
    const replays: RuntimeReplayListResponse = {
      replays: [
        {
          id: 'hist-archive-1',
          title: 'Archive Check Replay',
          sourceLabel: 'Live Host',
        },
      ],
    };
    const timeline: RuntimeReplayTimelineResponse = {
      replay: replays.replays[0],
      events: [
        {
          event: 'run.started',
          ts: '2026-12-12T00:00:01Z',
          eventId: 'h-1',
          runId: 'hist-run-1',
          from: 'ara',
          to: 'kai',
          title: 'Replay Start',
        },
        {
          event: 'dossier.relayed',
          ts: '2026-12-12T00:00:03Z',
          eventId: 'h-2',
          lifecycle: 'completed',
          runId: 'hist-run-1',
          from: 'kai',
          to: 'archive',
          role: 'builder',
          summary: 'Archived directly without walking agent-to-agent',
        },
      ],
    };

    const recordedRequests: Array<{ url: string; auth: string | null; body?: string }> = [];
    let currentCaps: RuntimeCapabilities = { ...caps };

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const bodyStr = typeof init?.body === 'string' ? init.body : undefined;
      recordedRequests.push({ url, auth: headers.get('Authorization'), body: bodyStr });

      if (url.endsWith('/api/runtime/capabilities')) {
        return new Response(JSON.stringify(currentCaps), { status: 200 });
      }
      if (url.includes('/api/runtime/events')) {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                `id: 1\nevent: runtime_event\ndata: ${JSON.stringify({
                  event: 'run.started',
                  ts: '2026-12-12T01:00:00Z',
                  eventId: 'live-start-1',
                  runId: 'live-run-1',
                  from: 'ara',
                  to: 'kai',
                  role: 'orchestrator',
                  title: 'Live Build Sprint',
                  provenance: {
                    sourceLabel: 'Live Engine',
                    externalUrl: 'javascript:alert(1)',
                    issueUrl: 'https://github.com/lance-r17/neuet-agent-studio/issues/38',
                  },
                })}\n\n` +
                  `id: 2\nevent: runtime_event\ndata: ${JSON.stringify({
                    event: 'dossier.relayed',
                    ts: '2026-12-12T01:00:05Z',
                    eventId: 'live-relay-1',
                    lifecycle: 'completed',
                    runId: 'live-run-1',
                    from: 'kai',
                    to: 'archive',
                    role: 'builder',
                    summary: 'Direct archive handoff',
                  })}\n\n` +
                  `id: 3\nevent: runtime_event\ndata: ${JSON.stringify({
                    event: 'hitl.requested',
                    ts: '2026-12-12T01:00:10Z',
                    eventId: 'live-gate-1',
                    lifecycle: 'started',
                    runId: 'live-run-1',
                    from: 'kai',
                    to: 'owner',
                    agentId: 'kai',
                    role: 'builder',
                    gateId: 'g-live-1',
                    gateKind: 'pre_publish',
                    title: 'Live Gate',
                    summary: 'Approve archive',
                    interactiveGate: true,
                    version: 'v1',
                  })}\n\n`,
              ),
            );
          },
        });
        return new Response(stream, { status: 200 });
      }
      if (url.endsWith('/api/runtime/replays')) {
        return new Response(JSON.stringify(replays), { status: 200 });
      }
      if (url.endsWith('/api/runtime/replays/hist-archive-1')) {
        return new Response(JSON.stringify(timeline), { status: 200 });
      }
      if (url.endsWith('/api/runtime/targets/pair')) {
        const updatedTargets: RuntimeTargetCapabilities = {
          supportsPairing: true,
          activeTargetId: 'paired-1',
          activeTargetLabel: 'Staging Box',
          items: [
            { id: 'local-host', label: 'Local Host', kind: 'local', reachable: true },
            { id: 'paired-1', label: 'Staging Box', kind: 'paired', reachable: true },
          ],
        };
        currentCaps = { ...currentCaps, targets: updatedTargets };
        return new Response(
          JSON.stringify({ ok: true, activeTargetId: 'paired-1', targets: updatedTargets }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const store = createWorkspaceStore({
      autoAnimate: false,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    // Auth token lives strictly in closure (only boolean hasRuntimeAuthToken exposed)
    store.actions.applyRuntimeAuthToken('secret-session-token');
    expect(store.getState().hasRuntimeAuthToken).toBe(true);
    expect(JSON.stringify(store.getState())).not.toContain('secret-session-token');

    store.actions.setLiveEnabled(true);
    await new Promise((r) => setTimeout(r, 80));

    const connected = store.getState();
    expect(connected.runtimePhase).toBe('connected');
    expect(connected.liveReplayDescriptors).toHaveLength(1);
    expect(connected.pendingApprovalGate?.gateId).toBe('g-live-1');
    expect(connected.pendingApprovalGate?.version).toBe('v1');

    // Verify safe provenance normalized & bad javascript: dropped
    const startEntry = connected.threadEntries.find((e) => e.eventId === 'live-start-1');
    expect(startEntry?.provenance).toEqual({
      sourceLabel: 'Live Engine',
      issueUrl: 'https://github.com/lance-r17/neuet-agent-studio/issues/38',
    });

    // Verify dossier.relayed to: 'archive' marks delivered=true without fabricating output.archived
    const archiveRelayEntry = connected.threadEntries.find((e) => e.eventId === 'live-relay-1');
    expect(archiveRelayEntry?.delivered).toBe(true);
    expect(connected.archivedOutputs.some((o) => o.sourceRunId === 'live-run-1')).toBe(false);

    // Selecting live replay loads into namespaced recorded thread without clearing live gate
    const threadId = await store.actions.loadLiveReplay('hist-archive-1');
    expect(threadId).toBe('live_replay:local-host:hist-archive-1');
    expect(store.getState().pendingApprovalGate?.gateId).toBe('g-live-1');
    expect(store.getState().threadsById[threadId!]?.origin).toBe('recorded');
    expect(store.getState().threadsById[threadId!]?.entries.find((e) => e.eventId === 'h-2')?.delivered).toBe(true);

    // Pair target with write-only URI: never serialized into store or localStorage
    await store.actions.pairRuntimeTarget({
      pairingUri: 'orca://pair/sensitive-one-time-secret',
      alias: 'Staging Box',
    });
    expect(store.getState().runtimeCapabilities.targets?.activeTargetId).toBe('paired-1');
    expect(JSON.stringify(store.getState())).not.toContain('sensitive-one-time-secret');
    expect(localStorageSetSpy).not.toHaveBeenCalled();

    // Toggling OFF clears auth token and returns to clean Demo mode without network calls
    store.actions.setLiveEnabled(false);
    expect(store.getState().liveEnabled).toBe(false);
    expect(store.getState().runtimePhase).toBe('demo');
    expect(store.getState().hasRuntimeAuthToken).toBe(false);

    if (origLocalStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: origLocalStorage,
      });
    }
    store.dispose();
  });

  it('preserves callback epoch & fails closed across pair/select/remove target mutations and reconnect recovery', async () => {
    const encoder = new TextEncoder();
    let targets: RuntimeTargetCapabilities = {
      supportsPairing: true,
      activeTargetId: 'local-host',
      activeTargetLabel: 'Local Host',
      items: [
        { id: 'local-host', label: 'Local Host', kind: 'local', reachable: true },
        { id: 'paired-init', label: 'Initial Peer', kind: 'paired', reachable: true },
      ],
    };
    const buildCaps = (): RuntimeCapabilities => ({
      mode: 'orca_bots_interactive',
      canStartRuns: true,
      canResolveGates: true,
      supportsLiveStream: true,
      hasHistoricalReplays: false,
      targets,
    });

    let failSelect = false;
    let streamBehavior: 'open' | 'drop_permanently' = 'open';
    const openControllers: Array<ReadableStreamDefaultController<Uint8Array>> = [];
    const mutationRequests: string[] = [];

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/runtime/capabilities')) {
        return new Response(JSON.stringify(buildCaps()), { status: 200 });
      }
      if (url.includes('/api/runtime/events')) {
        if (streamBehavior === 'drop_permanently') {
          return new Response(
            JSON.stringify({
              error: {
                code: 'EXPIRED_CURSOR',
                message: 'Stream session dropped.',
                recoveryHint: 'Retry runtime connection.',
                resyncRequired: true,
              },
            }),
            { status: 410 },
          );
        }
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            openControllers.push(controller);
            controller.enqueue(encoder.encode(': heartbeat\n\n'));
          },
        });
        return new Response(stream, { status: 200 });
      }
      if (url.endsWith('/api/runtime/targets/select')) {
        if (failSelect) {
          return new Response(
            JSON.stringify({ error: { code: 'INTERNAL', message: 'Target switch HTTP 500' } }),
            { status: 500 },
          );
        }
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { targetId: string };
        const found = targets.items.find((i) => i.id === parsed.targetId)!;
        targets = {
          ...targets,
          activeTargetId: found.id,
          activeTargetLabel: found.label,
        };
        return new Response(
          JSON.stringify({ ok: true, activeTargetId: found.id, targets }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/runtime/targets/pair')) {
        targets = {
          ...targets,
          activeTargetId: 'paired-2',
          activeTargetLabel: 'Second Peer',
          items: [
            ...targets.items,
            { id: 'paired-2', label: 'Second Peer', kind: 'paired', reachable: true },
          ],
        };
        return new Response(
          JSON.stringify({ ok: true, activeTargetId: 'paired-2', targets }),
          { status: 200 },
        );
      }
      if (url.includes('/api/runtime/targets/') && init?.method === 'DELETE') {
        const targetId = decodeURIComponent(url.split('/').pop()!);
        targets = {
          ...targets,
          items: targets.items.filter((i) => i.id !== targetId),
          activeTargetId: 'local-host',
          activeTargetLabel: 'Local Host',
        };
        return new Response(
          JSON.stringify({ ok: true, activeTargetId: 'local-host', targets }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/runtime/runs') || url.includes('/resolve')) {
        mutationRequests.push(url);
        return new Response(JSON.stringify({ accepted: true, runId: 'r-x' }), { status: 202 });
      }
      return new Response('{}', { status: 404 });
    });

    const store = createWorkspaceStore({
      autoAnimate: false,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    store.actions.setLiveEnabled(true);
    await new Promise((r) => setTimeout(r, 40));
    expect(store.getState().runtimePhase).toBe('connected');

    // 1. selectRuntimeTarget -> SSE fails terminally -> callback epoch STILL fires and fails closed!
    streamBehavior = 'drop_permanently';
    await store.actions.selectRuntimeTarget('paired-init');
    await new Promise((r) => setTimeout(r, 40));
    expect(store.getState().runtimePhase).toBe('error');
    expect(store.getState().runtimeCapabilities.canStartRuns).toBe(false);
    expect(store.getState().runtimeCapabilities.canResolveGates).toBe(false);

    // 2. Retry recovers cleanly, then pairRuntimeTarget -> SSE fails -> also fails closed!
    streamBehavior = 'open';
    await store.actions.retryRuntimeConnection();
    await new Promise((r) => setTimeout(r, 40));
    expect(store.getState().runtimePhase).toBe('connected');

    streamBehavior = 'drop_permanently';
    await store.actions.pairRuntimeTarget({ pairingUri: 'orca://pair/epoch-2', alias: 'Second Peer' });
    await new Promise((r) => setTimeout(r, 40));
    expect(store.getState().runtimePhase).toBe('error');
    expect(store.getState().runtimeCapabilities.canResolveGates).toBe(false);

    // 3. Retry recovers cleanly, then removeRuntimeTarget -> SSE fails -> also fails closed!
    streamBehavior = 'open';
    await store.actions.retryRuntimeConnection();
    await new Promise((r) => setTimeout(r, 40));
    expect(store.getState().runtimePhase).toBe('connected');

    streamBehavior = 'drop_permanently';
    await store.actions.removeRuntimeTarget('paired-2');
    await new Promise((r) => setTimeout(r, 40));
    expect(store.getState().runtimePhase).toBe('error');
    expect(store.getState().runtimeCapabilities.canStartRuns).toBe(false);
    expect(store.getState().runtimeCapabilities.canResolveGates).toBe(false);

    // All store mutations remain locked fail-closed (0 network mutation calls) while in error phase
    store.actions.setCommandPrompt('Attempt run while disconnected');
    store.actions.submitCommandPrompt();
    store.actions.approvePendingGate();
    store.actions.requestApprovalRevisions('Try revise offline');
    store.actions.requestOutputRevisions('output_8', 'Try revise output offline');
    expect(mutationRequests).toEqual([]);

    // 4. HTTP error on selectRuntimeTarget fails closed instead of leaving stale connected capabilities
    streamBehavior = 'open';
    await store.actions.retryRuntimeConnection();
    await new Promise((r) => setTimeout(r, 40));
    expect(store.getState().runtimePhase).toBe('connected');

    failSelect = true;
    await store.actions.selectRuntimeTarget('paired-init');
    expect(store.getState().runtimePhase).toBe('error');
    expect(store.getState().runtimeCapabilities.canStartRuns).toBe(false);
    expect(store.getState().runtimeCapabilities.canResolveGates).toBe(false);
    expect(store.getState().runtimeError).toContain('Target switch HTTP 500');

    failSelect = false;
    await store.actions.retryRuntimeConnection();
    await new Promise((r) => setTimeout(r, 40));
    expect(store.getState().runtimePhase).toBe('connected');
    expect(store.getState().runtimeCapabilities.canStartRuns).toBe(true);

    for (const c of openControllers) {
      try {
        c.close();
      } catch {
        // Ignore
      }
    }
    store.dispose();
  });

  it('clears pendingApprovalGate on target switch, blocks cross-target resolves, and restores target Gate via catch-up SSE', async () => {
    const encoder = new TextEncoder();
    let activeTargetId = 'local-host';
    const items = [
      { id: 'local-host', label: 'Local Host', kind: 'local' as const, reachable: true },
      { id: 'paired-1', label: 'Paired Box', kind: 'paired' as const, reachable: true },
    ];
    let resolvedCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    let gateResolved = false;

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/runtime/capabilities')) {
        return new Response(
          JSON.stringify({
            mode: 'orca_bots_interactive',
            canStartRuns: true,
            canResolveGates: true,
            supportsLiveStream: true,
            hasHistoricalReplays: false,
            targets: {
              supportsPairing: true,
              activeTargetId,
              activeTargetLabel: items.find((i) => i.id === activeTargetId)!.label,
              items,
            },
          } satisfies RuntimeCapabilities),
          { status: 200 },
        );
      }
      if (url.includes('/api/runtime/events')) {
        const parsedUrl = new URL(url);
        const target = parsedUrl.searchParams.get('targetId') ?? activeTargetId;
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            if (target === 'local-host' && !gateResolved) {
              controller.enqueue(
                encoder.encode(
                  `id: 1\nevent: runtime_event\ndata: ${JSON.stringify({
                    event: 'run.started',
                    ts: '2026-12-12T01:00:00Z',
                    eventId: 'local-start-1',
                    runId: 'run-local-1',
                    from: 'ara',
                    to: 'kai',
                    role: 'orchestrator',
                    title: 'Local Run 1',
                  })}\n\n` +
                    `id: 2\nevent: runtime_event\ndata: ${JSON.stringify({
                      event: 'hitl.requested',
                      ts: '2026-12-12T01:00:05Z',
                      eventId: 'local-gate-ev-1',
                      lifecycle: 'started',
                      runId: 'run-local-1',
                      from: 'kai',
                      to: 'owner',
                      agentId: 'kai',
                      role: 'builder',
                      gateId: 'g-local-1',
                      gateKind: 'pre_publish',
                      title: 'Local Host Gate',
                      summary: 'Requires approval on local-host only',
                      interactiveGate: true,
                      version: 'v1',
                    })}\n\n`,
                ),
              );
            } else {
              controller.enqueue(encoder.encode(': heartbeat\n\n'));
            }
          },
        });
        return new Response(stream, { status: 200 });
      }
      if (url.endsWith('/api/runtime/targets/select')) {
        const req = JSON.parse(String(init?.body ?? '{}')) as { targetId: string };
        activeTargetId = req.targetId;
        return new Response(
          JSON.stringify({
            ok: true,
            activeTargetId,
            targets: {
              supportsPairing: true,
              activeTargetId,
              activeTargetLabel: items.find((i) => i.id === activeTargetId)!.label,
              items,
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/runtime/gates/') && url.endsWith('/resolve')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        resolvedCalls.push({ url, body });
        gateResolved = true;
        return new Response(JSON.stringify({ accepted: true, gateId: 'g-local-1', runId: 'run-local-1' }), {
          status: 202,
        });
      }
      return new Response('{}', { status: 404 });
    });

    const store = createWorkspaceStore({
      autoAnimate: false,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    store.actions.setLiveEnabled(true);
    await new Promise((r) => setTimeout(r, 60));

    expect(store.getState().pendingApprovalGate).toMatchObject({
      gateId: 'g-local-1',
      runId: 'run-local-1',
      targetId: 'local-host',
    });

    // Switch to paired-1 -> local-host Approval Gate MUST clear cleanly & never resolve cross-target
    await store.actions.selectRuntimeTarget('paired-1');
    await new Promise((r) => setTimeout(r, 60));
    expect(store.getState().runtimePhase).toBe('connected');
    expect(store.getState().runtimeCapabilities.targets?.activeTargetId).toBe('paired-1');
    expect(store.getState().pendingApprovalGate).toBeNull();
    expect(store.getState().workflowRunStatus).toBe('idle');

    store.actions.approvePendingGate();
    expect(resolvedCalls).toHaveLength(0);

    // Switch back to local-host -> unresolved Gate is re-hydrated via catch-up SSE & resolves with exact scope
    await store.actions.selectRuntimeTarget('local-host');
    await new Promise((r) => setTimeout(r, 60));
    expect(store.getState().pendingApprovalGate).toMatchObject({
      gateId: 'g-local-1',
      runId: 'run-local-1',
      targetId: 'local-host',
    });

    store.actions.approvePendingGate();
    await new Promise((r) => setTimeout(r, 40));
    expect(resolvedCalls).toHaveLength(1);
    expect(resolvedCalls[0].body).toMatchObject({
      decision: 'approved',
      expectedVersion: 'v1',
      runId: 'run-local-1',
      targetId: 'local-host',
    });
    store.dispose();
  });
});

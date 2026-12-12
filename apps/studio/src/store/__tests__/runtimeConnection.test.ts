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
});

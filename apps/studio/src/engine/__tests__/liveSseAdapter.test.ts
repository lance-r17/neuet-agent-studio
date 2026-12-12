import { describe, expect, it, vi } from 'vitest';
import type { RuntimeCapabilities, RuntimeEvent } from '@nas/shared-contracts';
import { LiveRuntimeMutationError, LiveSseAdapter, type LiveConnectionPhase } from '../liveSseAdapter';
import { parseHarnessParams } from '../urlHarness';

function createSseStreamResponse(chunks: string[], keepOpen = false): Response {
  const encoder = new TextEncoder();
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;
      for (const ch of chunks) {
        controller.enqueue(encoder.encode(ch));
      }
      if (!keepOpen) {
        controller.close();
      }
    },
    cancel() {
      controllerRef = null;
    },
  });
  void controllerRef;
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('LiveSseAdapter & URL harness live opt-in', () => {
  it('keeps ?runtimeUrl inert without ?live=1 and rejects unsafe runtime origins', () => {
    const urlOnly = parseHarnessParams('?runtimeUrl=http://127.0.0.1:4174/');
    expect(urlOnly).toEqual({ runtimeUrl: 'http://127.0.0.1:4174' });
    expect(urlOnly.live).toBeUndefined();

    const unsafe = parseHarnessParams('?live=1&runtimeUrl=http://remote.example.ts.net:4174');
    expect(unsafe).toEqual({ live: true });

    const validHttps = parseHarnessParams('?live=1&runtimeUrl=https://studio.example.ts.net:8443/');
    expect(validHttps).toEqual({ live: true, runtimeUrl: 'https://studio.example.ts.net:8443' });
  });

  it('streams SSE events, preserves started+completed pairs with same eventId, dedupes replays, and ignores heartbeats', async () => {
    const caps: RuntimeCapabilities = {
      mode: 'orca_bots_interactive',
      canStartRuns: true,
      canResolveGates: true,
      supportsLiveStream: true,
      hasHistoricalReplays: true,
      targets: {
        supportsPairing: false,
        activeTargetId: 'local-host',
        activeTargetLabel: 'Local Host',
        items: [{ id: 'local-host', label: 'Local Host', kind: 'local', reachable: true }],
      },
    };

    const bigCursorA = '9007199254740993';
    const bigCursorB = '9007199254740994';
    const bigCursorC = '9007199254740995';

    const sseHeadersSeen: Array<string | null> = [];
    let eventRequestCount = 0;

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/runtime/capabilities')) {
        return new Response(JSON.stringify(caps), { status: 200 });
      }
      if (url.includes('/api/runtime/events')) {
        eventRequestCount += 1;
        const headers = new Headers(init?.headers);
        sseHeadersSeen.push(headers.get('Last-Event-ID'));
        if (eventRequestCount === 1) {
          return createSseStreamResponse(
            [
              `: heartbeat\n\n`,
              `id: ${bigCursorA}\nevent: runtime_event\ndata: ${JSON.stringify({
                event: 'task.assigned',
                ts: '2026-12-12T00:00:01Z',
                eventId: 'ev-pair-1',
                lifecycle: 'started',
                runId: 'run-1',
                from: 'ara',
                to: 'kai',
              })}\n\n`,
              `: heartbeat\n\n`,
              `id: ${bigCursorB}\nevent: runtime_event\ndata: ${JSON.stringify({
                event: 'task.assigned',
                ts: '2026-12-12T00:00:05Z',
                eventId: 'ev-pair-1',
                lifecycle: 'completed',
                runId: 'run-1',
                from: 'ara',
                to: 'kai',
              })}\n\n`,
              // Event without eventId relies on cursor-only dedupe
              `id: ${bigCursorC}\nevent: runtime_event\ndata: ${JSON.stringify({
                event: 'tool.invoked',
                ts: '2026-12-12T00:00:06Z',
                runId: 'run-1',
                from: 'kai',
                mcp: 'mcp_sandbox',
              })}\n\n`,
            ],
            false,
          );
        }
        return createSseStreamResponse(
          [
            // Replayed cursor should be ignored without duplicating
            `id: ${bigCursorB}\nevent: runtime_event\ndata: ${JSON.stringify({
              event: 'task.assigned',
              ts: '2026-12-12T00:00:05Z',
              eventId: 'ev-pair-1',
              lifecycle: 'completed',
              runId: 'run-1',
              from: 'ara',
              to: 'kai',
            })}\n\n`,
            `: heartbeat\n\n`,
          ],
          true,
        );
      }
      return new Response('{}', { status: 404 });
    });

    const phases: LiveConnectionPhase[] = [];
    const received: RuntimeEvent[] = [];
    const adapter = new LiveSseAdapter({
      baseUrl: 'http://127.0.0.1:4174',
      getAuthToken: () => 'bearer-123',
      onPhaseChange: (p) => phases.push(p),
      fetchImpl: mockFetch as unknown as typeof fetch,
      reconnectBaseDelayMs: 25,
    });

    const unsub = adapter.subscribe((ev) => received.push(ev));
    await adapter.connect();

    await new Promise((r) => setTimeout(r, 120));
    unsub();
    adapter.dispose();

    expect(received).toHaveLength(3);
    expect(received[0].lifecycle).toBe('started');
    expect(received[1].lifecycle).toBe('completed');
    expect(received[2].event).toBe('tool.invoked');
    expect(adapter.getLastCursor('local-host')).toBe(bigCursorC);
    expect(sseHeadersSeen[0]).toBeNull();
    expect(sseHeadersSeen[1]).toBe(bigCursorC);
    expect(phases).toContain('connected');
    expect(phases).toContain('reconnecting');
  });

  it('fails closed on EXPIRED_CURSOR without silently skipping, blocks read-only mutations, and propagates 409 conflict', async () => {
    const readOnlyCaps: RuntimeCapabilities = {
      mode: 'orca_bots_readonly',
      canStartRuns: false,
      canResolveGates: false,
      supportsLiveStream: true,
      hasHistoricalReplays: false,
      readOnlyReason: 'Host telemetry mirror only.',
    };
    const interactiveCaps: RuntimeCapabilities = {
      mode: 'orca_bots_interactive',
      canStartRuns: true,
      canResolveGates: true,
      supportsLiveStream: true,
      hasHistoricalReplays: false,
    };

    let currentCaps = readOnlyCaps;
    const errors: Array<{ phase: LiveConnectionPhase; msg?: string | null }> = [];

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/runtime/capabilities')) {
        return new Response(JSON.stringify(currentCaps), { status: 200 });
      }
      if (url.includes('/api/runtime/events')) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'EXPIRED_CURSOR',
              message: 'Cursor expired.',
              recoveryHint: 'Reload replay history.',
              resyncRequired: true,
            },
          }),
          { status: 410 },
        );
      }
      if (url.includes('/api/runtime/gates/g1/resolve')) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'CONFLICT',
              message: 'Gate version mismatch.',
              recoveryHint: 'Reload gate state.',
              currentVersion: 'v2',
            },
          }),
          { status: 409 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const adapter = new LiveSseAdapter({
      baseUrl: 'http://127.0.0.1:4174',
      getAuthToken: () => null,
      onPhaseChange: (phase, msg) => errors.push({ phase, msg }),
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await adapter.connect();
    expect(errors[errors.length - 1]).toMatchObject({
      phase: 'error',
      msg: expect.stringContaining('Cursor expired'),
    });

    // Client-side capability lock throws before network call
    await expect(adapter.startRun({ prompt: 'Try in read-only' })).rejects.toMatchObject({
      status: 403,
      code: 'CAPABILITY_DENIED',
    });
    expect(await adapter.listReplays()).toEqual([]);

    // Switch to interactive caps to test 409 Conflict with zero auto-retry
    currentCaps = interactiveCaps;
    await adapter.fetchCapabilities();
    const resolveCallsBefore = mockFetch.mock.calls.filter((c) =>
      String(c[0]).includes('/resolve'),
    ).length;

    let caught: unknown;
    try {
      await adapter.resolveApprovalGate({
        gateId: 'g1',
        decision: 'revisions_requested',
        feedback: 'Need clearer notes',
        expectedVersion: 'v1',
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(LiveRuntimeMutationError);
    expect((caught as LiveRuntimeMutationError).status).toBe(409);
    expect((caught as LiveRuntimeMutationError).currentVersion).toBe('v2');
    const resolveCallsAfter = mockFetch.mock.calls.filter((c) =>
      String(c[0]).includes('/resolve'),
    ).length;
    expect(resolveCallsAfter - resolveCallsBefore).toBe(1);
    adapter.dispose();
  });

  it('resets capabilities to fail-closed when SSE reconnect attempts exhaust', async () => {
    const caps: RuntimeCapabilities = {
      mode: 'orca_bots_interactive',
      canStartRuns: true,
      canResolveGates: true,
      supportsLiveStream: true,
      hasHistoricalReplays: true,
      targets: {
        supportsPairing: false,
        activeTargetId: 'local-host',
        activeTargetLabel: 'Local Host',
        items: [{ id: 'local-host', label: 'Local Host', kind: 'local', reachable: true }],
      },
    };
    let sseAttempt = 0;
    const phases: LiveConnectionPhase[] = [];
    const capHistory: RuntimeCapabilities[] = [];

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/runtime/capabilities')) {
        return new Response(JSON.stringify(caps), { status: 200 });
      }
      if (url.includes('/api/runtime/events')) {
        sseAttempt += 1;
        if (sseAttempt === 1) {
          return createSseStreamResponse([': heartbeat\n\n'], false);
        }
        return new Response(JSON.stringify({ error: { code: 'INTERNAL', message: 'Stream down' } }), {
          status: 500,
        });
      }
      return new Response('{}', { status: 404 });
    });

    const adapter = new LiveSseAdapter({
      baseUrl: 'http://127.0.0.1:4174',
      getAuthToken: () => null,
      onPhaseChange: (p) => phases.push(p),
      onCapabilitiesChange: (c) => capHistory.push(c),
      fetchImpl: mockFetch as unknown as typeof fetch,
      reconnectBaseDelayMs: 20,
      maxReconnectAttempts: 1,
    });

    await adapter.connect();
    await new Promise((r) => setTimeout(r, 120));

    expect(phases[phases.length - 1]).toBe('error');
    expect(adapter.getCapabilities().canStartRuns).toBe(false);
    expect(adapter.getCapabilities().canResolveGates).toBe(false);
    expect(capHistory[capHistory.length - 1]?.canResolveGates).toBe(false);
    adapter.dispose();
  });

  it('validates 202 mutation responses at runtime and throws 500 INTERNAL on malformed JSON or invalid shape', async () => {
    const caps: RuntimeCapabilities = {
      mode: 'orca_bots_interactive',
      canStartRuns: true,
      canResolveGates: true,
      supportsLiveStream: true,
      hasHistoricalReplays: false,
    };

    let runResponseFactory: () => Response = () =>
      new Response(JSON.stringify({ accepted: true, runId: 'run-202', correlationId: 'corr-1' }), { status: 202 });
    let gateResponseFactory: () => Response = () =>
      new Response(JSON.stringify({ accepted: true, gateId: 'g-1', runId: 'run-202' }), { status: 202 });

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/runtime/capabilities')) {
        return new Response(JSON.stringify(caps), { status: 200 });
      }
      if (url.endsWith('/api/runtime/runs')) {
        return runResponseFactory();
      }
      if (url.includes('/api/runtime/gates/')) {
        return gateResponseFactory();
      }
      return new Response('{}', { status: 404 });
    });

    const adapter = new LiveSseAdapter({
      baseUrl: 'http://127.0.0.1:4174',
      getAuthToken: () => null,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    await adapter.fetchCapabilities();

    await expect(adapter.startRun({ prompt: 'Run valid' })).resolves.toEqual({
      accepted: true,
      runId: 'run-202',
      correlationId: 'corr-1',
    });
    await expect(
      adapter.resolveApprovalGate({ gateId: 'g-1', decision: 'approved', expectedVersion: 'v1' }),
    ).resolves.toEqual({ accepted: true, gateId: 'g-1', runId: 'run-202' });

    runResponseFactory = () => new Response('{not-json', { status: 202 });
    await expect(adapter.startRun({ prompt: 'Malformed JSON' })).rejects.toMatchObject({
      name: 'LiveRuntimeMutationError',
      status: 500,
      code: 'INTERNAL',
    });

    gateResponseFactory = () => new Response(JSON.stringify({ accepted: false }), { status: 202 });
    await expect(
      adapter.resolveApprovalGate({ gateId: 'g-1', decision: 'approved', expectedVersion: 'v1' }),
    ).rejects.toMatchObject({
      name: 'LiveRuntimeMutationError',
      status: 500,
      code: 'INTERNAL',
    });

    adapter.dispose();
  });
});

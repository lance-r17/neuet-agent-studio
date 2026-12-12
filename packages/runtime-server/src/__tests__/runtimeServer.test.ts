import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  RuntimeCapabilities,
  RuntimeErrorEnvelope,
  RuntimeReplayListResponse,
  RuntimeReplayTimelineResponse,
  TargetMutationResponse,
} from '@nas/shared-contracts';
import {
  assertBindSecurity,
  createFixtureRuntimeProvider,
  createRuntimeServer,
  isLoopbackHost,
  type RuntimeServerHandle,
} from '../index.js';

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop()!;
    await fn();
  }
});

async function startTestServer(
  opts: Parameters<typeof createRuntimeServer>[0],
): Promise<{ handle: RuntimeServerHandle; url: string }> {
  const handle = createRuntimeServer({
    port: 0,
    heartbeatIntervalMs: 60,
    ...opts,
  });
  const info = await handle.start();
  cleanups.push(() => handle.stop());
  return { handle, url: info.url };
}

function readSseUntil(
  url: string,
  opts: {
    headers?: Record<string, string>;
    until: (chunks: string) => boolean;
    timeoutMs?: number;
  },
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let body = '';
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        req.destroy();
        reject(new Error(`Timed out reading SSE. Received:\n${body}`));
      }
    }, opts.timeoutMs ?? 2500);

    const req = http.request(url, { method: 'GET', headers: opts.headers }, (res) => {
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        body += chunk;
        if (!settled && opts.until(body)) {
          settled = true;
          clearTimeout(timer);
          req.destroy();
          resolve({ status: res.statusCode ?? 0, body });
        }
      });
      res.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
    });
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
    req.end();
  });
}

describe('@nas/runtime-server security, SSE, replay & pairing contracts', () => {
  it('enforces loopback bind safety and requires NAS_RUNTIME_AUTH_TOKEN for non-loopback', () => {
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('::1')).toBe(true);
    expect(isLoopbackHost('0.0.0.0')).toBe(false);
    expect(isLoopbackHost('10.0.0.42')).toBe(false);

    expect(() => assertBindSecurity({ host: '0.0.0.0' })).toThrow(/NAS_RUNTIME_AUTH_TOKEN/);
    expect(() => assertBindSecurity({ host: '0.0.0.0', authToken: 'secret-token' })).not.toThrow();

    const provider = createFixtureRuntimeProvider({ preset: 'interactive' });
    cleanups.push(() => provider.dispose?.());
    expect(() => createRuntimeServer({ provider, host: '0.0.0.0' })).toThrow(
      /NAS_RUNTIME_AUTH_TOKEN/,
    );
  });

  it('rejects unapproved Origin/Host before provider access and checks Bearer auth on every route', async () => {
    const provider = createFixtureRuntimeProvider({ preset: 'pairing' });
    const spyCaps = vi.spyOn(provider, 'getCapabilities');
    cleanups.push(() => provider.dispose?.());

    const { url } = await startTestServer({
      provider,
      authToken: 'top-secret-token',
      allowedOrigins: ['http://localhost:5173'],
    });

    // 1. Disallowed Origin rejected with 403 BEFORE auth or provider call
    const badOriginRes = await fetch(`${url}/api/runtime/capabilities`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    expect(badOriginRes.status).toBe(403);
    expect(spyCaps).not.toHaveBeenCalled();

    // 2. OPTIONS preflight succeeds with exact echoed Origin and zero provider calls
    const preflightRes = await fetch(`${url}/api/runtime/capabilities`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173' },
    });
    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(spyCaps).not.toHaveBeenCalled();

    // 3. Missing Bearer auth rejected with 401 across data, replay, SSE, and mutations
    const routes: Array<{ path: string; method?: string; body?: string }> = [
      { path: '/api/runtime/capabilities' },
      { path: '/api/runtime/events' },
      { path: '/api/runtime/replays' },
      { path: '/api/runtime/replays/fixture-sprint-41' },
      { path: '/api/runtime/runs', method: 'POST', body: JSON.stringify({ prompt: 'test' }) },
      {
        path: '/api/runtime/gates/g1/resolve',
        method: 'POST',
        body: JSON.stringify({ decision: 'approved', expectedVersion: 'v1' }),
      },
      {
        path: '/api/runtime/targets/pair',
        method: 'POST',
        body: JSON.stringify({ pairingUri: 'orca://pair/abc' }),
      },
      {
        path: '/api/runtime/targets/select',
        method: 'POST',
        body: JSON.stringify({ targetId: 'local-host' }),
      },
      { path: '/api/runtime/targets/paired-1', method: 'DELETE' },
    ];
    for (const r of routes) {
      const unauth = await fetch(`${url}${r.path}`, {
        method: r.method ?? 'GET',
        headers: {
          Origin: 'http://localhost:5173',
          ...(r.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: r.body,
      });
      expect(unauth.status, `${r.method ?? 'GET'} ${r.path}`).toBe(401);
    }

    // 4. Valid Bearer token returns exact 4 boolean capability flags
    const okRes = await fetch(`${url}/api/runtime/capabilities`, {
      headers: {
        Origin: 'http://localhost:5173',
        Authorization: 'Bearer top-secret-token',
      },
    });
    expect(okRes.status).toBe(200);
    const caps = (await okRes.json()) as RuntimeCapabilities;
    expect(caps).toMatchObject({
      mode: 'orca_bots_interactive',
      canStartRuns: true,
      canResolveGates: true,
      supportsLiveStream: true,
      hasHistoricalReplays: true,
    });
  });

  it('streams monotonic cursors + heartbeats, honors Last-Event-ID, and fails closed on expired cursors', async () => {
    const provider = createFixtureRuntimeProvider({
      preset: 'interactive',
      maxBufferSize: 3,
      seedEvents: [
        { event: 'run.started', ts: '2026-12-12T00:00:01Z', runId: 'r1', from: 'ara' },
        { event: 'task.assigned', ts: '2026-12-12T00:00:02Z', runId: 'r1', from: 'ara', to: 'kai' },
      ],
    });
    cleanups.push(() => provider.dispose?.());

    const { url } = await startTestServer({ provider, heartbeatIntervalMs: 50 });

    // Catch-up from Last-Event-ID: 1 delivers only cursor 2 plus heartbeat comment without advancing cursor
    const sse1 = await readSseUntil(`${url}/api/runtime/events`, {
      headers: { 'Last-Event-ID': '1' },
      until: (text) => text.includes('id: 2') && text.includes(': heartbeat'),
    });
    expect(sse1.status).toBe(200);
    expect(sse1.body).not.toContain('id: 1\n');
    expect(sse1.body).toContain('id: 2\nevent: runtime_event\n');
    expect(sse1.body).toContain(': heartbeat');

    // Push 3 more events so cursor 1 & 2 get evicted from maxBufferSize: 3 ring buffer (only 3, 4, 5 retained)
    provider.pushEvent({ event: 'qa.completed', ts: '2026-12-12T00:00:03Z', runId: 'r1', from: 'leo', verdict: 'PASS' });
    provider.pushEvent({ event: 'dossier.relayed', ts: '2026-12-12T00:00:04Z', runId: 'r1', from: 'kai', to: 'archive' });
    provider.pushEvent({ event: 'output.archived', ts: '2026-12-12T00:00:05Z', runId: 'r1', from: 'ara', to: 'archive' });

    // Expired cursor 1 returns typed 410 EXPIRED_CURSOR JSON before headers
    const expiredRes = await fetch(`${url}/api/runtime/events`, {
      headers: { 'Last-Event-ID': '1' },
    });
    expect(expiredRes.status).toBe(410);
    const expiredBody = (await expiredRes.json()) as RuntimeErrorEnvelope;
    expect(expiredBody.error.code).toBe('EXPIRED_CURSOR');
    expect(expiredBody.error.resyncRequired).toBe(true);

    // Invalid future cursor 999 returns 409 INVALID_CURSOR
    const invalidRes = await fetch(`${url}/api/runtime/events`, {
      headers: { 'Last-Event-ID': '999' },
    });
    expect(invalidRes.status).toBe(409);
    const invalidBody = (await invalidRes.json()) as RuntimeErrorEnvelope;
    expect(invalidBody.error.code).toBe('INVALID_CURSOR');
  });

  it('distinguishes replay capabilities and enforces 202/403/409/422 and zero-echo pairingUri', async () => {
    const readOnlyProvider = createFixtureRuntimeProvider({
      preset: 'readonly',
      hasHistoricalReplays: false,
    });
    cleanups.push(() => readOnlyProvider.dispose?.());
    const roServer = await startTestServer({ provider: readOnlyProvider });

    expect((await fetch(`${roServer.url}/api/runtime/replays`)).status).toBe(403);
    expect(
      (
        await fetch(`${roServer.url}/api/runtime/runs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: 'Try start' }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await fetch(`${roServer.url}/api/runtime/gates/g1/resolve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ decision: 'approved', expectedVersion: 'v1' }),
        })
      ).status,
    ).toBe(403);

    const pairingProvider = createFixtureRuntimeProvider({ preset: 'pairing' });
    cleanups.push(() => pairingProvider.dispose?.());
    const pairServer = await startTestServer({ provider: pairingProvider });

    const listRes = (await (
      await fetch(`${pairServer.url}/api/runtime/replays`)
    ).json()) as RuntimeReplayListResponse;
    expect(listRes.replays.length).toBeGreaterThanOrEqual(2);

    const tlRes = (await (
      await fetch(`${pairServer.url}/api/runtime/replays/fixture-sprint-41`)
    ).json()) as RuntimeReplayTimelineResponse;
    expect(tlRes.events.length).toBeGreaterThanOrEqual(4);
    expect((await fetch(`${pairServer.url}/api/runtime/replays/nonexistent`)).status).toBe(404);

    // Start live run -> 202 -> wait briefly -> resolve with wrong expectedVersion -> 409 -> right expectedVersion -> 202
    const startRes = await fetch(`${pairServer.url}/api/runtime/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Verify stage 2b' }),
    });
    expect(startRes.status).toBe(202);

    const conflictRes = await fetch(`${pairServer.url}/api/runtime/gates/live-gate-1/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approved', expectedVersion: 'stale-v0' }),
    });
    expect(conflictRes.status).toBe(409);
    const conflictJson = (await conflictRes.json()) as RuntimeErrorEnvelope;
    expect(conflictJson.error.code).toBe('CONFLICT');
    expect(conflictJson.error.currentVersion).toBe('v1');

    const badSemantic = await fetch(`${pairServer.url}/api/runtime/gates/live-gate-1/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'revisions_requested', expectedVersion: 'v1', feedback: '' }),
    });
    expect(badSemantic.status).toBe(422);

    const resolvedRes = await fetch(`${pairServer.url}/api/runtime/gates/live-gate-1/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approved', expectedVersion: 'v1' }),
    });
    expect(resolvedRes.status).toBe(202);

    // Pair target with write-only secret URI: never echoed in response or capabilities
    const secretUri = 'orca://pair/very-secret-one-time-code-xyz';
    const pairRes = await fetch(`${pairServer.url}/api/runtime/targets/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pairingUri: secretUri, alias: 'Remote Mac Studio' }),
    });
    expect(pairRes.status).toBe(200);
    const pairText = await pairRes.text();
    expect(pairText).not.toContain('very-secret-one-time-code-xyz');
    expect(pairText).not.toContain('pairingUri');
    const pairJson = JSON.parse(pairText) as TargetMutationResponse;
    expect(pairJson.activeTargetId).toBe('paired-1');

    const capsAfterPairText = await (await fetch(`${pairServer.url}/api/runtime/capabilities`)).text();
    expect(capsAfterPairText).not.toContain('very-secret-one-time-code-xyz');
    expect(capsAfterPairText).not.toContain('pairingUri');

    // Remove paired target works; removing local-host fails 422
    expect((await fetch(`${pairServer.url}/api/runtime/targets/local-host`, { method: 'DELETE' })).status).toBe(422);
    expect((await fetch(`${pairServer.url}/api/runtime/targets/paired-1`, { method: 'DELETE' })).status).toBe(200);
  });

  it('rejects cross-target and mismatched-runId Approval Gate resolutions with 409 CONFLICT without mutating state', async () => {
    const provider = createFixtureRuntimeProvider({ preset: 'pairing' });
    cleanups.push(() => provider.dispose?.());
    const { url } = await startTestServer({ provider, heartbeatIntervalMs: 50 });

    const startRes = await fetch(`${url}/api/runtime/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Create local host gate' }),
    });
    expect(startRes.status).toBe(202);
    const { runId } = (await startRes.json()) as { runId: string };

    // Wait for scheduled hitl.requested event on local-host
    const localSse = await readSseUntil(`${url}/api/runtime/events?targetId=local-host`, {
      until: (body) => body.includes('"event":"hitl.requested"') && body.includes('live-gate-1'),
    });
    expect(localSse.status).toBe(200);

    // 1. Mismatched runId returns 409 without mutating version
    const wrongRunRes = await fetch(`${url}/api/runtime/gates/live-gate-1/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'approved',
        expectedVersion: 'v1',
        runId: 'wrong-run-999',
        targetId: 'local-host',
      }),
    });
    expect(wrongRunRes.status).toBe(409);

    // 2. Mismatched targetId returns 409 without mutating version
    const wrongTargetRes = await fetch(`${url}/api/runtime/gates/live-gate-1/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'approved',
        expectedVersion: 'v1',
        runId,
        targetId: 'nonexistent-target',
      }),
    });
    expect(wrongTargetRes.status).toBe(409);

    // 3. Pair & switch to paired-1; resolving local-host gate (both with omitted and local targetId) fails 409
    const pairRes = await fetch(`${url}/api/runtime/targets/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pairingUri: 'orca://pair/scope-check-secret', alias: 'Paired Studio' }),
    });
    expect(pairRes.status).toBe(200);

    const crossTargetOmitted = await fetch(`${url}/api/runtime/gates/live-gate-1/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'approved',
        expectedVersion: 'v1',
        runId,
      }),
    });
    expect(crossTargetOmitted.status).toBe(409);

    const crossTargetExplicit = await fetch(`${url}/api/runtime/gates/live-gate-1/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'approved',
        expectedVersion: 'v1',
        runId,
        targetId: 'local-host',
      }),
    });
    expect(crossTargetExplicit.status).toBe(409);

    // Verify neither stream received hitl.resolved while paired-1 was active
    const pairedSse = await readSseUntil(`${url}/api/runtime/events?targetId=paired-1`, {
      until: (body) => body.includes(': heartbeat'),
    });
    expect(pairedSse.body).not.toContain('"event":"hitl.resolved"');

    // 4. Switch back to local-host -> original v1 gate still unmutated & resolves cleanly (202)
    const selectBack = await fetch(`${url}/api/runtime/targets/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId: 'local-host' }),
    });
    expect(selectBack.status).toBe(200);

    const validResolve = await fetch(`${url}/api/runtime/gates/live-gate-1/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'approved',
        expectedVersion: 'v1',
        runId,
        targetId: 'local-host',
      }),
    });
    expect(validResolve.status).toBe(202);

    const resolvedStream = await readSseUntil(`${url}/api/runtime/events?targetId=local-host`, {
      until: (body) =>
        body.includes('"event":"hitl.resolved"') && body.includes('"event":"output.archived"'),
    });
    expect(resolvedStream.status).toBe(200);
  });
});

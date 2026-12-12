import { describe, expect, it } from 'vitest';
import {
  AGENT_ID_LIST,
  FAIL_CLOSED_RUNTIME_CAPABILITIES,
  ROLE_MCP_ACCESS,
  ROLES_CONTRACT_SPEC,
  compareDecimalCursors,
  isLoopbackHostname,
  isSafeBrowserRuntimeOrigin,
  isValidDecimalCursor,
  migrateLoadoutForRole,
  normalizeRuntimeProvenance,
  normalizeSafeOutboundUrl,
  parseRuntimeOriginUrl,
  validateAgentLoadout,
  validatePairTargetRequest,
  validateReplayListResponse,
  validateReplayTimelineResponse,
  validateResolveGateRequest,
  validateRuntimeCapabilities,
  validateRuntimeErrorEnvelope,
  validateRuntimeEvent,
  validateStartRunRequest,
} from '../index.js';

describe('@nas/shared-contracts validators & role specs', () => {
  it('validates loopback vs non-loopback runtime origins safely without URL/DOM globals', () => {
    expect(isLoopbackHostname('127.0.0.1')).toBe(true);
    expect(isLoopbackHostname('localhost')).toBe(true);
    expect(isLoopbackHostname('[::1]')).toBe(true);
    expect(isLoopbackHostname('studio.example.ts.net')).toBe(false);

    expect(parseRuntimeOriginUrl('http://127.0.0.1:4174/')).toEqual({
      ok: true,
      origin: 'http://127.0.0.1:4174',
      protocol: 'http:',
      host: '127.0.0.1:4174',
      hostname: '127.0.0.1',
      port: '4174',
      isLoopback: true,
    });

    expect(parseRuntimeOriginUrl('http://user:pass@127.0.0.1:4174').ok).toBe(false);
    expect(parseRuntimeOriginUrl('http://127.0.0.1:4174/api').ok).toBe(false);
    expect(parseRuntimeOriginUrl('http://127.0.0.1:4174?token=abc').ok).toBe(false);
    expect(parseRuntimeOriginUrl('http://127.0.0.1:4174#frag').ok).toBe(false);
    expect(parseRuntimeOriginUrl('javascript:alert(1)').ok).toBe(false);

    expect(isSafeBrowserRuntimeOrigin('http://127.0.0.1:4174').ok).toBe(true);
    expect(isSafeBrowserRuntimeOrigin('http://studio.example.ts.net:4174').ok).toBe(false);
    expect(isSafeBrowserRuntimeOrigin('https://studio.example.ts.net:8443')).toEqual({
      ok: true,
      origin: 'https://studio.example.ts.net:8443',
      isLoopback: false,
    });
  });

  it('sanitizes outbound provenance URLs to safe https: links only', () => {
    expect(normalizeSafeOutboundUrl('https://github.com/lance-r17/neuet-agent-studio/issues/38')).toBe(
      'https://github.com/lance-r17/neuet-agent-studio/issues/38',
    );
    expect(normalizeSafeOutboundUrl('http://github.com/unsafe')).toBeUndefined();
    expect(normalizeSafeOutboundUrl('javascript:alert(1)')).toBeUndefined();
    expect(normalizeSafeOutboundUrl('https://user@github.com/org/repo')).toBeUndefined();
    expect(normalizeSafeOutboundUrl('https://github.com/org/repo?token=secret')).toBeUndefined();

    expect(
      normalizeRuntimeProvenance({
        sourceLabel: '  Live Runner  ',
        runRef: 'run-42',
        engineLabel: 'codex',
        externalUrl: 'javascript:alert(1)',
        issueUrl: 'https://github.com/lance-r17/neuet-agent-studio/issues/38',
        prUrl: 'http://insecure.local/pr/1',
      }),
    ).toEqual({
      sourceLabel: 'Live Runner',
      runRef: 'run-42',
      engineLabel: 'codex',
      issueUrl: 'https://github.com/lance-r17/neuet-agent-studio/issues/38',
    });
  });

  it('compares decimal SSE cursors beyond Number.MAX_SAFE_INTEGER', () => {
    const a = '9007199254740993';
    const b = '9007199254740994';
    expect(isValidDecimalCursor(a)).toBe(true);
    expect(isValidDecimalCursor('-1')).toBe(false);
    expect(isValidDecimalCursor('12a')).toBe(false);
    expect(compareDecimalCursors(a, b)).toBe(-1);
    expect(compareDecimalCursors(b, a)).toBe(1);
    expect(compareDecimalCursors('0009', '9')).toBe(0);
  });

  it('validates RuntimeCapabilities fail-closed and rejects leaked pairingUri', () => {
    expect(validateRuntimeCapabilities(FAIL_CLOSED_RUNTIME_CAPABILITIES).ok).toBe(true);
    expect(
      validateRuntimeCapabilities({
        mode: 'orca_bots_interactive',
        canStartRuns: true,
        canResolveGates: true,
        supportsLiveStream: true,
        hasHistoricalReplays: true,
        targets: {
          supportsPairing: true,
          activeTargetId: 'local-host',
          activeTargetLabel: 'Local Host',
          items: [
            {
              id: 'local-host',
              label: 'Local Host',
              kind: 'local',
              reachable: true,
              pairingUri: 'orca://secret',
            },
          ],
        },
      }).ok,
    ).toBe(false);
  });

  it('validates RuntimeEvent, replays, mutations, errors, and Role contracts', () => {
    const evRes = validateRuntimeEvent({
      event: 'dossier.relayed',
      ts: '2026-12-12T00:00:00Z',
      from: 'kai',
      to: 'archive',
      role: 'builder',
      eventId: 'ev-1',
      lifecycle: 'completed',
      provenance: {
        sourceLabel: 'Runtime',
        issueUrl: 'https://github.com/lance-r17/neuet-agent-studio/issues/38',
        externalUrl: 'javascript:bad()',
      },
    });
    expect(evRes.ok).toBe(true);
    if (evRes.ok) {
      expect(evRes.value.provenance).toEqual({
        sourceLabel: 'Runtime',
        issueUrl: 'https://github.com/lance-r17/neuet-agent-studio/issues/38',
      });
    }

    expect(validateStartRunRequest({ prompt: 'Run audit check', target: 'squad' }).ok).toBe(true);
    expect(
      validateResolveGateRequest({
        decision: 'revisions_requested',
        expectedVersion: 'v1',
        feedback: '',
      }).ok,
    ).toBe(false);
    expect(
      validatePairTargetRequest({ pairingUri: 'orca://pair/secret-token', alias: 'Staging' }).ok,
    ).toBe(true);
    expect(
      validateReplayListResponse({
        replays: [{ id: 'r1', title: 'Sprint 41' }],
      }).ok,
    ).toBe(true);
    expect(
      validateReplayTimelineResponse({
        replay: { id: 'r1', title: 'Sprint 41' },
        events: [{ event: 'run.started', ts: '2026-12-12T00:00:00Z', from: 'ara' }],
      }).ok,
    ).toBe(true);
    expect(
      validateRuntimeErrorEnvelope({
        error: { code: 'CONFLICT', message: 'Stale version', recoveryHint: 'Reload gate' },
      }).ok,
    ).toBe(true);

    expect(AGENT_ID_LIST).toHaveLength(10);
    expect(ROLE_MCP_ACCESS.builder.mcp_sandbox.allowed).toBe(true);
    expect(ROLES_CONTRACT_SPEC.creator.protocols.some((p) => p.id === 'proto_handoff')).toBe(true);
    const { loadout } = migrateLoadoutForRole(
      { role: 'creator', primary: 'term_canvas', mcp: 'mcp_stylus_bridge', protocol: 'proto_handoff' },
      'auditor',
    );
    expect(validateAgentLoadout(loadout.role, loadout.mcp, loadout.protocol).ok).toBe(true);
  });

  it('validates all 8 canonical RuntimeEvent variants and rejects malformed events without wide casts', () => {
    const validSamples = [
      { event: 'run.started', ts: '2026-12-12T00:00:00Z', from: 'ara', target: 'squad' },
      { event: 'task.assigned', ts: '2026-12-12T00:00:01Z', from: 'ara', to: 'kai', role: 'builder' },
      { event: 'tool.invoked', ts: '2026-12-12T00:00:02Z', from: 'kai', tool: 'git status' },
      { event: 'dossier.relayed', ts: '2026-12-12T00:00:03Z', from: 'kai', to: 'ara', dossierKind: 'impl' },
      { event: 'qa.completed', ts: '2026-12-12T00:00:04Z', from: 'leo', to: 'kai', verdict: 'PASS' },
      { event: 'hitl.requested', ts: '2026-12-12T00:00:05Z', from: 'ara', gateId: 'g-1', gateKind: 'merge_signoff' },
      { event: 'hitl.resolved', ts: '2026-12-12T00:00:06Z', from: 'owner', gateId: 'g-1', decision: 'approved' },
      { event: 'output.archived', ts: '2026-12-12T00:00:07Z', from: 'ara', to: 'archive', pr: 55 },
    ];
    for (const raw of validSamples) {
      const res = validateRuntimeEvent(raw);
      expect(res.ok, JSON.stringify(raw)).toBe(true);
    }

    expect(validateRuntimeEvent({ event: 'unknown.event', ts: '2026-12-12T00:00:00Z' }).ok).toBe(false);
    expect(validateRuntimeEvent({ event: 'qa.completed', ts: '2026-12-12T00:00:00Z', verdict: 'MAYBE' }).ok).toBe(false);
    expect(validateRuntimeEvent({ event: 'hitl.requested', ts: '2026-12-12T00:00:00Z', gateKind: 'bogus' }).ok).toBe(false);
    expect(validateRuntimeEvent({ event: 'hitl.resolved', ts: '2026-12-12T00:00:00Z', from: 'rogue' }).ok).toBe(false);
    expect(validateRuntimeEvent(null).ok).toBe(false);
  });
});

import {
  compareDecimalCursors,
  isValidDecimalCursor,
  type AgentId,
  type ApprovalGateKind,
  type MutationAcceptedResponse,
  type PairTargetRequest,
  type ResolveGateRequest,
  type RoleId,
  type RuntimeBackendProvider,
  type RuntimeCapabilities,
  type RuntimeErrorCode,
  type RuntimeEvent,
  type RuntimeEventSubscribeOptions,
  type RuntimeEventUnsubscribe,
  type RuntimeReplayDescriptor,
  type RuntimeReplayListResponse,
  type RuntimeReplayTimelineResponse,
  type RuntimeSseEventRecord,
  type RuntimeTargetCapabilities,
  type RuntimeTargetItem,
  type SelectTargetRequest,
  type StartRunRequest,
  type TargetMutationResponse,
} from '@nas/shared-contracts';

export type FixturePreset = 'interactive' | 'readonly' | 'pairing';

export interface FixtureProviderOptions {
  preset?: FixturePreset;
  maxBufferSize?: number;
  seedEvents?: readonly RuntimeEvent[];
  supportsLiveStream?: boolean;
  hasHistoricalReplays?: boolean;
  emptyReplays?: boolean;
}

export class RuntimeProviderError extends Error {
  readonly code: RuntimeErrorCode;
  readonly status: number;
  readonly recoveryHint?: string;
  readonly currentVersion?: string;
  readonly resyncRequired?: boolean;

  constructor(
    code: RuntimeErrorCode,
    status: number,
    message: string,
    opts?: {
      recoveryHint?: string;
      currentVersion?: string;
      resyncRequired?: boolean;
    },
  ) {
    super(message);
    this.name = 'RuntimeProviderError';
    this.code = code;
    this.status = status;
    this.recoveryHint = opts?.recoveryHint;
    this.currentVersion = opts?.currentVersion;
    this.resyncRequired = opts?.resyncRequired;
  }
}

interface TargetBufferState {
  targetId: string;
  nextSeq: bigint;
  evictedWatermark: bigint;
  records: RuntimeSseEventRecord[];
}

interface TrackedGateState {
  gateId: string;
  runId: string;
  targetId: string;
  agentId: AgentId;
  role: RoleId;
  gateKind: ApprovalGateKind;
  title: string;
  summary: string;
  draftMarkdown: string;
  qaVerified: boolean;
  revisionCount: number;
  versionNumber: number;
  resolved: boolean;
}

interface SubscriberEntry {
  targetId: string;
  onEvent: (record: RuntimeSseEventRecord) => void;
  onClose?: (reason?: string) => void;
}

const DEFAULT_REPLAY_ENTRIES: ReadonlyArray<{
  replay: RuntimeReplayDescriptor;
  events: RuntimeEvent[];
}> = [
  {
    replay: {
      id: 'fixture-sprint-41',
      title: 'Issue #38 Workspace Live Stream',
      subtitle: 'Orchestrated sprint with archive relay and provenance links',
      sourceLabel: 'Runtime Fixture',
      targetId: 'local-host',
      runId: 'fixture-run-41',
      issue: 38,
      startedAt: '2026-12-12T00:10:00Z',
      endedAt: '2026-12-12T00:10:42Z',
      eventCount: 5,
      scenarioId: 'factory_issue_38',
    },
    events: [
      {
        event: 'run.started',
        ts: '2026-12-12T00:10:00Z',
        eventId: 'fx-41-start',
        runId: 'fixture-run-41',
        issue: 38,
        from: 'ara',
        to: 'squad',
        role: 'orchestrator',
        title: 'Live Fixture Sprint #38',
        summary: 'Ara dispatches Workspace & Live Runtime sprint across the Squad.',
        provenance: {
          sourceLabel: 'Fixture Stream',
          runRef: 'fixture-run-41',
          issueUrl: 'https://github.com/lance-r17/neuet-agent-studio/issues/38',
          prUrl: 'https://github.com/lance-r17/neuet-agent-studio/pull/38',
        },
      },
      {
        event: 'task.assigned',
        ts: '2026-12-12T00:10:08Z',
        eventId: 'fx-41-task-kai',
        lifecycle: 'started',
        startedAt: '2026-12-12T00:10:08Z',
        runId: 'fixture-run-41',
        from: 'ara',
        to: 'kai',
        agentId: 'kai',
        role: 'builder',
        mcp: 'mcp_sandbox',
        protocol: 'proto_handoff',
        summary: 'Kai builds @nas/shared-contracts and @nas/runtime-server.',
      },
      {
        event: 'task.assigned',
        ts: '2026-12-12T00:10:20Z',
        eventId: 'fx-41-task-kai',
        lifecycle: 'completed',
        startedAt: '2026-12-12T00:10:08Z',
        endedAt: '2026-12-12T00:10:20Z',
        durationMs: 12000,
        runId: 'fixture-run-41',
        from: 'ara',
        to: 'kai',
        agentId: 'kai',
        role: 'builder',
        mcp: 'mcp_sandbox',
        protocol: 'proto_handoff',
        summary: 'Kai completes workspace runtime package checks.',
      },
      {
        event: 'qa.completed',
        ts: '2026-12-12T00:10:30Z',
        eventId: 'fx-41-qa-leo',
        lifecycle: 'completed',
        runId: 'fixture-run-41',
        from: 'leo',
        to: 'ara',
        targetAgentId: 'kai',
        role: 'auditor',
        verdict: 'PASS',
        auditEngine: 'codex',
        summary: 'Leo verifies workspace boundary isolation and CORS rules.',
      },
      {
        event: 'dossier.relayed',
        ts: '2026-12-12T00:10:42Z',
        eventId: 'fx-41-archive-relay',
        lifecycle: 'completed',
        runId: 'fixture-run-41',
        from: 'kai',
        to: 'archive',
        role: 'builder',
        dossierKind: 'implementation',
        summary: 'Relay archived directly to outbox archive destination.',
        provenance: {
          sourceLabel: 'Fixture Stream',
          runRef: 'fixture-run-41',
          externalUrl: 'https://github.com/lance-r17/neuet-agent-studio',
        },
      },
    ],
  },
  {
    replay: {
      id: 'fixture-archive-relay',
      title: 'Archive Output Sealing Check',
      subtitle: 'Approved dossier sealed cleanly into Studio archive',
      sourceLabel: 'Runtime Fixture',
      targetId: 'local-host',
      runId: 'fixture-run-99',
      startedAt: '2026-12-12T00:12:00Z',
      endedAt: '2026-12-12T00:12:15Z',
      eventCount: 2,
    },
    events: [
      {
        event: 'run.started',
        ts: '2026-12-12T00:12:00Z',
        eventId: 'fx-99-start',
        runId: 'fixture-run-99',
        from: 'ara',
        to: 'zoe',
        agentId: 'zoe',
        role: 'creator',
        title: 'Output Seal Verification',
        summary: 'Zoe prepares runtime chrome documentation package.',
      },
      {
        event: 'output.archived',
        ts: '2026-12-12T00:12:15Z',
        eventId: 'fx-99-archive',
        lifecycle: 'completed',
        runId: 'fixture-run-99',
        from: 'ara',
        to: 'archive',
        agentId: 'zoe',
        role: 'creator',
        outputId: 'fx-out-99',
        outputNumber: 99,
        outputKind: 'spec_dossier',
        outputTitle: 'Runtime Chrome Interface Contract',
        markdownBody: '## Summary\nArchived runtime chrome contract output.',
        qaVerified: true,
        destinationLabel: 'Output Outbox (Arcade & Supply)',
        provenance: {
          sourceLabel: 'Fixture Archive',
          runRef: 'fixture-run-99',
          externalUrl: 'https://github.com/lance-r17/neuet-agent-studio',
        },
      },
    ],
  },
];

export interface FixtureRuntimeProvider extends RuntimeBackendProvider {
  pushEvent(event: RuntimeEvent, targetId?: string): RuntimeSseEventRecord;
}

export function createFixtureRuntimeProvider(
  options: FixtureProviderOptions = {},
): FixtureRuntimeProvider {
  const preset: FixturePreset = options.preset ?? 'interactive';
  const maxBufferSize = Math.max(2, options.maxBufferSize ?? 200);
  const supportsLiveStream = options.supportsLiveStream ?? true;
  const hasHistoricalReplays = options.hasHistoricalReplays ?? true;

  let activeTargetId = 'local-host';
  let pairedCounter = 0;
  let runCounter = 1;

  const targetItems: RuntimeTargetItem[] = [
    {
      id: 'local-host',
      label: 'Local Host',
      kind: 'local',
      reachable: true,
    },
  ];

  const targetBuffers = new Map<string, TargetBufferState>();
  const subscribers = new Set<SubscriberEntry>();
  const gates = new Map<string, TrackedGateState>();
  const scheduledTimers = new Set<ReturnType<typeof setTimeout>>();

  function ensureTargetBuffer(targetId: string): TargetBufferState {
    let state = targetBuffers.get(targetId);
    if (!state) {
      state = {
        targetId,
        nextSeq: 1n,
        evictedWatermark: 0n,
        records: [],
      };
      targetBuffers.set(targetId, state);
    }
    return state;
  }

  ensureTargetBuffer(activeTargetId);

  function pushEvent(event: RuntimeEvent, targetId = activeTargetId): RuntimeSseEventRecord {
    const buf = ensureTargetBuffer(targetId);
    const cursor = buf.nextSeq.toString(10);
    buf.nextSeq += 1n;
    const record: RuntimeSseEventRecord = {
      cursor,
      targetId,
      event,
    };
    buf.records.push(record);
    if (buf.records.length > maxBufferSize) {
      const removed = buf.records.shift();
      if (removed) {
        buf.evictedWatermark = BigInt(removed.cursor);
      }
    }

    for (const sub of subscribers) {
      if (sub.targetId === targetId) {
        sub.onEvent(record);
      }
    }
    return record;
  }

  if (options.seedEvents) {
    for (const ev of options.seedEvents) {
      pushEvent(ev, activeTargetId);
    }
  }

  function buildTargetCapabilities(): RuntimeTargetCapabilities | undefined {
    if (preset === 'interactive') {
      return {
        supportsPairing: false,
        activeTargetId,
        activeTargetLabel:
          targetItems.find((t) => t.id === activeTargetId)?.label ?? 'Local Host',
        items: targetItems.map((item) => ({ ...item })),
      };
    }
    return {
      supportsPairing: preset === 'pairing',
      activeTargetId,
      activeTargetLabel:
        targetItems.find((t) => t.id === activeTargetId)?.label ?? 'Local Host',
      items: targetItems.map((item) => ({ ...item })),
      ...(preset === 'pairing' ? { pairingSchemeHint: 'orca://pair/...' } : {}),
    };
  }

  function getCapabilities(): RuntimeCapabilities {
    const isReadOnly = preset === 'readonly';
    return {
      mode: isReadOnly ? 'orca_bots_readonly' : 'orca_bots_interactive',
      canStartRuns: !isReadOnly,
      canResolveGates: !isReadOnly,
      supportsLiveStream,
      hasHistoricalReplays,
      ...(isReadOnly
        ? {
            readOnlyReason:
              'Read-only runtime mode: start runs and Approval Gate decisions are locked on this host.',
            degradedSources: ['host-queue-mirror'],
          }
        : {}),
      targets: buildTargetCapabilities(),
    };
  }

  function subscribeEvents(opts: RuntimeEventSubscribeOptions): RuntimeEventUnsubscribe {
    if (!supportsLiveStream) {
      throw new RuntimeProviderError(
        'CAPABILITY_DENIED',
        403,
        'Live SSE stream is disabled on this runtime provider.',
      );
    }
    const targetId = opts.targetId?.trim() || activeTargetId;
    const buf = ensureTargetBuffer(targetId);
    const latestCursor =
      buf.records.length > 0 ? buf.records[buf.records.length - 1].cursor : '0';

    if (opts.lastEventId !== undefined && opts.lastEventId !== null && opts.lastEventId !== '') {
      if (!isValidDecimalCursor(opts.lastEventId)) {
        throw new RuntimeProviderError(
          'INVALID_CURSOR',
          409,
          `Invalid SSE cursor "${opts.lastEventId}".`,
          { recoveryHint: 'Reconnect from latest stream state.', resyncRequired: true },
        );
      }
      if (compareDecimalCursors(opts.lastEventId, latestCursor) > 0) {
        throw new RuntimeProviderError(
          'INVALID_CURSOR',
          409,
          `Requested cursor ${opts.lastEventId} exceeds stream head ${latestCursor}.`,
          { recoveryHint: 'Resynchronize stream from cursor 0.', resyncRequired: true },
        );
      }
      if (
        buf.evictedWatermark > 0n &&
        BigInt(opts.lastEventId) < buf.evictedWatermark
      ) {
        throw new RuntimeProviderError(
          'EXPIRED_CURSOR',
          410,
          `Cursor ${opts.lastEventId} is older than retained replay window (${buf.evictedWatermark.toString(10)}).`,
          { recoveryHint: 'Reload replay history and restart live stream.', resyncRequired: true },
        );
      }
    }

    const entry: SubscriberEntry = {
      targetId,
      onEvent: opts.onEvent,
      onClose: opts.onClose,
    };
    subscribers.add(entry);

    // Emit catch-up synchronously after registering listener so zero gaps/duplicates occur.
    const lastSeen = opts.lastEventId?.trim() || null;
    for (const rec of buf.records) {
      if (!lastSeen || compareDecimalCursors(rec.cursor, lastSeen) > 0) {
        opts.onEvent(rec);
      }
    }

    return () => {
      subscribers.delete(entry);
    };
  }

  function listReplays(): RuntimeReplayListResponse {
    if (!hasHistoricalReplays) {
      throw new RuntimeProviderError(
        'CAPABILITY_DENIED',
        403,
        'Historical replays are not supported by this runtime provider.',
      );
    }
    if (options.emptyReplays) {
      return { replays: [] };
    }
    return {
      replays: DEFAULT_REPLAY_ENTRIES.map((entry) => ({
        ...entry.replay,
        targetId: activeTargetId,
      })),
    };
  }

  function getReplay(replayId: string): RuntimeReplayTimelineResponse | null {
    if (!hasHistoricalReplays) {
      throw new RuntimeProviderError(
        'CAPABILITY_DENIED',
        403,
        'Historical replays are not supported by this runtime provider.',
      );
    }
    if (options.emptyReplays) {
      return null;
    }
    const found = DEFAULT_REPLAY_ENTRIES.find((entry) => entry.replay.id === replayId);
    if (!found) return null;
    return {
      replay: { ...found.replay, targetId: activeTargetId },
      events: found.events.map((ev) => ({ ...ev })),
    };
  }

  async function startRun(req: StartRunRequest): Promise<MutationAcceptedResponse> {
    if (preset === 'readonly') {
      throw new RuntimeProviderError(
        'CAPABILITY_DENIED',
        403,
        'Cannot start a run: runtime capability canStartRuns is false.',
      );
    }
    const targetId = req.targetId?.trim() || activeTargetId;
    if (!targetItems.some((item) => item.id === targetId)) {
      throw new RuntimeProviderError('NOT_FOUND', 404, `Unknown target "${targetId}".`);
    }

    const seq = runCounter++;
    const runId = `live-run-${seq}`;
    const gateId = `live-gate-${seq}`;
    const prompt = req.prompt?.trim() || 'Execute live runtime sprint';
    const baseTime = new Date(Date.UTC(2026, 11, 12, 0, 20, seq * 10)).toISOString();

    const gateState: TrackedGateState = {
      gateId,
      runId,
      targetId,
      agentId: 'kai',
      role: 'builder',
      gateKind: 'pre_publish',
      title: `Approval Gate: Live Run #${seq}`,
      summary: `Approve archived output for "${prompt.slice(0, 72)}"`,
      draftMarkdown: `## Live Output Draft\n\nPrompt: ${prompt}\n\nVerified live runtime pipeline.`,
      qaVerified: true,
      revisionCount: 0,
      versionNumber: 1,
      resolved: false,
    };
    gates.set(gateId, gateState);

    const scheduleEmit = (delayMs: number, event: RuntimeEvent) => {
      const timer = setTimeout(() => {
        scheduledTimers.delete(timer);
        pushEvent(event, targetId);
      }, delayMs);
      scheduledTimers.add(timer);
    };

    pushEvent(
      {
        event: 'run.started',
        ts: baseTime,
        eventId: `${runId}-start`,
        runId,
        from: 'ara',
        to: req.target ?? 'squad',
        role: 'orchestrator',
        title: `Live Run #${seq}`,
        summary: prompt,
        scenarioId: req.scenarioId,
        prompt,
        target: req.target,
        provenance: {
          sourceLabel: 'Live Runtime Server',
          runRef: runId,
          engineLabel: 'fixture',
          issueUrl: 'https://github.com/lance-r17/neuet-agent-studio/issues/38',
        },
      },
      targetId,
    );

    scheduleEmit(35, {
      event: 'task.assigned',
      ts: new Date(Date.UTC(2026, 11, 12, 0, 20, seq * 10 + 2)).toISOString(),
      eventId: `${runId}-assign`,
      lifecycle: 'started',
      runId,
      from: 'ara',
      to: 'kai',
      agentId: 'kai',
      role: 'builder',
      mcp: 'mcp_sandbox',
      protocol: 'proto_handoff',
      summary: 'Kai runs live build verification.',
    });

    scheduleEmit(70, {
      event: 'task.assigned',
      ts: new Date(Date.UTC(2026, 11, 12, 0, 20, seq * 10 + 5)).toISOString(),
      eventId: `${runId}-assign`,
      lifecycle: 'completed',
      runId,
      from: 'ara',
      to: 'kai',
      agentId: 'kai',
      role: 'builder',
      mcp: 'mcp_sandbox',
      protocol: 'proto_handoff',
      summary: 'Kai completed verification checks.',
    });

    scheduleEmit(105, {
      event: 'dossier.relayed',
      ts: new Date(Date.UTC(2026, 11, 12, 0, 20, seq * 10 + 7)).toISOString(),
      eventId: `${runId}-relay-archive`,
      lifecycle: 'completed',
      runId,
      from: 'kai',
      to: 'archive',
      role: 'builder',
      dossierKind: 'verification',
      summary: 'Dossier delivered directly to archive destination.',
    });

    scheduleEmit(140, {
      event: 'hitl.requested',
      ts: new Date(Date.UTC(2026, 11, 12, 0, 20, seq * 10 + 9)).toISOString(),
      eventId: `${runId}-hitl-v1`,
      lifecycle: 'started',
      runId,
      from: 'kai',
      to: 'owner',
      agentId: 'kai',
      role: 'builder',
      gateId,
      gateKind: 'pre_publish',
      title: gateState.title,
      summary: gateState.summary,
      draftMarkdown: gateState.draftMarkdown,
      qaVerified: true,
      revisionCount: 0,
      interactiveGate: true,
      version: 'v1',
    });

    return {
      accepted: true,
      runId,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
      message: `Live run ${runId} accepted.`,
    };
  }

  async function resolveGate(
    gateId: string,
    req: ResolveGateRequest,
  ): Promise<MutationAcceptedResponse> {
    if (preset === 'readonly') {
      throw new RuntimeProviderError(
        'CAPABILITY_DENIED',
        403,
        'Cannot resolve Approval Gate: runtime capability canResolveGates is false.',
      );
    }

    const gate = gates.get(gateId);
    if (!gate) {
      throw new RuntimeProviderError('NOT_FOUND', 404, `Approval Gate "${gateId}" not found.`);
    }

    const currentVersion = `v${gate.versionNumber}`;
    if (gate.targetId !== activeTargetId) {
      throw new RuntimeProviderError(
        'CONFLICT',
        409,
        `Approval Gate "${gateId}" belongs to target "${gate.targetId}", active target is "${activeTargetId}".`,
        {
          currentVersion,
          recoveryHint:
            'Switch back to the owning runtime target and reload before resolving this Approval Gate.',
        },
      );
    }
    if (req.targetId !== undefined && req.targetId !== gate.targetId) {
      throw new RuntimeProviderError(
        'CONFLICT',
        409,
        `Approval Gate "${gateId}" target mismatch (expected "${req.targetId}", gate belongs to "${gate.targetId}").`,
        {
          currentVersion,
          recoveryHint:
            'Reload authoritative Approval Gate state for the current target before resubmitting.',
        },
      );
    }
    if (req.runId !== undefined && req.runId !== gate.runId) {
      throw new RuntimeProviderError(
        'CONFLICT',
        409,
        `Approval Gate "${gateId}" run mismatch (expected "${req.runId}", gate belongs to "${gate.runId}").`,
        {
          currentVersion,
          recoveryHint:
            'Inspect updated Approval Gate state or reload from server before resubmitting.',
        },
      );
    }

    if (gate.resolved || req.expectedVersion !== currentVersion) {
      throw new RuntimeProviderError(
        'CONFLICT',
        409,
        `Approval Gate "${gateId}" expected version ${req.expectedVersion}, current is ${currentVersion}.`,
        {
          currentVersion,
          recoveryHint:
            'Inspect updated Approval Gate state or reload from server before resubmitting.',
        },
      );
    }

    gate.versionNumber += 1;
    const nowIso = new Date(Date.UTC(2026, 11, 12, 0, 25, gate.versionNumber)).toISOString();

    if (req.decision === 'approved') {
      gate.resolved = true;
      pushEvent(
        {
          event: 'hitl.resolved',
          ts: nowIso,
          eventId: `${gate.runId}-resolved-v${gate.versionNumber}`,
          lifecycle: 'completed',
          runId: gate.runId,
          from: 'owner',
          to: gate.agentId,
          agentId: gate.agentId,
          role: gate.role,
          gateId,
          gateKind: gate.gateKind,
          decision: 'approved',
        },
        gate.targetId,
      );
      pushEvent(
        {
          event: 'output.archived',
          ts: nowIso,
          eventId: `${gate.runId}-archived`,
          lifecycle: 'completed',
          runId: gate.runId,
          from: 'ara',
          to: 'archive',
          agentId: gate.agentId,
          role: gate.role,
          outputId: `live-out-${gate.runId}`,
          outputKind: 'code_pr',
          outputTitle: `Approved Output: ${gate.runId}`,
          markdownBody: gate.draftMarkdown,
          qaVerified: true,
          destinationLabel: 'Output Outbox (Arcade & Supply)',
          provenance: {
            sourceLabel: 'Live Runtime Server',
            runRef: gate.runId,
            prUrl: 'https://github.com/lance-r17/neuet-agent-studio/pull/38',
          },
        },
        gate.targetId,
      );
    } else {
      gate.revisionCount += 1;
      pushEvent(
        {
          event: 'hitl.resolved',
          ts: nowIso,
          eventId: `${gate.runId}-rev-resolved-v${gate.versionNumber}`,
          lifecycle: 'completed',
          runId: gate.runId,
          from: 'owner',
          to: gate.agentId,
          agentId: gate.agentId,
          role: gate.role,
          gateId,
          gateKind: gate.gateKind,
          decision: 'revisions_requested',
          feedback: req.feedback,
        },
        gate.targetId,
      );
      const nextVersion = `v${gate.versionNumber}`;
      pushEvent(
        {
          event: 'hitl.requested',
          ts: nowIso,
          eventId: `${gate.runId}-hitl-${nextVersion}`,
          lifecycle: 'started',
          runId: gate.runId,
          from: gate.agentId,
          to: 'owner',
          agentId: gate.agentId,
          role: gate.role,
          gateId,
          gateKind: gate.gateKind,
          title: `${gate.title} (Rev ${gate.revisionCount})`,
          summary: req.feedback ? `Updated after feedback: ${req.feedback}` : gate.summary,
          draftMarkdown: `${gate.draftMarkdown}\n\nRevision note: ${req.feedback ?? 'Updated'}`,
          qaVerified: true,
          revisionCount: gate.revisionCount,
          interactiveGate: true,
          version: nextVersion,
        },
        gate.targetId,
      );
    }

    return {
      accepted: true,
      gateId,
      runId: gate.runId,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    };
  }

  async function pairTarget(req: PairTargetRequest): Promise<TargetMutationResponse> {
    if (preset !== 'pairing') {
      throw new RuntimeProviderError(
        'CAPABILITY_DENIED',
        403,
        'Target pairing is not enabled on this runtime provider.',
      );
    }
    // Consume opaque pairingUri transiently without retaining, logging, or returning it.
    const opaqueLength = req.pairingUri.trim().length;
    if (opaqueLength === 0) {
      throw new RuntimeProviderError('UNPROCESSABLE', 422, 'pairingUri cannot be empty.');
    }

    pairedCounter += 1;
    const newId = `paired-${pairedCounter}`;
    const label = req.alias?.trim() || `Paired Host ${pairedCounter}`;
    targetItems.push({
      id: newId,
      label,
      kind: 'paired',
      reachable: true,
    });
    activeTargetId = newId;
    ensureTargetBuffer(newId);

    const targets = buildTargetCapabilities()!;
    return {
      ok: true,
      activeTargetId,
      targets,
    };
  }

  async function selectTarget(req: SelectTargetRequest): Promise<TargetMutationResponse> {
    const found = targetItems.find((item) => item.id === req.targetId);
    if (!found) {
      throw new RuntimeProviderError('NOT_FOUND', 404, `Unknown target "${req.targetId}".`);
    }
    activeTargetId = found.id;
    ensureTargetBuffer(found.id);
    const targets = buildTargetCapabilities()!;
    return {
      ok: true,
      activeTargetId,
      targets,
    };
  }

  async function removeTarget(targetId: string): Promise<TargetMutationResponse> {
    if (preset !== 'pairing') {
      throw new RuntimeProviderError(
        'CAPABILITY_DENIED',
        403,
        'Target pairing removal is not enabled on this runtime provider.',
      );
    }
    const idx = targetItems.findIndex((item) => item.id === targetId);
    if (idx === -1) {
      throw new RuntimeProviderError('NOT_FOUND', 404, `Unknown target "${targetId}".`);
    }
    if (targetItems[idx].kind === 'local') {
      throw new RuntimeProviderError('UNPROCESSABLE', 422, 'Cannot remove Local Host target.');
    }
    targetItems.splice(idx, 1);
    targetBuffers.delete(targetId);
    for (const [gateKey, trackedGate] of gates.entries()) {
      if (trackedGate.targetId === targetId) {
        gates.delete(gateKey);
      }
    }
    if (activeTargetId === targetId) {
      activeTargetId = 'local-host';
    }
    for (const sub of [...subscribers]) {
      if (sub.targetId === targetId) {
        sub.onClose?.('Target removed.');
        subscribers.delete(sub);
      }
    }
    const targets = buildTargetCapabilities()!;
    return {
      ok: true,
      activeTargetId,
      targets,
    };
  }

  function dispose() {
    for (const timer of scheduledTimers) {
      clearTimeout(timer);
    }
    scheduledTimers.clear();
    for (const sub of subscribers) {
      sub.onClose?.('Provider disposed.');
    }
    subscribers.clear();
  }

  return {
    getCapabilities,
    subscribeEvents,
    listReplays,
    getReplay,
    startRun,
    resolveGate,
    pairTarget,
    selectTarget,
    removeTarget,
    pushEvent,
    dispose,
  };
}

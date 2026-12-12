import { describe, expect, it } from 'vitest';
import { assignAgentsToRooms } from '../coordination';
import { createDefaultLoadout, PRESET_LAYOUTS } from '../catalog';
import {
  ALL_BLOCK_LOG_KINDS,
  DEFAULT_SNAPSHOT_EVERY_N_SPANS,
  IDLE_FOLD_PLAYBACK_3X_MS,
  IDLE_FOLD_THRESHOLD_MS,
  IDLE_FOLD_WIDTH_PX,
  allocateDagTrackLanes,
  buildPiecewiseTimeMap,
  buildStageWorldSnapshot,
  buildStudioThreadDag,
  compileDagReplayPlan,
  compileRecordedFactoryThread,
  compileThreadDagReplayPlan,
  evaluateDagAtPlayhead,
  evaluateSettledDagThread,
  mapAxisPxToSimMs,
  mapPlaybackMsToSimMs,
  mapSimMsToAxisPx,
  mapSimMsToPlaybackMs,
  normalizeBlockLogs,
  summarizeBlockLogs,
  validateDagGraph,
} from '../choreography';
import { NAS_FACTORY_THREAD_SEEDS } from '../fixtures/nasFactoryThreads';
import type {
  AgentId,
  AgentLoadout,
  BlockLogEntry,
  BlockLogKind,
  BlockLogSummary,
  DagCausalEdge,
  DagTrackBlock,
  DialogueExchange,
  DialogueLine,
  PiecewiseTimeMap,
  PiecewiseTimeSpan,
  RuntimeEvent,
  StudioThreadDag,
} from '../types';

function makeBlock(overrides: Partial<DagTrackBlock> & { blockId: string; startMs: number; endMs: number }): DagTrackBlock {
  const { startMs, endMs, ...rest } = overrides;
  return {
    blockId: rest.blockId,
    threadId: rest.threadId ?? 'thread-test',
    runId: rest.runId ?? 'thread-test',
    trackAgentId: rest.trackAgentId ?? 'ara',
    role: rest.role ?? 'orchestrator',
    phase: rest.phase ?? 'dispatch',
    eventType: rest.eventType ?? 'tool.invoked',
    startedAt: new Date(startMs).toISOString(),
    endedAt: new Date(endMs).toISOString(),
    durationMs: endMs - startMs,
    laneIndex: rest.laneIndex ?? 0,
    station: rest.station ?? 'command',
    headline: rest.headline ?? `Block ${rest.blockId}`,
    summary: rest.summary ?? `Summary for ${rest.blockId}`,
    ...(rest.parentContainerBlockId ? { parentContainerBlockId: rest.parentContainerBlockId } : {}),
    ...(rest.isMilestone ? { isMilestone: rest.isMilestone } : {}),
    ...(rest.isOpenEnded ? { isOpenEnded: rest.isOpenEnded } : {}),
    ...(rest.isContainer ? { isContainer: rest.isContainer } : {}),
    ...(rest.targetAgentId ? { targetAgentId: rest.targetAgentId } : {}),
    ...(rest.fromAgentId ? { fromAgentId: rest.fromAgentId } : {}),
    ...(rest.toAgentId ? { toAgentId: rest.toAgentId } : {}),
    ...(rest.verdict ? { verdict: rest.verdict } : {}),
    ...(rest.decision ? { decision: rest.decision } : {}),
    ...(rest.outputKind ? { outputKind: rest.outputKind } : {}),
    ...(rest.logs ? { logs: rest.logs } : {}),
    ...(rest.logSummary ? { logSummary: rest.logSummary } : {}),
    ...(rest.dialogue ? { dialogue: rest.dialogue } : {}),
  };
}

function makeMegaSnapshot(cast: readonly AgentId[] = ['ara', 'miro', 'zoe', 'kai', 'leo']) {
  const rooms = PRESET_LAYOUTS.mega.map((r) => ({ ...r }));
  const fullLoadouts = {} as Record<AgentId, AgentLoadout>;
  for (const id of ['ara', 'miro', 'zoe', 'kai', 'leo'] as const) {
    fullLoadouts[id] = createDefaultLoadout(id);
  }
  const agents = assignAgentsToRooms(rooms, [...cast], {}, false, { current: 0 });
  return buildStageWorldSnapshot({
    rooms,
    activeAgentIds: [...cast],
    agentLoadouts: fullLoadouts,
    agents,
    propState: {
      cmdScreenSlide: 0,
      whiteboardSlide: 0,
      coffeeSteaming: false,
      arcadeScreen: 0,
      lampOn: true,
      boxesUnpacked: false,
      plantBloomed: false,
      sofaPillowAlt: false,
      execApprovedSeal: false,
      holoTableMode: 'floating',
      holoProjectorMode: 0,
    },
    archivedOutputCount: 0,
    activeDossierRelay: null,
    camera: { camX: 0, camY: 18, camZoom: 0.88 },
  });
}

describe('C2 / C3 / C4: Multi-Track DAG Replay Engine & Piecewise Elastic Time Warper', () => {
  it('summarizes and normalizes BlockLogEntry arrays with 1-based seq, exact offsetMs, and zero-filled kinds', () => {
    expect(ALL_BLOCK_LOG_KINDS).toEqual([
      'comms',
      'tool_read',
      'tool_edit',
      'command',
      'test_check',
      'verdict',
      'git',
    ]);
    const t0 = Date.UTC(2026, 11, 5, 10, 0, 0);
    const logs: readonly BlockLogEntry[] = normalizeBlockLogs(t0, [
      { tsMs: t0 + 5000, kind: 'test_check', actorId: 'kai', summary: 'Ran suite b', outcome: 'ok' },
      { tsMs: t0 + 1000, kind: 'tool_read', actorId: 'kai', summary: 'Read module a', targetRef: 'src/a.ts' },
      { tsMs: t0 + 1000, kind: 'tool_edit', actorId: 'kai', summary: 'Edit module c', targetRef: 'src/c.ts' },
    ]);
    expect(logs.map((l) => [l.seq, l.offsetMs, l.kind])).toEqual([
      [1, 1000, 'tool_read'],
      [2, 1000, 'tool_edit'],
      [3, 5000, 'test_check'],
    ]);

    const summary: BlockLogSummary = summarizeBlockLogs(logs);
    expect(summary.total).toBe(3);
    for (const k of ALL_BLOCK_LOG_KINDS satisfies readonly BlockLogKind[]) {
      expect(typeof summary.countsByKind[k]).toBe('number');
    }
    expect(summary.countsByKind.tool_read).toBe(1);
    expect(summary.countsByKind.tool_edit).toBe(1);
    expect(summary.countsByKind.test_check).toBe(1);
    expect(summary.countsByKind.verdict).toBe(0);

    expect(() => normalizeBlockLogs(Number.NaN, [])).toThrow(RangeError);
    expect(() =>
      normalizeBlockLogs(t0, [{ tsMs: t0 - 1, kind: 'comms', actorId: 'ara', summary: 'Too early' }]),
    ).toThrow(RangeError);
  });

  it('allocates deterministic smallest available nonnegative lanes and releases at exact boundary endMs === nextStartMs', () => {
    const t0 = Date.UTC(2026, 11, 5, 10, 0, 0);
    const raw: DagTrackBlock[] = [
      makeBlock({ blockId: 'k_parent', trackAgentId: 'kai', startMs: t0, endMs: t0 + 60_000, isContainer: true }),
      makeBlock({ blockId: 'k_b', trackAgentId: 'kai', parentContainerBlockId: 'k_parent', startMs: t0 + 5000, endMs: t0 + 25_000 }),
      makeBlock({ blockId: 'k_a', trackAgentId: 'kai', parentContainerBlockId: 'k_parent', startMs: t0, endMs: t0 + 15_000 }),
      makeBlock({ blockId: 'k_c', trackAgentId: 'kai', parentContainerBlockId: 'k_parent', startMs: t0 + 15_000, endMs: t0 + 30_000 }),
      makeBlock({ blockId: 'z_1', trackAgentId: 'zoe', startMs: t0, endMs: t0 + 20_000 }),
    ];

    const laned = allocateDagTrackLanes(raw);
    const byId = Object.fromEntries(laned.map((b) => [b.blockId, b]));
    // k_a [0, 15s) gets lane 0; k_b [5s, 25s) overlaps k_a so gets lane 1;
    // k_c [15s, 30s) reuses lane 0 immediately on exact endMs === nextStartMs release
    expect(byId['k_a'].laneIndex).toBe(0);
    expect(byId['k_b'].laneIndex).toBe(1);
    expect(byId['k_c'].laneIndex).toBe(0);
    expect(byId['z_1'].laneIndex).toBe(0);
    expect(byId['k_parent'].laneIndex).toBe(0);
  });

  it('validates container bounds, dialogue ratios/actors, log integrity, and causal edge DAG invariants strictly', () => {
    const t0 = Date.UTC(2026, 11, 5, 10, 0, 0);
    const line1: DialogueLine = {
      speakerId: 'ara',
      listenerId: 'kai',
      text: 'Start scoped pass.',
      mood: 'focus',
      channel: 'holo_comms',
      offsetRatio: 0.1,
      durationRatio: 0.4,
    };
    const dialogue: DialogueExchange = { lines: [line1] };
    const b1 = makeBlock({ blockId: 'b1', trackAgentId: 'ara', startMs: t0, endMs: t0 + 10_000, dialogue });
    const b2 = makeBlock({ blockId: 'b2', trackAgentId: 'kai', startMs: t0 + 10_000, endMs: t0 + 30_000 });

    const validEdge: DagCausalEdge = {
      edgeId: 'e1',
      fromBlockId: 'b1',
      fromAgentId: 'ara',
      toBlockId: 'b2',
      toAgentId: 'kai',
      kind: 'dispatch',
      transferMode: 'holo_call',
      timestampMs: t0 + 10_000,
    };
    expect(validateDagGraph([b1, b2], [validEdge]).valid).toBe(true);

    // Reject dangling, self, backwards-causal, actor-mismatch, and cycle edges
    expect(
      validateDagGraph([b1, b2], [{ ...validEdge, toBlockId: 'missing' }]).valid,
    ).toBe(false);
    expect(
      validateDagGraph([b1, b2], [{ ...validEdge, toBlockId: 'b1', toAgentId: 'ara' }]).valid,
    ).toBe(false);
    expect(
      validateDagGraph([b1, b2], [{ ...validEdge, fromBlockId: 'b2', fromAgentId: 'kai', toBlockId: 'b1', toAgentId: 'ara' }]).valid,
    ).toBe(false);
    expect(
      validateDagGraph([b1, b2], [{ ...validEdge, fromAgentId: 'miro' }]).valid,
    ).toBe(false);
    expect(
      validateDagGraph(
        [b1, makeBlock({ blockId: 'b2b', trackAgentId: 'kai', startMs: t0, endMs: t0 + 20_000 })],
        [
          { ...validEdge, edgeId: 'c1', toBlockId: 'b2b', timestampMs: t0 },
          { ...validEdge, edgeId: 'c2', fromBlockId: 'b2b', fromAgentId: 'kai', toBlockId: 'b1', toAgentId: 'ara', timestampMs: t0 },
        ],
      ).valid,
    ).toBe(false);

    // Reject bad durationMs, non-Thread dialogue listener, out-of-range ratios, and bad container bounds
    expect(validateDagGraph([{ ...b1, durationMs: 999 }], []).valid).toBe(false);
    expect(
      validateDagGraph(
        [
          {
            ...b1,
            dialogue: {
              lines: [{ ...line1, listenerId: 'leo' }],
            },
          },
        ],
        [],
      ).valid,
    ).toBe(false);
    expect(
      validateDagGraph(
        [
          {
            ...b1,
            dialogue: {
              lines: [{ ...line1, offsetRatio: 0.7, durationRatio: 0.5 }],
            },
          },
        ],
        [],
      ).valid,
    ).toBe(false);
    const lineNoChannel: DialogueLine = {
      speakerId: 'ara',
      listenerId: 'kai',
      text: 'Start scoped pass.',
      mood: 'focus',
      offsetRatio: 0.1,
      durationRatio: 0.4,
    };
    const bNoChannel = makeBlock({
      blockId: 'b1',
      trackAgentId: 'ara',
      startMs: t0,
      endMs: t0 + 10_000,
      dialogue: { lines: [lineNoChannel] },
    });
    expect(validateDagGraph([bNoChannel, b2], [validEdge]).valid).toBe(true);

    const badChannelResult = validateDagGraph(
      [
        {
          ...b1,
          dialogue: {
            lines: [{ ...line1, channel: 'direct_dm' as unknown as DialogueLine['channel'] }],
          },
        },
      ],
      [],
    );
    expect(badChannelResult.valid).toBe(false);
    expect(badChannelResult.errors.some((e) => /channel/i.test(e))).toBe(true);

    const badParent = makeBlock({ blockId: 'p', trackAgentId: 'ara', startMs: t0, endMs: t0 + 5_000, isContainer: true });
    expect(
      validateDagGraph([badParent, { ...b1, parentContainerBlockId: 'p' }], []).valid,
    ).toBe(false);
  });

  it('handles empty and marker-only DAGs with zero extent, finite clamped lookups, and zero division by zero', () => {
    const emptyMap: PiecewiseTimeMap = buildPiecewiseTimeMap([]);
    expect(emptyMap.totalAxisPx).toBe(0);
    expect(emptyMap.totalPlaybackMsAt3x).toBe(0);
    expect(emptyMap.segments).toEqual([]);
    expect(mapSimMsToAxisPx(emptyMap, 12345)).toBe(0);
    expect(mapAxisPxToSimMs(emptyMap, 50)).toBe(0);
    expect(mapSimMsToPlaybackMs(emptyMap, 12345)).toBe(0);
    expect(mapPlaybackMsToSimMs(emptyMap, 50)).toBe(0);

    const t0 = Date.UTC(2026, 11, 5, 10, 0, 0);
    const markerOnly = buildPiecewiseTimeMap([
      makeBlock({ blockId: 'm1', startMs: t0, endMs: t0, isMilestone: true }),
      makeBlock({ blockId: 'm2', startMs: t0 + 5000, endMs: t0 + 5000, isMilestone: true }),
    ]);
    expect(markerOnly.totalAxisPx).toBe(0);
    expect(markerOnly.totalPlaybackMsAt3x).toBe(0);
    expect(markerOnly.markerSimMs).toEqual([t0, t0 + 5000]);
    expect(mapSimMsToAxisPx(markerOnly, t0 + 2500)).toBe(0);
    expect(mapAxisPxToSimMs(markerOnly, 10)).toBe(t0);

    expect(() => buildPiecewiseTimeMap([], { minSpanPx: 0 })).toThrow(RangeError);
    expect(() => mapSimMsToAxisPx(markerOnly, Number.NaN)).toThrow(RangeError);
    expect(() => mapAxisPxToSimMs(markerOnly, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('implements exact active/short-idle/idle-fold thresholds (>120s only), container exclusion, proportional interior markers, and exact invertibility', () => {
    expect(IDLE_FOLD_THRESHOLD_MS).toBe(120_000);
    expect(IDLE_FOLD_WIDTH_PX).toBe(24);
    expect(IDLE_FOLD_PLAYBACK_3X_MS).toBe(350);

    const t0 = Date.UTC(2026, 11, 5, 10, 0, 0);
    // Boundary test: exact 120_000 ms gap is short_idle, NOT idle_fold
    const exact120sMap = buildPiecewiseTimeMap([
      makeBlock({ blockId: 'a', startMs: t0, endMs: t0 + 10_000 }),
      makeBlock({ blockId: 'b', startMs: t0 + 130_000, endMs: t0 + 140_000 }),
    ]);
    expect(exact120sMap.segments.map((s) => s.kind)).toEqual(['active', 'short_idle', 'active']);
    const shortIdleSeg: PiecewiseTimeSpan = exact120sMap.segments[1];
    const expectedShortPx = Math.max(1, (16 * Math.log1p(120)) / 2);
    expect(shortIdleSeg.axisEndPx - shortIdleSeg.axisStartPx).toBeCloseTo(expectedShortPx, 10);
    expect(shortIdleSeg.playbackEndMs - shortIdleSeg.playbackStartMs).toBe(
      Math.max(1, Math.round(12 * expectedShortPx)),
    );

    // Boundary test: 120_001 ms gap becomes ONE idle_fold (24px, 350ms), ignoring grouping container and splitting across interior markers
    const longIdleWithMarkers = buildPiecewiseTimeMap([
      makeBlock({ blockId: 'container', startMs: t0, endMs: t0 + 360_000, isContainer: true }),
      makeBlock({ blockId: 's1', startMs: t0, endMs: t0 + 10_000 }),
      makeBlock({ blockId: 'm_a', startMs: t0 + 110_000, endMs: t0 + 110_000, isMilestone: true }),
      makeBlock({ blockId: 'm_b', startMs: t0 + 210_000, endMs: t0 + 210_000, isMilestone: true }),
      makeBlock({ blockId: 's2', startMs: t0 + 310_000, endMs: t0 + 360_000 }),
    ]);
    expect(longIdleWithMarkers.segments.map((s) => s.kind)).toEqual([
      'active',
      'idle_fold',
      'idle_fold',
      'idle_fold',
      'active',
    ]);
    const foldSegs = longIdleWithMarkers.segments.filter((s) => s.kind === 'idle_fold');
    const foldGroups = new Set(foldSegs.map((s) => s.foldGroupId));
    expect(foldGroups.size).toBe(1);
    const foldAxisTotal = foldSegs.reduce((acc, s) => acc + (s.axisEndPx - s.axisStartPx), 0);
    const foldPlayTotal = foldSegs.reduce((acc, s) => acc + (s.playbackEndMs - s.playbackStartMs), 0);
    expect(foldAxisTotal).toBeCloseTo(24, 10);
    expect(foldPlayTotal).toBeCloseTo(350, 10);
    // Fractional axisEndPx preserved (no mid-sweep rounding)
    const firstActiveWidth = Math.max(16, 16 * Math.log1p(10));
    expect(longIdleWithMarkers.segments[0].axisEndPx).toBeCloseTo(firstActiveWidth, 10);

    // Exact 120_001ms single-span fold test
    const oneOver = buildPiecewiseTimeMap([
      makeBlock({ blockId: 'x1', startMs: t0, endMs: t0 + 1_000 }),
      makeBlock({ blockId: 'x2', startMs: t0 + 121_001, endMs: t0 + 122_001 }),
    ]);
    expect(oneOver.segments.map((s) => s.kind)).toEqual(['active', 'idle_fold', 'active']);

    // Monotonicity & round-trip invertibility across all 6 compiled Factory Threads
    for (const seed of NAS_FACTORY_THREAD_SEEDS) {
      const thread = compileRecordedFactoryThread(seed);
      expect(thread.dag).toBeDefined();
      const tm = thread.dag!.timeMap;
      expect(tm.segments.length).toBeGreaterThan(0);

      let prevPx = -Infinity;
      let prevPb = -Infinity;
      const samples = 40;
      for (let i = 0; i <= samples; i++) {
        const simMs = tm.simStartMs + (i / samples) * tm.totalSimMs;
        const px = mapSimMsToAxisPx(tm, simMs);
        const pb = mapSimMsToPlaybackMs(tm, simMs);
        expect(px).toBeGreaterThanOrEqual(prevPx - 1e-9);
        expect(pb).toBeGreaterThanOrEqual(prevPb - 1e-9);
        expect(mapAxisPxToSimMs(tm, px)).toBeCloseTo(simMs, 3);
        expect(mapPlaybackMsToSimMs(tm, pb)).toBeCloseTo(simMs, 2);
        prevPx = px;
        prevPb = pb;
      }
      // Out-of-range clamping
      expect(mapSimMsToAxisPx(tm, tm.simStartMs - 10_000)).toBe(0);
      expect(mapSimMsToAxisPx(tm, tm.simEndMs + 10_000)).toBeCloseTo(tm.totalAxisPx, 10);
    }
  });

  it('calibrates human-comprehension active segment durations on factory-14 without altering axis geometry or idle-fold timing', () => {
    const seed14 = NAS_FACTORY_THREAD_SEEDS.find((s) => s.threadId === 'factory-14')!;
    expect(seed14).toBeDefined();
    const thread14 = compileRecordedFactoryThread(seed14);
    const dag = thread14.dag!;
    const tm = dag.timeMap;

    // 1. Every positive non-container, non-milestone block has >= 4800ms at 1x and >= 2400ms at 2x
    const positiveBlocks = dag.blocks.filter((b) => {
      if (b.isContainer || b.isMilestone) return false;
      return Date.parse(b.endedAt) > Date.parse(b.startedAt);
    });
    expect(positiveBlocks.length).toBeGreaterThan(0);

    for (const block of positiveBlocks) {
      const startMs = Date.parse(block.startedAt);
      const endMs = Date.parse(block.endedAt);
      const play3xMs = mapSimMsToPlaybackMs(tm, endMs) - mapSimMsToPlaybackMs(tm, startMs);
      const wall1xMs = play3xMs * 3;
      const wall2xMs = play3xMs * 1.5;
      expect(wall1xMs, `${block.blockId} 1x wall duration`).toBeGreaterThanOrEqual(4800);
      expect(wall2xMs, `${block.blockId} 2x wall duration`).toBeGreaterThanOrEqual(2400);
    }

    // 2. Axis geometry & idle_fold / short_idle rules remain untouched
    expect(IDLE_FOLD_PLAYBACK_3X_MS).toBe(350);
    let expectedTotalAxisPx = 0;
    let activeFoldGroupId: string | undefined;
    for (const seg of tm.segments) {
      const simDur = seg.simEndMs - seg.simStartMs;
      const segAxisPx = seg.axisEndPx - seg.axisStartPx;
      expectedTotalAxisPx += segAxisPx;
      if (seg.kind === 'active') {
        expect(segAxisPx).toBeCloseTo(Math.max(tm.minSpanPx, 16 * Math.log1p(simDur / 1000)), 8);
      } else if (seg.kind === 'short_idle') {
        const expectedPx = Math.max(1, (16 * Math.log1p(simDur / 1000)) / 2);
        expect(segAxisPx).toBeCloseTo(expectedPx, 8);
        expect(seg.playbackEndMs - seg.playbackStartMs).toBe(Math.max(1, Math.round(12 * expectedPx)));
      } else {
        activeFoldGroupId = seg.foldGroupId;
        expect(activeFoldGroupId).toBeDefined();
      }
      // Strict segment boundary & midpoint invertibility
      const midSimMs = (seg.simStartMs + seg.simEndMs) / 2;
      const midPbMs = mapSimMsToPlaybackMs(tm, midSimMs);
      expect(mapPlaybackMsToSimMs(tm, midPbMs)).toBeCloseTo(midSimMs, 2);
    }
    expect(tm.totalAxisPx).toBeCloseTo(expectedTotalAxisPx, 8);
  });

  it('produces identical workingStage and focusCamera across checkpoints disabled / stride 1 / stride 16 and random scrub patterns', () => {
    const initialSnapshot = makeMegaSnapshot();
    const t0 = Date.UTC(2026, 11, 5, 9, 0, 0);
    const cast: AgentId[] = ['ara', 'miro', 'zoe', 'kai', 'leo'];
    const blocks: DagTrackBlock[] = [];
    const eventsByBlockId = new Map<string, RuntimeEvent>();

    // Construct a 24-block (40+ boundary) concurrent multi-track DAG
    for (let i = 0; i < 24; i++) {
      const s = t0 + i * 25_000;
      const e = s + (i % 5 === 0 ? 0 : 40_000);
      const actor = cast[i % cast.length];
      const blockId = `syn-${String(i + 1).padStart(2, '0')}`;
      const evType =
        i === 0
          ? 'run.started'
          : i === 23
            ? 'output.archived'
            : i % 6 === 3
              ? 'dossier.relayed'
              : i % 6 === 4
                ? 'qa.completed'
                : 'tool.invoked';

      blocks.push(
        makeBlock({
          blockId,
          trackAgentId: actor,
          role: actor === 'ara' ? 'orchestrator' : actor === 'miro' ? 'strategist' : actor === 'zoe' ? 'creator' : actor === 'kai' ? 'builder' : 'auditor',
          eventType: evType,
          phase: evType === 'output.archived' ? 'outbox_seal' : evType === 'qa.completed' ? 'audit' : 'dossier_receipt',
          startMs: s,
          endMs: e,
          isMilestone: s === e,
          fromAgentId: actor,
          toAgentId: evType === 'dossier.relayed' ? cast[(i + 1) % cast.length] : undefined,
          targetAgentId: evType === 'qa.completed' ? 'kai' : undefined,
          verdict: evType === 'qa.completed' ? 'PASS' : undefined,
          outputKind: evType === 'output.archived' ? 'code_pr' : undefined,
        }),
      );
      eventsByBlockId.set(blockId, {
        runId: 'thread-test',
        ts: new Date(e).toISOString(),
        event: evType,
        agentId: actor,
        from: actor,
        ...(evType === 'dossier.relayed' ? { to: cast[(i + 1) % cast.length], dossierKind: 'dossier' } : {}),
        ...(evType === 'qa.completed' ? { verdict: 'PASS', targetAgentId: 'kai' } : {}),
        ...(evType === 'output.archived' ? { title: 'Outbox PR', outputKind: 'code_pr', qaVerified: true } : {}),
      } as RuntimeEvent);
    }

    const dag: StudioThreadDag = buildStudioThreadDag({
      timelineId: 'thread-test',
      revision: 1,
      blocks,
      causalEdges: [],
    });

    expect(dag.timeMap.boundariesSimMs.length).toBeGreaterThanOrEqual(24);
    expect(() =>
      compileDagReplayPlan({ initialSnapshot, castOrder: cast, dag, eventsByBlockId, snapshotEveryNSpans: 0 }),
    ).toThrow(RangeError);
    expect(() =>
      compileDagReplayPlan({ initialSnapshot, castOrder: cast, dag, eventsByBlockId, snapshotEveryNSpans: 1.5 }),
    ).toThrow(RangeError);

    const planNoCp = compileDagReplayPlan({
      initialSnapshot,
      castOrder: cast,
      dag,
      eventsByBlockId,
      disableCheckpoints: true,
    });
    const planStride1 = compileDagReplayPlan({
      initialSnapshot,
      castOrder: cast,
      dag,
      eventsByBlockId,
      snapshotEveryNSpans: 1,
    });
    const planStride16 = compileDagReplayPlan({
      initialSnapshot,
      castOrder: cast,
      dag,
      eventsByBlockId,
      snapshotEveryNSpans: DEFAULT_SNAPSHOT_EVERY_N_SPANS,
    });

    const ratios = [0, 0.5, 1, 0.5, 0, 0.17, 0.83, 0.41, 1];
    for (const r of ratios) {
      const simMs = dag.timeMap.simStartMs + r * dag.timeMap.totalSimMs;
      const evalNoCp = evaluateDagAtPlayhead(planNoCp, simMs);
      const evalStride1 = evaluateDagAtPlayhead(planStride1, simMs);
      const evalStride16 = evaluateDagAtPlayhead(planStride16, simMs);
      expect(evalStride1.workingStage).toEqual(evalNoCp.workingStage);
      expect(evalStride16.workingStage).toEqual(evalNoCp.workingStage);
      expect(evalStride16.focusCamera).toEqual(evalNoCp.focusCamera);
    }

    // Verify checkpoint equivalence + terminal settlement on factory-14
    const f14Thread = compileRecordedFactoryThread(NAS_FACTORY_THREAD_SEEDS[0]);
    const f14NoCp = compileThreadDagReplayPlan(f14Thread, { disableCheckpoints: true })!;
    const f14Default = compileThreadDagReplayPlan(f14Thread, { snapshotEveryNSpans: 16 })!;
    for (const frac of [0, 0.25, 0.5, 0.75, 1, 0.5, 0]) {
      const t = f14Default.timeMap.simStartMs + frac * f14Default.timeMap.totalSimMs;
      expect(evaluateDagAtPlayhead(f14Default, t).workingStage).toEqual(
        evaluateDagAtPlayhead(f14NoCp, t).workingStage,
      );
    }

    const terminal = evaluateDagAtPlayhead(f14Default, f14Default.timeMap.simEndMs + 50_000);
    expect(terminal.activeBlockIds).toEqual([]);
    expect(terminal.workingStage.ephemeralProps).toEqual([]);
    expect(terminal.workingStage.spotlight).toBeNull();
    expect(terminal.workingStage.archivedOutputCount).toBe(f14Thread.prNumber);
    expect(evaluateSettledDagThread(f14Thread)).toEqual(
      evaluateDagAtPlayhead(f14NoCp, f14NoCp.timeMap.simEndMs, { isReplay: false }).workingStage,
    );
    expect(() => evaluateDagAtPlayhead(f14Default, Number.NaN)).toThrow(RangeError);
  });

  it('resolves same-actor collision priority (NEEDS YOU > gate/review > primary) and executes concurrent tracks without overwriting', () => {
    const t0 = Date.UTC(2026, 11, 5, 11, 0, 0);
    const cast: AgentId[] = ['ara', 'zoe', 'kai', 'leo'];
    const initialSnapshot = makeMegaSnapshot(cast);

    const blocks: DagTrackBlock[] = [
      // Leo executes overlapping QA review AND NEEDS YOU gate while Zoe runs parallel task
      makeBlock({
        blockId: 'zoe-work',
        trackAgentId: 'zoe',
        role: 'creator',
        eventType: 'tool.invoked',
        startMs: t0,
        endMs: t0 + 60_000,
      }),
      makeBlock({
        blockId: 'leo-qa',
        trackAgentId: 'leo',
        role: 'auditor',
        eventType: 'qa.completed',
        startMs: t0,
        endMs: t0 + 60_000,
        targetAgentId: 'kai',
        verdict: 'REVISE',
      }),
      makeBlock({
        blockId: 'leo-gate',
        trackAgentId: 'leo',
        role: 'auditor',
        eventType: 'hitl.requested',
        startMs: t0 + 10_000,
        endMs: t0 + 50_000,
      }),
    ];

    const dag = buildStudioThreadDag({ timelineId: 'prio-test', revision: 1, blocks });
    const eventsByBlockId = new Map<string, RuntimeEvent>([
      ['zoe-work', { runId: 'prio-test', ts: new Date(t0 + 60_000).toISOString(), event: 'tool.invoked', agentId: 'zoe', tool: 'figma_read' }],
      ['leo-qa', { runId: 'prio-test', ts: new Date(t0 + 60_000).toISOString(), event: 'qa.completed', agentId: 'leo', targetAgentId: 'kai', verdict: 'REVISE' }],
      ['leo-gate', { runId: 'prio-test', ts: new Date(t0 + 50_000).toISOString(), event: 'hitl.requested', agentId: 'leo', gateId: 'g1', gateKind: 'spec_signoff', title: 'Gate', summary: 'Approve' }],
    ]);

    const plan = compileDagReplayPlan({ initialSnapshot, castOrder: cast, dag, eventsByBlockId });
    const atOverlap = evaluateDagAtPlayhead(plan, t0 + 25_000);
    expect(atOverlap.activeAgentIds).toEqual(['zoe', 'leo']);
    expect(atOverlap.workingStage.postureRings.some((r) => r.agentId === 'leo' && r.tone === 'needs_you')).toBe(true);
    expect(atOverlap.workingStage.agents.leo.status).toBe('NEEDS YOU');
  });

  it('holds Gate 2 pending (NEEDS YOU, zero APPROVED/output_case) across wait midpoint 2026-12-01T12:40:00Z on factory-14 and resolves strictly at >= decisionTs', () => {
    const f14Thread = compileRecordedFactoryThread(NAS_FACTORY_THREAD_SEEDS[0]);
    const planNoCp = compileThreadDagReplayPlan(f14Thread, { disableCheckpoints: true })!;
    const planStride1 = compileThreadDagReplayPlan(f14Thread, { snapshotEveryNSpans: 1 })!;
    const planStride16 = compileThreadDagReplayPlan(f14Thread, { snapshotEveryNSpans: 16 })!;

    const blocks = f14Thread.dag!.blocks;
    const gateReq = blocks.find((b) => b.eventType === 'hitl.requested')!;
    const gateRes = blocks.find((b) => b.eventType === 'hitl.resolved')!;
    expect(gateReq).toBeDefined();
    expect(gateRes).toBeDefined();

    const gateWaitStart = Date.parse(gateReq.startedAt);
    const decisionTs = Date.parse(gateRes.startedAt);
    expect(Date.parse(gateReq.endedAt)).toBe(decisionTs);
    expect(Date.parse(gateRes.endedAt)).toBe(decisionTs);
    expect(gateRes.durationMs).toBe(0);
    expect(gateRes.isMilestone).toBe(true);
    expect(decisionTs - gateWaitStart).toBeGreaterThan(30 * 60_000);

    const midpointMs = Date.parse('2026-12-01T12:40:00.000Z');
    expect(midpointMs).toBeGreaterThan(gateWaitStart);
    expect(midpointMs).toBeLessThan(decisionTs);

    for (const sampleMs of [midpointMs, decisionTs - 1]) {
      const noCpEval = evaluateDagAtPlayhead(planNoCp, sampleMs);
      const stride1Eval = evaluateDagAtPlayhead(planStride1, sampleMs);
      const stride16Eval = evaluateDagAtPlayhead(planStride16, sampleMs);

      expect(stride1Eval.workingStage).toEqual(noCpEval.workingStage);
      expect(stride16Eval.workingStage).toEqual(noCpEval.workingStage);
      expect(stride16Eval.activeBlockIds).toContain(gateReq.blockId);
      expect(stride16Eval.activeBlockIds).not.toContain(gateRes.blockId);
      expect(stride16Eval.settledBlockIds).not.toContain(gateRes.blockId);

      expect(stride16Eval.workingStage.agents.ara.status).toBe('NEEDS YOU');
      expect(stride16Eval.workingStage.carriedByAgent.ara?.kind).toBe('dossier_review');
      expect(
        stride16Eval.workingStage.postureRings.some(
          (r) => r.agentId === 'ara' && r.tone === 'needs_you',
        ),
      ).toBe(true);
      expect(
        stride16Eval.workingStage.postureRings.some((r) => r.tone === 'approved_seal'),
      ).toBe(false);
    }

    const atDecisionNoCp = evaluateDagAtPlayhead(planNoCp, decisionTs);
    const atDecisionStride1 = evaluateDagAtPlayhead(planStride1, decisionTs);
    const atDecisionStride16 = evaluateDagAtPlayhead(planStride16, decisionTs);

    expect(atDecisionStride1.workingStage).toEqual(atDecisionNoCp.workingStage);
    expect(atDecisionStride16.workingStage).toEqual(atDecisionNoCp.workingStage);
    expect(atDecisionStride16.settledBlockIds).toContain(gateReq.blockId);
    expect(atDecisionStride16.settledBlockIds).toContain(gateRes.blockId);
    expect(atDecisionStride16.activeBlockIds).not.toContain(gateReq.blockId);
    expect(atDecisionStride16.workingStage.agents.ara.status).toBe('APPROVED');
    expect(atDecisionStride16.workingStage.carriedByAgent.ara?.kind).toBe('output_case');
    expect(
      atDecisionStride16.workingStage.postureRings.some(
        (r) => r.agentId === 'ara' && r.tone === 'needs_you',
      ),
    ).toBe(false);
    expect(
      atDecisionStride16.workingStage.postureRings.some(
        (r) => r.agentId === 'ara' && r.tone === 'approved_seal',
      ),
    ).toBe(true);
  });

  it('preserves pending NEEDS YOU before decisionTs and applies approved vs revisions_requested strictly at >= decisionTs', () => {
    const t0 = Date.UTC(2026, 11, 5, 14, 0, 0);
    const cast: AgentId[] = ['ara', 'kai'];
    const initialSnapshot = makeMegaSnapshot(cast);
    const waitStart = t0 + 10_000;
    const decisionTs = t0 + 110_000;

    for (const decision of ['approved', 'revisions_requested'] as const) {
      const blocks: DagTrackBlock[] = [
        makeBlock({
          blockId: 'g-start',
          trackAgentId: 'ara',
          role: 'orchestrator',
          phase: 'kickoff',
          eventType: 'run.started',
          startMs: t0,
          endMs: waitStart,
        }),
        makeBlock({
          blockId: 'g-req',
          trackAgentId: 'ara',
          role: 'orchestrator',
          phase: 'gate',
          eventType: 'hitl.requested',
          startMs: waitStart,
          endMs: decisionTs,
        }),
        makeBlock({
          blockId: 'g-res',
          trackAgentId: 'ara',
          role: 'orchestrator',
          phase: 'gate',
          eventType: 'hitl.resolved',
          decision,
          startMs: decisionTs,
          endMs: decisionTs,
          isMilestone: true,
        }),
      ];

      const eventsByBlockId = new Map<string, RuntimeEvent>([
        ['g-start', { runId: 'gate-dec', ts: new Date(waitStart).toISOString(), event: 'run.started', agentId: 'ara' }],
        ['g-req', { runId: 'gate-dec', ts: new Date(waitStart).toISOString(), event: 'hitl.requested', agentId: 'ara', gateId: 'g1', gateKind: 'merge_signoff', title: 'Gate', summary: 'Approve' }],
        ['g-res', { runId: 'gate-dec', ts: new Date(decisionTs).toISOString(), event: 'hitl.resolved', agentId: 'ara', gateId: 'g1', decision }],
      ]);

      const dag = buildStudioThreadDag({ timelineId: 'gate-dec', revision: 1, blocks });
      const plan = compileDagReplayPlan({ initialSnapshot, castOrder: cast, dag, eventsByBlockId });

      const midEval = evaluateDagAtPlayhead(plan, t0 + 60_000);
      expect(midEval.workingStage.agents.ara.status).toBe('NEEDS YOU');
      expect(midEval.workingStage.carriedByAgent.ara?.kind).toBe('dossier_review');
      expect(midEval.workingStage.postureRings.some((r) => r.agentId === 'ara' && r.tone === 'needs_you')).toBe(true);
      expect(midEval.workingStage.postureRings.some((r) => r.tone === 'approved_seal')).toBe(false);

      const decEval = evaluateDagAtPlayhead(plan, decisionTs);
      expect(decEval.workingStage.postureRings.some((r) => r.agentId === 'ara' && r.tone === 'needs_you')).toBe(false);
      if (decision === 'approved') {
        expect(decEval.workingStage.agents.ara.status).toBe('APPROVED');
        expect(decEval.workingStage.carriedByAgent.ara?.kind).toBe('output_case');
        expect(decEval.workingStage.postureRings.some((r) => r.agentId === 'ara' && r.tone === 'approved_seal')).toBe(true);
      } else {
        expect(decEval.workingStage.agents.ara.status).toBe('REVISING DRAFT');
        expect(decEval.workingStage.carriedByAgent.ara).toBeUndefined();
        expect(decEval.workingStage.postureRings.some((r) => r.tone === 'approved_seal')).toBe(false);
      }
    }
  });
});

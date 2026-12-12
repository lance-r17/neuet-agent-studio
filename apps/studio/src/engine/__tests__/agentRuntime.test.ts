import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createGlossaryMatcher,
  type GlossaryException,
} from '../../../../../scripts/lib/glossary-guard.mjs';
import { isTextEntryElementFocused } from '../../components/mobile/MobileShell';
import { createWorkspaceStore } from '../../store/createWorkspaceStore';
import {
  type AgentRuntimeAdapter,
  clampApprovalCardPosition,
  FACTORY_SPRINT_LOADOUTS,
  isKnownFactoryReplayId,
  isKnownScenarioPresetId,
  SCENARIO_CATALOG,
} from '../agentRuntime';
import { createDefaultLoadout } from '../catalog';
import {
  FACTORY_REPLAY_DESCRIPTORS,
  getAllFactoryTraces,
  getFactoryTraceByIssue,
  resolveFactoryReplayIssueNumber,
  sanitizeTraceText,
} from '../factoryTraceLoader';
import { ALL_VECTOR_ICON_IDS } from '../icons';
import { MockScenarioAdapter } from '../mockScenarioAdapter';
import { validateAgentLoadout } from '../roles';
import type { RuntimeEvent, RuntimeEventType, ScenarioPresetId } from '../types';

const CJK_RE = /[\u3400-\u9fff]/;

const ZERO_EMOJI_RE = new RegExp(
  [
    '[\\u{1F000}-\\u{1FAFF}]',
    '[\\u2600-\\u27BF]',
    '[\\u2B00-\\u2BFF]',
    '[\\uFE0F\\u200D]',
    '[\\u2713\\u2715\\u2726\\u25CF\\u25CB\\u2600\\u2615\\u26A0\\u26A1\\u2190\\u2192\\u21BB\\u23F0\\u{1F504}]',
  ].join('|'),
  'u',
);

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CURRENT_DIR, '../../../../..');
const GLOSSARY_MATCHER = createGlossaryMatcher(
  fs.readFileSync(path.join(REPO_ROOT, 'GLOSSARY.md'), 'utf8'),
);

/**
 * Narrow span-contained exceptions for verified legitimate English / sanitized technical nouns
 * in SCENARIO_CATALOG, MockScenarioAdapter, and archived historical trace summaries.
 */
const RUNTIME_COPY_EXCEPTIONS: GlossaryException[] = [
  {
    id: 'runtime-sandbox-build',
    term: 'build',
    pattern: /\b(?:sandbox build|Container Sandbox build|UI \+ Engine build cycle|Container Sandbox Build & Test)\b/g,
    contexts: [
      'SCENARIO_CATALOG.full_stack_feature.description',
      /^mock:/,
    ],
    reason: 'Software compilation/sandbox build terminology.',
  },
  {
    id: 'runtime-marketing-channels',
    term: 'channel',
    pattern:
      /\b(?:Multi-Channel Copy|Primary Channels|Channel Telemetry|channel funnel|Channel Funnel Dossier|channel schedules)\b/gi,
    contexts: [/^mock:/],
    reason: 'Marketing distribution channels in launch_campaign scenario.',
  },
  {
    id: 'runtime-prop-contracts',
    term: 'prop',
    pattern: /\bprop contracts\b/g,
    contexts: ['mock:tool.invoked:summary'],
    reason: 'Canonical React/Prop contracts in launch_campaign builder summary.',
  },
  {
    id: 'trace-historical-stage-build-terms',
    term: 'build',
    pattern:
      /\b(?:build complete|build phases|Stage 2 solo build|solo build|Pair Build|Build & QA|Build 4 presentational|typecheck\/build|e2e\/build|e2e \(desktop\+mobile\)\/build)\b/gi,
    contexts: [/^issue-\d+\.jsonl:/, /^mock:/],
    reason: 'Engineering software build action in archived sprint trace summaries.',
  },
  {
    id: 'trace-historical-space-edit',
    term: 'space',
    pattern: /\b(?:Space Edit|space-edit)\b/g,
    contexts: [/^issue-\d+\.jsonl:/, /^mock:/],
    reason: 'Existing Studio Room Module editing mode label and ?scene= identifier.',
  },
  {
    id: 'trace-historical-desktop-build-panel',
    term: 'build',
    pattern: /\bdesktop-build-panel\b/g,
    contexts: [/^issue-\d+\.jsonl:/, /^mock:/],
    reason: 'Exact existing DOM data-testid referenced in historical Issue #18 audit summary.',
  },
  {
    id: 'trace-historical-topheader-chatrooms',
    term: 'chat room',
    pattern: /\bretire TopHeader\/Chat Rooms\b/g,
    contexts: ['issue-18.jsonl:dossier.relayed:summary', /^mock:/],
    reason: 'Historical reference to retiring legacy Chat Rooms naming.',
  },
  {
    id: 'trace-historical-exhaustive-maps',
    term: 'map',
    pattern: /\b(?:4 exhaustive maps|SKIN MAP)\b/gi,
    contexts: ['issue-3.jsonl:task.assigned:summary', 'issue-3.jsonl:dossier.relayed:summary', 'issue-2.jsonl:dossier.relayed:summary', /^mock:/],
    reason: 'TypeScript Record mapping construct in archived trace summaries.',
  },
  {
    id: 'trace-historical-files-list',
    term: 'file',
    pattern:
      /\b(?:exact 2-file\/5-import|10 disjoint files|10 additive files|8 scoped docs\/contract Markdown files|8 Markdown files|exact 8-file diff|2 files changed|across 11 files|file-disjoint)\b/g,
    contexts: [/^issue-\d+\.jsonl:/, /^mock:/],
    reason: 'Source-code file counts in archived sprint trace summaries (distinct from Dossiers).',
  },
  {
    id: 'trace-historical-issue23-station',
    term: 'station',
    pattern: /\bstation plaques\b/g,
    contexts: ['issue-4.jsonl:qa.completed:summary', /^mock:/],
    reason: 'Refers to canonical Station UI plaques.',
  },
  {
    id: 'trace-historical-issue4-bubbles',
    term: 'bubble',
    pattern: /\bstage overhead status\b/g,
    contexts: [/^issue-\d+\.jsonl:/, /^mock:/],
    reason: 'Sanitized label for overhead Agent status.',
  },
  {
    id: 'trace-historical-issue14-user',
    term: 'user',
    pattern: /\buser confirmation\b/g,
    contexts: [/^issue-\d+\.jsonl:/, /^mock:/],
    reason: 'Refers to human operator confirmation in archived trace.',
  },
];

const LEAKED_DOMAIN_PREFIX_RE = /\b(?:term|mcp|proto|role)_[a-z0-9_]+\b/;
const LEAKED_RAW_ROLE_ID_RE = /\b(?:orchestrator|builder|strategist|creator|auditor)\b/;
const LEAKED_SNAKE_STATE_RE =
  /\b(?:awaiting_approval|pre_publish|spec_signoff|merge_signoff)\b/;

const ALL_EVENT_TYPES: readonly RuntimeEventType[] = [
  'run.started',
  'task.assigned',
  'tool.invoked',
  'dossier.relayed',
  'qa.completed',
  'hitl.requested',
  'hitl.resolved',
  'output.archived',
];

const ALL_SCENARIO_IDS: readonly ScenarioPresetId[] = SCENARIO_CATALOG.map((item) => item.id);

function assertCleanVisibleCopy(value: string, context: string): void {
  expect(CJK_RE.test(value), `Zero CJK in ${context}: "${value}"`).toBe(false);
  expect(ZERO_EMOJI_RE.test(value), `Zero emoji/dingbat in ${context}: "${value}"`).toBe(false);
  expect(
    GLOSSARY_MATCHER.findMatches(value, { context, exceptions: RUNTIME_COPY_EXCEPTIONS }),
    `Zero banned GLOSSARY words in ${context}: "${value}"`,
  ).toEqual([]);
  expect(
    LEAKED_DOMAIN_PREFIX_RE.test(value),
    `Zero leaked term_/mcp_/proto_/role_ IDs in ${context}: "${value}"`,
  ).toBe(false);
  expect(
    LEAKED_RAW_ROLE_ID_RE.test(value),
    `Zero leaked lowercase RoleId in ${context}: "${value}"`,
  ).toBe(false);
  expect(
    LEAKED_SNAKE_STATE_RE.test(value),
    `Zero leaked snake_case gate/status tokens in ${context}: "${value}"`,
  ).toBe(false);
  for (const iconId of ALL_VECTOR_ICON_IDS) {
    expect(
      value.includes(iconId),
      `Zero leaked VectorIconId "${iconId}" in ${context}: "${value}"`,
    ).toBe(false);
  }
  for (const evType of ALL_EVENT_TYPES) {
    expect(
      value.includes(evType),
      `Zero leaked RuntimeEventType "${evType}" in ${context}: "${value}"`,
    ).toBe(false);
  }
  for (const scId of ALL_SCENARIO_IDS) {
    expect(
      value.includes(scId),
      `Zero leaked ScenarioPresetId "${scId}" in ${context}: "${value}"`,
    ).toBe(false);
  }
}

describe('ADR-0002 AgentRuntimeAdapter & MockScenarioAdapter', () => {
  it('drives launch_campaign deterministically through all 8 ADR-0002 events, revisions_requested loop, and approved Output #9 archival', () => {
    const adapter: AgentRuntimeAdapter = new MockScenarioAdapter();
    const received: RuntimeEvent[] = [];
    const unsub = adapter.subscribe((ev) => received.push(ev));

    try {
      expect(adapter.mode).toBe('mock');
      const runId = adapter.startRun({
        scenarioId: 'launch_campaign',
        nextOutputNumber: 9,
        degradedOutboxFallback: false,
      });
      expect(runId).toMatch(/^run_/);
      expect(received).toHaveLength(1);
      expect(received[0].event).toBe('run.started');

      // Advance via advanceByMs without React timers until paused at hitl.requested
      let ticks = 0;
      while (adapter.advanceByMs?.(300) && ticks < 40) {
        ticks += 1;
      }
      expect(adapter.advanceByMs?.(300)).toBe(false);

      const preGateTypes = received.map((e) => e.event);
      expect(preGateTypes).toContain('run.started');
      expect(preGateTypes).toContain('task.assigned');
      expect(preGateTypes).toContain('tool.invoked');
      expect(preGateTypes).toContain('dossier.relayed');
      expect(preGateTypes).toContain('qa.completed');
      expect(received[received.length - 1].event).toBe('hitl.requested');

      const firstGate = received[received.length - 1];
      if (firstGate.event !== 'hitl.requested') {
        throw new Error('Expected hitl.requested');
      }
      expect(firstGate.from).toBe('miro');
      expect(firstGate.gateKind).toBe('pre_publish');
      expect(firstGate.qaVerified).toBe(true);

      // Request revisions -> loops draft update -> Ace QA PASS -> Revision v2 hitl.requested
      adapter.resolveApprovalGate({
        gateId: firstGate.gateId!,
        decision: 'revisions_requested',
        feedback: 'Highlight self-contained GitHub Pages zero-server mode',
      });
      while (adapter.flushNextStep?.()) {
        // step synchronously
      }

      const revGate = received[received.length - 1];
      expect(revGate.event).toBe('hitl.requested');
      if (revGate.event !== 'hitl.requested') {
        throw new Error('Expected Revision v2 hitl.requested');
      }
      expect(revGate.revisionCount).toBe(1);
      expect(revGate.title).toContain('Revision v2');
      expect(revGate.draftMarkdown).toContain('GitHub Pages zero-server mode');

      // Approve Revision v2 -> hitl.resolved + output.archived (OUTPUT #9)
      adapter.resolveApprovalGate({
        gateId: revGate.gateId!,
        decision: 'approved',
      });
      while (adapter.flushNextStep?.()) {
        // flush post-approval archival
      }

      const seenEventSet = new Set(received.map((e) => e.event));
      expect(Array.from(seenEventSet).sort()).toEqual([...ALL_EVENT_TYPES].sort());

      const finalEvent = received[received.length - 1];
      expect(finalEvent.event).toBe('output.archived');
      if (finalEvent.event === 'output.archived') {
        expect(finalEvent.outputNumber).toBe(9);
        expect(finalEvent.destinationLabel).toBe('Output Outbox (Arcade & Supply)');
        expect(finalEvent.degradedFallback).toBe(false);
      }
    } finally {
      unsub();
      adapter.dispose();
    }
  });

  it('exercises full_stack_feature REVISE -> PASS audit loop and custom @Agent prompt compilation with proto_hitl vs proto_handoff governance', () => {
    const adapter = new MockScenarioAdapter();
    const events: RuntimeEvent[] = [];
    adapter.subscribe((ev) => events.push(ev));

    try {
      adapter.startRun({
        scenarioId: 'full_stack_feature',
        nextOutputNumber: 9,
      });
      while (adapter.flushNextStep()) {
        // flush to merge_signoff gate
      }

      const qaEvents = events.filter(
        (e): e is Extract<RuntimeEvent, { event: 'qa.completed' }> => e.event === 'qa.completed',
      );
      expect(qaEvents.map((q) => q.verdict)).toEqual(['REVISE', 'PASS']);
      expect(events[events.length - 1]).toMatchObject({
        event: 'hitl.requested',
        gateKind: 'merge_signoff',
      });

      // Custom prompt targeting @Remi (proto_handoff, no proto_hitl) ships straight through output.archived without pausing
      events.length = 0;
      adapter.startRun({
        prompt: '@Remi Summarize Q4 conversion benchmarks',
        target: 'squad',
        nextOutputNumber: 10,
        degradedOutboxFallback: true,
      });
      while (adapter.flushNextStep()) {
        // flush all steps
      }
      expect(events.some((e) => e.event === 'hitl.requested')).toBe(false);
      const lastRemi = events[events.length - 1];
      expect(lastRemi).toMatchObject({
        event: 'output.archived',
        from: 'remi',
        outputNumber: 10,
        destinationLabel: 'Command Desk (Compact Floorplan Fallback)',
        degradedFallback: true,
      });

      // Custom prompt targeting @Miro (proto_hitl) pauses at pre_publish Approval Gate
      events.length = 0;
      adapter.startRun({
        prompt: '@Miro Write launch announcement headline',
        target: 'squad',
        nextOutputNumber: 11,
      });
      while (adapter.flushNextStep()) {
        // flush to gate
      }
      expect(events[events.length - 1]).toMatchObject({
        event: 'hitl.requested',
        from: 'miro',
        gateKind: 'pre_publish',
      });
    } finally {
      adapter.dispose();
    }
  });
});

describe('Static Software Factory JSONL Trace Loader & Roster Loadout Overrides', () => {
  it('statically loads and normalizes all docs/factory/traces/issue-*.jsonl traces on disk including fallback-auditor and host aliases', () => {
    const tracesDir = path.join(REPO_ROOT, 'docs/factory/traces');
    const diskIssueNumbers = fs
      .readdirSync(tracesDir)
      .map((name) => /^issue-(\d+)\.jsonl$/.exec(name))
      .filter((m): m is RegExpExecArray => Boolean(m))
      .map((m) => Number(m[1]))
      .sort((a, b) => a - b);

    const allTraces = getAllFactoryTraces();
    expect(allTraces.length).toBeGreaterThanOrEqual(13);
    expect(allTraces).toHaveLength(diskIssueNumbers.length);
    expect(allTraces.map((t) => t.issueNumber)).toEqual(diskIssueNumbers);
    expect(diskIssueNumbers).toEqual(
      expect.arrayContaining([2, 3, 4, 5, 9, 12, 14, 16, 18, 20, 23, 27, 28]),
    );

    // Issue #4: REVISE -> PASS audit loop + PR #25 + Field Report #0009
    const trace4 = getFactoryTraceByIssue(4)!;
    expect(trace4).toBeDefined();
    expect(trace4.events[0].event).toBe('run.started');
    const qa4 = trace4.events.filter(
      (e): e is Extract<RuntimeEvent, { event: 'qa.completed' }> => e.event === 'qa.completed',
    );
    expect(qa4.map((q) => q.verdict)).toEqual(['REVISE', 'PASS']);
    expect(qa4.every((q) => q.from === 'leo')).toBe(true);
    expect(trace4.events.some((e) => e.event === 'output.archived' && e.pr === 25)).toBe(true);

    // Issue #18: 'fallback-auditor' maps cleanly to 'leo' with auditEngine: 'Fallback Auditor'
    const trace18 = getFactoryTraceByIssue(18)!;
    const qa18 = trace18.events.filter(
      (e): e is Extract<RuntimeEvent, { event: 'qa.completed' }> => e.event === 'qa.completed',
    );
    expect(qa18).toHaveLength(2);
    expect(qa18[0]).toMatchObject({
      from: 'leo',
      verdict: 'REVISE',
      auditEngine: 'Fallback Auditor',
    });
    expect(qa18[1]).toMatchObject({
      from: 'leo',
      verdict: 'PASS',
      auditEngine: 'Fallback Auditor',
    });

    // Issue #20: 'host' maps cleanly to 'ara' at Command Desk ('command')
    const trace20 = getFactoryTraceByIssue(20)!;
    const tool20 = trace20.events.find(
      (e): e is Extract<RuntimeEvent, { event: 'tool.invoked' }> => e.event === 'tool.invoked',
    );
    expect(tool20).toBeDefined();
    expect(tool20).toMatchObject({
      from: 'ara',
      agentId: 'ara',
      station: 'command',
    });
  });

  it('applies FACTORY_SPRINT_LOADOUTS during factory sprint replay and restores Studio Loadouts cleanly', () => {
    for (const [, ld] of Object.entries(FACTORY_SPRINT_LOADOUTS)) {
      expect(validateAgentLoadout(ld.role, ld.mcp, ld.protocol)).toEqual({ ok: true });
    }

    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      harness: { freeze: true },
    });

    try {
      // Studio defaults: miro is creator (proto_hitl), leo is orchestrator
      expect(store.getState().agentLoadouts.miro).toEqual(createDefaultLoadout('miro'));
      expect(store.getState().agentLoadouts.miro.role).toBe('creator');
      expect(store.getState().agentLoadouts.miro.protocol).toBe('proto_hitl');
      expect(store.getState().agentLoadouts.leo.role).toBe('orchestrator');
      expect(store.getState().factoryReplayActive).toBe(false);

      // Start factory_issue_4 replay -> overrides 5 NAS Roles (miro -> strategist, leo -> auditor)
      store.actions.runScenarioPreset('factory_issue_4');
      expect(store.getState().factoryReplayActive).toBe(true);
      expect(store.getState().agentLoadouts.miro).toEqual(FACTORY_SPRINT_LOADOUTS.miro);
      expect(store.getState().agentLoadouts.miro.role).toBe('strategist');
      expect(store.getState().agentLoadouts.leo.role).toBe('auditor');
      expect(store.getState().activeAgentIds).toEqual(
        expect.arrayContaining(['ara', 'miro', 'zoe', 'kai', 'leo']),
      );
      expect(store.getState().workflowRunStatus).toBe('awaiting_approval');
      expect(store.getState().pendingApprovalGate?.gateKind).toBe('merge_signoff');

      // Approve Gate 2 -> seals OUTPUT #9 with Field Report #0009
      store.actions.approvePendingGate();
      expect(store.getState().workflowRunStatus).toBe('completed');
      expect(store.getState().archivedOutputCount).toBe(9);
      expect(store.getState().archivedOutputs[0]).toMatchObject({
        number: 9,
        pr: 25,
        fieldReportPath: 'docs/factory/field-reports/0009-issue-4-spatial-loops-and-guards.md',
      });

      // Switching onto a non-factory preset restores Studio Loadouts internally
      store.actions.runScenarioPreset('launch_campaign');
      expect(store.getState().factoryReplayActive).toBe(false);
      expect(store.getState().agentLoadouts.miro).toEqual(createDefaultLoadout('miro'));
      expect(store.getState().agentLoadouts.leo).toEqual(createDefaultLoadout('leo'));
    } finally {
      store.dispose();
    }
  });

  it('replays factory_issue_23 & factory_issue_3 with zero mid-sprint zombie Approval Gate cards, full owner revision trace fidelity, and preserved revision feedback in archived Output Markdown', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      harness: { freeze: false },
    });

    try {
      // 1. Step factory_issue_3 one event at a time: historical Gate 1 (`issue-3.jsonl:3`) logs in Thread without mounting pendingApprovalGate
      store.actions.runScenarioPreset('factory_issue_3');
      const adapterRef = (store as unknown as { stepSimulation: (dt: number) => boolean });
      expect(adapterRef).toBeDefined();

      for (let frame = 0; frame < 40; frame++) {
        store.stepSimulation(0.2);
        const st = store.getState();
        if (st.pendingApprovalGate) {
          // Only the concluding Gate 2 merge_signoff (PR #22) may mount an interactive gate card
          expect(st.pendingApprovalGate.gateKind).toBe('merge_signoff');
          expect(st.pendingApprovalGate.title).toContain('PR #22');
          break;
        }
      }
      expect(store.getState().workflowRunStatus).toBe('awaiting_approval');

      // 2. Baseline factory_issue_23 replay -> verify exact 27 Thread entries (including all 3 owner Gate 2 revision events) & zero zombie cards
      store.actions.runScenarioPreset('factory_issue_23');
      let sawPausedGate23 = false;
      for (let step = 0; step < 60; step++) {
        store.stepSimulation(0.2);
        const st = store.getState();
        if (st.pendingApprovalGate) {
          expect(st.pendingApprovalGate.gateKind).toBe('merge_signoff');
          sawPausedGate23 = true;
          break;
        }
      }
      expect(sawPausedGate23).toBe(true);
      store.actions.approvePendingGate();

      for (let step = 0; step < 80; step++) {
        store.stepSimulation(0.2);
        // Line 19 (`engine_fallback` hitl.requested) must NEVER mount a zombie NEEDS YOU card during post-gate playback!
        expect(store.getState().pendingApprovalGate).toBeNull();
        if (store.getState().workflowRunStatus === 'completed') {
          break;
        }
      }

      expect(store.getState().workflowRunStatus).toBe('completed');
      const baselineEntries23 = store.getState().threadEntries;
      expect(baselineEntries23).toHaveLength(27);
      expect(
        baselineEntries23.some((e) => e.summary.includes('portrait height gap')),
      ).toBe(true);
      expect(
        baselineEntries23.some((e) => e.summary.includes('5.1 Hz 547<->749 oscillation')),
      ).toBe(true);
      expect(
        baselineEntries23.some((e) => e.summary.includes('WKWebView clips synthetic 749px')),
      ).toBe(true);

      // 3. Re-run factory_issue_23 through requestApprovalRevisions -> approvePendingGate -> verify revision notes propagate to archived Output Markdown
      store.actions.runScenarioPreset('factory_issue_23');
      for (let step = 0; step < 60; step++) {
        store.stepSimulation(0.2);
        if (store.getState().pendingApprovalGate) break;
      }
      expect(store.getState().workflowRunStatus).toBe('awaiting_approval');

      store.actions.requestApprovalRevisions('Confirm strict vv.height clip lock on Safari');
      expect(store.getState().pendingApprovalGate).toBeNull();
      for (let step = 0; step < 30; step++) {
        store.stepSimulation(0.2);
        if (store.getState().pendingApprovalGate) break;
      }
      expect(store.getState().pendingApprovalGate?.revisionCount).toBe(1);

      store.actions.approvePendingGate();
      for (let step = 0; step < 80; step++) {
        store.stepSimulation(0.2);
        expect(store.getState().pendingApprovalGate).toBeNull();
        if (store.getState().workflowRunStatus === 'completed') break;
      }

      expect(store.getState().workflowRunStatus).toBe('completed');
      const latestArchived = store.getState().archivedOutputs[0];
      expect(latestArchived.pr).toBe(24);
      expect(latestArchived.title).toContain('Revision v2');
      expect(latestArchived.markdownBody).toContain('Revision v2 Updates');
      expect(latestArchived.markdownBody).toContain(
        'Confirm strict vv.height clip lock on Safari',
      );
    } finally {
      store.dispose();
    }
  });
});

describe('Backfill #0008 & #0009: Relay Arrival Reaction, Compact Outbox Fallback, Soft-Keyboard Guard & Clamp Geometry', () => {
  it('triggers recipient bulb bubble + DOSSIER RECEIVED FX on Dossier arrival and records degraded fallback Output archival on lshape', () => {
    const store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'lshape',
    });

    try {
      store.actions.selectAgent('remi');
      store.actions.triggerDossierRelay({
        fromAgentId: 'remi',
        toAgentId: 'miro',
        kind: 'dossier',
        label: 'Funnel Research Dossier',
      });

      expect(store.getState().threadEntries).toHaveLength(1);
      expect(store.getState().threadEntries[0]).toMatchObject({
        eventType: 'dossier.relayed',
        fromAgentId: 'remi',
        toAgentId: 'miro',
        delivered: false,
      });

      // Step simulation until relay completes (progress >= 1)
      for (let i = 0; i < 12; i++) {
        store.stepSimulation(0.2);
      }

      expect(store.getState().activeDossierRelay).toBeNull();
      expect(store.getState().agents.miro.bubble).toBeNull();
      expect(store.getState().agents.miro.status).toBe('RECEIVED DOSSIER');
      expect(store.getState().threadEntries[0].delivered).toBe(true);
      expect(store.getState().floatingFx.some((fx) => fx.text === 'DOSSIER RECEIVED')).toBe(true);

      // Seal standalone Output on compact 3-room lshape -> Pitch Roundtable Compact Monument
      store.actions.triggerDossierRelay({
        fromAgentId: 'miro',
        kind: 'output',
      });
      for (let i = 0; i < 12; i++) {
        store.stepSimulation(0.2);
      }

      expect(store.getState().archivedOutputCount).toBe(9);
      expect(store.getState().archivedOutputs[0]).toMatchObject({
        number: 9,
        authorId: 'miro',
        destinationLabel: 'Output Outbox (Pitch Roundtable Compact)',
        degradedFallback: true,
      });

      // Removing Pitch leaves [cmd, lounge] -> Command Desk fallback
      store.actions.removeRoomAt(1, 0);
      store.actions.triggerDossierRelay({
        fromAgentId: 'miro',
        kind: 'output',
      });
      for (let i = 0; i < 12; i++) {
        store.stepSimulation(0.2);
      }

      expect(store.getState().archivedOutputCount).toBe(10);
      expect(store.getState().archivedOutputs[0]).toMatchObject({
        number: 10,
        authorId: 'miro',
        destinationLabel: 'Command Desk (Compact Floorplan Fallback)',
        degradedFallback: true,
      });

      // VSync dt=0 jitter guard: stepSimulation(0) returns true while workflowRunStatus === 'running'
      store.actions.setCommandMention('miro');
      store.actions.setCommandPrompt('Draft Q4 launch headline');
      store.actions.submitCommandPrompt();
      expect(store.getState().workflowRunStatus).toBe('running');
      expect(store.stepSimulation(0)).toBe(true);
    } finally {
      store.dispose();
    }
  });

  it('preserves NEEDS YOU status and null bubble across 60fps in-flight Dossier arrivals on launch_campaign and custom @Miro, and marks superseded relays delivered', () => {
    const store = createWorkspaceStore({
      autoAnimate: true,
      initialPreset: 'mega',
    });

    try {
      // 1. Superseded standalone relay marks earlier thread entry delivered: true immediately
      store.actions.triggerDossierRelay({
        fromAgentId: 'remi',
        toAgentId: 'ara',
        kind: 'dossier',
        label: 'First Relay Dossier',
      });
      const firstEntryId = store.getState().threadEntries[0].id;
      expect(store.getState().threadEntries[0].delivered).toBe(false);

      store.stepSimulation(0.2);
      store.actions.triggerDossierRelay({
        fromAgentId: 'luna',
        toAgentId: 'ara',
        kind: 'dossier',
        label: 'Second Relay Dossier',
      });
      const supersededFirst = store
        .getState()
        .threadEntries.find((item) => item.id === firstEntryId);
      expect(supersededFirst?.delivered).toBe(true);

      // 2. 60fps (1/60s * 400 frames) on launch_campaign: Miro holds status === 'NEEDS YOU' & bubble === null
      store.actions.runScenarioPreset('launch_campaign');
      let awaitingFramesCampaign = 0;
      for (let frame = 0; frame < 400; frame++) {
        store.stepSimulation(1 / 60);
        const st = store.getState();
        if (st.workflowRunStatus === 'awaiting_approval') {
          awaitingFramesCampaign += 1;
          expect(st.pendingApprovalGate?.agentId).toBe('miro');
          expect(st.agents.miro.status).toBe('NEEDS YOU');
          expect(st.agents.miro.bubble).toBeNull();
          expect(
            st.floatingFx.some(
              (fx) => fx.agentId === 'miro' && fx.text === 'DOSSIER RECEIVED',
            ),
          ).toBe(false);
        }
      }
      expect(awaitingFramesCampaign).toBeGreaterThan(150);

      // 3. 60fps (1/60s * 400 frames) on custom @Miro prompt + verify runId forwarded on resolution
      const observedResolutions: Array<{ gateId: string; runId?: string }> = [];
      const origAdapter = new MockScenarioAdapter();
      const spyAdapter: AgentRuntimeAdapter = {
        mode: 'mock',
        subscribe: (fn) => origAdapter.subscribe(fn),
        startRun: (req) => origAdapter.startRun(req),
        resolveApprovalGate: (res) => {
          observedResolutions.push({ gateId: res.gateId, runId: res.runId });
          origAdapter.resolveApprovalGate(res);
        },
        advanceByMs: (ms) => origAdapter.advanceByMs(ms),
        flushNextStep: () => origAdapter.flushNextStep(),
        dispose: () => origAdapter.dispose(),
      };
      const customStore = createWorkspaceStore({
        autoAnimate: true,
        initialPreset: 'mega',
        adapter: spyAdapter,
      });
      try {
        // Verify bidirectional spliceMode <-> commandPopoverKind mutual exclusion & split switching
        customStore.actions.toggleSpliceMode(true);
        expect(customStore.getState().spliceMode).toBe(true);
        customStore.actions.toggleCommandPopover(undefined, 'agent');
        expect(customStore.getState().commandPopoverKind).toBe('agent');
        expect(customStore.getState().commandPopoverOpen).toBe(true);
        expect(customStore.getState().spliceMode).toBe(false);
        customStore.actions.toggleCommandPopover(undefined, 'presets');
        expect(customStore.getState().commandPopoverKind).toBe('presets');
        expect(customStore.getState().commandPopoverOpen).toBe(true);
        customStore.actions.openRoomPicker(0, 0, 'replace', 200, 200, true);
        expect(customStore.getState().spliceMode).toBe(true);
        expect(customStore.getState().commandPopoverKind).toBeNull();
        expect(customStore.getState().commandPopoverOpen).toBe(false);

        customStore.actions.setCommandMention('miro');
        customStore.actions.setCommandPrompt('Draft enterprise Q4 launch copy');
        customStore.actions.submitCommandPrompt();

        let awaitingFramesCustom = 0;
        for (let frame = 0; frame < 400; frame++) {
          customStore.stepSimulation(1 / 60);
          const st = customStore.getState();
          if (st.workflowRunStatus === 'awaiting_approval') {
            awaitingFramesCustom += 1;
            expect(st.agents.miro.status).toBe('NEEDS YOU');
            expect(st.agents.miro.bubble).toBeNull();
            expect(
              st.floatingFx.some(
                (fx) => fx.agentId === 'miro' && fx.text === 'DOSSIER RECEIVED',
              ),
            ).toBe(false);
          }
        }
        expect(awaitingFramesCustom).toBeGreaterThan(150);

        const expectedRunId = customStore.getState().pendingApprovalGate?.runId;
        expect(expectedRunId).toBeTruthy();
        customStore.actions.approvePendingGate();
        expect(observedResolutions).toHaveLength(1);
        expect(observedResolutions[0].runId).toBe(expectedRunId);
      } finally {
        customStore.dispose();
      }
    } finally {
      store.dispose();
    }
  });

  it('identifies focused text-entry elements accurately via isTextEntryElementFocused', () => {
    const makeDocStub = (activeElement: unknown) =>
      ({ activeElement }) as unknown as Document;

    expect(isTextEntryElementFocused(makeDocStub(null))).toBe(false);
    expect(
      isTextEntryElementFocused(
        makeDocStub({ tagName: 'BUTTON', getAttribute: () => null }),
      ),
    ).toBe(false);
    expect(
      isTextEntryElementFocused(
        makeDocStub({ tagName: 'INPUT', getAttribute: (k: string) => (k === 'type' ? 'button' : null) }),
      ),
    ).toBe(false);
    expect(
      isTextEntryElementFocused(
        makeDocStub({ tagName: 'INPUT', getAttribute: (k: string) => (k === 'type' ? 'checkbox' : null) }),
      ),
    ).toBe(false);
    expect(
      isTextEntryElementFocused(
        makeDocStub({ tagName: 'INPUT', getAttribute: (k: string) => (k === 'type' ? 'text' : null) }),
      ),
    ).toBe(true);
    expect(
      isTextEntryElementFocused(
        makeDocStub({ tagName: 'INPUT', getAttribute: () => null }),
      ),
    ).toBe(true);
    expect(
      isTextEntryElementFocused(
        makeDocStub({ tagName: 'TEXTAREA', getAttribute: () => null }),
      ),
    ).toBe(true);
    expect(
      isTextEntryElementFocused(
        makeDocStub({
          tagName: 'DIV',
          isContentEditable: false,
          getAttribute: (k: string) => (k === 'contenteditable' ? 'true' : null),
        }),
      ),
    ).toBe(true);
  });

  it('clamps Approval Gate cards inside Desktop (1440x900 & 1024x664 + 59px insets) and Mobile (390x844) safe bounds', () => {
    // Desktop 1440x900 with open FloatingInspectorDock and open SquadDrawer
    const desktopClamped = clampApprovalCardPosition({
      anchorX: 1380,
      anchorY: 40,
      stageWidth: 1440,
      stageHeight: 900,
      viewportMode: 'desktop',
      cardHeight: 184,
      inspectorOpen: true,
      spliceMode: false,
      squadDrawerOpen: true,
    });
    expect(desktopClamped.width).toBe(268);
    expect(desktopClamped.top).toBeGreaterThanOrEqual(64);
    expect(desktopClamped.left).toBeGreaterThanOrEqual(312);
    expect(desktopClamped.left + desktopClamped.width).toBeLessThanOrEqual(1440 - 360);

    // Desktop single-row bottom dock clearance (default fallback bottom <= stageH - 66, measured bottomChromeReserve honored)
    const desktopBottom = clampApprovalCardPosition({
      anchorX: 20,
      anchorY: 890,
      stageWidth: 1440,
      stageHeight: 900,
      viewportMode: 'desktop',
      cardHeight: 184,
      inspectorOpen: false,
      squadDrawerOpen: true,
    });
    expect(desktopBottom.left).toBe(312);
    expect(desktopBottom.top + 184).toBeLessThanOrEqual(900 - 66);

    const desktopMeasured = clampApprovalCardPosition({
      anchorX: 20,
      anchorY: 890,
      stageWidth: 1440,
      stageHeight: 900,
      viewportMode: 'desktop',
      cardHeight: 184,
      bottomChromeReserve: 68,
    });
    expect(desktopMeasured.top + 184).toBeLessThanOrEqual(900 - 68);

    // Compact 1024x664 with 59px safe-area insets + SquadDrawer + Inspector open simultaneously
    const compactInsets = clampApprovalCardPosition({
      anchorX: 512,
      anchorY: 620,
      stageWidth: 1024,
      stageHeight: 664,
      viewportMode: 'desktop',
      cardHeight: 180,
      inspectorOpen: true,
      spliceMode: false,
      squadDrawerOpen: true,
      safeAreaLeft: 59,
      safeAreaRight: 59,
    });
    expect(compactInsets.left).toBeGreaterThanOrEqual(367);
    expect(compactInsets.left + compactInsets.width).toBeLessThanOrEqual(645);
    expect(compactInsets.top + 180).toBeLessThanOrEqual(664 - 66);

    // Mobile 390x736 stage (inside 390x844 MobileShell) with collapsed single bar vs half SnapSheet
    const mobileCollapsed = clampApprovalCardPosition({
      anchorX: 380,
      anchorY: 720,
      stageWidth: 390,
      stageHeight: 736,
      viewportMode: 'mobile',
      cardHeight: 176,
      sheetDetent: 'collapsed',
    });
    expect(mobileCollapsed.width).toBe(244);
    expect(mobileCollapsed.left + mobileCollapsed.width).toBeLessThanOrEqual(390 - 12);
    expect(mobileCollapsed.top + 176).toBeLessThanOrEqual(736 - 52);

    const mobileMeasuredCollapsed = clampApprovalCardPosition({
      anchorX: 380,
      anchorY: 720,
      stageWidth: 390,
      stageHeight: 736,
      viewportMode: 'mobile',
      cardHeight: 176,
      sheetDetent: 'collapsed',
      bottomChromeReserve: 54,
    });
    expect(mobileMeasuredCollapsed.top + 176).toBeLessThanOrEqual(736 - 54);

    const mobileHalf = clampApprovalCardPosition({
      anchorX: 5,
      anchorY: 600,
      stageWidth: 390,
      stageHeight: 736,
      viewportMode: 'mobile',
      cardHeight: 176,
      sheetDetent: 'half',
    });
    expect(mobileHalf.left).toBeGreaterThanOrEqual(12);
    expect(mobileHalf.top).toBeGreaterThanOrEqual(12);
    expect(mobileHalf.top).toBeLessThan(mobileCollapsed.top);

    // Desktop spliceMode=true reserves right-side desktop-build-panel (336px + margin = 356px)
    const desktopSpliceClamped = clampApprovalCardPosition({
      anchorX: 980,
      anchorY: 220,
      stageWidth: 1024,
      stageHeight: 664,
      viewportMode: 'desktop',
      cardHeight: 180,
      inspectorOpen: true,
      spliceMode: true,
      squadDrawerOpen: false,
    });
    expect(desktopSpliceClamped.left + desktopSpliceClamped.width).toBeLessThanOrEqual(1024 - 356);

    // Two-tier softObstacles: lifts Mobile card above stage agent sprites while preserving hard chrome bounds
    const mobileClearOfAgent = clampApprovalCardPosition({
      anchorX: 250,
      anchorY: 345,
      stageWidth: 390,
      stageHeight: 736,
      viewportMode: 'mobile',
      cardHeight: 188,
      sheetDetent: 'collapsed',
      softObstacles: [{ left: 165, top: 225, right: 215, bottom: 290 }],
    });
    expect(mobileClearOfAgent.top + 188).toBeLessThanOrEqual(220);
  });

  it('enforces strict copy hygiene across SCENARIO_CATALOG, all parsed Factory Traces, and MockScenarioAdapter events', () => {
    expect(sanitizeTraceText('worktree workers and 40 worker prompts')).toBe(
      'worktree Agents and 40 Agent prompts',
    );
    expect(sanitizeTraceText('fallback worker and agent sprites')).toBe(
      'fallback Agent and agent Agents',
    );

    for (const item of SCENARIO_CATALOG) {
      assertCleanVisibleCopy(item.label, `SCENARIO_CATALOG.${item.id}.label`);
      assertCleanVisibleCopy(item.badge, `SCENARIO_CATALOG.${item.id}.badge`);
      assertCleanVisibleCopy(item.description, `SCENARIO_CATALOG.${item.id}.description`);
    }

    for (const trace of getAllFactoryTraces()) {
      assertCleanVisibleCopy(trace.title, `trace(${trace.fileName}).title`);
      for (const ev of trace.events) {
        if (ev.title) assertCleanVisibleCopy(ev.title, `${trace.fileName}:${ev.event}:title`);
        if (ev.summary) assertCleanVisibleCopy(ev.summary, `${trace.fileName}:${ev.event}:summary`);
        if (ev.event === 'qa.completed' && ev.auditEngine) {
          assertCleanVisibleCopy(ev.auditEngine, `${trace.fileName}:auditEngine`);
        }
      }
    }

    const adapter = new MockScenarioAdapter();
    const collected: RuntimeEvent[] = [];
    adapter.subscribe((ev) => collected.push(ev));
    try {
      for (const scId of ALL_SCENARIO_IDS) {
        adapter.startRun({ scenarioId: scId, nextOutputNumber: 9 });
        while (adapter.flushNextStep()) {
          // step
        }
        const maybeGate = collected[collected.length - 1];
        if (maybeGate?.event === 'hitl.requested' && maybeGate.interactiveGate) {
          adapter.resolveApprovalGate({
            gateId: maybeGate.gateId!,
            decision: 'approved',
          });
          while (adapter.flushNextStep()) {
            // flush trailing archival steps
          }
        }
      }
      for (const ev of collected) {
        if (ev.title) assertCleanVisibleCopy(ev.title, `mock:${ev.event}:title`);
        if (ev.summary) assertCleanVisibleCopy(ev.summary, `mock:${ev.event}:summary`);
      }
    } finally {
      adapter.dispose();
    }
  });

  it('dynamically exposes all 13 disk Factory Sprint Replays in SCENARIO_CATALOG, handles #9/#14/#27/#5 replay semantics, and ignores unknown scenario IDs', () => {
    const loaderSource = fs.readFileSync(
      path.join(REPO_ROOT, 'apps/studio/src/engine/factoryTraceLoader.ts'),
      'utf8',
    );
    expect(loaderSource).not.toMatch(/from\s+['"]\.\/agentRuntime['"]|from\s+['"]\.\.\/store/);

    const allTraces = getAllFactoryTraces();
    const traceByIssue = new Map(allTraces.map((t) => [t.issueNumber, t]));
    const replayCatalogItems = SCENARIO_CATALOG.filter((item) => item.kind === 'factory_replay');
    const coreScenarioItems = SCENARIO_CATALOG.filter((item) => item.kind === 'scenario');

    expect(coreScenarioItems.map((i) => i.id)).toEqual([
      'launch_campaign',
      'full_stack_feature',
    ]);
    expect(FACTORY_REPLAY_DESCRIPTORS).toHaveLength(allTraces.length);
    expect(replayCatalogItems).toHaveLength(allTraces.length);

    // 4 featured sprints first [4, 2, 3, 23], followed by remaining traces in numeric order
    const featured = [4, 2, 3, 23];
    const remaining = allTraces
      .map((t) => t.issueNumber)
      .filter((n) => !featured.includes(n))
      .sort((a, b) => a - b);
    const expectedReplayIds = [...featured, ...remaining].map((n) => `factory_issue_${n}`);
    expect(replayCatalogItems.map((item) => item.id)).toEqual(expectedReplayIds);

    for (const item of replayCatalogItems) {
      const issueNum = resolveFactoryReplayIssueNumber(item.id)!;
      expect(issueNum).toBeTypeOf('number');
      expect(isKnownFactoryReplayId(item.id)).toBe(true);
      expect(isKnownScenarioPresetId(item.id)).toBe(true);
      const trace = traceByIssue.get(issueNum)!;
      expect(item.badge).toBe(`${trace.recordedEventCount} ${trace.recordedEventCount === 1 ? 'Event' : 'Events'}`);
    }

    // Production bundle and trace projections never leak private workspace home paths
    const sampleHomePrefix = ['', 'home', 'node'].join('/');
    const sampleWorkspacesPath = `${sampleHomePrefix}/${['orca', 'workspaces', 'example'].join('/')}`;
    const sampleConfigPath = `${sampleHomePrefix}/${['.config', 'orca'].join('/')}`;
    const rawPathPattern = new RegExp(sampleHomePrefix);
    expect(sanitizeTraceText(sampleWorkspacesPath)).toBe('orca/workspaces/example');
    expect(sanitizeTraceText(sampleConfigPath)).toBe(`<workspace-home>/${['.config', 'orca'].join('/')}`);
    for (const trace of allTraces) {
      expect(JSON.stringify(trace)).not.toMatch(rawPathPattern);
    }

    // Issue #27: starts with recorded run.started -> strictly 1 run.started (zero duplicate start)
    const trace27 = getFactoryTraceByIssue(27)!;
    expect(trace27.recordedEventCount).toBe(12);
    expect(trace27.events.filter((e) => e.event === 'run.started')).toHaveLength(1);
    expect(trace27.events).toHaveLength(12);

    // Unknown scenario IDs must neither mutate Loadouts nor start an adapter run
    let fakeStartCount = 0;
    const spyAdapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe: () => () => {},
      startRun: () => {
        fakeStartCount += 1;
        return 'unexpected';
      },
      resolveApprovalGate: () => {},
      dispose: () => {},
    };
    const guardStore = createWorkspaceStore({ autoAnimate: false, adapter: spyAdapter });
    try {
      const loadoutsBefore = guardStore.getState().agentLoadouts;
      guardStore.actions.runScenarioPreset('factory_issue_999');
      guardStore.actions.runScenarioPreset('unknown_scenario' as ScenarioPresetId);
      expect(fakeStartCount).toBe(0);
      expect(guardStore.getState().factoryReplayActive).toBe(false);
      expect(guardStore.getState().agentLoadouts).toBe(loadoutsBefore);
    } finally {
      guardStore.dispose();
    }

    const bareAdapter = new MockScenarioAdapter();
    const bareEvents: RuntimeEvent[] = [];
    bareAdapter.subscribe((ev) => bareEvents.push(ev));
    expect(bareAdapter.startRun({ scenarioId: 'factory_issue_999' })).toBe('');
    expect(bareEvents).toHaveLength(0);
    bareAdapter.dispose();

    // Trace #9: gate-less & archive-less -> completes cleanly on drain in both frozen & 60fps modes
    const frozen9Store = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      harness: { freeze: true },
    });
    try {
      frozen9Store.actions.runScenarioPreset('factory_issue_9');
      expect(frozen9Store.getState().workflowRunStatus).toBe('completed');
      expect(frozen9Store.getState().pendingApprovalGate).toBeNull();
      expect(frozen9Store.getState().archivedOutputCount).toBe(8);
      expect(frozen9Store.getState().threadEntries).toHaveLength(5);
    } finally {
      frozen9Store.dispose();
    }

    // Animated 60fps Trace #9 stops RAF cleanly when queue + walk complete
    const anim9Store = createWorkspaceStore({
      autoAnimate: true,
      initialPreset: 'mega',
    });
    try {
      anim9Store.actions.runScenarioPreset('factory_issue_9');
      expect(anim9Store.getState().workflowRunStatus).toBe('running');
      for (let i = 0; i < 300; i++) {
        const active = anim9Store.stepSimulation(1 / 60);
        if (!active && anim9Store.getState().workflowRunStatus === 'completed') break;
      }
      expect(anim9Store.getState().workflowRunStatus).toBe('completed');
      expect(anim9Store.getState().pendingApprovalGate).toBeNull();
      expect(anim9Store.getState().archivedOutputCount).toBe(8);
      expect(anim9Store.hasActiveSimulation()).toBe(false);
      expect(anim9Store.stepSimulation(1 / 60)).toBe(false);
    } finally {
      anim9Store.dispose();
    }

    // Ordinary qa.completed does NOT complete a workflow run
    let customEmit: ((ev: RuntimeEvent) => void) | null = null;
    const qaOnlyAdapter: AgentRuntimeAdapter = {
      mode: 'mock',
      subscribe(fn) {
        customEmit = fn;
        return () => {
          customEmit = null;
        };
      },
      startRun() {
        customEmit?.({
          ts: '2026-12-03T12:00:00Z',
          runId: 'qa_only',
          event: 'run.started',
          from: 'ara',
          agentId: 'ara',
          title: 'QA Non-Completion Check',
        });
        return 'qa_only';
      },
      resolveApprovalGate() {},
      dispose() {},
    };
    const qaStore = createWorkspaceStore({ autoAnimate: false, adapter: qaOnlyAdapter });
    try {
      qaStore.actions.submitCommandPrompt();
      (customEmit as unknown as (ev: RuntimeEvent) => void)({
        ts: '2026-12-03T12:00:02Z',
        runId: 'qa_only',
        event: 'qa.completed',
        from: 'leo',
        to: 'ara',
        verdict: 'PASS',
        title: 'QA Pass Mid-Run',
      });
      expect(qaStore.getState().workflowRunStatus).toBe('running');
    } finally {
      qaStore.dispose();
    }

    // Trace #14 (dual merge_signoff), Trace #27 (single run.started), Trace #5 (PR #26 & Field Report #0010)
    const replayStore = createWorkspaceStore({
      autoAnimate: false,
      initialPreset: 'mega',
      harness: { freeze: false },
    });
    try {
      // #14: row 9 merge_signoff remains historical while row 16 final merge_signoff mounts gate
      replayStore.actions.runScenarioPreset('factory_issue_14');
      let sawHistoricalGate14 = false;
      for (let i = 0; i < 120; i++) {
        replayStore.stepSimulation(0.2);
        const st = replayStore.getState();
        if (st.threadEntries.some((e) => e.summary.includes('review PR #15')) && !st.pendingApprovalGate) {
          sawHistoricalGate14 = true;
        }
        if (st.pendingApprovalGate) break;
      }
      expect(sawHistoricalGate14).toBe(true);
      expect(replayStore.getState().pendingApprovalGate?.gateKind).toBe('merge_signoff');
      expect(replayStore.getState().threadEntries.filter((e) => e.eventType === 'hitl.requested')).toHaveLength(2);
      replayStore.actions.approvePendingGate();
      for (let i = 0; i < 30; i++) {
        replayStore.stepSimulation(0.2);
        if (replayStore.getState().workflowRunStatus === 'completed') break;
      }
      expect(replayStore.getState().archivedOutputCount).toBe(9);
      expect(replayStore.getState().archivedOutputs[0]).toMatchObject({
        number: 9,
        pr: 15,
        fieldReportPath: 'docs/factory/field-reports/0003-issue-14-mobile-shell-visual-evidence.md',
      });

      // #27: 12 Thread entries + PR #33 + Field Report #0012
      replayStore.actions.runScenarioPreset('factory_issue_27');
      for (let i = 0; i < 100; i++) {
        replayStore.stepSimulation(0.2);
        if (replayStore.getState().pendingApprovalGate) break;
      }
      replayStore.actions.approvePendingGate();
      for (let i = 0; i < 40; i++) {
        replayStore.stepSimulation(0.2);
        if (replayStore.getState().workflowRunStatus === 'completed') break;
      }
      expect(replayStore.getState().threadEntries).toHaveLength(12);
      expect(replayStore.getState().threadEntries.filter((e) => e.eventType === 'run.started')).toHaveLength(1);
      expect(replayStore.getState().archivedOutputs[0]).toMatchObject({
        number: 10,
        pr: 33,
        fieldReportPath: 'docs/factory/field-reports/0012-issue-27-ara-hair-seated-occlusion-dock-chin.md',
      });

      // #5: PR #26 + Field Report #0010
      replayStore.actions.runScenarioPreset('factory_issue_5');
      for (let i = 0; i < 120; i++) {
        replayStore.stepSimulation(0.2);
        if (replayStore.getState().pendingApprovalGate) break;
      }
      expect(replayStore.getState().pendingApprovalGate?.gateKind).toBe('merge_signoff');
      expect(replayStore.getState().pendingApprovalGate?.title).toContain('PR #26');
      replayStore.actions.approvePendingGate();
      for (let i = 0; i < 40; i++) {
        replayStore.stepSimulation(0.2);
        if (replayStore.getState().workflowRunStatus === 'completed') break;
      }
      expect(replayStore.getState().archivedOutputs[0]).toMatchObject({
        number: 11,
        pr: 26,
        fieldReportPath: 'docs/factory/field-reports/0010-issue-5-step3-runtime-and-hitl-loop.md',
      });
    } finally {
      replayStore.dispose();
    }
  });
});

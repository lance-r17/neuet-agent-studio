import {
  type AgentRuntimeAdapter,
  type ApprovalGateResolution,
  isKnownScenarioPresetId,
  type RuntimeRunRequest,
} from './agentRuntime';
import { AGENT_ORDER, AGENT_ROSTER, createDefaultLoadout } from './catalog';
import {
  getFactoryTraceByIssue,
  resolveFactoryReplayIssueNumber,
  sanitizeTraceText,
} from './factoryTraceLoader';
import { MCP_MODULES, ROLES_SPEC } from './roles';
import type {
  AgentId,
  AgentLoadout,
  ApprovalGateKind,
  RoleId,
  RuntimeEvent,
} from './types';

interface ScheduledStep {
  delayMs: number;
  event: RuntimeEvent;
  pauseOnGate?: boolean;
}

interface PausedGateContext {
  runId: string;
  gateId: string;
  gateKind: ApprovalGateKind;
  agentId: AgentId;
  auditorId: AgentId;
  role: RoleId;
  title: string;
  draftMarkdown: string;
  revisionCount: number;
  outputNumber: number;
  degradedOutboxFallback: boolean;
  outboxDestinationLabel?: string;
  pr?: number;
  fieldReportPath?: string;
  deferredPostGateSteps: ScheduledStep[];
}

const DEFAULT_STEP_MS = 520;

function makeIsoTs(minuteOffset: number, secondOffset: number): string {
  const totalSec = 9 * 3600 + 42 * 60 + minuteOffset * 60 + secondOffset;
  const hh = String(Math.floor(totalSec / 3600) % 24).padStart(2, '0');
  const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return `2026-12-02T${hh}:${mm}:${ss}Z`;
}

function resolveDestinationLabel(degradedFallback: boolean): string {
  return degradedFallback
    ? 'Command Desk (Compact Floorplan Fallback)'
    : 'Output Outbox (Arcade & Supply)';
}

function parsePromptMentionAndBody(
  rawPrompt: string | undefined,
  fallbackTarget: AgentId | 'squad' | undefined,
): { target: AgentId | 'squad'; cleanPrompt: string } {
  const trimmed = (rawPrompt ?? '').trim();
  if (!trimmed) {
    return { target: fallbackTarget ?? 'squad', cleanPrompt: '' };
  }

  const mentionMatch = /^@([a-zA-Z]+)\b\s*(.*)$/.exec(trimmed);
  if (mentionMatch) {
    const rawName = mentionMatch[1].toLowerCase();
    const rest = mentionMatch[2].trim();
    if (rawName === 'squad' || rawName === 'team') {
      return { target: 'squad', cleanPrompt: rest || trimmed };
    }
    const matchedAgent = AGENT_ORDER.find(
      (id) => id === rawName || AGENT_ROSTER[id].name.toLowerCase() === rawName,
    );
    if (matchedAgent) {
      return { target: matchedAgent, cleanPrompt: rest || trimmed };
    }
  }

  return { target: fallbackTarget ?? 'squad', cleanPrompt: trimmed };
}

function stationForRole(role: RoleId): string {
  switch (role) {
    case 'orchestrator':
      return 'command';
    case 'strategist':
      return 'pitch_board';
    case 'creator':
      return 'workstation';
    case 'builder':
      return 'command';
    case 'auditor':
      return 'fuzz_rig';
  }
}

function gateKindForRole(role: RoleId): ApprovalGateKind {
  if (role === 'creator') return 'pre_publish';
  if (role === 'orchestrator') return 'merge_signoff';
  return 'spec_signoff';
}

function pickAuditor(
  excludeId: AgentId,
  activeIds: readonly AgentId[],
  loadouts: Readonly<Record<AgentId, AgentLoadout>>,
): AgentId {
  const activeAuditor = activeIds.find(
    (id) => id !== excludeId && loadouts[id]?.role === 'auditor',
  );
  if (activeAuditor) return activeAuditor;
  if (excludeId !== 'ace') return 'ace';
  return 'finn';
}

function buildLaunchCampaignSteps(
  runId: string,
  outputNumber: number,
  degradedOutboxFallback: boolean,
): { steps: ScheduledStep[]; gateContext: PausedGateContext } {
  const gateId = `${runId}_gate_1`;
  const draftMarkdown = [
    '### September Launch Multi-Channel Copy',
    'Validated **3.4x organic conversion lift** from cited Q3 telemetry with `0 brand policy findings`.',
    '- **Hero Headline**: Collaborative AI Agents in a Spliceable Ligne Claire Studio',
    '- **Primary Channels**: Product Hunt launch page, technical changelog, and partner showcase',
    '- **Verification**: Remi funnel citations + Ace over-the-shoulder QA PASS',
    '> Ready to seal into the Output Outbox upon human Pre-Publish approval.',
  ].join('\n');

  const steps: ScheduledStep[] = [
    {
      delayMs: 0,
      event: {
        ts: makeIsoTs(0, 0),
        eventId: `${runId}_ev_1`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 0),
        endedAt: makeIsoTs(0, 4),
        durationMs: 4000,
        runId,
        event: 'run.started',
        scenarioId: 'launch_campaign',
        target: 'squad',
        from: 'ara',
        agentId: 'ara',
        role: 'orchestrator',
        station: 'command',
        title: 'September Launch Campaign',
        summary:
          'Ara decomposed the September launch workflow across all 5 Roles on the Floorplan.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 12),
        eventId: `${runId}_ev_2`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 4),
        endedAt: makeIsoTs(0, 12),
        durationMs: 8000,
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'remi',
        agentId: 'remi',
        role: 'strategist',
        mcp: 'mcp_search',
        protocol: 'proto_handoff',
        station: 'pitch_board',
        title: 'Channel Telemetry Assigned to Remi',
        summary:
          'Ara dispatched Remi to the Pitch Whiteboard to pull cited Q3 channel funnel metrics.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 26),
        eventId: `${runId}_ev_3`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 12),
        endedAt: makeIsoTs(0, 26),
        durationMs: 14000,
        runId,
        event: 'tool.invoked',
        from: 'remi',
        agentId: 'remi',
        role: 'strategist',
        mcp: 'mcp_search',
        tool: 'live_funnel_telemetry',
        station: 'pitch_board',
        title: 'Live Search Optics Telemetry Pull',
        summary:
          'Remi queried live conversion benchmarks and updated Pitch Whiteboard funnel charts.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 41),
        eventId: `${runId}_ev_4`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 26),
        endedAt: makeIsoTs(0, 41),
        durationMs: 6400,
        runId,
        event: 'dossier.relayed',
        from: 'remi',
        to: 'miro',
        agentId: 'miro',
        role: 'strategist',
        dossierKind: 'research',
        delivered: true,
        title: 'September Channel Funnel Dossier',
        summary:
          'Remi relayed the cited September Channel Funnel Dossier across Room Modules to Miro.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 55),
        eventId: `${runId}_ev_5`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 41),
        endedAt: makeIsoTs(0, 55),
        durationMs: 5200,
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        agentId: 'kai',
        role: 'builder',
        mcp: 'mcp_sandbox',
        protocol: 'proto_pair',
        station: 'workstation',
        title: 'Interactive Preview Rig Assigned to Kai',
        summary:
          'Ara routed campaign landing preview verification to Kai at Dual Dev Studio.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(1, 10),
        eventId: `${runId}_ev_6`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 55),
        endedAt: makeIsoTs(1, 10),
        durationMs: 11200,
        runId,
        event: 'tool.invoked',
        from: 'miro',
        agentId: 'miro',
        role: 'creator',
        mcp: 'mcp_brand',
        tool: 'brand_copy_synthesis',
        station: 'workstation',
        title: 'Brand System Copy Deck Drafted',
        summary:
          'Miro synthesized September launch headlines and channel schedules with Brand System swatches.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(1, 28),
        eventId: `${runId}_ev_7`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(1, 10),
        endedAt: makeIsoTs(1, 28),
        durationMs: 7800,
        runId,
        event: 'qa.completed',
        from: 'ace',
        to: 'miro',
        agentId: 'ace',
        targetAgentId: 'miro',
        role: 'auditor',
        station: 'qa_review',
        verdict: 'PASS',
        auditEngine: 'Guardrail Probe',
        title: 'Over-the-Shoulder QA PASS',
        summary:
          'Ace verified telemetry citations and brand guidelines at Miro partner Slot with zero findings.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      pauseOnGate: true,
      event: {
        ts: makeIsoTs(1, 40),
        eventId: `${runId}_ev_8`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(1, 28),
        endedAt: makeIsoTs(1, 40),
        durationMs: 3600,
        runId,
        event: 'hitl.requested',
        from: 'miro',
        to: 'owner',
        agentId: 'miro',
        role: 'creator',
        station: 'workstation',
        gateId,
        gateKind: 'pre_publish',
        qaVerified: true,
        revisionCount: 0,
        interactiveGate: true,
        title: 'September Launch Campaign',
        summary: `Miro awaits Pre-Publish human sign-off before sealing OUTPUT #${outputNumber} at the Output Outbox.`,
        draftMarkdown,
      },
    },
  ];

  const gateContext: PausedGateContext = {
    runId,
    gateId,
    gateKind: 'pre_publish',
    agentId: 'miro',
    auditorId: 'ace',
    role: 'creator',
    title: 'September Launch Campaign',
    draftMarkdown,
    revisionCount: 0,
    outputNumber,
    degradedOutboxFallback,
    deferredPostGateSteps: [],
  };

  return { steps, gateContext };
}

function buildFullStackFeatureSteps(
  runId: string,
  outputNumber: number,
  degradedOutboxFallback: boolean,
): { steps: ScheduledStep[]; gateContext: PausedGateContext } {
  const gateId = `${runId}_gate_1`;
  const draftMarkdown = [
    '### Full-Stack Spatial Feature Release',
    'Verified **Dual-Spec UI + Container Sandbox build** after resolving Auditor REVISE item.',
    '- **UI Kit**: Zoe delivered Ligne Claire vector tokens via UI-Code Dual Bridge',
    '- **Engine & Tests**: Kai shipped deterministic state transitions at Command Desk',
    '- **Audit Loop**: Finn initial REVISE -> Kai contrast patch -> Finn QA PASS',
    '```txt',
    'VITEST=PASS  PLAYWRIGHT_E2E=PASS  KNIP=0',
    '```',
  ].join('\n');

  const steps: ScheduledStep[] = [
    {
      delayMs: 0,
      event: {
        ts: makeIsoTs(0, 0),
        eventId: `${runId}_fs_1`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 0),
        endedAt: makeIsoTs(0, 4),
        durationMs: 4000,
        runId,
        event: 'run.started',
        scenarioId: 'full_stack_feature',
        target: 'kai',
        from: 'ara',
        agentId: 'ara',
        role: 'orchestrator',
        station: 'command',
        title: 'Full-Stack Spatial Feature',
        summary: 'Ara launched a 5-Role UI + Engine build cycle with paired Auditor verification.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 14),
        eventId: `${runId}_fs_2`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 4),
        endedAt: makeIsoTs(0, 14),
        durationMs: 10000,
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'zoe',
        agentId: 'zoe',
        role: 'creator',
        mcp: 'mcp_stylus_bridge',
        protocol: 'proto_handoff',
        station: 'workstation',
        title: 'Dual-Spec UI Primitives Assigned to Zoe',
        summary: 'Ara assigned Ligne Claire component primitives to Zoe at Dual Dev Studio.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 29),
        eventId: `${runId}_fs_3`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 14),
        endedAt: makeIsoTs(0, 29),
        durationMs: 15000,
        runId,
        event: 'tool.invoked',
        from: 'zoe',
        agentId: 'zoe',
        role: 'creator',
        mcp: 'mcp_stylus_bridge',
        tool: 'stylus_token_sync',
        station: 'workstation',
        title: 'UI-Code Dual Bridge Token Sync',
        summary: 'Zoe exported theme-reactive vector tokens and prop contracts.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 44),
        eventId: `${runId}_fs_4`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 29),
        endedAt: makeIsoTs(0, 44),
        durationMs: 15000,
        runId,
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'kai',
        agentId: 'kai',
        role: 'creator',
        dossierKind: 'design',
        delivered: true,
        title: 'UI Component Spec Dossier',
        summary: 'Zoe relayed calibrated UI component contracts to Kai at Command Desk.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 58),
        eventId: `${runId}_fs_5`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 44),
        endedAt: makeIsoTs(0, 58),
        durationMs: 14000,
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        agentId: 'kai',
        role: 'builder',
        mcp: 'mcp_sandbox',
        protocol: 'proto_pair',
        station: 'command',
        title: 'Sandbox Engine Wiring Assigned to Kai',
        summary: 'Ara routed store wiring and headless verification to Kai at Command Desk.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(1, 12),
        eventId: `${runId}_fs_6`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 58),
        endedAt: makeIsoTs(1, 12),
        durationMs: 14000,
        runId,
        event: 'tool.invoked',
        from: 'kai',
        agentId: 'kai',
        role: 'builder',
        mcp: 'mcp_sandbox',
        tool: 'sandbox_test_runner',
        station: 'command',
        title: 'Container Sandbox Build & Test',
        summary: 'Kai compiled TypeScript modules and ran unit + E2E checks in the container rig.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(1, 28),
        eventId: `${runId}_fs_7`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(1, 12),
        endedAt: makeIsoTs(1, 28),
        durationMs: 16000,
        runId,
        event: 'qa.completed',
        from: 'finn',
        to: 'kai',
        agentId: 'finn',
        targetAgentId: 'kai',
        role: 'auditor',
        station: 'qa_review',
        verdict: 'REVISE',
        auditEngine: 'Adversarial Probe',
        title: 'Initial Audit Verdict: REVISE',
        summary:
          'Finn flagged focus-outline contrast in Cyber theme during over-the-shoulder scan.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(1, 44),
        eventId: `${runId}_fs_8`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(1, 28),
        endedAt: makeIsoTs(1, 44),
        durationMs: 16000,
        runId,
        event: 'tool.invoked',
        from: 'kai',
        agentId: 'kai',
        role: 'builder',
        mcp: 'mcp_sandbox',
        tool: 'sandbox_revision_verify',
        station: 'command',
        title: 'Audit Revision Patch Verified',
        summary: 'Kai updated Cyber focus tokens and verified all regression suites green.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(1, 58),
        eventId: `${runId}_fs_9`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(1, 44),
        endedAt: makeIsoTs(1, 58),
        durationMs: 14000,
        runId,
        event: 'qa.completed',
        from: 'finn',
        to: 'kai',
        agentId: 'finn',
        targetAgentId: 'kai',
        role: 'auditor',
        station: 'qa_review',
        verdict: 'PASS',
        auditEngine: 'Adversarial Probe',
        title: 'Re-Audit Verdict: PASS',
        summary: 'Finn stamped QA PASS after confirming crisp contrast across all 3 themes.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      pauseOnGate: true,
      event: {
        ts: makeIsoTs(2, 10),
        eventId: `${runId}_fs_10`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(1, 58),
        endedAt: makeIsoTs(2, 10),
        durationMs: 12000,
        runId,
        event: 'hitl.requested',
        from: 'ara',
        to: 'owner',
        agentId: 'ara',
        role: 'orchestrator',
        station: 'command',
        gateId,
        gateKind: 'merge_signoff',
        qaVerified: true,
        revisionCount: 0,
        interactiveGate: true,
        title: 'Full-Stack Spatial Feature',
        summary: `Ara paused at Merge Sign-Off after Finn QA PASS before sealing OUTPUT #${outputNumber}.`,
        draftMarkdown,
      },
    },
  ];

  const gateContext: PausedGateContext = {
    runId,
    gateId,
    gateKind: 'merge_signoff',
    agentId: 'ara',
    auditorId: 'finn',
    role: 'orchestrator',
    title: 'Full-Stack Spatial Feature',
    draftMarkdown,
    revisionCount: 0,
    outputNumber,
    degradedOutboxFallback,
    deferredPostGateSteps: [],
  };

  return { steps, gateContext };
}

function buildParallelSprintSteps(
  runId: string,
  outputNumber: number,
  degradedOutboxFallback: boolean,
): { steps: ScheduledStep[]; gateContext: PausedGateContext } {
  const gateId = `${runId}_gate_1`;
  const kaiTaskId = `${runId}_task_kai`;
  const zoeTaskId = `${runId}_task_zoe`;
  const remiTaskId = `${runId}_task_remi`;
  const draftMarkdown = [
    '### Parallel Studio Sprint Summary',
    'Coordinated concurrent **Builder**, **Creator**, and **Strategist** execution across Room Modules.',
    '- **Kai**: Verified unit checks cleanly at Command Desk',
    '- **Zoe**: Calibrated Ligne Claire vector tokens at Dual Dev Studio',
    '- **Remi**: Compiled conversion telemetry at Pitch Whiteboard',
    '- **Leo**: Stamped `QA PASS` after over-the-shoulder inspection',
  ].join('\n');

  const steps: ScheduledStep[] = [
    {
      delayMs: 0,
      event: {
        ts: makeIsoTs(0, 0),
        eventId: `${runId}_ev_start`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 0),
        endedAt: makeIsoTs(0, 2),
        durationMs: 2000,
        runId,
        event: 'run.started',
        scenarioId: 'parallel',
        target: 'squad',
        from: 'ara',
        agentId: 'ara',
        role: 'orchestrator',
        station: 'command',
        title: 'Parallel Studio Sprint',
        summary:
          'Ara dispatched concurrent engineering, visual design, and telemetry tasks across the Floorplan.',
      },
    },
    {
      delayMs: 180,
      event: {
        ts: makeIsoTs(0, 2),
        eventId: kaiTaskId,
        lifecycle: 'started',
        startedAt: makeIsoTs(0, 2),
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        agentId: 'kai',
        role: 'builder',
        mcp: 'mcp_sandbox',
        protocol: 'proto_pair',
        station: 'command',
        title: 'Container Verification Pipeline',
        summary: 'Kai running unit checks at Command Desk.',
      },
    },
    {
      delayMs: 180,
      event: {
        ts: makeIsoTs(0, 4),
        eventId: zoeTaskId,
        lifecycle: 'started',
        startedAt: makeIsoTs(0, 4),
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'zoe',
        agentId: 'zoe',
        role: 'creator',
        mcp: 'mcp_stylus_bridge',
        protocol: 'proto_handoff',
        station: 'workstation',
        title: 'UI Component Vector Tokens',
        summary: 'Zoe aligning vector tokens at Dual Dev Studio.',
      },
    },
    {
      delayMs: 180,
      event: {
        ts: makeIsoTs(0, 6),
        eventId: remiTaskId,
        lifecycle: 'started',
        startedAt: makeIsoTs(0, 6),
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'remi',
        agentId: 'remi',
        role: 'strategist',
        mcp: 'mcp_search',
        protocol: 'proto_handoff',
        station: 'pitch_board',
        title: 'Conversion Telemetry Scan',
        summary: 'Remi scanning telemetry at Pitch Whiteboard.',
      },
    },
    {
      delayMs: 900,
      event: {
        ts: makeIsoTs(0, 14),
        eventId: remiTaskId,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 6),
        endedAt: makeIsoTs(0, 14),
        durationMs: 8000,
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'remi',
        agentId: 'remi',
        role: 'strategist',
        mcp: 'mcp_search',
        protocol: 'proto_handoff',
        station: 'pitch_board',
        title: 'Conversion Telemetry Scan',
        summary: 'Remi finished Q4 conversion telemetry scan at Pitch Whiteboard.',
      },
    },
    {
      delayMs: 900,
      event: {
        ts: makeIsoTs(0, 16),
        eventId: zoeTaskId,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 4),
        endedAt: makeIsoTs(0, 16),
        durationMs: 12000,
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'zoe',
        agentId: 'zoe',
        role: 'creator',
        mcp: 'mcp_stylus_bridge',
        protocol: 'proto_handoff',
        station: 'workstation',
        title: 'UI Component Vector Tokens',
        summary: 'Zoe finished Ligne Claire visual tokens at Dual Dev Studio.',
      },
    },
    {
      delayMs: 1800,
      event: {
        ts: makeIsoTs(0, 18),
        eventId: kaiTaskId,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 2),
        endedAt: makeIsoTs(0, 18),
        durationMs: 16000,
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: 'kai',
        agentId: 'kai',
        role: 'builder',
        mcp: 'mcp_sandbox',
        protocol: 'proto_pair',
        station: 'command',
        title: 'Container Verification Pipeline',
        summary: 'Kai completed deterministic unit checks at Command Desk.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 24),
        eventId: `${runId}_ev_relay`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 19),
        endedAt: makeIsoTs(0, 24),
        durationMs: 5000,
        runId,
        event: 'dossier.relayed',
        from: 'zoe',
        to: 'kai',
        agentId: 'kai',
        role: 'creator',
        dossierKind: 'design',
        delivered: true,
        title: 'Visual Token Dossier',
        summary: 'Zoe relayed calibrated visual contracts across Room Modules to Kai.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 30),
        eventId: `${runId}_ev_qa`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 25),
        endedAt: makeIsoTs(0, 30),
        durationMs: 5000,
        runId,
        event: 'qa.completed',
        from: 'leo',
        to: 'kai',
        agentId: 'leo',
        targetAgentId: 'kai',
        role: 'auditor',
        station: 'qa_review',
        verdict: 'PASS',
        auditEngine: 'Guardrail Probe',
        title: 'Over-the-Shoulder QA PASS',
        summary: 'Leo verified unit coverage and contrast standards at Kai partner Slot.',
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      pauseOnGate: true,
      event: {
        ts: makeIsoTs(0, 34),
        eventId: `${runId}_ev_gate`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 31),
        endedAt: makeIsoTs(0, 34),
        durationMs: 3000,
        runId,
        event: 'hitl.requested',
        from: 'ara',
        to: 'owner',
        agentId: 'ara',
        role: 'orchestrator',
        station: 'command',
        gateId,
        gateKind: 'merge_signoff',
        qaVerified: true,
        revisionCount: 0,
        interactiveGate: true,
        title: 'Parallel Studio Sprint',
        summary: `Ara awaits Merge Sign-Off before sealing OUTPUT #${outputNumber} at the Output Outbox.`,
        draftMarkdown,
      },
    },
  ];

  const gateContext: PausedGateContext = {
    runId,
    gateId,
    gateKind: 'merge_signoff',
    agentId: 'ara',
    auditorId: 'leo',
    role: 'orchestrator',
    title: 'Parallel Studio Sprint',
    draftMarkdown,
    revisionCount: 0,
    outputNumber,
    degradedOutboxFallback,
    deferredPostGateSteps: [],
  };

  return { steps, gateContext };
}

function buildCustomPromptSteps(
  runId: string,
  cleanPrompt: string,
  target: AgentId | 'squad',
  activeIds: readonly AgentId[],
  loadouts: Readonly<Record<AgentId, AgentLoadout>>,
  outputNumber: number,
  degradedOutboxFallback: boolean,
): { steps: ScheduledStep[]; gateContext: PausedGateContext | null } {
  const safeGoal = sanitizeTraceText(cleanPrompt) || 'Execute collaborative Studio workflow';
  const shortTitle = safeGoal.length > 52 ? `${safeGoal.slice(0, 49).trim()}...` : safeGoal;

  // Choose primary specialist Agent
  const primaryAgentId: AgentId =
    target !== 'squad'
      ? target
      : (activeIds.find((id) => loadouts[id]?.protocol === 'proto_hitl' && id !== 'ara') ??
        activeIds.find((id) => id !== 'ara') ??
        'miro');

  const primaryLoadout = loadouts[primaryAgentId] ?? createDefaultLoadout(primaryAgentId);
  const primaryRoleSpec = ROLES_SPEC[primaryLoadout.role];
  const primaryMcpSpec = MCP_MODULES[primaryLoadout.mcp];
  const primaryStation = stationForRole(primaryLoadout.role);

  // Upstream collaborator for Dossier relay
  const upstreamId: AgentId =
    primaryAgentId === 'remi'
      ? 'ara'
      : activeIds.find((id) => id !== primaryAgentId && loadouts[id]?.role === 'strategist') ??
        (primaryAgentId === 'ara' ? 'remi' : 'ara');
  const upstreamLoadout = loadouts[upstreamId] ?? createDefaultLoadout(upstreamId);

  const auditorId = pickAuditor(primaryAgentId, activeIds, loadouts);
  const requiresHitl = target === 'squad' || primaryLoadout.protocol === 'proto_hitl';
  const gateAgentId: AgentId =
    primaryLoadout.protocol === 'proto_hitl'
      ? primaryAgentId
      : activeIds.find((id) => loadouts[id]?.protocol === 'proto_hitl') ?? primaryAgentId;
  const gateLoadout = loadouts[gateAgentId] ?? primaryLoadout;
  const gateKind = gateKindForRole(gateLoadout.role);
  const gateId = `${runId}_gate_1`;

  const draftMarkdown = [
    `### ${shortTitle}`,
    `Prepared by **${AGENT_ROSTER[primaryAgentId].name}** (*${primaryRoleSpec.name}*) using \`${primaryMcpSpec.name}\`.`,
    `- **Prompt Objective**: ${safeGoal}`,
    `- **Upstream Context**: Relayed Dossier from ${AGENT_ROSTER[upstreamId].name}`,
    `- **Quality Gate**: Verified by ${AGENT_ROSTER[auditorId].name} (QA PASS)`,
  ].join('\n');

  const steps: ScheduledStep[] = [
    {
      delayMs: 0,
      event: {
        ts: makeIsoTs(0, 0),
        eventId: `${runId}_cp_1`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 0),
        endedAt: makeIsoTs(0, 3),
        durationMs: 3000,
        runId,
        event: 'run.started',
        prompt: safeGoal,
        target,
        from: 'ara',
        agentId: 'ara',
        role: 'orchestrator',
        station: 'command',
        title: shortTitle,
        summary: `Dispatched @${target === 'squad' ? 'Squad' : AGENT_ROSTER[target].name} workflow: "${safeGoal}".`,
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 14),
        eventId: `${runId}_cp_2`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 3),
        endedAt: makeIsoTs(0, 14),
        durationMs: 11000,
        runId,
        event: 'task.assigned',
        from: 'ara',
        to: primaryAgentId,
        agentId: primaryAgentId,
        role: primaryLoadout.role,
        mcp: primaryLoadout.mcp,
        protocol: primaryLoadout.protocol,
        station: primaryStation,
        title: `Assigned to ${AGENT_ROSTER[primaryAgentId].name} (${primaryRoleSpec.name})`,
        summary: `Routed "${shortTitle}" to ${AGENT_ROSTER[primaryAgentId].name} with ${primaryMcpSpec.name}.`,
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 28),
        eventId: `${runId}_cp_3`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 14),
        endedAt: makeIsoTs(0, 28),
        durationMs: 14000,
        runId,
        event: 'dossier.relayed',
        from: upstreamId,
        to: primaryAgentId,
        agentId: primaryAgentId,
        role: upstreamLoadout.role,
        dossierKind: 'context',
        delivered: true,
        title: `Context Dossier for ${AGENT_ROSTER[primaryAgentId].name}`,
        summary: `${AGENT_ROSTER[upstreamId].name} relayed structured task context to ${AGENT_ROSTER[primaryAgentId].name}.`,
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 42),
        eventId: `${runId}_cp_4`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 28),
        endedAt: makeIsoTs(0, 42),
        durationMs: 14000,
        runId,
        event: 'tool.invoked',
        from: primaryAgentId,
        agentId: primaryAgentId,
        role: primaryLoadout.role,
        mcp: primaryLoadout.mcp,
        tool: primaryLoadout.mcp,
        station: primaryStation,
        title: `${primaryMcpSpec.name} Execution`,
        summary: `${AGENT_ROSTER[primaryAgentId].name} executed ${primaryMcpSpec.name} for "${shortTitle}".`,
      },
    },
    {
      delayMs: DEFAULT_STEP_MS,
      event: {
        ts: makeIsoTs(0, 56),
        eventId: `${runId}_cp_5`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 42),
        endedAt: makeIsoTs(0, 56),
        durationMs: 14000,
        runId,
        event: 'qa.completed',
        from: auditorId,
        to: primaryAgentId,
        agentId: auditorId,
        targetAgentId: primaryAgentId,
        role: 'auditor',
        station: 'qa_review',
        verdict: 'PASS',
        auditEngine: 'Studio Probe',
        title: `QA PASS by ${AGENT_ROSTER[auditorId].name}`,
        summary: `${AGENT_ROSTER[auditorId].name} completed over-the-shoulder scan on ${AGENT_ROSTER[primaryAgentId].name} with verdict PASS.`,
      },
    },
  ];

  if (requiresHitl) {
    steps.push({
      delayMs: DEFAULT_STEP_MS,
      pauseOnGate: true,
      event: {
        ts: makeIsoTs(1, 10),
        eventId: `${runId}_cp_6`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(0, 56),
        endedAt: makeIsoTs(1, 10),
        durationMs: 14000,
        runId,
        event: 'hitl.requested',
        from: gateAgentId,
        to: 'owner',
        agentId: gateAgentId,
        role: gateLoadout.role,
        station: stationForRole(gateLoadout.role),
        gateId,
        gateKind,
        qaVerified: true,
        revisionCount: 0,
        interactiveGate: true,
        title: shortTitle,
        summary: `${AGENT_ROSTER[gateAgentId].name} paused at Approval Gate awaiting human sign-off before sealing OUTPUT #${outputNumber}.`,
        draftMarkdown,
      },
    });

    return {
      steps,
      gateContext: {
        runId,
        gateId,
        gateKind,
        agentId: gateAgentId,
        auditorId,
        role: gateLoadout.role,
        title: shortTitle,
        draftMarkdown,
        revisionCount: 0,
        outputNumber,
        degradedOutboxFallback,
        deferredPostGateSteps: [],
      },
    };
  }

  const destLabel = resolveDestinationLabel(degradedOutboxFallback);
  steps.push({
    delayMs: DEFAULT_STEP_MS,
    event: {
      ts: makeIsoTs(1, 12),
      eventId: `${runId}_cp_archive_${outputNumber}`,
      lifecycle: 'completed',
      startedAt: makeIsoTs(0, 58),
      endedAt: makeIsoTs(1, 12),
      durationMs: 14000,
      runId,
      event: 'output.archived',
      from: primaryAgentId,
      to: 'archive',
      agentId: primaryAgentId,
      role: primaryLoadout.role,
      station: 'outbox',
      outputNumber,
      outputTitle: shortTitle,
      qaVerified: true,
      destinationLabel: destLabel,
      degradedFallback: degradedOutboxFallback,
      markdownBody: draftMarkdown,
      title: `OUTPUT #${outputNumber} · ${shortTitle}`,
      summary: `Sealed verified Output #${outputNumber} at ${destLabel}.`,
    },
  });

  return { steps, gateContext: null };
}

function buildFactoryTraceSteps(
  issueNumber: number,
  outputNumber: number,
  degradedOutboxFallback: boolean,
): {
  steps: ScheduledStep[];
  gateContext: PausedGateContext | null;
  completeOnDrainRunId: string | null;
} {
  const loaded = getFactoryTraceByIssue(issueNumber);
  if (!loaded) {
    return {
      ...buildLaunchCampaignSteps(`run_fallback_${issueNumber}`, outputNumber, degradedOutboxFallback),
      completeOnDrainRunId: null,
    };
  }

  // Locate the final `merge_signoff` Approval Gate with a matching historical approval so earlier
  // mid-sprint checkpoints remain historical in `Thread` and only the final Gate 2 is interactive.
  let pauseIdx = -1;
  let matchedResolvedOffset = -1;
  for (let i = loaded.events.length - 1; i >= 0; i--) {
    const ev = loaded.events[i];
    if (ev.event === 'hitl.requested' && ev.gateKind === 'merge_signoff') {
      const tail = loaded.events.slice(i + 1);
      const exactApprovedIdx = tail.findIndex(
        (postEv) =>
          postEv.event === 'hitl.resolved' &&
          postEv.gateKind === 'merge_signoff' &&
          postEv.decision === 'approved',
      );
      if (exactApprovedIdx !== -1) {
        pauseIdx = i;
        matchedResolvedOffset = exactApprovedIdx;
        break;
      }
      if (pauseIdx === -1) {
        pauseIdx = i;
      }
    }
  }

  if (pauseIdx === -1) {
    const hasArchiveEvent = loaded.events.some((ev) => ev.event === 'output.archived');
    return {
      steps: loaded.events.map((ev, idx) => ({
        delayMs: idx === 0 ? 0 : 380,
        event: ev,
      })),
      gateContext: null,
      completeOnDrainRunId: hasArchiveEvent
        ? null
        : (loaded.events[0]?.runId ?? `factory_issue_${issueNumber}`),
    };
  }

  const pauseEvent = /* SAFETY: pauseIdx points to the matched hitl.requested event checked above */ loaded.events[pauseIdx] as Extract<RuntimeEvent, { event: 'hitl.requested' }>;
  const preAndGateEvents = loaded.events.slice(0, pauseIdx + 1);
  const postEvents = loaded.events.slice(pauseIdx + 1);

  // Extract trailing `output.archived` metadata from the trace so human approval seals accurate PR & Field Report details
  const traceArchiveEv = postEvents.find(
    (e): e is Extract<RuntimeEvent, { event: 'output.archived' }> => e.event === 'output.archived',
  );

  // Strip ONLY the single `hitl.resolved` corresponding to the interactive Gate 2 approval so all
  // other owner Gate 2 revision / telemetry events remain faithfully in `Thread`.
  let strippedResolvedIdx = matchedResolvedOffset;
  if (strippedResolvedIdx === -1) {
    for (let i = postEvents.length - 1; i >= 0; i--) {
      const e = postEvents[i];
      if (e.event === 'hitl.resolved' && e.decision === 'approved') {
        strippedResolvedIdx = i;
        break;
      }
    }
  }
  if (strippedResolvedIdx === -1) {
    strippedResolvedIdx = postEvents.findIndex((e) => e.event === 'hitl.resolved');
  }

  const steps: ScheduledStep[] = preAndGateEvents.map((ev, idx) => ({
    delayMs: idx === 0 ? 0 : 380,
    event:
      idx === pauseIdx && ev.event === 'hitl.requested'
        ? { ...ev, interactiveGate: true }
        : ev,
    pauseOnGate: idx === pauseIdx,
  }));

  const gateId = pauseEvent.gateId ?? `factory_issue_${issueNumber}_gate_2`;
  const gateContext: PausedGateContext = {
    runId: pauseEvent.runId ?? `factory_issue_${issueNumber}`,
    gateId,
    gateKind: 'merge_signoff',
    agentId: pauseEvent.agentId ?? 'ara',
    auditorId: 'leo',
    role: pauseEvent.role ?? 'orchestrator',
    title: loaded.title,
    draftMarkdown: pauseEvent.draftMarkdown ?? `### ${loaded.title}`,
    revisionCount: 0,
    outputNumber,
    degradedOutboxFallback,
    pr: traceArchiveEv?.pr ?? pauseEvent.pr,
    fieldReportPath: traceArchiveEv?.fieldReportPath,
    deferredPostGateSteps: postEvents
      .filter((_, idx) => idx !== strippedResolvedIdx)
      .map((e) => {
        if (e.event === 'output.archived') {
          const destLabel = resolveDestinationLabel(degradedOutboxFallback);
          return {
            delayMs: DEFAULT_STEP_MS,
            event: {
              ...e,
              outputNumber,
              destinationLabel: destLabel,
              degradedFallback: degradedOutboxFallback,
              title: `OUTPUT #${outputNumber} · ${e.outputTitle ?? loaded.title}`,
            },
          };
        }
        return { delayMs: 380, event: e };
      }),
  };

  return { steps, gateContext, completeOnDrainRunId: null };
}

export interface MockScenarioAdapterOptions {
  onReplayDrained?: (runId: string) => void;
}

export class MockScenarioAdapter implements AgentRuntimeAdapter {
  readonly mode = 'mock' as const;

  private readonly onReplayDrained?: (runId: string) => void;
  private readonly listeners = new Set<(event: RuntimeEvent) => void>();
  private queue: ScheduledStep[] = [];
  private pendingGateTemplate: PausedGateContext | null = null;
  private activePausedGate: PausedGateContext | null = null;
  private completeOnDrainRunId: string | null = null;
  private elapsedMs = 0;
  private runSeq = 0;

  constructor(options: MockScenarioAdapterOptions = {}) {
    this.onReplayDrained = options.onReplayDrained;
  }

  subscribe(listener: (event: RuntimeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitEvent(event: RuntimeEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  startRun(request: RuntimeRunRequest): string {
    if (request.scenarioId !== undefined && !isKnownScenarioPresetId(request.scenarioId)) {
      return '';
    }
    const runId = `run_${++this.runSeq}`;
    const outputNumber = request.nextOutputNumber ?? 9;
    const degradedOutboxFallback = Boolean(request.degradedOutboxFallback);
    const defaultLoadouts = (() => {
      const map = /* SAFETY: loop fills every AgentId in AGENT_ORDER */ {} as Record<AgentId, AgentLoadout>;
      for (const id of AGENT_ORDER) {
        map[id] = createDefaultLoadout(id);
      }
      return map;
    })();
    const loadouts = request.agentLoadouts ?? defaultLoadouts;
    const activeIds = request.activeAgentIds ?? ['ara', 'miro', 'remi', 'luna'];

    this.activePausedGate = null;
    this.completeOnDrainRunId = null;
    this.elapsedMs = 0;

    let built: {
      steps: ScheduledStep[];
      gateContext: PausedGateContext | null;
      completeOnDrainRunId?: string | null;
    };

    if (request.scenarioId) {
      const factoryIssue = resolveFactoryReplayIssueNumber(request.scenarioId);
      if (factoryIssue !== undefined) {
        built = buildFactoryTraceSteps(factoryIssue, outputNumber, degradedOutboxFallback);
      } else if (request.scenarioId === 'full_stack_feature') {
        built = buildFullStackFeatureSteps(runId, outputNumber, degradedOutboxFallback);
      } else if (request.scenarioId === 'parallel') {
        built = buildParallelSprintSteps(runId, outputNumber, degradedOutboxFallback);
      } else {
        built = buildLaunchCampaignSteps(runId, outputNumber, degradedOutboxFallback);
      }
    } else {
      const { target, cleanPrompt } = parsePromptMentionAndBody(request.prompt, request.target);
      if (!cleanPrompt && (target === 'squad' || target === 'miro')) {
        built = buildLaunchCampaignSteps(runId, outputNumber, degradedOutboxFallback);
      } else if (!cleanPrompt && target === 'kai') {
        built = buildFullStackFeatureSteps(runId, outputNumber, degradedOutboxFallback);
      } else {
        built = buildCustomPromptSteps(
          runId,
          cleanPrompt,
          target,
          activeIds,
          loadouts,
          outputNumber,
          degradedOutboxFallback,
        );
      }
    }

    this.queue = request.outboxDestinationLabel
      ? built.steps.map((step) =>
          step.event.event === 'output.archived'
            ? {
                ...step,
                event: {
                  ...step.event,
                  destinationLabel: request.outboxDestinationLabel!,
                  summary: step.event.outputNumber
                    ? `Sealed verified Output #${step.event.outputNumber} at ${request.outboxDestinationLabel!}.`
                    : `Sealed verified Output at ${request.outboxDestinationLabel!}.`,
                },
              }
            : step,
        )
      : [...built.steps];
    this.pendingGateTemplate = built.gateContext
      ? {
          ...built.gateContext,
          ...(request.outboxDestinationLabel
            ? { outboxDestinationLabel: request.outboxDestinationLabel }
            : {}),
          ...(request.outboxDestinationLabel && built.gateContext.deferredPostGateSteps.length > 0
            ? {
                deferredPostGateSteps: built.gateContext.deferredPostGateSteps.map((step) =>
                  step.event.event === 'output.archived'
                    ? {
                        ...step,
                        event: {
                          ...step.event,
                          destinationLabel: request.outboxDestinationLabel!,
                        },
                      }
                    : step,
                ),
              }
            : {}),
        }
      : null;
    this.completeOnDrainRunId = built.completeOnDrainRunId ?? null;

    // Emit immediate t=0 steps synchronously so run.started appears immediately
    while (this.queue.length > 0 && this.queue[0].delayMs <= 0 && !this.activePausedGate) {
      this.popAndEmitNext();
    }

    return runId;
  }

  private popAndEmitNext(): boolean {
    if (this.activePausedGate || this.queue.length === 0) {
      return false;
    }
    const next = this.queue.shift()!;
    this.emitEvent(next.event);
    if (next.pauseOnGate && next.event.event === 'hitl.requested' && this.pendingGateTemplate) {
      this.activePausedGate = {
        ...this.pendingGateTemplate,
        gateId: next.event.gateId ?? this.pendingGateTemplate.gateId,
      };
    }
    if (
      this.queue.length === 0 &&
      !this.activePausedGate &&
      this.completeOnDrainRunId !== null
    ) {
      const drainedRunId = this.completeOnDrainRunId;
      this.completeOnDrainRunId = null;
      this.onReplayDrained?.(drainedRunId);
    }
    return true;
  }

  advanceByMs(dtMs: number): boolean {
    if (this.activePausedGate || this.queue.length === 0) {
      return false;
    }
    this.elapsedMs += Math.max(0, dtMs);

    while (this.queue.length > 0 && !this.activePausedGate) {
      const head = this.queue[0];
      if (this.elapsedMs < head.delayMs) {
        break;
      }
      this.elapsedMs -= head.delayMs;
      this.popAndEmitNext();
    }

    return !this.activePausedGate && this.queue.length > 0;
  }

  flushNextStep(): boolean {
    this.elapsedMs = 0;
    return this.popAndEmitNext();
  }

  resolveApprovalGate(resolution: ApprovalGateResolution): void {
    const gate = this.activePausedGate;
    if (
      !gate ||
      gate.gateId !== resolution.gateId ||
      (resolution.runId !== undefined && gate.runId !== resolution.runId)
    ) {
      return;
    }

    this.activePausedGate = null;
    this.elapsedMs = 0;

    if (resolution.decision === 'approved') {
      this.emitEvent({
        ts: makeIsoTs(2, 20),
        eventId: `${gate.gateId}_resolved`,
        lifecycle: 'completed',
        startedAt: makeIsoTs(2, 16),
        endedAt: makeIsoTs(2, 20),
        durationMs: 4000,
        runId: gate.runId,
        event: 'hitl.resolved',
        from: 'owner',
        to: gate.agentId,
        agentId: gate.agentId,
        role: gate.role,
        gateId: gate.gateId,
        gateKind: gate.gateKind,
        decision: 'approved',
        pr: gate.pr,
        title: 'Human Approved Gate',
        summary: `Human operator approved "${gate.title}" for Output Outbox archival.`,
      });

      if (gate.deferredPostGateSteps.length > 0) {
        this.queue = gate.deferredPostGateSteps.map((step) => {
          if (step.event.event === 'output.archived' && gate.revisionCount > 0) {
            const revisionNotes = gate.draftMarkdown.includes('---')
              ? gate.draftMarkdown.slice(gate.draftMarkdown.indexOf('---'))
              : gate.draftMarkdown;
            return {
              ...step,
              event: {
                ...step.event,
                outputTitle: gate.title,
                title: `OUTPUT #${gate.outputNumber} · ${gate.title}`,
                markdownBody: [
                  step.event.markdownBody ?? `### ${gate.title}`,
                  revisionNotes,
                ].join('\n'),
              },
            };
          }
          return step;
        });
        this.pendingGateTemplate = null;
        return;
      }

      const destLabel =
        gate.outboxDestinationLabel ?? resolveDestinationLabel(gate.degradedOutboxFallback);
      this.queue = [
        {
          delayMs: DEFAULT_STEP_MS,
          event: {
            ts: makeIsoTs(2, 36),
            eventId: `${gate.gateId}_archived_${gate.outputNumber}`,
            lifecycle: 'completed',
            startedAt: makeIsoTs(2, 24),
            endedAt: makeIsoTs(2, 36),
            durationMs: 12000,
            runId: gate.runId,
            event: 'output.archived',
            from: gate.agentId,
            to: 'archive',
            agentId: gate.agentId,
            role: gate.role,
            station: 'outbox',
            outputNumber: gate.outputNumber,
            outputTitle: gate.title,
            qaVerified: true,
            destinationLabel: destLabel,
            degradedFallback: gate.degradedOutboxFallback,
            pr: gate.pr,
            fieldReportPath: gate.fieldReportPath,
            markdownBody: gate.draftMarkdown,
            title: `OUTPUT #${gate.outputNumber} · ${gate.title}`,
            summary: `Sealed verified Output #${gate.outputNumber} into ${destLabel}.`,
          },
        },
      ];
      this.pendingGateTemplate = null;
      return;
    }

    // Revisions requested loop: update draft -> Auditor QA PASS -> re-open Approval Gate (Revision vN)
    const nextRev = gate.revisionCount + 1;
    const revLabel = `Revision v${nextRev + 1}`;
    const cleanFeedback = sanitizeTraceText(resolution.feedback ?? '') || 'Refine headline clarity';
    const nextGateId = `${gate.runId}_gate_rev_${nextRev + 1}`;
    const updatedTitle = `${gate.title.replace(/\s*\(Revision v\d+\)$/, '')} (${revLabel})`;
    const updatedMarkdown = [
      gate.draftMarkdown,
      '---',
      `### ${revLabel} Updates`,
      `- Incorporated human revision request: **${cleanFeedback}**`,
      `- Re-verified by ${AGENT_ROSTER[gate.auditorId].name} with verdict \`PASS\``,
    ].join('\n');

    const agentLoadout = createDefaultLoadout(gate.agentId);
    const agentMcp = gate.role === ROLES_SPEC[agentLoadout.role].id ? agentLoadout.mcp : ROLES_SPEC[gate.role].defaultMcp;

    this.emitEvent({
      ts: makeIsoTs(2 + nextRev, 5),
      eventId: `${gate.gateId}_revisions_${nextRev}`,
      lifecycle: 'completed',
      startedAt: makeIsoTs(2 + nextRev, 0),
      endedAt: makeIsoTs(2 + nextRev, 5),
      durationMs: 5000,
      runId: gate.runId,
      event: 'hitl.resolved',
      from: 'owner',
      to: gate.agentId,
      agentId: gate.agentId,
      role: gate.role,
      gateId: gate.gateId,
      gateKind: gate.gateKind,
      decision: 'revisions_requested',
      feedback: cleanFeedback,
      pr: gate.pr,
      title: `Revisions Requested (${revLabel})`,
      summary: `Human requested updates on "${gate.title}": ${cleanFeedback}.`,
    });

    const nextGateContext: PausedGateContext = {
      ...gate,
      gateId: nextGateId,
      title: updatedTitle,
      draftMarkdown: updatedMarkdown,
      revisionCount: nextRev,
    };
    this.pendingGateTemplate = nextGateContext;

    this.queue = [
      {
        delayMs: DEFAULT_STEP_MS,
        event: {
          ts: makeIsoTs(2 + nextRev, 20),
          eventId: `${nextGateId}_tool`,
          lifecycle: 'completed',
          startedAt: makeIsoTs(2 + nextRev, 6),
          endedAt: makeIsoTs(2 + nextRev, 20),
          durationMs: 14000,
          runId: gate.runId,
          event: 'tool.invoked',
          from: gate.agentId,
          agentId: gate.agentId,
          role: gate.role,
          mcp: agentMcp,
          tool: 'draft_revision_pass',
          station: stationForRole(gate.role),
          pr: gate.pr,
          title: `Draft Updated (${revLabel})`,
          summary: `${AGENT_ROSTER[gate.agentId].name} applied revision notes: "${cleanFeedback}".`,
        },
      },
      {
        delayMs: DEFAULT_STEP_MS,
        event: {
          ts: makeIsoTs(2 + nextRev, 36),
          eventId: `${nextGateId}_qa`,
          lifecycle: 'completed',
          startedAt: makeIsoTs(2 + nextRev, 22),
          endedAt: makeIsoTs(2 + nextRev, 36),
          durationMs: 14000,
          runId: gate.runId,
          event: 'qa.completed',
          from: gate.auditorId,
          to: gate.agentId,
          agentId: gate.auditorId,
          targetAgentId: gate.agentId,
          role: 'auditor',
          station: 'qa_review',
          verdict: 'PASS',
          auditEngine: 'Guardrail Probe',
          pr: gate.pr,
          title: `${revLabel} QA PASS`,
          summary: `${AGENT_ROSTER[gate.auditorId].name} verified ${revLabel} updates with zero policy findings.`,
        },
      },
      {
        delayMs: DEFAULT_STEP_MS,
        pauseOnGate: true,
        event: {
          ts: makeIsoTs(2 + nextRev, 48),
          eventId: `${nextGateId}_req`,
          lifecycle: 'completed',
          startedAt: makeIsoTs(2 + nextRev, 38),
          endedAt: makeIsoTs(2 + nextRev, 48),
          durationMs: 10000,
          runId: gate.runId,
          event: 'hitl.requested',
          from: gate.agentId,
          to: 'owner',
          agentId: gate.agentId,
          role: gate.role,
          station: stationForRole(gate.role),
          gateId: nextGateId,
          gateKind: gate.gateKind,
          qaVerified: true,
          revisionCount: nextRev,
          interactiveGate: true,
          pr: gate.pr,
          title: updatedTitle,
          summary: `${AGENT_ROSTER[gate.agentId].name} submitted ${revLabel} after QA PASS for human sign-off.`,
          draftMarkdown: updatedMarkdown,
        },
      },
    ];
  }

  dispose(): void {
    this.queue = [];
    this.activePausedGate = null;
    this.pendingGateTemplate = null;
    this.completeOnDrainRunId = null;
    this.listeners.clear();
  }
}

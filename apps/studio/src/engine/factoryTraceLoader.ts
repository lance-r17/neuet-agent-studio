/// <reference types="vite/client" />
import { AGENT_ORDER, AGENT_ROSTER } from './catalog';
import { MCP_MODULE_ORDER, MCP_MODULES, ROLES_SPEC } from './roles';
import type {
  AgentId,
  ApprovalGateKind,
  AuditVerdict,
  FactoryReplayScenarioId,
  McpModuleId,
  ProtocolId,
  RoleId,
  RuntimeEvent,
  RuntimeEventBase,
  RuntimeEventType,
  ScenarioOptionItem,
} from './types';

const RAW_TRACE_FILES = import.meta.glob('../../../../docs/factory/traces/issue-*.jsonl', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const VALID_AGENT_SET: ReadonlySet<string> = new Set(AGENT_ORDER);

const VALID_ROLE_SET: ReadonlySet<string> = new Set([
  'orchestrator',
  'builder',
  'strategist',
  'creator',
  'auditor',
]);

const VALID_MCP_SET: ReadonlySet<string> = new Set(MCP_MODULE_ORDER);

const VALID_PROTOCOL_SET: ReadonlySet<string> = new Set([
  'proto_hitl',
  'proto_consensus',
  'proto_pair',
  'proto_handoff',
]);

const VALID_EVENT_SET: ReadonlySet<string> = new Set<RuntimeEventType>([
  'run.started',
  'task.assigned',
  'tool.invoked',
  'dossier.relayed',
  'qa.completed',
  'hitl.requested',
  'hitl.resolved',
  'output.archived',
]);

const UNICODE_ARROW_OR_SYMBOL_RE = /[\u2190\u2192\u21BB\u2212\u23F0\u25CB\u25CF\u2713\u2715\u2726]/g;

interface RawTraceLine {
  ts?: string;
  eventId?: string;
  lifecycle?: string;
  startedAt?: string;
  endedAt?: string;
  durationMs?: number;
  issue?: number;
  event?: string;
  from?: string;
  to?: string;
  agentId?: string;
  role?: string;
  station?: string;
  mcp?: string;
  protocol?: string;
  tool?: string;
  dossierKind?: string;
  approvalPrompts?: number;
  verdict?: string;
  auditEngine?: string;
  targetAgentId?: string;
  gate?: string;
  decision?: string;
  pr?: number;
  branch?: string;
  commit?: string;
  mergeCommit?: string;
  fieldReport?: string;
  backfillIssue?: number;
  summary?: string;
}

export interface QuarantinedQaNotice {
  ts: string;
  lineIndex: number;
  rawVerdict?: string;
  summary: string;
}

export interface LoadedFactoryTrace {
  issueNumber: number;
  fileName: string;
  title: string;
  recordedEventCount: number;
  events: RuntimeEvent[];
  quarantinedQaNotices?: readonly QuarantinedQaNotice[];
}

const ISSUE_TITLES: Readonly<Record<number, string>> = {
  2: 'Sprint #2: Zero-Emoji Vector Icon & Portrait Kit',
  3: 'Sprint #3: 5-Role Locked Loadouts & MCP Whitelists',
  4: 'Sprint #4: Spatial Loops, Execution Fields & Outbox',
  5: 'Sprint #5: Step 3 Runtime, Thread & Approval Gate Loop',
  9: 'Sprint #9: Self-Hosting 5-Role Software Factory',
  12: 'Sprint #12: Factory Trust Policy & Strict Export Gate',
  14: 'Sprint #14: Mobile Responsive Shell & Visual Evidence',
  16: 'Sprint #16: Module Layering Guard & Factory Charters',
  18: 'Sprint #18: Full-Bleed Desktop Floating Islands',
  20: 'Sprint #20: Pairwise Chrome Non-Overlap & Fallback Rules',
  23: 'Sprint #23: 2D Visual-Viewport Containment Lock',
  27: 'Sprint #27: Ara Hair Parity, Station Occlusion & Dock Chin',
  28: 'Sprint #28: Deterministic Factory Harness Evolution',
};

const FEATURED_REPLAY_ISSUE_ORDER: readonly number[] = [4, 2, 3, 23];

const FACTORY_REPLAY_COPY_OVERRIDES: Readonly<
  Record<number, { label: string; description: string }>
> = {
  4: {
    label: 'Sprint #4: Spatial Loops & Outbox',
    description: 'Replay PR #25 with Auditor REVISE -> PASS loop and Gate 2 sign-off.',
  },
  2: {
    label: 'Sprint #2: Zero-Emoji Vector Kit',
    description: 'Replay PR #11 across 80 vector glyphs and 10 Agent portraits.',
  },
  3: {
    label: 'Sprint #3: Role-Locked Loadouts',
    description: 'Replay PR #22 with Gate 1 Spec sign-off and GLOSSARY audit revision.',
  },
  23: {
    label: 'Sprint #23: 2D Viewport Containment',
    description: 'Replay PR #24 viewport telemetry probe and clip-safe lock.',
  },
  5: {
    label: 'Sprint #5: Runtime & Approval Gate Loop',
    description: 'Replay PR #26 runtime loop with Auditor REVISE -> PASS and Output #9 archival.',
  },
  9: {
    label: 'Sprint #9: 5-Role Software Factory',
    description: 'Replay ADR-0003 Software Factory design, Spec sign-off, and Field Report #0000.',
  },
  12: {
    label: 'Sprint #12: Trust Policy & Export Gate',
    description: 'Replay PR #13 with Gate 1 trust policy sign-off and strict export checks.',
  },
  14: {
    label: 'Sprint #14: Mobile Shell & Visual Evidence',
    description: 'Replay PR #15 mobile shell, dual Gate 2 revisions, and visual proof.',
  },
  16: {
    label: 'Sprint #16: Layering Guard & Charters',
    description: 'Replay PR #17 module layering guard and Role charter documentation.',
  },
  18: {
    label: 'Sprint #18: Desktop Floating Islands',
    description: 'Replay PR #19 floating glass chrome with Fallback Auditor REVISE -> PASS.',
  },
  20: {
    label: 'Sprint #20: Chrome Non-Overlap Rules',
    description: 'Replay PR #21 pairwise overlap contracts, Gate 1 sign-off, and charter sync.',
  },
  27: {
    label: 'Sprint #27: Hair, Occlusion & Dock Chin',
    description: 'Replay PR #33 watercolor hair parity, Station occlusion, and mobile dock blend.',
  },
  28: {
    label: 'Sprint #28: Factory Harness Evolution',
    description: 'Replay PR #30 deterministic factory gates, Spec sign-off, and Option B audit.',
  },
};

function capitalizeWord(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Sanitizes raw JSONL trace text so rendered `Thread` / `Outputs` copy never leaks
 * raw snake_case enum/icon IDs, lowercase `RoleId` tokens, Unicode dingbats, or banned `GLOSSARY.md` words.
 */
export function sanitizeTraceText(raw: string): string {
  if (!raw) return '';
  const hostWorkspacesRe = new RegExp(['', 'home', 'node', 'orca', 'workspaces'].join('/'), 'g');
  const hostHomeRe = new RegExp(
    ['', 'home', 'node'].join('/') + '(?=[/\\u0022\\u0027\\s\\\\]|$)',
    'g',
  );
  let text = raw
    .replace(hostWorkspacesRe, 'orca/workspaces')
    .replace(hostHomeRe, '<workspace-home>')
    .replace(UNICODE_ARROW_OR_SYMBOL_RE, '->');

  // Replace known MCP Module IDs with their human-readable names
  for (const modId of MCP_MODULE_ORDER) {
    const modName = MCP_MODULES[modId].name;
    text = text.replace(new RegExp(`\\b${modId}\\b`, 'g'), modName);
  }

  // Replace known PrimaryTerminal / Protocol / Role icon IDs if referenced
  text = text
    .replace(/\bterm_dispatch\b/g, 'Dispatch Command Folio')
    .replace(/\bterm_dev\b/g, 'Engineering Terminal')
    .replace(/\bterm_scanner\b/g, 'RAG Telemetry Slate')
    .replace(/\bterm_canvas\b/g, 'Pro Creative Pad')
    .replace(/\bterm_probe\b/g, 'Diagnostic Audit Probe')
    .replace(/\bproto_hitl\b/g, 'HITL Approval Gate')
    .replace(/\bproto_consensus\b/g, 'Roundtable Consensus')
    .replace(/\bproto_pair\b/g, 'Pair Build & QA Link')
    .replace(/\bproto_handoff\b/g, 'Dossier Relay');

  // Replace known trace phrases before generic glossary / snake_case passes
  text = text
    .replace(/\[data-agent-bubble\]/gi, 'stage overhead status')
    .replace(/AgentBubble/g, 'Agent overhead status')
    .replace(/sync-nas-bots\.sh/gi, 'Role charter sync script')
    .replace(/stablyai\/orca\s+bots/gi, 'Orca host adapters')
    .replace(/\bOrca\s+Bots\b/gi, 'Orca host Agents')
    .replace(/\bsync\s+bots\b/gi, 'sync Role charters')
    .replace(/\bbot\s+contract\s+sync\b/gi, 'Role charter sync')
    .replace(/\bbot\s+sync\b/gi, 'Role charter sync')
    .replace(/role===auditor/g, 'Role === Auditor')
    .replace(/'aura'/gi, 'disallowed field term')
    .replace(/\bexceeded_current_quota_error\b/g, 'provider quota limit')
    .replace(/\bBANNED_GLOSSARY_RE\b/g, 'glossary hygiene guard');

  // Capitalize standalone lowercase RoleId tokens so raw RoleIds never leak
  text = text
    .replace(/\borchestrator\b/g, 'Orchestrator')
    .replace(/\bbuilder\b/g, 'Builder')
    .replace(/\bstrategist\b/g, 'Strategist')
    .replace(/\bcreator\b/g, 'Creator')
    .replace(/\bauditor\b/g, 'Auditor');

  // Replace banned GLOSSARY.md _Avoid_ terms with canonical domain terms
  text = text
    .replace(/\bdeliverables\b/gi, 'Outputs')
    .replace(/\bdeliverable\b/gi, 'Output')
    .replace(/\bartifacts\b/gi, 'Outputs')
    .replace(/\bartifact\b/gi, 'Output')
    .replace(/\bbriefs\b/gi, 'Dossiers')
    .replace(/\bbrief\b/gi, 'Dossier')
    .replace(/\bpackets\b/gi, 'Dossiers')
    .replace(/\bpacket\b/gi, 'Dossier')
    .replace(/\bmodal\s+alerts?\b/gi, 'Approval Gate')
    .replace(/\bpopups\b/gi, 'overlay cards')
    .replace(/\bpopup\b/gi, 'overlay card')
    .replace(/\bbubbles\b/gi, 'status indicators')
    .replace(/\bbubble\b/gi, 'status indicator')
    .replace(/\bauras\b/gi, 'Execution Fields')
    .replace(/\baura\b/gi, 'Execution Field')
    .replace(/\bbuffs\b/gi, 'Execution Fields')
    .replace(/\bbuff\b/gi, 'Execution Field')
    .replace(/\bzones\b/gi, 'Stations')
    .replace(/\bzone\b/gi, 'Station')
    .replace(/\bwidgets\b/gi, 'Props')
    .replace(/\bwidget\b/gi, 'Prop')
    .replace(/\bperks\b/gi, 'Protocols')
    .replace(/\bperk\b/gi, 'Protocol')
    .replace(/\brelics\b/gi, 'Loadout items')
    .replace(/\brelic\b/gi, 'Loadout item')
    .replace(/\bgears\b/gi, 'Loadout items')
    .replace(/\bgear\b/gi, 'Loadout')
    .replace(/\btotems\b/gi, 'Protocols')
    .replace(/\btotem\b/gi, 'Protocol')
    .replace(/\bplugins\b/gi, 'MCP Modules')
    .replace(/\bplugin\b/gi, 'MCP Module')
    .replace(/\binventory\b/gi, 'Loadout')
    .replace(/\bworkers\b/gi, 'Agents')
    .replace(/\bworker\b/gi, 'Agent')
    .replace(/\bsprites\b/gi, 'Agents')
    .replace(/\bsprite\b/gi, 'Agent')
    .replace(/\bbots\b/gi, 'Agents')
    .replace(/\bbot\b/gi, 'Agent');

  // Humanize any remaining lowercase snake_case identifiers so raw tokens cannot leak
  text = text.replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g, (token) =>
    token
      .split('_')
      .map((part) => capitalizeWord(part))
      .join(' '),
  );

  return text.trim();
}

function normalizeActor(
  rawActor: string | undefined,
): {
  actor: AgentId | 'owner' | 'archive' | 'squad' | undefined;
  isFallbackAuditor: boolean;
  isHostCommand: boolean;
} {
  if (!rawActor) {
    return { actor: undefined, isFallbackAuditor: false, isHostCommand: false };
  }
  const trimmed = rawActor.trim().toLowerCase();
  if (trimmed === 'fallback-auditor') {
    return { actor: 'leo', isFallbackAuditor: true, isHostCommand: false };
  }
  if (trimmed === 'host') {
    return { actor: 'ara', isFallbackAuditor: false, isHostCommand: true };
  }
  if (trimmed === 'owner') {
    return { actor: 'owner', isFallbackAuditor: false, isHostCommand: false };
  }
  if (trimmed === 'archive') {
    return { actor: 'archive', isFallbackAuditor: false, isHostCommand: false };
  }
  if (trimmed === 'squad') {
    return { actor: 'squad', isFallbackAuditor: false, isHostCommand: false };
  }
  if (VALID_AGENT_SET.has(trimmed)) {
    return { actor: trimmed as AgentId, isFallbackAuditor: false, isHostCommand: false };
  }
  return { actor: undefined, isFallbackAuditor: false, isHostCommand: false };
}

function normalizeStationCapability(
  rawStation: string | undefined,
  role: RoleId | undefined,
  eventType: RuntimeEventType,
  isHostCommand: boolean,
): string | undefined {
  if (isHostCommand) return 'command';
  if (eventType === 'output.archived') return 'outbox';
  if (eventType === 'qa.completed') return 'qa_review';
  switch (rawStation) {
    case 'cmd':
    case 'command':
      return 'command';
    case 'holo':
    case 'roundtable':
      return 'roundtable';
    case 'board':
    case 'pitch_board':
      return 'pitch_board';
    case 'outbox':
      return 'outbox';
    case 'desk':
      return role === 'auditor' ? 'qa_review' : 'workstation';
    default:
      return rawStation;
  }
}

function normalizeGateKind(rawGate: string | undefined): ApprovalGateKind {
  if (rawGate === 'pre_publish') return 'pre_publish';
  if (rawGate === 'merge_signoff') return 'merge_signoff';
  return 'spec_signoff';
}

function deriveEventTitle(
  eventType: RuntimeEventType,
  from: AgentId | 'owner' | 'archive' | 'squad' | undefined,
  to: AgentId | 'owner' | 'archive' | 'squad' | undefined,
  raw: RawTraceLine,
  verdict?: AuditVerdict,
): string {
  const fromName = from && VALID_AGENT_SET.has(from) ? AGENT_ROSTER[from as AgentId].name : null;
  const toName = to && VALID_AGENT_SET.has(to) ? AGENT_ROSTER[to as AgentId].name : null;

  switch (eventType) {
    case 'run.started':
      return raw.issue ? `Sprint #${raw.issue} Replay Initialized` : 'Workflow Started';
    case 'task.assigned':
      if (fromName && toName) {
        const roleLabel =
          raw.role && VALID_ROLE_SET.has(raw.role) ? ROLES_SPEC[raw.role as RoleId].name : 'Task';
        return `${roleLabel} Task Routed to ${toName}`;
      }
      return toName ? `Task Assigned to ${toName}` : 'Task Assigned';
    case 'tool.invoked':
      return fromName ? `${fromName} Executed Workspace Tool` : 'MCP Tool Invocation';
    case 'dossier.relayed': {
      const kind = raw.dossierKind ? capitalizeWord(sanitizeTraceText(raw.dossierKind)) : 'Work';
      return `${kind} Dossier Relayed`;
    }
    case 'qa.completed':
      return verdict === 'REVISE'
        ? `Auditor Verdict: REVISE${raw.pr ? ` (PR #${raw.pr})` : ''}`
        : `Auditor Verdict: PASS${raw.pr ? ` (PR #${raw.pr})` : ''}`;
    case 'hitl.requested':
      return raw.gate === 'merge_signoff'
        ? `Gate 2 Merge & Live-Preview Sign-Off${raw.pr ? ` (PR #${raw.pr})` : ''}`
        : `Gate 1 Spec & Governance Check`;
    case 'hitl.resolved':
      return `Human Operator Resolved Gate${raw.pr ? ` (PR #${raw.pr})` : ''}`;
    case 'output.archived':
      return raw.pr
        ? `Merged PR #${raw.pr} Sealed at Output Outbox`
        : 'Verified Output Sealed at Output Outbox';
  }
}

function buildArchivedMarkdownForTrace(issueNumber: number, raw: RawTraceLine, title: string): string {
  const lines = [`### ${title}`];
  if (raw.pr) {
    lines.push(`- **Pull Request**: PR #${raw.pr} merged cleanly after human Gate 2 sign-off`);
  }
  if (raw.mergeCommit) {
    lines.push(`- **Merge Commit**: \`${raw.mergeCommit.slice(0, 7)}\``);
  }
  if (raw.fieldReport) {
    lines.push(`- **Field Report**: \`${raw.fieldReport}\``);
  }
  if (raw.backfillIssue) {
    lines.push(`- **Backfill Follow-Up**: Issue #${raw.backfillIssue}`);
  }
  lines.push(`- **Origin**: Self-hosting 5-Role Software Factory trace for Issue #${issueNumber}`);
  return lines.join('\n');
}

function parseSingleTraceFile(filePath: string, rawContent: string): LoadedFactoryTrace | null {
  const fileMatch = /issue-(\d+)\.jsonl$/.exec(filePath);
  if (!fileMatch) return null;
  const issueNumber = Number(fileMatch[1]);
  const fileName = `issue-${issueNumber}.jsonl`;
  const runId = `factory_issue_${issueNumber}`;
  const sprintTitle = ISSUE_TITLES[issueNumber] ?? `Sprint #${issueNumber} Replay`;

  const nonEmptyLines = rawContent
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (nonEmptyLines.length === 0) return null;

  const parsedLines: RawTraceLine[] = nonEmptyLines.map((line) => JSON.parse(line) as RawTraceLine);
  const firstTs = parsedLines[0]?.ts ?? '2026-12-02T09:42:00Z';
  const quarantinedQaNotices: QuarantinedQaNotice[] = [];
  const startsWithRecordedRunStarted = parsedLines[0]?.event === 'run.started';

  const events: RuntimeEvent[] = startsWithRecordedRunStarted
    ? []
    : [
        {
          ts: firstTs,
          runId,
          issue: issueNumber,
          event: 'run.started',
          from: 'ara',
          agentId: 'ara',
          role: 'orchestrator',
          station: 'command',
          target: 'squad',
          title: sprintTitle,
          summary: `Loaded 5-Role Software Factory sprint trace (${parsedLines.length} recorded events) onto the Floorplan.`,
        },
      ];

  parsedLines.forEach((raw, idx) => {
    const rawEv = raw.event ?? '';
    if (!VALID_EVENT_SET.has(rawEv)) return;
    const eventType = rawEv as RuntimeEventType;

    const normFrom = normalizeActor(raw.from);
    const normTo = normalizeActor(raw.to);
    const isHostCommand = normFrom.isHostCommand || normTo.isHostCommand;
    const isFallbackAuditor = normFrom.isFallbackAuditor || normTo.isFallbackAuditor;

    const role: RoleId | undefined =
      raw.role && VALID_ROLE_SET.has(raw.role) ? (raw.role as RoleId) : undefined;
    const mcp: McpModuleId | undefined =
      raw.mcp && VALID_MCP_SET.has(raw.mcp) ? (raw.mcp as McpModuleId) : undefined;
    const protocol: ProtocolId | undefined =
      raw.protocol && VALID_PROTOCOL_SET.has(raw.protocol)
        ? (raw.protocol as ProtocolId)
        : undefined;

    const primaryAgentId: AgentId | undefined =
      raw.agentId && VALID_AGENT_SET.has(raw.agentId)
        ? (raw.agentId as AgentId)
        : isHostCommand
          ? 'ara'
          : normTo.actor && VALID_AGENT_SET.has(normTo.actor)
            ? (normTo.actor as AgentId)
            : normFrom.actor && VALID_AGENT_SET.has(normFrom.actor)
              ? (normFrom.actor as AgentId)
              : undefined;

    const station = normalizeStationCapability(raw.station, role, eventType, isHostCommand);
    const cleanedSummary = raw.summary ? sanitizeTraceText(raw.summary) : '';
    const ts = raw.ts ?? firstTs;
    const timingFields: Partial<
      Pick<RuntimeEventBase, 'eventId' | 'lifecycle' | 'startedAt' | 'endedAt' | 'durationMs'>
    > = {};
    if (typeof raw.eventId === 'string' && raw.eventId.trim().length > 0) {
      timingFields.eventId = sanitizeTraceText(raw.eventId).trim();
    }
    if (raw.lifecycle === 'started' || raw.lifecycle === 'completed') {
      timingFields.lifecycle = raw.lifecycle;
    }
    if (typeof raw.startedAt === 'string' && !Number.isNaN(Date.parse(raw.startedAt))) {
      timingFields.startedAt = raw.startedAt;
    }
    if (typeof raw.endedAt === 'string' && !Number.isNaN(Date.parse(raw.endedAt))) {
      timingFields.endedAt = raw.endedAt;
    }
    if (typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs) && raw.durationMs >= 0) {
      timingFields.durationMs = raw.durationMs;
    }

    switch (eventType) {
      case 'run.started': {
        events.push({
          ...timingFields,
          ts,
          runId,
          issue: issueNumber,
          event: 'run.started',
          from: normFrom.actor,
          to: normTo.actor,
          agentId: primaryAgentId,
          role,
          station,
          ...(startsWithRecordedRunStarted && idx === 0 ? { target: 'squad' as const } : {}),
          title:
            startsWithRecordedRunStarted && idx === 0
              ? sprintTitle
              : deriveEventTitle(eventType, normFrom.actor, normTo.actor, raw),
          summary: cleanedSummary || sprintTitle,
        });
        break;
      }

      case 'task.assigned': {
        const inferredMcp: McpModuleId | undefined =
          mcp ??
          (role === 'strategist'
            ? 'mcp_search'
            : role === 'creator'
              ? 'mcp_stylus_bridge'
              : role === 'builder'
                ? 'mcp_sandbox'
                : role === 'auditor'
                  ? 'mcp_api'
                  : role === 'orchestrator'
                    ? 'mcp_comms'
                    : undefined);
        events.push({
          ...timingFields,
          ts,
          runId,
          issue: issueNumber,
          event: 'task.assigned',
          from: normFrom.actor,
          to: normTo.actor,
          agentId: primaryAgentId,
          role,
          mcp: inferredMcp,
          protocol,
          station,
          pr: raw.pr,
          branch: raw.branch,
          commit: raw.commit,
          title: deriveEventTitle(eventType, normFrom.actor, normTo.actor, raw),
          summary: cleanedSummary || 'Assigned sprint task to downstream Role.',
        });
        break;
      }

      case 'tool.invoked': {
        const resolvedTo = isHostCommand ? undefined : normTo.actor;
        events.push({
          ...timingFields,
          ts,
          runId,
          issue: issueNumber,
          event: 'tool.invoked',
          from: normFrom.actor ?? 'ara',
          to: resolvedTo,
          agentId: primaryAgentId ?? 'ara',
          role: role ?? 'orchestrator',
          mcp: mcp ?? (role === 'builder' ? 'mcp_sandbox' : 'mcp_comms'),
          tool: raw.tool ? sanitizeTraceText(raw.tool) : 'workspace_sync',
          station: station ?? 'command',
          pr: raw.pr,
          title: isHostCommand
            ? 'Command Desk Host Sync'
            : deriveEventTitle(eventType, normFrom.actor, resolvedTo, raw),
          summary: cleanedSummary || 'Executed scoped MCP tool action at Command Desk.',
        });
        break;
      }

      case 'dossier.relayed': {
        events.push({
          ...timingFields,
          ts,
          runId,
          issue: issueNumber,
          event: 'dossier.relayed',
          from: normFrom.actor,
          to: normTo.actor,
          agentId: primaryAgentId,
          role,
          station,
          pr: raw.pr,
          branch: raw.branch,
          commit: raw.commit,
          dossierKind: raw.dossierKind,
          approvalPrompts: raw.approvalPrompts,
          delivered: true,
          title: deriveEventTitle(eventType, normFrom.actor, normTo.actor, raw),
          summary: cleanedSummary || 'Relayed structured Dossier across the Floorplan.',
        });
        break;
      }

      case 'qa.completed': {
        if (raw.verdict !== 'PASS' && raw.verdict !== 'REVISE') {
          quarantinedQaNotices.push({
            ts,
            lineIndex: idx + 1,
            ...(typeof raw.verdict === 'string' && raw.verdict.trim().length > 0
              ? { rawVerdict: sanitizeTraceText(raw.verdict).trim() }
              : {}),
            summary:
              cleanedSummary ||
              'Recorded QA audit outcome missing a valid PASS or REVISE verdict.',
          });
          break;
        }
        const verdict: AuditVerdict = raw.verdict;
        const auditorId = (
          normFrom.actor && VALID_AGENT_SET.has(normFrom.actor) ? normFrom.actor : 'leo'
        ) as AgentId;
        const rawTargetNorm = normalizeActor(raw.targetAgentId);
        const explicitTarget =
          rawTargetNorm.actor &&
          VALID_AGENT_SET.has(rawTargetNorm.actor) &&
          rawTargetNorm.actor !== auditorId
            ? (rawTargetNorm.actor as AgentId)
            : undefined;
        const auditEngine = raw.auditEngine
          ? sanitizeTraceText(raw.auditEngine)
          : isFallbackAuditor
            ? 'Fallback Auditor'
            : 'pi';
        events.push({
          ...timingFields,
          ts,
          runId,
          issue: issueNumber,
          event: 'qa.completed',
          from: normFrom.actor ?? 'leo',
          to: normTo.actor ?? 'ara',
          agentId: auditorId,
          ...(explicitTarget ? { targetAgentId: explicitTarget } : {}),
          role: role ?? 'auditor',
          station: 'qa_review',
          verdict,
          auditEngine,
          pr: raw.pr,
          commit: raw.commit,
          title: deriveEventTitle(eventType, normFrom.actor, normTo.actor, raw, verdict),
          summary:
            cleanedSummary ||
            `Completed independent Spec + Standards audit with verdict ${verdict}.`,
        });
        break;
      }

      case 'hitl.requested': {
        const gateKind = normalizeGateKind(raw.gate);
        const gateTitle = deriveEventTitle(eventType, normFrom.actor, normTo.actor, raw);
        events.push({
          ...timingFields,
          ts,
          runId,
          issue: issueNumber,
          event: 'hitl.requested',
          from: normFrom.actor ?? 'ara',
          to: 'owner',
          agentId: primaryAgentId ?? 'ara',
          role: role ?? 'orchestrator',
          station: station ?? 'command',
          pr: raw.pr,
          gateId: `${runId}_gate_${idx + 1}`,
          gateKind,
          gate: raw.gate ?? gateKind,
          qaVerified: gateKind === 'merge_signoff',
          interactiveGate: false,
          title: gateTitle,
          summary:
            cleanedSummary ||
            'Paused workflow at human Approval Gate awaiting review and sign-off.',
          draftMarkdown: [
            `### ${sprintTitle}`,
            raw.pr ? `- **Candidate PR**: PR #${raw.pr} verified across Vitest, Playwright E2E, and live preview` : '- **Checkpoint**: Governance decision requested',
            `- **Details**: ${cleanedSummary || 'Ready for human sign-off.'}`,
          ].join('\n'),
        });
        break;
      }

      case 'hitl.resolved': {
        const gateKind = normalizeGateKind(raw.gate);
        events.push({
          ...timingFields,
          ts,
          runId,
          issue: issueNumber,
          event: 'hitl.resolved',
          from: 'owner',
          to: normTo.actor ?? 'ara',
          agentId: (normTo.actor && VALID_AGENT_SET.has(normTo.actor)
            ? normTo.actor
            : 'ara') as AgentId,
          role: role ?? 'orchestrator',
          station: station ?? 'command',
          pr: raw.pr,
          gateId: `${runId}_gate_${idx}`,
          gateKind,
          gate: raw.gate ?? gateKind,
          decision: raw.decision === 'approved' ? 'approved' : (raw.decision ?? 'approved'),
          title: deriveEventTitle(eventType, normFrom.actor, normTo.actor, raw),
          summary: cleanedSummary || 'Human operator resolved Approval Gate.',
        });
        break;
      }

      case 'output.archived': {
        const outTitle = raw.pr
          ? `${sprintTitle} (PR #${raw.pr})`
          : `${sprintTitle} Archive`;
        const summary =
          cleanedSummary ||
          `Sealed verified Output${raw.pr ? ` for PR #${raw.pr}` : ''} into Output Outbox${raw.fieldReport ? ' with post-merge Field Report' : ''}.`;
        events.push({
          ...timingFields,
          ts,
          runId,
          issue: issueNumber,
          event: 'output.archived',
          from: normFrom.actor ?? 'ara',
          to: 'archive',
          agentId: primaryAgentId ?? 'ara',
          role: role ?? 'orchestrator',
          station: 'outbox',
          pr: raw.pr,
          mergeCommit: raw.mergeCommit,
          fieldReport: raw.fieldReport,
          fieldReportPath: raw.fieldReport,
          backfillIssue: raw.backfillIssue,
          qaVerified: true,
          outputTitle: outTitle,
          markdownBody: buildArchivedMarkdownForTrace(issueNumber, raw, outTitle),
          title: deriveEventTitle(eventType, normFrom.actor, normTo.actor, raw),
          summary,
        });
        break;
      }
    }
  });

  return {
    issueNumber,
    fileName,
    title: sprintTitle,
    recordedEventCount: parsedLines.length,
    events,
    ...(quarantinedQaNotices.length > 0 ? { quarantinedQaNotices } : {}),
  };
}

export function parseFactoryTraceContent(
  fileName: string,
  rawContent: string,
): LoadedFactoryTrace | null {
  return parseSingleTraceFile(fileName, rawContent);
}

const LOADED_TRACES_BY_ISSUE: ReadonlyMap<number, LoadedFactoryTrace> = (() => {
  const map = new Map<number, LoadedFactoryTrace>();
  const sortedEntries = Object.entries(RAW_TRACE_FILES).sort(([a], [b]) => a.localeCompare(b));
  for (const [filePath, rawContent] of sortedEntries) {
    const parsed = parseSingleTraceFile(filePath, rawContent);
    if (parsed) {
      map.set(parsed.issueNumber, parsed);
    }
  }
  return map;
})();

export interface FactoryReplayDescriptor extends ScenarioOptionItem {
  id: FactoryReplayScenarioId;
  issueNumber: number;
  kind: 'factory_replay';
}

function buildFactoryReplayDescriptor(trace: LoadedFactoryTrace): FactoryReplayDescriptor {
  const copy = FACTORY_REPLAY_COPY_OVERRIDES[trace.issueNumber];
  const count = trace.recordedEventCount;
  return {
    id: `factory_issue_${trace.issueNumber}`,
    issueNumber: trace.issueNumber,
    label: copy?.label ?? `Sprint #${trace.issueNumber}: Factory Replay`,
    badge: `${count} ${count === 1 ? 'Event' : 'Events'}`,
    description:
      copy?.description ??
      `Replay archived Software Factory sprint trace for Issue #${trace.issueNumber}.`,
    kind: 'factory_replay',
  };
}

export const FACTORY_REPLAY_DESCRIPTORS: readonly FactoryReplayDescriptor[] = (() => {
  const ordered: FactoryReplayDescriptor[] = [];
  const seen = new Set<number>();

  for (const featuredIssue of FEATURED_REPLAY_ISSUE_ORDER) {
    const trace = LOADED_TRACES_BY_ISSUE.get(featuredIssue);
    if (trace) {
      ordered.push(buildFactoryReplayDescriptor(trace));
      seen.add(featuredIssue);
    }
  }

  const remainingTraces = Array.from(LOADED_TRACES_BY_ISSUE.values())
    .filter((trace) => !seen.has(trace.issueNumber))
    .sort((a, b) => a.issueNumber - b.issueNumber);

  for (const trace of remainingTraces) {
    ordered.push(buildFactoryReplayDescriptor(trace));
  }

  return ordered;
})();

const FACTORY_REPLAY_ISSUE_BY_ID: ReadonlyMap<string, number> = new Map(
  FACTORY_REPLAY_DESCRIPTORS.map((descriptor) => [descriptor.id, descriptor.issueNumber]),
);

export function resolveFactoryReplayIssueNumber(scenarioId: string): number | undefined {
  return FACTORY_REPLAY_ISSUE_BY_ID.get(scenarioId);
}

export function getAllFactoryTraces(): LoadedFactoryTrace[] {
  return Array.from(LOADED_TRACES_BY_ISSUE.values()).sort(
    (a, b) => a.issueNumber - b.issueNumber,
  );
}

export function getFactoryTraceByIssue(issueNumber: number): LoadedFactoryTrace | undefined {
  return LOADED_TRACES_BY_ISSUE.get(issueNumber);
}

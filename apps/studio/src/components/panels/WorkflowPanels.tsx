import { type FormEvent, type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';
import { normalizeSafeOutboundUrl } from '@nas/shared-contracts';
import { AGENT_ROSTER } from '../../engine/catalog';
import {
  deriveThreadPresentation,
  formatOutputKindLabel,
  isEntryReplayable,
} from '../../engine/choreography';
import type { VectorIconId } from '../../engine/icons';
import { MCP_MODULES, ROLES_SPEC } from '../../engine/roles';
import type {
  AgentId,
  ApprovalGateKind,
  ArchivedOutputEntry,
  AuditVerdict,
  MobileAgentSubTab,
  PendingApprovalGate,
  ReplaySessionState,
  RuntimeEventType,
  RuntimeProvenance,
  StudioThread,
  TeamId,
  ThemeId,
  ThreadEntry,
  WorkflowRunStatus,
} from '../../engine/types';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import {
  ActiveNowParallelDeck,
  type ActiveParallelAgentItem,
  OutputProvenanceStrip,
  SettledEventDurationPill,
  ThreadCardReplayHairline,
} from './WorkflowChoreographyViews';

const RUN_STATUS_LABEL: Record<WorkflowRunStatus, string> = {
  idle: 'Standby',
  running: 'Running',
  awaiting_approval: 'Needs You',
  completed: 'Completed',
};

const RUN_STATUS_ICON: Record<WorkflowRunStatus, VectorIconId> = {
  idle: 'ui_status_planned',
  running: 'ui_status_active',
  awaiting_approval: 'proto_hitl',
  completed: 'ui_status_done',
};

const EVENT_TYPE_LABEL: Record<RuntimeEventType, string> = {
  'run.started': 'Run Started',
  'task.assigned': 'Task Assigned',
  'tool.invoked': 'Tool Call',
  'dossier.relayed': 'Dossier Relay',
  'qa.completed': 'QA Audit',
  'hitl.requested': 'Needs You',
  'hitl.resolved': 'Gate Resolved',
  'output.archived': 'Output Archived',
};

const EVENT_TYPE_ICON: Record<RuntimeEventType, VectorIconId> = {
  'run.started': 'term_dispatch',
  'task.assigned': 'ui_walk',
  'tool.invoked': 'ui_sparkle',
  'dossier.relayed': 'proto_handoff',
  'qa.completed': 'term_probe',
  'hitl.requested': 'proto_hitl',
  'hitl.resolved': 'ui_check',
  'output.archived': 'prop_boxes',
};

const GATE_KIND_LABEL: Record<ApprovalGateKind, string> = {
  pre_publish: 'Pre-Publish',
  spec_signoff: 'Spec Sign-Off',
  merge_signoff: 'Merge Sign-Off',
};

function ProvenanceLinksBar({
  provenance,
  theme,
}: {
  provenance?: RuntimeProvenance;
  theme: ThemeId;
}): ReactElement | null {
  if (!provenance) return null;
  const externalUrl = normalizeSafeOutboundUrl(provenance.externalUrl);
  const issueUrl = normalizeSafeOutboundUrl(provenance.issueUrl);
  const prUrl = normalizeSafeOutboundUrl(provenance.prUrl);
  if (
    !provenance.sourceLabel &&
    !provenance.runRef &&
    !provenance.engineLabel &&
    !externalUrl &&
    !issueUrl &&
    !prUrl
  ) {
    return null;
  }

  return (
    <div
      data-testid="runtime-provenance-links"
      className="flex items-center gap-1.5 flex-wrap text-[9.5px]"
      onClick={(ev) => ev.stopPropagation()}
    >
      {provenance.sourceLabel ? (
        <span
          className="px-1.5 py-0.5 rounded border font-semibold"
          style={{ borderColor: 'var(--border-col)', color: 'var(--text-sub)' }}
        >
          {provenance.sourceLabel}
        </span>
      ) : null}
      {provenance.engineLabel ? (
        <span
          className="px-1.5 py-0.5 rounded border font-mono font-semibold"
          style={{ borderColor: 'var(--border-col)', color: 'var(--text-sub)' }}
        >
          {provenance.engineLabel}
        </span>
      ) : null}
      {provenance.runRef ? (
        <span
          className="px-1.5 py-0.5 rounded font-mono"
          style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          {provenance.runRef}
        </span>
      ) : null}
      {externalUrl ? (
        <a
          href={externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open source"
          className="px-1.5 py-0.5 rounded border font-bold inline-flex items-center gap-1"
          style={{
            borderColor: 'var(--border-col)',
            color: theme === 'cyber' ? '#38bdf8' : 'var(--accent)',
          }}
        >
          <span>Open source</span>
        </a>
      ) : null}
      {issueUrl ? (
        <a
          href={issueUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open issue"
          className="px-1.5 py-0.5 rounded border font-bold inline-flex items-center gap-1"
          style={{
            borderColor: 'var(--border-col)',
            color: theme === 'cyber' ? '#38bdf8' : 'var(--accent)',
          }}
        >
          <span>Open issue</span>
        </a>
      ) : null}
      {prUrl ? (
        <a
          href={prUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open pull request"
          className="px-1.5 py-0.5 rounded border font-bold inline-flex items-center gap-1"
          style={{
            borderColor: 'var(--border-col)',
            color: theme === 'cyber' ? '#38bdf8' : 'var(--accent)',
          }}
        >
          <span>Open pull request</span>
        </a>
      ) : null}
    </div>
  );
}

type ThreadEntryTone =
  | 'default'
  | 'needs_you'
  | 'archived'
  | 'qa_pass'
  | 'qa_revise'
  | 'relay';

function resolveThreadEntryTone(entry: ThreadEntry): ThreadEntryTone {
  if (entry.eventType === 'hitl.requested') return 'needs_you';
  if (entry.eventType === 'output.archived') return 'archived';
  if (entry.eventType === 'dossier.relayed') return 'relay';
  if (entry.eventType === 'qa.completed') {
    return entry.verdict === 'REVISE' ? 'qa_revise' : 'qa_pass';
  }
  return 'default';
}

function formatTimestampLabel(ts: string): string {
  const match = /T(\d{2}:\d{2}:\d{2})/.exec(ts);
  return match ? match[1] : ts;
}

function formatFieldReportBadge(fieldReportPath: string): string {
  const numMatch = /(\d{4})-/.exec(fieldReportPath);
  return numMatch ? `Field Report #${numMatch[1]}` : 'Field Report';
}

function formatElapsedMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens
    .filter((part) => part.length > 0)
    .map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={idx}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code key={idx} className="workflow-md__code">
            {part.slice(1, -1)}
          </code>
        );
      }
      return part;
    });
}

function renderSafeMarkdown(markdown: string): ReactElement {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let idx = 0;
  let blockKey = 0;

  while (idx < lines.length) {
    const rawLine = lines[idx];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      idx += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      idx += 1;
      while (idx < lines.length && !lines[idx].trim().startsWith('```')) {
        codeLines.push(lines[idx]);
        idx += 1;
      }
      if (idx < lines.length) {
        idx += 1;
      }
      blocks.push(
        <pre key={blockKey++} className="workflow-md__pre">
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    if (/^#{1,4}\s+/.test(trimmed)) {
      const headingText = trimmed.replace(/^#{1,4}\s+/, '');
      blocks.push(
        <h4 key={blockKey++} className="workflow-md__heading">
          {renderInlineMarkdown(headingText)}
        </h4>,
      );
      idx += 1;
      continue;
    }

    if (/^(?:[-*]|\d+\.)\s+/.test(trimmed)) {
      const listItems: string[] = [];
      while (idx < lines.length && /^(?:[-*]|\d+\.)\s+/.test(lines[idx].trim())) {
        listItems.push(lines[idx].trim().replace(/^(?:[-*]|\d+\.)\s+/, ''));
        idx += 1;
      }
      blocks.push(
        <ul key={blockKey++} className="workflow-md__list">
          {listItems.map((item, itemIdx) => (
            <li key={itemIdx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (trimmed.startsWith('> ')) {
      blocks.push(
        <blockquote key={blockKey++} className="workflow-md__quote">
          {renderInlineMarkdown(trimmed.slice(2))}
        </blockquote>,
      );
      idx += 1;
      continue;
    }

    if (/^-{3,}$/.test(trimmed)) {
      blocks.push(
        <hr
          key={blockKey++}
          className="border-t my-0.5"
          style={{ borderColor: 'var(--border-col)' }}
        />,
      );
      idx += 1;
      continue;
    }

    const paraLines: string[] = [trimmed];
    idx += 1;
    while (
      idx < lines.length &&
      lines[idx].trim().length > 0 &&
      !lines[idx].trim().startsWith('```') &&
      !/^#{1,4}\s+/.test(lines[idx].trim()) &&
      !/^(?:[-*]|\d+\.)\s+/.test(lines[idx].trim()) &&
      !lines[idx].trim().startsWith('> ') &&
      !/^-{3,}$/.test(lines[idx].trim())
    ) {
      paraLines.push(lines[idx].trim());
      idx += 1;
    }

    blocks.push(
      <p key={blockKey++} className="workflow-md__p">
        {renderInlineMarkdown(paraLines.join(' '))}
      </p>,
    );
  }

  return (
    <div data-testid="safe-markdown-preview" className="workflow-md">
      {blocks}
    </div>
  );
}

function renderAgentChip(
  agentId: AgentId,
  theme: ThemeId,
  onSelectAgent?: (id: AgentId) => void,
): ReactElement {
  const meta = AGENT_ROSTER[agentId];
  if (onSelectAgent) {
    return (
      <button
        type="button"
        onClick={(ev) => {
          ev.stopPropagation();
          onSelectAgent(agentId);
        }}
        className="workflow-thread__inner-interactive px-1.5 py-0.5 rounded-full border inline-flex items-center gap-1 text-[10px] font-bold hover:opacity-85 transition"
        style={{ borderColor: 'var(--border-col)', background: 'var(--bg-panel)' }}
      >
        <FrontPortraitSvg
          agentId={agentId}
          size={16}
          theme={theme}
          className="pointer-events-none"
        />
        <span>{meta.name}</span>
      </button>
    );
  }

  return (
    <span
      className="px-1.5 py-0.5 rounded-full border inline-flex items-center gap-1 text-[10px] font-bold"
      style={{ borderColor: 'var(--border-col)', background: 'var(--bg-panel)' }}
    >
      <FrontPortraitSvg
        agentId={agentId}
        size={16}
        theme={theme}
        className="pointer-events-none"
      />
      <span>{meta.name}</span>
    </span>
  );
}

function renderVerdictBadge(verdict: AuditVerdict, theme: ThemeId): ReactElement {
  const isPass = verdict === 'PASS';
  return (
    <span
      data-verdict={verdict}
      className="px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold inline-flex items-center gap-1"
      style={
        isPass
          ? {
              background: 'rgba(16, 185, 129, 0.16)',
              color: theme === 'cyber' ? '#34d399' : '#059669',
            }
          : {
              background: 'rgba(245, 158, 11, 0.18)',
              color: theme === 'cyber' ? '#fcd34d' : '#b45309',
            }
      }
    >
      <VectorIconSvg
        icon={isPass ? 'ui_check' : 'ui_alert'}
        size={11}
        theme={theme}
        className="pointer-events-none"
      />
      <span>{verdict}</span>
    </span>
  );
}

export interface ThreadPanelContentProps {
  runStatus: WorkflowRunStatus;
  entries: ThreadEntry[];
  theme: ThemeId;
  onSelectAgent?: (agentId: AgentId) => void;
  composerSlot?: ReactNode;
  activeRunTitle?: string;
  activeRunId?: string | null;
  retainedThreadsByRun?: Readonly<Record<string, ThreadEntry[]>>;
  viewedThreadRunId?: string | null;
  highlightedThreadEntryId?: string | null;
  replaySession?: ReplaySessionState | null;
  threads?: ReadonlyArray<StudioThread>;
  displayedThreadId?: string | null;
  displayedSquadId?: TeamId;
  lastReplayFocusEntryId?: string | null;
  scrollHostOpen?: boolean;
  freeze?: boolean;
  compact?: boolean;
  onSelectStudioThread?: (threadId: string) => void;
  onStartReplay?: (entryId: string) => void;
  onFocusLiveEntry?: (entryId: string) => void;
  onReturnToActiveRun?: () => void;
}

interface ActiveNowParallelSectionProps {
  theme: ThemeId;
  activeByAgent: ReadonlyArray<{ agentId: AgentId; entry: ThreadEntry }>;
  compact: boolean;
  freeze: boolean;
  onSelectAgent?: (agentId: AgentId) => void;
  onFocusLiveEntry?: (entryId: string) => void;
}

/** Computes active-task elapsed time using real clock alignment or persistent store ingest anchor. */
export function computeActiveParallelElapsedMs(
  entry: ThreadEntry,
  nowMs: number,
  maxStartMs: number,
  freeze: boolean,
): number {
  const startMs = Date.parse(entry.startedAt);
  if (freeze) {
    return Number.isFinite(startMs) ? Math.max(0, maxStartMs - startMs) : 0;
  }
  const wallDelta = Number.isFinite(startMs) ? nowMs - startMs : -1;
  if (wallDelta >= 0 && wallDelta < 3_600_000) {
    return wallDelta;
  }
  if (typeof entry.liveStartedAtMs === 'number' && Number.isFinite(entry.liveStartedAtMs)) {
    return Math.max(0, nowMs - entry.liveStartedAtMs);
  }
  return Number.isFinite(startMs) ? Math.max(0, maxStartMs - startMs) : 0;
}

/** Attaches a single 1s interval while active parallel tasks exist and returns deterministic cleanup. */
export function attachActiveNowInterval(
  active: boolean,
  onTick: () => void,
  intervalMs = 1000,
): () => void {
  if (!active) {
    return () => {};
  }
  const timer = setInterval(onTick, intervalMs);
  return () => clearInterval(timer);
}

function ActiveNowParallelSection({
  theme,
  activeByAgent,
  compact,
  freeze,
  onSelectAgent,
  onFocusLiveEntry,
}: ActiveNowParallelSectionProps): ReactElement | null {
  const hasActiveAgents = !freeze && activeByAgent.length > 0;
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    return attachActiveNowInterval(hasActiveAgents, () => setNowTick(Date.now()), 1000);
  }, [hasActiveAgents]);

  if (activeByAgent.length === 0) {
    return null;
  }

  const maxStartMs = activeByAgent.reduce((maxVal, item) => {
    const parsed = Date.parse(item.entry.startedAt);
    return Number.isFinite(parsed) && parsed > maxVal ? parsed : maxVal;
  }, 0);

  const items: ActiveParallelAgentItem[] = activeByAgent.map(({ agentId, entry }) => {
    const meta = AGENT_ROSTER[agentId] ?? AGENT_ROSTER.ara;
    const roleId = entry.role ?? 'builder';
    const roleSpec = ROLES_SPEC[roleId];
    const mcpSpec = entry.mcp ? MCP_MODULES[entry.mcp] : null;
    const elapsedMs = computeActiveParallelElapsedMs(entry, nowTick, maxStartMs, freeze);

    return {
      agentId,
      agentName: meta.name,
      roleId,
      roleLabel: roleSpec.name,
      mcpId: entry.mcp,
      mcpLabel: mcpSpec?.name,
      taskSummary: entry.title || entry.summary,
      elapsedLabel: formatElapsedMmSs(elapsedMs),
      progress: null,
    };
  });

  return (
    <ActiveNowParallelDeck
      theme={theme}
      items={items}
      compact={compact}
      reducedMotion={freeze}
      onFocusAgent={(agentId) => {
        const match = activeByAgent.find((item) => item.agentId === agentId);
        if (match && onFocusLiveEntry) {
          onFocusLiveEntry(match.entry.id);
          return;
        }
        onSelectAgent?.(agentId);
      }}
    />
  );
}

function findScrollableContainer(node: HTMLElement | null): HTMLElement | null {
  let cur: HTMLElement | null = node?.parentElement ?? null;
  while (cur && cur.tagName !== 'BODY' && cur.tagName !== 'HTML') {
    if (cur.scrollHeight > cur.clientHeight + 4) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return node;
}

function shouldReduceScrollMotion(freeze: boolean): boolean {
  if (freeze) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }
  return false;
}

function ThreadAutoScrollEffect({
  activeFocusId,
  scrollHostOpen,
  freeze,
  historyCount,
}: {
  activeFocusId: string | null;
  scrollHostOpen: boolean;
  freeze: boolean;
  historyCount: number;
}): null {
  const pendingTargetRef = useRef<string | null>(null);
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  void anchorRef;

  useEffect(() => {
    if (activeFocusId) {
      pendingTargetRef.current = activeFocusId;
    }
  }, [activeFocusId]);

  useEffect(() => {
    const targetId = pendingTargetRef.current;
    if (!targetId || !scrollHostOpen || typeof document === 'undefined') return;
    const escaped =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(targetId)
        : targetId.replace(/"/g, '\\"');
    const cardEl = document.querySelector<HTMLElement>(
      `[data-testid="thread-entry-${escaped}"]`,
    );
    if (!cardEl) return;
    pendingTargetRef.current = null;
    const container = findScrollableContainer(cardEl);
    if (!container || container.scrollHeight <= container.clientHeight + 2) return;
    const containerRect = container.getBoundingClientRect();
    const cardRect = cardEl.getBoundingClientRect();
    const targetTop =
      container.scrollTop +
      (cardRect.top - containerRect.top) -
      Math.max(8, (container.clientHeight - cardRect.height) / 2);
    const clampedTop = Math.max(0, Math.round(targetTop));
    const snap = shouldReduceScrollMotion(freeze);
    if (!snap && typeof container.scrollTo === 'function') {
      container.scrollTo({ top: clampedTop, behavior: 'smooth' });
    } else {
      container.scrollTop = clampedTop;
    }
  }, [activeFocusId, scrollHostOpen, freeze, historyCount]);

  return null;
}

export function ThreadPanelContent({
  runStatus,
  entries,
  theme,
  onSelectAgent,
  composerSlot,
  activeRunTitle,
  activeRunId = null,
  retainedThreadsByRun,
  viewedThreadRunId = null,
  highlightedThreadEntryId = null,
  replaySession = null,
  threads,
  displayedThreadId = null,
  displayedSquadId,
  lastReplayFocusEntryId = null,
  scrollHostOpen = true,
  freeze = false,
  compact = false,
  onSelectStudioThread,
  onStartReplay,
  onFocusLiveEntry,
  onReturnToActiveRun,
}: ThreadPanelContentProps): ReactElement {
  const statusLabel = RUN_STATUS_LABEL[runStatus];
  const statusIcon = RUN_STATUS_ICON[runStatus];
  const isViewingRetainedRun = Boolean(
    viewedThreadRunId &&
      activeRunId &&
      viewedThreadRunId !== activeRunId &&
      retainedThreadsByRun?.[viewedThreadRunId],
  );
  const displayedEntries = isViewingRetainedRun && viewedThreadRunId
    ? retainedThreadsByRun![viewedThreadRunId]
    : entries;

  const { activeByAgent, historyEntries } = deriveThreadPresentation(displayedEntries);
  const activeFocusId =
    replaySession?.entryId ?? lastReplayFocusEntryId ?? highlightedThreadEntryId ?? null;

  const activeThreadObj =
    threads?.find((t) => t.threadId === displayedThreadId) ?? null;

  return (
    <div
      data-testid="workflow-thread-panel"
      data-theme={theme}
      data-run-status={runStatus}
      data-squad-id={displayedSquadId}
      className="workflow-thread"
    >
      <ThreadAutoScrollEffect
        activeFocusId={activeFocusId}
        scrollHostOpen={scrollHostOpen}
        freeze={freeze}
        historyCount={historyEntries.length}
      />
      {composerSlot ? <div className="workflow-thread__composer">{composerSlot}</div> : null}

      {threads && threads.length > 0 && onSelectStudioThread ? (
        <div data-testid="squad-thread-selector" className="squad-thread-selector">
          <label
            htmlFor="squadThreadSelect"
            className="squad-thread-selector__label"
          >
            Thread
          </label>
          <select
            id="squadThreadSelect"
            data-testid="squad-thread-select"
            aria-label="Select Thread"
            value={displayedThreadId ?? threads[0]?.threadId ?? ''}
            onChange={(ev) => onSelectStudioThread(ev.target.value)}
            className="squad-thread-selector__select"
          >
            {threads.map((item) => (
              <option key={item.threadId} value={item.threadId}>
                {item.title}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div className="workflow-thread__header">
        <div className="flex items-center gap-2 min-w-0">
          <span
            data-testid="workflow-thread-status-badge"
            data-status={runStatus}
            className="workflow-thread__status-pill shrink-0"
          >
            <VectorIconSvg
              icon={statusIcon}
              size={12}
              theme={theme}
              className="pointer-events-none"
            />
            <span>{statusLabel}</span>
          </span>
          <span className="text-[11px] font-bold truncate">
            {isViewingRetainedRun
              ? 'Retained Run'
              : (activeThreadObj?.title ?? activeRunTitle ?? 'Workflow Event Stream')}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {replaySession?.mode === 'flow' ? (
            <span
              data-testid="thread-playing-chronologically-badge"
              className="thread-playing-badge"
            >
              Playing Chronologically ^
            </span>
          ) : null}
          {isViewingRetainedRun && onReturnToActiveRun ? (
            <button
              type="button"
              data-testid="thread-return-active-run-btn"
              onClick={onReturnToActiveRun}
              className="workflow-thread__restore-btn"
            >
              <span>Active Run</span>
            </button>
          ) : null}
          <span
            className="text-[9.5px] font-mono font-semibold"
            style={{ color: 'var(--text-sub)' }}
          >
            {`${displayedEntries.length} ${displayedEntries.length === 1 ? 'Event' : 'Events'}`}
          </span>
        </div>
      </div>

      {activeByAgent.length > 0 ? (
        <ActiveNowParallelSection
          theme={theme}
          activeByAgent={activeByAgent}
          compact={compact}
          freeze={freeze}
          onSelectAgent={onSelectAgent}
          onFocusLiveEntry={onFocusLiveEntry}
        />
      ) : null}

      {displayedEntries.length === 0 ? (
        <div
          data-testid="workflow-thread-empty"
          className="ui-card p-4 text-center flex flex-col items-center gap-2"
        >
          <VectorIconSvg
            icon="term_dispatch"
            size={24}
            theme={theme}
            className="pointer-events-none"
          />
          <div className="text-xs font-bold">No active workflow events yet</div>
          <p className="m-0 text-[10.5px] leading-relaxed" style={{ color: 'var(--text-sub)' }}>
            Dispatch a prompt from the command bar or pick a Scenario or Software Factory sprint
            replay to observe Agents collaborating across the Floorplan.
          </p>
        </div>
      ) : (
        <section aria-label="Workflow history" className="flex flex-col gap-2">
          {historyEntries.map((entry) => {
            const tone = resolveThreadEntryTone(entry);
            const eventLabel = EVENT_TYPE_LABEL[entry.eventType];
            const eventIcon = EVENT_TYPE_ICON[entry.eventType];
            const roleSpec = entry.role ? ROLES_SPEC[entry.role] : null;
            const mcpSpec = entry.mcp ? MCP_MODULES[entry.mcp] : null;
            const canReplay = isEntryReplayable(entry);
            const isReplayingEntry = replaySession?.entryId === entry.id;
            const isHighlighted = highlightedThreadEntryId === entry.id;

            return (
              <article
                key={entry.id}
                data-testid={`thread-entry-${entry.id}`}
                data-event-type={entry.eventType}
                data-tone={tone}
                data-replayable={canReplay && onStartReplay ? 'true' : 'false'}
                data-replaying={isReplayingEntry ? 'true' : undefined}
                data-highlighted={isHighlighted ? 'true' : undefined}
                className="workflow-thread__entry"
              >
                {canReplay && onStartReplay ? (
                  <button
                    type="button"
                    data-testid={`thread-card-activate-${entry.id}`}
                    aria-label={`Replay turn: ${entry.title}`}
                    aria-pressed={isReplayingEntry}
                    onClick={() => onStartReplay(entry.id)}
                    className="thread-card-activate-overlay"
                  />
                ) : !canReplay && onFocusLiveEntry ? (
                  <button
                    type="button"
                    data-testid={`thread-card-activate-${entry.id}`}
                    aria-label={`Focus turn: ${entry.title}`}
                    onClick={() => onFocusLiveEntry(entry.id)}
                    className="thread-card-activate-overlay"
                  />
                ) : null}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 flex-wrap">
                    <span
                      className="px-2 py-0.5 rounded-full text-[9.5px] font-extrabold inline-flex items-center gap-1"
                      style={{
                        background:
                          entry.eventType === 'hitl.requested'
                            ? 'rgba(245, 158, 11, 0.2)'
                            : entry.eventType === 'output.archived'
                              ? 'rgba(16, 185, 129, 0.16)'
                              : 'var(--accent-soft)',
                        color:
                          entry.eventType === 'hitl.requested'
                            ? theme === 'cyber'
                              ? '#fcd34d'
                              : '#b45309'
                            : entry.eventType === 'output.archived'
                              ? theme === 'cyber'
                                ? '#34d399'
                                : '#059669'
                              : 'var(--accent)',
                      }}
                    >
                      <VectorIconSvg
                        icon={eventIcon}
                        size={12}
                        theme={theme}
                        className="pointer-events-none"
                      />
                      <span>{eventLabel}</span>
                    </span>

                    {entry.eventType === 'hitl.requested' ? (
                      <span
                        className="px-1.5 py-0.5 rounded text-[9px] font-extrabold"
                        style={{
                          background: 'rgba(245, 158, 11, 0.18)',
                          color: theme === 'cyber' ? '#fcd34d' : '#b45309',
                        }}
                      >
                        NEEDS YOU
                      </span>
                    ) : null}

                    {entry.pr !== undefined ? (
                      <span
                        className="px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold"
                        style={{
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }}
                      >
                        {`PR #${entry.pr}`}
                      </span>
                    ) : null}
                  </span>

                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    <SettledEventDurationPill
                      durationMs={entry.durationMs}
                      theme={theme}
                    />
                    <span
                      className="text-[9.5px] font-mono"
                      style={{ color: 'var(--text-sub)' }}
                    >
                      {formatTimestampLabel(entry.ts)}
                    </span>
                  </span>
                </div>

                {roleSpec || mcpSpec || entry.verdict || entry.auditEngine ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {roleSpec ? (
                      <span
                        className="px-1.5 py-0.5 rounded border inline-flex items-center gap-1 text-[9.5px] font-bold"
                        style={{ borderColor: 'var(--border-col)' }}
                      >
                        <VectorIconSvg
                          icon={roleSpec.icon}
                          size={11}
                          theme={theme}
                          className="pointer-events-none"
                        />
                        <span>{roleSpec.name}</span>
                      </span>
                    ) : null}

                    {mcpSpec ? (
                      <span
                        data-testid={`thread-mcp-badge-${entry.id}`}
                        className="px-1.5 py-0.5 rounded border inline-flex items-center gap-1 text-[9.5px] font-bold"
                        style={{
                          borderColor: 'var(--border-col)',
                          background: 'var(--accent-soft)',
                        }}
                      >
                        <VectorIconSvg
                          icon={mcpSpec.icon}
                          size={11}
                          theme={theme}
                          className="pointer-events-none"
                        />
                        <span>{mcpSpec.name}</span>
                      </span>
                    ) : null}

                    {entry.outputKind ? (
                      <span
                        data-testid={`thread-output-kind-${entry.id}`}
                        className="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold"
                        style={{
                          background: 'rgba(16, 185, 129, 0.14)',
                          color: theme === 'cyber' ? '#6ee7b7' : '#047857',
                        }}
                      >
                        {formatOutputKindLabel(entry.outputKind)}
                      </span>
                    ) : null}

                    {entry.verdict ? renderVerdictBadge(entry.verdict, theme) : null}

                    {entry.auditEngine ? (
                      <span
                        data-testid={`thread-audit-engine-${entry.id}`}
                        className="px-1.5 py-0.5 rounded border font-mono text-[9px] font-semibold"
                        style={{
                          borderColor: 'var(--border-col)',
                          color: 'var(--text-sub)',
                        }}
                      >
                        {`Engine: ${entry.auditEngine}`}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {entry.eventType === 'dossier.relayed' &&
                (entry.fromAgentId || entry.toAgentId || entry.delivered) ? (
                  <div
                    className="px-2 py-1.5 rounded-lg border flex items-center justify-between gap-2 flex-wrap"
                    style={{
                      borderColor: 'var(--border-col)',
                      background: 'rgba(8, 145, 178, 0.08)',
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5 flex-wrap text-[10px] font-semibold">
                      <span style={{ color: 'var(--text-sub)' }}>From</span>
                      {entry.fromAgentId
                        ? renderAgentChip(entry.fromAgentId, theme, onSelectAgent)
                        : null}
                      <VectorIconSvg
                        icon="ui_arrow_right"
                        size={13}
                        theme={theme}
                        className="pointer-events-none"
                      />
                      <span style={{ color: 'var(--text-sub)' }}>To</span>
                      {entry.toAgentId ? (
                        renderAgentChip(entry.toAgentId, theme, onSelectAgent)
                      ) : (
                        <span className="text-[10px] font-bold">Archive Outbox</span>
                      )}
                    </span>

                    {entry.delivered ? (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold inline-flex items-center gap-1"
                        style={{
                          background: 'rgba(16, 185, 129, 0.16)',
                          color: theme === 'cyber' ? '#34d399' : '#059669',
                        }}
                      >
                        <VectorIconSvg
                          icon="ui_check"
                          size={10}
                          theme={theme}
                          className="pointer-events-none"
                        />
                        <span>Delivered</span>
                      </span>
                    ) : null}
                  </div>
                ) : entry.fromAgentId || entry.toAgentId ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {entry.fromAgentId
                      ? renderAgentChip(entry.fromAgentId, theme, onSelectAgent)
                      : null}
                    {entry.fromAgentId && entry.toAgentId ? (
                      <VectorIconSvg
                        icon="ui_arrow_right"
                        size={12}
                        theme={theme}
                        className="pointer-events-none"
                      />
                    ) : null}
                    {entry.toAgentId
                      ? renderAgentChip(entry.toAgentId, theme, onSelectAgent)
                      : null}
                  </div>
                ) : null}

                <div className="text-[11px] font-bold leading-snug">{entry.title}</div>
                <p className="m-0 text-[10.5px] leading-relaxed" style={{ color: 'var(--text-sub)' }}>
                  {entry.summary}
                </p>

                <ProvenanceLinksBar provenance={entry.provenance} theme={theme} />

                {isReplayingEntry ? (
                  <ThreadCardReplayHairline
                    entryId={entry.id}
                    theme={theme}
                    progress={replaySession?.progress}
                    reducedMotion={freeze}
                  />
                ) : null}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}

export interface OutputsPanelContentProps {
  outputs: ArchivedOutputEntry[];
  pendingApprovalGate: PendingApprovalGate | null;
  selectedOutputId?: string | null;
  revisionsDisabled?: boolean;
  gateMutationsDisabled?: boolean;
  readOnlyReason?: string | null;
  conflictNotice?: { message: string; recoveryHint?: string } | null;
  preserveDraftOnSubmit?: boolean;
  onRefreshConflict?: () => void;
  theme: ThemeId;
  activeRunId?: string | null;
  retainedThreadsByRun?: Readonly<Record<string, ThreadEntry[]>>;
  onSelectOutput?: (id: string) => void;
  onApprovePendingGate?: () => void;
  onRequestPendingRevisions?: (feedback: string) => void;
  onRequestOutputRevisions?: (outputId: string, feedback: string) => void;
  onReplaySealing?: (outputId: string) => void;
  onViewRunInThread?: (outputId: string) => void;
}

export function OutputsPanelContent({
  outputs,
  pendingApprovalGate,
  selectedOutputId,
  revisionsDisabled = false,
  gateMutationsDisabled = false,
  readOnlyReason = null,
  conflictNotice = null,
  preserveDraftOnSubmit = false,
  onRefreshConflict,
  theme,
  activeRunId = null,
  retainedThreadsByRun,
  onSelectOutput,
  onApprovePendingGate,
  onRequestPendingRevisions,
  onRequestOutputRevisions,
  onReplaySealing,
  onViewRunInThread,
}: OutputsPanelContentProps): ReactElement {
  const [pendingFeedback, setPendingFeedback] = useState<string>('');
  const [localSelectedId, setLocalSelectedId] = useState<string | null>(null);
  const [outputFeedback, setOutputFeedback] = useState<string>('');

  const activeOutputId =
    selectedOutputId !== undefined
      ? selectedOutputId
      : (localSelectedId ?? outputs[0]?.id ?? null);

  const handlePendingReviseSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (gateMutationsDisabled) return;
    const trimmed = pendingFeedback.trim();
    onRequestPendingRevisions?.(trimmed || 'Refine draft details');
    if (!preserveDraftOnSubmit) {
      setPendingFeedback('');
    }
  };

  return (
    <div data-testid="workflow-outputs-panel" data-theme={theme} className="workflow-outputs">
      {pendingApprovalGate ? (
        <section
          data-testid="outputs-pending-draft-card"
          className="workflow-outputs__pending-card"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span
              className="px-2 py-0.5 rounded-full text-[9.5px] font-extrabold inline-flex items-center gap-1"
              style={{
                background: 'rgba(245, 158, 11, 0.2)',
                color: theme === 'cyber' ? '#fcd34d' : '#b45309',
              }}
            >
              <VectorIconSvg
                icon="proto_hitl"
                size={12}
                theme={theme}
                className="pointer-events-none"
              />
              <span>Pending Draft Under Review</span>
            </span>

            <span className="inline-flex items-center gap-1.5">
              <span
                className="px-1.5 py-0.5 rounded text-[9px] font-bold border"
                style={{ borderColor: 'var(--border-col)' }}
              >
                {GATE_KIND_LABEL[pendingApprovalGate.gateKind]}
              </span>
              {pendingApprovalGate.qaVerified ? (
                <span
                  className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold inline-flex items-center gap-1"
                  style={{
                    background: 'rgba(16, 185, 129, 0.16)',
                    color: theme === 'cyber' ? '#34d399' : '#059669',
                  }}
                >
                  <VectorIconSvg
                    icon="ui_check"
                    size={10}
                    theme={theme}
                    className="pointer-events-none"
                  />
                  <span>QA PASS</span>
                </span>
              ) : null}
            </span>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <FrontPortraitSvg
              agentId={pendingApprovalGate.agentId}
              size={28}
              theme={theme}
              className="pointer-events-none"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">{pendingApprovalGate.title}</div>
              <div
                className="text-[10px] font-semibold truncate"
                style={{ color: 'var(--text-sub)' }}
              >
                {`${AGENT_ROSTER[pendingApprovalGate.agentId].name} | ${ROLES_SPEC[pendingApprovalGate.role].name}`}
              </div>
            </div>
          </div>

          <p className="m-0 text-[10.5px] leading-relaxed" style={{ color: 'var(--text-sub)' }}>
            {pendingApprovalGate.summary}
          </p>

          {renderSafeMarkdown(pendingApprovalGate.draftMarkdown)}

          {gateMutationsDisabled && readOnlyReason ? (
            <div
              data-testid="outputs-readonly-notice"
              className="px-2 py-1 rounded-lg border text-[10px] font-semibold"
              style={{
                borderColor: 'rgba(217, 119, 6, 0.45)',
                background: 'rgba(245, 158, 11, 0.14)',
                color: theme === 'cyber' ? '#fcd34d' : '#92400e',
              }}
            >
              {readOnlyReason}
            </div>
          ) : null}

          {conflictNotice ? (
            <div
              data-testid="outputs-conflict-notice"
              role="alert"
              className="px-2 py-1.5 rounded-lg border text-[10px] flex flex-col gap-1"
              style={{
                borderColor: 'rgba(225, 29, 72, 0.45)',
                background: 'rgba(225, 29, 72, 0.12)',
                color: theme === 'cyber' ? '#fda4af' : '#9f1239',
              }}
            >
              <div className="font-bold">{conflictNotice.message}</div>
              {conflictNotice.recoveryHint ? <div>{conflictNotice.recoveryHint}</div> : null}
              {onRefreshConflict ? (
                <button
                  type="button"
                  onClick={onRefreshConflict}
                  className="self-start px-2 py-0.5 rounded border text-[9.5px] font-extrabold cursor-pointer"
                  style={{ borderColor: 'currentColor' }}
                >
                  Inspect Authoritative State
                </button>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            data-testid="outputs-approve-btn"
            disabled={gateMutationsDisabled}
            aria-disabled={gateMutationsDisabled ? 'true' : undefined}
            title={gateMutationsDisabled ? (readOnlyReason ?? undefined) : undefined}
            onClick={() => {
              if (!gateMutationsDisabled) onApprovePendingGate?.();
            }}
            className="w-full py-1.5 px-3 rounded-xl text-[11px] font-extrabold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              background: '#059669',
              ...(gateMutationsDisabled ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
            }}
          >
            <VectorIconSvg
              icon="ui_check"
              size={13}
              theme={theme}
              className="pointer-events-none"
            />
            <span>Approve &amp; Publish</span>
          </button>

          <form onSubmit={handlePendingReviseSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              data-testid="outputs-revise-input"
              disabled={gateMutationsDisabled}
              value={pendingFeedback}
              onChange={(ev) => setPendingFeedback(ev.target.value)}
              placeholder={gateMutationsDisabled ? 'Read-only runtime' : 'Describe requested revisions...'}
              aria-label="Pending draft revision notes"
              className="workflow-outputs__input"
            />
            <button
              type="submit"
              data-testid="outputs-revise-submit-btn"
              disabled={gateMutationsDisabled}
              aria-disabled={gateMutationsDisabled ? 'true' : undefined}
              className="h-7 px-2.5 rounded-lg border text-[10px] font-extrabold shrink-0 cursor-pointer"
              style={{
                borderColor: 'rgba(217, 119, 6, 0.55)',
                background: 'rgba(245, 158, 11, 0.16)',
                color: theme === 'cyber' ? '#fcd34d' : '#b45309',
                ...(gateMutationsDisabled ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
              }}
            >
              Request Revisions
            </button>
          </form>
        </section>
      ) : null}

      {outputs.length === 0 && !pendingApprovalGate ? (
        <div
          data-testid="workflow-outputs-empty"
          className="ui-card p-4 text-center flex flex-col items-center gap-2"
        >
          <VectorIconSvg
            icon="prop_boxes"
            size={24}
            theme={theme}
            className="pointer-events-none"
          />
          <div className="text-xs font-bold">No archived Outputs yet</div>
          <p className="m-0 text-[10.5px] leading-relaxed" style={{ color: 'var(--text-sub)' }}>
            Human-approved work products sealed at the Output Outbox appear here with full Markdown
            previews.
          </p>
        </div>
      ) : null}

      {outputs.map((entry) => {
        const isSelected = activeOutputId === entry.id;
        const authorMeta = AGENT_ROSTER[entry.authorId];
        const roleSpec = ROLES_SPEC[entry.role];
        const canReplaySealing = Boolean(
          onReplaySealing &&
            entry.snapshotBeforeSeal &&
            entry.sealingActScript &&
            entry.sealingActScript.length > 0,
        );
        const hasSourceRun = Boolean(
          onViewRunInThread &&
            entry.sourceRunId &&
            (entry.sourceRunId === activeRunId ||
              (retainedThreadsByRun?.[entry.sourceRunId]?.length ?? 0) > 0),
        );
        const hasProvenanceMeta = Boolean(
          canReplaySealing || hasSourceRun || entry.provenanceStationLabel,
        );

        return (
          <article
            key={entry.id}
            data-testid={`output-entry-${entry.number}`}
            data-selected={String(isSelected)}
            data-degraded-fallback={String(Boolean(entry.degradedFallback))}
            className="workflow-outputs__card"
          >
            <button
              type="button"
              onClick={() => {
                setLocalSelectedId(entry.id);
                onSelectOutput?.(entry.id);
              }}
              className="w-full text-left flex flex-col gap-1.5 cursor-pointer bg-transparent border-0 p-0"
              style={{ color: 'inherit' }}
            >
              <div className="w-full flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 flex-wrap">
                  <span
                    className="px-2 py-0.5 rounded-full text-[9.5px] font-extrabold inline-flex items-center gap-1"
                    style={{
                      background: 'rgba(16, 185, 129, 0.16)',
                      color: theme === 'cyber' ? '#34d399' : '#059669',
                    }}
                  >
                    <VectorIconSvg
                      icon="prop_boxes"
                      size={12}
                      theme={theme}
                      className="pointer-events-none"
                    />
                    <span>{`OUTPUT #${entry.number}`}</span>
                  </span>

                  {entry.qaVerified ? (
                    <span
                      className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold inline-flex items-center gap-1"
                      style={{
                        background: 'rgba(16, 185, 129, 0.16)',
                        color: theme === 'cyber' ? '#34d399' : '#059669',
                      }}
                    >
                      <VectorIconSvg
                        icon="ui_check"
                        size={10}
                        theme={theme}
                        className="pointer-events-none"
                      />
                      <span>QA PASS</span>
                    </span>
                  ) : null}

                  {entry.pr !== undefined ? (
                    <span
                      className="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold"
                      style={{
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }}
                    >
                      {`PR #${entry.pr}`}
                    </span>
                  ) : null}

                  {entry.fieldReportPath ? (
                    <span
                      data-field-report={entry.fieldReportPath}
                      className="px-1.5 py-0.5 rounded border text-[9px] font-bold inline-flex items-center gap-1"
                      style={{ borderColor: 'var(--border-col)' }}
                    >
                      <VectorIconSvg
                        icon="ui_guide"
                        size={10}
                        theme={theme}
                        className="pointer-events-none"
                      />
                      <span>{formatFieldReportBadge(entry.fieldReportPath)}</span>
                    </span>
                  ) : null}
                </span>

                <span
                  className="text-[9.5px] font-mono shrink-0"
                  style={{ color: 'var(--text-sub)' }}
                >
                  {formatTimestampLabel(entry.archivedAt)}
                </span>
              </div>

              <div className="text-xs font-bold leading-snug">{entry.title}</div>
              <p className="m-0 text-[10.5px] leading-relaxed" style={{ color: 'var(--text-sub)' }}>
                {entry.summary}
              </p>

              <div className="w-full flex items-center justify-between gap-2 flex-wrap pt-0.5">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold">
                  <FrontPortraitSvg
                    agentId={entry.authorId}
                    size={20}
                    theme={theme}
                    className="pointer-events-none"
                  />
                  <span>{`${authorMeta.name} | ${roleSpec.name}`}</span>
                </span>

                <span
                  data-testid={`output-destination-${entry.number}`}
                  className="px-2 py-0.5 rounded-full text-[9.5px] font-bold inline-flex items-center gap-1"
                  style={
                    entry.degradedFallback
                      ? {
                          background: 'rgba(245, 158, 11, 0.18)',
                          color: theme === 'cyber' ? '#fcd34d' : '#b45309',
                        }
                      : {
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }
                  }
                >
                  <VectorIconSvg
                    icon={entry.degradedFallback ? 'ui_alert' : 'prop_boxes'}
                    size={11}
                    theme={theme}
                    className="pointer-events-none"
                  />
                  <span>{entry.destinationLabel}</span>
                </span>
              </div>
            </button>

            {hasProvenanceMeta ? (
              <OutputProvenanceStrip
                outputNumber={entry.number}
                theme={theme}
                canReplaySealing={canReplaySealing}
                canViewRun={hasSourceRun}
                provenanceStationLabel={entry.provenanceStationLabel}
                onReplaySealing={
                  canReplaySealing && onReplaySealing
                    ? () => onReplaySealing(entry.id)
                    : undefined
                }
                onViewRunInThread={
                  hasSourceRun && onViewRunInThread
                    ? () => onViewRunInThread(entry.id)
                    : undefined
                }
              />
            ) : null}

            <ProvenanceLinksBar provenance={entry.provenance} theme={theme} />

            {isSelected ? (
              <div
                className="pt-2 border-t flex flex-col gap-2"
                style={{ borderColor: 'var(--border-col)' }}
              >
                {renderSafeMarkdown(entry.markdownBody)}

                {!revisionsDisabled ? (
                  <form
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      const trimmed = outputFeedback.trim();
                      onRequestOutputRevisions?.(
                        entry.id,
                        trimmed || `Re-open OUTPUT #${entry.number} for revisions`,
                      );
                      setOutputFeedback('');
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={outputFeedback}
                      onChange={(ev) => setOutputFeedback(ev.target.value)}
                      placeholder="Optional revision note..."
                      aria-label={`Revision notes for Output #${entry.number}`}
                      className="workflow-outputs__input"
                    />
                    <button
                      type="submit"
                      data-testid="output-request-revisions-btn"
                      className="h-7 px-2.5 rounded-lg border text-[10px] font-bold shrink-0 cursor-pointer"
                      style={{
                        borderColor: 'var(--border-col)',
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }}
                    >
                      Request Revisions
                    </button>
                  </form>
                ) : null}
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

export interface MobileAgentSubTabBarProps {
  activeSubTab: MobileAgentSubTab;
  onSelectSubTab: (tab: MobileAgentSubTab) => void;
  pendingGateCount?: number;
  outputCount?: number;
  theme: ThemeId;
}

export function MobileAgentSubTabBar({
  activeSubTab,
  onSelectSubTab,
  pendingGateCount = 0,
  outputCount = 0,
  theme,
}: MobileAgentSubTabBarProps): ReactElement {
  return (
    <div
      role="tablist"
      aria-label="Agent workspace views"
      data-testid="mobile-agent-subtab-bar"
      data-theme={theme}
      className="workflow-mobile-subtabs"
    >
      <button
        type="button"
        role="tab"
        data-testid="mobile-subtab-inspector"
        data-active={String(activeSubTab === 'inspector')}
        aria-selected={activeSubTab === 'inspector'}
        onClick={() => onSelectSubTab('inspector')}
        className="workflow-mobile-subtabs__tab"
      >
        <span>Inspector</span>
      </button>

      <button
        type="button"
        role="tab"
        data-testid="mobile-subtab-thread"
        data-active={String(activeSubTab === 'thread')}
        aria-selected={activeSubTab === 'thread'}
        onClick={() => onSelectSubTab('thread')}
        className="workflow-mobile-subtabs__tab"
      >
        <span>Thread</span>
        {pendingGateCount > 0 ? (
          <span
            data-testid="mobile-subtab-thread-gate-badge"
            className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold leading-none inline-flex items-center gap-1"
            style={{
              background: activeSubTab === 'thread' ? 'rgba(255,255,255,0.24)' : '#f59e0b',
              color: '#ffffff',
            }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-white inline-block" />
            <span>{pendingGateCount}</span>
          </span>
        ) : null}
      </button>

      <button
        type="button"
        role="tab"
        data-testid="mobile-subtab-outputs"
        data-active={String(activeSubTab === 'outputs')}
        aria-selected={activeSubTab === 'outputs'}
        onClick={() => onSelectSubTab('outputs')}
        className="workflow-mobile-subtabs__tab"
      >
        <span>Outputs</span>
        {outputCount > 0 ? (
          <span
            data-testid="mobile-subtab-outputs-count-badge"
            className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold leading-none"
            style={{
              background:
                activeSubTab === 'outputs' ? 'rgba(255,255,255,0.24)' : 'var(--accent-soft)',
              color: activeSubTab === 'outputs' ? '#ffffff' : 'var(--accent)',
            }}
          >
            {outputCount}
          </span>
        ) : null}
      </button>
    </div>
  );
}

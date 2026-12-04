import type { ReactElement } from 'react';
import { MCP_MODULE_ICON_MAP, ROLE_ICON_MAP } from '../../engine/icons';
import type { AgentId, McpModuleId, RoleId, ThemeId } from '../../engine/types';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import '../choreography.css';

export interface ActiveParallelAgentItem {
  agentId: AgentId;
  agentName: string;
  roleId: RoleId;
  roleLabel: string;
  mcpId?: McpModuleId;
  mcpLabel?: string;
  taskSummary: string;
  elapsedLabel: string;
  progress?: number | null;
}

export interface ActiveNowParallelDeckProps {
  theme: ThemeId;
  items: ReadonlyArray<ActiveParallelAgentItem>;
  compact?: boolean;
  reducedMotion?: boolean;
  onFocusAgent: (agentId: AgentId) => void;
}

export interface SettledEventDurationPillProps {
  durationMs?: number | null;
  theme: ThemeId;
  label?: string;
}

export interface ThreadCardReplayControlsProps {
  entryId: string;
  theme: ThemeId;
  canReplay: boolean;
  isReplaying: boolean;
  replayProgress?: number;
  reducedMotion?: boolean;
  onStartReplay: (entryId: string) => void;
}

export interface OutputProvenanceStripProps {
  outputNumber: number;
  theme: ThemeId;
  canReplaySealing: boolean;
  canViewRun: boolean;
  provenanceStationLabel?: string | null;
  onReplaySealing?: () => void;
  onViewRunInThread?: () => void;
}

function clampUnitProgress(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function formatSettledDuration(durationMs: number): string {
  if (durationMs < 1000) {
    return `${Math.round(durationMs)}ms`;
  }
  if (durationMs < 60_000) {
    return `${(durationMs / 1000).toFixed(1)}s`;
  }
  const totalSeconds = Math.floor(durationMs / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const remSecs = totalSeconds % 60;
  return `${mins}m ${String(remSecs).padStart(2, '0')}s`;
}

export function ActiveNowParallelDeck({
  theme,
  items,
  compact = false,
  reducedMotion = false,
  onFocusAgent,
}: ActiveNowParallelDeckProps): ReactElement | null {
  if (items.length === 0) {
    return null;
  }

  const headerText = `ACTIVE NOW · ${items.length} PARALLEL ${items.length === 1 ? 'AGENT' : 'AGENTS'} · 1x LIVE`;

  return (
    <section
      aria-label="Active parallel work"
      data-testid="thread-active-now-deck"
      data-theme={theme}
      data-compact={compact ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="active-now-deck"
    >
      <div className="active-now-deck__header">
        <span className="active-now-deck__live-dot" aria-hidden="true" />
        <span>{headerText}</span>
      </div>

      <ul className="active-now-deck__list">
        {items.map((item) => {
          const isDeterminate =
            typeof item.progress === 'number' && Number.isFinite(item.progress);
          const progressPct = isDeterminate
            ? Math.round(clampUnitProgress(item.progress as number) * 100)
            : null;
          const roleIcon = ROLE_ICON_MAP[item.roleId];
          const mcpIcon = item.mcpId ? MCP_MODULE_ICON_MAP[item.mcpId] : null;

          return (
            <li key={item.agentId} className="active-now-deck__item">
              <button
                type="button"
                data-testid={`active-now-row-${item.agentId}`}
                onClick={() => onFocusAgent(item.agentId)}
                className="active-now-row"
              >
                <FrontPortraitSvg
                  agentId={item.agentId}
                  size={24}
                  theme={theme}
                  className="pointer-events-none"
                />

                <div className="active-now-row__main">
                  <div className="active-now-row__meta">
                    <span className="active-now-row__name">{item.agentName}</span>
                    <span className="active-now-row__icon-badge" title={item.roleLabel}>
                      <VectorIconSvg
                        icon={roleIcon}
                        size={12}
                        theme={theme}
                        className="pointer-events-none"
                      />
                    </span>
                    {mcpIcon ? (
                      <span
                        className="active-now-row__icon-badge"
                        title={item.mcpLabel ?? undefined}
                      >
                        <VectorIconSvg
                          icon={mcpIcon}
                          size={12}
                          theme={theme}
                          className="pointer-events-none"
                        />
                        {item.mcpLabel ? (
                          <span className="active-now-row__mcp-label">{item.mcpLabel}</span>
                        ) : null}
                      </span>
                    ) : null}
                  </div>

                  <div className="active-now-row__summary" title={item.taskSummary}>
                    {item.taskSummary}
                  </div>

                  <div
                    data-testid={`active-now-progress-${item.agentId}`}
                    data-progress-mode={isDeterminate ? 'determinate' : 'indeterminate'}
                    className="active-now-row__progress-track"
                    aria-hidden="true"
                  >
                    <div
                      className={
                        isDeterminate
                          ? 'active-now-progress__fill'
                          : 'active-now-progress__fill active-now-progress--indeterminate'
                      }
                      style={progressPct !== null ? { width: `${progressPct}%` } : undefined}
                    />
                  </div>
                </div>

                <span
                  data-testid={`active-now-elapsed-${item.agentId}`}
                  className="active-now-row__elapsed"
                >
                  {item.elapsedLabel}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function SettledEventDurationPill({
  durationMs,
  theme,
  label,
}: SettledEventDurationPillProps): ReactElement | null {
  if (
    typeof durationMs !== 'number' ||
    !Number.isFinite(durationMs) ||
    durationMs < 0
  ) {
    return null;
  }

  const formatted = formatSettledDuration(durationMs);
  const titleText = label ? `${label}: ${formatted}` : `Settled duration: ${formatted}`;

  return (
    <span
      data-testid="thread-duration-pill"
      data-theme={theme}
      title={titleText}
      className="thread-duration-pill"
    >
      {formatted}
    </span>
  );
}

export function ThreadCardReplayControls({
  entryId,
  theme,
  canReplay,
  isReplaying,
  replayProgress = 0,
  reducedMotion = false,
  onStartReplay,
}: ThreadCardReplayControlsProps): ReactElement | null {
  if (!canReplay && !isReplaying) {
    return null;
  }

  const safeProgress = Number.isFinite(replayProgress)
    ? clampUnitProgress(replayProgress)
    : 0;
  const progressPct = Math.round(safeProgress * 100);

  return (
    <div
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="thread-replay-controls"
    >
      <button
        type="button"
        data-testid={`thread-replay-btn-${entryId}`}
        aria-pressed={isReplaying}
        onClick={() => onStartReplay(entryId)}
        className="thread-replay-btn"
      >
        <span className="thread-replay-btn__glyph" aria-hidden="true">
          &gt;&gt;
        </span>
        <span>{isReplaying ? 'Replaying' : 'Replay'}</span>
      </button>

      {isReplaying ? (
        <div className="thread-replay-hairline-track" aria-hidden="true">
          <div
            data-testid={`thread-replay-hairline-${entryId}`}
            className="thread-replay-hairline"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

export function OutputProvenanceStrip({
  outputNumber,
  theme,
  canReplaySealing,
  canViewRun,
  provenanceStationLabel,
  onReplaySealing,
  onViewRunInThread,
}: OutputProvenanceStripProps): ReactElement | null {
  const trimmedStation = provenanceStationLabel?.trim() || null;

  if (!canReplaySealing && !canViewRun && !trimmedStation) {
    return null;
  }

  return (
    <div
      data-testid={`output-provenance-strip-${outputNumber}`}
      data-theme={theme}
      className="output-provenance-strip"
    >
      {trimmedStation ? (
        <span
          data-testid={`output-provenance-station-${outputNumber}`}
          className="output-provenance-strip__station"
        >
          {trimmedStation}
        </span>
      ) : null}

      {canReplaySealing || canViewRun ? (
        <div className="output-provenance-strip__actions">
          {canReplaySealing ? (
            <button
              type="button"
              data-testid={`output-replay-sealing-${outputNumber}`}
              onClick={onReplaySealing}
              className="output-provenance-strip__btn output-provenance-strip__btn--accent"
            >
              <span>Replay Sealing</span>
            </button>
          ) : null}

          {canViewRun ? (
            <button
              type="button"
              data-testid={`output-view-run-${outputNumber}`}
              onClick={onViewRunInThread}
              className="output-provenance-strip__btn"
            >
              <span>View Run in Thread</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

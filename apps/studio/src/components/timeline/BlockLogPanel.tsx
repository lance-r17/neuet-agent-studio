import type { CSSProperties, ReactElement } from 'react';
import {
  REAL_EPOCH_FLOOR_MS,
  formatElapsedClock,
  formatWallClockHhMmSs,
} from '../../engine/timelineFormatting';
import type { AgentId, BlockLogEntry, BlockLogKind, ThemeId } from '../../engine/types';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import './timelinePresentation.css';

export type BlockLogFilterId = 'all' | 'comms' | 'edits' | 'tests' | 'verdict';

type BlockLogEntryWithChapter = BlockLogEntry & {
  readonly blockId?: string;
  readonly chapterIndex?: number;
  readonly chapterHeadline?: string;
  readonly chapterStartSimMs?: number;
  readonly chapterTimeLabel?: string;
};

interface BlockLogRoleSummary {
  agentId: AgentId;
  agentName: string;
  roleTitle: string;
  roleColor?: string;
  clipCount: number;
  logCount: number;
  totalDurationLabel?: string;
}

interface BlockLogChapter {
  blockId: string;
  chapterIndex?: number;
  headline: string;
  startSimMs: number;
  startTimeLabel?: string;
  entries?: ReadonlyArray<BlockLogEntry>;
}

export interface BlockLogPanelProps {
  theme: ThemeId;
  selectedBlock: {
    id: string;
    agentId: AgentId;
    agentName: string;
    roleLabel: string;
    title: string;
    summary?: string;
    durationLabel?: string;
  } | null;
  entries: ReadonlyArray<BlockLogEntryWithChapter>;
  activeFilter: BlockLogFilterId;
  onFilterChange: (filter: BlockLogFilterId) => void;
  hasMoreCursor?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
  logScope?: 'role' | 'clip';
  roleSummary?: BlockLogRoleSummary | null;
  chapters?: ReadonlyArray<BlockLogChapter>;
  onSelectChapter?: (blockId: string, startSimMs: number) => void;
  onBackToRoleLogs?: () => void;
  backToRoleLabel?: string;
}

const LOG_FILTER_OPTIONS: ReadonlyArray<{ id: BlockLogFilterId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'comms', label: 'Comms' },
  { id: 'edits', label: 'Edits' },
  { id: 'tests', label: 'Tests' },
  { id: 'verdict', label: 'Verdict' },
];

const LOG_KIND_BADGE_LABELS: Record<BlockLogKind, string> = {
  comms: 'Comms',
  tool_read: 'Read',
  tool_edit: 'Edit',
  command: 'Cmd',
  test_check: 'Check',
  verdict: 'Verdict',
  git: 'Git',
};

const OUTCOME_BADGE_LABELS: Record<'ok' | 'warn' | 'fail', string> = {
  ok: 'OK',
  warn: 'WARN',
  fail: 'FAIL',
};

function matchesLogFilter(entry: BlockLogEntry, filter: BlockLogFilterId): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'comms':
      return entry.kind === 'comms';
    case 'edits':
      return entry.kind === 'tool_edit';
    case 'tests':
      return entry.kind === 'test_check';
    case 'verdict':
      return entry.kind === 'verdict';
  }
}

export function formatLogOffsetMs(offsetMs: number): string {
  const safeMs = Number.isFinite(offsetMs) && offsetMs > 0 ? offsetMs : 0;
  const totalTenths = Math.floor(safeMs / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `+${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export function formatLogStartTimestamp(
  entry: Pick<BlockLogEntry, 'tsMs' | 'offsetMs'>,
): string {
  if (Number.isFinite(entry.tsMs) && entry.tsMs >= REAL_EPOCH_FLOOR_MS) {
    return formatWallClockHhMmSs(entry.tsMs);
  }
  if (Number.isFinite(entry.tsMs) && entry.tsMs > 0) {
    return formatElapsedClock(entry.tsMs);
  }
  return formatLogOffsetMs(entry.offsetMs);
}

const MAX_VALID_UTC_DATE_MS = 8_640_000_000_000_000;

function formatLogStartTooltip(
  entry: Pick<BlockLogEntry, 'tsMs' | 'offsetMs'>,
): string {
  const offsetLabel = formatLogOffsetMs(entry.offsetMs);
  if (Number.isFinite(entry.tsMs) && entry.tsMs >= REAL_EPOCH_FLOOR_MS) {
    const timeLabel = formatWallClockHhMmSs(entry.tsMs);
    if (Math.abs(entry.tsMs) <= MAX_VALID_UTC_DATE_MS) {
      const date = new Date(entry.tsMs);
      if (!Number.isNaN(date.getTime())) {
        return `${date.toISOString().slice(0, 10)} ${timeLabel} UTC (${offsetLabel} in clip)`;
      }
    }
    return `${timeLabel} UTC (${offsetLabel} in clip)`;
  }
  if (Number.isFinite(entry.tsMs) && entry.tsMs > 0) {
    return `${formatElapsedClock(entry.tsMs)} elapsed (${offsetLabel} in clip)`;
  }
  return `${offsetLabel} in clip`;
}

export function filterBlockLogEntries(
  entries: ReadonlyArray<BlockLogEntry>,
  filter: BlockLogFilterId,
): BlockLogEntry[] {
  const filtered = entries.filter((entry) => matchesLogFilter(entry, filter));
  return [...filtered].sort((a, b) => a.tsMs - b.tsMs || a.seq - b.seq);
}

function renderOutcomeBadgeGlyph(outcome: 'ok' | 'warn' | 'fail'): ReactElement {
  if (outcome === 'ok') {
    return (
      <svg
        width={10}
        height={10}
        viewBox="0 0 14 14"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <circle
          cx={7}
          cy={7}
          r={5.5}
          fill="currentColor"
          fillOpacity={0.18}
          stroke="currentColor"
          strokeWidth={1.5}
        />
        <path
          d="M4.5 7.1L6.2 8.8L9.6 5.3"
          stroke="currentColor"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (outcome === 'warn') {
    return (
      <svg
        width={10}
        height={10}
        viewBox="0 0 14 14"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <polygon
          points="7,1.8 12.6,11.8 1.4,11.8"
          fill="currentColor"
          fillOpacity={0.18}
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
        <line
          x1={7}
          y1={5}
          x2={7}
          y2={8.4}
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
        />
        <circle cx={7} cy={10.2} r={0.8} fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg
      width={10}
      height={10}
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <polygon
        points="7,1.5 12.5,7 7,12.5 1.5,7"
        fill="currentColor"
        fillOpacity={0.18}
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <path
        d="M5.2 5.2L8.8 8.8M8.8 5.2L5.2 8.8"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    </svg>
  );
}

interface NormalizedRoleLogRow {
  readonly entry: BlockLogEntry;
  readonly blockId: string;
  readonly chapterIndex: number;
  readonly headline: string;
  readonly startSimMs: number;
  readonly startTimeLabel?: string;
}

function collectRoleLogRows(
  entries: ReadonlyArray<BlockLogEntryWithChapter>,
  chapters?: ReadonlyArray<BlockLogChapter>,
): NormalizedRoleLogRow[] {
  const chapterMetaByBlockId = new Map<
    string,
    { chapterIndex: number; headline: string; startSimMs: number; startTimeLabel?: string }
  >();

  if (chapters) {
    chapters.forEach((ch, idx) => {
      chapterMetaByBlockId.set(ch.blockId, {
        chapterIndex: ch.chapterIndex ?? idx + 1,
        headline: ch.headline,
        startSimMs: ch.startSimMs,
        startTimeLabel: ch.startTimeLabel,
      });
    });
  }

  const rows: NormalizedRoleLogRow[] = [];
  if (entries.length > 0) {
    entries.forEach((entry, idx) => {
      const bId = entry.blockId ?? '';
      const meta = bId ? chapterMetaByBlockId.get(bId) : undefined;
      rows.push({
        entry,
        blockId: bId,
        chapterIndex: entry.chapterIndex ?? meta?.chapterIndex ?? idx + 1,
        headline: entry.chapterHeadline ?? meta?.headline ?? 'Clip Activity',
        startSimMs: entry.chapterStartSimMs ?? meta?.startSimMs ?? entry.tsMs,
        startTimeLabel: entry.chapterTimeLabel ?? meta?.startTimeLabel,
      });
    });
  } else if (chapters) {
    chapters.forEach((ch, idx) => {
      const chIndex = ch.chapterIndex ?? idx + 1;
      for (const entry of ch.entries ?? []) {
        rows.push({
          entry,
          blockId: ch.blockId,
          chapterIndex: chIndex,
          headline: ch.headline,
          startSimMs: ch.startSimMs,
          startTimeLabel: ch.startTimeLabel,
        });
      }
    });
  }

  return rows;
}

function renderFilterBar(
  activeFilter: BlockLogFilterId,
  onFilterChange: (filter: BlockLogFilterId) => void,
  ariaLabel: string,
): ReactElement {
  return (
    <div
      data-testid="block-log-filters"
      role="group"
      aria-label={ariaLabel}
      className="block-log-panel__filters"
    >
      {LOG_FILTER_OPTIONS.map((opt) => {
        const isPressed = activeFilter === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            data-testid={`block-log-filter-${opt.id}`}
            aria-pressed={isPressed}
            data-active={isPressed ? 'true' : 'false'}
            onClick={() => onFilterChange(opt.id)}
            className="block-log-panel__filter-btn"
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function renderEntryRow(
  entry: BlockLogEntry,
  key: string,
): ReactElement {
  const kindLabel = LOG_KIND_BADGE_LABELS[entry.kind];
  const outcomeLabel = entry.outcome ? OUTCOME_BADGE_LABELS[entry.outcome] : null;

  return (
    <li
      key={key}
      data-testid={`block-log-entry-${entry.seq}`}
      data-log-kind={entry.kind}
      className="block-log-panel__entry"
    >
      <span
        className="block-log-panel__offset"
        title={formatLogStartTooltip(entry)}
      >
        {formatLogStartTimestamp(entry)}
      </span>
      <span
        data-testid={`block-log-kind-${entry.seq}`}
        className={`block-log-panel__kind block-log-panel__kind--${entry.kind}`}
      >
        {kindLabel}
      </span>
      <div className="block-log-panel__entry-body">
        <span className="block-log-panel__entry-summary">
          {entry.summary}
        </span>
        {entry.targetRef ? (
          <code
            data-testid={`block-log-target-${entry.seq}`}
            className="block-log-panel__target"
          >
            {entry.targetRef}
          </code>
        ) : null}
      </div>
      {entry.outcome && outcomeLabel ? (
        <span
          data-testid={`block-log-outcome-${entry.seq}`}
          data-log-outcome={entry.outcome}
          className={`block-log-panel__outcome block-log-panel__outcome--${entry.outcome}`}
        >
          {renderOutcomeBadgeGlyph(entry.outcome)}
          <span>{outcomeLabel}</span>
        </span>
      ) : null}
    </li>
  );
}

export function BlockLogPanel({
  theme,
  selectedBlock,
  entries,
  activeFilter,
  onFilterChange,
  hasMoreCursor = false,
  reducedMotion = false,
  compact = false,
  logScope,
  roleSummary = null,
  chapters,
  onSelectChapter,
  onBackToRoleLogs,
  backToRoleLabel,
}: BlockLogPanelProps): ReactElement {
  const effectiveScope: 'role' | 'clip' =
    logScope === 'role' && roleSummary
      ? 'role'
      : logScope === 'clip'
        ? 'clip'
        : !selectedBlock && roleSummary
          ? 'role'
          : 'clip';

  if (effectiveScope === 'role' && roleSummary) {
    const rawRoleRows = collectRoleLogRows(entries, chapters);
    const filteredRoleRows = rawRoleRows
      .filter((row) => matchesLogFilter(row.entry, activeFilter))
      .sort(
        (a, b) =>
          a.entry.tsMs - b.entry.tsMs ||
          a.entry.seq - b.entry.seq ||
          a.chapterIndex - b.chapterIndex,
      );

    const roleColorStyle: (CSSProperties & { '--timeline-role-color': string }) | undefined =
      roleSummary.roleColor ? { '--timeline-role-color': roleSummary.roleColor } : undefined;
    const scopeBadgeText = `Whole Thread · ${roleSummary.clipCount} ${
      roleSummary.clipCount === 1 ? 'Clip' : 'Clips'
    } / ${roleSummary.logCount} ${roleSummary.logCount === 1 ? 'Log' : 'Logs'}`;

    const listNodes: ReactElement[] = [];
    let lastChapterBlockId: string | null = null;
    const blockOccurrenceMap = new Map<string, number>();

    filteredRoleRows.forEach((row, idx) => {
      if (row.blockId && row.blockId !== lastChapterBlockId) {
        const occurrence = (blockOccurrenceMap.get(row.blockId) ?? 0) + 1;
        blockOccurrenceMap.set(row.blockId, occurrence);
        lastChapterBlockId = row.blockId;
        const chapterNum = String(row.chapterIndex).padStart(2, '0');

        listNodes.push(
          <li
            key={`chapter-${row.blockId}-${occurrence}-${idx}`}
            className="block-log-panel__chapter-item"
          >
            <button
              type="button"
              data-testid={
                occurrence === 1
                  ? `block-log-chapter-${row.blockId}`
                  : `block-log-chapter-${row.blockId}-cont-${occurrence}`
              }
              data-chapter-block-id={row.blockId}
              data-chapter-continued={occurrence > 1 ? 'true' : 'false'}
              onClick={() => onSelectChapter?.(row.blockId, row.startSimMs)}
              className="block-log-panel__chapter-hdr"
              style={roleColorStyle}
            >
              <span className="block-log-panel__chapter-title">
                {`#${chapterNum} ${row.headline}`}
              </span>
              <span className="block-log-panel__chapter-time">
                {row.startTimeLabel ?? formatLogStartTimestamp(row.entry)}
              </span>
            </button>
          </li>,
        );
      }

      listNodes.push(
        renderEntryRow(
          row.entry,
          `${row.blockId || 'role'}-${row.entry.tsMs}-${row.entry.seq}-${idx}`,
        ),
      );
    });

    return (
      <section
        data-testid="block-log-panel"
        data-log-scope="role"
        data-theme={theme}
        data-compact={compact ? 'true' : 'false'}
        data-reduced-motion={reducedMotion ? 'true' : 'false'}
        aria-label="Role execution logs"
        className="block-log-panel"
      >
        <header
          data-testid="block-log-header"
          data-agent-id={roleSummary.agentId}
          className="block-log-panel__header"
          style={roleColorStyle}
        >
          <FrontPortraitSvg
            agentId={roleSummary.agentId}
            size={28}
            theme={theme}
            className="pointer-events-none"
          />
          <div className="block-log-panel__header-copy">
            <div className="block-log-panel__title-row">
              <h3 className="block-log-panel__title">
                {`${roleSummary.agentName} · ${roleSummary.roleTitle} Thread Logs`}
              </h3>
              {roleSummary.totalDurationLabel ? (
                <span
                  data-testid="block-log-duration"
                  className="block-log-panel__duration"
                >
                  {roleSummary.totalDurationLabel}
                </span>
              ) : null}
            </div>
            <div className="block-log-panel__meta">
              <span
                data-testid="block-log-scope-badge"
                className="block-log-panel__scope-pill"
              >
                {scopeBadgeText}
              </span>
            </div>
          </div>
        </header>

        {renderFilterBar(activeFilter, onFilterChange, 'Filter Role execution logs')}

        {filteredRoleRows.length === 0 ? (
          <div
            data-testid="block-log-empty-no-entries"
            className="block-log-panel__empty"
          >
            <VectorIconSvg
              icon="ui_status_planned"
              size={16}
              theme={theme}
              className="pointer-events-none"
            />
            <p className="block-log-panel__empty-title">
              {rawRoleRows.length === 0
                ? 'No logs captured for this Role'
                : 'No matching logs'}
            </p>
            <p className="block-log-panel__empty-copy">
              {rawRoleRows.length === 0
                ? 'Execution log entries were not recorded for this track.'
                : 'Adjust the filter above to inspect other log categories.'}
            </p>
          </div>
        ) : (
          <ol className="block-log-panel__list">{listNodes}</ol>
        )}
      </section>
    );
  }

  const filteredEntries = selectedBlock ? filterBlockLogEntries(entries, activeFilter) : [];
  const backButtonText =
    backToRoleLabel ??
    (roleSummary
      ? `All ${roleSummary.agentName} Logs (${roleSummary.logCount})`
      : selectedBlock
        ? `All ${selectedBlock.agentName} Logs`
        : 'All Logs');

  return (
    <section
      data-testid="block-log-panel"
      data-log-scope="clip"
      data-theme={theme}
      data-compact={compact ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      aria-label="Clip execution logs"
      className="block-log-panel"
    >
      {selectedBlock === null ? (
        <div
          data-testid="block-log-empty-no-selection"
          className="block-log-panel__empty"
        >
          <VectorIconSvg
            icon="ui_guide"
            size={18}
            theme={theme}
            className="pointer-events-none"
          />
          <p className="block-log-panel__empty-title">No clip selected</p>
          <p className="block-log-panel__empty-copy">
            Select a clip on the timeline to inspect execution logs.
          </p>
        </div>
      ) : (
        <>
          <header
            data-testid="block-log-header"
            data-block-id={selectedBlock.id}
            className="block-log-panel__header"
          >
            <FrontPortraitSvg
              agentId={selectedBlock.agentId}
              size={28}
              theme={theme}
              className="pointer-events-none"
            />
            <div className="block-log-panel__header-copy">
              <div className="block-log-panel__title-row">
                <h3 className="block-log-panel__title">{selectedBlock.title}</h3>
                {selectedBlock.durationLabel ? (
                  <span
                    data-testid="block-log-duration"
                    className="block-log-panel__duration"
                  >
                    {selectedBlock.durationLabel}
                  </span>
                ) : null}
              </div>
              <div className="block-log-panel__meta">
                <span>{selectedBlock.agentName}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedBlock.roleLabel}</span>
              </div>
              {selectedBlock.summary ? (
                <p className="block-log-panel__summary">{selectedBlock.summary}</p>
              ) : null}
            </div>

            {onBackToRoleLogs ? (
              <button
                type="button"
                data-testid="block-log-back-to-role"
                onClick={onBackToRoleLogs}
                className="block-log-panel__back-btn"
              >
                <svg
                  width={10}
                  height={10}
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                  focusable="false"
                  className="pointer-events-none"
                >
                  <path
                    d="M7.5 2.5L4 6L7.5 9.5"
                    stroke="currentColor"
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>{backButtonText}</span>
              </button>
            ) : null}
          </header>

          {renderFilterBar(activeFilter, onFilterChange, 'Filter clip execution logs')}

          {filteredEntries.length === 0 ? (
            <div
              data-testid="block-log-empty-no-entries"
              className="block-log-panel__empty"
            >
              <VectorIconSvg
                icon="ui_status_planned"
                size={16}
                theme={theme}
                className="pointer-events-none"
              />
              <p className="block-log-panel__empty-title">
                {entries.length === 0
                  ? 'No logs captured for this clip'
                  : 'No matching logs'}
              </p>
              <p className="block-log-panel__empty-copy">
                {entries.length === 0
                  ? 'Execution log entries were not recorded for this segment.'
                  : 'Adjust the filter above to inspect other log categories.'}
              </p>
            </div>
          ) : (
            <ol className="block-log-panel__list">
              {filteredEntries.map((entry) =>
                renderEntryRow(entry, `${entry.tsMs}-${entry.seq}`),
              )}
            </ol>
          )}

          {hasMoreCursor ? (
            <div className="block-log-panel__footer">
              <button
                type="button"
                disabled
                aria-disabled="true"
                data-testid="block-log-more-disabled"
                className="block-log-panel__more-btn"
              >
                More logs not available in this release
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

import type { CSSProperties, ReactElement } from 'react';
import type { AgentId, RoleId, ThemeId } from '../../engine/types';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import './timelinePresentation.css';

export type TimelineRailPreset = 'desktop_bottom' | 'desktop_right' | 'mobile_sticky';

export const TIMELINE_RAIL_PRESET_METRICS: Record<
  TimelineRailPreset,
  { railWidthPx: number; portraitSizePx: number; minRowHeightPx: number }
> = {
  desktop_bottom: { railWidthPx: 104, portraitSizePx: 24, minRowHeightPx: 40 },
  desktop_right: { railWidthPx: 64, portraitSizePx: 22, minRowHeightPx: 38 },
  mobile_sticky: { railWidthPx: 44, portraitSizePx: 26, minRowHeightPx: 36 },
};

export interface TimelineTrackRailRow {
  agentId: AgentId;
  agentName: string;
  roleId: RoleId;
  roleLabel: string;
  roleColor: string;
  blockCount: number;
  overlapCount?: number;
  expanded?: boolean;
  selected?: boolean;
  rowHeightPx?: number;
}

export interface TimelineTrackRailProps {
  theme: ThemeId;
  preset: TimelineRailPreset;
  rows: ReadonlyArray<TimelineTrackRailRow>;
  reducedMotion?: boolean;
  onSelectAgent?: (agentId: AgentId) => void;
  onToggleExpand?: (agentId: AgentId) => void;
}

export function TimelineTrackRail({
  theme,
  preset,
  rows,
  reducedMotion = false,
  onSelectAgent,
  onToggleExpand,
}: TimelineTrackRailProps): ReactElement {
  const metrics = TIMELINE_RAIL_PRESET_METRICS[preset];

  return (
    <aside
      data-testid="timeline-track-rail"
      data-rail-preset={preset}
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      aria-label="Agent timeline track rail"
      className={`timeline-rail timeline-rail--${preset}`}
      style={{ width: `${metrics.railWidthPx}px` }}
    >
      <ul className="timeline-rail__list">
        {rows.map((row) => {
          const effectiveRowHeight = Math.max(
            metrics.minRowHeightPx,
            typeof row.rowHeightPx === 'number' && Number.isFinite(row.rowHeightPx)
              ? row.rowHeightPx
              : metrics.minRowHeightPx,
          );
          const overlapCount =
            typeof row.overlapCount === 'number' && Number.isFinite(row.overlapCount)
              ? Math.floor(row.overlapCount)
              : 0;
          const hasOverlapToggle = overlapCount > 1;
          const subLaneState = hasOverlapToggle
            ? row.expanded
              ? `, ${overlapCount} parallel sub-lanes expanded`
              : `, ${overlapCount} parallel sub-lanes collapsed`
            : '';
          const rowAriaLabel = `${row.agentName}, ${row.roleLabel}, ${row.blockCount} ${
            row.blockCount === 1 ? 'clip' : 'clips'
          }${subLaneState}`;

          const rowStyle = {
            minHeight: `${effectiveRowHeight}px`,
            '--timeline-role-color': row.roleColor,
          } as CSSProperties;

          return (
            <li
              key={row.agentId}
              data-testid={`timeline-rail-row-${row.agentId}`}
              data-role-id={row.roleId}
              data-selected={row.selected ? 'true' : 'false'}
              data-expanded={row.expanded ? 'true' : 'false'}
              className="timeline-rail__row"
              style={rowStyle}
            >
              <span className="timeline-rail__accent" aria-hidden="true" />
              <button
                type="button"
                data-testid={`timeline-rail-select-${row.agentId}`}
                aria-label={rowAriaLabel}
                aria-pressed={Boolean(row.selected)}
                onClick={() => onSelectAgent?.(row.agentId)}
                className="timeline-rail__select"
              >
                <span
                  className="timeline-rail__portrait-frame"
                  style={{ borderColor: row.roleColor }}
                >
                  <FrontPortraitSvg
                    agentId={row.agentId}
                    size={metrics.portraitSizePx}
                    theme={theme}
                    className="pointer-events-none"
                  />
                </span>

                {preset === 'desktop_bottom' ? (
                  <span className="timeline-rail__identity">
                    <span className="timeline-rail__name">{row.agentName}</span>
                    <span className="timeline-rail__role">{row.roleLabel}</span>
                  </span>
                ) : preset === 'desktop_right' ? (
                  <span className="timeline-rail__identity">
                    <span className="timeline-rail__name">{row.agentName}</span>
                  </span>
                ) : null}
              </button>

              {hasOverlapToggle ? (
                <button
                  type="button"
                  data-testid={`timeline-rail-expand-${row.agentId}`}
                  aria-expanded={Boolean(row.expanded)}
                  aria-label={`${row.expanded ? 'Collapse' : 'Expand'} ${overlapCount} parallel sub-lanes for ${row.agentName}`}
                  onClick={() => onToggleExpand?.(row.agentId)}
                  className="timeline-rail__expand-btn"
                >
                  {`x${overlapCount}`}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

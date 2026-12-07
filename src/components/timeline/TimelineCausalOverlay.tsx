import { type ReactElement, useId } from 'react';
import { THEMES } from '../../engine/themes';
import type { DagCausalEdge, ThemeId, ThemePalette } from '../../engine/types';
import './timelinePresentation.css';

export interface TimelineCausalAnchor {
  edge: DagCausalEdge;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  busGroupKey?: string;
  highlighted?: boolean;
  dimmed?: boolean;
  activePipProgress?: number | null;
}

export interface TimelineCausalOverlayProps {
  theme: ThemeId;
  T?: ThemePalette;
  widthPx: number;
  heightPx: number;
  anchors: ReadonlyArray<TimelineCausalAnchor>;
  reducedMotion?: boolean;
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function resolveEdgeStrokeColor(edge: DagCausalEdge, palette: ThemePalette): string {
  switch (edge.kind) {
    case 'dispatch':
      return palette.chart2;
    case 'dossier':
      return palette.snapDash;
    case 'qa_feedback':
      return palette.chart1;
    case 'gate_approval':
      return palette.chart3;
    case 'seal':
      return palette.cable1;
  }
}

function evaluateCubicBezier(
  p0x: number,
  p0y: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  p1x: number,
  p1y: number,
  t: number,
): { x: number; y: number } {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0x + 3 * mt2 * t * c1x + 3 * mt * t2 * c2x + t2 * t * p1x,
    y: mt2 * mt * p0y + 3 * mt2 * t * c1y + 3 * mt * t2 * c2y + t2 * t * p1y,
  };
}

function evaluateBusRoutePoint(
  fromX: number,
  fromY: number,
  busX: number,
  toX: number,
  toY: number,
  t: number,
): { x: number; y: number } {
  const seg1 = Math.abs(busX - fromX);
  const seg2 = Math.abs(toY - fromY);
  const seg3 = Math.abs(toX - busX);
  const total = seg1 + seg2 + seg3;
  if (total <= 0) {
    return { x: fromX, y: fromY };
  }
  const dist = clampUnit(t) * total;
  if (dist <= seg1) {
    const ratio = seg1 > 0 ? dist / seg1 : 0;
    return { x: fromX + (busX - fromX) * ratio, y: fromY };
  }
  if (dist <= seg1 + seg2) {
    const ratio = seg2 > 0 ? (dist - seg1) / seg2 : 0;
    return { x: busX, y: fromY + (toY - fromY) * ratio };
  }
  const ratio = seg3 > 0 ? (dist - seg1 - seg2) / seg3 : 1;
  return { x: busX + (toX - busX) * ratio, y: toY };
}

export function TimelineCausalOverlay({
  theme,
  T,
  widthPx,
  heightPx,
  anchors,
  reducedMotion = false,
}: TimelineCausalOverlayProps): ReactElement {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const palette = T ?? THEMES[theme];
  const safeWidth = Math.max(1, Math.round(Number.isFinite(widthPx) ? widthPx : 1));
  const safeHeight = Math.max(1, Math.round(Number.isFinite(heightPx) ? heightPx : 1));

  const markerDefaultId = `causal-arrow-default-${safeId}`;
  const markerAccentId = `causal-arrow-accent-${safeId}`;
  const markerReviseId = `causal-arrow-revise-${safeId}`;

  const busGroups = new Map<string, TimelineCausalAnchor[]>();
  for (const anchor of anchors) {
    const key = anchor.busGroupKey?.trim();
    if (!key) continue;
    const existing = busGroups.get(key);
    if (existing) {
      existing.push(anchor);
    } else {
      busGroups.set(key, [anchor]);
    }
  }

  const syncBusKeys = new Set<string>();
  for (const [key, list] of busGroups.entries()) {
    if (list.length >= 2) {
      syncBusKeys.add(key);
    }
  }

  const standaloneAnchors = anchors.filter((anchor) => {
    const key = anchor.busGroupKey?.trim();
    return !key || !syncBusKeys.has(key);
  });

  const pickMarkerId = (anchor: TimelineCausalAnchor): string => {
    if (anchor.edge.kind === 'qa_feedback') {
      return markerReviseId;
    }
    if (anchor.highlighted) {
      return markerAccentId;
    }
    return markerDefaultId;
  };

  return (
    <svg
      data-testid="timeline-causal-overlay"
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      aria-hidden="true"
      focusable="false"
      pointerEvents="none"
      width={safeWidth}
      height={safeHeight}
      viewBox={`0 0 ${safeWidth} ${safeHeight}`}
      className="timeline-causal-overlay"
    >
      <defs>
        <marker
          id={markerDefaultId}
          viewBox="0 0 8 8"
          refX={6.5}
          refY={4}
          markerWidth={5.5}
          markerHeight={5.5}
          orient="auto"
        >
          <path d="M 1 1.5 L 7 4 L 1 6.5 z" fill={palette.snapDash} />
        </marker>
        <marker
          id={markerAccentId}
          viewBox="0 0 8 8"
          refX={6.5}
          refY={4}
          markerWidth={6}
          markerHeight={6}
          orient="auto"
        >
          <path d="M 1 1.5 L 7 4 L 1 6.5 z" fill={palette.chart3} />
        </marker>
        <marker
          id={markerReviseId}
          viewBox="0 0 8 8"
          refX={6.5}
          refY={4}
          markerWidth={5.5}
          markerHeight={5.5}
          orient="auto"
        >
          <path d="M 1 1.5 L 7 4 L 1 6.5 z" fill={palette.chart1} />
        </marker>
      </defs>

      {Array.from(syncBusKeys).map((busGroupKey) => {
        const group = busGroups.get(busGroupKey) ?? [];
        const avgFromX = group.reduce((sum, item) => sum + item.fromX, 0) / group.length;
        const avgToX = group.reduce((sum, item) => sum + item.toX, 0) / group.length;
        const busX = Math.round(((avgFromX + avgToX) / 2) * 10) / 10;
        let minY = Number.POSITIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;
        for (const item of group) {
          minY = Math.min(minY, item.fromY, item.toY);
          maxY = Math.max(maxY, item.fromY, item.toY);
        }
        const anyHighlighted = group.some((item) => Boolean(item.highlighted));
        const allDimmed = group.every((item) => Boolean(item.dimmed));
        const busStroke = resolveEdgeStrokeColor(group[0].edge, palette);

        return (
          <g key={`bus-group-${busGroupKey}`} className="timeline-causal__bus-group">
            <line
              data-causal-bus={busGroupKey}
              data-highlighted={anyHighlighted ? 'true' : 'false'}
              data-dimmed={allDimmed ? 'true' : 'false'}
              x1={busX}
              y1={minY}
              x2={busX}
              y2={maxY}
              stroke={busStroke}
              strokeWidth={anyHighlighted ? 2.4 : 1.8}
              strokeOpacity={allDimmed ? 0.24 : 0.85}
              strokeLinecap="round"
              className="timeline-causal__bus"
            />

            {group.map((anchor) => {
              const stroke = resolveEdgeStrokeColor(anchor.edge, palette);
              const markerId = pickMarkerId(anchor);
              const isHighlighted = Boolean(anchor.highlighted);
              const isDimmed = Boolean(anchor.dimmed);
              const stemPath = `M ${anchor.fromX} ${anchor.fromY} L ${busX} ${anchor.fromY} M ${busX} ${anchor.toY} L ${anchor.toX} ${anchor.toY}`;
              const hasPip =
                typeof anchor.activePipProgress === 'number' &&
                Number.isFinite(anchor.activePipProgress);
              const pipPt = hasPip
                ? evaluateBusRoutePoint(
                    anchor.fromX,
                    anchor.fromY,
                    busX,
                    anchor.toX,
                    anchor.toY,
                    anchor.activePipProgress as number,
                  )
                : null;

              return (
                <g key={anchor.edge.edgeId}>
                  <path
                    data-causal-mode="sync_bus"
                    data-edge-id={anchor.edge.edgeId}
                    data-edge-kind={anchor.edge.kind}
                    data-bus-group={busGroupKey}
                    data-highlighted={isHighlighted ? 'true' : 'false'}
                    data-dimmed={isDimmed ? 'true' : 'false'}
                    d={stemPath}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={isHighlighted ? 2.2 : 1.6}
                    strokeOpacity={isDimmed ? 0.24 : 0.88}
                    strokeLinecap="round"
                    markerEnd={`url(#${markerId})`}
                    className="timeline-causal__cable"
                  />
                  <circle
                    cx={busX}
                    cy={anchor.fromY}
                    r={2.5}
                    fill={stroke}
                    fillOpacity={isDimmed ? 0.25 : 0.92}
                    stroke={palette.ink}
                    strokeWidth={1.1}
                  />
                  <circle
                    cx={busX}
                    cy={anchor.toY}
                    r={2.5}
                    fill={stroke}
                    fillOpacity={isDimmed ? 0.25 : 0.92}
                    stroke={palette.ink}
                    strokeWidth={1.1}
                  />
                  {pipPt ? (
                    <circle
                      data-causal-pip={anchor.edge.edgeId}
                      data-reduced-motion={reducedMotion ? 'true' : 'false'}
                      cx={pipPt.x}
                      cy={pipPt.y}
                      r={3.8}
                      fill={stroke}
                      stroke={palette.ink}
                      strokeWidth={1.4}
                      className={
                        reducedMotion
                          ? 'timeline-causal__pip timeline-causal__pip--static'
                          : 'timeline-causal__pip'
                      }
                    />
                  ) : null}
                </g>
              );
            })}
          </g>
        );
      })}

      {standaloneAnchors.map((anchor) => {
        const stroke = resolveEdgeStrokeColor(anchor.edge, palette);
        const markerId = pickMarkerId(anchor);
        const isHighlighted = Boolean(anchor.highlighted);
        const isDimmed = Boolean(anchor.dimmed);
        const dx = Math.max(24, Math.abs(anchor.toX - anchor.fromX) * 0.45);
        const dir = anchor.toX >= anchor.fromX ? 1 : -1;
        const c1x = anchor.fromX + dx * dir;
        const c1y = anchor.fromY;
        const c2x = anchor.toX - dx * dir;
        const c2y = anchor.toY;
        const bezierPath = `M ${anchor.fromX} ${anchor.fromY} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${anchor.toX} ${anchor.toY}`;
        const hasPip =
          typeof anchor.activePipProgress === 'number' &&
          Number.isFinite(anchor.activePipProgress);
        const pipPt = hasPip
          ? evaluateCubicBezier(
              anchor.fromX,
              anchor.fromY,
              c1x,
              c1y,
              c2x,
              c2y,
              anchor.toX,
              anchor.toY,
              clampUnit(anchor.activePipProgress as number),
            )
          : null;

        return (
          <g key={anchor.edge.edgeId}>
            <path
              data-causal-mode="bezier"
              data-edge-id={anchor.edge.edgeId}
              data-edge-kind={anchor.edge.kind}
              data-highlighted={isHighlighted ? 'true' : 'false'}
              data-dimmed={isDimmed ? 'true' : 'false'}
              d={bezierPath}
              fill="none"
              stroke={stroke}
              strokeWidth={isHighlighted ? 2.4 : 1.7}
              strokeOpacity={isDimmed ? 0.24 : 0.88}
              strokeLinecap="round"
              markerEnd={`url(#${markerId})`}
              className="timeline-causal__cable"
            />
            {pipPt ? (
              <circle
                data-causal-pip={anchor.edge.edgeId}
                data-reduced-motion={reducedMotion ? 'true' : 'false'}
                cx={pipPt.x}
                cy={pipPt.y}
                r={3.8}
                fill={stroke}
                stroke={palette.ink}
                strokeWidth={1.4}
                className={
                  reducedMotion
                    ? 'timeline-causal__pip timeline-causal__pip--static'
                    : 'timeline-causal__pip'
                }
              />
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

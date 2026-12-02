import type { ReactElement } from 'react';
import type {
  AuditorScanBeam,
  DeskDockingState,
  DeskScreenMode,
  DeskSideDockKind,
  DossierRelayState,
  HoloConsensusState,
  Point2D,
  RoleId,
  RoomExecutionField,
  ThemeId,
  ThemePalette,
} from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export type DeskScreenLayout = 'command' | 'standard' | 'focus';

interface OverlayColors {
  ink: string;
  screenSlate: string;
  cardBg: string;
  cardSub: string;
  cardText: string;
  mutedText: string;
  metal: string;
  emerald: string;
  cyan: string;
  blue: string;
  violet: string;
  pink: string;
  amber: string;
  crimson: string;
  indigo: string;
}

function deriveOverlayColors(T: ThemePalette, explicitTheme?: ThemeId): OverlayColors {
  const themeId = explicitTheme ?? T.id;
  const isCyber = themeId === 'cyber';
  const isWater = themeId === 'watercolor';

  return {
    ink: T.ink,
    screenSlate: isCyber ? '#120f24' : isWater ? '#2b211b' : '#0f172a',
    cardBg: isCyber ? '#191632' : isWater ? '#fcf9f2' : '#ffffff',
    cardSub: isCyber ? '#27224a' : isWater ? '#f2ead9' : '#f1f5f9',
    cardText: isCyber ? '#f8fafc' : isWater ? '#332922' : '#0f172a',
    mutedText: isCyber ? '#94a3b8' : isWater ? '#786b5e' : '#475569',
    metal: isCyber ? '#334155' : isWater ? '#c8b8a4' : '#cbd5e1',
    emerald: isCyber ? '#34d399' : '#10b981',
    cyan: isCyber ? '#22d3ee' : '#0891b2',
    blue: isCyber ? '#38bdf8' : '#2563eb',
    violet: isCyber ? '#a855f7' : '#8b5cf6',
    pink: isCyber ? '#f43f8a' : '#ec4899',
    amber: isCyber ? '#fbbf24' : '#f59e0b',
    crimson: '#ef4444',
    indigo: isCyber ? '#818cf8' : '#6366f1',
  };
}

function formatPoints(pts: ReadonlyArray<Point2D>): string {
  return pts.map((pt) => `${+pt.x.toFixed(2)},${+pt.y.toFixed(2)}`).join(' ');
}

const CONSENSUS_SECTOR_DEFAULTS: Record<RoleId, string> = {
  orchestrator: '#2563eb',
  strategist: '#0891b2',
  creator: '#db2777',
  builder: '#10b981',
  auditor: '#d97706',
};

const CANONICAL_ROLE_ANGLES_DEG: Record<RoleId, number> = {
  orchestrator: -90,
  strategist: -18,
  creator: 54,
  builder: 126,
  auditor: 198,
};

function resolveConsensusSectorColor(role: RoleId, consensus: HoloConsensusState): string {
  if (role === 'orchestrator' && consensus.hasMemoryBoost) {
    return '#8b5cf6';
  }
  return consensus.roleAccentByRole?.[role] ?? CONSENSUS_SECTOR_DEFAULTS[role];
}

function buildEllipticalSectorPath(
  startDeg: number,
  endDeg: number,
  outerRx: number,
  outerRy: number,
  innerRx: number,
  innerRy: number,
): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r0 = toRad(startDeg);
  const r1 = toRad(endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;

  const ox0 = +(Math.cos(r0) * outerRx).toFixed(2);
  const oy0 = +(Math.sin(r0) * outerRy).toFixed(2);
  const ox1 = +(Math.cos(r1) * outerRx).toFixed(2);
  const oy1 = +(Math.sin(r1) * outerRy).toFixed(2);

  const ix1 = +(Math.cos(r1) * innerRx).toFixed(2);
  const iy1 = +(Math.sin(r1) * innerRy).toFixed(2);
  const ix0 = +(Math.cos(r0) * innerRx).toFixed(2);
  const iy0 = +(Math.sin(r0) * innerRy).toFixed(2);

  return [
    `M ${ix0} ${iy0}`,
    `L ${ox0} ${oy0}`,
    `A ${outerRx} ${outerRy} 0 ${largeArc} 1 ${ox1} ${oy1}`,
    `L ${ix1} ${iy1}`,
    `A ${innerRx} ${innerRy} 0 ${largeArc} 0 ${ix0} ${iy0}`,
    'Z',
  ].join(' ');
}

function renderSingleMonitorPane(
  mode: DeskScreenMode,
  paneRole: 'left' | 'center' | 'right' | 'primary' | 'secondary',
  docking: DeskDockingState,
  c: OverlayColors,
  w: number,
  h: number,
): ReactElement {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const padX = -hw + 2;
  const topY = docking.inFocusSuite ? -hh + 3.4 : -hh + 2;
  const innerW = w - 4;
  const accentPip = docking.accentColor ?? c.blue;

  let body: ReactElement;

  switch (mode) {
    case 'standby':
      body = (
        <g data-pane-art="standby">
          <line
            x1={padX}
            y1={topY + 2.2}
            x2={padX + innerW * 0.62}
            y2={topY + 2.2}
            stroke={c.mutedText}
            strokeWidth={1.3}
            strokeLinecap="round"
            opacity={0.6}
          />
          <line
            x1={padX}
            y1={topY + 5.2}
            x2={padX + innerW * 0.42}
            y2={topY + 5.2}
            stroke={c.mutedText}
            strokeWidth={1.2}
            strokeLinecap="round"
            opacity={0.45}
          />
          <circle cx={hw - 2.6} cy={hh - 2.4} r={1.1} fill={accentPip} opacity={0.75} />
        </g>
      );
      break;

    case 'builder_sandbox':
      if (paneRole === 'left') {
        body = (
          <g data-pane-art="code-diff">
            <rect x={padX} y={topY + 0.6} width={innerW * 0.78} height={1.8} rx={0.8} fill="#10b981" />
            <rect x={padX} y={topY + 3.4} width={innerW * 0.54} height={1.8} rx={0.8} fill="#f43f5e" />
            <rect x={padX} y={topY + 6.2} width={innerW * 0.86} height={1.8} rx={0.8} fill="#10b981" />
            <line x1={padX} y1={hh - 2.2} x2={padX + innerW * 0.48} y2={hh - 2.2} stroke="#38bdf8" strokeWidth={1.3} />
          </g>
        );
      } else if (paneRole === 'center' || paneRole === 'secondary') {
        body = (
          <g data-pane-art="sandbox-preview">
            <rect
              x={padX}
              y={topY + 0.4}
              width={innerW}
              height={h - (docking.inFocusSuite ? 5.2 : 3.8)}
              rx={1.4}
              fill="#1e293b"
              stroke="#38bdf8"
              strokeWidth={0.9}
            />
            <rect x={padX + 1.2} y={topY + 1.6} width={innerW * 0.45} height={3.2} rx={0.8} fill="#38bdf8" />
            <rect x={padX + innerW * 0.54} y={topY + 1.6} width={innerW * 0.36} height={3.2} rx={0.8} fill="#10b981" />
            <line
              x1={padX + 1.4}
              y1={hh - 2.6}
              x2={padX + innerW - 1.6}
              y2={hh - 2.6}
              stroke="#94a3b8"
              strokeWidth={1.1}
            />
          </g>
        );
      } else if (paneRole === 'right') {
        body = (
          <g data-pane-art="green-ci">
            <rect x={padX} y={topY + 0.8} width={innerW * 0.85} height={2} rx={0.9} fill="#10b981" />
            <rect x={padX} y={topY + 3.8} width={innerW * 0.72} height={2} rx={0.9} fill="#10b981" />
            <polyline
              points={`${hw - 6.2},${hh - 3.6} ${hw - 4.4},${hh - 1.8} ${hw - 1.6},${hh - 5.2}`}
              fill="none"
              stroke="#10b981"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );
      } else {
        body = (
          <g data-pane-art="diff-and-ci">
            <rect x={padX} y={topY + 0.6} width={innerW * 0.44} height={1.8} rx={0.7} fill="#10b981" />
            <rect x={padX} y={topY + 3.2} width={innerW * 0.34} height={1.8} rx={0.7} fill="#f43f5e" />
            <rect x={padX} y={topY + 5.8} width={innerW * 0.46} height={1.8} rx={0.7} fill="#10b981" />
            <rect x={0.4} y={topY + 0.8} width={innerW * 0.44} height={2.2} rx={0.8} fill="#10b981" />
            <rect x={0.4} y={topY + 4} width={innerW * 0.38} height={2.2} rx={0.8} fill="#10b981" />
          </g>
        );
      }
      break;

    case 'builder_webhook':
      body = (
        <g data-pane-art="webhook-stream">
          <rect x={padX} y={topY + 1} width={3.8} height={3.6} rx={0.8} fill="#06b6d4" />
          <rect x={padX + innerW * 0.48} y={topY + 1} width={3.8} height={3.6} rx={0.8} fill="#38bdf8" />
          <line
            x1={padX + 3.8}
            y1={topY + 2.8}
            x2={padX + innerW * 0.48}
            y2={topY + 2.8}
            stroke="#22d3ee"
            strokeWidth={1.3}
            strokeDasharray="2 1.5"
          />
          <rect x={padX} y={hh - 3.6} width={innerW * 0.82} height={2} rx={0.8} fill="#10b981" />
        </g>
      );
      break;

    case 'dual_ui_code':
      body = (
        <g data-pane-art="dual-ui-code">
          <rect
            x={padX}
            y={topY + 0.6}
            width={innerW * 0.45}
            height={h - 5.2}
            rx={1}
            fill="#8b5cf6"
            fillOpacity={0.34}
            stroke="#8b5cf6"
            strokeWidth={1}
          />
          <line x1={0} y1={topY + 0.4} x2={0} y2={hh - 1.6} stroke="#a855f7" strokeWidth={1} />
          <line x1={1.4} y1={topY + 2} x2={hw - 2} y2={topY + 2} stroke="#38bdf8" strokeWidth={1.4} strokeLinecap="round" />
          <line x1={1.4} y1={topY + 4.8} x2={hw - 3.2} y2={topY + 4.8} stroke="#ec4899" strokeWidth={1.4} strokeLinecap="round" />
        </g>
      );
      break;

    case 'creator_brand':
      body = (
        <g data-pane-art="creator-brand">
          <rect x={padX} y={topY + 0.6} width={innerW * 0.42} height={4.2} rx={0.9} fill="#ec4899" />
          <rect x={padX + innerW * 0.5} y={topY + 0.6} width={innerW * 0.46} height={4.2} rx={0.9} fill="#f8fafc" fillOpacity={0.88} />
          <rect x={padX} y={hh - 3.4} width={innerW * 0.3} height={2} rx={0.7} fill="#ec4899" />
          <rect x={padX + innerW * 0.34} y={hh - 3.4} width={innerW * 0.3} height={2} rx={0.7} fill="#f59e0b" />
          <rect x={padX + innerW * 0.68} y={hh - 3.4} width={innerW * 0.3} height={2} rx={0.7} fill="#38bdf8" />
        </g>
      );
      break;

    case 'creator_ab_forecast':
      body = (
        <g data-pane-art="creator-ab-forecast">
          <rect x={padX} y={topY + 0.6} width={innerW * 0.42} height={3.4} rx={0.8} fill="#ec4899" />
          <rect x={padX + innerW * 0.48} y={topY + 0.6} width={innerW * 0.44} height={3.4} rx={0.8} fill="#38bdf8" />
          <polyline
            points={`${padX},${hh - 1.8} ${padX + innerW * 0.35},${hh - 3.4} ${padX + innerW * 0.68},${hh - 2.6} ${padX + innerW * 0.94},${topY + 4.6}`}
            fill="none"
            stroke="#10b981"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
      break;

    case 'orchestrator_dag':
      body = (
        <g data-pane-art="orchestrator-dag">
          <line x1={padX + 2.4} y1={0} x2={0} y2={topY + 2.2} stroke="#2563eb" strokeWidth={1.3} />
          <line x1={padX + 2.4} y1={0} x2={0} y2={hh - 2.4} stroke="#2563eb" strokeWidth={1.3} />
          <line x1={0} y1={topY + 2.2} x2={hw - 3} y2={0} stroke="#38bdf8" strokeWidth={1.3} />
          <line x1={0} y1={hh - 2.4} x2={hw - 3} y2={0} stroke="#38bdf8" strokeWidth={1.3} />
          <circle cx={padX + 2.4} cy={0} r={1.8} fill="#2563eb" />
          <circle cx={0} cy={topY + 2.2} r={1.6} fill="#38bdf8" />
          <circle cx={0} cy={hh - 2.4} r={1.6} fill="#38bdf8" />
          <circle cx={hw - 3} cy={0} r={1.8} fill="#10b981" />
          {docking.mcpId === 'mcp_memory' ? (
            <circle
              cx={0}
              cy={0}
              r={4.3}
              fill="none"
              stroke="#8b5cf6"
              strokeWidth={1.2}
              strokeDasharray="2 1.4"
              data-memory-ring="true"
            />
          ) : null}
        </g>
      );
      break;

    case 'strategist_rag':
      body = (
        <g data-pane-art="strategist-rag">
          <polygon
            points={`${padX},${topY + 0.8} ${padX + innerW * 0.62},${topY + 0.8} ${padX + innerW * 0.46},${hh - 1.8} ${padX + innerW * 0.16},${hh - 1.8}`}
            fill="#0891b2"
            fillOpacity={0.85}
          />
          <rect x={padX + innerW * 0.68} y={topY + 1} width={innerW * 0.28} height={1.8} rx={0.7} fill="#10b981" />
          <rect x={padX + innerW * 0.68} y={topY + 3.8} width={innerW * 0.24} height={1.8} rx={0.7} fill="#38bdf8" />
          <rect x={padX + innerW * 0.68} y={topY + 6.6} width={innerW * 0.28} height={1.8} rx={0.7} fill="#10b981" />
        </g>
      );
      break;

    case 'auditor_guardrail':
      body = (
        <g data-pane-art="auditor-guardrail">
          <rect x={padX} y={topY + 0.8} width={innerW * 0.62} height={1.8} rx={0.7} fill="#f59e0b" />
          <rect x={padX} y={topY + 3.6} width={innerW * 0.72} height={1.8} rx={0.7} fill="#10b981" />
          <rect x={padX} y={topY + 6.4} width={innerW * 0.56} height={1.8} rx={0.7} fill="#10b981" />
          <polyline
            points={`${hw - 5.8},${topY + 4.2} ${hw - 4.1},${topY + 5.9} ${hw - 1.5},${topY + 2.6}`}
            fill="none"
            stroke="#10b981"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
      break;
  }

  return (
    <g>
      <rect
        x={-hw}
        y={-hh}
        width={w}
        height={h}
        rx={1.4}
        fill={c.screenSlate}
        stroke={c.ink}
        strokeWidth={1.1}
      />
      {docking.inFocusSuite ? (
        <rect
          x={-hw + 0.8}
          y={-hh + 0.8}
          width={w - 1.6}
          height={1.9}
          rx={0.7}
          fill="#f59e0b"
          data-focus-trim="true"
        />
      ) : null}
      {body}
    </g>
  );
}

/**
 * Local coordinate origins:
 * - `layout === 'command'`: anchor `(x, y)` at `CommandDesk` center monitor midpoint `wPt(du0 + 0.44, dv0 + 0.44, 28, center)`.
 *   Left `(-30.72, 7.4)` and right `(+30.72, 7.4)` isometric side monitors align automatically.
 * - `layout === 'standard' | 'focus'`: anchor `(x, y)` at `StandardDesk` primary screen midpoint `wPt(du0 + 0.185, dv0 + 1.19, 24, center)`.
 *   When `isDouble === true`, secondary screen renders at `(-22.72, -11.36)`.
 */
export interface DeskScreenOverlayProps {
  docking: DeskDockingState;
  layout: DeskScreenLayout;
  isDouble?: boolean;
  T: ThemePalette;
  theme?: ThemeId;
  x?: number;
  y?: number;
  testId?: string;
}

export function DeskScreenOverlay({
  docking,
  layout,
  isDouble = false,
  T,
  theme,
  x = 0,
  y = 0,
  testId = 'desk-screen-overlay',
}: DeskScreenOverlayProps): ReactElement {
  const resolvedTheme: ThemeId = theme ?? T.id;
  const c = deriveOverlayColors(T, resolvedTheme);

  return (
    <g
      transform={`translate(${x}, ${y})`}
      data-testid={testId}
      data-screen-mode={docking.screenMode}
      data-desk-layout={layout}
      data-double-screen={isDouble ? 'true' : 'false'}
      data-focus-suite={docking.inFocusSuite ? 'true' : 'false'}
      data-role={docking.roleId ?? 'none'}
      data-theme={resolvedTheme}
      className="pointer-events-none"
    >
      {layout === 'command' ? (
        <>
          <g transform="translate(-30.72, 7.4) skewY(-26.565)" data-monitor-slot="left">
            {renderSingleMonitorPane(docking.screenMode, 'left', docking, c, 21.6, 13.4)}
          </g>
          <g transform="translate(0, -0.66)" data-monitor-slot="center">
            {renderSingleMonitorPane(docking.screenMode, 'center', docking, c, 23.6, 13.8)}
          </g>
          <g transform="translate(30.72, 7.4) skewY(26.565)" data-monitor-slot="right">
            {renderSingleMonitorPane(docking.screenMode, 'right', docking, c, 21.6, 13.4)}
          </g>
        </>
      ) : (
        <>
          {isDouble ? (
            <g transform="translate(-22.72, -11.36) skewY(26.565)" data-monitor-slot="secondary">
              {renderSingleMonitorPane(docking.screenMode, 'secondary', docking, c, 15.2, 10.6)}
            </g>
          ) : null}
          <g transform="skewY(26.565)" data-monitor-slot="primary">
            {renderSingleMonitorPane(docking.screenMode, 'primary', docking, c, 15.8, 10.8)}
          </g>
        </>
      )}
    </g>
  );
}

/**
 * Local coordinate origin:
 * - Anchor `(x, y)` at `bagFloorPt` (`wPt(du0 + 2.25, dv0 + 0.92, 0, center)` on `CommandDesk`,
 *   or `wPt(du0 + 0.85, dv0 + 2.08, 0, center)` on `StandardDesk`).
 */
export interface DeskSideDockRigProps {
  sideDock: DeskSideDockKind;
  T: ThemePalette;
  x?: number;
  y?: number;
  cableSide?: 'left' | 'right';
  testId?: string;
}

export function DeskSideDockRig({
  sideDock,
  T,
  x = 0,
  y = 0,
  cableSide = 'left',
  testId = 'desk-side-dock-rig',
}: DeskSideDockRigProps): ReactElement | null {
  if (sideDock === 'none') {
    return null;
  }

  const c = deriveOverlayColors(T);
  const cableTargetX = cableSide === 'right' ? 11 : -11;

  let rigGraphic: ReactElement;

  switch (sideDock) {
    case 'sandbox_rig':
      rigGraphic = (
        <>
          <path
            d={`M 0 -6 C ${cableTargetX * 0.45} -7, ${cableTargetX * 0.75} -11, ${cableTargetX} -13`}
            fill="none"
            stroke="#10b981"
            strokeWidth={2.1}
            strokeLinecap="round"
          />
          <ellipse cx={0} cy={2.4} rx={8.6} ry={3.8} fill="rgba(15, 23, 42, 0.18)" />
          <path
            d="M -3 -14.2 C -3 -17, 3 -17, 3 -14.2"
            fill="none"
            stroke={c.ink}
            strokeWidth={1.7}
          />
          <rect
            x={-6.8}
            y={-14.2}
            width={13.6}
            height={15.6}
            rx={3.4}
            fill={c.metal}
            stroke={c.ink}
            strokeWidth={1.8}
          />
          <rect
            x={-4.6}
            y={-11}
            width={9.2}
            height={4.8}
            rx={1.2}
            fill={c.screenSlate}
            stroke={c.ink}
            strokeWidth={1.2}
          />
          <circle cx={-2} cy={-8.6} r={1.1} fill="#10b981" />
          <circle cx={1.8} cy={-8.6} r={1.1} fill={c.cyan} />
          <rect
            x={-4.4}
            y={-4.2}
            width={8.8}
            height={3.4}
            rx={1}
            fill="#10b981"
            stroke={c.ink}
            strokeWidth={1.1}
          />
        </>
      );
      break;

    case 'webhook_node':
      rigGraphic = (
        <>
          <path
            d={`M 0 -5 C ${cableTargetX * 0.5} -6, ${cableTargetX * 0.8} -10, ${cableTargetX} -12`}
            fill="none"
            stroke={c.cyan}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <ellipse cx={0} cy={2.2} rx={8} ry={3.5} fill="rgba(15, 23, 42, 0.16)" />
          <rect
            x={-6.6}
            y={-10.8}
            width={6}
            height={11.6}
            rx={2}
            fill={c.cyan}
            stroke={c.ink}
            strokeWidth={1.7}
          />
          <rect
            x={0.8}
            y={-10.8}
            width={5.8}
            height={11.6}
            rx={2}
            fill={c.cardBg}
            stroke={c.ink}
            strokeWidth={1.7}
          />
          <line x1={-0.6} y1={-6.8} x2={0.8} y2={-6.8} stroke={c.ink} strokeWidth={1.8} />
          <line x1={-0.6} y1={-3.2} x2={0.8} y2={-3.2} stroke="#10b981" strokeWidth={1.8} />
        </>
      );
      break;

    case 'stylus_pad':
      rigGraphic = (
        <>
          <path
            d={`M 0 -3.5 C ${cableTargetX * 0.5} -5, ${cableTargetX * 0.8} -9, ${cableTargetX} -11.5`}
            fill="none"
            stroke={c.violet}
            strokeWidth={1.9}
            strokeLinecap="round"
          />
          <ellipse cx={0} cy={2.4} rx={8.4} ry={3.6} fill="rgba(15, 23, 42, 0.16)" />
          <polygon
            points="-7.4,0 1.4,-4.4 7.8,-0.8 -1,3.6"
            fill={c.cardBg}
            stroke={c.ink}
            strokeWidth={1.7}
            strokeLinejoin="round"
          />
          <polygon
            points="-5.2,-0.2 1.2,-3.2 5.4,-0.9 -1,2.1"
            fill="#8b5cf6"
            fillOpacity={0.38}
            stroke={c.ink}
            strokeWidth={1.1}
          />
          <line
            x1={3.4}
            y1={-2.2}
            x2={7.2}
            y2={-12.4}
            stroke={c.pink}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        </>
      );
      break;

    case 'brand_tube':
      rigGraphic = (
        <>
          <ellipse cx={0} cy={2.4} rx={7.2} ry={3.2} fill="rgba(15, 23, 42, 0.16)" />
          <rect
            x={-3.8}
            y={-17.2}
            width={7.6}
            height={18.6}
            rx={2.8}
            fill={c.pink}
            stroke={c.ink}
            strokeWidth={1.7}
          />
          <rect
            x={-4.2}
            y={-18}
            width={8.4}
            height={3.6}
            rx={1.2}
            fill={c.screenSlate}
            stroke={c.ink}
            strokeWidth={1.4}
          />
          <rect x={-2.4} y={-11.6} width={4.8} height={2.2} rx={0.7} fill="#f59e0b" />
          <rect x={-2.4} y={-8.4} width={4.8} height={2.2} rx={0.7} fill="#38bdf8" />
          <rect x={-2.4} y={-5.2} width={4.8} height={2.2} rx={0.7} fill="#ffffff" />
        </>
      );
      break;

    case 'memory_tube':
      rigGraphic = (
        <>
          <path
            d={`M 0 -5 C ${cableTargetX * 0.48} -6.5, ${cableTargetX * 0.78} -10, ${cableTargetX} -12`}
            fill="none"
            stroke="#8b5cf6"
            strokeWidth={1.9}
            strokeLinecap="round"
          />
          <ellipse cx={0} cy={2.2} rx={7.4} ry={3.3} fill={c.metal} stroke={c.ink} strokeWidth={1.5} />
          <rect
            x={-3.8}
            y={-15.6}
            width={7.6}
            height={16.6}
            rx={3}
            fill="#8b5cf6"
            fillOpacity={0.44}
            stroke={c.ink}
            strokeWidth={1.7}
          />
          <rect
            x={-4.1}
            y={-16.4}
            width={8.2}
            height={3.2}
            rx={1.1}
            fill={c.screenSlate}
            stroke={c.ink}
            strokeWidth={1.3}
          />
          <line x1={-2.2} y1={-10.2} x2={2.2} y2={-10.2} stroke={c.cyan} strokeWidth={1.6} strokeLinecap="round" />
          <line x1={-2.2} y1={-6.8} x2={2.2} y2={-6.8} stroke="#8b5cf6" strokeWidth={1.6} strokeLinecap="round" />
          <line x1={-2.2} y1={-3.4} x2={2.2} y2={-3.4} stroke={c.cardBg} strokeWidth={1.5} strokeLinecap="round" />
        </>
      );
      break;
  }

  return (
    <g
      transform={`translate(${x}, ${y})`}
      data-testid={testId}
      data-side-dock={sideDock}
      className="pointer-events-none"
    >
      {rigGraphic}
    </g>
  );
}

/**
 * Local coordinate origin:
 * - Anchor `(x, y)` on top frame of `StandingWhiteboard`, e.g. `wPt(wu0 + 1.12, wv0, 60, center)`.
 */
export interface WhiteboardLiveRagBadgeProps {
  active: boolean;
  T: ThemePalette;
  x?: number;
  y?: number;
  label?: string;
}

export function WhiteboardLiveRagBadge({
  active,
  T,
  x = 0,
  y = 0,
  label = 'LIVE RAG',
}: WhiteboardLiveRagBadgeProps): ReactElement | null {
  if (!active) {
    return null;
  }

  const c = deriveOverlayColors(T);
  const pillW = Math.max(64, Math.round(label.length * 6.2 + 22));
  const halfW = pillW * 0.5;
  const pillFill = T.id === 'cyber' ? '#13263b' : T.id === 'watercolor' ? '#e7f2ef' : '#e0f2fe';
  const pillStroke = T.id === 'cyber' ? '#22d3ee' : '#0284c7';
  const labelFill = T.id === 'cyber' ? '#67e8f9' : '#0369a1';

  return (
    <g
      transform={`translate(${x}, ${y})`}
      data-testid="whiteboard-live-rag-badge"
      className="pointer-events-none"
    >
      <rect
        x={-halfW}
        y={-7.5}
        width={pillW}
        height={16}
        rx={8}
        fill={c.ink}
        opacity={0.18}
      />
      <rect
        x={-halfW}
        y={-9}
        width={pillW}
        height={16}
        rx={8}
        fill={pillFill}
        stroke={pillStroke}
        strokeWidth={1.7}
      />
      <circle cx={-halfW + 8.5} cy={-1} r={2.8} fill="#10b981" stroke={c.ink} strokeWidth={1} />
      <text
        x={5}
        y={2.1}
        textAnchor="middle"
        fontSize={8.2}
        fontWeight={800}
        fill={labelFill}
      >
        {label}
      </text>
    </g>
  );
}

/**
 * Local coordinate origin:
 * - Anchor `(cx, cy)` at `RoundMeetingTable` tabletop center `wPt(cu, cv, tableZ, center)`.
 *   Elevated consensus prism renders 22px above `(cx, cy)`.
 */
export interface HoloConsensusOverlayProps {
  consensus: HoloConsensusState;
  T: ThemePalette;
  theme?: ThemeId;
  cx?: number;
  cy?: number;
}

export function HoloConsensusOverlay({
  consensus,
  T,
  theme,
  cx = 0,
  cy = 0,
}: HoloConsensusOverlayProps): ReactElement {
  const resolvedTheme: ThemeId = theme ?? T.id;
  const c = deriveOverlayColors(T, resolvedTheme);
  const roles = consensus.presentRoles;
  const sectorCount = roles.length;

  const sectorNodes = roles.map((role, index) => {
    let startDeg: number;
    let endDeg: number;

    if (sectorCount === 1) {
      const centerDeg = CANONICAL_ROLE_ANGLES_DEG[role];
      startDeg = centerDeg - 52;
      endDeg = centerDeg + 52;
    } else {
      const span = 360 / sectorCount;
      startDeg = -90 + index * span + 2.5;
      endDeg = -90 + (index + 1) * span - 2.5;
    }

    const color = resolveConsensusSectorColor(role, consensus);
    const d = buildEllipticalSectorPath(startDeg, endDeg, 35, 15.2, 9.6, 4.2);

    return (
      <path
        key={role}
        d={d}
        data-consensus-sector={role}
        fill={color}
        fillOpacity={resolvedTheme === 'cyber' ? 0.56 : 0.44}
        stroke={c.ink}
        strokeWidth={1.35}
        strokeLinejoin="round"
      />
    );
  });

  const beamFill = resolvedTheme === 'cyber' ? '#22d3ee' : '#38bdf8';
  const prismLeftFill = consensus.hasMemoryBoost
    ? '#8b5cf6'
    : resolvedTheme === 'cyber'
      ? '#22d3ee'
      : '#38bdf8';
  const prismRightFill = resolvedTheme === 'cyber' ? '#a855f7' : '#2563eb';
  const prismCapFill = resolvedTheme === 'watercolor' ? '#fcf9f2' : '#e0f2fe';

  return (
    <g
      transform={`translate(${cx}, ${cy})`}
      data-testid="holo-consensus-overlay"
      data-consensus-active={consensus.consensusActive ? 'true' : 'false'}
      data-member-count={consensus.memberCount}
      data-theme={resolvedTheme}
      className="pointer-events-none"
    >
      <ellipse
        cx={0}
        cy={0}
        rx={36.5}
        ry={15.8}
        fill="none"
        stroke={c.ink}
        strokeWidth={1.1}
        strokeDasharray="3 3"
        opacity={0.36}
      />
      {sectorNodes}
      <ellipse
        cx={0}
        cy={0}
        rx={9.2}
        ry={4}
        fill={c.cardBg}
        stroke={c.ink}
        strokeWidth={1.5}
      />
      {consensus.consensusActive ? (
        <>
          <polygon
            points="-6.5,0 6.5,0 10.5,-22 -10.5,-22"
            fill={beamFill}
            fillOpacity={resolvedTheme === 'cyber' ? 0.28 : 0.2}
          />
          <line
            x1={0}
            y1={0}
            x2={0}
            y2={-22}
            stroke={beamFill}
            strokeWidth={1.8}
            strokeDasharray="3 2"
          />
          <g
            transform="translate(0, -22)"
            data-testid="holo-consensus-prism"
            data-consensus-roles={roles.join(',')}
          >
            <polygon
              points="0,-13 -11,-2 0,2"
              fill={prismCapFill}
              stroke={c.ink}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
            <polygon
              points="0,-13 11,-2 0,2"
              fill={prismLeftFill}
              stroke={c.ink}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
            <polygon
              points="-11,-2 0,11 0,2"
              fill={prismLeftFill}
              fillOpacity={0.86}
              stroke={c.ink}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
            <polygon
              points="11,-2 0,11 0,2"
              fill={prismRightFill}
              stroke={c.ink}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          </g>
        </>
      ) : null}
    </g>
  );
}

export interface AuditorScanOverlayProps {
  beam: AuditorScanBeam;
  fromScreen: Point2D;
  toScreen: Point2D;
  T: ThemePalette;
  theme?: ThemeId;
}

export function AuditorScanOverlay({
  beam,
  fromScreen,
  toScreen,
  T,
  theme,
}: AuditorScanOverlayProps): ReactElement {
  const resolvedTheme: ThemeId = theme ?? T.id;
  const c = deriveOverlayColors(T, resolvedTheme);

  const dx = toScreen.x - fromScreen.x;
  const dy = toScreen.y - fromScreen.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const halfSpread = 14;

  const coneA: Point2D = {
    x: toScreen.x + nx * halfSpread,
    y: toScreen.y + ny * halfSpread,
  };
  const coneB: Point2D = {
    x: toScreen.x - nx * halfSpread,
    y: toScreen.y - ny * halfSpread,
  };

  const stampText = beam.stampLabel || 'QA PASS';
  const pillW = Math.max(58, Math.round(stampText.length * 6 + 22));
  const halfW = pillW * 0.5;
  const sealBg = resolvedTheme === 'cyber' ? '#0f2922' : '#ecfdf5';
  const sealTextCol = resolvedTheme === 'cyber' ? '#6ee7b7' : '#065f46';

  return (
    <g
      data-testid={`auditor-scan-beam-${beam.groupKey}`}
      data-auditor-id={beam.auditorId}
      data-target-id={beam.targetId}
      data-theme={resolvedTheme}
      className="pointer-events-none"
    >
      <polygon
        points={formatPoints([fromScreen, coneA, coneB])}
        fill="rgba(16, 185, 129, 0.22)"
      />
      <line
        x1={fromScreen.x}
        y1={fromScreen.y}
        x2={toScreen.x}
        y2={toScreen.y}
        stroke="#10b981"
        strokeWidth={2.2}
        strokeDasharray="4 3"
        strokeLinecap="round"
        className="anim-dash"
      />
      <circle
        cx={fromScreen.x}
        cy={fromScreen.y}
        r={3.2}
        fill="#10b981"
        stroke={c.ink}
        strokeWidth={1.3}
      />
      <g
        transform={`translate(${+toScreen.x.toFixed(2)}, ${+(toScreen.y - 14).toFixed(2)})`}
        data-testid={`qa-scan-stamp-${beam.groupKey}`}
      >
        <rect
          x={-halfW}
          y={-6.5}
          width={pillW}
          height={15}
          rx={7.5}
          fill={c.ink}
          opacity={0.2}
        />
        <rect
          x={-halfW}
          y={-8}
          width={pillW}
          height={15}
          rx={7.5}
          fill={sealBg}
          stroke="#10b981"
          strokeWidth={1.7}
        />
        <polyline
          points={`${-halfW + 6.5},-0.5 ${-halfW + 8.8},1.8 ${-halfW + 12.8},-2.6`}
          fill="none"
          stroke="#10b981"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x={5}
          y={2.4}
          textAnchor="middle"
          fontSize={8}
          fontWeight={800}
          fill={sealTextCol}
        >
          {stampText}
        </text>
      </g>
    </g>
  );
}

export interface RoomExecutionFieldOverlayProps {
  field: RoomExecutionField;
  roomKind: string;
  corners: Array<Point2D>;
  T: ThemePalette;
  theme?: ThemeId;
  fuzzReadout?: string;
}

export function RoomExecutionFieldOverlay({
  field,
  roomKind,
  corners,
  T,
  theme,
  fuzzReadout = 'FUZZ RIG | 99.6% SAFE',
}: RoomExecutionFieldOverlayProps): ReactElement {
  const resolvedTheme: ThemeId = theme ?? T.id;
  const c = deriveOverlayColors(T, resolvedTheme);

  const safeCorners: Point2D[] =
    corners.length >= 4
      ? corners.slice(0, 4)
      : [
          { x: 0, y: -28 },
          { x: 56, y: 0 },
          { x: 0, y: 28 },
          { x: -56, y: 0 },
        ];

  const midX =
    (safeCorners[0].x + safeCorners[1].x + safeCorners[2].x + safeCorners[3].x) * 0.25;
  const midY =
    (safeCorners[0].y + safeCorners[1].y + safeCorners[2].y + safeCorners[3].y) * 0.25;

  const insetCorners = safeCorners.map((pt) => ({
    x: pt.x + (midX - pt.x) * 0.14,
    y: pt.y + (midY - pt.y) * 0.14,
  }));

  const frontCorner = safeCorners.reduce(
    (acc, pt) => (pt.y > acc.y ? pt : acc),
    safeCorners[0],
  );
  const leftCorner = safeCorners.reduce(
    (acc, pt) => (pt.x < acc.x ? pt : acc),
    safeCorners[0],
  );

  let fillCol: string;
  let strokeCol: string;
  let subStrokeCol: string;
  let tagBg: string;
  let tagTextCol: string;
  let defaultTag: string;

  switch (field.kind) {
    case 'high_reasoning':
      fillCol = '#f59e0b';
      strokeCol = '#d97706';
      subStrokeCol = '#f59e0b';
      tagBg = resolvedTheme === 'cyber' ? '#2c1f10' : '#fef3c7';
      tagTextCol = resolvedTheme === 'cyber' ? '#fcd34d' : '#92400e';
      defaultTag = 'HIGH-REASONING FOCUS';
      break;

    case 'redteam_fuzz':
      fillCol = '#ef4444';
      strokeCol = '#ef4444';
      subStrokeCol = '#38bdf8';
      tagBg = resolvedTheme === 'cyber' ? '#1e1b4b' : '#fee2e2';
      tagTextCol = resolvedTheme === 'cyber' ? '#f87171' : '#991b1b';
      defaultTag = 'ADVERSARIAL STRESS MAT';
      break;

    case 'memory_compaction':
      fillCol = '#6366f1';
      strokeCol = '#4338ca';
      subStrokeCol = '#6366f1';
      tagBg = resolvedTheme === 'cyber' ? '#1e1b4b' : '#e0e7ff';
      tagTextCol = resolvedTheme === 'cyber' ? '#a5b4fc' : '#3730a3';
      defaultTag = 'MEMORY COMPACT';
      break;
  }

  const tagLabel = field.label || defaultTag;
  const showCornerTag = field.kind !== 'memory_compaction' || field.active;
  const tagW = Math.max(88, Math.round(tagLabel.length * 5.4 + 18));
  const readoutW = Math.max(108, Math.round(fuzzReadout.length * 5.3 + 18));

  return (
    <g
      data-testid={`execution-field-${roomKind}-${field.ru}-${field.rv}`}
      data-field-kind={field.kind}
      data-field-active={field.active ? 'true' : 'false'}
      data-theme={resolvedTheme}
      className="pointer-events-none"
    >
      <g className={field.active ? 'anim-field-pulse' : undefined}>
        <polygon
          points={formatPoints(safeCorners)}
          fill={fillCol}
          fillOpacity={field.active ? (resolvedTheme === 'cyber' ? 0.22 : 0.16) : 0.06}
          stroke={strokeCol}
          strokeWidth={field.active ? 2 : 1.4}
          strokeDasharray="6 4"
          strokeLinejoin="round"
        />
        <polygon
          points={formatPoints(insetCorners)}
          fill="none"
          stroke={subStrokeCol}
          strokeWidth={1.2}
          strokeOpacity={field.active ? 0.72 : 0.34}
          strokeLinejoin="round"
        />
      </g>

      {showCornerTag ? (
        <g transform={`translate(${+frontCorner.x.toFixed(2)}, ${+(frontCorner.y - 8).toFixed(2)})`}>
          <rect
            x={-tagW * 0.5}
            y={-7}
            width={tagW}
            height={14}
            rx={7}
            fill={tagBg}
            stroke={strokeCol}
            strokeWidth={1.4}
          />
          <text
            x={0}
            y={2.5}
            textAnchor="middle"
            fontSize={7.6}
            fontWeight={800}
            fill={tagTextCol}
          >
            {tagLabel}
          </text>
        </g>
      ) : null}

      {field.kind === 'redteam_fuzz' && fuzzReadout.length > 0 ? (
        <g
          transform={`translate(${+(leftCorner.x + 62).toFixed(2)}, ${+(leftCorner.y + 2).toFixed(2)})`}
          data-testid="arcade-fuzz-readout"
        >
          <rect
            x={-readoutW * 0.5}
            y={-7.5}
            width={readoutW}
            height={15}
            rx={7.5}
            fill={c.screenSlate}
            stroke="#ef4444"
            strokeWidth={1.5}
          />
          <circle cx={-readoutW * 0.5 + 7.5} cy={0} r={2.3} fill="#38bdf8" />
          <text
            x={4}
            y={2.5}
            textAnchor="middle"
            fontSize={7.6}
            fontWeight={800}
            fill="#38bdf8"
          >
            {fuzzReadout}
          </text>
        </g>
      ) : null}
    </g>
  );
}

export interface ArcadeFuzzReadoutBadgeProps {
  x: number;
  y: number;
  T: ThemePalette;
  theme?: ThemeId;
  active?: boolean;
  label?: string;
}

export function ArcadeFuzzReadoutBadge({
  x,
  y,
  T,
  theme,
  active = false,
  label = 'FUZZ RIG | 99.6% SAFE',
}: ArcadeFuzzReadoutBadgeProps): ReactElement {
  const resolvedTheme: ThemeId = theme ?? T.id;
  const c = deriveOverlayColors(T, resolvedTheme);
  const readoutW = Math.max(112, Math.round(label.length * 5.4 + 20));
  const halfW = readoutW * 0.5;

  return (
    <g
      transform={`translate(${+x.toFixed(2)}, ${+y.toFixed(2)})`}
      data-testid="arcade-fuzz-readout"
      data-active={active ? 'true' : 'false'}
      data-theme={resolvedTheme}
      className="pointer-events-none"
    >
      <rect
        x={-halfW}
        y={-6.5}
        width={readoutW}
        height={16}
        rx={8}
        fill={c.ink}
        opacity={0.22}
      />
      <rect
        x={-halfW}
        y={-8}
        width={readoutW}
        height={16}
        rx={8}
        fill={c.screenSlate}
        stroke="#ef4444"
        strokeWidth={1.6}
      />
      <circle
        cx={-halfW + 8}
        cy={0}
        r={2.4}
        fill={active ? '#10b981' : '#38bdf8'}
      />
      <text
        x={4.5}
        y={2.5}
        textAnchor="middle"
        fontSize={7.6}
        fontWeight={800}
        fill="#38bdf8"
      >
        {label}
      </text>
    </g>
  );
}

export interface DossierRelayFloorTrailProps {
  relay: DossierRelayState;
  points: Array<Point2D>;
  T: ThemePalette;
  theme?: ThemeId;
}

export function DossierRelayFloorTrail({
  relay,
  points,
  T,
  theme,
}: DossierRelayFloorTrailProps): ReactElement {
  const resolvedTheme: ThemeId = theme ?? T.id;
  const c = deriveOverlayColors(T, resolvedTheme);
  const strokeCol =
    relay.kind === 'output'
      ? resolvedTheme === 'cyber'
        ? '#34d399'
        : '#10b981'
      : resolvedTheme === 'cyber'
        ? '#22d3ee'
        : '#0891b2';

  const safePoints: Point2D[] =
    points.length >= 2
      ? points
      : [
          { x: 0, y: 0 },
          { x: 32, y: 16 },
        ];

  const startPt = safePoints[0];
  const endPt = safePoints[safePoints.length - 1];
  const prevPt = safePoints[safePoints.length - 2];

  const dx = endPt.x - prevPt.x;
  const dy = endPt.y - prevPt.y;
  const segLen = Math.hypot(dx, dy) || 1;
  const ux = dx / segLen;
  const uy = dy / segLen;
  const nx = -uy;
  const ny = ux;

  const arrowBaseX = endPt.x - ux * 8.5;
  const arrowBaseY = endPt.y - uy * 8.5;
  const arrowLeft: Point2D = {
    x: arrowBaseX + nx * 4.4,
    y: arrowBaseY + ny * 4.4,
  };
  const arrowRight: Point2D = {
    x: arrowBaseX - nx * 4.4,
    y: arrowBaseY - ny * 4.4,
  };

  const trailPathD = safePoints
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${+pt.x.toFixed(2)} ${+pt.y.toFixed(2)}`)
    .join(' ');

  return (
    <g
      data-testid="dossier-relay-trail"
      data-relay-id={relay.id}
      data-relay-kind={relay.kind}
      data-theme={resolvedTheme}
      className="pointer-events-none"
    >
      <path
        d={trailPathD}
        fill="none"
        stroke={strokeCol}
        strokeWidth={2.5}
        strokeDasharray="6 4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="anim-dash"
      />
      <circle
        cx={startPt.x}
        cy={startPt.y}
        r={3.2}
        fill={c.cardBg}
        stroke={strokeCol}
        strokeWidth={1.8}
      />
      <polygon
        points={formatPoints([endPt, arrowLeft, arrowRight])}
        fill={strokeCol}
        stroke={c.ink}
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
    </g>
  );
}

export interface DossierRelayTokenBadgeProps {
  relay: DossierRelayState;
  x: number;
  y: number;
  T: ThemePalette;
  theme?: ThemeId;
}

export function DossierRelayTokenBadge({
  relay,
  x,
  y,
  T,
  theme,
}: DossierRelayTokenBadgeProps): ReactElement {
  const resolvedTheme: ThemeId = theme ?? T.id;
  const c = deriveOverlayColors(T, resolvedTheme);
  const borderCol =
    relay.kind === 'output'
      ? resolvedTheme === 'cyber'
        ? '#34d399'
        : '#10b981'
      : resolvedTheme === 'cyber'
        ? '#22d3ee'
        : '#0891b2';

  const labelText = relay.label || (relay.kind === 'output' ? 'Verified Output' : 'Research Dossier');
  const cardW = Math.max(108, Math.round(labelText.length * 5.8 + 36));
  const halfW = cardW * 0.5;

  return (
    <g
      transform={`translate(${x}, ${y})`}
      data-testid="dossier-relay-token"
      data-relay-id={relay.id}
      data-relay-kind={relay.kind}
      data-theme={resolvedTheme}
      className="pointer-events-none"
    >
      <rect
        x={-halfW}
        y={-9}
        width={cardW}
        height={22}
        rx={8}
        fill={c.ink}
        opacity={0.22}
      />
      <rect
        x={-halfW}
        y={-11}
        width={cardW}
        height={22}
        rx={8}
        fill={c.cardBg}
        stroke={borderCol}
        strokeWidth={1.8}
      />
      <rect
        x={-halfW + 3.5}
        y={-8}
        width={16}
        height={16}
        rx={4.5}
        fill={c.cardSub}
        stroke={c.ink}
        strokeWidth={1.1}
      />
      <g transform={`translate(${-halfW + 4.5}, -7)`}>
        <VectorIconSvg icon="proto_handoff" size={14} theme={resolvedTheme} />
      </g>
      <text
        x={9}
        y={3.2}
        textAnchor="middle"
        fontSize={8.8}
        fontWeight={800}
        fill={c.cardText}
      >
        {labelText}
      </text>
    </g>
  );
}

export interface BridgeLockStageBadgeProps {
  x: number;
  y: number;
  T: ThemePalette;
  theme?: ThemeId;
  roomKey?: string;
  label?: string;
}

export function BridgeLockStageBadge({
  x,
  y,
  T,
  theme,
  roomKey,
  label,
}: BridgeLockStageBadgeProps): ReactElement {
  const resolvedTheme: ThemeId = theme ?? T.id;
  const c = deriveOverlayColors(T, resolvedTheme);
  const testId = roomKey ? `bridge-lock-badge-${roomKey}` : 'bridge-lock-badge';

  if (label && label.trim().length > 0) {
    const pillW = Math.max(74, Math.round(label.length * 5.6 + 32));
    const halfW = pillW * 0.5;
    return (
      <g
        transform={`translate(${x}, ${y})`}
        data-testid={testId}
        data-theme={resolvedTheme}
        aria-label={label}
      >
        <rect
          x={-halfW}
          y={-11}
          width={pillW}
          height={24}
          rx={12}
          fill={c.ink}
          opacity={0.2}
        />
        <rect
          x={-halfW}
          y={-12.5}
          width={pillW}
          height={24}
          rx={12}
          fill={c.cardSub}
          stroke={c.ink}
          strokeWidth={1.6}
        />
        <g transform={`translate(${-halfW + 6}, -7)`}>
          <VectorIconSvg icon="ui_lock" size={13} theme={resolvedTheme} />
        </g>
        <text
          x={7}
          y={2.8}
          textAnchor="middle"
          fontSize={8.5}
          fontWeight={700}
          fill={c.mutedText}
        >
          {label}
        </text>
      </g>
    );
  }

  return (
    <g
      transform={`translate(${x}, ${y})`}
      data-testid={testId}
      data-theme={resolvedTheme}
      aria-label="Bridge room locked to keep Floorplan connected"
    >
      <circle cx={0} cy={1.4} r={12.5} fill={c.ink} opacity={0.2} />
      <circle
        cx={0}
        cy={0}
        r={12.5}
        fill={c.cardSub}
        stroke={c.ink}
        strokeWidth={1.6}
      />
      <g transform="translate(-6.5, -6.5)">
        <VectorIconSvg icon="ui_lock" size={13} theme={resolvedTheme} />
      </g>
    </g>
  );
}

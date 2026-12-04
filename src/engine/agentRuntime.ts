import {
  FACTORY_REPLAY_DESCRIPTORS,
  resolveFactoryReplayIssueNumber,
} from './factoryTraceLoader';
import type {
  AgentId,
  AgentLoadout,
  ApprovalGateDecision,
  FactoryReplayScenarioId,
  RuntimeEvent,
  ScenarioOptionItem,
  ScenarioPresetId,
  SheetDetent,
} from './types';

export interface RuntimeRunRequest {
  scenarioId?: ScenarioPresetId;
  prompt?: string;
  target?: AgentId | 'squad';
  activeAgentIds?: readonly AgentId[];
  agentLoadouts?: Readonly<Record<AgentId, AgentLoadout>>;
  nextOutputNumber?: number;
  degradedOutboxFallback?: boolean;
}

export interface ApprovalGateResolution {
  gateId: string;
  runId?: string;
  decision: ApprovalGateDecision;
  feedback?: string;
}

export interface AgentRuntimeAdapter {
  readonly mode: 'mock' | 'live_sse';
  subscribe(listener: (event: RuntimeEvent) => void): () => void;
  startRun(request: RuntimeRunRequest): string;
  resolveApprovalGate(resolution: ApprovalGateResolution): void;
  advanceByMs?(dtMs: number): boolean;
  flushNextStep?(): boolean;
  dispose(): void;
}

export const FACTORY_SPRINT_AGENT_IDS = ['ara', 'miro', 'zoe', 'kai', 'leo'] as const;

type FactorySprintAgentId = (typeof FACTORY_SPRINT_AGENT_IDS)[number];

export const FACTORY_SPRINT_LOADOUTS: Readonly<Record<FactorySprintAgentId, AgentLoadout>> = {
  ara: {
    role: 'orchestrator',
    primary: 'term_dispatch',
    mcp: 'mcp_comms',
    protocol: 'proto_hitl',
  },
  miro: {
    role: 'strategist',
    primary: 'term_scanner',
    mcp: 'mcp_search',
    protocol: 'proto_handoff',
  },
  zoe: {
    role: 'creator',
    primary: 'term_canvas',
    mcp: 'mcp_stylus_bridge',
    protocol: 'proto_handoff',
  },
  kai: {
    role: 'builder',
    primary: 'term_dev',
    mcp: 'mcp_sandbox',
    protocol: 'proto_pair',
  },
  leo: {
    role: 'auditor',
    primary: 'term_probe',
    mcp: 'mcp_api',
    protocol: 'proto_pair',
  },
};

export const SCENARIO_CATALOG: readonly ScenarioOptionItem[] = [
  {
    id: 'launch_campaign',
    label: 'September Launch Campaign',
    badge: '5-Role HITL',
    description: 'Strategist research Dossier to Creator draft, QA scan, and Approval Gate.',
    kind: 'scenario',
  },
  {
    id: 'full_stack_feature',
    label: 'Full-Stack Spatial Feature',
    badge: 'REVISE -> PASS',
    description: 'Orchestrator routes Dual-Spec UI and sandbox build through Auditor revision loop.',
    kind: 'scenario',
  },
  ...FACTORY_REPLAY_DESCRIPTORS.map(({ issueNumber: _issueNumber, ...item }) => item),
];

export function isKnownFactoryReplayId(id: string): id is FactoryReplayScenarioId {
  return resolveFactoryReplayIssueNumber(id) !== undefined;
}

export function isKnownScenarioPresetId(id: string): id is ScenarioPresetId {
  return (
    id === 'launch_campaign' ||
    id === 'full_stack_feature' ||
    id === 'parallel' ||
    isKnownFactoryReplayId(id)
  );
}

interface StageObstacleBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ApprovalCardClampInput {
  anchorX: number;
  anchorY: number;
  stageWidth: number;
  stageHeight: number;
  viewportMode: 'desktop' | 'mobile';
  cardWidth?: number;
  cardHeight?: number;
  anchorOffsetY?: number;
  inspectorOpen?: boolean;
  spliceMode?: boolean;
  squadDrawerOpen?: boolean;
  sheetDetent?: SheetDetent;
  safeAreaTop?: number;
  safeAreaRight?: number;
  safeAreaBottom?: number;
  safeAreaLeft?: number;
  bottomChromeReserve?: number;
  obstacles?: readonly StageObstacleBox[];
  softObstacles?: readonly StageObstacleBox[];
}

function boxesIntersect(
  left: number,
  top: number,
  width: number,
  height: number,
  obs: StageObstacleBox,
  pad: number = 6,
): boolean {
  const right = left + width;
  const bottom = top + height;
  return (
    left < obs.right + pad &&
    right > obs.left - pad &&
    top < obs.bottom + pad &&
    bottom > obs.top - pad
  );
}

/**
 * Clamps a stage-anchored `NEEDS YOU` Approval Gate card inside safe stage margins so it never
 * clips outside `#stageViewport` or collides with Desktop floating islands / Mobile chrome.
 */
export function clampApprovalCardPosition(input: ApprovalCardClampInput): {
  left: number;
  top: number;
  width: number;
} {
  const isMobile = input.viewportMode === 'mobile';
  const width = input.cardWidth ?? (isMobile ? 244 : 268);
  const height = Math.max(120, input.cardHeight ?? (isMobile ? 178 : 184));
  const anchorGap = input.anchorOffsetY ?? 14;
  const stageW = Math.max(width + 16, Math.round(input.stageWidth));
  const stageH = Math.max(height + 16, Math.round(input.stageHeight));

  const safeTop = Math.max(0, input.safeAreaTop ?? 0);
  const safeRight = Math.max(0, input.safeAreaRight ?? 0);
  const safeBottom = Math.max(0, input.safeAreaBottom ?? 0);
  const safeLeft = Math.max(0, input.safeAreaLeft ?? 0);

  let minLeft: number;
  let maxRight: number;
  let minTop: number;
  let maxBottom: number;

  if (isMobile) {
    minLeft = 12 + safeLeft;
    maxRight = stageW - 12 - safeRight;
    minTop = (input.spliceMode ? 48 : 12) + safeTop;

    const detent = input.sheetDetent ?? 'collapsed';
    const outerH = stageH + 108;
    const mobileBottomReserve =
      detent === 'full'
        ? Math.round(outerH * 0.72) + 8 + safeBottom
        : detent === 'half'
          ? Math.round(outerH * 0.5) - 48 + safeBottom
          : detent === 'peek'
            ? 118 + safeBottom
            : input.bottomChromeReserve !== undefined
              ? Math.max(40, Math.round(input.bottomChromeReserve))
              : 52 + safeBottom;
    maxBottom = stageH - mobileBottomReserve;
  } else {
    minLeft = input.squadDrawerOpen ? Math.max(312, 308 + safeLeft) : 16 + safeLeft;
    const inspectorCardW = Math.min(348, Math.max(308, Math.round(stageW * 0.25)));
    const buildPanelW = 336;
    const rightReserve = input.spliceMode
      ? Math.max(356, buildPanelW + 20 + safeRight)
      : input.inspectorOpen
        ? Math.max(360, inspectorCardW + 20 + safeRight)
        : 16 + safeRight;
    maxRight = stageW - rightReserve;
    minTop = 64 + safeTop;
    const desktopBottomReserve =
      input.bottomChromeReserve !== undefined
        ? Math.max(48, Math.round(input.bottomChromeReserve))
        : 66 + safeBottom;
    maxBottom = stageH - desktopBottomReserve;
  }

  const maxLeft = Math.max(minLeft, maxRight - width);
  const maxTop = Math.max(minTop, maxBottom - height);

  const desiredLeft = Math.round(input.anchorX - width * 0.5);
  const desiredTop = Math.round(input.anchorY - height - anchorGap);

  let clampedLeft = Math.max(minLeft, Math.min(maxLeft, desiredLeft));
  let clampedTop = Math.max(minTop, Math.min(maxTop, desiredTop));

  const hardObstacles = input.obstacles ?? [];
  const softObstacles = input.softObstacles ?? [];

  if (hardObstacles.length > 0 || softObstacles.length > 0) {
    const findBestClearSlot = (
      obsList: readonly StageObstacleBox[],
    ): { left: number; top: number } | null => {
      if (obsList.length === 0) {
        return { left: clampedLeft, top: clampedTop };
      }
      const collides = (lx: number, ty: number) =>
        obsList.some((obs) => boxesIntersect(lx, ty, width, height, obs, 5));

      if (!collides(clampedLeft, clampedTop)) {
        return { left: clampedLeft, top: clampedTop };
      }

      let best: { left: number; top: number; dist: number } | null = null;
      const stepX = 24;
      const stepY = 20;

      const xCandidates = new Set<number>([clampedLeft, minLeft, maxLeft]);
      for (let x = minLeft; x <= maxLeft; x += stepX) {
        xCandidates.add(x);
      }
      for (const obs of obsList) {
        const leftOf = Math.round(obs.left - width - 6);
        const rightOf = Math.round(obs.right + 6);
        if (leftOf >= minLeft && leftOf <= maxLeft) xCandidates.add(leftOf);
        if (rightOf >= minLeft && rightOf <= maxLeft) xCandidates.add(rightOf);
      }

      const yCandidates = new Set<number>([clampedTop, minTop, maxTop]);
      for (let y = minTop; y <= maxTop; y += stepY) {
        yCandidates.add(y);
      }
      for (const obs of obsList) {
        const above = Math.round(obs.top - height - 6);
        const below = Math.round(obs.bottom + 6);
        if (above >= minTop && above <= maxTop) yCandidates.add(above);
        if (below >= minTop && below <= maxTop) yCandidates.add(below);
      }

      for (const ty of yCandidates) {
        for (const lx of xCandidates) {
          if (!collides(lx, ty)) {
            const dist = Math.hypot(lx - clampedLeft, ty - clampedTop);
            if (!best || dist < best.dist) {
              best = { left: lx, top: ty, dist };
            }
          }
        }
      }

      return best ? { left: best.left, top: best.top } : null;
    };

    // Prefer a slot clearing both hard UI chrome/badges and stage sprites/stamps; fall back to hard chrome only on cramped viewports.
    const combinedSlot =
      softObstacles.length > 0
        ? findBestClearSlot([...hardObstacles, ...softObstacles])
        : null;
    const chosenSlot = combinedSlot ?? findBestClearSlot(hardObstacles);

    if (chosenSlot) {
      clampedLeft = chosenSlot.left;
      clampedTop = chosenSlot.top;
    }
  }

  return {
    left: Math.round(clampedLeft),
    top: Math.round(clampedTop),
    width,
  };
}

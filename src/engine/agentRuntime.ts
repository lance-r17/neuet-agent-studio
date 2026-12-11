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
  outboxDestinationLabel?: string;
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
  rightChromeReserve?: number;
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
    const defaultRightReserve = input.spliceMode
      ? Math.max(356, buildPanelW + 20 + safeRight)
      : input.inspectorOpen
        ? Math.max(360, inspectorCardW + 20 + safeRight)
        : 16 + safeRight;
    const rightReserve =
      input.rightChromeReserve !== undefined &&
      Number.isFinite(input.rightChromeReserve) &&
      input.rightChromeReserve > 0
        ? Math.max(defaultRightReserve, Math.round(input.rightChromeReserve))
        : defaultRightReserve;
    maxRight = stageW - rightReserve;
    minTop = 64 + safeTop;
    const desktopBottomReserve =
      input.bottomChromeReserve !== undefined
        ? Math.max(48, Math.round(input.bottomChromeReserve))
        : 66 + safeBottom;
    maxBottom = stageH - desktopBottomReserve;
  }

  let effectiveWidth = width;
  let maxLeft = Math.max(minLeft, maxRight - effectiveWidth);
  const maxTop = Math.max(minTop, maxBottom - height);

  const desiredLeft = Math.round(input.anchorX - effectiveWidth * 0.5);
  const desiredTop = Math.round(input.anchorY - height - anchorGap);

  let clampedLeft = Math.max(minLeft, Math.min(maxLeft, desiredLeft));
  let clampedTop = Math.max(minTop, Math.min(maxTop, desiredTop));

  const hardObstacles = input.obstacles ?? [];
  const softObstacles = input.softObstacles ?? [];

  const findBestClearSlot = (
    obsList: readonly StageObstacleBox[],
    slotWidth: number,
    searchMinLeft: number,
  ): { left: number; top: number } | null => {
    const slotMaxLeft = Math.max(searchMinLeft, maxRight - slotWidth);
    if (obsList.length === 0) {
      return { left: Math.max(searchMinLeft, Math.min(slotMaxLeft, desiredLeft)), top: clampedTop };
    }
    const collides = (lx: number, ty: number) =>
      obsList.some((obs) => boxesIntersect(lx, ty, slotWidth, height, obs, 5));

    const startLeft = Math.max(searchMinLeft, Math.min(slotMaxLeft, Math.round(input.anchorX - slotWidth * 0.5)));
    if (!collides(startLeft, clampedTop)) {
      return { left: startLeft, top: clampedTop };
    }

    let best: { left: number; top: number; dist: number } | null = null;
    const stepX = 24;
    const stepY = 20;

    const xCandidates = new Set<number>([startLeft, searchMinLeft, slotMaxLeft]);
    for (let x = searchMinLeft; x <= slotMaxLeft; x += stepX) {
      xCandidates.add(x);
    }
    for (const obs of obsList) {
      const leftOf = Math.round(obs.left - slotWidth - 6);
      const rightOf = Math.round(obs.right + 6);
      if (leftOf >= searchMinLeft && leftOf <= slotMaxLeft) xCandidates.add(leftOf);
      if (rightOf >= searchMinLeft && rightOf <= slotMaxLeft) xCandidates.add(rightOf);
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
          const dist = Math.hypot(lx - startLeft, ty - clampedTop);
          if (!best || dist < best.dist) {
            best = { left: lx, top: ty, dist };
          }
        }
      }
    }

    return best ? { left: best.left, top: best.top } : null;
  };

  if (hardObstacles.length > 0 || softObstacles.length > 0) {
    // Prefer a slot clearing both hard UI chrome/badges and stage sprites/stamps; fall back to hard chrome only on cramped viewports.
    const combinedSlot =
      softObstacles.length > 0
        ? findBestClearSlot([...hardObstacles, ...softObstacles], effectiveWidth, minLeft)
        : null;
    let chosenSlot = combinedSlot ?? findBestClearSlot(hardObstacles, effectiveWidth, minLeft);

    if (!chosenSlot && !isMobile && maxRight - minLeft < effectiveWidth) {
      const altFullSlot = findBestClearSlot(hardObstacles, effectiveWidth, 16 + safeLeft);
      if (altFullSlot) {
        chosenSlot = altFullSlot;
      } else {
        effectiveWidth = Math.max(188, Math.floor(maxRight - minLeft));
        maxLeft = Math.max(minLeft, maxRight - effectiveWidth);
        clampedLeft = Math.max(minLeft, Math.min(maxLeft, Math.round(input.anchorX - effectiveWidth * 0.5)));
        chosenSlot =
          findBestClearSlot([...hardObstacles, ...softObstacles], effectiveWidth, minLeft) ??
          findBestClearSlot(hardObstacles, effectiveWidth, minLeft) ?? {
            left: clampedLeft,
            top: clampedTop,
          };
      }
    }

    if (chosenSlot) {
      clampedLeft = chosenSlot.left;
      clampedTop = chosenSlot.top;
    }
  } else if (!isMobile && maxRight - minLeft < effectiveWidth) {
    effectiveWidth = Math.max(188, Math.floor(maxRight - minLeft));
    maxLeft = Math.max(minLeft, maxRight - effectiveWidth);
    clampedLeft = Math.max(minLeft, Math.min(maxLeft, Math.round(input.anchorX - effectiveWidth * 0.5)));
  }

  return {
    left: Math.round(clampedLeft),
    top: Math.round(clampedTop),
    width: effectiveWidth,
  };
}

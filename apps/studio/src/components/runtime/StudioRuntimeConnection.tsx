import type { ReactElement } from 'react';
import { parseRuntimeOriginUrl } from '@nas/shared-contracts';
import type { LiveConnectionPhase } from '../../engine/liveSseAdapter';
import { useWorkspaceActions, useWorkspaceSelector } from '../../store/workspaceStore';
import {
  RuntimeConnectionChrome,
  type RuntimeConnectionChromeProps,
  type RuntimeConnectionPhase,
  type RuntimePairTargetPayload,
  type RuntimeTargetSummary,
  type RuntimeThemeId,
} from './RuntimeConnectionChrome';

export interface StudioRuntimeConnectionProps {
  variant: 'desktop' | 'mobile';
  maxWidthPx?: number;
  maxHeightPx?: number;
  popoverAlign?: 'left' | 'right';
}

function mapConnectionPhaseToChromePhase(
  liveEnabled: boolean,
  runtimePhase: LiveConnectionPhase,
  isReadOnly: boolean,
): RuntimeConnectionPhase {
  if (!liveEnabled) return 'demo';
  if (runtimePhase === 'connecting' || runtimePhase === 'reconnecting') {
    return 'connecting';
  }
  if (runtimePhase === 'error') {
    return 'unavailable';
  }
  if (isReadOnly) {
    return 'read_only';
  }
  return 'connected';
}

export function StudioRuntimeConnection({
  variant,
  maxWidthPx,
  maxHeightPx,
  popoverAlign = 'left',
}: StudioRuntimeConnectionProps): ReactElement {
  const theme: RuntimeThemeId = useWorkspaceSelector((s) => s.theme);
  const liveEnabled = useWorkspaceSelector((s) => s.liveEnabled);
  const runtimePhase = useWorkspaceSelector((s) => s.runtimePhase);
  const runtimePopoverOpen = useWorkspaceSelector((s) => s.runtimePopoverOpen);
  const runtimeUrl = useWorkspaceSelector((s) => s.runtimeUrl);
  const hasRuntimeAuthToken = useWorkspaceSelector((s) => s.hasRuntimeAuthToken);
  const runtimeCapabilities = useWorkspaceSelector((s) => s.runtimeCapabilities);
  const runtimeError = useWorkspaceSelector((s) => s.runtimeError);
  const runtimeSubmittingPair = useWorkspaceSelector((s) => s.runtimeSubmittingPair);
  const freeze = useWorkspaceSelector((s) => s.freeze);
  const actions = useWorkspaceActions();

  const isReadOnly =
    liveEnabled &&
    runtimePhase === 'connected' &&
    (!runtimeCapabilities.canStartRuns || !runtimeCapabilities.canResolveGates);

  const chromePhase = mapConnectionPhaseToChromePhase(liveEnabled, runtimePhase, isReadOnly);
  const parsedOrigin = parseRuntimeOriginUrl(runtimeUrl);
  const showAuthTokenInput =
    !parsedOrigin.ok ||
    !parsedOrigin.isLoopback ||
    hasRuntimeAuthToken ||
    Boolean(runtimeError && /401|auth|token/i.test(runtimeError));

  const targets: RuntimeTargetSummary[] | undefined =
    runtimeCapabilities.targets?.items.map((item) => ({
      id: item.id,
      label: item.label,
      kind: item.kind,
      reachable: item.reachable,
    }));

  const chromeProps: RuntimeConnectionChromeProps = {
    theme,
    liveEnabled,
    phase: chromePhase,
    popoverOpen: runtimePopoverOpen,
    runtimeUrl,
    activeTargetId: runtimeCapabilities.targets?.activeTargetId,
    activeTargetLabel: runtimeCapabilities.targets?.activeTargetLabel,
    targets,
    supportsPairing: Boolean(runtimeCapabilities.targets?.supportsPairing),
    pairingSchemeHint: runtimeCapabilities.targets?.pairingSchemeHint,
    submittingPair: runtimeSubmittingPair,
    isReadOnly,
    readOnlyReason: isReadOnly ? runtimeCapabilities.readOnlyReason ?? null : null,
    degradedSources: runtimeCapabilities.degradedSources,
    errorMessage: runtimeError,
    showAuthTokenInput,
    hasAuthToken: hasRuntimeAuthToken,
    maxWidthPx,
    maxHeightPx,
    popoverAlign,
    reducedMotion: freeze,
    onTogglePopover: () => actions.toggleRuntimePopover(),
    onClosePopover: () => actions.closeRuntimePopover(),
    onToggleLive: (nextLive: boolean) => actions.setLiveEnabled(nextLive),
    onApplyRuntimeUrl: (nextUrl: string) => actions.applyRuntimeUrl(nextUrl),
    onApplyAuthToken: (token: string) => actions.applyRuntimeAuthToken(token),
    onRetry: () => {
      void actions.retryRuntimeConnection();
    },
    onSelectTarget: (targetId: string) => {
      void actions.selectRuntimeTarget(targetId);
    },
    onRemoveTarget: (targetId: string) => {
      void actions.removeRuntimeTarget(targetId);
    },
    onPairTarget: (payload: RuntimePairTargetPayload) => actions.pairRuntimeTarget(payload),
  };

  return (
    <div data-testid={`studio-runtime-connection-${variant}`}>
      <RuntimeConnectionChrome {...chromeProps} />
    </div>
  );
}

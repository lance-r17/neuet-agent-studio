import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import './runtimeConnectionChrome.css';

export type RuntimeThemeId = 'daylight' | 'cyber' | 'watercolor';

export type RuntimeConnectionPhase =
  | 'demo'
  | 'connecting'
  | 'connected'
  | 'read_only'
  | 'unavailable';

export interface RuntimeTargetSummary {
  id: string;
  label: string;
  kind: 'local' | 'paired';
  reachable: boolean;
}

export interface RuntimePairTargetPayload {
  pairingUri: string;
  alias?: string;
}

export interface RuntimeConnectionChromeProps {
  theme: RuntimeThemeId;
  liveEnabled: boolean;
  phase: RuntimeConnectionPhase;
  popoverOpen: boolean;
  runtimeUrl: string;
  activeTargetId?: string | null;
  activeTargetLabel?: string | null;
  targets?: ReadonlyArray<RuntimeTargetSummary>;
  supportsPairing?: boolean;
  pairingSchemeHint?: string;
  submittingPair?: boolean;
  isReadOnly?: boolean;
  readOnlyReason?: string | null;
  degradedSources?: ReadonlyArray<string>;
  errorMessage?: string | null;
  showAuthTokenInput?: boolean;
  hasAuthToken?: boolean;
  maxWidthPx?: number;
  maxHeightPx?: number;
  popoverAlign?: 'left' | 'right';
  reducedMotion?: boolean;
  className?: string;
  footerSlot?: ReactNode;
  onTogglePopover: () => void;
  onClosePopover: () => void;
  onToggleLive: (nextLive: boolean) => void;
  onApplyRuntimeUrl: (nextUrl: string) => void;
  onApplyAuthToken?: (token: string) => void | Promise<void>;
  onRetry?: () => void;
  onSelectTarget?: (targetId: string) => void;
  onRemoveTarget?: (targetId: string) => void;
  onPairTarget?: (payload: RuntimePairTargetPayload) => void | Promise<void>;
}

interface GlyphPalette {
  ink: string;
  surface: string;
  demo: string;
  connecting: string;
  connected: string;
  readOnly: string;
  unavailable: string;
}

const GLYPH_PALETTES: Record<RuntimeThemeId, GlyphPalette> = {
  daylight: {
    ink: '#2a2421',
    surface: '#f8fafc',
    demo: '#64748b',
    connecting: '#3b76ad',
    connected: '#15803d',
    readOnly: '#b45309',
    unavailable: '#be123c',
  },
  cyber: {
    ink: '#22d3ee',
    surface: '#1a1730',
    demo: '#94a3b8',
    connecting: '#38bdf8',
    connected: '#34d399',
    readOnly: '#fbbf24',
    unavailable: '#fb7185',
  },
  watercolor: {
    ink: '#3b2e26',
    surface: '#fffcf6',
    demo: '#786b5e',
    connecting: '#4a8fa8',
    connected: '#527d5f',
    readOnly: '#b46927',
    unavailable: '#b2433e',
  },
};

const PHASE_LABELS: Record<RuntimeConnectionPhase, string> = {
  demo: 'Demo',
  connecting: 'Connecting...',
  connected: 'Connected',
  read_only: 'Read only',
  unavailable: 'Unavailable',
};

const DEFAULT_READ_ONLY_REASON =
  'This runtime is in read-only mode. Mutation and dispatch controls are paused.';

function getPhaseToneColor(palette: GlyphPalette, phase: RuntimeConnectionPhase): string {
  switch (phase) {
    case 'demo':
      return palette.demo;
    case 'connecting':
      return palette.connecting;
    case 'connected':
      return palette.connected;
    case 'read_only':
      return palette.readOnly;
    case 'unavailable':
      return palette.unavailable;
  }
}

function ConnectionPhaseGlyph({
  phase,
  theme,
  gradientId,
}: {
  phase: RuntimeConnectionPhase;
  theme: RuntimeThemeId;
  gradientId: string;
}): ReactElement {
  const palette = GLYPH_PALETTES[theme];
  const tone = getPhaseToneColor(palette, phase);

  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="runtime-chrome__glyph"
    >
      <defs>
        <linearGradient id={gradientId} x1="2" y1="2" x2="18" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={tone} stopOpacity={0.28} />
          <stop offset="100%" stopColor={palette.surface} stopOpacity={0.96} />
        </linearGradient>
      </defs>
      <rect
        x={1.75}
        y={1.75}
        width={16.5}
        height={16.5}
        rx={5.5}
        fill={`url(#${gradientId})`}
        stroke={palette.ink}
        strokeWidth={1.6}
      />
      {phase === 'demo' ? (
        <>
          <circle cx={10} cy={10} r={4.2} fill={palette.surface} stroke={palette.ink} strokeWidth={1.4} />
          <circle cx={10} cy={10} r={1.8} fill={tone} />
        </>
      ) : null}
      {phase === 'connecting' ? (
        <>
          <path
            d="M5.5 10A4.5 4.5 0 0 1 10 5.5"
            stroke={tone}
            strokeWidth={1.8}
            strokeLinecap="round"
            className="runtime-chrome__glyph-arc"
          />
          <path
            d="M14.5 10A4.5 4.5 0 0 1 10 14.5"
            stroke={palette.ink}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          <circle cx={10} cy={10} r={2} fill={tone} stroke={palette.ink} strokeWidth={1.2} />
        </>
      ) : null}
      {phase === 'connected' ? (
        <>
          <circle cx={10} cy={10} r={4.5} fill={tone} fillOpacity={0.24} stroke={tone} strokeWidth={1.5} />
          <circle cx={10} cy={10} r={2.4} fill={tone} stroke={palette.ink} strokeWidth={1.2} />
        </>
      ) : null}
      {phase === 'read_only' ? (
        <>
          <path
            d="M7.4 9V7.5a2.6 2.6 0 0 1 5.2 0V9"
            stroke={palette.ink}
            strokeWidth={1.5}
            strokeLinecap="round"
          />
          <rect
            x={6}
            y={9}
            width={8}
            height={5.6}
            rx={1.8}
            fill={tone}
            stroke={palette.ink}
            strokeWidth={1.4}
          />
        </>
      ) : null}
      {phase === 'unavailable' ? (
        <>
          <circle cx={10} cy={10} r={4.5} fill={tone} fillOpacity={0.2} stroke={tone} strokeWidth={1.5} />
          <path
            d="M7.6 7.6L12.4 12.4M12.4 7.6L7.6 12.4"
            stroke={palette.ink}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </>
      ) : null}
    </svg>
  );
}

function ChevronGlyph({ open, theme }: { open: boolean; theme: RuntimeThemeId }): ReactElement {
  const palette = GLYPH_PALETTES[theme];
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="runtime-chrome__chevron"
    >
      <path
        d={open ? 'M4 10L8 6L12 10' : 'M4 6L8 10L12 6'}
        stroke={palette.ink}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CloseGlyph({ theme, size = 13 }: { theme: RuntimeThemeId; size?: number }): ReactElement {
  const palette = GLYPH_PALETTES[theme];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M4.2 4.2L11.8 11.8M11.8 4.2L4.2 11.8"
        stroke={palette.ink}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </svg>
  );
}

function LockGlyph({ theme }: { theme: RuntimeThemeId }): ReactElement {
  const palette = GLYPH_PALETTES[theme];
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="runtime-chrome__banner-icon"
    >
      <path
        d="M5.5 7V5.4a2.5 2.5 0 0 1 5 0V7"
        stroke={palette.ink}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <rect
        x={3.6}
        y={7}
        width={8.8}
        height={6.4}
        rx={2}
        fill={palette.readOnly}
        fillOpacity={0.28}
        stroke={palette.ink}
        strokeWidth={1.5}
      />
    </svg>
  );
}

function NoticeGlyph({
  theme,
  tone,
}: {
  theme: RuntimeThemeId;
  tone: 'warning' | 'danger';
}): ReactElement {
  const palette = GLYPH_PALETTES[theme];
  const fillCol = tone === 'warning' ? palette.readOnly : palette.unavailable;
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="runtime-chrome__banner-icon"
    >
      <path
        d="M8 2.2L14 13.2H2L8 2.2Z"
        fill={fillCol}
        fillOpacity={0.22}
        stroke={palette.ink}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <path d="M8 6.2V9.4" stroke={palette.ink} strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={8} cy={11.4} r={0.9} fill={palette.ink} />
    </svg>
  );
}

function RetryGlyph({ theme }: { theme: RuntimeThemeId }): ReactElement {
  const palette = GLYPH_PALETTES[theme];
  return (
    <svg
      width={13}
      height={13}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M12.8 7.8A4.8 4.8 0 1 1 11.4 4.5"
        stroke={palette.ink}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <path
        d="M11.6 2.2V5H8.8"
        stroke={palette.ink}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TargetStatusGlyph({
  reachable,
  active,
  theme,
}: {
  reachable: boolean;
  active: boolean;
  theme: RuntimeThemeId;
}): ReactElement {
  const palette = GLYPH_PALETTES[theme];
  const coreColor = reachable ? palette.connected : palette.demo;
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="runtime-chrome__target-glyph"
    >
      <circle
        cx={7}
        cy={7}
        r={4.5}
        fill={reachable ? coreColor : 'none'}
        fillOpacity={reachable ? (active ? 0.92 : 0.65) : 0}
        stroke={palette.ink}
        strokeWidth={1.5}
        strokeDasharray={reachable ? undefined : '2.2 1.8'}
      />
    </svg>
  );
}

export function RuntimeConnectionChrome({
  theme,
  liveEnabled,
  phase,
  popoverOpen,
  runtimeUrl,
  activeTargetId = null,
  activeTargetLabel = null,
  targets = [],
  supportsPairing = false,
  pairingSchemeHint,
  submittingPair = false,
  isReadOnly = false,
  readOnlyReason = null,
  degradedSources = [],
  errorMessage = null,
  showAuthTokenInput,
  hasAuthToken = false,
  maxWidthPx,
  maxHeightPx,
  popoverAlign = 'left',
  reducedMotion = false,
  className,
  footerSlot,
  onTogglePopover,
  onClosePopover,
  onToggleLive,
  onApplyRuntimeUrl,
  onApplyAuthToken,
  onRetry,
  onSelectTarget,
  onRemoveTarget,
  onPairTarget,
}: RuntimeConnectionChromeProps): ReactElement {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '') || 'rt';
  const popoverId = `runtime-connection-popover-${safeId}`;
  const phaseGradientId = `runtime-phase-grad-${safeId}`;
  const urlInputId = `runtime-url-field-${safeId}`;
  const authInputId = `runtime-auth-field-${safeId}`;
  const pairFormId = `runtime-pair-panel-${safeId}`;
  const pairingUriInputId = `runtime-pair-uri-${safeId}`;
  const pairingAliasInputId = `runtime-pair-alias-${safeId}`;
  const liveLabelId = `runtime-live-label-${safeId}`;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLButtonElement | null>(null);
  const authDraftRevRef = useRef<number>(0);
  const pairDraftRevRef = useRef<number>(0);

  const [urlDraft, setUrlDraft] = useState<string>(runtimeUrl);
  const [authTokenDraft, setAuthTokenDraft] = useState<string>('');
  const [pairFormOpen, setPairFormOpen] = useState<boolean>(false);
  const [pairingUriDraft, setPairingUriDraft] = useState<string>('');
  const [pairingAliasDraft, setPairingAliasDraft] = useState<string>('');

  const clearSensitiveDrafts = () => {
    authDraftRevRef.current += 1;
    pairDraftRevRef.current += 1;
    setAuthTokenDraft('');
    setPairingUriDraft('');
    setPairingAliasDraft('');
    setPairFormOpen(false);
  };

  useEffect(() => {
    setUrlDraft(runtimeUrl);
  }, [runtimeUrl]);

  useEffect(() => {
    if (!popoverOpen || !liveEnabled) {
      authDraftRevRef.current += 1; pairDraftRevRef.current += 1;
      setAuthTokenDraft(''); setPairingUriDraft(''); setPairingAliasDraft(''); setPairFormOpen(false);
    }
  }, [popoverOpen, liveEnabled]);

  useEffect(() => {
    if (!supportsPairing) {
      pairDraftRevRef.current += 1;
      setPairingUriDraft(''); setPairingAliasDraft(''); setPairFormOpen(false);
    }
  }, [supportsPairing]);

  useEffect(() => {
    if (!popoverOpen || typeof document === 'undefined') return;

    const handleDocumentPointerDown = (event: PointerEvent) => {
      const rootEl = rootRef.current;
      const target = /* SAFETY: DOM event target accepted by HTMLDivElement.contains and mock test elements */ event.target as Parameters<HTMLDivElement['contains']>[0] | null;
      if (rootEl && target && rootEl.contains(target)) return;
      authDraftRevRef.current += 1; pairDraftRevRef.current += 1;
      setAuthTokenDraft(''); setPairingUriDraft(''); setPairingAliasDraft(''); setPairFormOpen(false);
      onClosePopover();
    };

    const handleDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      authDraftRevRef.current += 1; pairDraftRevRef.current += 1;
      setAuthTokenDraft(''); setPairingUriDraft(''); setPairingAliasDraft(''); setPairFormOpen(false);
      onClosePopover();
      pillRef.current?.focus();
    };

    document.addEventListener('pointerdown', handleDocumentPointerDown);
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleDocumentPointerDown);
      document.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, [popoverOpen, onClosePopover]);

  const effectivePhase: RuntimeConnectionPhase = liveEnabled ? phase : 'demo';
  const phaseLabel = PHASE_LABELS[effectivePhase];
  const trimmedActiveTargetLabel = activeTargetLabel?.trim() ?? '';
  const showActiveTargetChip = liveEnabled && trimmedActiveTargetLabel.length > 0;
  const trimmedReadOnlyReason = readOnlyReason?.trim() ?? '';
  const showReadOnlyBanner =
    liveEnabled &&
    (Boolean(isReadOnly) || effectivePhase === 'read_only' || trimmedReadOnlyReason.length > 0);

  const cleanedDegradedSources: string[] = [];
  for (const source of degradedSources) {
    const trimmed = source.trim();
    if (trimmed.length > 0) {
      cleanedDegradedSources.push(trimmed);
    }
  }

  const trimmedErrorMessage = errorMessage?.trim() ?? '';
  const showRetryAction = trimmedErrorMessage.length > 0 || effectivePhase === 'unavailable';
  const shouldRenderAuthToken = showAuthTokenInput ?? Boolean(onApplyAuthToken);
  const showPairingSection = liveEnabled && Boolean(supportsPairing);

  const popoverStyle: CSSProperties & Record<`--runtime-popover-${string}`, string | undefined> = {};
  if (typeof maxWidthPx === 'number' && Number.isFinite(maxWidthPx) && maxWidthPx > 0) {
    popoverStyle['--runtime-popover-max-w'] = `${Math.round(maxWidthPx)}px`;
  }
  if (typeof maxHeightPx === 'number' && Number.isFinite(maxHeightPx) && maxHeightPx > 0) {
    popoverStyle['--runtime-popover-max-h'] = `${Math.round(maxHeightPx)}px`;
  }

  const handlePillClick = () => {
    if (popoverOpen) {
      clearSensitiveDrafts();
    }
    onTogglePopover();
  };

  const handleCloseClick = () => {
    clearSensitiveDrafts();
    onClosePopover();
  };

  const handleLiveToggle = () => {
    if (liveEnabled) {
      clearSensitiveDrafts();
    }
    onToggleLive(!liveEnabled);
  };

  const handleRootKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && popoverOpen) {
      event.preventDefault();
      event.stopPropagation();
      clearSensitiveDrafts();
      onClosePopover();
      pillRef.current?.focus();
    }
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (popoverOpen) {
        event.preventDefault();
        event.stopPropagation();
        clearSensitiveDrafts();
        onClosePopover();
        pillRef.current?.focus();
      }
      return;
    }
    event.stopPropagation();
  };

  const submitRuntimeUrl = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      return;
    }
    onApplyRuntimeUrl(trimmed);
  };

  const handleUrlFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event?.preventDefault?.();
    submitRuntimeUrl();
  };

  const handleUrlButtonClick = (event: MouseEvent<HTMLButtonElement>) => {
    event?.preventDefault?.();
    submitRuntimeUrl();
  };

  const invokeWriteOnlySecretCallback = (invoke: () => unknown, wipeDrafts: () => void) => {
    try {
      const pending = invoke();
      if (pending && typeof pending === 'object' && 'then' in pending && typeof pending.then === 'function') {
        void Promise.resolve(pending).catch(() => { wipeDrafts(); });
      }
    } catch {
      // Keep credential/pairing drafts write-only on sync error without logging secrets.
      wipeDrafts();
    }
  };

  const submitAuthToken = () => {
    const trimmed = authTokenDraft.trim();
    if (!trimmed) return;
    const rev = (authDraftRevRef.current += 1);
    setAuthTokenDraft('');
    if (!onApplyAuthToken) return;
    invokeWriteOnlySecretCallback(
      () => onApplyAuthToken(trimmed),
      () => {
        if (authDraftRevRef.current === rev) setAuthTokenDraft('');
      },
    );
  };

  const handleAuthFormSubmit = (event: FormEvent<HTMLFormElement>) => { event?.preventDefault?.(); submitAuthToken(); };
  const handleAuthButtonClick = (event: MouseEvent<HTMLButtonElement>) => { event?.preventDefault?.(); submitAuthToken(); };

  const handleTogglePairForm = () => {
    if (pairFormOpen) {
      pairDraftRevRef.current += 1;
      setPairingUriDraft('');
      setPairingAliasDraft('');
      setPairFormOpen(false);
      return;
    }
    setPairFormOpen(true);
  };

  const submitPairTarget = () => {
    if (submittingPair) return;
    const trimmedUri = pairingUriDraft.trim();
    const trimmedAlias = pairingAliasDraft.trim();
    if (!trimmedUri) return;
    const rev = (pairDraftRevRef.current += 1);
    setPairingUriDraft('');
    setPairingAliasDraft('');
    if (!onPairTarget) return;
    const payload: RuntimePairTargetPayload = { pairingUri: trimmedUri, alias: trimmedAlias || undefined };
    invokeWriteOnlySecretCallback(
      () => onPairTarget(payload),
      () => {
        if (pairDraftRevRef.current === rev) { setPairingUriDraft(''); setPairingAliasDraft(''); }
      },
    );
  };

  const handlePairFormSubmit = (event: FormEvent<HTMLFormElement>) => { event?.preventDefault?.(); submitPairTarget(); };
  const handlePairButtonClick = (event: MouseEvent<HTMLButtonElement>) => { event?.preventDefault?.(); submitPairTarget(); };

  const targetChipElements: ReactElement[] = [];
  for (const item of targets) {
    const isActive = item.id === activeTargetId;
    const kindLabel = !item.reachable ? 'Offline' : item.kind === 'local' ? 'Local' : 'Paired';
    targetChipElements.push(
      <div
        key={item.id}
        className="runtime-chrome__target-item"
        data-kind={item.kind}
        data-reachable={String(item.reachable)}
        data-active={String(isActive)}
      >
        <button
          type="button"
          data-testid={`runtime-target-chip-${item.id}`}
          aria-pressed={isActive}
          disabled={!item.reachable}
          aria-disabled={!item.reachable ? true : undefined}
          data-kind={item.kind}
          data-reachable={String(item.reachable)}
          data-active={String(isActive)}
          className="runtime-chrome__target-chip"
          onClick={() => {
            if (!item.reachable) {
              return;
            }
            onSelectTarget?.(item.id);
          }}
        >
          <TargetStatusGlyph reachable={item.reachable} active={isActive} theme={theme} />
          <span className="runtime-chrome__target-label">{item.label}</span>
          <span className="runtime-chrome__target-kind">{kindLabel}</span>
        </button>
        {item.kind === 'paired' && onRemoveTarget ? (
          <button
            type="button"
            data-testid={`runtime-target-remove-${item.id}`}
            aria-label={`Remove paired target ${item.label}`}
            className="runtime-chrome__target-remove"
            onClick={() => onRemoveTarget(item.id)}
          >
            <CloseGlyph theme={theme} size={11} />
          </button>
        ) : null}
      </div>,
    );
  }

  const degradedSourceElements: ReactElement[] = [];
  for (let i = 0; i < cleanedDegradedSources.length; i += 1) {
    const label = cleanedDegradedSources[i];
    degradedSourceElements.push(
      <li key={`${label}-${i}`} className="runtime-chrome__degraded-chip">
        {label}
      </li>,
    );
  }

  const rootClassName = className ? `runtime-chrome ${className}` : 'runtime-chrome';

  return (
    <div
      ref={rootRef}
      data-testid="runtime-chrome"
      data-theme={theme}
      data-phase={effectivePhase}
      data-live={String(liveEnabled)}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className={rootClassName}
      onKeyDown={handleRootKeyDown}
    >
      <button
        ref={pillRef}
        type="button"
        data-testid="runtime-pill"
        aria-expanded={popoverOpen}
        aria-controls={popoverOpen ? popoverId : undefined}
        data-theme={theme}
        data-phase={effectivePhase}
        data-live={String(liveEnabled)}
        className="runtime-chrome__pill"
        onClick={handlePillClick}
      >
        <ConnectionPhaseGlyph phase={effectivePhase} theme={theme} gradientId={phaseGradientId} />
        <span className="runtime-chrome__pill-status">{phaseLabel}</span>
        {showActiveTargetChip ? (
          <span data-testid="runtime-pill-target" className="runtime-chrome__pill-target">
            {trimmedActiveTargetLabel}
          </span>
        ) : null}
        <ChevronGlyph open={popoverOpen} theme={theme} />
      </button>

      {popoverOpen ? (
        <div
          id={popoverId}
          role="region"
          aria-label="Runtime Connection"
          data-testid="runtime-connection-popover"
          data-theme={theme}
          data-phase={effectivePhase}
          data-live={String(liveEnabled)}
          data-align={popoverAlign}
          style={popoverStyle}
          className="runtime-chrome__popover"
        >
          <div className="runtime-chrome__header">
            <div className="runtime-chrome__header-title-group">
              <span className="runtime-chrome__title">Runtime Connection</span>
              <span
                data-testid="runtime-popover-phase-badge"
                data-phase={effectivePhase}
                className="runtime-chrome__phase-badge"
              >
                {phaseLabel}
              </span>
            </div>
            <button
              type="button"
              data-testid="runtime-popover-close"
              aria-label="Close runtime connection panel"
              className="runtime-chrome__close-btn"
              onClick={handleCloseClick}
            >
              <CloseGlyph theme={theme} size={13} />
            </button>
          </div>

          <div className="runtime-chrome__body">
            <div className="runtime-chrome__switch-row">
              <div className="runtime-chrome__switch-copy">
                <span id={liveLabelId} className="runtime-chrome__switch-label">
                  Live Backend
                </span>
                <span className="runtime-chrome__switch-hint">
                  {liveEnabled ? 'Connected to live runtime' : 'Local Studio showcase'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={liveEnabled}
                aria-labelledby={liveLabelId}
                aria-label="Live Backend"
                data-testid="runtime-live-toggle"
                data-checked={String(liveEnabled)}
                className="runtime-chrome__switch"
                onClick={handleLiveToggle}
              >
                <span className="runtime-chrome__switch-thumb" aria-hidden="true" />
              </button>
            </div>

            {showReadOnlyBanner ? (
              <div
                role="status"
                data-testid="runtime-readonly-banner"
                className="runtime-chrome__banner runtime-chrome__banner--readonly"
              >
                <LockGlyph theme={theme} />
                <div className="runtime-chrome__banner-copy">
                  <span className="runtime-chrome__banner-heading">Read only</span>
                  <p className="runtime-chrome__banner-text">
                    {trimmedReadOnlyReason || DEFAULT_READ_ONLY_REASON}
                  </p>
                </div>
              </div>
            ) : null}

            {cleanedDegradedSources.length > 0 ? (
              <div
                role="status"
                data-testid="runtime-degraded-sources"
                className="runtime-chrome__banner runtime-chrome__banner--degraded"
              >
                <NoticeGlyph theme={theme} tone="warning" />
                <div className="runtime-chrome__banner-copy">
                  <span className="runtime-chrome__banner-heading">Degraded sources</span>
                  <ul className="runtime-chrome__degraded-list">{degradedSourceElements}</ul>
                </div>
              </div>
            ) : null}

            {trimmedErrorMessage.length > 0 ? (
              <div
                role="alert"
                data-testid="runtime-error-banner"
                className="runtime-chrome__banner runtime-chrome__banner--error"
              >
                <NoticeGlyph theme={theme} tone="danger" />
                <div className="runtime-chrome__banner-copy">
                  <span className="runtime-chrome__banner-heading">Connection issue</span>
                  <p className="runtime-chrome__banner-text">{trimmedErrorMessage}</p>
                </div>
              </div>
            ) : null}

            {showRetryAction ? (
              <div className="runtime-chrome__retry-row">
                {trimmedErrorMessage.length === 0 ? (
                  <span className="runtime-chrome__retry-hint">Runtime endpoint unavailable</span>
                ) : null}
                <button
                  type="button"
                  data-testid="runtime-retry-btn"
                  className="runtime-chrome__retry-btn"
                  onClick={() => onRetry?.()}
                >
                  <RetryGlyph theme={theme} />
                  <span>Retry</span>
                </button>
              </div>
            ) : null}

            <form className="runtime-chrome__section" onSubmit={handleUrlFormSubmit}>
              <label htmlFor={urlInputId} className="runtime-chrome__field-label">
                Origin URL
              </label>
              <div className="runtime-chrome__input-row">
                <input
                  id={urlInputId}
                  type="text"
                  inputMode="url"
                  data-testid="runtime-url-input"
                  value={urlDraft}
                  onChange={(event) => setUrlDraft(event.target.value)}
                  onKeyDown={handleInputKeyDown}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="http://127.0.0.1:4174"
                  className="runtime-chrome__input"
                />
                <button
                  type="submit"
                  data-testid="runtime-url-apply"
                  disabled={!urlDraft.trim()}
                  className="runtime-chrome__action-btn"
                  onClick={handleUrlButtonClick}
                >
                  Apply
                </button>
              </div>
            </form>

            {shouldRenderAuthToken ? (
              <form className="runtime-chrome__section" onSubmit={handleAuthFormSubmit}>
                <div className="runtime-chrome__field-header">
                  <label htmlFor={authInputId} className="runtime-chrome__field-label">
                    Session Token
                  </label>
                  {hasAuthToken ? (
                    <span className="runtime-chrome__token-badge">Active</span>
                  ) : null}
                </div>
                <div className="runtime-chrome__input-row">
                  <input
                    id={authInputId}
                    type="password"
                    data-testid="runtime-auth-token-input"
                    value={authTokenDraft}
                    onChange={(event) => {
                      authDraftRevRef.current += 1;
                      setAuthTokenDraft(event.target.value);
                    }}
                    onKeyDown={handleInputKeyDown}
                    autoComplete="new-password"
                    spellCheck={false}
                    placeholder="Paste bearer credential"
                    className="runtime-chrome__input"
                  />
                  <button
                    type="submit"
                    data-testid="runtime-auth-token-apply"
                    disabled={!authTokenDraft.trim()}
                    className="runtime-chrome__action-btn"
                    onClick={handleAuthButtonClick}
                  >
                    Apply
                  </button>
                </div>
              </form>
            ) : null}

            {showPairingSection ? (
              <div
                data-testid="runtime-targets-section"
                className="runtime-chrome__section runtime-chrome__targets-section"
              >
                <div className="runtime-chrome__field-header">
                  <span className="runtime-chrome__field-label">Targets</span>
                  <button
                    type="button"
                    data-testid="runtime-pair-toggle"
                    aria-expanded={pairFormOpen}
                    aria-controls={pairFormOpen ? pairFormId : undefined}
                    data-open={String(pairFormOpen)}
                    className="runtime-chrome__pair-toggle"
                    onClick={handleTogglePairForm}
                  >
                    + Pair
                  </button>
                </div>

                {targetChipElements.length > 0 ? (
                  <div className="runtime-chrome__targets-list">{targetChipElements}</div>
                ) : (
                  <p className="runtime-chrome__empty-hint">No runtime targets configured.</p>
                )}

                {pairFormOpen ? (
                  <form
                    id={pairFormId}
                    data-testid="runtime-pair-form"
                    className="runtime-chrome__pair-form"
                    onSubmit={handlePairFormSubmit}
                  >
                    <label htmlFor={pairingUriInputId} className="runtime-chrome__field-label">
                      Pairing URI
                    </label>
                    <input
                      id={pairingUriInputId}
                      type="password"
                      data-testid="runtime-pairing-uri-input"
                      value={pairingUriDraft}
                      onChange={(event) => {
                        pairDraftRevRef.current += 1;
                        setPairingUriDraft(event.target.value);
                      }}
                      onKeyDown={handleInputKeyDown}
                      autoComplete="new-password"
                      spellCheck={false}
                      placeholder={pairingSchemeHint ?? 'Paste pairing URI'}
                      className="runtime-chrome__input"
                    />
                    <label htmlFor={pairingAliasInputId} className="runtime-chrome__field-label">
                      Alias (optional)
                    </label>
                    <input
                      id={pairingAliasInputId}
                      type="text"
                      data-testid="runtime-pairing-alias-input"
                      value={pairingAliasDraft}
                      onChange={(event) => {
                        pairDraftRevRef.current += 1;
                        setPairingAliasDraft(event.target.value);
                      }}
                      onKeyDown={handleInputKeyDown}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Friendly target label"
                      className="runtime-chrome__input"
                    />
                    <button
                      type="submit"
                      data-testid="runtime-pair-submit"
                      disabled={!pairingUriDraft.trim() || Boolean(submittingPair)}
                      aria-busy={Boolean(submittingPair)}
                      className="runtime-chrome__pair-submit"
                      onClick={handlePairButtonClick}
                    >
                      Pair &amp; Switch
                    </button>
                  </form>
                ) : null}
              </div>
            ) : null}
          </div>

          {footerSlot !== undefined && footerSlot !== null && footerSlot !== false ? (
            <div data-testid="runtime-popover-footer" className="runtime-chrome__footer">
              {footerSlot}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

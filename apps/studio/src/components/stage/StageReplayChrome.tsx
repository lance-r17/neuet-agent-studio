import type { ChangeEvent, ReactElement } from 'react';
import type { ReplayMode, ReplaySpeed, ThemeId } from '../../engine/types';
import { VectorIconSvg } from '../icons/VectorIconSvg';
import '../choreography.css';

export const STAGE_REPLAY_DIMMED_OPACITY = 0.42;

export interface PendingLiveGateNotice {
  runId: string;
  gateId: string;
  label?: string;
}

export interface StageReplayPillProps {
  theme: ThemeId;
  actorLabel: string;
  targetLabel?: string;
  mode?: ReplayMode;
  turnIndex?: number;
  totalTurns?: number;
  speed: ReplaySpeed;
  progress: number;
  paused: boolean;
  sourceElapsedMs?: number | null;
  sourceDurationMs?: number | null;
  unseenLiveEvents?: number;
  pendingLiveGateAlert?: PendingLiveGateNotice | null;
  reducedMotion?: boolean;
  compact?: boolean;
  onSeek: (progress: number) => void;
  onSpeedChange: (speed: ReplaySpeed) => void;
  onModeChange?: (mode: ReplayMode) => void;
  onPrevTurn?: () => void;
  onNextTurn?: () => void;
  onTogglePlayback: () => void;
  onRestart: () => void;
  onReturnToLive: () => void;
  onJumpToLiveGate?: () => void;
}

export interface BackgroundGateChipProps {
  theme: ThemeId;
  squadName: string;
  agentName: string;
  compact?: boolean;
  onJumpToGate: () => void;
}

export interface StageMemoryLensProps {
  theme: ThemeId;
  reducedMotion?: boolean;
  active?: boolean;
}

const REPLAY_SPEED_OPTIONS: readonly ReplaySpeed[] = [0.5, 1, 2, 3, 4];
const REPLAY_MODE_OPTIONS: ReadonlyArray<{ id: ReplayMode; label: string }> = [
  { id: 'flow', label: 'Flow ->' },
  { id: 'single', label: '1-Card' },
  { id: 'loop', label: 'Loop' },
];

function clampUnitProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function formatSourceSeconds(ms: number): string {
  const safeMs = Math.max(0, ms);
  if (safeMs < 60_000) {
    const secs = safeMs / 1000;
    const fixed = secs.toFixed(1);
    return secs < 10 ? `0${fixed}s` : `${fixed}s`;
  }
  const totalSeconds = Math.floor(safeMs / 1000);
  if (totalSeconds >= 3600) {
    const hours = Math.floor(totalSeconds / 3600);
    const remMins = Math.floor((totalSeconds % 3600) / 60);
    return `${hours}h ${String(remMins).padStart(2, '0')}m`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const remSecs = totalSeconds % 60;
  return `${mins}m ${String(remSecs).padStart(2, '0')}s`;
}

export function StageReplayPill({
  theme,
  actorLabel,
  targetLabel,
  mode = 'flow',
  turnIndex = 0,
  totalTurns = 1,
  speed,
  progress,
  paused,
  sourceElapsedMs,
  sourceDurationMs,
  unseenLiveEvents = 0,
  pendingLiveGateAlert,
  reducedMotion = false,
  compact = false,
  onSeek,
  onSpeedChange,
  onModeChange,
  onPrevTurn,
  onNextTurn,
  onTogglePlayback,
  onRestart,
  onReturnToLive,
  onJumpToLiveGate,
}: StageReplayPillProps): ReactElement {
  const clampedProgress = clampUnitProgress(progress);
  const isComplete = clampedProgress >= 1;

  const hasValidSourceDuration =
    typeof sourceDurationMs === 'number' &&
    Number.isFinite(sourceDurationMs) &&
    sourceDurationMs > 0;
  const hasValidSourceElapsed =
    typeof sourceElapsedMs === 'number' &&
    Number.isFinite(sourceElapsedMs) &&
    sourceElapsedMs >= 0;
  const showSourceElapsed = hasValidSourceDuration && hasValidSourceElapsed;

  const safeUnseenEvents =
    typeof unseenLiveEvents === 'number' &&
    Number.isFinite(unseenLiveEvents) &&
    unseenLiveEvents > 0
      ? Math.floor(unseenLiveEvents)
      : 0;

  const handleScrubberChange = (ev: ChangeEvent<HTMLInputElement>) => {
    const parsed = Number.parseFloat(ev.target.value);
    onSeek(clampUnitProgress(parsed));
  };

  const gateNoticeText = pendingLiveGateAlert
    ? `! ${pendingLiveGateAlert.label?.trim() || 'Needs Approval'} · Jump to Live`
    : null;

  return (
    <section
      data-testid="stage-replay-pill"
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-compact={compact ? 'true' : 'false'}
      data-replay-speed={String(speed)}
      data-replay-paused={paused ? 'true' : 'false'}
      data-replay-complete={isComplete ? 'true' : 'false'}
      aria-label="Stage replay controls"
      className="stage-replay-pill"
      onPointerDown={(ev) => ev.stopPropagation()}
      onClick={(ev) => ev.stopPropagation()}
    >
      <div className="stage-replay-pill__capsule">
        <div className="stage-replay-pill__top-row">
          <div className="stage-replay-pill__identity">
            <span data-testid="stage-replay-badge" className="stage-replay-pill__badge">
              {`>> REPLAY ${speed}x`}
            </span>

            <span data-testid="stage-replay-route" className="stage-replay-pill__route">
              <span className="stage-replay-pill__actor">{actorLabel}</span>
              {targetLabel ? (
                <>
                  <VectorIconSvg
                    icon="ui_arrow_right"
                    size={12}
                    theme={theme}
                    className="pointer-events-none"
                  />
                  <span className="stage-replay-pill__target">{targetLabel}</span>
                </>
              ) : null}
            </span>
          </div>

          <div className="stage-replay-pill__telemetry">
            <span data-testid="stage-replay-turn-index" className="stage-replay-pill__turn-idx">
              {`Turn ${Math.min(Math.max(1, turnIndex + 1), Math.max(1, totalTurns))}/${Math.max(1, totalTurns)} ^`}
            </span>

            {showSourceElapsed ? (
              <span data-testid="stage-replay-elapsed" className="stage-replay-pill__elapsed">
                {`${formatSourceSeconds(Math.min(sourceElapsedMs, sourceDurationMs))} / ${formatSourceSeconds(sourceDurationMs)}`}
              </span>
            ) : null}

            {safeUnseenEvents > 0 ? (
              <span data-testid="stage-replay-live-count" className="stage-replay-pill__live-count">
                <span className="stage-replay-pill__live-dot" aria-hidden="true" />
                <span>
                  {`+${safeUnseenEvents} ${safeUnseenEvents === 1 ? 'live update' : 'live updates'}`}
                </span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="stage-replay-pill__controls-row">
          <button
            type="button"
            data-testid="stage-replay-prev-btn"
            aria-label="Previous turn"
            disabled={turnIndex <= 0}
            onClick={onPrevTurn}
            className="stage-replay-pill__btn stage-replay-pill__btn--step"
          >
            <span>|&lt;</span>
          </button>

          <button
            type="button"
            data-testid="stage-replay-toggle"
            aria-label={paused ? 'Play replay' : 'Pause replay'}
            aria-pressed={paused}
            onClick={onTogglePlayback}
            className="stage-replay-pill__btn stage-replay-pill__btn--accent"
          >
            <span>{paused ? 'Play' : 'Pause'}</span>
          </button>

          <button
            type="button"
            data-testid="stage-replay-next-btn"
            aria-label="Next turn"
            disabled={turnIndex >= Math.max(1, totalTurns) - 1}
            onClick={onNextTurn}
            className="stage-replay-pill__btn stage-replay-pill__btn--step"
          >
            <span>&gt;|</span>
          </button>

          {isComplete ? (
            <button
              type="button"
              data-testid="stage-replay-restart"
              onClick={onRestart}
              className="stage-replay-pill__btn"
            >
              <span>Play Again</span>
            </button>
          ) : null}

          {onModeChange ? (
            <div className="stage-replay-pill__modes" role="group" aria-label="Replay mode">
              {REPLAY_MODE_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  data-testid={`stage-replay-mode-${option.id}`}
                  data-active={mode === option.id ? 'true' : 'false'}
                  aria-pressed={mode === option.id}
                  onClick={() => onModeChange(option.id)}
                  className="stage-replay-pill__mode-btn"
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}

          <div className="stage-replay-pill__scrubber-wrap">
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={clampedProgress}
              aria-label="Replay timeline progress"
              data-testid="stage-replay-scrubber"
              onChange={handleScrubberChange}
              className="stage-replay-pill__scrubber"
            />
          </div>

          <div className="stage-replay-pill__speeds" role="group" aria-label="Replay speed">
            {REPLAY_SPEED_OPTIONS.map((optionSpeed) => (
              <button
                key={optionSpeed}
                type="button"
                data-testid={`stage-replay-speed-${optionSpeed}`}
                data-active={speed === optionSpeed ? 'true' : 'false'}
                aria-pressed={speed === optionSpeed}
                onClick={() => onSpeedChange(optionSpeed)}
                className="stage-replay-pill__speed-btn"
              >
                {`${optionSpeed}x`}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="stage-replay-return-live"
            onClick={onReturnToLive}
            className="stage-replay-pill__return-btn"
          >
            <span>Return to Live</span>
          </button>
        </div>
      </div>

      {pendingLiveGateAlert && gateNoticeText ? (
        <button
          type="button"
          data-testid="stage-replay-jump-gate"
          data-run-id={pendingLiveGateAlert.runId}
          data-gate-id={pendingLiveGateAlert.gateId}
          onClick={onJumpToLiveGate ?? onReturnToLive}
          className="stage-replay-interrupt"
        >
          <VectorIconSvg
            icon="ui_alert"
            size={12}
            theme={theme}
            className="pointer-events-none"
          />
          <span>{gateNoticeText}</span>
        </button>
      ) : null}
    </section>
  );
}

export function BackgroundGateChip({
  theme,
  squadName,
  agentName,
  compact = false,
  onJumpToGate,
}: BackgroundGateChipProps): ReactElement {
  return (
    <button
      type="button"
      data-testid="background-gate-chip"
      data-theme={theme}
      data-compact={compact ? 'true' : 'false'}
      onClick={onJumpToGate}
      onPointerDown={(ev) => ev.stopPropagation()}
      className="background-gate-chip"
    >
      <VectorIconSvg icon="ui_alert" size={13} theme={theme} className="pointer-events-none shrink-0" />
      <span className="truncate">
        {`${squadName} Approval Gate waiting (${agentName}) · Jump to Live`}
      </span>
    </button>
  );
}

export function StageMemoryLens({
  theme,
  reducedMotion = false,
  active = true,
}: StageMemoryLensProps): ReactElement | null {
  if (!active) {
    return null;
  }

  return (
    <div
      data-testid="stage-memory-lens"
      data-theme={theme}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      aria-hidden="true"
      className="stage-memory-lens"
    />
  );
}

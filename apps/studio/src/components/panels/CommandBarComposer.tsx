import type { KeyboardEvent, ReactElement, RefObject } from 'react';
import { useEffect, useId, useRef } from 'react';
import { AGENT_ROSTER, createDefaultLoadout } from '../../engine/catalog';
import { ROLES_SPEC } from '../../engine/roles';
import type {
  AgentId,
  AgentLoadout,
  CommandPopoverKind,
  RuntimeReplayDescriptor,
  ScenarioOptionItem,
  ScenarioPresetId,
  ThemeId,
  WorkflowRunStatus,
} from '../../engine/types';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';

const SUBMIT_BUTTON_LABEL: Record<WorkflowRunStatus, string> = {
  idle: 'Run',
  running: 'Running...',
  awaiting_approval: 'Paused',
  completed: 'Run',
};

function isElementMountedAndVisible(el: HTMLElement | null): el is HTMLElement {
  if (!el || !el.isConnected) {
    return false;
  }
  if ('disabled' in el && el.disabled === true) {
    return false;
  }
  if (el.closest('[hidden], [aria-hidden="true"], [data-detent="collapsed"]')) {
    return false;
  }
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    let cur: HTMLElement | null = el;
    while (cur) {
      const style = window.getComputedStyle(cur);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
      cur = cur.parentElement;
    }
  }
  return true;
}

export interface CommandTargetSegmentProps {
  selectedAgentId: AgentId;
  selectedMention: AgentId | 'squad';
  theme: ThemeId;
  compact?: boolean;
  disabled?: boolean;
  showAgentSwitcher?: boolean;
  agentPopoverOpen?: boolean;
  agentPopoverId?: string;
  agentSwitcherRef?: RefObject<HTMLButtonElement | null>;
  onSelectMention: (target: AgentId | 'squad') => void;
  onToggleAgentPopover?: () => void;
}

export function CommandTargetSegment({
  selectedAgentId,
  selectedMention,
  theme,
  compact = false,
  disabled = false,
  showAgentSwitcher = true,
  agentPopoverOpen = false,
  agentPopoverId,
  agentSwitcherRef,
  onSelectMention,
  onToggleAgentPopover,
}: CommandTargetSegmentProps): ReactElement {
  const selectedMeta = AGENT_ROSTER[selectedAgentId] ?? AGENT_ROSTER.ara;
  const isSquadActive = selectedMention === 'squad';
  const isSelectedActive = !isSquadActive;
  const selectedAgentLabel = `@${selectedMeta.name}`;

  return (
    <div
      role="group"
      aria-label="Target Squad or selected Agent"
      data-testid="command-target-group"
      data-compact={String(compact)}
      data-locked={disabled ? 'true' : undefined}
      className="command-target-segment"
    >
      <button
        type="button"
        data-testid="command-target-squad"
        aria-pressed={isSquadActive}
        aria-disabled={disabled ? 'true' : undefined}
        disabled={disabled}
        aria-label="@Squad"
        title="Target @Squad"
        data-active={String(isSquadActive)}
        onClick={() => {
          if (!disabled) onSelectMention('squad');
        }}
        className="command-target-segment__btn command-target-segment__squad"
      >
        <VectorIconSvg
          icon="ui_people"
          size={compact ? 14 : 15}
          theme={theme}
          className="pointer-events-none shrink-0"
        />
        <span>@Squad</span>
      </button>

      <button
        type="button"
        data-testid="command-target-selected"
        aria-pressed={isSelectedActive}
        aria-disabled={disabled ? 'true' : undefined}
        disabled={disabled}
        aria-label={selectedAgentLabel}
        title={`Target ${selectedAgentLabel}`}
        data-active={String(isSelectedActive)}
        onClick={() => {
          if (!disabled) onSelectMention(selectedAgentId);
        }}
        className="command-target-segment__btn command-target-segment__selected"
      >
        <FrontPortraitSvg
          agentId={selectedAgentId}
          size={compact ? 16 : 18}
          theme={theme}
          className="pointer-events-none shrink-0"
        />
        <span className="command-target-segment__label">{selectedAgentLabel}</span>
      </button>

      {showAgentSwitcher ? (
        <button
          ref={agentSwitcherRef}
          type="button"
          data-testid="command-agent-switcher-btn"
          aria-expanded={!disabled && agentPopoverOpen}
          aria-controls={!disabled && agentPopoverOpen ? agentPopoverId : undefined}
          aria-disabled={disabled ? 'true' : undefined}
          disabled={disabled}
          aria-label="Switch active Agent target"
          title="Switch active Agent target"
          data-open={String(!disabled && agentPopoverOpen)}
          onClick={() => {
            if (!disabled) onToggleAgentPopover?.();
          }}
          className="command-target-segment__switcher"
        >
          <VectorIconSvg
            icon={agentPopoverOpen ? 'ui_chevron_up' : 'ui_chevron_down'}
            size={12}
            theme={theme}
            className="pointer-events-none"
          />
        </button>
      ) : null}
    </div>
  );
}

export interface CommandBarComposerProps {
  selectedAgentId: AgentId;
  selectedMention: AgentId | 'squad';
  activeAgentIds: AgentId[];
  agentLoadouts: Record<AgentId, AgentLoadout>;
  promptValue: string;
  runStatus: WorkflowRunStatus;
  popoverKind: CommandPopoverKind;
  scenarios: ScenarioOptionItem[];
  theme: ThemeId;
  compact?: boolean;
  dispatchLocked?: boolean;
  runLocked?: boolean;
  runLockedReason?: string | null;
  liveReplays?: ReadonlyArray<RuntimeReplayDescriptor>;
  liveReplayLoadingId?: string | null;
  onPromptChange: (value: string) => void;
  onSelectMention: (target: AgentId | 'squad') => void;
  onTogglePopover: (kind: Exclude<CommandPopoverKind, null>, forceVal?: boolean) => void;
  onSelectScenario: (scenarioId: ScenarioPresetId) => void;
  onSelectLiveReplay?: (replayId: string) => void;
  onSubmitPrompt: () => void;
}

export function CommandBarComposer({
  selectedAgentId,
  selectedMention,
  activeAgentIds,
  agentLoadouts,
  promptValue,
  runStatus,
  popoverKind,
  scenarios,
  theme,
  compact = false,
  dispatchLocked = false,
  runLocked = false,
  runLockedReason = null,
  liveReplays = [],
  liveReplayLoadingId = null,
  onPromptChange,
  onSelectMention,
  onTogglePopover,
  onSelectScenario,
  onSelectLiveReplay,
  onSubmitPrompt,
}: CommandBarComposerProps): ReactElement {
  const uid = useId();
  const agentPopoverId = `${uid}-agent-popover`;
  const presetsPopoverId = `${uid}-presets-popover`;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const agentSwitcherRef = useRef<HTMLButtonElement | null>(null);
  const presetsBtnRef = useRef<HTMLButtonElement | null>(null);
  const pendingRestoreKindRef = useRef<Exclude<CommandPopoverKind, null> | null>(null);

  const agentPopoverOpen = popoverKind === 'agent';
  const presetsPopoverOpen = popoverKind === 'presets';
  const promptExecutionLocked = dispatchLocked || runLocked;
  const presetsButtonLocked = dispatchLocked && liveReplays.length === 0;

  useEffect(() => {
    if (popoverKind === null) {
      const restoreKind = pendingRestoreKindRef.current;
      pendingRestoreKindRef.current = null;
      if (!restoreKind) {
        return;
      }
      const trigger =
        restoreKind === 'agent' ? agentSwitcherRef.current : presetsBtnRef.current;
      if (isElementMountedAndVisible(trigger)) {
        trigger.focus({ preventScroll: true });
      }
      return;
    }

    const onKeyDown = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== 'Escape') {
        return;
      }
      if (!isElementMountedAndVisible(rootRef.current)) {
        return;
      }
      const activeTrigger =
        popoverKind === 'agent' ? agentSwitcherRef.current : presetsBtnRef.current;
      if (!isElementMountedAndVisible(activeTrigger)) {
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      pendingRestoreKindRef.current = popoverKind;
      onTogglePopover(popoverKind, false);
    };

    const onPointerDown = (ev: PointerEvent) => {
      const rootEl = rootRef.current;
      if (!rootEl) {
        return;
      }
      // SAFETY: DOM PointerEvent.target in pointerdown is a Node when non-null.
      const target = ev.target as Node | null;
      if (target && rootEl.contains(target)) {
        return;
      }
      onTogglePopover(popoverKind, false);
    };

    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [popoverKind, onTogglePopover]);

  const scenarioItems = scenarios.filter((item) => item.kind === 'scenario');
  const replayItems = scenarios.filter((item) => item.kind === 'factory_replay');
  const submitLabel = SUBMIT_BUTTON_LABEL[runStatus];
  const submitIcon =
    runStatus === 'awaiting_approval'
      ? 'proto_hitl'
      : runStatus === 'running'
        ? 'ui_status_active'
        : 'ui_arrow_right';

  const handleInputKeyDown = (ev: KeyboardEvent<HTMLInputElement>) => {
    if (promptExecutionLocked) return;
    if (ev.key === 'Enter') {
      ev.preventDefault();
      onSubmitPrompt();
    }
  };

  return (
    <div
      ref={rootRef}
      data-testid="command-bar-composer"
      data-theme={theme}
      data-run-status={runStatus}
      data-compact={String(compact)}
      data-locked={promptExecutionLocked ? 'true' : undefined}
      className="command-composer relative"
    >
      <CommandTargetSegment
        selectedAgentId={selectedAgentId}
        selectedMention={selectedMention}
        theme={theme}
        compact={compact}
        disabled={promptExecutionLocked}
        showAgentSwitcher
        agentPopoverOpen={agentPopoverOpen}
        agentPopoverId={agentPopoverId}
        agentSwitcherRef={agentSwitcherRef}
        onSelectMention={onSelectMention}
        onToggleAgentPopover={() => onTogglePopover('agent')}
      />

      <input
        type="text"
        data-testid="command-prompt-input"
        value={promptValue}
        disabled={promptExecutionLocked}
        aria-disabled={promptExecutionLocked ? 'true' : undefined}
        title={runLockedReason ?? undefined}
        onChange={(ev) => {
          if (!promptExecutionLocked) onPromptChange(ev.target.value);
        }}
        onKeyDown={handleInputKeyDown}
        placeholder={
          runLocked
            ? runLockedReason?.trim() || 'Read-only live runtime - prompt execution locked'
            : dispatchLocked
              ? compact
                ? 'Read-only view'
                : 'Read-only Thread view - return to live Squad to run'
              : compact
                ? 'Prompt...'
                : 'Dispatch workflow or prompt...'
        }
        aria-label="Workflow command prompt"
        className="command-composer__input"
      />

      <button
        ref={presetsBtnRef}
        type="button"
        data-testid="command-presets-btn"
        aria-expanded={!presetsButtonLocked && presetsPopoverOpen}
        aria-controls={!presetsButtonLocked && presetsPopoverOpen ? presetsPopoverId : undefined}
        aria-disabled={presetsButtonLocked ? 'true' : undefined}
        disabled={presetsButtonLocked}
        aria-label="Toggle scenarios and sprint replays"
        onClick={() => {
          if (!presetsButtonLocked) onTogglePopover('presets');
        }}
        className="command-composer__presets"
      >
        <VectorIconSvg
          icon="ui_sparkle"
          size={13}
          theme={theme}
          className="pointer-events-none command-composer__presets-icon"
        />
        <span>Presets</span>
        <VectorIconSvg
          icon={!presetsButtonLocked && presetsPopoverOpen ? 'ui_chevron_down' : 'ui_chevron_up'}
          size={12}
          theme={theme}
          className="pointer-events-none"
        />
      </button>

      <button
        type="button"
        data-testid="command-submit-btn"
        data-status={runStatus}
        aria-busy={runStatus === 'running'}
        aria-disabled={promptExecutionLocked ? 'true' : undefined}
        disabled={promptExecutionLocked}
        title={runLockedReason ?? undefined}
        onClick={() => {
          if (!promptExecutionLocked) onSubmitPrompt();
        }}
        className="command-composer__submit"
      >
        <VectorIconSvg icon={submitIcon} size={13} theme={theme} className="pointer-events-none" />
        <span>{submitLabel}</span>
      </button>

      {!promptExecutionLocked && agentPopoverOpen ? (
        <div
          id={agentPopoverId}
          data-testid="command-agent-popover"
          role="region"
          aria-label="Active Squad Agents"
          className="command-composer__popover command-composer__popover--agent"
        >
          <div className="command-composer__section">
            <div className="command-composer__section-title">Active Squad Agents</div>

            {activeAgentIds.map((agentId) => {
              const meta = AGENT_ROSTER[agentId];
              const loadout = agentLoadouts[agentId] ?? createDefaultLoadout(agentId);
              const roleSpec = ROLES_SPEC[loadout.role];
              const isSelectedTarget = selectedMention === agentId;
              return (
                <button
                  key={agentId}
                  type="button"
                  data-testid={`mention-option-${agentId}`}
                  data-active={String(isSelectedTarget)}
                  aria-pressed={isSelectedTarget}
                  onClick={() => onSelectMention(agentId)}
                  className="command-composer__option"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <FrontPortraitSvg
                      agentId={agentId}
                      size={22}
                      theme={theme}
                      className="pointer-events-none shrink-0"
                    />
                    <span className="text-xs font-bold truncate">{`@${meta.name}`}</span>
                  </span>
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-semibold shrink-0"
                    style={{ color: 'var(--text-sub)' }}
                  >
                    <VectorIconSvg
                      icon={roleSpec.icon}
                      size={13}
                      theme={theme}
                      className="pointer-events-none"
                    />
                    <span>{roleSpec.name}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {!presetsButtonLocked && presetsPopoverOpen ? (
        <div
          id={presetsPopoverId}
          data-testid="command-presets-popover"
          role="region"
          aria-label="Scenarios and Sprint Replays"
          className="command-composer__popover command-composer__popover--presets"
        >
          {liveReplays.length > 0 ? (
            <div className="command-composer__section">
              <div className="command-composer__section-title">Live Replays</div>
              {liveReplays.map((item) => {
                const isLoading = liveReplayLoadingId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`live-replay-option-${item.id}`}
                    disabled={isLoading}
                    onClick={() => onSelectLiveReplay?.(item.id)}
                    className="command-composer__scenario-option"
                  >
                    <span className="w-full flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold truncate">{item.title}</span>
                      <span
                        className="px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0"
                        style={{
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }}
                      >
                        {isLoading ? 'Loading...' : item.sourceLabel ?? 'Live'}
                      </span>
                    </span>
                    {item.subtitle ? (
                      <span
                        className="text-[10px] leading-snug"
                        style={{ color: 'var(--text-sub)' }}
                      >
                        {item.subtitle}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          {!runLocked && scenarioItems.length > 0 ? (
            <div className="command-composer__section">
              <div className="command-composer__section-title">Scenarios</div>
              {scenarioItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`scenario-option-${item.id}`}
                  onClick={() => onSelectScenario(item.id)}
                  className="command-composer__scenario-option"
                >
                  <span className="w-full flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold truncate">{item.label}</span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0"
                      style={{
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }}
                    >
                      {item.badge}
                    </span>
                  </span>
                  <span
                    className="text-[10px] leading-snug"
                    style={{ color: 'var(--text-sub)' }}
                  >
                    {item.description}
                  </span>
                </button>
              ))}
            </div>
          ) : null}

          {!runLocked && replayItems.length > 0 ? (
            <div className="command-composer__section">
              <div className="command-composer__section-title">Factory Sprint Replays</div>
              {replayItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`scenario-option-${item.id}`}
                  onClick={() => onSelectScenario(item.id)}
                  className="command-composer__scenario-option"
                >
                  <span className="w-full flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold truncate">{item.label}</span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0"
                      style={{
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }}
                    >
                      {item.badge}
                    </span>
                  </span>
                  <span
                    className="text-[10px] leading-snug"
                    style={{ color: 'var(--text-sub)' }}
                  >
                    {item.description}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

import type { KeyboardEvent, ReactElement } from 'react';
import { AGENT_ROSTER, createDefaultLoadout } from '../../engine/catalog';
import { ROLES_SPEC } from '../../engine/roles';
import type {
  AgentId,
  AgentLoadout,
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

export interface CommandBarComposerProps {
  selectedMention: AgentId | 'squad';
  activeAgentIds: AgentId[];
  agentLoadouts: Record<AgentId, AgentLoadout>;
  promptValue: string;
  runStatus: WorkflowRunStatus;
  popoverOpen: boolean;
  scenarios: ScenarioOptionItem[];
  theme: ThemeId;
  compact?: boolean;
  onPromptChange: (value: string) => void;
  onSelectMention: (target: AgentId | 'squad') => void;
  onTogglePopover: () => void;
  onSelectScenario: (scenarioId: ScenarioPresetId) => void;
  onSubmitPrompt: () => void;
}

export function CommandBarComposer({
  selectedMention,
  activeAgentIds,
  agentLoadouts,
  promptValue,
  runStatus,
  popoverOpen,
  scenarios,
  theme,
  compact = false,
  onPromptChange,
  onSelectMention,
  onTogglePopover,
  onSelectScenario,
  onSubmitPrompt,
}: CommandBarComposerProps): ReactElement {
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
    if (ev.key === 'Enter') {
      ev.preventDefault();
      onSubmitPrompt();
    }
  };

  return (
    <div
      data-testid="command-bar-composer"
      data-theme={theme}
      data-run-status={runStatus}
      data-compact={String(compact)}
      className="command-composer relative"
    >
      <button
        type="button"
        data-testid="command-mention-btn"
        aria-expanded={popoverOpen}
        aria-label="Choose target Agent or Squad"
        onClick={onTogglePopover}
        className="command-composer__mention"
      >
        {selectedMention === 'squad' ? (
          <>
            <VectorIconSvg
              icon="ui_people"
              size={16}
              theme={theme}
              className="pointer-events-none"
            />
            <span>@Squad</span>
          </>
        ) : (
          <>
            <FrontPortraitSvg
              agentId={selectedMention}
              size={20}
              theme={theme}
              className="pointer-events-none"
            />
            <span>{`@${AGENT_ROSTER[selectedMention].name}`}</span>
          </>
        )}
      </button>

      <input
        type="text"
        data-testid="command-prompt-input"
        value={promptValue}
        onChange={(ev) => onPromptChange(ev.target.value)}
        onKeyDown={handleInputKeyDown}
        placeholder={
          compact
            ? 'Dispatch workflow or sprint...'
            : 'Dispatch a workflow or choose a sprint replay...'
        }
        aria-label="Workflow command prompt"
        className="command-composer__input"
      />

      <button
        type="button"
        data-testid="command-presets-btn"
        aria-expanded={popoverOpen}
        aria-label="Toggle scenarios and sprint replays"
        onClick={onTogglePopover}
        className="command-composer__presets"
      >
        <VectorIconSvg icon="ui_sparkle" size={13} theme={theme} className="pointer-events-none" />
        {!compact ? <span>Presets</span> : null}
        <VectorIconSvg
          icon={popoverOpen ? 'ui_chevron_down' : 'ui_chevron_up'}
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
        onClick={onSubmitPrompt}
        className="command-composer__submit"
      >
        <VectorIconSvg icon={submitIcon} size={13} theme={theme} className="pointer-events-none" />
        <span>{submitLabel}</span>
      </button>

      {popoverOpen ? (
        <div
          data-testid="command-mention-popover"
          role="region"
          aria-label="Target, Scenarios, and Factory Sprint Replays"
          className="command-composer__popover"
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 8px)',
            left: 0,
            width: '288px',
            maxWidth: '100%',
            maxHeight: '300px',
            overflowY: 'auto',
          }}
        >
          <div className="command-composer__section">
            <div className="command-composer__section-title">Target</div>

            <button
              type="button"
              data-testid="mention-option-squad"
              data-active={String(selectedMention === 'squad')}
              onClick={() => onSelectMention('squad')}
              className="command-composer__option"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <VectorIconSvg
                  icon="ui_people"
                  size={18}
                  theme={theme}
                  className="pointer-events-none"
                />
                <span className="text-xs font-bold">@Squad</span>
              </span>
              <span
                className="text-[10px] font-semibold shrink-0"
                style={{ color: 'var(--text-sub)' }}
              >
                {`Active Squad (${activeAgentIds.length})`}
              </span>
            </button>

            {activeAgentIds.map((agentId) => {
              const meta = AGENT_ROSTER[agentId];
              const loadout = agentLoadouts[agentId] ?? createDefaultLoadout(agentId);
              const roleSpec = ROLES_SPEC[loadout.role];
              return (
                <button
                  key={agentId}
                  type="button"
                  data-testid={`mention-option-${agentId}`}
                  data-active={String(selectedMention === agentId)}
                  onClick={() => onSelectMention(agentId)}
                  className="command-composer__option"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <FrontPortraitSvg
                      agentId={agentId}
                      size={22}
                      theme={theme}
                      className="pointer-events-none"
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

          {scenarioItems.length > 0 ? (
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

          {replayItems.length > 0 ? (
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

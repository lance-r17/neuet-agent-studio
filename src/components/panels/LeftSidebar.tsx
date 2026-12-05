import React from 'react';
import { TEAMS } from '../../engine/catalog';
import {
  selectIsDisplayedViewLocked,
  useWorkspaceActions,
  useWorkspaceSelector,
} from '../../store/workspaceStore';
import { VectorIconSvg } from '../icons/VectorIconSvg';

export const SquadPanelContent: React.FC<{
  onOpenBuildMode?: () => void;
  onAfterSelectTeam?: () => void;
}> = ({ onOpenBuildMode, onAfterSelectTeam }) => {
  const liveTeamId = useWorkspaceSelector((s) => s.teamId);
  const displayedSquadId = useWorkspaceSelector((s) => s.displayedSquadId);
  const pendingSquadSwitchId = useWorkspaceSelector((s) => s.pendingSquadSwitchId);
  const pendingApprovalGate = useWorkspaceSelector((s) => s.pendingApprovalGate);
  const workflowRunStatus = useWorkspaceSelector((s) => s.workflowRunStatus);
  const isReplaying = useWorkspaceSelector((s) => s.replaySession !== null);
  const liveMovementActive = useWorkspaceSelector(
    (s) =>
      s.workflowRunStatus !== 'completed' &&
      (s.activeDossierRelay !== null ||
        Object.values(s.agents).some((agent) => agent.path.length > 0)),
  );
  const isViewLocked = useWorkspaceSelector(selectIsDisplayedViewLocked);
  const workspaceActions = useWorkspaceActions();
  const teamIdx = Math.max(
    0,
    TEAMS.findIndex((t) => t.id === displayedSquadId),
  );
  const pendingTargetTeam = pendingSquadSwitchId
    ? TEAMS.find((t) => t.id === pendingSquadSwitchId) ?? null
    : null;
  const liveTeam = TEAMS.find((t) => t.id === liveTeamId) ?? TEAMS[0];
  const liveWorkActive =
    workflowRunStatus === 'running' ||
    workflowRunStatus === 'awaiting_approval' ||
    liveMovementActive;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-1 gap-2">
        <button
          type="button"
          disabled={isViewLocked}
          onClick={() => workspaceActions.handlePropClick('coffee_cart')}
          className={`ui-card p-3 flex items-center gap-3 text-left ${
            isViewLocked ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer hover:scale-[1.01]'
          }`}
        >
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'rgba(180, 130, 90, 0.16)' }}
          >
            <VectorIconSvg icon="room_lounge" size={18} className="pointer-events-none" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold">Lounge</div>
            <div className="text-[11px] truncate" style={{ color: 'var(--text-sub)' }}>
              {`${TEAMS.length} active Squads · Brew espresso`}
            </div>
          </div>
        </button>

        <button
          type="button"
          disabled={isViewLocked}
          onClick={() => workspaceActions.handlePropClick('whiteboard')}
          className={`ui-card p-3 flex items-center gap-3 text-left ${
            isViewLocked ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer hover:scale-[1.01]'
          }`}
        >
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'rgba(239, 68, 68, 0.14)' }}
          >
            <VectorIconSvg icon="ui_clock" size={18} className="pointer-events-none" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold">Schedule room</div>
            <div className="text-[11px] truncate" style={{ color: 'var(--text-sub)' }}>
              5 running · Cycle pitch slides
            </div>
          </div>
        </button>
      </div>

      <div
        className="flex items-center justify-between px-1 mt-1 text-[10px] font-bold tracking-wider uppercase"
        style={{ color: 'var(--text-sub)' }}
      >
        <span>ROOM LIST</span>
        <span id="teamIndexLabel">
          {teamIdx + 1} / {TEAMS.length}
        </span>
      </div>

      <button
        type="button"
        disabled={isViewLocked}
        aria-disabled={isViewLocked ? true : undefined}
        title={isViewLocked ? 'Floorplan locked on bound Thread view' : 'Add or snap Room Module'}
        onClick={() => {
          if (isViewLocked) return;
          if (onOpenBuildMode) {
            onOpenBuildMode();
          } else {
            workspaceActions.toggleSpliceMode(true);
          }
        }}
        className={`w-full py-2 rounded-xl text-xs font-semibold border border-dashed transition ${
          isViewLocked ? 'opacity-50 cursor-not-allowed' : 'hover:opacity-85'
        }`}
        style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
      >
        {isViewLocked ? 'Build Locked on Bound Thread' : '+ Add / Snap Room Module'}
      </button>

      {pendingTargetTeam ? (
        <div
          data-testid="squad-switch-confirmation"
          role="region"
          aria-label="Confirm Squad View Switch"
          className="squad-switch-confirmation"
        >
          <div className="text-[11px] font-bold">
            {isReplaying
              ? 'Exit active replay and switch Squad?'
              : 'Switch Squad? Live work will continue.'}
          </div>
          <p className="m-0 text-[10.5px] leading-snug" style={{ color: 'var(--text-sub)' }}>
            {liveWorkActive
              ? `Live work continues in background on ${liveTeam.name} while viewing ${pendingTargetTeam.name}.`
              : `Confirming exits active playback on stage and switches to ${pendingTargetTeam.name}.`}
            {pendingApprovalGate
              ? ` Approval Gate waiting on ${liveTeam.name} will remain active.`
              : ''}
          </p>
          <div className="flex items-center gap-1.5 justify-end">
            <button
              type="button"
              data-testid="squad-switch-cancel-btn"
              onClick={() => workspaceActions.cancelSquadSwitch()}
              className="px-2.5 py-1 rounded-lg text-[10.5px] font-semibold border"
              style={{ borderColor: 'var(--border-col)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="squad-switch-confirm-btn"
              onClick={() => {
                workspaceActions.confirmSquadSwitch();
                onAfterSelectTeam?.();
              }}
              className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold text-white"
              style={{ background: 'var(--accent)' }}
            >
              Confirm
            </button>
          </div>
        </div>
      ) : null}

      <div id="teamRoomsList" className="flex flex-col gap-2">
        {TEAMS.map((t) => {
          const active = displayedSquadId === t.id;
          const isBackgroundLive = liveWorkActive && t.id === liveTeamId && liveTeamId !== displayedSquadId;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`squad-card-${t.id}`}
              onClick={() => {
                const opensConfirm =
                  t.id !== displayedSquadId &&
                  (isReplaying || (liveWorkActive && t.id !== liveTeamId));
                workspaceActions.selectSidebarTeam(t.id);
                if (!opensConfirm) {
                  onAfterSelectTeam?.();
                }
              }}
              className="ui-card p-3 cursor-pointer flex items-center justify-between relative hover:scale-[1.01] text-left"
              style={active ? { outline: '2px solid var(--accent)' } : undefined}
            >
              {t.dot ? (
                <span className="w-2 h-2 rounded-full bg-rose-500 absolute top-2 left-2" />
              ) : null}
              <div className="flex items-center gap-2.5 min-w-0">
                <VectorIconSvg icon={t.icon} size={18} className="pointer-events-none" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{t.name}</div>
                  <div className="text-[10px]" style={{ color: 'var(--text-sub)' }}>
                    {t.sub}
                  </div>
                </div>
              </div>
              {isBackgroundLive ? (
                <span
                  data-testid={`squad-live-badge-${t.id}`}
                  className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold shrink-0"
                  style={{
                    background: 'rgba(16, 185, 129, 0.16)',
                    color: '#059669',
                  }}
                >
                  LIVE
                </span>
              ) : (
                <span className="text-xs opacity-45">⋮</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

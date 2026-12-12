import { type FormEvent, type ReactElement, useEffect, useState } from 'react';
import { ROLES_SPEC } from '../../engine/roles';
import type { ApprovalGateKind, PendingApprovalGate, ThemeId } from '../../engine/types';
import { FrontPortraitSvg } from '../icons/FrontPortraitSvg';
import { VectorIconSvg } from '../icons/VectorIconSvg';

const GATE_KIND_LABEL: Record<ApprovalGateKind, string> = {
  pre_publish: 'Pre-Publish',
  spec_signoff: 'Spec Sign-Off',
  merge_signoff: 'Merge Sign-Off',
};

export interface ApprovalGateOverlayCardProps {
  gate: PendingApprovalGate;
  agentName: string;
  left: number;
  top: number;
  width?: number;
  theme: ThemeId;
  reviseOpen?: boolean;
  mutationsDisabled?: boolean;
  mutationsDisabledReason?: string | null;
  conflictNotice?: { message: string; recoveryHint?: string } | null;
  onRefreshConflict?: () => void;
  preserveDraftOnSubmit?: boolean;
  onReviewDraft: () => void;
  onApprove: () => void;
  onRequestRevisions: (feedback: string) => void;
}

export function ApprovalGateOverlayCard({
  gate,
  agentName,
  left,
  top,
  width = 268,
  theme,
  reviseOpen,
  mutationsDisabled = false,
  mutationsDisabledReason = null,
  conflictNotice = null,
  onRefreshConflict,
  preserveDraftOnSubmit = false,
  onReviewDraft,
  onApprove,
  onRequestRevisions,
}: ApprovalGateOverlayCardProps): ReactElement {
  const [isReviseOpen, setIsReviseOpen] = useState<boolean>(Boolean(reviseOpen));
  const [feedback, setFeedback] = useState<string>('');

  useEffect(() => {
    setFeedback('');
    setIsReviseOpen(Boolean(reviseOpen));
  }, [gate.gateId, gate.version, gate.revisionCount, reviseOpen]);

  const roleSpec = ROLES_SPEC[gate.role];
  const gateKindLabel = GATE_KIND_LABEL[gate.gateKind];

  const handleReviseSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (mutationsDisabled) return;
    const trimmed = feedback.trim();
    onRequestRevisions(trimmed || 'Refine draft details');
    if (!preserveDraftOnSubmit) {
      setFeedback('');
      if (reviseOpen === undefined) {
        setIsReviseOpen(false);
      }
    }
  };

  return (
    <section
      data-testid="approval-gate-card"
      data-gate-id={gate.gateId}
      data-agent-id={gate.agentId}
      data-gate-kind={gate.gateKind}
      data-theme={theme}
      aria-label={`Approval Gate for ${agentName}`}
      onPointerDown={(ev) => ev.stopPropagation()}
      onClick={(ev) => ev.stopPropagation()}
      className="approval-gate-card pointer-events-auto"
      style={{
        position: 'absolute',
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
      }}
    >
      <div className="approval-gate-card__header">
        <span className="approval-gate-card__status-pill">
          <VectorIconSvg
            icon="proto_hitl"
            size={13}
            theme={theme}
            className="pointer-events-none"
          />
          <span>NEEDS YOU</span>
        </span>

        <span className="approval-gate-card__meta-badges">
          <span className="approval-gate-card__kind-pill">{gateKindLabel}</span>
          {gate.qaVerified ? (
            <span data-testid="approval-gate-qa-badge" className="approval-gate-card__qa-pill">
              <VectorIconSvg
                icon="ui_check"
                size={11}
                theme={theme}
                className="pointer-events-none"
              />
              <span>QA PASS</span>
            </span>
          ) : null}
          {gate.revisionCount && gate.revisionCount > 0 ? (
            <span className="approval-gate-card__kind-pill">{`Rev #${gate.revisionCount}`}</span>
          ) : null}
        </span>
      </div>

      <div className="approval-gate-card__agent-row">
        <FrontPortraitSvg
          agentId={gate.agentId}
          size={32}
          theme={theme}
          className="pointer-events-none"
        />
        <div className="approval-gate-card__agent-meta">
          <div className="approval-gate-card__title">{gate.title}</div>
          <div className="approval-gate-card__sub">
            <VectorIconSvg
              icon={roleSpec.icon}
              size={12}
              theme={theme}
              className="pointer-events-none"
            />
            <span className="truncate">{`${agentName} | ${roleSpec.name}`}</span>
          </div>
        </div>
      </div>

      <p className="approval-gate-card__summary">{gate.summary}</p>

      {mutationsDisabled && mutationsDisabledReason ? (
        <div
          data-testid="approval-gate-readonly-notice"
          className="px-2 py-1 rounded-lg border text-[10px] font-semibold leading-snug mb-1"
          style={{
            borderColor: 'rgba(217, 119, 6, 0.45)',
            background: 'rgba(245, 158, 11, 0.14)',
            color: theme === 'cyber' ? '#fcd34d' : '#92400e',
          }}
        >
          {mutationsDisabledReason}
        </div>
      ) : null}

      {conflictNotice ? (
        <div
          data-testid="approval-gate-conflict-notice"
          role="alert"
          className="px-2 py-1.5 rounded-lg border text-[10px] leading-snug mb-1 flex flex-col gap-1"
          style={{
            borderColor: 'rgba(225, 29, 72, 0.45)',
            background: 'rgba(225, 29, 72, 0.12)',
            color: theme === 'cyber' ? '#fda4af' : '#9f1239',
          }}
        >
          <div className="font-bold">{conflictNotice.message}</div>
          {conflictNotice.recoveryHint ? <div>{conflictNotice.recoveryHint}</div> : null}
          {onRefreshConflict ? (
            <button
              type="button"
              data-testid="approval-gate-refresh-btn"
              onClick={onRefreshConflict}
              className="self-start px-2 py-0.5 rounded border text-[9.5px] font-extrabold cursor-pointer"
              style={{ borderColor: 'currentColor' }}
            >
              Inspect Authoritative State
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="approval-gate-card__actions">
        <button
          type="button"
          data-testid="approval-gate-review-btn"
          onClick={onReviewDraft}
          className="approval-gate-card__btn"
        >
          <span>Review Draft</span>
        </button>

        <button
          type="button"
          data-testid="approval-gate-approve-btn"
          disabled={mutationsDisabled}
          aria-disabled={mutationsDisabled ? 'true' : undefined}
          title={mutationsDisabled ? (mutationsDisabledReason ?? undefined) : undefined}
          onClick={() => {
            if (!mutationsDisabled) onApprove();
          }}
          className="approval-gate-card__btn approval-gate-card__btn--approve"
          style={mutationsDisabled ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
        >
          <VectorIconSvg icon="ui_check" size={12} theme={theme} className="pointer-events-none" />
          <span>Approve &amp; Publish</span>
        </button>
      </div>

      <button
        type="button"
        data-testid="approval-gate-revise-toggle"
        disabled={mutationsDisabled}
        aria-disabled={mutationsDisabled ? 'true' : undefined}
        aria-expanded={!mutationsDisabled && isReviseOpen}
        title={mutationsDisabled ? (mutationsDisabledReason ?? undefined) : undefined}
        onClick={() => {
          if (!mutationsDisabled) setIsReviseOpen((prev) => !prev);
        }}
        className="approval-gate-card__revise-toggle"
        style={mutationsDisabled ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
      >
        <span>Request Revisions</span>
        <VectorIconSvg
          icon={!mutationsDisabled && isReviseOpen ? 'ui_chevron_up' : 'ui_chevron_down'}
          size={12}
          theme={theme}
          className="pointer-events-none"
        />
      </button>

      {!mutationsDisabled && isReviseOpen ? (
        <form onSubmit={handleReviseSubmit} className="approval-gate-card__revise-form">
          <input
            type="text"
            data-testid="approval-gate-revise-input"
            value={feedback}
            onChange={(ev) => setFeedback(ev.target.value)}
            placeholder="Add revision notes..."
            aria-label="Revision notes"
            className="approval-gate-card__input"
          />
          <button
            type="submit"
            data-testid="approval-gate-revise-submit"
            className="approval-gate-card__revise-submit"
          >
            Send
          </button>
        </form>
      ) : null}
    </section>
  );
}

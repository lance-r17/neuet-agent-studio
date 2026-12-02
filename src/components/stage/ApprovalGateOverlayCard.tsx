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
  onReviewDraft,
  onApprove,
  onRequestRevisions,
}: ApprovalGateOverlayCardProps): ReactElement {
  const [isReviseOpen, setIsReviseOpen] = useState<boolean>(Boolean(reviseOpen));
  const [feedback, setFeedback] = useState<string>('');

  useEffect(() => {
    setFeedback('');
    setIsReviseOpen(Boolean(reviseOpen));
  }, [gate.gateId, reviseOpen]);

  const roleSpec = ROLES_SPEC[gate.role];
  const gateKindLabel = GATE_KIND_LABEL[gate.gateKind];

  const handleReviseSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const trimmed = feedback.trim();
    onRequestRevisions(trimmed || 'Refine draft details');
    setFeedback('');
    if (reviseOpen === undefined) {
      setIsReviseOpen(false);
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
          onClick={onApprove}
          className="approval-gate-card__btn approval-gate-card__btn--approve"
        >
          <VectorIconSvg icon="ui_check" size={12} theme={theme} className="pointer-events-none" />
          <span>Approve &amp; Publish</span>
        </button>
      </div>

      <button
        type="button"
        data-testid="approval-gate-revise-toggle"
        aria-expanded={isReviseOpen}
        onClick={() => setIsReviseOpen((prev) => !prev)}
        className="approval-gate-card__revise-toggle"
      >
        <span>Request Revisions</span>
        <VectorIconSvg
          icon={isReviseOpen ? 'ui_chevron_up' : 'ui_chevron_down'}
          size={12}
          theme={theme}
          className="pointer-events-none"
        />
      </button>

      {isReviseOpen ? (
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

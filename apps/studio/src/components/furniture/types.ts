import React from 'react';
import type { PropKey } from '../../engine/types';

export interface DepthItem {
  key: string;
  depth: number;
  node: React.ReactNode;
}

export type PropActivationEvent = Pick<React.SyntheticEvent, 'stopPropagation'> & {
  clientX?: number;
  clientY?: number;
};

export type PropClickCallback = (
  propKey: PropKey,
  ev: PropActivationEvent,
  ru?: number | null,
  rv?: number | null,
  subKey?: string,
) => void;

export type HoverTipCallback = (text: string, ev: React.MouseEvent) => void;

export interface PropEventHandlers {
  'data-testid'?: string;
  'aria-label'?: string;
  onClick?: (ev: PropActivationEvent) => void;
  onMouseEnter?: (ev: React.MouseEvent) => void;
  onMouseLeave?: () => void;
}

export function bindPropEvents(
  propKey: PropKey,
  tip: string,
  rU: number | null,
  rV: number | null,
  subKey?: string,
  onPropClick?: PropClickCallback,
  onHoverTip?: HoverTipCallback,
  onHideTip?: () => void,
): PropEventHandlers {
  if (!onPropClick) return {};
  return {
    'data-testid': `stage-prop-${propKey}`,
    'aria-label': tip,
    onClick: (ev: PropActivationEvent) => onPropClick(propKey, ev, rU, rV, subKey),
    onMouseEnter: (ev: React.MouseEvent) => onHoverTip?.(tip, ev),
    onMouseLeave: onHideTip,
  };
}

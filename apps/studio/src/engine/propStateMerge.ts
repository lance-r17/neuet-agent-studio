import type { PropInteractionState } from './types';

function copyChangedPropField<K extends keyof PropInteractionState>(
  target: PropInteractionState,
  source: PropInteractionState,
  baseline: PropInteractionState,
  key: K,
): void {
  if (source[key] !== baseline[key]) {
    target[key] = source[key];
  }
}

/**
 * Copies every `PropInteractionState` field where `source[key] !== baseline[key]` onto `target`
 * while preserving strict compile-time key/value correlation without `as unknown` casts.
 */
export function mergeChangedPropStateMut(
  target: PropInteractionState,
  source: PropInteractionState,
  baseline: PropInteractionState,
): void {
  copyChangedPropField(target, source, baseline, 'cmdScreenSlide');
  copyChangedPropField(target, source, baseline, 'whiteboardSlide');
  copyChangedPropField(target, source, baseline, 'coffeeSteaming');
  copyChangedPropField(target, source, baseline, 'arcadeScreen');
  copyChangedPropField(target, source, baseline, 'lampOn');
  copyChangedPropField(target, source, baseline, 'boxesUnpacked');
  copyChangedPropField(target, source, baseline, 'plantBloomed');
  copyChangedPropField(target, source, baseline, 'sofaPillowAlt');
  copyChangedPropField(target, source, baseline, 'execApprovedSeal');
  copyChangedPropField(target, source, baseline, 'holoTableMode');
  copyChangedPropField(target, source, baseline, 'holoProjectorMode');
}

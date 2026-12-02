import { AGENT_ORDER } from './catalog';
import type {
  AgentId,
  EditableLoadoutSlotId,
  HarnessInspectorParam,
  MobileTabId,
  SheetDetent,
  ThemeId,
} from './types';

type HarnessPresetId = 'lshape' | 'quad' | 'tshape' | 'mega';
export type LabelsMode = 'selected' | 'all';

/**
 * Validated URL query parameters for deterministic browser testing and visual snapshots.
 *
 * Note: When `freeze` (`?freeze=1`) is active, infinite CSS animations and sheet transitions
 * are disabled via `body[data-freeze="true"]`, and auto-expiring toast / floating-FX timers
 * are suppressed so triggered notifications stay stable until the next action.
 */
export interface HarnessParams {
  freeze?: boolean;
  clock?: string;
  theme?: ThemeId;
  preset?: HarnessPresetId;
  agent?: AgentId;
  splice?: boolean;
  tab?: MobileTabId;
  detent?: SheetDetent;
  labels?: LabelsMode;
  inspector?: HarnessInspectorParam;
  slot?: EditableLoadoutSlotId;
  debugViewport?: boolean;
}

const VALID_THEMES: ReadonlySet<ThemeId> = new Set(['daylight', 'cyber', 'watercolor']);
const VALID_PRESETS: ReadonlySet<HarnessPresetId> = new Set(['lshape', 'quad', 'tshape', 'mega']);
const VALID_AGENTS: ReadonlySet<AgentId> = new Set(AGENT_ORDER);
const VALID_TABS: ReadonlySet<MobileTabId> = new Set(['squads', 'build', 'stage', 'agent', 'dex']);
const VALID_DETENTS: ReadonlySet<SheetDetent> = new Set(['collapsed', 'peek', 'half', 'full']);
const VALID_LABELS: ReadonlySet<LabelsMode> = new Set(['selected', 'all']);
const VALID_INSPECTOR: ReadonlySet<HarnessInspectorParam> = new Set(['open', 'collapsed']);
const VALID_SLOTS: ReadonlySet<EditableLoadoutSlotId> = new Set(['mcp', 'protocol']);
const CLOCK_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function parseBooleanFlag(raw: string | null): boolean | undefined {
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return undefined;
}

/**
 * Pure parser for the 12 deterministic URL harness query parameters:
 * `freeze`, `clock`, `theme`, `preset`, `agent`, `splice`, `tab`, `detent`, `labels`, `inspector`,
 * `slot`, and `debugViewport`.
 *
 * Invalid or unrecognized parameter values are ignored cleanly without throwing.
 * When `freeze=1` is parsed, `body[data-freeze="true"]` disables CSS animations/transitions
 * and `createWorkspaceStore` suppresses toast and floating-FX auto-expiry timers.
 */
export function parseHarnessParams(search: string): HarnessParams {
  const result: HarnessParams = {};
  if (!search || typeof search !== 'string') {
    return result;
  }

  let params: URLSearchParams;
  try {
    const trimmed = search.startsWith('?') ? search.slice(1) : search;
    params = new URLSearchParams(trimmed);
  } catch {
    return result;
  }

  const freeze = parseBooleanFlag(params.get('freeze'));
  if (freeze !== undefined) {
    result.freeze = freeze;
  }

  const rawClock = params.get('clock')?.trim() ?? null;
  if (rawClock && CLOCK_RE.test(rawClock)) {
    result.clock = rawClock;
  }

  const rawTheme = params.get('theme')?.trim() as ThemeId | undefined;
  if (rawTheme && VALID_THEMES.has(rawTheme)) {
    result.theme = rawTheme;
  }

  const rawPreset = params.get('preset')?.trim() as HarnessPresetId | undefined;
  if (rawPreset && VALID_PRESETS.has(rawPreset)) {
    result.preset = rawPreset;
  }

  const rawAgent = params.get('agent')?.trim() as AgentId | undefined;
  if (rawAgent && VALID_AGENTS.has(rawAgent)) {
    result.agent = rawAgent;
  }

  const splice = parseBooleanFlag(params.get('splice'));
  if (splice !== undefined) {
    result.splice = splice;
  }

  const rawTab = params.get('tab')?.trim() as MobileTabId | undefined;
  if (rawTab && VALID_TABS.has(rawTab)) {
    result.tab = rawTab;
  }

  const rawDetent = params.get('detent')?.trim() as SheetDetent | undefined;
  if (rawDetent && VALID_DETENTS.has(rawDetent)) {
    result.detent = rawDetent;
  }

  const rawLabels = params.get('labels')?.trim() as LabelsMode | undefined;
  if (rawLabels && VALID_LABELS.has(rawLabels)) {
    result.labels = rawLabels;
  }

  const rawInspector = params.get('inspector')?.trim() as HarnessInspectorParam | undefined;
  if (rawInspector && VALID_INSPECTOR.has(rawInspector)) {
    result.inspector = rawInspector;
  }

  const rawSlot = params.get('slot')?.trim() as EditableLoadoutSlotId | undefined;
  if (rawSlot && VALID_SLOTS.has(rawSlot)) {
    result.slot = rawSlot;
  }

  const debugViewport = parseBooleanFlag(params.get('debugViewport'));
  if (debugViewport !== undefined) {
    result.debugViewport = debugViewport;
  }

  return result;
}

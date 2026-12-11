export const REAL_EPOCH_FLOOR_MS = 946_684_800_000;

const MAX_VALID_DATE_MS = 8_640_000_000_000_000;

const UTC_MONTH_ABBR: readonly string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function pad2(value: number): string {
  return String(Math.floor(value)).padStart(2, '0');
}

function toSafeUtcDate(tsMs: number): Date | null {
  if (!Number.isFinite(tsMs) || Math.abs(tsMs) > MAX_VALID_DATE_MS) {
    return null;
  }
  const date = new Date(tsMs);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toSafeUtcIso(tsMs: number): string | null {
  const date = toSafeUtcDate(tsMs);
  if (!date) {
    return null;
  }
  try {
    return date.toISOString();
  } catch {
    return null;
  }
}

function formatUtcMonthDay(date: Date): string {
  return `${UTC_MONTH_ABBR[date.getUTCMonth()]} ${pad2(date.getUTCDate())}`;
}

function isSameUtcDate(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

/**
 * Formats an epoch timestamp in milliseconds as deterministic 24-hour UTC `HH:MM`.
 */
export function formatWallClockHhMm(tsMs: number): string {
  const iso = toSafeUtcIso(tsMs);
  if (!iso) {
    return '00:00';
  }
  const match = /T(\d{2}:\d{2})/.exec(iso);
  return match ? match[1] : '00:00';
}

/**
 * Formats an epoch timestamp in milliseconds as deterministic 24-hour UTC `HH:MM:SS`.
 */
export function formatWallClockHhMmSs(tsMs: number): string {
  const iso = toSafeUtcIso(tsMs);
  if (!iso) {
    return '00:00:00';
  }
  const match = /T(\d{2}:\d{2}:\d{2})/.exec(iso);
  return match ? match[1] : '00:00:00';
}

/**
 * Formats a deterministic UTC month-day badge (`Dec 01` or `Dec 01 - Dec 02` across UTC midnight).
 */
export function formatUtcDateBadge(startMs: number, endMs?: number): string {
  if (!Number.isFinite(startMs) || startMs < REAL_EPOCH_FLOOR_MS) {
    return '';
  }
  const startDate = toSafeUtcDate(startMs);
  if (!startDate) {
    return '';
  }
  const startBadge = formatUtcMonthDay(startDate);
  if (typeof endMs === 'number' && Number.isFinite(endMs) && endMs >= REAL_EPOCH_FLOOR_MS) {
    const endDate = toSafeUtcDate(endMs);
    if (endDate && !isSameUtcDate(startDate, endDate)) {
      return `${startBadge} - ${formatUtcMonthDay(endDate)}`;
    }
  }
  return startBadge;
}

/**
 * Formats an elapsed millisecond span with hour rollover (`H:MM:SS` at >= 60m, `MM:SS` under 60m).
 */
export function formatElapsedClock(ms: number): string {
  if (!Number.isFinite(ms)) {
    return '00:00';
  }
  const safeSec = Math.max(0, Math.floor(ms / 1000));
  if (safeSec >= 3600) {
    const hours = Math.floor(safeSec / 3600);
    const mins = Math.floor((safeSec % 3600) / 60);
    const secs = safeSec % 60;
    return `${hours}:${pad2(mins)}:${pad2(secs)}`;
  }
  const mins = Math.floor(safeSec / 60);
  const secs = safeSec % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
}

/**
 * Formats a compact duration summary carrying hours at >= 60m (`Xh YYm`) instead of overflowing minutes.
 */
export function formatDurationSummary(durationMs: number): string {
  if (!Number.isFinite(durationMs)) {
    return '0ms';
  }
  const safeMs = Math.max(0, durationMs);
  if (safeMs < 1000) {
    return `${Math.round(safeMs)}ms`;
  }
  if (safeMs < 60_000) {
    return `${(safeMs / 1000).toFixed(1)}s`;
  }
  if (safeMs < 3_600_000) {
    const mins = Math.floor(safeMs / 60_000);
    const remSec = Math.floor((safeMs % 60_000) / 1000);
    return `${mins}m ${pad2(remSec)}s`;
  }
  const hours = Math.floor(safeMs / 3_600_000);
  const remMins = Math.floor((safeMs % 3_600_000) / 60_000);
  return `${hours}h ${pad2(remMins)}m`;
}

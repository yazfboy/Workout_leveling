export type SessionDateRelation = 'past' | 'today' | 'upcoming';

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const VIETNAMESE_WEEKDAYS = [
  'Chủ nhật',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
] as const;

/**
 * Formats a Date into YYYY-MM-DD using the runtime's LOCAL calendar date.
 * Never uses Date.prototype.toISOString() so midnight+ in UTC+7 does not fall back to UTC yesterday.
 */
export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a Date into YYYY-MM-DD in an explicit IANA timezone (e.g. 'Asia/Ho_Chi_Minh').
 * Useful for deterministic timezone boundary verification (such as 00:30 UTC+7 when UTC is previous day).
 */
export function formatDateKeyInTimeZone(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Validates that a string is a real YYYY-MM-DD calendar date (e.g., rejects 2026-02-30).
 */
export function isValidDateKey(value: string): boolean {
  const trimmed = value.trim();
  const match = DATE_KEY_PATTERN.exec(trimmed);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(year, month - 1, day);
  return (
    check.getFullYear() === year &&
    check.getMonth() === month - 1 &&
    check.getDate() === day
  );
}

/**
 * Parses a valid YYYY-MM-DD key into a local midnight Date.
 */
export function parseLocalDateKey(dateKey: string): Date | null {
  if (!isValidDateKey(dateKey)) {
    return null;
  }
  const [year, month, day] = dateKey.trim().split('-').map(Number);
  return new Date(year, month - 1, day);
}

/**
 * Shifts a YYYY-MM-DD key by deltaDays in local calendar arithmetic.
 */
export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const parsed = parseLocalDateKey(dateKey);
  if (!parsed) {
    return dateKey;
  }
  parsed.setDate(parsed.getDate() + deltaDays);
  return formatLocalDateKey(parsed);
}

/**
 * Classifies a session's scheduledDate relative to today's local YYYY-MM-DD key.
 */
export function classifySessionDate(
  scheduledDate: string,
  todayKey: string = formatLocalDateKey(),
): SessionDateRelation {
  if (scheduledDate === todayKey) {
    return 'today';
  }
  return scheduledDate < todayKey ? 'past' : 'upcoming';
}

/**
 * Formats YYYY-MM-DD into Vietnamese display format: "Thứ 6, 11/12/2026".
 */
export function formatDisplayDate(dateKey: string): string {
  const parsed = parseLocalDateKey(dateKey);
  if (!parsed) {
    return dateKey;
  }
  const weekday = VIETNAMESE_WEEKDAYS[parsed.getDay()];
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  return `${weekday}, ${day}/${month}/${year}`;
}

export function formatShortDate(dateKey: string): string {
  const parsed = parseLocalDateKey(dateKey);
  if (!parsed) {
    return dateKey;
  }
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
}

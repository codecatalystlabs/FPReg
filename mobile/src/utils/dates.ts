/**
 * Calendar dates as the register writes them: plain YYYY-MM-DD strings in the device's own
 * time zone. Nothing here goes through UTC, so a date never slips a day near midnight.
 */

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Column headings for a week that starts on Monday. */
export const WEEK_HEADINGS = [
  { short: 'M', name: 'Monday' },
  { short: 'T', name: 'Tuesday' },
  { short: 'W', name: 'Wednesday' },
  { short: 'T', name: 'Thursday' },
  { short: 'F', name: 'Friday' },
  { short: 'S', name: 'Saturday' },
  { short: 'S', name: 'Sunday' },
] as const;

const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Year, zero-based month and day to YYYY-MM-DD. Out-of-range days roll over, as in `Date`. */
export function isoOf(year: number, month: number, day: number): string {
  return toISO(new Date(year, month, day));
}

function parts(iso: string): [number, number, number] {
  return [Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) || 1];
}

/** "2026-11-30" → "2026-11" */
export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

/** Moves a YYYY-MM month by `n` months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = parts(`${month}-01`);
  return monthOf(isoOf(y, m + n, 1));
}

/** "2026-11" → "November 2026" */
export function monthLabel(month: string): string {
  const [y, m] = parts(`${month}-01`);
  return `${MONTH_NAMES[m]} ${y}`;
}

/** First and last day of a YYYY-MM month. */
export function monthRange(month: string): [string, string] {
  const [y, m] = parts(`${month}-01`);
  return [isoOf(y, m, 1), isoOf(y, m + 1, 0)];
}

/**
 * The month as rows of seven, Monday first. Days outside the month are null, so every row
 * is complete and the grid keeps its shape.
 */
export function monthWeeks(month: string): Array<Array<string | null>> {
  const [y, m] = parts(`${month}-01`);
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const cells: Array<string | null> = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d += 1) cells.push(isoOf(y, m, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: Array<Array<string | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** "2026-11-30" → "30" */
export function dayOfMonth(iso: string): number {
  return Number(iso.slice(8, 10));
}

/** "2026-11-30" → "Mon 30 Nov"; with `long`, "Monday 30 November 2026" (for screen readers). */
export function dayLabel(iso: string, long = false): string {
  const [y, m, d] = parts(iso);
  const weekday = new Date(y, m, d).getDay();
  return long ? `${WEEKDAY_NAMES[weekday]} ${d} ${MONTH_NAMES[m]} ${y}` : `${WEEKDAY_SHORT[weekday]} ${d} ${MONTH_SHORT[m]}`;
}

/** "2026-11-01", "2026-11-30" → "1–30 Nov 2026"; across months or years each end is written out. */
export function rangeLabel(from: string, to: string): string {
  const [fy, fm, fd] = parts(from);
  const [ty, tm, td] = parts(to);
  if (from === to) return `${fd} ${MONTH_SHORT[fm]} ${fy}`;
  if (fy === ty && fm === tm) return `${fd}–${td} ${MONTH_SHORT[fm]} ${fy}`;
  if (fy === ty) return `${fd} ${MONTH_SHORT[fm]} – ${td} ${MONTH_SHORT[tm]} ${ty}`;
  return `${fd} ${MONTH_SHORT[fm]} ${fy} – ${td} ${MONTH_SHORT[tm]} ${ty}`;
}

export type DatePreset = 'today' | 'yesterday' | '7d' | '30d' | 'this_month' | 'last_month' | 'this_year';

/** The same presets, in the same order, as the web app's filters. */
export const DATE_PRESETS: Array<{ value: DatePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_year', label: 'This year' },
];

/** The dates a preset covers today. Worked out when it is used, so "Today" is never stale. */
export function presetRange(preset: DatePreset, now = new Date()): [string, string] {
  const Y = now.getFullYear();
  const M = now.getMonth();
  const D = now.getDate();
  switch (preset) {
    case 'today':
      return [isoOf(Y, M, D), isoOf(Y, M, D)];
    case 'yesterday':
      return [isoOf(Y, M, D - 1), isoOf(Y, M, D - 1)];
    case '7d':
      return [isoOf(Y, M, D - 6), isoOf(Y, M, D)];
    case '30d':
      return [isoOf(Y, M, D - 29), isoOf(Y, M, D)];
    case 'this_month':
      return [isoOf(Y, M, 1), isoOf(Y, M, D)];
    case 'last_month':
      return [isoOf(Y, M - 1, 1), isoOf(Y, M, 0)];
    case 'this_year':
      return [isoOf(Y, 0, 1), isoOf(Y, M, D)];
  }
}

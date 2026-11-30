import { colors } from '../theme';
import type { ReminderFacility, ReminderPreference, ReminderReport, ReminderState } from '../types';

/** Words and tones for report reminders, shared by the Home card and the Reminders screens. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export type ReminderTone = 'danger' | 'warning' | 'success' | 'neutral';

export const toneColors: Record<ReminderTone, { bg: string; fg: string }> = {
  danger: { bg: colors.dangerLight, fg: colors.dangerText },
  warning: { bg: colors.warningLight, fg: colors.warningText },
  success: { bg: colors.successLight, fg: colors.successText },
  neutral: { bg: colors.fill, fg: colors.textStrong },
};

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "2026-11-15" or an ISO timestamp → "15 Nov"; with `weekday`, "Sun 15 Nov". Read as written, never shifted by time zone. */
export function shortDate(iso?: string, weekday = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return '';
  const day = Number(m[3]);
  const text = `${day} ${MONTHS[Number(m[2]) - 1]}`;
  if (!weekday) return text;
  return `${WEEKDAYS[new Date(Number(m[1]), Number(m[2]) - 1, day).getDay()]} ${text}`;
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function repeatText(days: number): string {
  if (days === 1) return 'every day';
  if (days === 7) return 'every week';
  return `every ${days} days`;
}

/** How one month's report stands, as a short label and a tone. */
export function reportStatus(r: ReminderReport): { tone: ReminderTone; label: string } {
  switch (r.state) {
    case 'overdue':
      return { tone: 'danger', label: `Overdue by ${plural(Math.abs(r.days_to_due), 'day', 'days')}` };
    case 'due_today':
      return { tone: 'warning', label: 'Due today' };
    case 'due_soon':
      return { tone: 'warning', label: `Due in ${plural(r.days_to_due, 'day', 'days')}` };
    case 'upcoming':
      return { tone: 'neutral', label: `Due ${shortDate(r.due_date)}` };
    case 'submitted':
      return { tone: 'success', label: 'All sent' };
    default:
      return { tone: 'neutral', label: 'Nothing to send' };
  }
}

export function reportMeta(r: ReminderReport): string {
  if (r.state === 'no_data') return 'No facility recorded a family planning method this month.';
  const sent = `${r.submitted_count} of ${plural(r.facilities_total, 'facility', 'facilities')} sent to DHIS2`;
  return r.state === 'upcoming' || r.state === 'due_today' ? sent : `${sent} · due ${shortDate(r.due_date)}`;
}

export function facilityLine(f: ReminderFacility, r: ReminderReport): { tone: ReminderTone; text: string } {
  const entries = plural(f.entries, 'entry', 'entries');
  if (f.blocker === 'no_org_unit') {
    return { tone: 'warning', text: `${entries} · No DHIS2 org unit yet. Ask a system administrator to set one.` };
  }
  if (f.state === 'submitted') return { tone: 'success', text: `${entries} · Sent ${shortDate(f.submitted_at)}` };
  if (f.state === 'failed') {
    return { tone: 'danger', text: `${entries} · DHIS2 did not accept the send on ${shortDate(f.last_failed_at)}` };
  }
  return { tone: r.state === 'overdue' ? 'danger' : 'neutral', text: `${entries} · Not sent yet` };
}

/** "October 2026 (overdue by 15 days) and September 2026 (overdue by 46 days)" */
export function outstandingSummary(state: ReminderState): string {
  const parts = state.reports
    .filter((r) => r.pending_count > 0)
    .map((r) => `${r.label} (${reportStatus(r).label.toLowerCase()})`);
  if (parts.length <= 1) return parts[0] || '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export function hasOverdue(state: ReminderState): boolean {
  return state.reports.some((r) => r.pending_count > 0 && r.state === 'overdue');
}

/** The schedule in plain words, as the settings form shows it under the fields. */
export function schedulePreview(p: ReminderPreference): string {
  if (!p.enabled) return "You won't be reminded. Unsent reports are still listed when you open reminders.";
  // Reminders cannot start before the reported month has ended
  const start = Math.max(1, p.due_day - p.lead_days);
  const from = `the ${ordinal(start)}${start === p.due_day ? ', the due date' : ''}`;
  return `Each month you'll be reminded from ${from}, then ${repeatText(p.repeat_days)}, until every facility's report for the month before has been sent to DHIS2.`;
}

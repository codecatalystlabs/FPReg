const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * "2026-11-29" or an ISO timestamp → "29 Nov 2026". Plain dates are read as written,
 * never shifted by the device's time zone. Anything unparseable is returned unchanged.
 */
export function formatDate(dateStr: string): string {
  if (!dateStr) return '';
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (plain) {
    const month = MONTHS[Number(plain[2]) - 1];
    return month ? `${Number(plain[3])} ${month} ${plain[1]}` : dateStr;
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Today's date on this device as YYYY-MM-DD (local time, so it is right after midnight in Uganda too). */
export function todayISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function truncate(str: string, len: number): string {
  if (!str) return '';
  return str.length > len ? str.substring(0, len) + '...' : str;
}

export function fullName(surname?: string, givenName?: string): string {
  return `${surname || ''} ${givenName || ''}`.trim();
}

/** "district_biostatistician" → "District biostatistician" */
export function roleLabel(role?: string): string {
  if (!role) return '';
  const words = role.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Up to two initials for an avatar disc; "?" when there is no name. */
export function initials(name?: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  // Array.from keeps a character outside the basic plane (an emoji, some scripts) whole
  const first = (word: string) => Array.from(word)[0] ?? '';
  return (first(parts[0]) + (parts.length > 1 ? first(parts[parts.length - 1]) : '')).toUpperCase();
}

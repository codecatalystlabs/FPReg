import { useShallow } from 'zustand/react/shallow';
import { useNetwork } from './network';
import { OutboxItem, useOutbox } from './outbox';

/** Where offline mode stands, for the banner, the Sync screen and the Profile row. */
export function useSyncSummary() {
  const { deviceOnline, serverReachable } = useNetwork(
    useShallow((s) => ({ deviceOnline: s.deviceOnline, serverReachable: s.serverReachable })),
  );
  const { items, syncing, needsSignIn, lastSent, lastSyncAt } = useOutbox(
    useShallow((s) => ({ items: s.items, syncing: s.syncing, needsSignIn: s.needsSignIn, lastSent: s.lastSent, lastSyncAt: s.lastSyncAt })),
  );
  const pending = items.filter((i) => i.status === 'pending');
  const attention = items.filter((i) => i.status !== 'pending');
  return {
    online: deviceOnline && serverReachable,
    deviceOnline,
    items,
    pending,
    attention,
    syncing,
    needsSignIn,
    lastSent,
    lastSyncAt,
    /** Waiting items the server failed on (not a connection problem) */
    serverTrouble: pending.some((i) => i.lastFailure === 'server'),
  };
}

/**
 * A value that changes whenever something waiting changes (added, edited, sent, refused), so
 * lists can reload and show it.
 */
export function useOutboxSignature(): string {
  return useOutbox((s) => `${s.items.map((i) => `${i.id}:${i.status}:${i.changedAt}`).join('|')}#${s.lastSent?.at ?? ''}`);
}

/** "2 new entries", "1 change", "2 new entries and 1 change". */
export function countWords(items: OutboxItem[]): string {
  const creates = items.filter((i) => i.kind === 'create').length;
  const updates = items.length - creates;
  const parts: string[] = [];
  if (creates) parts.push(`${creates} new ${creates === 1 ? 'entry' : 'entries'}`);
  if (updates) parts.push(`${updates} ${updates === 1 ? 'change' : 'changes'}`);
  return parts.join(' and ');
}

/** "just now", "5 min ago", "2 h ago", or a date. */
export function agoText(iso?: string): string {
  if (!iso) return '';
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const min = Math.round(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = new Date(iso);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]}`;
}

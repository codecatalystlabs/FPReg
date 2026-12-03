import { create } from 'zustand';
import type { FPRegistration, OutboxStatus, RegistrationInput, User } from '../types';
import type { FieldError } from './errors';
import { OFFLINE_KEYS, readJSON, writeJSON } from './storage';
import { logger } from '../utils/logger';

/**
 * Entries recorded and edits made on this phone that the server has not stored yet.
 *
 * Everything goes through here first, online or not: the item is on disk before the app says
 * "saved", and it leaves only once the server has answered. A new entry's item id is also the
 * `client_ref` sent with it, so sending it twice (say the first answer was lost) cannot record
 * the visit twice.
 */
export interface OutboxItem {
  /** Local id. For a new entry it is also the client_ref sent to the server. */
  id: string;
  kind: 'create' | 'update';
  input: RegistrationInput;
  /** create by a district biostatistician: the reporting facility */
  facilityId?: string;
  facility?: { id: string; name: string; code?: string };
  /** update: the entry on the server */
  registrationId?: string;
  /** update: the version and the values the edit started from, to spot and merge changes made elsewhere */
  baseVersion?: number;
  baseInput?: RegistrationInput;
  /** update: the entry as last seen from the server, to show it (client number, serial) while offline */
  snapshot?: FPRegistration;
  createdBy: string;
  queuedAt: string;
  /** When the person last changed it (a later edit of an unsent item moves this) */
  changedAt: string;
  status: OutboxStatus;
  attempts: number;
  lastTriedAt?: string;
  /** Why the last try did not get through: offline and auth are retried freely, server waits a while */
  lastFailure?: 'offline' | 'auth' | 'server';
  /** pending: why the last try failed (it will be tried again). rejected, gone: why it was refused */
  error?: string;
  fieldErrors?: FieldError[];
  /** conflict: the entry as it is on the server now, and the fields both sides changed */
  server?: FPRegistration;
  clashes?: string[];
}

interface OutboxState {
  userId: string | null;
  hydrated: boolean;
  items: OutboxItem[];
  /** Local id of a sent entry → its server id, so a screen still holding the local id can follow it */
  sent: Record<string, string>;
  syncing: boolean;
  /** The session ended while items were waiting: they go once the person signs in again */
  needsSignIn: boolean;
  lastSyncAt?: string;
  /** Items sent by the last run that sent anything, for a short "all sent" note */
  lastSent?: { count: number; at: string };
}

export const useOutbox = create<OutboxState>(() => ({
  userId: null,
  hydrated: false,
  items: [],
  sent: {},
  syncing: false,
  needsSignIn: false,
}));

interface Saved {
  items: OutboxItem[];
  sent: Record<string, string>;
}

/** How many sent-id mappings are kept: enough for any screen still open on a local id. */
const MAX_SENT = 200;

let hydrating: Promise<void> = Promise.resolve();

export function hydrateOutbox(uid: string): Promise<void> {
  const s = useOutbox.getState();
  if (s.userId === uid && s.hydrated) return hydrating;
  useOutbox.setState({ userId: uid, hydrated: false, items: [], sent: {}, needsSignIn: false, syncing: false, lastSent: undefined });
  hydrating = (async () => {
    const saved = await readJSON<Saved>(OFFLINE_KEYS.outbox(uid));
    if (useOutbox.getState().userId !== uid) return;
    useOutbox.setState({ items: saved?.items ?? [], sent: saved?.sent ?? {}, hydrated: true });
  })();
  return hydrating;
}

export function outboxReady(): Promise<void> {
  return hydrating;
}

/** Forgets the signed-out user's items in memory. They stay on disk for their next sign-in. */
export function releaseOutbox() {
  useOutbox.setState({ userId: null, hydrated: false, items: [], sent: {}, syncing: false, needsSignIn: false, lastSent: undefined });
}

/** Writes are serialised so an older snapshot can never land after a newer one. */
let writing: Promise<void> = Promise.resolve();

function persist(): Promise<void> {
  const { userId, items, sent } = useOutbox.getState();
  if (!userId) return Promise.resolve();
  const snapshot: Saved = { items, sent };
  writing = writing
    .catch(() => {})
    .then(() => writeJSON(OFFLINE_KEYS.outbox(userId), snapshot))
    .catch((e) => {
      logger.error('Offline', 'Could not save the outbox', e);
      throw e;
    });
  return writing;
}

export function getItem(id: string): OutboxItem | undefined {
  return useOutbox.getState().items.find((i) => i.id === id);
}

/** The unsent edit of a server entry, if there is one. */
export function pendingUpdateFor(registrationId: string): OutboxItem | undefined {
  return useOutbox.getState().items.find((i) => i.kind === 'update' && i.registrationId === registrationId);
}

export async function addItem(item: OutboxItem): Promise<void> {
  useOutbox.setState((s) => ({ items: [...s.items, item] }));
  await persist();
}

export async function patchItem(id: string, patch: Partial<OutboxItem>): Promise<void> {
  useOutbox.setState((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  await persist();
}

export async function removeItem(id: string, sentAs?: string): Promise<void> {
  useOutbox.setState((s) => {
    const sent = sentAs ? { ...s.sent, [id]: sentAs } : s.sent;
    const keys = Object.keys(sent);
    if (keys.length > MAX_SENT) keys.slice(0, keys.length - MAX_SENT).forEach((k) => delete sent[k]);
    return { items: s.items.filter((i) => i.id !== id), sent };
  });
  await persist();
}

export function setOutboxState(patch: Partial<OutboxState>) {
  useOutbox.setState(patch);
}

/* ---------------------------------------------------------------------------------------- */
/* How waiting items look as entries, so lists and screens can show them with the rest      */

export function markOf(item: OutboxItem) {
  return { kind: item.kind, status: item.status, outboxId: item.id } as const;
}

/** The input's fields laid over an entry (or over nothing, for a new one). */
function withInput(base: Partial<FPRegistration>, input: RegistrationInput): FPRegistration {
  return {
    ...base,
    ...input,
    sex: input.sex as FPRegistration['sex'],
    screened_for_sti: input.screened_for_sti ?? undefined,
  } as FPRegistration;
}

/** A new entry waiting on this phone, drawn as an entry. It has no serial or client number yet. */
export function localCreateAsEntry(item: OutboxItem, user?: User | null): FPRegistration {
  const facility = item.facility ?? user?.facility;
  return {
    ...withInput({}, item.input),
    id: item.id,
    facility_id: item.facilityId ?? user?.facility_id ?? '',
    facility: facility ? ({ id: facility.id, name: facility.name, code: facility.code } as FPRegistration['facility']) : undefined,
    created_by: item.createdBy,
    serial_number: 0,
    client_number: undefined,
    created_at: item.queuedAt,
    updated_at: item.changedAt,
    version: 0,
    client_ref: item.id,
    _local: markOf(item),
  };
}

/** A server entry with this phone's unsent changes laid over it. */
export function withLocalEdit(reg: FPRegistration, item: OutboxItem): FPRegistration {
  return {
    ...withInput(reg, item.input),
    id: reg.id,
    // The server keeps an exact age recorded earlier while the group stays the same
    age: item.input.age_group === reg.age_group ? reg.age : item.input.age,
    _local: markOf(item),
  };
}

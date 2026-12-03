import { AppState, AppStateStatus } from 'react-native';
import { registrationsRemote } from '../api/registrations';
import type { FPRegistration, RegistrationInput, User } from '../types';
import { logger } from '../utils/logger';
import { todayISO } from '../utils/format';
import { cacheReady, clearCache, getEntry, hydrateCache, putEntries } from './cache';
import {
  classifyFailure,
  conflictCurrent,
  FieldError,
  serverFieldErrors,
  serverMessage,
} from './errors';
import { newId } from './ids';
import { changedFields, mergeEdits, regToInput } from './merge';
import { isOnline, onReconnect, startNetworkWatch, stopNetworkWatch, useNetwork } from './network';
import {
  addItem,
  getItem,
  hydrateOutbox,
  localCreateAsEntry,
  OutboxItem,
  outboxReady,
  patchItem,
  pendingUpdateFor,
  releaseOutbox,
  removeItem,
  setOutboxState,
  useOutbox,
} from './outbox';
import { offlineUser, setOfflineUser } from './session';
import { flushSoon } from './storage';

/** How long a save waits for the server before keeping the entry on the phone instead. */
const SAVE_TIMEOUT_MS = 15000;
/** Background tries while items are waiting and the server answers. */
const RETRY_EVERY_MS = 60000;

/* ---------------------------------------------------------------------------------------- */
/* Sending one item                                                                          */

type SendResult =
  | { result: 'sent'; registration: FPRegistration; merged: boolean }
  /** No point trying the rest now (offline, or the session ended) */
  | { result: 'stop' }
  /** This one stays (refused, conflict, or the server failed); the rest can still go */
  | { result: 'kept' };

/** Items being sent right now, so a background run and a save never send the same one twice. */
const inFlight = new Set<string>();

async function sendItem(item: OutboxItem): Promise<SendResult> {
  if (inFlight.has(item.id)) return { result: 'kept' };
  inFlight.add(item.id);
  try {
    return await sendOnce(item, 0);
  } finally {
    inFlight.delete(item.id);
  }
}

async function sendOnce(item: OutboxItem, merges: number): Promise<SendResult> {
  const triedAt = new Date().toISOString();
  try {
    let reg: FPRegistration;
    if (item.kind === 'create') {
      reg = await registrationsRemote.create(item.input, { facilityId: item.facilityId, clientRef: item.id, timeout: SAVE_TIMEOUT_MS });
    } else {
      reg = await registrationsRemote.update(item.registrationId!, item.input, { baseVersion: item.baseVersion, timeout: SAVE_TIMEOUT_MS });
    }
    // A repeat of a create whose first answer was lost: the server returned the entry as first
    // sent. If it was edited on this phone since, those edits still have to go, as an update.
    if (item.kind === 'create' && reg.replayed) {
      const latest = getItem(item.id) ?? item;
      const stored = regToInput(reg);
      if (changedFields(stored, latest.input).length > 0) {
        const edit: OutboxItem = {
          ...latest,
          id: newId(),
          kind: 'update',
          registrationId: reg.id,
          baseVersion: reg.version,
          baseInput: stored,
          snapshot: reg,
          facilityId: undefined,
          status: 'pending',
          attempts: 0,
          lastFailure: undefined,
          error: undefined,
        };
        await removeItem(item.id, reg.id);
        await addItem(edit);
        putEntries([reg]);
        return sendOnce(edit, merges);
      }
    }

    // Changed again on this phone while it was on its way: send the newer values next time
    const now = getItem(item.id);
    if (now && now.changedAt !== item.changedAt) {
      if (item.kind === 'create') {
        // The entry exists on the server now; what is left is an edit of it
        await removeItem(item.id, reg.id);
        await addItem({ ...now, id: newId(), kind: 'update', registrationId: reg.id, baseVersion: reg.version, baseInput: item.input, snapshot: reg, facilityId: undefined, status: 'pending', attempts: 0 });
      } else {
        await patchItem(item.id, { baseVersion: reg.version, baseInput: item.input, snapshot: reg });
      }
      putEntries([reg]);
      return { result: 'kept' };
    }
    await removeItem(item.id, item.kind === 'create' ? reg.id : undefined);
    putEntries([reg]);
    return { result: 'sent', registration: reg, merged: merges > 0 };
  } catch (e) {
    const kind = classifyFailure(e);
    switch (kind) {
      case 'offline':
        await patchItem(item.id, { attempts: item.attempts + 1, lastTriedAt: triedAt, lastFailure: 'offline', error: 'The server could not be reached.' });
        return { result: 'stop' };
      case 'auth':
        setOutboxState({ needsSignIn: true });
        await patchItem(item.id, { lastTriedAt: triedAt, lastFailure: 'auth', error: 'Your session ended. Sign in again to send it.' });
        return { result: 'stop' };
      case 'conflict': {
        const server = conflictCurrent<FPRegistration>(e);
        if (item.kind !== 'update' || !server) break;
        putEntries([server]);
        const theirs = regToInput(server);
        const { merged, clashes } = mergeEdits(item.baseInput ?? theirs, item.input, theirs);
        if (clashes.length === 0 && merges < 2) {
          // Nobody changed the same field: lay these changes over theirs and send again
          const next: OutboxItem = { ...item, input: merged, baseVersion: server.version, baseInput: theirs, snapshot: server };
          await patchItem(item.id, { input: merged, baseVersion: server.version, baseInput: theirs, snapshot: server });
          return sendOnce(next, merges + 1);
        }
        await patchItem(item.id, { status: 'conflict', server, clashes, lastTriedAt: triedAt, lastFailure: undefined, error: undefined });
        return { result: 'kept' };
      }
      case 'gone':
        await patchItem(item.id, { status: 'gone', lastTriedAt: triedAt, error: serverMessage(e) ?? 'This entry has been deleted on the server.' });
        return { result: 'kept' };
      case 'server':
        await patchItem(item.id, { attempts: item.attempts + 1, lastTriedAt: triedAt, lastFailure: 'server', error: 'The server had a problem. It will be tried again.' });
        return { result: 'kept' };
    }
    // rejected (or a conflict that cannot be merged)
    await patchItem(item.id, {
      status: 'rejected',
      lastTriedAt: triedAt,
      error: serverMessage(e) ?? "The server didn't accept this entry.",
      fieldErrors: serverFieldErrors(e),
    });
    return { result: 'kept' };
  }
}

/* ---------------------------------------------------------------------------------------- */
/* Sending everything                                                                        */

/** Wait before trying an item the server failed on again: 1, 2, 4 … up to 30 minutes. */
function backoffMs(attempts: number) {
  return Math.min(30 * 60000, 60000 * 2 ** Math.max(0, attempts - 1));
}

let running: Promise<number> | null = null;

/**
 * Sends every waiting item, oldest first. `manual` (the Send now button) ignores the wait
 * after a server failure. Resolves with how many items reached the server.
 */
export function syncNow(opts: { manual?: boolean } = {}): Promise<number> {
  if (running) return running;
  running = runSync(!!opts.manual).finally(() => {
    running = null;
  });
  return running;
}

/** Settles once any send in progress has finished. */
export async function syncIdle(): Promise<void> {
  if (running) await running.catch(() => 0);
}

async function runSync(manual: boolean): Promise<number> {
  await outboxReady();
  const state = useOutbox.getState();
  if (!state.userId || state.needsSignIn) return 0;
  const queue = state.items.filter((i) => i.status === 'pending');
  if (queue.length === 0) return 0;
  if (!useNetwork.getState().deviceOnline) return 0;

  setOutboxState({ syncing: true });
  let sent = 0;
  try {
    for (const queued of queue) {
      const item = getItem(queued.id);
      if (!item || item.status !== 'pending') continue;
      if (!manual && item.lastFailure === 'server' && item.lastTriedAt) {
        if (Date.now() - Date.parse(item.lastTriedAt) < backoffMs(item.attempts)) continue;
      }
      const res = await sendItem(item);
      if (res.result === 'sent') sent += 1;
      if (res.result === 'stop') break;
    }
  } finally {
    const at = new Date().toISOString();
    setOutboxState({ syncing: false, lastSyncAt: at, ...(sent > 0 ? { lastSent: { count: sent, at } } : {}) });
  }
  if (sent) logger.info('Offline', `Sent ${sent} waiting ${sent === 1 ? 'item' : 'items'}`);
  return sent;
}

/* ---------------------------------------------------------------------------------------- */
/* Saving from the forms                                                                     */

export type SubmitOutcome =
  /** The server has it. `merged`: changes made elsewhere meanwhile were kept alongside these. */
  | { kind: 'saved'; registration: FPRegistration; merged?: boolean }
  /** Kept on this phone; it goes when the server can be reached (or after signing in again). */
  | { kind: 'queued'; registration: FPRegistration; needsSignIn: boolean }
  /** An edit, and someone else changed the same fields meanwhile: the person chooses on the Sync screen. */
  | { kind: 'conflict'; outboxId: string }
  /** The server refused it. Nothing new was kept; the form still holds the values. */
  | { kind: 'rejected'; message: string; fieldErrors?: FieldError[] };

/** What happened to an item just sent from a form, read from where it ended up. */
async function outcomeOf(id: string, res: SendResult | null, fresh: boolean): Promise<SubmitOutcome> {
  if (res?.result === 'sent') return { kind: 'saved', registration: res.registration, merged: res.merged };
  const item = getItem(id);
  if (!item) {
    // Sent by a background run that got there first
    const serverId = useOutbox.getState().sent[id];
    const reg = serverId ? getEntry(serverId) : undefined;
    if (reg) return { kind: 'saved', registration: reg };
    return { kind: 'rejected', message: 'This entry is no longer on this phone.' };
  }
  if (item.status === 'conflict') return { kind: 'conflict', outboxId: id };
  if (item.status === 'rejected' || item.status === 'gone') {
    const message = item.error ?? "The server didn't accept this.";
    // Saved from a form just now: the person fixes it on the form, so nothing is left waiting
    if (fresh) await removeItem(id);
    return { kind: 'rejected', message, fieldErrors: item.fieldErrors };
  }
  return { kind: 'queued', registration: asEntry(item), needsSignIn: useOutbox.getState().needsSignIn };
}

function asEntry(item: OutboxItem): FPRegistration {
  return item.kind === 'create' ? localCreateAsEntry(item, offlineUser()) : ({ ...(item.snapshot ?? {}), ...item.input, id: item.registrationId! } as FPRegistration);
}

async function trySend(item: OutboxItem): Promise<SendResult | null> {
  if (!isOnline() || useOutbox.getState().needsSignIn) return null;
  return sendItem(item);
}

/** Saves a new entry: on the phone first, then to the server if it can be reached. */
export async function submitCreate(
  input: RegistrationInput,
  opts: { facilityId?: string; facility?: { id: string; name: string; code?: string } } = {},
): Promise<SubmitOutcome> {
  await outboxReady();
  const user = offlineUser();
  if (!user) throw new Error('Not signed in');
  const now = new Date().toISOString();
  const item: OutboxItem = {
    id: newId(),
    kind: 'create',
    input,
    facilityId: opts.facilityId,
    facility: opts.facility,
    createdBy: user.id,
    queuedAt: now,
    changedAt: now,
    status: 'pending',
    attempts: 0,
  };
  await addItem(item);
  const res = await trySend(item);
  return outcomeOf(item.id, res, true);
}

/**
 * Saves changes to an entry. `reg` is the entry as the edit form loaded it: a new entry still
 * waiting on this phone, a server entry with unsent changes, or a plain server entry.
 */
export async function submitEdit(reg: FPRegistration, input: RegistrationInput): Promise<SubmitOutcome> {
  await outboxReady();
  await syncIdle();
  const user = offlineUser();
  if (!user) throw new Error('Not signed in');
  const now = new Date().toISOString();

  // A new entry not sent yet: change what will be sent
  const localId = reg._local?.kind === 'create' ? reg._local.outboxId : undefined;
  if (localId) {
    const waiting = getItem(localId);
    if (waiting) {
      await patchItem(localId, { input, changedAt: now, status: 'pending', error: undefined, fieldErrors: undefined });
      const res = await trySend(getItem(localId)!);
      return outcomeOf(localId, res, false);
    }
    // Sent in the meantime: carry on as an edit of the entry the server now has
    const serverId = useOutbox.getState().sent[localId];
    if (!serverId) return { kind: 'rejected', message: 'This entry is no longer on this phone.' };
    reg = { ...reg, id: serverId, _local: undefined };
    await cacheReady();
  }

  // Changes already waiting for this entry: these replace them, from the same starting point
  const waitingEdit = pendingUpdateFor(reg.id);
  if (waitingEdit) {
    await patchItem(waitingEdit.id, { input, changedAt: now, status: 'pending', error: undefined, fieldErrors: undefined, server: undefined, clashes: undefined });
    const res = await trySend(getItem(waitingEdit.id)!);
    return outcomeOf(waitingEdit.id, res, false);
  }

  const base = { ...reg, _local: undefined, _cachedAt: undefined };
  const item: OutboxItem = {
    id: newId(),
    kind: 'update',
    input,
    registrationId: reg.id,
    baseVersion: reg.version,
    baseInput: regToInput(base),
    snapshot: base,
    createdBy: user.id,
    queuedAt: now,
    changedAt: now,
    status: 'pending',
    attempts: 0,
  };
  await addItem(item);
  const res = await trySend(item);
  return outcomeOf(item.id, res, true);
}

/* ---------------------------------------------------------------------------------------- */
/* The Sync screen's actions                                                                  */

/** Drops an item: a new entry is not recorded, changes are not made. */
export async function discardItem(id: string) {
  await syncIdle();
  await removeItem(id);
}

/** Settles a conflict: the fields both sides changed take `prefer`'s values; other changes from this phone still go. */
export async function resolveConflict(id: string, prefer: 'mine' | 'theirs') {
  await syncIdle();
  const item = getItem(id);
  if (!item || item.status !== 'conflict' || !item.server) return;
  const theirs = regToInput(item.server);
  const { merged } = mergeEdits(item.baseInput ?? theirs, item.input, theirs, prefer);
  const nothingLeft = Object.keys(merged).every((k) => String((merged as never)[k] ?? '') === String((theirs as never)[k] ?? ''));
  if (nothingLeft) {
    putEntries([item.server]);
    await removeItem(id);
    return;
  }
  await patchItem(id, {
    input: merged,
    baseVersion: item.server.version,
    baseInput: theirs,
    snapshot: item.server,
    status: 'pending',
    server: undefined,
    clashes: undefined,
    error: undefined,
  });
  syncNow({ manual: true });
}

/** Tries a waiting item again now. */
export function retryItem(id: string) {
  const item = getItem(id);
  if (!item) return;
  if (item.status !== 'pending') patchItem(id, { status: 'pending', error: undefined }).then(() => syncNow({ manual: true }));
  else syncNow({ manual: true });
}

/* ---------------------------------------------------------------------------------------- */
/* Keeping copies for offline viewing                                                        */

const PREFETCH_EVERY_MS = 15 * 60000;
let lastPrefetch = 0;

/** Keeps the last 30 days of entries on the phone (up to 200), so they can be opened offline. */
export async function prefetchRecent(force = false) {
  if (!isOnline() || !offlineUser()) return;
  if (!force && Date.now() - lastPrefetch < PREFETCH_EVERY_MS) return;
  lastPrefetch = Date.now();
  const from = new Date(Date.now() - 30 * 86400000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateFrom = `${from.getFullYear()}-${pad(from.getMonth() + 1)}-${pad(from.getDate())}`;
  try {
    for (let page = 1; page <= 2; page++) {
      const res = await registrationsRemote.list({ date_from: dateFrom, date_to: todayISO(), per_page: 100, page });
      putEntries(res.items);
      if (page >= res.meta.total_pages) break;
    }
  } catch {
    lastPrefetch = 0;
  }
}

/* ---------------------------------------------------------------------------------------- */
/* Starting and stopping with the session                                                    */

let stopTriggers: (() => void) | null = null;

function startTriggers() {
  if (stopTriggers) return;
  startNetworkWatch();
  const offReconnect = onReconnect(() => {
    syncNow();
    prefetchRecent();
  });
  const onAppState = (s: AppStateStatus) => {
    if (s === 'active') {
      syncNow();
      prefetchRecent();
    } else if (s === 'background') {
      flushSoon();
    }
  };
  const sub = AppState.addEventListener('change', onAppState);
  const timer = setInterval(() => {
    if (useOutbox.getState().items.some((i) => i.status === 'pending')) syncNow();
  }, RETRY_EVERY_MS);
  stopTriggers = () => {
    offReconnect();
    sub.remove();
    clearInterval(timer);
    stopNetworkWatch();
  };
}

/** Called when someone signs in or the session is restored: loads their items and copies, then sends what is waiting. */
export async function offlineSignIn(user: User) {
  setOfflineUser(user);
  await Promise.all([hydrateCache(user.id), hydrateOutbox(user.id)]);
  startTriggers();
  syncNow();
  prefetchRecent(true);
}

/** Keeps the account details current (after a profile refresh). */
export function offlineUserChanged(user: User) {
  setOfflineUser(user);
}

/**
 * Called at sign-out. Copies of server entries are deleted (they hold client details).
 * Items waiting to be sent stay on the phone for this account's next sign-in.
 */
export async function offlineSignOut() {
  const user = offlineUser();
  stopTriggers?.();
  stopTriggers = null;
  // Not waiting for a send in progress: if its answer is lost, the next sign-in sends it again,
  // and the client_ref (or base_version) makes that repeat harmless
  releaseOutbox();
  setOfflineUser(null);
  if (user) await clearCache(user.id);
}

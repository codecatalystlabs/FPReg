import type { FPRegistration } from '../types';
import { OFFLINE_KEYS, readJSON, removeKeys, writeSoon } from './storage';
import { classifyFailure } from './errors';
import { isOnline } from './network';

/**
 * This phone's copies of what the server sent, for viewing while offline: entries (from
 * lists and from opening one) and a few other answers (counts, the facility list).
 *
 * Kept per user and cleared at sign-out, since entries hold client names, NINs and phone
 * numbers. Sizes are capped so each stored value stays well under Android's 2 MB row limit.
 */

/** Most entries kept; the ones looked at longest ago go first. About 2 KB each. */
const MAX_ENTRIES = 400;
/** Most other answers kept, and the largest one worth keeping (characters of JSON). */
const MAX_RESPONSES = 30;
const MAX_RESPONSE_CHARS = 200_000;

interface EntryCopy {
  reg: FPRegistration;
  /** When it was last fetched or opened (ms), for evicting the stalest first */
  seen: number;
}

interface ResponseCopy {
  data: unknown;
  savedAt: string;
  used: number;
}

let userId: string | null = null;
let entries: Record<string, EntryCopy> = {};
let responses: Record<string, ResponseCopy> = {};
let ready: Promise<void> = Promise.resolve();

export function hydrateCache(uid: string): Promise<void> {
  if (userId === uid) return ready;
  userId = uid;
  entries = {};
  responses = {};
  ready = (async () => {
    const [e, r] = await Promise.all([
      readJSON<Record<string, EntryCopy>>(OFFLINE_KEYS.entries(uid)),
      readJSON<Record<string, ResponseCopy>>(OFFLINE_KEYS.responses(uid)),
    ]);
    if (userId !== uid) return;
    entries = e ?? {};
    responses = r ?? {};
  })();
  return ready;
}

/** Settles once the signed-in user's copies have been read from disk. */
export function cacheReady(): Promise<void> {
  return ready;
}

/** Deletes every copy kept for `uid` (at sign-out). Nothing waiting to be sent is touched. */
export async function clearCache(uid: string) {
  if (userId === uid) {
    userId = null;
    entries = {};
    responses = {};
  }
  await removeKeys([OFFLINE_KEYS.entries(uid), OFFLINE_KEYS.responses(uid)]);
}

function saveEntries() {
  const uid = userId;
  if (!uid) return;
  writeSoon(OFFLINE_KEYS.entries(uid), () => (userId === uid ? entries : {}));
}

function saveResponses() {
  const uid = userId;
  if (!uid) return;
  writeSoon(OFFLINE_KEYS.responses(uid), () => (userId === uid ? responses : {}));
}

/** What is worth keeping of an entry: the account that recorded it and the facility, cut down. */
function slim(reg: FPRegistration): FPRegistration {
  const { _local, _cachedAt, creator, facility, ...rest } = reg;
  return {
    ...rest,
    facility: facility ? ({ id: facility.id, name: facility.name, code: facility.code, district: facility.district } as FPRegistration['facility']) : undefined,
    creator: creator ? ({ id: creator.id, full_name: creator.full_name } as FPRegistration['creator']) : undefined,
  };
}

export function putEntries(regs: FPRegistration[]) {
  if (!userId || regs.length === 0) return;
  const now = Date.now();
  regs.forEach((r) => {
    if (r?.id && !r._local) entries[r.id] = { reg: slim(r), seen: now };
  });
  const ids = Object.keys(entries);
  if (ids.length > MAX_ENTRIES) {
    ids
      .sort((a, b) => entries[a].seen - entries[b].seen)
      .slice(0, ids.length - MAX_ENTRIES)
      .forEach((id) => delete entries[id]);
  }
  saveEntries();
}

export function getEntry(id: string): FPRegistration | undefined {
  return entries[id]?.reg;
}

/** When the copy of an entry was last refreshed from the server (ISO), if there is one. */
export function entrySavedAt(id: string): string | undefined {
  const e = entries[id];
  return e ? new Date(e.seen).toISOString() : undefined;
}

export function removeEntry(id: string) {
  if (entries[id]) {
    delete entries[id];
    saveEntries();
  }
}

export function allEntries(): FPRegistration[] {
  return Object.values(entries).map((e) => e.reg);
}

export function putResponse(key: string, data: unknown) {
  if (!userId) return;
  const size = JSON.stringify(data)?.length ?? 0;
  if (size > MAX_RESPONSE_CHARS) return;
  responses[key] = { data, savedAt: new Date().toISOString(), used: Date.now() };
  const keys = Object.keys(responses);
  if (keys.length > MAX_RESPONSES) {
    keys
      .sort((a, b) => responses[a].used - responses[b].used)
      .slice(0, keys.length - MAX_RESPONSES)
      .forEach((k) => delete responses[k]);
  }
  saveResponses();
}

export function getResponse<T>(key: string): { data: T; savedAt: string } | undefined {
  const r = responses[key];
  if (!r) return undefined;
  r.used = Date.now();
  return { data: r.data as T, savedAt: r.savedAt };
}

/** A stable key for a request: the path and its parameters in a fixed order. */
export function requestKey(path: string, params: Record<string, unknown> = {}): string {
  const parts = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${String(params[k])}`);
  return `${path}?${parts.join('&')}`;
}

/**
 * Fetches and keeps a copy; when the server cannot be reached, answers with the copy kept
 * last time instead (and throws if there is none). Other failures are thrown as they are.
 */
export async function withResponseCache<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  await cacheReady();
  // Already known to be offline: the copy at once, rather than a request that will time out
  if (!isOnline()) {
    const copy = getResponse<T>(key);
    if (copy) return copy.data;
  }
  try {
    const value = await fetcher();
    putResponse(key, value);
    return value;
  } catch (e) {
    if (classifyFailure(e) === 'offline') {
      const copy = getResponse<T>(key);
      if (copy) return copy.data;
    }
    throw e;
  }
}

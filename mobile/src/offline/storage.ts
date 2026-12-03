import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from '../utils/logger';

/**
 * AsyncStorage keys of the offline layer. Each is suffixed with the user's id: on a shared
 * phone, one person never sees or sends what another saved.
 */
export const OFFLINE_KEYS = {
  /** Entries and edits waiting to be sent. Written at once, never debounced. */
  outbox: (userId: string) => `fpreg_outbox:${userId}`,
  /** Copies of entries read from the server, for viewing while offline. */
  entries: (userId: string) => `fpreg_entries:${userId}`,
  /** Copies of other answers (counts, facility lists), for viewing while offline. */
  responses: (userId: string) => `fpreg_responses:${userId}`,
};

export async function readJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    logger.error('Offline', `Could not read ${key.split(':')[0]}`);
    return null;
  }
}

/** Written now; the promise settles once the value is on disk. */
export async function writeJSON(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

const queued = new Map<string, () => unknown>();
let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * Written within half a second, coalescing bursts. For copies that can be fetched again;
 * never for anything that exists only on this phone. `value` is read when the write happens.
 */
export function writeSoon(key: string, value: () => unknown) {
  queued.set(key, value);
  if (!timer) timer = setTimeout(flushSoon, 500);
}

export async function flushSoon() {
  if (timer) clearTimeout(timer);
  timer = null;
  const batch = Array.from(queued.entries());
  queued.clear();
  await Promise.all(
    batch.map(([key, value]) =>
      writeJSON(key, value()).catch(() => logger.error('Offline', `Could not save ${key.split(':')[0]}`)),
    ),
  );
}

export async function removeKeys(keys: string[]) {
  keys.forEach((k) => queued.delete(k));
  try {
    await AsyncStorage.multiRemove(keys);
  } catch {
    logger.error('Offline', 'Could not clear saved copies');
  }
}

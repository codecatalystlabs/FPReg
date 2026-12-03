import type { User } from '../types';

/**
 * The signed-in account, as the offline layer needs it (to key what it stores and to label
 * entries recorded on this phone). Set by the auth store; read here so this layer never
 * imports the auth store itself.
 */
let current: User | null = null;

export function setOfflineUser(user: User | null) {
  current = user;
}

export function offlineUser(): User | null {
  return current;
}

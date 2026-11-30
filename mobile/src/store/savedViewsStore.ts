import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../constants';
import { logger } from '../utils/logger';
import type { FilterState } from '../utils/filters';

/** A named set of filters a person keeps for a list ("Adolescents this month"). */
export interface SavedView {
  id: string;
  name: string;
  filters: FilterState;
  /** The search term saved with the filters, if there was one */
  search?: string;
}

/** A list keeps at most this many; the oldest makes room for a new one. */
export const MAX_SAVED_VIEWS = 12;

interface SavedViewsStore {
  /** Whose views these are; a different user signing in starts from their own. */
  ownerId: string | null;
  /** Views per list screen ("submissions", "users"), newest first */
  lists: Record<string, SavedView[]>;

  load: (userId: string) => Promise<void>;
  /** Saving under a name that is already used replaces that view. */
  save: (listId: string, name: string, filters: FilterState, search?: string) => void;
  remove: (listId: string, id: string) => void;
}

const storageKey = (userId: string) => `${STORAGE_KEYS.SAVED_VIEWS}_${userId}`;

function persist(userId: string | null, lists: Record<string, SavedView[]>) {
  if (!userId) return;
  AsyncStorage.setItem(storageKey(userId), JSON.stringify(lists)).catch(() => {
    logger.error('SavedViews', 'Could not store saved views');
  });
}

/**
 * Saved filter views, kept on this device for each person. They are a convenience, not
 * records: nothing is sent to the server, and they do not follow the person to another phone.
 */
export const useSavedViewsStore = create<SavedViewsStore>((set, get) => ({
  ownerId: null,
  lists: {},

  load: async (userId) => {
    if (get().ownerId === userId) return;
    set({ ownerId: userId, lists: {} });
    try {
      const raw = await AsyncStorage.getItem(storageKey(userId));
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (get().ownerId === userId && parsed && typeof parsed === 'object') {
        set({ lists: parsed as Record<string, SavedView[]> });
      }
    } catch {
      logger.error('SavedViews', 'Could not read saved views');
    }
  },

  save: (listId, name, filters, search) => {
    const clean = name.trim();
    if (!clean) return;
    const others = (get().lists[listId] || []).filter((v) => v.name.toLowerCase() !== clean.toLowerCase());
    const view: SavedView = { id: `${Date.now()}`, name: clean, filters, search: search || undefined };
    const lists = { ...get().lists, [listId]: [view, ...others].slice(0, MAX_SAVED_VIEWS) };
    set({ lists });
    persist(get().ownerId, lists);
  },

  remove: (listId, id) => {
    const lists = { ...get().lists, [listId]: (get().lists[listId] || []).filter((v) => v.id !== id) };
    set({ lists });
    persist(get().ownerId, lists);
  },
}));

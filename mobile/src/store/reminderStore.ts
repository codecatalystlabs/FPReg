import { create } from 'zustand';
import { remindersApi } from '../api/reminders';
import { logger } from '../utils/logger';
import type { ReminderPreference, ReminderState } from '../types';

interface ReminderStore {
  /** Whose reminders these are; a different user signing in starts from empty. */
  ownerId: string | null;
  state: ReminderState | null;
  status: 'idle' | 'loading' | 'ready' | 'error';

  load: (userId: string) => Promise<void>;
  /** Throws when the schedule could not be saved, so the form can say so. */
  save: (preference: ReminderPreference) => Promise<void>;
  /** Throws when the reminder could not be hidden. */
  dismiss: () => Promise<void>;
}

/**
 * Report reminders shared by the Home bell, the Home card and the Reminders screens.
 * The server decides what is outstanding and whether to remind now; this only holds its answer.
 */
export const useReminderStore = create<ReminderStore>((set, get) => ({
  ownerId: null,
  state: null,
  status: 'idle',

  load: async (userId) => {
    if (get().ownerId !== userId) set({ ownerId: userId, state: null, status: 'loading' });
    else if (!get().state) set({ status: 'loading' });
    try {
      const state = await remindersApi.get();
      if (get().ownerId === userId) set({ state, status: 'ready' });
    } catch {
      logger.error('Reminders', 'Load failed');
      // Keep reminders already on screen; only an empty list turns into the error state
      if (get().ownerId === userId && !get().state) set({ status: 'error' });
    }
  },

  save: async (preference) => {
    const state = await remindersApi.savePreferences(preference);
    set({ state, status: 'ready' });
  },

  dismiss: async () => {
    const state = await remindersApi.dismiss();
    set({ state, status: 'ready' });
  },
}));

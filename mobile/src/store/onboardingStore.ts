import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../constants';
import { logger } from '../utils/logger';

/** The tab the app opens on after the welcome screen's main action. */
export type Landing = 'NewEntry' | 'Submissions' | 'Team' | null;

interface Saved {
  introSeen: boolean;
  welcomed: string[];
}

interface OnboardingState extends Saved {
  /** Where to land once the signed-in app mounts; read once, then cleared */
  landing: Landing;

  /** Reads what this device has already shown. Never throws: a failed read shows the introduction again. */
  hydrate: () => Promise<void>;
  /** The introduction has been read or skipped. */
  completeIntro: () => void;
  /** This account has seen its welcome on this device. */
  completeWelcome: (userId: string, landing?: Landing) => void;
  /**
   * Someone already signed in when the app opened has been using it: they are shown neither
   * the introduction nor a welcome.
   */
  settleReturningUser: (userId: string) => void;
  clearLanding: () => void;
}

/**
 * First-run state, per device.
 *
 * - The introduction is shown once, before the first sign-in on this device.
 * - The welcome is shown once per account, after that account's first sign-in on this device.
 *
 * Both can be read again from the Guide tab, so nothing here is lost by skipping.
 */
export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  introSeen: false,
  welcomed: [],
  landing: null,

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.ONBOARDING);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<Saved>;
      set({
        introSeen: saved.introSeen === true,
        welcomed: Array.isArray(saved.welcomed) ? saved.welcomed.filter((id) => typeof id === 'string') : [],
      });
    } catch {
      logger.error('Onboarding', 'Could not read first-run state');
    }
  },

  completeIntro: () => {
    if (get().introSeen) return;
    set({ introSeen: true });
    persist(get());
  },

  completeWelcome: (userId, landing = null) => {
    const welcomed = get().welcomed.includes(userId) ? get().welcomed : [...get().welcomed, userId];
    set({ welcomed, introSeen: true, landing });
    persist(get());
  },

  settleReturningUser: (userId) => {
    const { introSeen, welcomed } = get();
    if (introSeen && welcomed.includes(userId)) return;
    set({ introSeen: true, welcomed: welcomed.includes(userId) ? welcomed : [...welcomed, userId] });
    persist(get());
  },

  clearLanding: () => set({ landing: null }),
}));

/** Best effort: if the write fails the screens are shown once more, which costs one tap on Skip. */
function persist({ introSeen, welcomed }: Saved) {
  AsyncStorage.setItem(STORAGE_KEYS.ONBOARDING, JSON.stringify({ introSeen, welcomed })).catch(() => {
    logger.error('Onboarding', 'Could not save first-run state');
  });
}

/**
 * Motion for FP Register.
 *
 * Thesis: the blue "bead" in the tab bar is the one authored piece of motion: it stretches
 * towards the tab you tap and inks each icon it passes. Everything else is feedback (a control
 * gives under the finger), continuity (a sheet rises, a section grows in place) or state
 * (a skeleton resolves into content). Nothing makes a nurse wait: routine changes finish in
 * 180–280 ms, and entrances start from content that is already laid out.
 *
 * Reduce Motion: movement is dropped, opacity and colour changes stay. Components read
 * `useReducedMotion()` from react-native-reanimated and branch on it.
 */
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Easing } from 'react-native-reanimated';

export const duration = {
  /** Press feedback */
  instant: 120,
  /** Small state changes: a tick, a colour */
  fast: 180,
  /** Routine transitions: a thumb sliding, a section opening */
  base: 240,
  /** Overlays and sheets */
  slow: 320,
  /** The few authored entrances: sign-in, the saved-entry confirmation */
  focal: 560,
} as const;

export const easing = {
  /** Confident arrival: fast start, long settle */
  out: Easing.bezier(0.16, 1, 0.3, 1),
  /** The web app's --ease-standard */
  standard: Easing.bezier(0.2, 0, 0, 1),
  /** Exits */
  in: Easing.bezier(0.4, 0, 1, 1),
} as const;

/** Springs are given as perceptual duration + damping ratio, so they stay readable. */
export const springs = {
  /** A control under the finger */
  press: { duration: 220, dampingRatio: 0.8 },
  /** A thumb, a tick, an icon settling: one small overshoot */
  snappy: { duration: 320, dampingRatio: 0.72 },
  /** The leading edge of the tab bead */
  beadLead: { duration: 300, dampingRatio: 0.74 },
  /** The trailing edge: slower, so the bead stretches before it lets go */
  beadTrail: { duration: 460, dampingRatio: 0.86 },
  /** Sheets and cards arriving */
  settle: { duration: 420, dampingRatio: 0.9 },
} as const;

/** Rows of a list that has just loaded arrive one after another; the total delay is capped. */
export const stagger = { step: 36, max: 8 } as const;

export function staggerDelay(index: number): number {
  return Math.min(index, stagger.max) * stagger.step;
}

type HapticKind = 'select' | 'light' | 'success' | 'warning' | 'error';

/** A tap you can feel. Silent on the web and on devices without a haptic engine. */
export function haptic(kind: HapticKind = 'select'): void {
  if (Platform.OS === 'web') return;
  const run =
    kind === 'select'
      ? Haptics.selectionAsync()
      : kind === 'light'
        ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        : Haptics.notificationAsync(
            kind === 'success'
              ? Haptics.NotificationFeedbackType.Success
              : kind === 'warning'
                ? Haptics.NotificationFeedbackType.Warning
                : Haptics.NotificationFeedbackType.Error,
          );
  run.catch(() => {});
}

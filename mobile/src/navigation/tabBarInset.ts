import { useNavigationState } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EdgeInsets } from 'react-native-safe-area-context';

/** The floating tab bar's box. MainNavigator draws it from these; scenes pad for it. */
export const TAB_BAR_HEIGHT = 64;
const MIN_BOTTOM_GAP = 12;
const GAP_ABOVE_BAR = 12;

/** Distance from the bottom of the screen to the bottom of the bar. */
export function getFloatingTabBarOffset(insets: Pick<EdgeInsets, 'bottom'>): number {
  return Math.max(MIN_BOTTOM_GAP, insets.bottom + 6);
}

/** Space the floating tab bar takes at the bottom of a tab scene. */
export function getFloatingTabBarBottomInset(insets: Pick<EdgeInsets, 'bottom'>): number {
  return getFloatingTabBarOffset(insets) + TAB_BAR_HEIGHT + GAP_ABOVE_BAR;
}

/**
 * Bottom padding for a screen's scroll content. On a tab, content scrolls under the floating
 * bar, so the last item needs room to clear it; on a pushed screen it only clears the
 * system gesture area. Some screens (New entry, Users) are shown both ways.
 */
export function useBottomSpace(): number {
  const insets = useSafeAreaInsets();
  const inTabs = useNavigationState((s) => s.type === 'tab');
  return inTabs ? getFloatingTabBarBottomInset(insets) + 8 : insets.bottom + 24;
}

import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  SharedValue,
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { colors, duration, easing, fonts, haptic, radii, shadows, spacing, springs } from '../theme';
import { TAB_BAR_HEIGHT, getFloatingTabBarOffset } from './tabBarInset';

/** The bar stops growing on tablets instead of stretching edge to edge. */
const TAB_BAR_MAX_WIDTH = 560;
const BAR_PADDING = 6;
const BEAD_HEIGHT = 32;
const BEAD_MAX_WIDTH = 52;
const BEAD_TOP = 7;
/** Canvas colour with no alpha, for the fade that content scrolls under */
const CANVAS_CLEAR = 'rgba(240,242,245,0)';

/** A tab added without an entry in the icon map still draws */
const FALLBACK_ICON: [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap] = ['ellipse', 'ellipse-outline'];

export type TabIcons = Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]>;

/**
 * The floating navigation bar. White, as the owner asked: the only colour on it is the bead
 * that marks the current place.
 *
 * The bead is drawn from two points, a leading and a trailing edge, each on its own spring.
 * Tap a tab and the leading edge leaves first, so the bead stretches towards the target,
 * thins slightly as it stretches, then lets go and settles. Every icon the bead covers on the
 * way is inked white and filled, and returns to its outline once the bead has passed.
 */
export function AnimatedTabBar({ state, descriptors, navigation, insets, icons }: BottomTabBarProps & { icons: TabIcons }) {
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const side = Math.max(spacing.lg, (width - TAB_BAR_MAX_WIDTH) / 2);
  const barWidth = width - side * 2;
  const count = state.routes.length;
  const tabWidth = (barWidth - BAR_PADDING * 2) / count;
  const beadWidth = Math.min(BEAD_MAX_WIDTH, tabWidth - 8);
  const centreOf = (i: number) => BAR_PADDING + tabWidth * (i + 0.5);
  const offset = getFloatingTabBarOffset(insets);

  const lead = useSharedValue(centreOf(state.index));
  const trail = useSharedValue(centreOf(state.index));
  const laidOut = useRef({ tabWidth, count });

  useEffect(() => {
    const target = centreOf(state.index);
    // A rotation or a change of role re-lays the bar: the bead is simply placed, not flown
    const relaid = laidOut.current.tabWidth !== tabWidth || laidOut.current.count !== count;
    laidOut.current = { tabWidth, count };
    if (reduced || relaid) {
      lead.value = target;
      trail.value = target;
      return;
    }
    lead.value = withSpring(target, springs.beadLead);
    trail.value = withSpring(target, springs.beadTrail);
  }, [state.index, tabWidth, count, reduced]);

  // The bar steps aside for the keyboard: on a form it would otherwise sit on the fields
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const away = useSharedValue(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  useEffect(() => {
    away.value = withTiming(keyboardOpen ? 1 : 0, {
      duration: keyboardOpen ? duration.fast : duration.base,
      easing: keyboardOpen ? easing.in : easing.out,
    });
  }, [keyboardOpen]);

  // The bar rises into place once, when the signed-in app first appears
  const risen = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    risen.value = withSpring(1, springs.settle);
  }, []);

  const travel = TAB_BAR_HEIGHT + offset + 24;
  const barStyle = useAnimatedStyle(() => {
    const hidden = Math.max(away.value, 1 - risen.value);
    return {
      opacity: 1 - away.value,
      transform: [{ translateY: reduced ? 0 : hidden * travel }],
    };
  }, [reduced, travel]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: 1 - away.value }));

  const beadStyle = useAnimatedStyle(() => {
    const from = Math.min(lead.value, trail.value);
    const stretch = Math.abs(lead.value - trail.value);
    return {
      left: from - beadWidth / 2,
      width: beadWidth + stretch,
      // A stretched bead thins, as a drop does when it is pulled
      transform: [{ scaleY: 1 - Math.min(stretch / tabWidth, 1) * 0.18 }],
    };
  }, [beadWidth, tabWidth]);

  return (
    <>
      {/* Lists scroll under the bar and fade into the canvas instead of being cut off above it */}
      <Animated.View style={[styles.fade, { height: offset + TAB_BAR_HEIGHT + 28 }, fadeStyle]}>
        <LinearGradient colors={[CANVAS_CLEAR, colors.bg, colors.bg]} locations={[0, 0.5, 1]} style={styles.fill} />
      </Animated.View>

      <Animated.View
        accessibilityRole="tablist"
        style={[
          styles.bar,
          { left: side, right: side, bottom: offset, pointerEvents: keyboardOpen ? 'none' : 'auto' },
          barStyle,
        ]}
      >
        <Animated.View style={[styles.bead, beadStyle]} />
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : options.title ?? route.name;

          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              haptic('select');
              navigation.navigate(route.name, route.params);
            }
          };

          return (
            <TabItem
              key={route.key}
              label={label}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? options.title ?? label}
              icon={icons[route.name] ?? FALLBACK_ICON}
              focused={focused}
              centre={centreOf(index)}
              reach={beadWidth / 2}
              lead={lead}
              trail={trail}
              onPress={onPress}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            />
          );
        })}
      </Animated.View>
    </>
  );
}

interface ItemProps {
  label: string;
  accessibilityLabel: string;
  icon: [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap];
  focused: boolean;
  /** This tab's centre, in the bar's coordinates */
  centre: number;
  /** Half the bead's resting width: how close the bead must be to ink the icon */
  reach: number;
  lead: SharedValue<number>;
  trail: SharedValue<number>;
  onPress: () => void;
  onLongPress: () => void;
}

function TabItem({ label, accessibilityLabel, icon, focused, centre, reach, lead, trail, onPress, onLongPress }: ItemProps) {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);

  // 0 when the bead is elsewhere, 1 when it covers this icon. Read straight from the two edges,
  // so an icon the bead only passes over is inked for exactly as long as it is covered.
  const ink = useDerivedValue(() => {
    const from = Math.min(lead.value, trail.value);
    const to = Math.max(lead.value, trail.value);
    const gap = Math.max(from - centre, centre - to, 0);
    return Math.max(0, 1 - gap / reach);
  }, [centre, reach]);

  const iconWrap = useAnimatedStyle(() => {
    const lift = reduced ? 0 : ink.value;
    return { transform: [{ scale: (1 + 0.1 * lift) * (1 - 0.14 * pressed.value) }] };
  }, [reduced]);
  const outline = useAnimatedStyle(() => ({ opacity: 1 - ink.value }));
  const filled = useAnimatedStyle(() => ({ opacity: ink.value }));
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(ink.value, [0, 1], [colors.textMuted, colors.text]),
  }));

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => {
        pressed.value = withTiming(1, { duration: duration.instant });
      }}
      onPressOut={() => {
        pressed.value = withSpring(0, springs.snappy);
      }}
      style={styles.item}
    >
      <Animated.View style={[styles.icon, iconWrap]}>
        <Animated.View style={[styles.glyph, outline]}>
          <Ionicons name={icon[1]} size={20} color={colors.textStrong} />
        </Animated.View>
        <Animated.View style={[styles.glyph, filled]}>
          <Ionicons name={icon[0]} size={20} color={colors.textInverse} />
        </Animated.View>
      </Animated.View>
      <Animated.Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.label, labelStyle]}>
        {label}
      </Animated.Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' },
  fill: { flex: 1 },
  bar: {
    position: 'absolute',
    flexDirection: 'row',
    height: TAB_BAR_HEIGHT,
    paddingHorizontal: BAR_PADDING,
    borderRadius: radii.bar,
    backgroundColor: colors.surface,
    ...shadows.floating,
  },
  bead: {
    position: 'absolute',
    top: BEAD_TOP,
    height: BEAD_HEIGHT,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    pointerEvents: 'none',
    ...shadows.bead,
  },
  item: { flex: 1, alignItems: 'center', paddingTop: BEAD_TOP },
  icon: { width: BEAD_MAX_WIDTH, height: BEAD_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  glyph: { position: 'absolute' },
  label: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, marginTop: 3 },
});

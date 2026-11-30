import React, { useEffect } from 'react';
import { View, StyleSheet, StyleProp, ViewStyle, DimensionValue } from 'react-native';
import Animated, {
  Easing,
  SharedValue,
  cancelAnimation,
  makeMutable,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, radii } from '../theme';

/**
 * The web app's skeleton loader (`.skeleton` in web/static/css/style.css), natively:
 * a pill in --skeleton with a band of --skeleton-shine sweeping left to right every 1.4 s,
 * ease-in-out. The band spans the block's own width, exactly like the web's
 * `background-size: 200% 100%`.
 *
 * Every block reads one shared clock, so a screen full of them shimmers as one surface.
 * The clock only runs while at least one block is mounted.
 */
const SWEEP_MS = 1400;
let sharedClock: SharedValue<number> | null = null;
let mounted = 0;

/** Created the first time a block renders, once the animation runtime is certainly up. */
function getClock(): SharedValue<number> {
  if (!sharedClock) sharedClock = makeMutable(0);
  return sharedClock;
}

function retain() {
  const clock = getClock();
  mounted += 1;
  if (mounted === 1) {
    clock.value = 0;
    clock.value = withRepeat(withTiming(1, { duration: SWEEP_MS, easing: Easing.inOut(Easing.ease) }), -1, false);
  }
}

function release() {
  mounted -= 1;
  if (mounted === 0) cancelAnimation(getClock());
}

type Tone = 'default' | 'onPrimary';

const tones: Record<Tone, { base: string; shine: string; clear: string }> = {
  default: { base: colors.skeleton, shine: colors.skeletonShine, clear: 'rgba(247,248,250,0)' },
  onPrimary: { base: colors.skeletonOnPrimary, shine: colors.skeletonOnPrimaryShine, clear: 'rgba(255,255,255,0)' },
};

interface Props {
  width?: DimensionValue;
  /** The web's default bar is 10px; 12 reads better at phone distance, as on the web dashboard */
  height?: number;
  radius?: number;
  /** `onPrimary` for blocks drawn on the blue Today card */
  tone?: Tone;
  style?: StyleProp<ViewStyle>;
}

export function Skeleton({ width = '100%', height = 12, radius = radii.full, tone = 'default', style }: Props) {
  const reduced = useReducedMotion();
  const blockWidth = useSharedValue(0);
  const clock = getClock();
  const t = tones[tone];

  useEffect(() => {
    if (reduced) return;
    retain();
    return release;
  }, [reduced]);

  // The gradient tile is twice the block's width and travels one tile per cycle: the shine
  // crosses the block in the first half and the block rests in its base colour for the second.
  const sweep = useAnimatedStyle(() => ({
    width: blockWidth.value * 2,
    transform: [{ translateX: (clock.value * 2 - 1) * blockWidth.value }],
  }));

  return (
    <View
      onLayout={(e) => {
        blockWidth.value = e.nativeEvent.layout.width;
      }}
      style={[styles.block, { width, height, borderRadius: radius, backgroundColor: t.base }, style]}
    >
      {!reduced && (
        <Animated.View style={[styles.sweep, sweep]}>
          <LinearGradient
            colors={[t.clear, t.shine, t.clear]}
            locations={[0.25, 0.5, 0.75]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.fill}
          />
        </Animated.View>
      )}
    </View>
  );
}

/**
 * Wraps a group of skeleton blocks. Screen readers hear one "Loading…" announcement
 * instead of a pile of unlabelled shapes.
 */
export function SkeletonGroup({
  label,
  style,
  children,
}: {
  label: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} style={style}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.groupInner}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { overflow: 'hidden' },
  sweep: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  fill: { flex: 1 },
  groupInner: { flexGrow: 1 },
});

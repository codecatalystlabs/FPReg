import React, { useEffect, useRef, useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { duration, easing, staggerDelay } from '../theme';

/**
 * Content arriving: it fades up a short way. `index` staggers siblings of a list that has
 * just loaded (the delay is capped, so row 30 does not wait a second). With Reduce Motion
 * on, the content is simply there.
 *
 * Driven by a shared value rather than a layout animation, so it behaves the same on
 * Android, iOS and in lists that recycle their rows.
 */
export function Reveal({
  children,
  index = 0,
  delay = 0,
  rise = 10,
  ms,
  style,
}: {
  children: React.ReactNode;
  index?: number;
  delay?: number;
  /** Distance travelled, in points. 0 fades in place. */
  rise?: number;
  /** Length of the entrance. Defaults to a routine transition. */
  ms?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const arrived = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    arrived.value = withDelay(
      delay + staggerDelay(index),
      withTiming(1, { duration: ms ?? (rise === 0 ? duration.base : duration.slow), easing: easing.out }),
    );
  }, []);

  const entrance = useAnimatedStyle(() => ({
    opacity: arrived.value,
    transform: [{ translateY: (1 - arrived.value) * rise }],
  }));

  return <Animated.View style={[style, entrance]}>{children}</Animated.View>;
}

/**
 * A region that grows open and closed in place. The content is measured once and stays
 * mounted, so opening is one height animation rather than a jump.
 */
export function Collapsible({ open, children }: { open: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const height = useSharedValue(0);
  const progress = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(open ? 1 : 0, {
      duration: reduced ? 0 : open ? duration.slow : duration.base,
      easing: open ? easing.out : easing.standard,
    });
  }, [open, reduced]);

  const style = useAnimatedStyle(() => ({
    height: height.value * progress.value,
    opacity: progress.value,
  }));

  return (
    <Animated.View style={[styles.clip, style]}>
      <View
        style={styles.measured}
        onLayout={(e) => {
          height.value = e.nativeEvent.layout.height;
        }}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      >
        {children}
      </View>
    </Animated.View>
  );
}

/**
 * A count that runs up to its value when it changes, so a new total reads as a change and
 * not as a redraw. Screen readers get the final value from the caller's own label.
 */
export function useCountUp(value: number, ms = 640): number {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const from = useRef(reduced ? value : 0);

  useEffect(() => {
    if (reduced || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = from.current;
    const began = Date.now();
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - began) / ms);
      // Exponential ease-out: most of the distance is covered at once, the last digits settle
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      const next = Math.round(start + (value - start) * eased);
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced, ms]);

  return shown;
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  measured: { position: 'absolute', left: 0, right: 0, top: 0 },
});

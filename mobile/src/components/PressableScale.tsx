import React from 'react';
import { Pressable, PressableProps, StyleProp, ViewStyle, GestureResponderEvent } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { duration, springs } from '../theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props extends Omit<PressableProps, 'style' | 'children'> {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** How far the control gives under the finger. Large surfaces move less than small ones. */
  scaleTo?: number;
  /** Background at rest and while pressed. Both are needed, or neither. */
  tint?: { rest: string; pressed: string };
}

/**
 * A pressable that gives under the finger and springs back: scale on the UI thread, plus an
 * optional background tint. With Reduce Motion on, only the tint changes.
 */
export function PressableScale({ children, style, scaleTo = 0.97, tint, onPressIn, onPressOut, disabled, ...rest }: Props) {
  const reduced = useReducedMotion();
  const pressed = useSharedValue(0);

  const animated = useAnimatedStyle(() => {
    const scale = reduced ? 1 : 1 - (1 - scaleTo) * pressed.value;
    return tint
      ? { transform: [{ scale }], backgroundColor: interpolateColor(pressed.value, [0, 1], [tint.rest, tint.pressed]) }
      : { transform: [{ scale }] };
  }, [reduced, scaleTo, tint?.rest, tint?.pressed]);

  const handleIn = (e: GestureResponderEvent) => {
    pressed.value = withTiming(1, { duration: duration.instant });
    onPressIn?.(e);
  };
  const handleOut = (e: GestureResponderEvent) => {
    pressed.value = withSpring(0, springs.press);
    onPressOut?.(e);
  };

  return (
    <AnimatedPressable {...rest} disabled={disabled} onPressIn={handleIn} onPressOut={handleOut} style={[style, animated]}>
      {children}
    </AnimatedPressable>
  );
}

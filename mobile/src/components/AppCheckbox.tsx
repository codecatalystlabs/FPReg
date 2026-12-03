import React, { useEffect, useRef } from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { colors, duration, fonts, haptic, radii, sizes, spacing, springs, typography } from '../theme';

interface Props {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  helpText?: string;
  disabled?: boolean;
  /** Renders as a pill chip that takes its natural width, for short codes laid out in a wrapping row */
  compact?: boolean;
}

export function AppCheckbox({ label, value, onChange, helpText, disabled, compact }: Props) {
  const reduced = useReducedMotion();
  // 0 unticked, 1 ticked: the box fills and the tick lands with one small overshoot
  const checked = useSharedValue(value ? 1 : 0);
  const pop = useSharedValue(1);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced) {
      checked.value = value ? 1 : 0;
      return;
    }
    checked.value = value ? withSpring(1, springs.snappy) : withTiming(0, { duration: duration.instant });
    if (value) pop.value = withSequence(withTiming(0.86, { duration: 70 }), withSpring(1, springs.snappy));
  }, [value, reduced]);

  const boxStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(checked.value, [0, 1], [colors.inputBg, colors.primary]),
    borderColor: interpolateColor(checked.value, [0, 1], [colors.inputBorder, colors.primary]),
    transform: [{ scale: pop.value }],
  }));
  const tickStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, checked.value)),
    transform: [{ scale: 0.5 + 0.5 * checked.value }],
  }));
  const chipIconStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  const a11y = {
    accessibilityRole: 'checkbox' as const,
    accessibilityLabel: label,
    accessibilityHint: helpText,
    accessibilityState: { checked: value, disabled: !!disabled },
    disabled: !!disabled,
    onPress: () => {
      haptic('select');
      onChange(!value);
    },
  };

  if (compact) {
    return (
      <Pressable
        {...a11y}
        style={({ pressed }) => [
          styles.chip,
          pressed && styles.chipPressed,
          value && styles.chipChecked,
          disabled && styles.chipDisabled,
        ]}
      >
        <Animated.View style={chipIconStyle}>
          <Ionicons
            name={value ? 'checkbox' : 'square-outline'}
            size={18}
            color={disabled ? colors.textDisabled : value ? colors.primary : colors.inputBorder}
          />
        </Animated.View>
        <Text
          numberOfLines={2}
          style={[styles.chipText, value && styles.chipTextChecked, disabled && styles.textDisabled]}
        >
          {label}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable {...a11y} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      {disabled ? (
        <View style={[styles.box, styles.boxDisabled]}>
          {value && <Ionicons name="checkmark" size={16} color={colors.textDisabled} />}
        </View>
      ) : (
        <Animated.View style={[styles.box, boxStyle]}>
          <Animated.View style={tickStyle}>
            <Ionicons name="checkmark" size={16} color={colors.textInverse} />
          </Animated.View>
        </Animated.View>
      )}
      <View style={styles.textContainer}>
        <Text style={[styles.label, disabled && styles.textDisabled]}>{label}</Text>
        {helpText && <Text style={styles.help}>{helpText}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.control,
    paddingVertical: spacing.sm,
    // The pressed tint reaches a little past the text without moving it
    marginHorizontal: -spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
  },
  rowPressed: { backgroundColor: colors.surfaceSubtle },
  box: {
    width: 22,
    height: 22,
    borderRadius: radii.sm,
    borderWidth: 1.5,
    borderColor: colors.inputBorder,
    backgroundColor: colors.inputBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxDisabled: { backgroundColor: colors.inputDisabledBg, borderColor: colors.borderStrong },
  textContainer: { flex: 1, minWidth: 0 },
  label: { ...typography.body, color: colors.text },
  help: { ...typography.bodySmall, color: colors.textMuted, marginTop: 2 },
  textDisabled: { color: colors.textDisabled },

  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    maxWidth: '100%',
    paddingVertical: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.md + 2,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  chipPressed: { backgroundColor: colors.surfaceSubtle },
  chipChecked: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  chipDisabled: { backgroundColor: colors.inputDisabledBg, borderColor: colors.border },
  chipText: { ...typography.body, color: colors.text, flexShrink: 1 },
  chipTextChecked: { fontFamily: fonts.medium, color: colors.primaryText },
});

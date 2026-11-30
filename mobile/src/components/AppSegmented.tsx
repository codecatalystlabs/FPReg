import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { FieldLabel, FieldMessage } from './AppInput';
import { colors, duration, fonts, haptic, numeric, radii, sizes, spacing, springs, typography, shadows } from '../theme';

export interface SegmentOption {
  value: string;
  label: string;
  /** Read out instead of a label that is an abbreviation or a range */
  spoken?: string;
}

interface Props {
  label: string;
  options: SegmentOption[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  helpText?: string;
  required?: boolean;
  /** Tapping the selected option clears it. For answers that may be left blank. */
  allowDeselect?: boolean;
}

const PAD = 3;
const GAP = 2;
const BORDER = 1;

/**
 * One-tap choice between a few short options (sex, visit type, age group).
 * One white thumb slides between the options instead of each option switching on and off.
 */
export function AppSegmented({ label, options, value, onChange, error, helpText, required, allowDeselect }: Props) {
  const reduced = useReducedMotion();
  const [trackWidth, setTrackWidth] = useState(0);
  const index = options.findIndex((o) => o.value === value);
  /** Four or five options share the row: they give up their side padding to keep their text whole */
  const tight = options.length > 3;
  const optionWidth = trackWidth > 0 ? (trackWidth - BORDER * 2 - PAD * 2 - GAP * (options.length - 1)) / options.length : 0;

  const x = useSharedValue(0);
  const shown = useSharedValue(index >= 0 ? 1 : 0);

  useEffect(() => {
    if (index < 0) {
      shown.value = withTiming(0, { duration: duration.fast });
      return;
    }
    const target = index * (optionWidth + GAP);
    // From no answer to an answer the thumb appears where it is needed; it only slides between answers
    if (reduced || shown.value === 0 || optionWidth === 0) x.value = target;
    else x.value = withSpring(target, springs.snappy);
    shown.value = withTiming(1, { duration: duration.fast });
  }, [index, optionWidth, reduced]);

  const thumb = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: x.value }, { scale: reduced ? 1 : 0.92 + 0.08 * shown.value }],
  }));

  return (
    <View style={styles.container}>
      <FieldLabel label={label} required={required} />
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={required ? `${label}, required` : label}
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
        style={[styles.track, !!error && styles.trackError]}
      >
        {optionWidth > 0 && <Animated.View style={[styles.thumb, { width: optionWidth }, thumb]} />}
        {options.map((opt) => {
          const selected = opt.value === value;
          return (
            <Pressable
              key={opt.value}
              accessibilityRole="radio"
              accessibilityLabel={opt.spoken ?? opt.label}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => {
                const next = selected ? (allowDeselect ? '' : opt.value) : opt.value;
                if (next !== value) haptic('select');
                onChange(next);
              }}
              style={({ pressed }) => [styles.option, tight && styles.optionTight, pressed && !selected && styles.optionPressed]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit={tight}
                minimumFontScale={0.85}
                style={[styles.optionText, selected && styles.optionTextSelected]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <FieldMessage error={error} helpText={helpText} />
    </View>
  );
}

const styles = StyleSheet.create({
  // No outer margin: the parent's gap spaces fields
  container: {},
  track: {
    flexDirection: 'row',
    gap: GAP,
    padding: PAD,
    minHeight: sizes.control,
    borderRadius: radii.full,
    backgroundColor: colors.fill,
    borderWidth: BORDER,
    borderColor: colors.borderStrong,
  },
  trackError: { borderColor: colors.danger },
  thumb: {
    position: 'absolute',
    left: PAD,
    top: PAD,
    bottom: PAD,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    pointerEvents: 'none',
    ...shadows.card,
  },
  option: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full,
  },
  optionTight: { paddingHorizontal: 2 },
  optionPressed: { backgroundColor: colors.fillPressed },
  optionText: { ...typography.body, fontFamily: fonts.semibold, ...numeric, color: colors.textStrong },
  optionTextSelected: { color: colors.primaryText },
});

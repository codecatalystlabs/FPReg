import React from 'react';
import { Text, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, fonts, haptic, radii, spacing, typography } from '../theme';

interface Props {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** radio: one of a set (a tick shows on the chosen one). checkbox: any number. */
  kind?: 'radio' | 'checkbox';
  /** A count shown after the label, e.g. how many entries the option would give */
  count?: number;
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
}

/**
 * A pill for choosing filter options in a wrapping row. Chosen options turn light blue with
 * a tick, so the choice never rests on colour alone.
 */
export function OptionChip({ label, selected, onPress, kind = 'checkbox', count, icon, disabled }: Props) {
  return (
    <Pressable
      accessibilityRole={kind}
      accessibilityLabel={count != null ? `${label}, ${count.toLocaleString('en-GB')}` : label}
      accessibilityState={{ checked: selected, selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        haptic('select');
        onPress();
      }}
      hitSlop={{ top: 2, bottom: 2 }}
      style={({ pressed }) => [
        styles.chip,
        pressed && styles.pressed,
        selected && styles.selected,
        selected && pressed && styles.selectedPressed,
        disabled && styles.disabled,
      ]}
    >
      {selected ? (
        <Ionicons name="checkmark" size={16} color={colors.primaryText} />
      ) : (
        icon && <Ionicons name={icon} size={16} color={disabled ? colors.textDisabled : colors.textStrong} />
      )}
      <Text style={[styles.text, selected && styles.textSelected, disabled && styles.textDisabled]} numberOfLines={2}>
        {label}
      </Text>
      {count != null && (
        <View style={[styles.count, selected && styles.countSelected]}>
          <Text style={[styles.countText, selected && styles.countTextSelected]}>{count.toLocaleString('en-GB')}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    maxWidth: '100%',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.surfaceSubtle },
  selected: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  selectedPressed: { backgroundColor: colors.heat1 },
  disabled: { backgroundColor: colors.inputDisabledBg, borderColor: colors.border },
  text: { ...typography.body, color: colors.text, flexShrink: 1 },
  textSelected: { fontFamily: fonts.semibold, color: colors.primaryText },
  textDisabled: { color: colors.textDisabled },
  count: { minWidth: 22, paddingHorizontal: 6, borderRadius: radii.full, backgroundColor: colors.fill, alignItems: 'center' },
  countSelected: { backgroundColor: colors.surface },
  countText: { ...typography.caption, fontVariant: ['tabular-nums'], color: colors.textStrong, lineHeight: 18 },
  countTextSelected: { color: colors.primaryText },
});

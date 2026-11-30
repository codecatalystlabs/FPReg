import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, radii, typography } from '../theme';

type Variant = 'success' | 'warning' | 'danger' | 'accent' | 'neutral';

interface Props {
  label: string;
  variant?: Variant;
  /** Leading dot in the variant's solid colour, as on the web app's visit-type pills */
  dot?: boolean;
}

const variantMap: Record<Variant, { bg: string; text: string; solid: string }> = {
  success: { bg: colors.successLight, text: colors.successText, solid: colors.success },
  warning: { bg: colors.warningLight, text: colors.warningText, solid: colors.warning },
  danger: { bg: colors.dangerLight, text: colors.dangerText, solid: colors.danger },
  accent: { bg: colors.primaryLight, text: colors.primaryText, solid: colors.primary },
  neutral: { bg: colors.fill, text: colors.textStrong, solid: colors.textMuted },
};

export function StatusBadge({ label, variant = 'neutral', dot }: Props) {
  const v = variantMap[variant];
  return (
    <View style={[styles.badge, { backgroundColor: v.bg }]}>
      {dot && <View style={[styles.dot, { backgroundColor: v.solid }]} />}
      <Text style={[styles.text, { color: v.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 24,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.full,
    alignSelf: 'flex-start',
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { ...typography.bodySmallMedium },
});

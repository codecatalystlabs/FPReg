import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { colors, radii, spacing, typography } from '../theme';

interface Props {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  message?: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon = 'document-text-outline', title, message, action }: Props) {
  return (
    <View style={styles.container}>
      <Animated.View entering={ZoomIn.springify(360).dampingRatio(0.7)} style={styles.disc}>
        <Ionicons name={icon} size={26} color={colors.textMuted} />
      </Animated.View>
      <Text style={styles.title}>{title}</Text>
      {message && <Text style={styles.message}>{message}</Text>}
      {action && <View style={styles.action}>{action}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xxl, paddingVertical: spacing.xxxl },
  disc: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: { ...typography.h3, color: colors.text, textAlign: 'center' },
  message: { ...typography.body, color: colors.textSecondary, textAlign: 'center', maxWidth: 300, marginTop: spacing.xs },
  action: { marginTop: spacing.lg },
});

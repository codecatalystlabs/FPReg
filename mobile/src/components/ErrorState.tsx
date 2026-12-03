import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { AppButton } from './AppButton';
import { colors, radii, spacing, typography } from '../theme';

interface Props {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Couldn't load this",
  message = 'Check your connection and try again.',
  onRetry,
}: Props) {
  return (
    <View style={styles.container} accessibilityLiveRegion="polite">
      <Animated.View entering={ZoomIn.springify(360).dampingRatio(0.7)} style={styles.disc}>
        <Ionicons name="cloud-offline-outline" size={26} color={colors.danger} />
      </Animated.View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text}>{message}</Text>
      {onRetry && <AppButton title="Try again" variant="secondary" icon="refresh" onPress={onRetry} style={styles.action} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, backgroundColor: colors.bg },
  disc: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: { ...typography.h3, color: colors.text, textAlign: 'center' },
  text: { ...typography.body, color: colors.textSecondary, textAlign: 'center', maxWidth: 300, marginTop: spacing.xs },
  action: { marginTop: spacing.lg },
});

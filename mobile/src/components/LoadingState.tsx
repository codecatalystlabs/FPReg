import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Skeleton, SkeletonGroup } from './Skeleton';
import { colors, contentColumn, radii, shadows, spacing } from '../theme';

interface Props {
  /** Read out by screen readers while the content loads */
  message?: string;
}

const LINES = [
  ['46%', '82%', '64%'],
  ['58%', '70%', '52%'],
  ['40%', '88%', '60%'],
] as const;

/**
 * Full-screen loading for a screen that has no skeleton of its own: the app's shimmer
 * loader drawn as a few generic cards. Screens with a known layout use the matching
 * shape from SkeletonLayouts instead.
 */
export function LoadingState({ message = 'Loading…' }: Props) {
  return (
    <SkeletonGroup label={message.replace(/…$/, '')} style={styles.container}>
      <View style={contentColumn}>
        {LINES.map((lines, i) => (
          <View key={i} style={styles.card}>
            <Skeleton width={lines[0]} height={16} />
            <Skeleton width={lines[1]} height={12} style={styles.line} />
            <Skeleton width={lines[2]} height={12} style={styles.line} />
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.lg, paddingTop: spacing.sm },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    ...shadows.card,
  },
  line: { marginTop: spacing.md },
});

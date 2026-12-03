import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radii, sizes, spacing, typography, shadows } from '../theme';

interface Props {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  subtitle?: string;
  /** Short reference shown as a pill, such as the paper register's column numbers */
  tag?: string;
  children: React.ReactNode;
}

/** One section of a form: a white card with a round icon, title and optional column reference. */
export function FormSection({ title, icon, subtitle, tag, children }: Props) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.disc}>
          <Ionicons name={icon} size={18} color={colors.textInverse} />
        </View>
        {/* The tag sits beside the title when there is room and drops under it when there is not */}
        <View style={styles.titles}>
          <View style={styles.titleText}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
          </View>
          {tag && (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{tag}</Text>
            </View>
          )}
        </View>
      </View>
      <View style={styles.body}>{children}</View>
    </View>
  );
}

/**
 * A titled group of fields inside a section ("Oral pills (cycles)").
 * `tight` stacks its children without gaps, for runs of checkboxes.
 */
export function FieldGroup({ title, tight, children }: { title: string; tight?: boolean; children: React.ReactNode }) {
  return (
    <View style={[styles.group, tight && styles.groupTight]} accessibilityRole="none">
      <Text style={[styles.groupTitle, tight && styles.groupTitleTight]} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    marginBottom: spacing.lg,
    ...shadows.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  disc: {
    width: sizes.iconDisc,
    height: sizes.iconDisc,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titles: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.md,
    rowGap: spacing.xs,
  },
  titleText: { flexShrink: 1 },
  title: { ...typography.h3, color: colors.text },
  subtitle: { ...typography.bodySmall, color: colors.textMuted },
  tag: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
  },
  tagText: { ...typography.caption, color: colors.primaryText },
  // Controls carry no outer margin: the body and groups space them
  body: { padding: spacing.lg, gap: spacing.lg },
  group: { gap: spacing.lg, marginTop: spacing.sm },
  groupTight: { gap: 0 },
  groupTitle: { ...typography.h4, color: colors.text, marginBottom: -spacing.xs },
  groupTitleTight: { marginBottom: spacing.xs },
});

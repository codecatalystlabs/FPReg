import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Skeleton, SkeletonGroup } from './Skeleton';
import { ENTRY_MARGIN_WIDTH } from './SubmissionListItem';
import { colors, contentColumn, radii, shadows, sizes, spacing } from '../theme';

/**
 * Loading shapes for each screen. Each one mirrors the layout it stands in for (same card,
 * same paddings, same line count), so nothing jumps when the content arrives.
 * Widths vary from row to row, as the web app's skeleton rows do.
 */

const NAME_WIDTHS = ['52%', '44%', '60%', '48%', '56%', '40%'] as const;
const META_WIDTHS = ['72%', '64%', '78%', '60%', '70%', '66%'] as const;

/** One register entry: the serial-number margin, then name, client-number tag and visit facts. */
function EntryRow({ index, grouped, last }: { index: number; grouped?: boolean; last?: boolean }) {
  return (
    <View style={[grouped ? styles.row : styles.card, grouped && !last && styles.rowDivider]}>
      <View style={styles.entryMargin}>
        <Skeleton width={26} height={22} radius={radii.sm} />
        <Skeleton width={34} height={8} style={styles.gapSm} />
      </View>
      <View style={styles.entryMain}>
        <Skeleton width={NAME_WIDTHS[index % NAME_WIDTHS.length]} height={15} />
        <View style={styles.entryTags}>
          <Skeleton width={108} height={20} radius={radii.sm} />
          {index % 3 !== 2 && <Skeleton width={72} height={20} />}
        </View>
        <Skeleton width={META_WIDTHS[index % META_WIDTHS.length]} height={10} style={styles.gapSm} />
      </View>
      <Skeleton width={28} height={28} style={styles.entryArrow} />
    </View>
  );
}

/** Submissions: a column of entry cards. */
export function EntryListSkeleton({ count = 7 }: { count?: number }) {
  return (
    <SkeletonGroup label="Loading submissions" style={styles.list}>
      <View style={contentColumn}>
        <Skeleton width={96} height={10} style={styles.count} />
        {Array.from({ length: count }, (_, i) => (
          <EntryRow key={i} index={i} />
        ))}
      </View>
    </SkeletonGroup>
  );
}

/** Dashboard: today's entries as rows inside one card. */
export function EntryRowsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <SkeletonGroup label="Loading today's entries" style={styles.groupCard}>
      {Array.from({ length: count }, (_, i) => (
        <EntryRow key={i} index={i} grouped last={i === count - 1} />
      ))}
    </SkeletonGroup>
  );
}

/** Dashboard: the Today card's count, mix bar and legend, drawn for the blue surface. */
export function TodaySkeleton() {
  return (
    <SkeletonGroup label="Loading today's entries">
      <View style={styles.todayCount}>
        <Skeleton tone="onPrimary" width={84} height={48} radius={radii.md} />
        <Skeleton tone="onPrimary" width={120} height={14} />
      </View>
      <Skeleton tone="onPrimary" height={10} style={styles.todayBar} />
      <View style={styles.todayLegend}>
        <Skeleton tone="onPrimary" width={96} height={12} />
        <Skeleton tone="onPrimary" width={84} height={12} />
      </View>
    </SkeletonGroup>
  );
}

/** Users: the count line and Create button, then cards of avatar, name, email and role line. */
export function UserListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <SkeletonGroup label="Loading users" style={styles.list}>
      <View style={contentColumn}>
        <View style={styles.userHead}>
          <Skeleton width={88} height={14} />
          <Skeleton width={136} height={sizes.control} radius={radii.md} />
        </View>
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={styles.userCard}>
            <Skeleton width={44} height={44} />
            <View style={styles.rowMain}>
              <Skeleton width={NAME_WIDTHS[i % NAME_WIDTHS.length]} height={14} style={styles.userLine} />
              <Skeleton width="64%" height={10} style={styles.userLine} />
              <Skeleton width={META_WIDTHS[i % META_WIDTHS.length]} height={10} style={styles.userLine} />
            </View>
            <Skeleton width={28} height={28} />
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}

const DETAIL_VALUES = [64, 96, 40, 120, 72, 88, 48] as const;

function DetailCard({ rows, offset = 0 }: { rows: number; offset?: number }) {
  return (
    <View style={styles.groupCard}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[styles.detailRow, i < rows - 1 && styles.rowDivider]}>
          <Skeleton width={i % 2 ? 112 : 84} height={12} />
          <Skeleton width={DETAIL_VALUES[(i + offset) % DETAIL_VALUES.length]} height={12} />
        </View>
      ))}
    </View>
  );
}

/** Entry details: the identity card, then label and value rows by section. */
export function DetailSkeleton() {
  return (
    <SkeletonGroup label="Loading entry" style={styles.screen}>
      <View style={contentColumn}>
        <View style={[styles.groupCard, styles.padded]}>
          <View style={styles.rowTop}>
            <Skeleton width="58%" height={22} />
            <Skeleton width={84} height={24} />
          </View>
          <View style={styles.facts}>
            {[104, 56, 92].map((w) => (
              <View key={w}>
                <Skeleton width={72} height={10} />
                <Skeleton width={w} height={16} style={styles.gapSm} />
              </View>
            ))}
          </View>
        </View>
        <Skeleton width={148} height={16} style={styles.sectionTitle} />
        <DetailCard rows={5} />
        <Skeleton width={164} height={16} style={styles.sectionTitle} />
        <DetailCard rows={5} offset={3} />
      </View>
    </SkeletonGroup>
  );
}

function FieldBlock({ label }: { label: number }) {
  return (
    <View>
      <Skeleton width={label} height={12} />
      <Skeleton height={sizes.control} radius={radii.md} style={styles.gapSm} />
    </View>
  );
}

/** Edit entry: form sections with their fields. */
export function FormSkeleton() {
  return (
    <SkeletonGroup label="Loading entry" style={styles.screen}>
      <View style={contentColumn}>
        {[
          [80, 112],
          [48, 72, 96, 64],
          [88, 120],
        ].map((labels, s) => (
          <View key={s} style={[styles.groupCard, styles.formCard]}>
            <View style={styles.formHead}>
              <Skeleton width={sizes.iconDisc} height={sizes.iconDisc} />
              <Skeleton width={s === 1 ? 152 : 128} height={16} />
            </View>
            <View style={styles.formBody}>
              {labels.map((w, i) => (
                <FieldBlock key={i} label={w} />
              ))}
            </View>
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: spacing.lg, paddingTop: spacing.sm },
  list: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
  count: { marginLeft: spacing.xs, marginTop: 4, marginBottom: spacing.sm + 4 },
  card: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    marginBottom: spacing.sm + 2,
    overflow: 'hidden',
    ...shadows.card,
  },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  entryMargin: {
    width: ENTRY_MARGIN_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
  },
  entryMain: { flex: 1, minWidth: 0, paddingVertical: spacing.md + 2, paddingLeft: spacing.md + 2, paddingRight: spacing.sm },
  entryTags: { flexDirection: 'row', gap: 6, marginTop: spacing.sm },
  entryArrow: { alignSelf: 'center', marginRight: spacing.md },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowMain: { flex: 1, minWidth: 0 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  gapSm: { marginTop: spacing.sm },
  gapMd: { marginTop: spacing.md },
  groupCard: { backgroundColor: colors.card, borderRadius: radii.lg, overflow: 'hidden', ...shadows.card },
  padded: { padding: spacing.lg },

  todayCount: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, minHeight: 60 },
  todayBar: { marginTop: spacing.lg },
  todayLegend: { flexDirection: 'row', gap: spacing.xxl, marginTop: spacing.lg, minHeight: 24, alignItems: 'center' },

  userHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.xs,
    marginBottom: spacing.md,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 86,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    paddingVertical: spacing.md + 2,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    ...shadows.card,
  },
  // Each bar sits in the middle of the text line it stands for
  userLine: { marginVertical: 4 },

  facts: {
    flexDirection: 'row',
    gap: spacing.xxl,
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  sectionTitle: { marginTop: spacing.xxl + 4, marginBottom: spacing.md, marginLeft: spacing.xs },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
    marginHorizontal: spacing.lg,
  },

  formCard: { marginBottom: spacing.lg },
  formHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  formBody: { padding: spacing.lg, gap: spacing.lg },
});

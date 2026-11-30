import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { dayLabel, dayOfMonth, monthWeeks, WEEK_HEADINGS } from '../utils/dates';
import { todayISO } from '../utils/format';
import { colors, fonts, haptic, numeric, radii, spacing, typography } from '../theme';

export interface DayCount {
  total: number;
  new_users: number;
  revisits: number;
}

interface Props {
  /** YYYY-MM */
  month: string;
  days: Record<string, DayCount>;
  selected: string | null;
  onSelect: (day: string) => void;
  /** Draws the grid without counts while a month loads */
  loading?: boolean;
}

/** One blue, light to dark. Each step carries the ink that reads on it at 4.8:1 or better. */
const STEPS = [
  { bg: colors.heat0, ink: colors.textSecondary },
  { bg: colors.heat1, ink: colors.primaryDark },
  { bg: colors.heat2, ink: colors.heatInkDark },
  { bg: colors.heat3, ink: colors.textInverse },
  { bg: colors.heat4, ink: colors.textInverse },
] as const;

/** 0 for no entries; otherwise 1–4 in proportion to the month's busiest day. */
export function heatLevel(n: number, max: number): number {
  if (n <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((n / max) * 4)));
}

/**
 * A month of the register, one square per day, darker the more entries were recorded that
 * day. The day number stays on every square, so the calendar is read as a calendar first and
 * the colour only adds how busy each day was; the exact count is one tap away.
 */
export function ActivityCalendar({ month, days, selected, onSelect, loading }: Props) {
  const today = todayISO();
  const weeks = monthWeeks(month);
  const max = Math.max(0, ...Object.values(days).map((d) => d.total));

  return (
    <View>
      <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {WEEK_HEADINGS.map((d, i) => (
          <Text key={i} style={styles.weekday}>
            {d.short}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {weeks.map((week, w) => (
          <View key={w} style={styles.row}>
            {week.map((day, i) => {
              if (!day) return <View key={i} style={styles.slot} />;
              const future = day > today;
              const count = days[day]?.total ?? 0;
              const step = STEPS[loading || future ? 0 : heatLevel(count, max)];
              const isSelected = day === selected;
              const isToday = day === today;
              const spoken = `${dayLabel(day, true)}${isToday ? ', today' : ''}${
                future ? '' : loading ? '' : `, ${count === 0 ? 'no entries' : `${count} ${count === 1 ? 'entry' : 'entries'}`}`
              }`;
              return (
                <View key={i} style={styles.slot}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={spoken}
                    accessibilityState={{ selected: isSelected, disabled: future || loading }}
                    disabled={future || loading}
                    onPress={() => {
                      haptic('select');
                      onSelect(day);
                    }}
                    style={({ pressed }) => [
                      styles.cell,
                      { backgroundColor: future ? 'transparent' : step.bg },
                      future && styles.cellFuture,
                      isSelected && styles.cellSelected,
                      pressed && styles.cellPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.num,
                        { color: future ? colors.textDisabled : step.ink },
                        isToday && styles.numToday,
                      ]}
                    >
                      {dayOfMonth(day)}
                    </Text>
                    {isToday && <View style={[styles.todayBar, { backgroundColor: step.ink }]} />}
                  </Pressable>
                </View>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.legend} accessible accessibilityLabel={max > 0 ? `Darker days had more entries. The most in one day was ${max}.` : 'Darker days had more entries.'}>
        <Text style={styles.legendText}>Fewer</Text>
        {STEPS.map((s, i) => (
          <View key={i} style={[styles.swatch, { backgroundColor: s.bg }, i === 0 && styles.swatchEmpty]} />
        ))}
        <Text style={styles.legendText}>More</Text>
        {max > 0 && !loading && <Text style={[styles.legendText, styles.legendMax]}>Most in a day: {max}</Text>}
      </View>
    </View>
  );
}

const GAP = 4;

const styles = StyleSheet.create({
  grid: { gap: GAP },
  row: { flexDirection: 'row', gap: GAP },
  weekday: { flex: 1, textAlign: 'center', ...typography.caption, color: colors.textMuted, paddingBottom: spacing.xs },
  slot: { flex: 1 },
  cell: {
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  cellFuture: { borderWidth: 1, borderColor: colors.divider, borderStyle: 'dashed' },
  cellSelected: { borderColor: colors.text },
  cellPressed: { opacity: 0.8 },
  num: { ...typography.bodySmallMedium, ...numeric },
  numToday: { fontFamily: fonts.bold },
  todayBar: { position: 'absolute', bottom: 6, width: 12, height: 2, borderRadius: 1 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.md, flexWrap: 'wrap' },
  legendText: { ...typography.caption, color: colors.textMuted, marginHorizontal: 2 },
  legendMax: { marginLeft: 'auto', ...numeric },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  swatchEmpty: { borderWidth: 1, borderColor: colors.border },
});

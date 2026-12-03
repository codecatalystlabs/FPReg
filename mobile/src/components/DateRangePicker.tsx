import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { addMonths, dayLabel, dayOfMonth, monthLabel, monthOf, monthWeeks, rangeLabel, WEEK_HEADINGS } from '../utils/dates';
import { todayISO } from '../utils/format';
import { colors, fonts, haptic, numeric, radii, spacing, typography } from '../theme';

interface Props {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}

/**
 * Picks a range of visit dates on a month calendar. The first tap sets the start, the second
 * the end (tapping an earlier day swaps them); a third tap starts again. A start on its own
 * means that one day. Days after today cannot be chosen: no visit has happened yet.
 */
export function DateRangePicker({ from, to, onChange }: Props) {
  const today = todayISO();
  const [month, setMonth] = useState(monthOf(from || today));
  const weeks = monthWeeks(month);
  const atLatest = month >= monthOf(today);
  const end = to || from;

  const pick = (day: string) => {
    haptic('select');
    if (!from || (from && to)) onChange(day, '');
    else if (day < from) onChange(day, from);
    else if (day === from) onChange(day, day);
    else onChange(from, day);
  };

  const summary = !from ? 'Tap the first day, then the last' : !to ? `${rangeLabel(from, from)}. Tap the last day, or keep one day` : rangeLabel(from, to);

  return (
    <View>
      <View style={styles.nav}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Previous month, ${monthLabel(addMonths(month, -1))}`}
          onPress={() => setMonth(addMonths(month, -1))}
          style={({ pressed }) => [styles.navBtn, pressed && styles.navBtnPressed]}
        >
          <Ionicons name="chevron-back" size={20} color={colors.textStrong} />
        </Pressable>
        <Text style={styles.month} accessibilityRole="header" accessibilityLiveRegion="polite">
          {monthLabel(month)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Next month, ${monthLabel(addMonths(month, 1))}`}
          accessibilityState={{ disabled: atLatest }}
          disabled={atLatest}
          onPress={() => setMonth(addMonths(month, 1))}
          style={({ pressed }) => [styles.navBtn, pressed && styles.navBtnPressed, atLatest && styles.navBtnOff]}
        >
          <Ionicons name="chevron-forward" size={20} color={atLatest ? colors.textDisabled : colors.textStrong} />
        </Pressable>
      </View>

      <View style={styles.week} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {WEEK_HEADINGS.map((d, i) => (
          <Text key={i} style={styles.weekday}>
            {d.short}
          </Text>
        ))}
      </View>

      {weeks.map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((day, i) => {
            if (!day) return <View key={i} style={styles.cell} />;
            const future = day > today;
            const isStart = day === from;
            const isEnd = !!from && day === end;
            const inside = !!from && day > from && day < end;
            const ends = isStart || isEnd;
            return (
              <View key={i} style={styles.cell}>
                {/* The band that joins the start to the end */}
                {(inside || (ends && from !== end)) && (
                  <View
                    style={[
                      styles.band,
                      isStart && from !== end && styles.bandStart,
                      isEnd && from !== end && styles.bandEnd,
                    ]}
                  />
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${dayLabel(day, true)}${isStart ? ', start' : ''}${isEnd && from !== end ? ', end' : ''}${inside ? ', in range' : ''}`}
                  accessibilityState={{ disabled: future, selected: ends || inside }}
                  disabled={future}
                  onPress={() => pick(day)}
                  style={({ pressed }) => [
                    styles.day,
                    day === today && !ends && styles.today,
                    pressed && !ends && styles.dayPressed,
                    ends && styles.dayEnd,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      inside && styles.dayTextInside,
                      ends && styles.dayTextEnd,
                      future && styles.dayTextFuture,
                    ]}
                  >
                    {dayOfMonth(day)}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}

      <Text style={styles.summary} accessibilityLiveRegion="polite">
        {summary}
      </Text>
    </View>
  );
}

const CELL = 44;

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  navBtn: { width: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.fill },
  navBtnPressed: { backgroundColor: colors.fillPressed },
  navBtnOff: { backgroundColor: colors.surfaceSubtle },
  month: { ...typography.h4, ...numeric, color: colors.text },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', ...typography.caption, color: colors.textMuted, paddingVertical: spacing.xs },
  cell: { flex: 1, height: CELL, alignItems: 'center', justifyContent: 'center', marginVertical: 1 },
  band: { position: 'absolute', left: 0, right: 0, top: 4, bottom: 4, backgroundColor: colors.primaryLight },
  bandStart: { left: '50%' },
  bandEnd: { right: '50%' },
  day: { width: CELL - 4, height: CELL - 4, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  dayPressed: { backgroundColor: colors.fill },
  today: { borderWidth: 1.5, borderColor: colors.primary },
  dayEnd: { backgroundColor: colors.primary },
  dayText: { ...typography.body, ...numeric, color: colors.text },
  dayTextInside: { fontFamily: fonts.semibold, color: colors.primaryText },
  dayTextEnd: { fontFamily: fonts.bold, color: colors.textInverse },
  dayTextFuture: { color: colors.textDisabled },
  summary: { ...typography.bodySmall, ...numeric, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm },
});

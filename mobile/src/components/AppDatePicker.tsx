import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FieldLabel, FieldMessage } from './AppInput';
import { Sheet } from './Sheet';
import { addMonths, dayLabel, dayOfMonth, monthLabel, monthOf, monthWeeks, WEEK_HEADINGS } from '../utils/dates';
import { formatDate, todayISO } from '../utils/format';
import { colors, fonts, haptic, numeric, radii, sizes, spacing, typography } from '../theme';

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  /** Latest selectable YYYY-MM-DD date; defaults to today so future visits cannot be chosen. */
  maxDate?: string;
}

/**
 * Single-day calendar picker styled like AppSelect and backed by the same Sheet and month grid
 * as DateRangePicker. Values are always plain local YYYY-MM-DD strings.
 */
export function AppDatePicker({
  label,
  value,
  onChange,
  placeholder = 'Select date',
  error,
  required,
  disabled,
  maxDate,
}: Props) {
  const today = todayISO();
  const max = maxDate ?? today;
  const cleanValue = value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
  const [visible, setVisible] = useState(false);
  const [month, setMonth] = useState(monthOf(cleanValue || today));

  useEffect(() => {
    if (visible) {
      setMonth(monthOf(cleanValue || today));
    }
  }, [visible, cleanValue, today]);

  const weeks = monthWeeks(month);
  const atLatest = month >= monthOf(max);

  const pick = (day: string) => {
    haptic('select');
    onChange(day);
    setVisible(false);
  };

  const displayValue = cleanValue ? formatDate(cleanValue) : '';

  return (
    <View style={styles.wrap}>
      <FieldLabel label={label} required={required} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}${displayValue ? `, ${dayLabel(cleanValue, true)}` : ', not selected'}`}
        accessibilityHint="Opens calendar to pick a date"
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={() => {
          haptic('select');
          setVisible(true);
        }}
        style={({ pressed }) => [
          styles.trigger,
          error && styles.triggerError,
          disabled && styles.triggerDisabled,
          pressed && !disabled && styles.triggerPressed,
        ]}
      >
        <Ionicons
          name="calendar-outline"
          size={18}
          color={disabled ? colors.textDisabled : cleanValue ? colors.primary : colors.textMuted}
        />
        <Text
          style={[
            styles.triggerText,
            !displayValue && styles.placeholder,
            disabled && styles.textDisabled,
          ]}
          numberOfLines={1}
        >
          {displayValue || placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={disabled ? colors.textDisabled : colors.textMuted} />
      </Pressable>
      <FieldMessage error={error} />

      <Sheet
        visible={visible}
        onClose={() => setVisible(false)}
        title={label}
        subtitle={cleanValue ? dayLabel(cleanValue, true) : undefined}
        footer={
          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Jump to today, ${dayLabel(today, true)}`}
              onPress={() => pick(today)}
              style={({ pressed }) => [styles.todayBtn, pressed && styles.todayBtnPressed]}
            >
              <Ionicons name="today-outline" size={16} color={colors.primary} />
              <Text style={styles.todayBtnText}>Today ({formatDate(today)})</Text>
            </Pressable>
          </View>
        }
      >
        <View style={styles.body}>
          <View style={styles.nav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Previous month, ${monthLabel(addMonths(month, -1))}`}
              onPress={() => {
                haptic('select');
                setMonth(addMonths(month, -1));
              }}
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
              onPress={() => {
                haptic('select');
                setMonth(addMonths(month, 1));
              }}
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
                const future = day > max;
                const selected = day === cleanValue;
                const isToday = day === today;
                return (
                  <View key={i} style={styles.cell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${dayLabel(day, true)}${selected ? ', selected' : ''}${isToday ? ', today' : ''}`}
                      accessibilityState={{ disabled: future, selected }}
                      disabled={future}
                      onPress={() => pick(day)}
                      style={({ pressed }) => [
                        styles.day,
                        isToday && !selected && styles.today,
                        pressed && !selected && styles.dayPressed,
                        selected && styles.daySelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayText,
                          selected && styles.dayTextSelected,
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
        </View>
      </Sheet>
    </View>
  );
}

const CELL = 44;

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: sizes.control,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
  triggerPressed: { backgroundColor: colors.fill },
  triggerError: { borderColor: colors.danger },
  triggerDisabled: { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
  triggerText: {
    flex: 1,
    ...typography.body,
    color: colors.textStrong,
  },
  placeholder: { color: colors.textMuted },
  textDisabled: { color: colors.textDisabled },
  body: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  navBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.fill,
  },
  navBtnPressed: { backgroundColor: colors.fillPressed },
  navBtnOff: { backgroundColor: colors.surfaceSubtle },
  month: { ...typography.h4, ...numeric, color: colors.text },
  week: { flexDirection: 'row', alignItems: 'center' },
  weekday: {
    flex: 1,
    textAlign: 'center',
    ...typography.caption,
    fontFamily: fonts.semibold,
    color: colors.textMuted,
    paddingVertical: spacing.xs,
  },
  cell: {
    flex: 1,
    height: CELL,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 1,
  },
  day: {
    width: CELL - 4,
    height: CELL - 4,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPressed: { backgroundColor: colors.fill },
  today: { borderWidth: 1.5, borderColor: colors.primary },
  daySelected: { backgroundColor: colors.primary },
  dayText: { ...typography.body, ...numeric, color: colors.text },
  dayTextSelected: { color: colors.textInverse, fontFamily: fonts.bold },
  dayTextFuture: { color: colors.textDisabled },
  footer: { flexDirection: 'row', justifyContent: 'center' },
  todayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
  },
  todayBtnPressed: { opacity: 0.75 },
  todayBtnText: { ...typography.body, fontFamily: fonts.semibold, color: colors.primaryText },
});

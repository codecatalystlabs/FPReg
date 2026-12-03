import React, { useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppCard } from './AppCard';
import { AppButton } from './AppButton';
import { useAuthStore } from '../store/authStore';
import { useReminderStore } from '../store/reminderStore';
import { navigateToMainStack } from '../navigation/navigationHelpers';
import { receivesReportReminders } from '../utils/permissions';
import { hasOverdue, outstandingSummary, plural, shortDate, toneColors } from '../utils/reminders';
import { colors, fonts, numeric, radii, spacing, typography } from '../theme';

/**
 * Report reminders on Home, for the roles that receive them: refreshes them each time Home
 * comes into view and shows the card on a reminder day. Renders nothing for everyone else.
 */
export function HomeReminders() {
  const nav = useNavigation();
  const user = useAuthStore((s) => s.user);
  const load = useReminderStore((s) => s.load);
  const eligible = !!user && receivesReportReminders(user.role);

  useFocusEffect(
    useCallback(() => {
      if (eligible && user) load(user.id);
    }, [eligible, user, load]),
  );

  if (!eligible) return null;
  return <ReminderCard onOpen={() => navigateToMainStack(nav, 'Reminders')} />;
}

/** The bell in the Home header, for the roles that receive reminders. */
export function HomeReminderBell() {
  const nav = useNavigation();
  const user = useAuthStore((s) => s.user);
  if (!user || !receivesReportReminders(user.role)) return null;
  return <ReminderBell onPress={() => navigateToMainStack(nav, 'Reminders')} />;
}

/**
 * Home card shown on a reminder day: how many facility reports are still to be sent to DHIS2.
 * It renders nothing unless the server says to remind the person now.
 */
export function ReminderCard({ onOpen }: { onOpen: () => void }) {
  const state = useReminderStore((s) => s.state);
  const dismiss = useReminderStore((s) => s.dismiss);
  const [hiding, setHiding] = useState(false);

  if (!state || !state.alert) return null;

  const tone = toneColors[hasOverdue(state) ? 'danger' : 'warning'];
  const title = `${plural(state.pending_count, 'facility report', 'facility reports')} still to send to DHIS2`;
  const detail = outstandingSummary(state);

  const later = async () => {
    setHiding(true);
    try {
      await dismiss();
      const next = useReminderStore.getState().state?.next_reminder_on;
      Alert.alert(
        'Reminder hidden',
        `${next ? `You'll be reminded again on ${shortDate(next, true)}. ` : ''}Unsent reports stay under the bell.`,
      );
    } catch {
      Alert.alert("Couldn't hide the reminder", 'Check your connection and try again.');
    } finally {
      setHiding(false);
    }
  };

  return (
    <AppCard style={styles.card}>
      <View style={styles.head} accessible accessibilityRole="alert" accessibilityLabel={`${title}. ${detail}.`}>
        <View style={[styles.disc, { backgroundColor: tone.bg }]}>
          <Ionicons name={hasOverdue(state) ? 'alert-circle' : 'notifications'} size={22} color={tone.fg} />
        </View>
        <View style={styles.text}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.detail}>{detail}.</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <AppButton title="Remind me later" variant="secondary" onPress={later} loading={hiding} style={styles.action} />
        <AppButton title="See facilities" onPress={onOpen} style={styles.action} />
      </View>
    </AppCard>
  );
}

/** Bell for the Home header: opens the Reminders screen; the count shows only on a reminder day. */
export function ReminderBell({ onPress }: { onPress: () => void }) {
  const state = useReminderStore((s) => s.state);
  const off = !!state && !state.preference.enabled;
  const count = state && state.alert ? state.pending_count : 0;
  const label = !state || !state.pending_count
    ? 'Report reminders'
    : `Report reminders: ${plural(state.pending_count, 'facility report', 'facility reports')} to send`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.bell, pressed && styles.bellPressed]}
    >
      <Ionicons
        name={off ? 'notifications-off-outline' : count ? 'notifications' : 'notifications-outline'}
        size={22}
        color={count ? colors.primaryText : colors.textStrong}
      />
      {count > 0 && (
        <View style={styles.count}>
          <Text style={styles.countText}>{count > 99 ? '99+' : count}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.lg },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  disc: { width: 40, height: 40, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  title: { ...typography.h4, ...numeric, fontFamily: fonts.bold, color: colors.text },
  detail: { ...typography.body, ...numeric, color: colors.textSecondary, marginTop: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexGrow: 1, flexBasis: 140, paddingHorizontal: spacing.md },

  bell: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.lg,
  },
  bellPressed: { backgroundColor: colors.fill },
  count: {
    position: 'absolute',
    top: -2,
    right: -4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: radii.full,
    borderWidth: 2,
    borderColor: colors.bg,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, ...numeric, color: colors.textInverse },
});

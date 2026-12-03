import React, { useCallback, useLayoutEffect, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, Pressable, StyleSheet, Alert } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppCard } from '../components/AppCard';
import { AppButton } from '../components/AppButton';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { useAuthStore } from '../store/authStore';
import { useReminderStore } from '../store/reminderStore';
import { facilityLine, repeatText, reportMeta, reportStatus, shortDate, toneColors } from '../utils/reminders';
import { colors, contentColumn, fonts, numeric, radii, spacing, typography } from '../theme';
import type { MainStackParamList } from '../navigation/MainNavigator';
import type { ReminderFacility, ReminderReport, ReminderState } from '../types';

/** Facilities listed per month before "Show all". */
const LIST_LIMIT = 5;

/**
 * Which facilities' monthly reports have not been sent to DHIS2, month by month.
 * Sending happens on the web app's FP monthly report page; this screen says what is left.
 */
export function RemindersScreen() {
  const nav = useNavigation<NativeStackNavigationProp<MainStackParamList>>();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const { state, status, load, dismiss } = useReminderStore();
  const [refreshing, setRefreshing] = useState(false);
  const [hiding, setHiding] = useState(false);

  const openSettings = useCallback(() => nav.navigate('ReminderSettings'), [nav]);

  useLayoutEffect(() => {
    nav.setOptions({
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reminder settings"
          onPress={openSettings}
          hitSlop={8}
          style={({ pressed }) => [styles.headerButton, pressed && styles.headerButtonPressed]}
        >
          <Ionicons name="settings-outline" size={22} color={colors.textStrong} />
        </Pressable>
      ),
    });
  }, [nav, openSettings]);

  useFocusEffect(
    useCallback(() => {
      if (user) load(user.id);
    }, [user, load]),
  );

  const onRefresh = async () => {
    if (!user) return;
    setRefreshing(true);
    await load(user.id);
    setRefreshing(false);
  };

  const later = async () => {
    setHiding(true);
    try {
      await dismiss();
    } catch {
      Alert.alert("Couldn't hide the reminder", 'Check your connection and try again.');
    } finally {
      setHiding(false);
    }
  };

  if (!state) {
    if (status === 'error') {
      return (
        <ErrorState
          title="Couldn't load your reminders"
          message="Check your connection, then try again."
          onRetry={() => user && load(user.id)}
        />
      );
    }
    return <LoadingState message="Loading reminders…" />;
  }

  const current = state.reports[0];
  const nothingToSend = !state.pending_count && current?.state === 'no_data';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />
      }
    >
      <View style={styles.column}>
        {!!user?.district && <Text style={styles.scope}>{user.district} district</Text>}

        {!user?.district ? (
          <AppCard padded={false}>
            <EmptyState
              icon="location-outline"
              title="No district on your account"
              message="Reminders follow the facilities in your district. Ask a system administrator to assign yours."
            />
          </AppCard>
        ) : nothingToSend ? (
          <AppCard padded={false}>
            <EmptyState
              icon="file-tray-outline"
              title={`Nothing to send for ${current.label}`}
              message="No facility in your district recorded a family planning method that month."
            />
          </AppCard>
        ) : (
          state.reports.map((r) => <ReportCard key={r.period} report={r} />)
        )}

        <ScheduleNote state={state} />

        {state.alert && <AppButton title="Remind me later" variant="secondary" onPress={later} loading={hiding} />}
        {!state.preference.enabled && (
          <AppButton title="Turn reminders on" variant="secondary" icon="notifications-outline" onPress={openSettings} />
        )}

        {state.pending_count > 0 && (
          <View style={styles.how}>
            <Ionicons name="desktop-outline" size={18} color={colors.textMuted} style={styles.howIcon} />
            <Text style={styles.howText}>
              To send a report, open FP monthly report in the web app, choose the month and facility, then Sync to DHIS2.
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

function ScheduleNote({ state }: { state: ReminderState }) {
  let text = '';
  if (!state.preference.enabled) text = 'Reminders are off. This list still shows what is unsent.';
  else if (state.alert) text = `Reminders repeat ${repeatText(state.preference.repeat_days)} until every report is sent.`;
  else if (state.pending_count && state.next_reminder_on) text = `Next reminder: ${shortDate(state.next_reminder_on, true)}.`;
  if (!text) return null;
  return <Text style={styles.note}>{text}</Text>;
}

function ReportCard({ report }: { report: ReminderReport }) {
  const [showAll, setShowAll] = useState(false);
  const status = reportStatus(report);
  const badge = toneColors[status.tone];
  const pending = report.facilities.filter((f) => f.state !== 'submitted');
  const shown = showAll ? pending : pending.slice(0, LIST_LIMIT);

  return (
    <AppCard padded={false}>
      <View style={styles.reportHead}>
        <Text style={styles.reportTitle} accessibilityRole="header">
          {report.label}
        </Text>
        <View style={[styles.badge, { backgroundColor: badge.bg }]}>
          <Text style={[styles.badgeText, { color: badge.fg }]}>{status.label}</Text>
        </View>
      </View>
      <Text style={styles.reportMeta}>{reportMeta(report)}</Text>

      {shown.map((f, i) => (
        <FacilityRow key={f.id} facility={f} report={report} last={i === shown.length - 1 && pending.length === shown.length} />
      ))}

      {pending.length > shown.length && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowAll(true)}
          style={({ pressed }) => [styles.more, pressed && styles.morePressed]}
        >
          <Text style={styles.moreText}>Show {pending.length - shown.length} more</Text>
        </Pressable>
      )}

      {report.state === 'submitted' && (
        <View style={styles.done}>
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
          <Text style={styles.doneText}>Every facility with entries has been sent.</Text>
        </View>
      )}
      {report.state !== 'submitted' && pending.length === 0 && <View style={styles.reportEnd} />}
    </AppCard>
  );
}

function FacilityRow({ facility, report, last }: { facility: ReminderFacility; report: ReminderReport; last: boolean }) {
  const line = facilityLine(facility, report);
  const tone = toneColors[line.tone];
  const icon: keyof typeof Ionicons.glyphMap =
    facility.blocker === 'no_org_unit' ? 'warning-outline' : facility.state === 'failed' ? 'close' : 'business-outline';

  return (
    <View style={styles.row} accessible accessibilityLabel={`${facility.name}. ${line.text}`}>
      <View style={[styles.rowDisc, { backgroundColor: tone.bg }]}>
        <Ionicons name={icon} size={16} color={tone.fg} />
      </View>
      <View style={[styles.rowBody, !last && styles.rowDivider]}>
        <Text style={styles.rowName}>{facility.name}</Text>
        <Text style={styles.rowMeta}>{line.text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.sm },
  column: { ...contentColumn, gap: spacing.lg },
  scope: { ...typography.body, color: colors.textSecondary, paddingHorizontal: spacing.xs },

  headerButton: { width: 44, height: 44, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  headerButtonPressed: { backgroundColor: colors.fill },

  reportHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  reportTitle: { ...typography.h3, color: colors.text },
  badge: { minHeight: 24, paddingHorizontal: 10, borderRadius: radii.full, justifyContent: 'center' },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, ...numeric },
  reportMeta: {
    ...typography.bodySmall,
    ...numeric,
    color: colors.textSecondary,
    paddingHorizontal: spacing.lg,
    paddingTop: 2,
    paddingBottom: spacing.sm,
  },
  reportEnd: { height: spacing.sm },

  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.lg },
  rowDisc: { width: 32, height: 32, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, minWidth: 0, minHeight: 56, justifyContent: 'center', paddingVertical: spacing.sm + 2, paddingRight: spacing.lg },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowName: { ...typography.bodyMedium, fontFamily: fonts.semibold, color: colors.text },
  rowMeta: { ...typography.bodySmall, ...numeric, color: colors.textSecondary },

  more: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.divider },
  morePressed: { backgroundColor: colors.surfaceSubtle },
  moreText: { ...typography.button, color: colors.primaryText },

  done: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  doneText: { ...typography.bodySmall, color: colors.textSecondary, flex: 1 },

  note: { ...typography.bodySmall, ...numeric, color: colors.textSecondary, paddingHorizontal: spacing.xs },
  how: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.xs },
  howIcon: { marginTop: 1 },
  howText: { ...typography.bodySmall, color: colors.textMuted, flex: 1 },
});

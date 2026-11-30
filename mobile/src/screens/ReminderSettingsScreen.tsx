import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, Switch, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AxiosError } from 'axios';
import { AppCard } from '../components/AppCard';
import { AppButton } from '../components/AppButton';
import { AppSelect } from '../components/AppSelect';
import { AppSegmented } from '../components/AppSegmented';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { useAuthStore } from '../store/authStore';
import { useReminderStore } from '../store/reminderStore';
import { ordinal, plural, schedulePreview } from '../utils/reminders';
import { colors, contentColumn, fonts, radii, spacing, typography } from '../theme';
import type { ApiError, ReminderPreference } from '../types';

const DUE_DAYS = Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: ordinal(i + 1) }));
const LEAD_DAYS = [0, 1, 2, 3, 5, 7, 10, 14];
const REPEAT = [
  { value: '1', label: 'Day' },
  { value: '2', label: '2 days' },
  { value: '3', label: '3 days' },
  { value: '7', label: 'Week' },
];

function leadLabel(n: number): string {
  return n === 0 ? 'On the due date' : `${plural(n, 'day', 'days')} before`;
}

/** The person's own reminder schedule. Nothing here affects anyone else. */
export function ReminderSettingsScreen() {
  const nav = useNavigation();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const { state, status, load, save } = useReminderStore();
  const [draft, setDraft] = useState<ReminderPreference | null>(state ? state.preference : null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!state && user) load(user.id);
  }, []);
  useEffect(() => {
    if (state && !draft) setDraft(state.preference);
  }, [state]);

  if (!draft) {
    if (status === 'error') {
      return (
        <ErrorState
          title="Couldn't load your settings"
          message="Check your connection, then try again."
          onRetry={() => user && load(user.id)}
        />
      );
    }
    return <LoadingState message="Loading settings…" />;
  }

  const set = (patch: Partial<ReminderPreference>) => {
    setError('');
    setDraft({ ...draft, ...patch });
  };

  // A lead time saved from the web that is not in this list still has to show
  const leads = Array.from(new Set([...LEAD_DAYS, draft.lead_days]))
    .sort((a, b) => a - b)
    .map((n) => ({ value: String(n), label: leadLabel(n) }));

  const onSave = async () => {
    setSaving(true);
    setError('');
    try {
      await save(draft);
      nav.goBack();
    } catch (e) {
      const body = (e as AxiosError<ApiError>).response?.data;
      const detail =
        body?.errors?.map((x) => x.message.replace(/\.?$/, '.')).join(' ') || 'Check your connection and try again.';
      setError(`Settings were not saved. ${detail}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.column}>
        <AppCard>
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>Remind me about unsent reports</Text>
              <Text style={styles.switchHint}>On Home here, and on the bell and dashboard in the web app.</Text>
            </View>
            <Switch
              accessibilityLabel="Remind me about unsent reports"
              value={draft.enabled}
              onValueChange={(enabled) => set({ enabled })}
              trackColor={{ false: colors.textDisabled, true: colors.primary }}
              thumbColor={colors.surface}
              ios_backgroundColor={colors.textDisabled}
            />
          </View>
        </AppCard>

        <AppCard style={[styles.fields, !draft.enabled && styles.fieldsOff]}>
          <View>
            <AppSelect
              label="Reports are due on the"
              options={DUE_DAYS}
              value={String(draft.due_day)}
              onChange={(v) => set({ due_day: Number(v) })}
              disabled={!draft.enabled}
            />
            <Text style={styles.fieldHint}>Day of the month after the one reported.</Text>
          </View>
          <AppSelect
            label="Start reminding me"
            options={leads}
            value={String(draft.lead_days)}
            onChange={(v) => set({ lead_days: Number(v) })}
            disabled={!draft.enabled}
          />
          {/* Off: not operable by touch or by a screen reader, like the two selects above */}
          <View
            pointerEvents={draft.enabled ? 'auto' : 'none'}
            accessibilityElementsHidden={!draft.enabled}
            importantForAccessibility={draft.enabled ? 'auto' : 'no-hide-descendants'}
          >
            <AppSegmented
              label="Then repeat every"
              options={REPEAT}
              value={String(draft.repeat_days)}
              onChange={(v) => set({ repeat_days: Number(v) })}
            />
          </View>
        </AppCard>

        <View style={styles.preview} accessibilityLiveRegion="polite">
          <Text style={styles.previewText}>{schedulePreview(draft)}</Text>
        </View>

        {!!error && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}

        <AppButton title="Save settings" size="lg" onPress={onSave} loading={saving} />
        <Text style={styles.footnote}>These settings are yours only. Other biostatisticians set their own.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.sm },
  column: { ...contentColumn, gap: spacing.lg },

  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  switchText: { flex: 1, minWidth: 0 },
  switchLabel: { ...typography.h4, color: colors.text },
  switchHint: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 2 },

  fields: { gap: spacing.lg },
  fieldsOff: { opacity: 0.55 },
  fieldHint: { ...typography.bodySmall, color: colors.textSecondary, marginTop: spacing.xs },

  preview: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.lg },
  previewText: { ...typography.body, color: colors.text },
  error: { ...typography.bodySmall, fontFamily: fonts.medium, color: colors.dangerText, paddingHorizontal: spacing.xs },
  footnote: { ...typography.bodySmall, color: colors.textMuted, textAlign: 'center' },
});

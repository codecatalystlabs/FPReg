import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { AppCard } from '../components/AppCard';
import { EmptyState } from '../components/EmptyState';
import { Reveal } from '../components/Reveal';
import { useAuthStore } from '../store/authStore';
import { useOptionSetStore } from '../store/optionSetStore';
import { OutboxItem } from '../offline/outbox';
import { discardItem, resolveConflict, syncNow } from '../offline/sync';
import { agoText, countWords, useSyncSummary } from '../offline/useSync';
import { displayValue, fieldLabel, regToInput } from '../offline/merge';
import { formatDate, fullName } from '../utils/format';
import { colors, contentColumn, fonts, haptic, numeric, radii, spacing, typography } from '../theme';
import type { MainStackParamList } from '../navigation/MainNavigator';

type NavProp = NativeStackNavigationProp<MainStackParamList>;

/** Coded fields and the option set their labels come from, so a clash reads "Negative", not "NEG". */
const CODE_SETS: Record<string, string> = {
  previous_method: 'fp_method',
  hts_code: 'hts_code',
  switching_reason: 'switching_reason',
  postpartum_fp_timing: 'postpartum_fp_timing',
  post_abortion_fp_timing: 'post_abortion_fp_timing',
  implant_removal_reason: 'larc_removal_reason',
  implant_removal_timing: 'larc_removal_timing',
  iud_removal_reason: 'larc_removal_reason',
  iud_removal_timing: 'larc_removal_timing',
  cervical_screening_method: 'cervical_screening_method',
  cervical_cancer_status: 'cervical_cancer_status',
  cervical_cancer_treatment: 'cervical_cancer_treatment',
  breast_cancer_screening: 'breast_cancer_screening',
};

/**
 * Everything this phone is holding for the server: what needs a decision first, then what is
 * simply waiting for a connection. Sending is automatic; Send now is for when someone is
 * standing by a good signal and wants it done.
 */
export function SyncScreen() {
  const insets = useSafeAreaInsets();
  const s = useSyncSummary();
  const logout = useAuthStore((st) => st.logout);

  const canSend = s.online && s.pending.length > 0 && !s.needsSignIn;
  const status = s.online ? 'Connected to the server' : s.deviceOnline ? 'Can’t reach the server' : 'Offline';

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}>
      <View style={styles.column}>
        <AppCard>
          <View style={styles.statusRow} accessibilityLiveRegion="polite">
            <View style={[styles.statusDot, { backgroundColor: s.online ? colors.success : colors.textMuted }]} />
            <Text style={styles.statusText}>{status}</Text>
          </View>
          <Text style={styles.statusSub}>
            {s.items.length === 0
              ? 'Nothing is waiting on this phone.'
              : `${countWords(s.items)} on this phone${s.lastSent ? `. Last sent ${agoText(s.lastSent.at)}` : ''}.`}
          </Text>
          {s.needsSignIn ? (
            <View style={styles.statusAction}>
              <Text style={styles.signInText}>
                Your session has ended. Sign in again with this account to send them. They stay on this phone until then.
              </Text>
              <AppButton title="Sign in again" icon="key-outline" onPress={logout} />
            </View>
          ) : (
            // Only what is waiting can be sent; items needing a decision are settled below
            (s.pending.length > 0 || s.syncing) && (
              <View style={styles.statusAction}>
                <AppButton
                  title={s.syncing ? 'Sending…' : 'Send now'}
                  icon="cloud-upload-outline"
                  onPress={() => syncNow({ manual: true })}
                  loading={s.syncing}
                  disabled={!canSend}
                />
                {!s.online && <Text style={styles.hint}>Sending starts by itself when the phone reconnects.</Text>}
              </View>
            )
          )}
        </AppCard>

        {s.attention.length > 0 && (
          <Section title="Needs your attention" items={s.attention} />
        )}
        {s.pending.length > 0 && <Section title="Waiting to send" items={s.pending} />}

        {s.items.length === 0 && (
          <EmptyState
            icon="cloud-done-outline"
            title="Everything has been sent"
            message={s.lastSent ? `The last ${s.lastSent.count === 1 ? 'item' : `${s.lastSent.count} items`} went ${agoText(s.lastSent.at)}.` : 'Entries recorded while offline wait here until they reach the server.'}
          />
        )}

        <Text style={styles.footnote}>
          What waits here is kept on this phone for your account only. Signing out keeps it; it is sent the next time you sign in. Copies of entries kept for offline viewing are deleted when you sign out.
        </Text>
      </View>
    </ScrollView>
  );
}

function Section({ title, items }: { title: string; items: OutboxItem[] }) {
  return (
    <View>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      <AppCard padded={false}>
        {items.map((item, i) => (
          <Reveal key={item.id} index={i} rise={6}>
            <ItemRow item={item} last={i === items.length - 1} />
          </Reveal>
        ))}
      </AppCard>
    </View>
  );
}

function ItemRow({ item, last }: { item: OutboxItem; last: boolean }) {
  const nav = useNavigation<NavProp>();
  const getLabel = useOptionSetStore((st) => st.getLabelByCode);
  const input = item.input;
  const name = fullName(input.surname, input.given_name);
  const clientNumber = item.snapshot?.client_number;
  const entryId = item.kind === 'create' ? item.id : item.registrationId!;

  const what =
    item.kind === 'create'
      ? `New entry · visit ${formatDate(input.visit_date)}`
      : `Changes to ${clientNumber || 'a visitor entry'} · visit ${formatDate(input.visit_date)}`;

  const show = (key: string, value: unknown) => {
    const set = CODE_SETS[key];
    return set && typeof value === 'string' && value ? getLabel(set, value) : displayValue(key, value);
  };

  const confirmDiscard = () => {
    Alert.alert(
      item.kind === 'create' ? 'Discard this entry?' : 'Discard these changes?',
      item.kind === 'create'
        ? 'It has not been sent, so the visit will not be recorded anywhere.'
        : 'The entry stays as it is on the server.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: item.kind === 'create' ? 'Discard entry' : 'Discard changes',
          style: 'destructive',
          onPress: () => {
            haptic('warning');
            discardItem(item.id);
          },
        },
      ],
    );
  };

  const theirs = item.server ? regToInput(item.server) : undefined;
  // Every row has the same buttons: the hint says which entry each one acts on
  const who = name || clientNumber || 'this client';

  return (
    <View style={[styles.item, !last && styles.itemDivider]}>
      <View style={styles.itemHead}>
        <Ionicons
          name={item.kind === 'create' ? 'document-text-outline' : 'create-outline'}
          size={18}
          color={colors.textMuted}
          style={styles.itemIcon}
        />
        <View style={styles.itemText}>
          <Text style={[styles.itemName, !name && styles.itemNameMissing]} numberOfLines={2}>
            {name || 'Name not recorded'}
          </Text>
          <Text style={styles.itemWhat} numberOfLines={2}>
            {what}
          </Text>
          {!!item.facility?.name && (
            <Text style={styles.itemWhat} numberOfLines={1}>
              {item.facility.name}
            </Text>
          )}
        </View>
      </View>

      <StatusLine item={item} />

      {item.status === 'rejected' && !!item.fieldErrors?.length && (
        <View style={styles.errors}>
          {item.fieldErrors.map((f, i) => (
            <Text key={i} style={styles.errorLine}>
              {f.field ? `${fieldLabel(f.field)}: ` : ''}
              {f.message}
            </Text>
          ))}
        </View>
      )}

      {item.status === 'conflict' && theirs && (
        <View style={styles.clashes}>
          {(item.clashes ?? []).map((key) => (
            <View key={key} style={styles.clash} accessible accessibilityLabel={`${fieldLabel(key)}. Yours: ${show(key, (input as never)[key])}. On the server: ${show(key, (theirs as never)[key])}`}>
              <Text style={styles.clashLabel}>{fieldLabel(key)}</Text>
              <View style={styles.clashValues}>
                <View style={styles.clashCell}>
                  <Text style={styles.clashCaption}>Yours</Text>
                  <Text style={styles.clashValue}>{show(key, (input as never)[key])}</Text>
                </View>
                <View style={styles.clashCell}>
                  <Text style={styles.clashCaption}>On the server</Text>
                  <Text style={styles.clashValue}>{show(key, (theirs as never)[key])}</Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={styles.actions}>
        {item.status === 'conflict' ? (
          <>
            <AppButton title="Keep mine" size="sm" onPress={() => resolveConflict(item.id, 'mine')} accessibilityHint={`Uses your values for these fields in the entry for ${who}`} />
            <AppButton title="Keep the server’s" size="sm" variant="secondary" onPress={() => resolveConflict(item.id, 'theirs')} accessibilityHint={`Keeps the server's values for these fields in the entry for ${who}; your other changes still go`} />
          </>
        ) : item.status === 'rejected' ? (
          <AppButton title="Fix" size="sm" icon="create-outline" onPress={() => nav.navigate('EditRegistration', { id: entryId })} accessibilityHint={`Opens the entry for ${who} to correct it`} />
        ) : item.status === 'pending' ? (
          <AppButton title="Open" size="sm" variant="secondary" onPress={() => nav.navigate('SubmissionDetail', { id: entryId })} accessibilityHint={`Opens the entry for ${who}`} />
        ) : null}
        <AppButton
          title="Discard"
          size="sm"
          variant="dangerQuiet"
          onPress={confirmDiscard}
          accessibilityHint={`Discards the ${item.kind === 'create' ? 'unsent entry' : 'unsent changes'} for ${who}`}
        />
      </View>
    </View>
  );
}

function StatusLine({ item }: { item: OutboxItem }) {
  let text: string;
  let tone: 'muted' | 'danger' | 'warning' = 'muted';
  switch (item.status) {
    case 'rejected':
      text = item.error ?? 'The server did not accept this.';
      tone = 'danger';
      break;
    case 'conflict':
      text = 'Someone else changed this entry too. Choose which values to keep:';
      tone = 'warning';
      break;
    case 'gone':
      text = item.error ?? 'This entry has been deleted on the server, so the changes cannot be saved.';
      tone = 'danger';
      break;
    default:
      if (item.lastFailure === 'server') {
        text = `The server had a problem (tried ${item.attempts} ${item.attempts === 1 ? 'time' : 'times'}, last ${agoText(item.lastTriedAt)}). The app tries again.`;
        tone = 'warning';
      } else if (item.lastFailure === 'auth') {
        text = 'Waiting for you to sign in again.';
      } else {
        text = `Saved on this phone ${agoText(item.changedAt)}. ${item.kind === 'create' ? 'The client number is given when it is sent.' : 'Waiting to send.'}`;
      }
  }
  return (
    <Text style={[styles.status, tone === 'danger' && styles.statusDanger, tone === 'warning' && styles.statusWarning]}>{text}</Text>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.sm },
  column: { ...contentColumn, gap: spacing.xl },

  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { ...typography.h3, color: colors.text },
  statusSub: { ...typography.body, ...numeric, color: colors.textSecondary, marginTop: spacing.xs },
  statusAction: { marginTop: spacing.lg, gap: spacing.sm },
  signInText: { ...typography.body, color: colors.warningText },
  hint: { ...typography.bodySmall, color: colors.textMuted, textAlign: 'center' },

  sectionTitle: { ...typography.h3, color: colors.text, marginBottom: spacing.sm, paddingHorizontal: spacing.xs },

  item: { padding: spacing.lg, gap: spacing.sm },
  itemDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  itemHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  itemIcon: { marginTop: 3 },
  itemText: { flex: 1, minWidth: 0 },
  itemName: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, letterSpacing: -0.2, color: colors.text },
  itemNameMissing: { fontFamily: fonts.semibold, color: colors.textSecondary },
  itemWhat: { ...typography.bodySmall, ...numeric, color: colors.textSecondary, marginTop: 2 },

  status: { ...typography.bodySmall, color: colors.textSecondary },
  statusDanger: { color: colors.dangerText },
  statusWarning: { color: colors.warningText },

  errors: { gap: 2 },
  errorLine: { ...typography.bodySmall, color: colors.dangerText },

  clashes: { gap: spacing.sm },
  clash: { backgroundColor: colors.surfaceSubtle, borderRadius: radii.md, padding: spacing.md, gap: spacing.xs },
  clashLabel: { ...typography.bodySmallMedium, color: colors.textStrong },
  clashValues: { flexDirection: 'row', gap: spacing.md },
  clashCell: { flex: 1, minWidth: 0 },
  clashCaption: { ...typography.caption, color: colors.textMuted },
  clashValue: { ...typography.bodyMedium, ...numeric, color: colors.text },

  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },

  footnote: { ...typography.bodySmall, color: colors.textMuted, paddingHorizontal: spacing.xs },
});

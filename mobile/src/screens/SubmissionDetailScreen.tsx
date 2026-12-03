import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Alert } from 'react-native';
import { RouteProp, useFocusEffect, useRoute, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppCard } from '../components/AppCard';
import { AppButton } from '../components/AppButton';
import { StatusBadge } from '../components/StatusBadge';
import { Reveal } from '../components/Reveal';
import { DetailSkeleton } from '../components/SkeletonLayouts';
import { ErrorState } from '../components/ErrorState';
import { registrationsApi } from '../api/registrations';
import { isOfflineFailure } from '../offline/errors';
import { isOnline, useIsOnline } from '../offline/network';
import { discardItem } from '../offline/sync';
import { pendingUpdateFor } from '../offline/outbox';
import { agoText, useOutboxSignature } from '../offline/useSync';
import { useOptionSetStore } from '../store/optionSetStore';
import { useAuthStore } from '../store/authStore';
import { canEditRegistration, canDeleteRegistration } from '../utils/permissions';
import { formatDate, fullName } from '../utils/format';
import { colors, contentColumn, fonts, haptic, numeric, radii, spacing, typography } from '../theme';
import type { FPRegistration } from '../types';
import type { MainStackParamList } from '../navigation/MainNavigator';

type RouteP = RouteProp<MainStackParamList, 'SubmissionDetail'>;
type NavProp = NativeStackNavigationProp<MainStackParamList>;

const NONE = '–';

export function SubmissionDetailScreen() {
  const { params } = useRoute<RouteP>();
  const nav = useNavigation<NavProp>();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const getLabel = useOptionSetStore((s) => s.getLabelByCode);
  const [reg, setReg] = useState<FPRegistration | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'offline' | 'other' | null>(null);
  const loaded = useRef(false);

  // A reload keeps the entry on screen; only the first load shows the skeleton
  const load = useCallback(async () => {
    if (!loaded.current) setLoading(true);
    setError(null);
    try {
      // Offline: the copy kept on this phone. An entry recorded here and sent since is followed to its server id.
      const data = await registrationsApi.getById(params.id);
      setReg(data);
      loaded.current = true;
    } catch (e) {
      if (!loaded.current) setError(isOfflineFailure(e) ? 'offline' : 'other');
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  // Fresh each time it comes into view (after an edit), and whenever something waiting changes (sent, refused)
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const signature = useOutboxSignature();
  const online = useIsOnline();
  useEffect(() => {
    if (loaded.current) load();
  }, [signature]);
  // Back online while showing the phone's copy: fetch the current entry
  useEffect(() => {
    if (online && reg?._cachedAt) load();
  }, [online]);

  if (loading) return <DetailSkeleton />;
  if (error || !reg) {
    return (
      <ErrorState
        title="Couldn't load this entry"
        message={error === 'offline' ? 'This entry is not saved on this phone. Open it again when you are back online.' : undefined}
        onRetry={load}
      />
    );
  }

  const val = (v?: string | number | null) => (v != null && v !== '') ? String(v) : NONE;
  const name = fullName(reg.surname, reg.given_name);
  const canEdit = !!user && canEditRegistration(user.role);
  const unsent = reg._local?.kind === 'create';
  // An entry not sent yet can be discarded by whoever recorded it; a stored one needs the delete permission
  const canDelete = !!user && (unsent ? reg.created_by === user.id : canDeleteRegistration(user.role));

  const handleDiscard = () => {
    Alert.alert('Discard this entry?', 'It has not been sent, so the visit will not be recorded anywhere.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Discard entry',
        style: 'destructive',
        onPress: async () => {
          haptic('warning');
          await discardItem(reg._local!.outboxId);
          nav.goBack();
        },
      },
    ]);
  };

  const offlineDelete = () =>
    Alert.alert('Deleting needs a connection', 'An entry can only be deleted while the phone can reach the server. Try again when you are back online.');

  const handleDelete = () => {
    if (unsent) return handleDiscard();
    if (!isOnline()) return offlineDelete();
    Alert.alert(
      'Delete this entry?',
      `The register entry for ${name || reg.client_number || 'this client'} will be removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete entry',
          style: 'destructive',
          onPress: async () => {
            try {
              await registrationsApi.remove(reg.id);
              // Unsent changes to a deleted entry can never be saved
              const waiting = pendingUpdateFor(reg.id);
              if (waiting) await discardItem(waiting.id);
              nav.goBack();
            } catch (e) {
              if (isOfflineFailure(e)) offlineDelete();
              else Alert.alert("Couldn't delete the entry", 'The server refused it. Try again, or ask an administrator.');
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      {/* The entry resolves out of its skeleton: one short fade, not a sequence */}
      <Reveal rise={6} style={contentColumn}>
        <EntrySyncNotice reg={reg} onFix={() => nav.navigate('EditRegistration', { id: params.id })} onReview={() => nav.navigate('Sync')} />

        {/* Who and when */}
        <AppCard>
          <View style={styles.idHead}>
            <Text style={[styles.name, !name && styles.nameMissing]} accessibilityRole="header">
              {name || 'Name not recorded'}
            </Text>
            <StatusBadge
              label={reg.is_new_user ? 'New user' : 'Revisit'}
              variant={reg.is_new_user ? 'success' : 'warning'}
              dot
            />
          </View>
          <View style={styles.facts}>
            <Fact label="Client number" value={unsent ? (reg.is_visitor ? 'Visitor' : 'Given when sent') : reg.client_number || 'Visitor'} />
            <Fact label="Serial number" value={unsent ? NONE : String(reg.serial_number)} />
            <Fact label="Visit date" value={formatDate(reg.visit_date)} />
          </View>
        </AppCard>

        <SectionTitle title="Client information" />
        <AppCard padded={false}>
          <Row label="Sex" value={reg.sex === 'F' ? 'Female' : reg.sex === 'M' ? 'Male' : val(reg.sex)} />
          <Row label="Age group" value={reg.age_group ? (reg.age ? `${reg.age_group} (${reg.age} years)` : reg.age_group) : `${reg.age} years`} />
          <Row label="NIN" value={val(reg.nin)} />
          <Row label="Phone" value={val(reg.phone_number)} />
          <Row label="Address" value={[reg.village, reg.parish, reg.subcounty, reg.district].filter(Boolean).join(', ') || NONE} last />
        </AppCard>

        <SectionTitle title="Visit and counseling" />
        <AppCard padded={false}>
          <Row label="HTS" value={reg.hts_code ? getLabel('hts_code', reg.hts_code) : NONE} />
          <Row label="Previous method" value={reg.previous_method ? getLabel('fp_method', reg.previous_method) : NONE} />
          <Row label="Counseling" value={[
            reg.counseling_individual && 'Individual',
            reg.counseling_as_couple && 'Couple',
          ].filter(Boolean).join(', ') || NONE} />
          <Row label="Topics" value={[
            reg.counseling_om && 'OM',
            reg.counseling_se && 'SE',
            reg.counseling_wd && 'WD',
            reg.counseling_ms && 'MS',
          ].filter(Boolean).join(', ') || NONE} />
          <Row label="Switching" value={reg.is_switching ? `Yes (${getLabel('switching_reason', reg.switching_reason || '')})` : 'No'} last />
        </AppCard>

        <SectionTitle title="Contraceptives dispensed" />
        <AppCard padded={false}>
          <Row label="CoC cycles" value={val(reg.pills_coc_cycles)} />
          <Row label="POP cycles" value={val(reg.pills_pop_cycles)} />
          <Row label="ECP pieces" value={val(reg.pills_ecp_pieces)} />
          <Row label="Male condoms" value={val(reg.condoms_male_units)} />
          <Row label="Female condoms" value={val(reg.condoms_female_units)} />
          <Row label="DMPA-IM" value={val(reg.injectable_dmpa_im_doses)} />
          <Row label="DMPA-SC PA" value={val(reg.injectable_dmpa_sc_pa_doses)} />
          <Row label="DMPA-SC SI" value={val(reg.injectable_dmpa_sc_si_doses)} />
          <Row label="Implant 3 years" given={reg.implant_3_years} />
          <Row label="Implant 5 years" given={reg.implant_5_years} />
          <Row label="IUD Copper-T" given={reg.iud_copper_t} />
          <Row label="IUD hormonal 3 years" given={reg.iud_hormonal_3_years} />
          <Row label="IUD hormonal 5 years" given={reg.iud_hormonal_5_years} />
          <Row label="Tubal ligation" given={reg.tubal_ligation} />
          <Row label="Vasectomy" given={reg.vasectomy} />
          <Row label="FAM: Standard Days" given={reg.fam_standard_days} />
          <Row label="FAM: LAM" given={reg.fam_lam} />
          <Row label="FAM: Two Day" given={reg.fam_two_day} last />
        </AppCard>

        <SectionTitle title="Other services" />
        <AppCard padded={false}>
          <Row label="Postpartum FP" value={reg.postpartum_fp_timing ? getLabel('postpartum_fp_timing', reg.postpartum_fp_timing) : NONE} />
          <Row label="Post-abortion FP" value={reg.post_abortion_fp_timing ? getLabel('post_abortion_fp_timing', reg.post_abortion_fp_timing) : NONE} />
          <Row label="Side effects" value={val(reg.side_effects)} />
          <Row label="Cervical screening" value={reg.cervical_screening_method ? getLabel('cervical_screening_method', reg.cervical_screening_method) : NONE} />
          <Row label="Cervical status" value={reg.cervical_cancer_status ? getLabel('cervical_cancer_status', reg.cervical_cancer_status) : NONE} />
          <Row label="Breast screening" value={reg.breast_cancer_screening ? getLabel('breast_cancer_screening', reg.breast_cancer_screening) : NONE} />
          <Row label="Screened for STIs" value={reg.screened_for_sti === true ? 'Yes' : reg.screened_for_sti === false ? 'No' : NONE} />
          <Row label="Referral number" value={val(reg.referral_number)} />
          <Row label="Referral reason" value={val(reg.referral_reason)} />
          <Row label="Remarks" value={val(reg.remarks)} last />
        </AppCard>

        <Text style={styles.metaText}>
          {unsent ? 'Saved on this phone' : 'Recorded'} {formatDate(reg.created_at)} · {reg.facility?.name || 'Facility not recorded'}
        </Text>

        {(canEdit || canDelete) && (
          <View style={styles.actions}>
            {canEdit && (
              <AppButton
                title="Edit"
                variant="secondary"
                icon="create-outline"
                onPress={() => nav.navigate('EditRegistration', { id: params.id })}
                style={styles.action}
              />
            )}
            {canDelete && (
              <AppButton title={unsent ? 'Discard' : 'Delete'} variant="dangerQuiet" icon="trash-outline" onPress={handleDelete} style={styles.action} />
            )}
          </View>
        )}
      </Reveal>
    </ScrollView>
  );
}

/**
 * Where this entry stands when it is not simply on the server: recorded or changed on this
 * phone and not sent, refused, changed elsewhere too, or read from the phone's copy offline.
 */
function EntrySyncNotice({ reg, onFix, onReview }: { reg: FPRegistration; onFix: () => void; onReview: () => void }) {
  const local = reg._local;
  let tone: 'warning' | 'danger' | 'neutral';
  let icon: keyof typeof Ionicons.glyphMap;
  let title: string;
  let body: string;
  let action: { label: string; onPress: () => void } | null = null;

  if (local?.status === 'pending') {
    tone = 'warning';
    icon = 'cloud-upload-outline';
    title = local.kind === 'create' ? 'Saved on this phone, not sent yet' : 'Your changes are not sent yet';
    body =
      local.kind === 'create'
        ? 'It gets its serial and client numbers when it reaches the server, which happens by itself once the phone is back online.'
        : 'What you see includes them. They are sent by themselves once the phone is back online.';
  } else if (local?.status === 'rejected') {
    tone = 'danger';
    icon = 'alert-circle-outline';
    title = 'The server did not accept this';
    body = 'Open the entry, correct what the server asked for, and save again.';
    action = { label: 'Fix', onPress: onFix };
  } else if (local?.status === 'conflict') {
    tone = 'danger';
    icon = 'git-compare-outline';
    title = 'Someone else changed this entry too';
    body = 'Your changes are kept on this phone until you choose which values to keep.';
    action = { label: 'Choose values', onPress: onReview };
  } else if (local?.status === 'gone') {
    tone = 'danger';
    icon = 'alert-circle-outline';
    title = 'This entry was deleted on the server';
    body = 'Your changes to it cannot be saved.';
    action = { label: 'Review', onPress: onReview };
  } else if (reg._cachedAt) {
    tone = 'neutral';
    icon = 'cloud-offline-outline';
    title = 'Offline: the copy saved on this phone';
    body = `Last updated from the server ${agoText(reg._cachedAt)}. Changes made elsewhere since then show when you are back online.`;
  } else {
    return null;
  }

  const t = noticeTones[tone];
  return (
    <View style={[styles.notice, { backgroundColor: t.bg }]} accessibilityLiveRegion="polite">
      <Ionicons name={icon} size={20} color={t.ink} style={styles.noticeIcon} />
      <View style={styles.noticeText}>
        <Text style={[styles.noticeTitle, { color: t.ink }]}>{title}</Text>
        <Text style={[styles.noticeBody, { color: t.sub }]}>{body}</Text>
        {action && (
          <AppButton title={action.label} size="sm" variant="onPrimary" onPress={action.onPress} style={styles.noticeAction} />
        )}
      </View>
    </View>
  );
}

const noticeTones = {
  warning: { bg: colors.warningLight, ink: colors.warningText, sub: colors.warningText },
  danger: { bg: colors.dangerLight, ink: colors.dangerText, sub: colors.dangerText },
  neutral: { bg: colors.fill, ink: colors.text, sub: colors.textSecondary },
};

function SectionTitle({ title }: { title: string }) {
  return (
    <Text style={styles.sectionTitle} accessibilityRole="header">
      {title}
    </Text>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue} selectable>
        {value}
      </Text>
    </View>
  );
}

/** `given` is for methods recorded as yes/no: a tick when provided, a dash when not. */
function Row({ label, value, given, last }: { label: string; value?: string; given?: boolean; last?: boolean }) {
  const text = given === undefined ? value ?? NONE : given ? 'Yes' : NONE;
  const empty = text === NONE;
  return (
    <View
      style={[styles.row, !last && styles.rowDivider]}
      accessible
      accessibilityLabel={`${label}: ${empty ? 'none' : text}`}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowValueWrap}>
        {given && <Ionicons name="checkmark-circle" size={16} color={colors.success} />}
        <Text style={[styles.rowValue, empty && styles.rowValueEmpty]}>{text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.sm },

  idHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  name: { ...typography.h2, color: colors.text, flex: 1 },
  nameMissing: { color: colors.textSecondary },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.xxl,
    rowGap: spacing.md,
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  fact: { minWidth: 96 },
  factLabel: { ...typography.bodySmall, color: colors.textMuted },
  factValue: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24, color: colors.text },

  sectionTitle: {
    ...typography.h3,
    color: colors.text,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.lg,
    minHeight: 44,
    paddingVertical: spacing.md,
    marginHorizontal: spacing.lg,
  },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  // The label keeps its natural width (up to half the row); the value takes what is left
  rowLabel: { ...typography.body, color: colors.textSecondary, flexShrink: 1, maxWidth: '50%' },
  rowValueWrap: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  rowValue: { ...typography.bodyMedium, ...numeric, color: colors.text, textAlign: 'right', flexShrink: 1 },
  rowValueEmpty: { fontFamily: fonts.regular, color: colors.textMuted },

  metaText: { ...typography.bodySmall, color: colors.textMuted, marginTop: spacing.xl, textAlign: 'center' },

  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.lg, borderRadius: radii.lg, marginBottom: spacing.lg },
  noticeIcon: { marginTop: 1 },
  noticeText: { flex: 1, minWidth: 0 },
  noticeTitle: { ...typography.h4 },
  noticeBody: { ...typography.bodySmall, marginTop: 2 },
  noticeAction: { alignSelf: 'flex-start', marginTop: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl },
  action: { flex: 1 },
});

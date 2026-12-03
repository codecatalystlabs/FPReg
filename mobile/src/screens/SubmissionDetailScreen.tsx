import React, { useEffect, useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Alert } from 'react-native';
import { RouteProp, useRoute, useNavigation } from '@react-navigation/native';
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
import { useOptionSetStore } from '../store/optionSetStore';
import { useAuthStore } from '../store/authStore';
import { canEditRegistration, canDeleteRegistration } from '../utils/permissions';
import { formatDate, fullName } from '../utils/format';
import { colors, contentColumn, fonts, numeric, spacing, typography } from '../theme';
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
  const [error, setError] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(false);
    try {
      const data = await registrationsApi.getById(params.id);
      setReg(data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [params.id]);

  if (loading) return <DetailSkeleton />;
  if (error || !reg) return <ErrorState title="Couldn't load this entry" onRetry={load} />;

  const val = (v?: string | number | null) => (v != null && v !== '') ? String(v) : NONE;
  const name = fullName(reg.surname, reg.given_name);
  const canEdit = !!user && canEditRegistration(user.role);
  const canDelete = !!user && canDeleteRegistration(user.role);

  const handleDelete = () => {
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
              nav.goBack();
            } catch {
              Alert.alert("Couldn't delete the entry", 'Check your connection and try again.');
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
            <Fact label="Client number" value={reg.client_number || 'Visitor'} />
            <Fact label="Serial number" value={String(reg.serial_number)} />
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
          Recorded {formatDate(reg.created_at)} · {reg.facility?.name || 'Facility not recorded'}
        </Text>

        {(canEdit || canDelete) && (
          <View style={styles.actions}>
            {canEdit && (
              <AppButton
                title="Edit"
                variant="secondary"
                icon="create-outline"
                onPress={() => nav.navigate('EditRegistration', { id: reg.id })}
                style={styles.action}
              />
            )}
            {canDelete && (
              <AppButton title="Delete" variant="dangerQuiet" icon="trash-outline" onPress={handleDelete} style={styles.action} />
            )}
          </View>
        )}
      </Reveal>
    </ScrollView>
  );
}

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
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl },
  action: { flex: 1 },
});

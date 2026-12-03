import React, { useEffect, useState, useMemo } from 'react';
import {
  ScrollView,
  View,
  Text,
  Alert,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { RouteProp, useRoute, useNavigation } from '@react-navigation/native';
import { useForm, Controller } from 'react-hook-form';
import { AppInput } from '../components/AppInput';
import { AppSelect } from '../components/AppSelect';
import { AppDatePicker } from '../components/AppDatePicker';
import { AppCheckbox } from '../components/AppCheckbox';
import { AppSegmented } from '../components/AppSegmented';
import { AppButton } from '../components/AppButton';
import { FormSection } from '../components/FormSection';
import { Reveal } from '../components/Reveal';
import { FormSkeleton } from '../components/SkeletonLayouts';
import { ErrorState } from '../components/ErrorState';
import { useOptionSetStore } from '../store/optionSetStore';
import { registrationsApi } from '../api/registrations';
import { formatOptionalNumberDisplay } from '../utils/numberInput';
import { AGE_GROUPS, ageGroupForAge } from '../constants';
import { logger } from '../utils/logger';
import { colors, contentColumn, haptic, spacing } from '../theme';
import type { FPRegistration, RegistrationInput, OptionSetItem } from '../types';
import type { MainStackParamList } from '../navigation/MainNavigator';
import { AxiosError } from 'axios';

type RouteP = RouteProp<MainStackParamList, 'EditRegistration'>;

function toOptions(items: OptionSetItem[]) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((i) => i != null && (i.code != null && i.code !== ''))
    .map((i) => ({
      value: String(i.code),
      label: `${i.code} – ${i.label ?? i.code}`,
    }));
}

function regToInput(reg: FPRegistration): RegistrationInput {
  return {
    visit_date: reg.visit_date, is_visitor: reg.is_visitor, nin: reg.nin || '',
    surname: reg.surname, given_name: reg.given_name, phone_number: reg.phone_number || '',
    village: reg.village || '', parish: reg.parish || '', subcounty: reg.subcounty || '',
    district: reg.district || '', sex: reg.sex,
    // The group is what is edited. An exact age recorded earlier is kept by the server while the group stays the same
    age_group: reg.age_group || ageGroupForAge(reg.age), age: 0,
    is_new_user: reg.is_new_user, is_revisit: reg.is_revisit,
    previous_method: reg.previous_method || '', hts_code: reg.hts_code || '',
    counseling_individual: reg.counseling_individual, counseling_as_couple: reg.counseling_as_couple,
    counseling_om: reg.counseling_om, counseling_se: reg.counseling_se,
    counseling_wd: reg.counseling_wd, counseling_ms: reg.counseling_ms,
    is_switching: reg.is_switching, switching_reason: reg.switching_reason || '',
    pills_coc_cycles: reg.pills_coc_cycles, pills_pop_cycles: reg.pills_pop_cycles,
    pills_ecp_pieces: reg.pills_ecp_pieces, condoms_male_units: reg.condoms_male_units,
    condoms_female_units: reg.condoms_female_units,
    injectable_dmpa_im_doses: reg.injectable_dmpa_im_doses,
    injectable_dmpa_sc_pa_doses: reg.injectable_dmpa_sc_pa_doses,
    injectable_dmpa_sc_si_doses: reg.injectable_dmpa_sc_si_doses,
    implant_3_years: reg.implant_3_years, implant_5_years: reg.implant_5_years,
    iud_copper_t: reg.iud_copper_t, iud_hormonal_3_years: reg.iud_hormonal_3_years,
    iud_hormonal_5_years: reg.iud_hormonal_5_years,
    tubal_ligation: reg.tubal_ligation, vasectomy: reg.vasectomy,
    fam_standard_days: reg.fam_standard_days, fam_lam: reg.fam_lam, fam_two_day: reg.fam_two_day,
    postpartum_fp_timing: reg.postpartum_fp_timing || '',
    post_abortion_fp_timing: reg.post_abortion_fp_timing || '',
    implant_removal_reason: reg.implant_removal_reason || '',
    implant_removal_timing: reg.implant_removal_timing || '',
    iud_removal_reason: reg.iud_removal_reason || '',
    iud_removal_timing: reg.iud_removal_timing || '',
    side_effects: reg.side_effects || '',
    cervical_screening_method: reg.cervical_screening_method || '',
    cervical_cancer_status: reg.cervical_cancer_status || '',
    cervical_cancer_treatment: reg.cervical_cancer_treatment || '',
    breast_cancer_screening: reg.breast_cancer_screening || '',
    screened_for_sti: reg.screened_for_sti ?? null,
    referral_number: reg.referral_number || '', referral_reason: reg.referral_reason || '',
    remarks: reg.remarks || '',
  };
}

function formatApiError(e: unknown, fallback: string): string {
  if (e instanceof AxiosError) {
    const data = e.response?.data as { message?: string; errors?: Array<{ field?: string; message?: string }> } | undefined;
    if (Array.isArray(data?.errors) && data.errors.length > 0) {
      const lines = data.errors
        .map((err) => err?.message)
        .filter((m): m is string => !!m);
      if (lines.length > 0) return lines.join('\n');
    }
    if (data?.message) return data.message;
  }
  return fallback;
}

export function EditRegistrationScreen() {
  const { params } = useRoute<RouteP>();
  const nav = useNavigation();
  const sets = useOptionSetStore((s) => s.sets);
  const fetchSets = useOptionSetStore((s) => s.fetchAll);
  const [reg, setReg] = useState<FPRegistration | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchSets();
    (async () => {
      try {
        const data = await registrationsApi.getById(params.id);
        setReg(data);
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [params.id, fetchSets]);

  if (loading) return <FormSkeleton />;
  if (error || !reg) return <ErrorState title="Couldn't load this entry" message="Go back and open it again when you have a connection." />;

  return <EditForm reg={reg} sets={sets} submitting={submitting} setSubmitting={setSubmitting} nav={nav} />;
}

function EditForm({
  reg,
  sets,
  submitting,
  setSubmitting,
  nav,
}: {
  reg: FPRegistration;
  sets: any;
  submitting: boolean;
  setSubmitting: (v: boolean) => void;
  nav: any;
}) {
  const { control, handleSubmit, watch, setValue, formState: { errors } } = useForm<RegistrationInput>({
    defaultValues: regToInput(reg),
  });

  const watchSex = watch('sex');
  const watchAgeGroup = watch('age_group');
  const recordedGroup = reg.age_group || ageGroupForAge(reg.age);
  const watchRevisit = watch('is_revisit');
  const watchNewUser = watch('is_new_user');
  const watchSwitching = watch('is_switching');
  const watchCervStatus = watch('cervical_cancer_status');
  const watchImplRemoval = watch('implant_removal_reason');
  const watchIudRemoval = watch('iud_removal_reason');

  // Female clients stop at 25–49: the 50+ group is not offered, and is cleared if it was set
  const ageOptions = useMemo(
    () =>
      AGE_GROUPS.filter((g) => watchSex !== 'F' || g.value !== '50+').map((g) => ({ value: g.value, label: g.label, spoken: g.long })),
    [watchSex],
  );
  useEffect(() => {
    if (watchSex === 'F' && watchAgeGroup === '50+') setValue('age_group', '');
  }, [watchSex, watchAgeGroup, setValue]);

  useEffect(() => {
    if (!watchRevisit) setValue('previous_method', '');
  }, [watchRevisit, setValue]);

  useEffect(() => {
    if (!watchSwitching) setValue('switching_reason', '');
  }, [watchSwitching, setValue]);

  const opts = useMemo(() => ({
    hts: toOptions(sets.hts_code || []),
    fpMethod: toOptions(sets.fp_method || []),
    switchReason: toOptions(sets.switching_reason || []),
    ppTiming: toOptions(sets.postpartum_fp_timing || []),
    paTiming: toOptions(sets.post_abortion_fp_timing || []),
    larcReason: toOptions(sets.larc_removal_reason || []),
    larcTiming: toOptions(sets.larc_removal_timing || []),
    cervMethod: toOptions(sets.cervical_screening_method || []),
    cervStatus: toOptions(sets.cervical_cancer_status || []),
    cervTreat: toOptions(sets.cervical_cancer_treatment || []),
    breastScreen: toOptions(sets.breast_cancer_screening || []),
    sideEffects: sets.side_effect || [],
  }), [sets]);

  const onSubmit = async (data: RegistrationInput) => {
    const problems: string[] = [];
    if (!data.visit_date || !/^\d{4}-\d{2}-\d{2}$/.test(data.visit_date)) {
      problems.push('Visit date is required.');
    }
    if (!data.sex) problems.push('Sex is required.');
    if (!data.age_group) problems.push("The client's age group is required.");
    if (data.sex === 'F' && data.age_group === '50+') {
      problems.push('For female clients the oldest group is 25\u201349.');
    }
    if (data.is_new_user === data.is_revisit) {
      problems.push('Choose either New user or Revisit.');
    }
    if (data.is_revisit && !data.previous_method?.trim()) {
      problems.push('Previous method is required for a revisit.');
    }
    if (data.is_switching && !data.switching_reason?.trim()) {
      problems.push('Reason for switching is required when switching method.');
    }
    if (problems.length > 0) {
      haptic('warning');
      Alert.alert('Check the form', problems.join('\n'));
      return;
    }

    setSubmitting(true);
    try {
      await registrationsApi.update(reg.id, data);
      haptic('success');
      Alert.alert('Entry updated', 'Your changes have been saved.', [
        { text: 'OK', onPress: () => nav.goBack() },
      ]);
    } catch (e) {
      const fallback = 'Check your connection and try again. Your changes are still on this screen.';
      const msg = formatApiError(e, fallback);
      haptic('error');
      Alert.alert("Couldn't save your changes", msg);
      logger.error('Registration', 'Update failed', e);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Reveal rise={6} style={contentColumn}>
        <FormSection title="Visit information" icon="calendar">
          <Controller control={control} name="visit_date" render={({ field }) => (
            <AppDatePicker label="Visit date" value={field.value} onChange={field.onChange} required />
          )} />
        </FormSection>

        <FormSection title="Client information" icon="person">
          <Controller control={control} name="surname" render={({ field }) => (
            <AppInput label="Surname" value={field.value} onChangeText={field.onChange} autoCapitalize="words" maxLength={100} />
          )} />
          <Controller control={control} name="given_name" render={({ field }) => (
            <AppInput label="Given name" value={field.value} onChangeText={field.onChange} autoCapitalize="words" maxLength={100} />
          )} />
          <Controller control={control} name="sex" render={({ field }) => (
            <AppSegmented label="Sex" options={[{ value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }]} value={field.value} onChange={field.onChange} required />
          )} />
          <Controller control={control} name="age_group" render={({ field }) => (
            <AppSegmented
              label="Age group"
              options={ageOptions}
              value={field.value}
              onChange={field.onChange}
              helpText={
                reg.age > 0 && field.value === recordedGroup
                  ? `Recorded as ${reg.age} years. The exact age is kept unless you change the group.`
                  : watchSex === 'F'
                    ? 'For female clients the oldest group is 25\u201349'
                    : undefined
              }
              required
            />
          )} />
          <Controller control={control} name="phone_number" render={({ field }) => (
            <AppInput label="Phone" value={field.value} onChangeText={field.onChange} keyboardType="phone-pad" maxLength={20} />
          )} />
        </FormSection>

        <FormSection title="Visit type" icon="clipboard">
          <AppSegmented
            label="Visit type"
            options={[{ value: 'new', label: 'New user' }, { value: 'revisit', label: 'Revisit' }]}
            value={watchNewUser ? 'new' : watchRevisit ? 'revisit' : ''}
            onChange={(v) => {
              setValue('is_new_user', v === 'new');
              setValue('is_revisit', v === 'revisit');
            }}
            required
          />
          {watchRevisit && (
            <Controller control={control} name="previous_method" render={({ field }) => (
              <AppSelect label="Previous method" options={opts.fpMethod} value={field.value} onChange={field.onChange} required />
            )} />
          )}
          <Controller control={control} name="hts_code" render={({ field }) => (
            <AppSelect label="HTS code" options={opts.hts} value={field.value} onChange={field.onChange} />
          )} />
        </FormSection>

        <FormSection title="Counseling" icon="chatbubbles">
          <Controller
            control={control}
            name="counseling_individual"
            render={({ field: ind }) => (
              <Controller
                control={control}
                name="counseling_as_couple"
                render={({ field: cou }) => (
                  <AppSegmented
                    label="Counseled"
                    options={[{ value: 'individual', label: 'Individually' }, { value: 'couple', label: 'As couple' }]}
                    value={ind.value ? 'individual' : cou.value ? 'couple' : ''}
                    onChange={(v) => {
                      ind.onChange(v === 'individual');
                      cou.onChange(v === 'couple');
                    }}
                    allowDeselect
                  />
                )}
              />
            )}
          />
          <Controller control={control} name="is_switching" render={({ field }) => (
            <AppCheckbox label="Switching method" value={field.value} onChange={field.onChange} />
          )} />
          {watchSwitching && (
            <Controller control={control} name="switching_reason" render={({ field }) => (
              <AppSelect label="Reason for switching" options={opts.switchReason} value={field.value} onChange={field.onChange} required />
            )} />
          )}
        </FormSection>

        <FormSection title="Referral and remarks" icon="document-text">
          <Controller control={control} name="referral_number" render={({ field }) => (
            <AppInput label="Referral number" value={field.value} onChangeText={field.onChange} maxLength={50} />
          )} />
          <Controller control={control} name="remarks" render={({ field }) => (
            <AppInput label="Remarks" value={field.value} onChangeText={field.onChange} multiline numberOfLines={3} />
          )} />
        </FormSection>

        <AppButton
          title="Save changes"
          icon="checkmark"
          onPress={handleSubmit(onSubmit as any)}
          loading={submitting}
          size="lg"
        />
        </Reveal>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
});

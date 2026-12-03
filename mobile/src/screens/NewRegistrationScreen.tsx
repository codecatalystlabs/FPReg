import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  ScrollView,
  View,
  Text,
  Alert,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { AppInput } from '../components/AppInput';
import { AppSelect } from '../components/AppSelect';
import { AppDatePicker } from '../components/AppDatePicker';
import { AppCheckbox } from '../components/AppCheckbox';
import { AppSegmented } from '../components/AppSegmented';
import { AppButton } from '../components/AppButton';
import { FormSection, FieldGroup } from '../components/FormSection';
import { Reveal } from '../components/Reveal';
import { SavedSheet } from '../components/SavedSheet';
import { SyncBanner } from '../components/SyncBanner';
import { useBottomSpace } from '../navigation/tabBarInset';
import { useOptionSetStore } from '../store/optionSetStore';
import { useAuthStore } from '../store/authStore';
import { submitCreate } from '../offline/sync';
import { facilitiesApi } from '../api/facilities';
import { useAsyncList } from '../utils/useAsyncList';
import { todayISO } from '../utils/format';
import { AGE_GROUPS } from '../constants';
import {
  formatOptionalNumberDisplay,
  parseNonNegWhileTyping,
  parseQtyWhileTyping,
} from '../utils/numberInput';
import { logger } from '../utils/logger';
import { colors, contentColumn, haptic, spacing, typography } from '../theme';
import type { RegistrationInput, OptionSetItem, Facility } from '../types';

function isRealCalendarDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

const schema = z.object({
  visit_date: z.string().min(1, 'Visit date is required').refine(isRealCalendarDate, {
    message: 'Choose a valid calendar date',
  }),
  is_visitor: z.boolean().optional(),
  nin: z.string().max(30, 'NIN must be 30 characters or fewer').optional(),
  surname: z.string().max(100, 'Surname must be 100 characters or fewer').optional(),
  given_name: z.string().max(100, 'Given name must be 100 characters or fewer').optional(),
  phone_number: z.string().max(20, 'Phone number must be 20 characters or fewer').optional(),
  village: z.string().max(100, 'Village must be 100 characters or fewer').optional(),
  parish: z.string().max(100, 'Parish must be 100 characters or fewer').optional(),
  subcounty: z.string().max(100, 'Subcounty must be 100 characters or fewer').optional(),
  district: z.string().max(100, 'District must be 100 characters or fewer').optional(),
  sex: z.string().min(1, 'Sex is required'),
  age_group: z.string().min(1, 'Age group is required'),
  age: z.number().optional(),
  is_new_user: z.boolean(),
  is_revisit: z.boolean(),
  previous_method: z.string().optional(),
  hts_code: z.string().optional(),
  counseling_individual: z.boolean().optional(),
  counseling_as_couple: z.boolean().optional(),
  counseling_om: z.boolean().optional(),
  counseling_se: z.boolean().optional(),
  counseling_wd: z.boolean().optional(),
  counseling_ms: z.boolean().optional(),
  is_switching: z.boolean().optional(),
  switching_reason: z.string().optional(),
  pills_coc_cycles: z.number().min(0).max(3, 'CoCs max is 3 cycles'),
  pills_pop_cycles: z.number().min(0).max(3, 'POP max is 3 cycles'),
  pills_ecp_pieces: z.number().min(0).max(1, 'ECP max is 1'),
  condoms_male_units: z.number().min(0).max(144, 'Male condoms max is 144'),
  condoms_female_units: z.number().min(0),
  injectable_dmpa_im_doses: z.number().min(0).max(1, 'DMPA-IM max is 1'),
  injectable_dmpa_sc_pa_doses: z.number().min(0).max(4, 'DMPA-SC PA max is 4'),
  injectable_dmpa_sc_si_doses: z.number().min(0).max(4, 'DMPA-SC SI max is 4'),
  implant_3_years: z.boolean(),
  implant_5_years: z.boolean(),
  iud_copper_t: z.boolean(),
  iud_hormonal_3_years: z.boolean(),
  iud_hormonal_5_years: z.boolean(),
  tubal_ligation: z.boolean(),
  vasectomy: z.boolean(),
  fam_standard_days: z.boolean().optional(),
  fam_lam: z.boolean().optional(),
  fam_two_day: z.boolean().optional(),
  postpartum_fp_timing: z.string().optional(),
  post_abortion_fp_timing: z.string().optional(),
  implant_removal_reason: z.string().optional(),
  implant_removal_timing: z.string().optional(),
  iud_removal_reason: z.string().optional(),
  iud_removal_timing: z.string().optional(),
  side_effects: z.string().max(200, 'Side effects must be 200 characters or fewer').optional(),
  cervical_screening_method: z.string().optional(),
  cervical_cancer_status: z.string().optional(),
  cervical_cancer_treatment: z.string().optional(),
  breast_cancer_screening: z.string().optional(),
  screened_for_sti: z.boolean().nullable().optional(),
  referral_number: z.string().max(50, 'Referral number must be 50 characters or fewer').optional(),
  referral_reason: z.string().max(300, 'Referral reason must be 300 characters or fewer').optional(),
  remarks: z.string().optional(),
}).passthrough().refine((d) => d.is_new_user !== d.is_revisit, {
  message: 'Must be either new user or revisit',
  path: ['is_new_user'],
}).refine((d) => !d.is_revisit || (d.previous_method != null && d.previous_method.trim().length > 0), {
  message: 'Previous method is required for revisit',
  path: ['previous_method'],
}).refine((d) => !d.is_switching || (d.switching_reason != null && d.switching_reason.trim().length > 0), {
  message: 'Reason for switching is required when switching method',
  path: ['switching_reason'],
}).refine((d) => {
  // Permanent methods max=1 (already enforced by UI but keep as validation)
  return !(d.tubal_ligation && d.vasectomy);
}, {
  message: 'Only one permanent method is allowed',
  path: ['tubal_ligation'],
}).refine((d) => {
  // The register has no 50+ column for female clients
  return d.sex !== 'F' || d.age_group !== '50+';
}, {
  message: 'For female clients the oldest group is 25\u201349',
  path: ['age_group'],
}).superRefine((d, ctx) => {
  // Postpartum vs post-abortion timing: either one or none, but not both.
  if (d.postpartum_fp_timing && d.post_abortion_fp_timing) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Choose either postpartum or post-abortion timing, not both',
      path: ['postpartum_fp_timing'],
    });
  }
});

const defaultValues: RegistrationInput = {
  visit_date: todayISO(), is_visitor: false, nin: '', surname: '', given_name: '',
  phone_number: '', village: '', parish: '', subcounty: '', district: '',
  sex: '', age_group: '', age: 0, is_new_user: false, is_revisit: false, previous_method: '',
  hts_code: '', counseling_individual: false, counseling_as_couple: false,
  counseling_om: false, counseling_se: false, counseling_wd: false, counseling_ms: false,
  is_switching: false, switching_reason: '',
  pills_coc_cycles: 0, pills_pop_cycles: 0, pills_ecp_pieces: 0,
  condoms_male_units: 0, condoms_female_units: 0,
  injectable_dmpa_im_doses: 0, injectable_dmpa_sc_pa_doses: 0, injectable_dmpa_sc_si_doses: 0,
  implant_3_years: false, implant_5_years: false,
  iud_copper_t: false, iud_hormonal_3_years: false, iud_hormonal_5_years: false,
  tubal_ligation: false, vasectomy: false,
  fam_standard_days: false, fam_lam: false, fam_two_day: false,
  postpartum_fp_timing: '', post_abortion_fp_timing: '',
  implant_removal_reason: '', implant_removal_timing: '',
  iud_removal_reason: '', iud_removal_timing: '',
  side_effects: '', cervical_screening_method: '', cervical_cancer_status: '',
  cervical_cancer_treatment: '', breast_cancer_screening: '',
  screened_for_sti: null, referral_number: '', referral_reason: '', remarks: '',
};

function toOptions(items: OptionSetItem[]) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((i) => i != null && (i.code != null && i.code !== ''))
    .map((i, idx) => ({
      value: String(i.code),
      label: `${i.code} – ${i.label ?? i.code}`,
    }));
}

export function NewRegistrationScreen() {
  const nav = useNavigation();
  const user = useAuthStore((s) => s.user);
  const needsFacilityPicker =
    user?.role === 'district_biostatistician' ||
    (user?.role === 'superadmin' && !user?.facility_id);
  const sets = useOptionSetStore((s) => s.sets);
  const fetchSets = useOptionSetStore((s) => s.fetchAll);
  const [submitting, setSubmitting] = useState(false);
  const [entryFacilityId, setEntryFacilityId] = useState('');
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const bottomSpace = useBottomSpace();
  /**
   * Set once an entry is saved: the confirmation shows the client number the register assigned,
   * or says the entry is on this phone and gets its number when it is sent (`queued`)
   */
  const [saved, setSaved] = useState<{ clientNumber: string; queued: boolean; visitor: boolean; needsSignIn: boolean } | null>(null);

  useEffect(() => { fetchSets(); }, []);

  // The reporting-facility picker shows this list loading, failing (tap to retry) or loaded
  const facilityList = useAsyncList<Facility>(useCallback(() => facilitiesApi.listAll(), []), needsFacilityPicker);
  const districtFacilities = facilityList.items;

  const { control, handleSubmit, watch, setValue, reset, formState: { errors } } = useForm<RegistrationInput>({
    defaultValues,
    resolver: zodResolver(schema) as any,
  });

  const watchSex = watch('sex');
  const watchAgeGroup = watch('age_group');

  // Female clients stop at 25–49: the 50+ group is not offered, and is cleared if it was chosen first
  const ageOptions = useMemo(
    () =>
      AGE_GROUPS.filter((g) => watchSex !== 'F' || g.value !== '50+').map((g) => ({ value: g.value, label: g.label, spoken: g.long })),
    [watchSex],
  );
  useEffect(() => {
    if (watchSex === 'F' && watchAgeGroup === '50+') {
      setValue('age_group', '', { shouldValidate: !!errors.age_group });
    }
  }, [watchSex, watchAgeGroup, setValue]);

  const watchRevisit = watch('is_revisit');
  const watchNewUser = watch('is_new_user');
  const watchSwitching = watch('is_switching');
  const watchCervStatus = watch('cervical_cancer_status');
  const watchImplRemoval = watch('implant_removal_reason');
  const watchIudRemoval = watch('iud_removal_reason');

  const pillsCoc = watch('pills_coc_cycles');
  const pillsPop = watch('pills_pop_cycles');
  const pillsEcp = watch('pills_ecp_pieces');
  const condomsM = watch('condoms_male_units');
  const condomsF = watch('condoms_female_units');
  const injIm = watch('injectable_dmpa_im_doses');
  const injPa = watch('injectable_dmpa_sc_pa_doses');
  const injSi = watch('injectable_dmpa_sc_si_doses');
  const impl3 = watch('implant_3_years');
  const impl5 = watch('implant_5_years');
  const iudCu = watch('iud_copper_t');
  const iudH3 = watch('iud_hormonal_3_years');
  const iudH5 = watch('iud_hormonal_5_years');
  const tubal = watch('tubal_ligation');
  const vasec = watch('vasectomy');
  const famSd = watch('fam_standard_days');
  const famLam = watch('fam_lam');
  const famTwo = watch('fam_two_day');

  const hasPills = (pillsCoc || 0) > 0 || (pillsPop || 0) > 0 || (pillsEcp || 0) > 0;
  const hasCondoms = (condomsM || 0) > 0 || (condomsF || 0) > 0;
  const hasInjectables = (injIm || 0) > 0 || (injPa || 0) > 0 || (injSi || 0) > 0;
  const hasImplant = !!(impl3 || impl5);
  const hasIud = !!(iudCu || iudH3 || iudH5);
  const hasPermanent = !!(tubal || vasec);
  const hasFam = !!(famSd || famLam || famTwo);
  const anyMethod = hasPills || hasCondoms || hasInjectables || hasImplant || hasIud || hasPermanent || hasFam;

  const showSideEffects = watchSex === 'F' && (hasPills || hasInjectables || hasImplant || hasIud);

  const methodDisabled = {
    pills: anyMethod && !hasPills,
    condoms: anyMethod && !hasCondoms,
    injectables: anyMethod && !hasInjectables,
    implant: anyMethod && !hasImplant,
    iud: anyMethod && !hasIud,
    permanent: anyMethod && !hasPermanent,
    fam: anyMethod && !hasFam,
  };
  const injectableDisabled = {
    im: hasInjectables && (injIm || 0) === 0,
    pa: hasInjectables && (injPa || 0) === 0,
    si: hasInjectables && (injSi || 0) === 0,
  };
  const implantDisabled = {
    three: hasImplant && !impl3,
    five: hasImplant && !impl5,
  };
  const iudDisabled = {
    copper: hasIud && !iudCu,
    h3: hasIud && !iudH3,
    h5: hasIud && !iudH5,
  };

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
    sideEffects: (sets.side_effect ?? sets.side_effects ?? []) as OptionSetItem[],
  }), [sets]);

  // Clear side effects when not applicable
  useEffect(() => {
    if (!showSideEffects) {
      setValue('side_effects', '');
    }
  }, [showSideEffects, setValue]);

  // Clear sex-specific hidden fields when sex changes so stale values never lock out valid methods
  useEffect(() => {
    if (watchSex === 'M') {
      setValue('pills_coc_cycles', 0);
      setValue('pills_pop_cycles', 0);
      setValue('pills_ecp_pieces', 0);
      setValue('condoms_female_units', 0);
      setValue('injectable_dmpa_im_doses', 0);
      setValue('injectable_dmpa_sc_pa_doses', 0);
      setValue('injectable_dmpa_sc_si_doses', 0);
      setValue('implant_3_years', false);
      setValue('implant_5_years', false);
      setValue('iud_copper_t', false);
      setValue('iud_hormonal_3_years', false);
      setValue('iud_hormonal_5_years', false);
      setValue('tubal_ligation', false);
      setValue('fam_standard_days', false);
      setValue('fam_lam', false);
      setValue('fam_two_day', false);
      setValue('postpartum_fp_timing', '');
      setValue('post_abortion_fp_timing', '');
      setValue('implant_removal_reason', '');
      setValue('implant_removal_timing', '');
      setValue('iud_removal_reason', '');
      setValue('iud_removal_timing', '');
      setValue('side_effects', '');
      setValue('cervical_screening_method', '');
      setValue('cervical_cancer_status', '');
      setValue('cervical_cancer_treatment', '');
      setValue('breast_cancer_screening', '');
    } else if (watchSex === 'F') {
      setValue('vasectomy', false);
    }
  }, [watchSex, setValue]);

  // Clear dependent fields when their controlling toggle or option is cleared
  useEffect(() => {
    if (!watchRevisit) setValue('previous_method', '');
  }, [watchRevisit, setValue]);

  useEffect(() => {
    if (!watchSwitching) setValue('switching_reason', '');
  }, [watchSwitching, setValue]);

  useEffect(() => {
    if (!watchImplRemoval) setValue('implant_removal_timing', '');
  }, [watchImplRemoval, setValue]);

  useEffect(() => {
    if (!watchIudRemoval) setValue('iud_removal_timing', '');
  }, [watchIudRemoval, setValue]);

  useEffect(() => {
    if (watchCervStatus !== '2') setValue('cervical_cancer_treatment', '');
  }, [watchCervStatus, setValue]);

  const onSubmit = async (data: RegistrationInput) => {
    setSubmitting(true);
    try {
      if (needsFacilityPicker && !entryFacilityId) {
        Alert.alert('Select the reporting facility', 'Choose the facility this entry belongs to, at the top of the form.');
        setSubmitting(false);
        return;
      }
      const facility = needsFacilityPicker ? districtFacilities.find((f) => f.id === entryFacilityId) : undefined;
      // Saved on the phone first, then sent if the server can be reached (offline/sync.ts)
      const outcome = await submitCreate(
        data,
        needsFacilityPicker
          ? { facilityId: entryFacilityId, facility: facility && { id: facility.id, name: facility.name, code: facility.code } }
          : {},
      );
      if (outcome.kind === 'rejected' || outcome.kind === 'conflict') {
        // The server refused it: the form keeps everything so it can be corrected
        const details = outcome.kind === 'rejected' ? outcome.fieldErrors?.map((f) => f.message).join('\n') : '';
        haptic('error');
        Alert.alert("Couldn't save the entry", [outcome.kind === 'rejected' ? outcome.message : '', details].filter(Boolean).join('\n\n'));
        return;
      }
      // The New entry tab stays mounted, so clear the form before leaving: the next client starts blank
      reset({ ...defaultValues, visit_date: todayISO() });
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      setSaved(
        outcome.kind === 'saved'
          ? { clientNumber: outcome.registration.client_number || '', queued: false, visitor: !!outcome.registration.is_visitor, needsSignIn: false }
          : { clientNumber: '', queued: true, visitor: !!data.is_visitor, needsSignIn: outcome.needsSignIn },
      );
    } catch (e) {
      // Only reached when the phone itself could not store the entry
      haptic('error');
      Alert.alert("Couldn't save the entry", 'It could not be stored on this phone. Nothing you entered has been lost; try saving again.');
      logger.error('Registration', 'Create failed', e);
    } finally {
      setSubmitting(false);
    }
  };

  // Errors can sit far up the form: name them when Save is pressed
  const onInvalid = (formErrors: Record<string, { message?: string } | undefined>) => {
    const messages = Array.from(
      new Set(Object.values(formErrors).map((e) => e?.message).filter((m): m is string => !!m)),
    );
    haptic('warning');
    Alert.alert('Check the form', messages.length ? messages.join('\n') : 'Some fields need attention.');
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={scrollRef}
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={contentColumn}>

        <SyncBanner style={styles.banner} />

        {needsFacilityPicker && (
          <FormSection title="Reporting facility" icon="business" subtitle="The entry is saved under this facility">
            <AppSelect
              label="Facility"
              options={districtFacilities.map((f) => ({
                value: f.id,
                label: `${f.name} (${f.code})`,
              }))}
              value={entryFacilityId}
              onChange={setEntryFacilityId}
              placeholder="Select a facility"
              noun="facilities"
              loading={facilityList.loading}
              loadFailed={facilityList.failed}
              onRetry={facilityList.reload}
              required
            />
          </FormSection>
        )}

        {/* Visit Info */}
        <FormSection title="Visit information" icon="calendar">
          <Controller control={control} name="visit_date" render={({ field }) => (
            <AppDatePicker label="Visit date" value={field.value} onChange={field.onChange} error={errors.visit_date?.message} required />
          )} />
          <Controller control={control} name="is_visitor" render={({ field }) => (
            <AppCheckbox label="Visitor (no client number)" value={field.value} onChange={field.onChange} helpText="Tick if the client will not return for refills" />
          )} />
        </FormSection>

        {/* Client Info */}
        <FormSection title="Client information" icon="person" tag="Columns 2–7">
          <Controller control={control} name="nin" render={({ field }) => (
            <AppInput label="NIN" value={field.value} onChangeText={field.onChange} placeholder="National ID number" autoCapitalize="characters" autoCorrect={false} maxLength={30} error={errors.nin?.message} />
          )} />
          <Controller control={control} name="surname" render={({ field }) => (
            <AppInput label="Surname" value={field.value} onChangeText={field.onChange} autoCapitalize="words" maxLength={100} error={errors.surname?.message} />
          )} />
          <Controller control={control} name="given_name" render={({ field }) => (
            <AppInput label="Given name" value={field.value} onChangeText={field.onChange} autoCapitalize="words" maxLength={100} error={errors.given_name?.message} />
          )} />
          <Controller control={control} name="phone_number" render={({ field }) => (
            <AppInput label="Phone" value={field.value} onChangeText={field.onChange} keyboardType="phone-pad" maxLength={20} error={errors.phone_number?.message} />
          )} />
          <Controller control={control} name="sex" render={({ field }) => (
            <AppSegmented label="Sex" options={[{ value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }]} value={field.value} onChange={field.onChange} error={errors.sex?.message} required />
          )} />
          <Controller control={control} name="age_group" render={({ field }) => (
            <AppSegmented
              label="Age group"
              options={ageOptions}
              value={field.value}
              onChange={field.onChange}
              helpText={watchSex === 'F' ? 'For female clients the oldest group is 25\u201349' : undefined}
              error={errors.age_group?.message}
              required
            />
          )} />
          <FieldGroup title="Physical address">
            <Controller control={control} name="village" render={({ field }) => (
              <AppInput label="Village/Cell/Zone" value={field.value} onChangeText={field.onChange} autoCapitalize="words" maxLength={100} />
            )} />
            <Controller control={control} name="parish" render={({ field }) => (
              <AppInput label="Parish/Ward" value={field.value} onChangeText={field.onChange} autoCapitalize="words" maxLength={100} />
            )} />
            <Controller control={control} name="subcounty" render={({ field }) => (
              <AppInput label="Subcounty/Division" value={field.value} onChangeText={field.onChange} autoCapitalize="words" maxLength={100} />
            )} />
            <Controller control={control} name="district" render={({ field }) => (
              <AppInput label="District/City" value={field.value} onChangeText={field.onChange} autoCapitalize="words" maxLength={100} />
            )} />
          </FieldGroup>
        </FormSection>

        {/* Visit Type */}
        <FormSection title="Visit type" icon="clipboard" tag="Columns 8–11">
          <AppSegmented
            label="Visit type"
            options={[{ value: 'new', label: 'New user' }, { value: 'revisit', label: 'Revisit' }]}
            value={watchNewUser ? 'new' : watchRevisit ? 'revisit' : ''}
            onChange={(v) => {
              // Revisit first: the "new user or revisit" rule is checked when is_new_user is set
              setValue('is_revisit', v === 'revisit');
              setValue('is_new_user', v === 'new', { shouldValidate: !!errors.is_new_user });
            }}
            helpText="New user: first time using family planning"
            error={errors.is_new_user?.message}
            required
          />
          {/* Skip logic: a field the answer above has just made relevant fades up into place */}
          {watchRevisit && (
            <Reveal rise={6}>
              <Controller control={control} name="previous_method" render={({ field }) => (
                <AppSelect label="Previous method" options={opts.fpMethod} value={field.value} onChange={field.onChange} error={errors.previous_method?.message} required />
              )} />
            </Reveal>
          )}
          <Controller control={control} name="hts_code" render={({ field }) => (
            <AppSelect label="HTS code" options={opts.hts} value={field.value} onChange={field.onChange} />
          )} />
        </FormSection>

        {/* Counseling */}
        <FormSection title="FP counseling" icon="chatbubbles" tag="Columns 12–13">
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
          <FieldGroup title="Topics counseled (select all that apply)" tight>
            <View style={styles.chipRow}>
              <Controller control={control} name="counseling_om" render={({ field }) => (<AppCheckbox label="OM" value={field.value} onChange={field.onChange} compact />)} />
              <Controller control={control} name="counseling_se" render={({ field }) => (<AppCheckbox label="SE" value={field.value} onChange={field.onChange} compact />)} />
              <Controller control={control} name="counseling_wd" render={({ field }) => (<AppCheckbox label="WD" value={field.value} onChange={field.onChange} compact />)} />
              <Controller control={control} name="counseling_ms" render={({ field }) => (<AppCheckbox label="MS" value={field.value} onChange={field.onChange} compact />)} />
            </View>
          </FieldGroup>
          <Controller control={control} name="is_switching" render={({ field }) => (
            <AppCheckbox label="Switching method" value={field.value} onChange={field.onChange} />
          )} />
          {watchSwitching && (
            <Reveal rise={6}>
              <Controller control={control} name="switching_reason" render={({ field }) => (
                <AppSelect label="Reason for switching" options={opts.switchReason} value={field.value} onChange={field.onChange} error={errors.switching_reason?.message} required />
              )} />
            </Reveal>
          )}
        </FormSection>

        {/* Contraceptives */}
        <FormSection title="Contraceptives" icon="medkit" tag="Columns 14–20">
          {watchSex !== 'M' && (
            <FieldGroup title="Oral pills (cycles)">
              <View style={styles.fieldRow}>
                <View style={styles.fieldCell}>
                  <Controller control={control} name="pills_coc_cycles" render={({ field }) => (
                    <AppInput label="CoCs" value={String(field.value)} onChangeText={(v) => field.onChange(parseQtyWhileTyping(v, 3))} keyboardType="number-pad" selectTextOnFocus disabled={methodDisabled.pills} />
                  )} />
                </View>
                <View style={styles.fieldCell}>
                  <Controller control={control} name="pills_pop_cycles" render={({ field }) => (
                    <AppInput label="POP" value={String(field.value)} onChangeText={(v) => field.onChange(parseQtyWhileTyping(v, 3))} keyboardType="number-pad" selectTextOnFocus disabled={methodDisabled.pills} />
                  )} />
                </View>
                <View style={styles.fieldCell}>
                  <Controller control={control} name="pills_ecp_pieces" render={({ field }) => (
                    <AppInput label="ECP" value={String(field.value)} onChangeText={(v) => field.onChange(parseQtyWhileTyping(v, 1))} keyboardType="number-pad" selectTextOnFocus disabled={methodDisabled.pills} />
                  )} />
                </View>
              </View>
            </FieldGroup>
          )}
          <FieldGroup title="Condoms (pieces)">
            <View style={styles.fieldRow}>
              <View style={styles.fieldCell}>
                <Controller control={control} name="condoms_male_units" render={({ field }) => (
                  <AppInput label="Male" value={String(field.value)} onChangeText={(v) => field.onChange(parseQtyWhileTyping(v, 144))} keyboardType="number-pad" selectTextOnFocus disabled={methodDisabled.condoms} />
                )} />
              </View>
              {watchSex !== 'M' && (
                <View style={styles.fieldCell}>
                  <Controller control={control} name="condoms_female_units" render={({ field }) => (
                    <AppInput label="Female" value={String(field.value)} onChangeText={(v) => field.onChange(parseNonNegWhileTyping(v))} keyboardType="number-pad" selectTextOnFocus disabled={methodDisabled.condoms} />
                  )} />
                </View>
              )}
            </View>
          </FieldGroup>
          {watchSex !== 'M' && (
            <>
              <FieldGroup title="Injectables (doses), select one only">
                <Controller control={control} name="injectable_dmpa_im_doses" render={({ field }) => (
                  <AppInput label="DMPA-IM" value={String(field.value)} onChangeText={(v) => field.onChange(parseQtyWhileTyping(v, 1))} keyboardType="number-pad" selectTextOnFocus disabled={methodDisabled.injectables || injectableDisabled.im} />
                )} />
                <Controller control={control} name="injectable_dmpa_sc_pa_doses" render={({ field }) => (
                  <AppInput label="DMPA-SC PA" value={String(field.value)} onChangeText={(v) => field.onChange(parseQtyWhileTyping(v, 4))} keyboardType="number-pad" selectTextOnFocus helpText="Provider administered" disabled={methodDisabled.injectables || injectableDisabled.pa} />
                )} />
                <Controller control={control} name="injectable_dmpa_sc_si_doses" render={({ field }) => (
                  <AppInput label="DMPA-SC SI" value={String(field.value)} onChangeText={(v) => field.onChange(parseQtyWhileTyping(v, 4))} keyboardType="number-pad" selectTextOnFocus helpText="Self-injected" disabled={methodDisabled.injectables || injectableDisabled.si} />
                )} />
              </FieldGroup>
              <FieldGroup title="Implants, select one only" tight>
                <Controller control={control} name="implant_3_years" render={({ field }) => (<AppCheckbox label="Implant 3 years" value={field.value} onChange={field.onChange} disabled={methodDisabled.implant || implantDisabled.three} />)} />
                <Controller control={control} name="implant_5_years" render={({ field }) => (<AppCheckbox label="Implant 5 years" value={field.value} onChange={field.onChange} disabled={methodDisabled.implant || implantDisabled.five} />)} />
              </FieldGroup>
              <FieldGroup title="IUDs, select one only" tight>
                <Controller control={control} name="iud_copper_t" render={({ field }) => (<AppCheckbox label="IUD Copper-T" value={field.value} onChange={field.onChange} disabled={methodDisabled.iud || iudDisabled.copper} />)} />
                <Controller control={control} name="iud_hormonal_3_years" render={({ field }) => (<AppCheckbox label="IUD hormonal 3 years" value={field.value} onChange={field.onChange} disabled={methodDisabled.iud || iudDisabled.h3} />)} />
                <Controller control={control} name="iud_hormonal_5_years" render={({ field }) => (<AppCheckbox label="IUD hormonal 5 years" value={field.value} onChange={field.onChange} disabled={methodDisabled.iud || iudDisabled.h5} />)} />
              </FieldGroup>
            </>
          )}
          <FieldGroup title="Permanent and FAM" tight>
            {watchSex !== 'M' && <Controller control={control} name="tubal_ligation" render={({ field }) => (<AppCheckbox label="Tubal ligation" value={field.value} onChange={field.onChange} disabled={methodDisabled.permanent} />)} />}
            {watchSex !== 'F' && <Controller control={control} name="vasectomy" render={({ field }) => (<AppCheckbox label="Vasectomy" value={field.value} onChange={field.onChange} disabled={methodDisabled.permanent} />)} />}
            {watchSex !== 'M' && (
              <>
                <Controller control={control} name="fam_standard_days" render={({ field }) => (<AppCheckbox label="Standard Days" value={field.value} onChange={field.onChange} disabled={methodDisabled.fam || (hasFam && !famSd)} />)} />
                <Controller control={control} name="fam_lam" render={({ field }) => (<AppCheckbox label="LAM" value={field.value} onChange={field.onChange} disabled={methodDisabled.fam || (hasFam && !famLam)} />)} />
                <Controller control={control} name="fam_two_day" render={({ field }) => (<AppCheckbox label="Two Day Method" value={field.value} onChange={field.onChange} disabled={methodDisabled.fam || (hasFam && !famTwo)} />)} />
              </>
            )}
          </FieldGroup>
        </FormSection>

        {/* Post-pregnancy (female only) */}
        {watchSex !== 'M' && (
          <FormSection title="Post-pregnancy" icon="heart" tag="Columns 21–22">
            <Controller control={control} name="postpartum_fp_timing" render={({ field }) => (
              <AppSelect
                label="Postpartum FP timing"
                options={opts.ppTiming}
                value={field.value}
                error={(errors as any).postpartum_fp_timing?.message}
                onChange={(v) => {
                  field.onChange(v);
                  if (v) {
                    setValue('post_abortion_fp_timing', '');
                  }
                }}
              />
            )} />
            <Controller control={control} name="post_abortion_fp_timing" render={({ field }) => (
              <AppSelect
                label="Post-abortion FP timing"
                options={opts.paTiming}
                value={field.value}
                onChange={(v) => {
                  field.onChange(v);
                  if (v) {
                    setValue('postpartum_fp_timing', '');
                  }
                }}
              />
            )} />
          </FormSection>
        )}

        {/* LARC Removal (female only) */}
        {watchSex !== 'M' && (
          <FormSection title="LARC removal" icon="medkit-outline" subtitle="Implant or IUD removal">
            <Controller control={control} name="implant_removal_reason" render={({ field }) => (
              <AppSelect
                label="Implant removal reason"
                options={opts.larcReason}
                value={field.value}
                onChange={(v) => {
                  field.onChange(v);
                  if (v) {
                    setValue('iud_removal_reason', '');
                    setValue('iud_removal_timing', '');
                  }
                }}
              />
            )} />
            {!!watchImplRemoval && (
              <Controller control={control} name="implant_removal_timing" render={({ field }) => (
                <AppSelect label="Implant removal timing" options={opts.larcTiming} value={field.value} onChange={field.onChange} />
              )} />
            )}
            <Controller control={control} name="iud_removal_reason" render={({ field }) => (
              <AppSelect
                label="IUD removal reason"
                options={opts.larcReason}
                value={field.value}
                onChange={(v) => {
                  field.onChange(v);
                  if (v) {
                    setValue('implant_removal_reason', '');
                    setValue('implant_removal_timing', '');
                  }
                }}
              />
            )} />
            {!!watchIudRemoval && (
              <Controller control={control} name="iud_removal_timing" render={({ field }) => (
                <AppSelect label="IUD removal timing" options={opts.larcTiming} value={field.value} onChange={field.onChange} />
              )} />
            )}
          </FormSection>
        )}

        {/* Side Effects & Other Services */}
        <FormSection title="Side effects and services" icon="alert-circle" tag="Columns 23–25">
          {showSideEffects && (
          <FieldGroup title="Side effects (select one)" tight>
          <Controller control={control} name="side_effects" render={({ field }) => {
            const selected = field.value ? field.value.split(',').filter(Boolean) : [];
            const list = opts.sideEffects ?? [];
            const items = list.map((se, idx) => {
              const item = (se as unknown) as Record<string, unknown>;
              const code = String(item?.code ?? item?.Code ?? item?.value ?? '').trim();
              const rawLabel = String(item?.label ?? item?.Label ?? item?.name ?? '').trim();
              const label = rawLabel ? (code ? `${code} – ${rawLabel}` : rawLabel) : (code || `Option ${idx + 1}`);
              return { code, label, idx };
            }).filter((x) => x.code.length > 0);

            const allowed = new Set(['IB','HB','NB','NV','HE','MO','BR','WG','SP','AC','ETC']);
            if (hasIud) { allowed.add('CR'); allowed.add('SAP'); }
            if (hasInjectables) allowed.add('ISR');
            if (hasImplant) allowed.add('INSR');
            const filtered = items.filter((x) => allowed.has(x.code));

            return (
              <View style={styles.chipRow}>
                {filtered.length === 0 ? (
                  <Text style={styles.helperText}>Side effect options haven't loaded. Check your connection, then reopen this form.</Text>
                ) : (
                  filtered.map(({ code, label, idx }) => (
                    <AppCheckbox
                      key={`${code}-${idx}`}
                      compact
                      label={label}
                      value={selected.includes(code)}
                      onChange={(v) => {
                        // Single-select: when a side effect is chosen, clear others.
                        const next = v ? [code] : [];
                        field.onChange(next.join(','));
                      }}
                    />
                  ))
                )}
              </View>
            );
          }} />
          </FieldGroup>
          )}
          {watchSex === 'F' && (
            <>
              <Controller control={control} name="cervical_screening_method" render={({ field }) => (
                <AppSelect label="Cervical screening method" options={opts.cervMethod} value={field.value} onChange={field.onChange} />
              )} />
              <Controller control={control} name="cervical_cancer_status" render={({ field }) => (
                <AppSelect label="Cervical cancer status" options={opts.cervStatus} value={field.value} onChange={field.onChange} />
              )} />
              {watchCervStatus === '2' && (
                <Controller control={control} name="cervical_cancer_treatment" render={({ field }) => (
                  <AppSelect label="Cervical treatment" options={opts.cervTreat} value={field.value} onChange={field.onChange} />
                )} />
              )}
              <Controller control={control} name="breast_cancer_screening" render={({ field }) => (
                <AppSelect label="Breast cancer screening" options={opts.breastScreen} value={field.value} onChange={field.onChange} />
              )} />
            </>
          )}
          <Controller control={control} name="screened_for_sti" render={({ field }) => (
            <AppSegmented
              label="Screened for STIs"
              options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]}
              value={field.value === true ? 'true' : field.value === false ? 'false' : ''}
              onChange={(v) => field.onChange(v === 'true' ? true : v === 'false' ? false : null)}
              allowDeselect
            />
          )} />
        </FormSection>

        {/* Referral */}
        <FormSection title="Referral and remarks" icon="share" tag="Columns 26–27">
          <Controller control={control} name="referral_number" render={({ field }) => (
            <AppInput label="Referral number" value={field.value} onChangeText={field.onChange} maxLength={50} error={errors.referral_number?.message} />
          )} />
          <Controller control={control} name="referral_reason" render={({ field }) => (
            <AppInput label="Reason for referral" value={field.value} onChangeText={field.onChange} maxLength={300} error={errors.referral_reason?.message} />
          )} />
          <Controller control={control} name="remarks" render={({ field }) => (
            <AppInput label="Remarks" value={field.value} onChangeText={field.onChange} multiline numberOfLines={3} />
          )} />
        </FormSection>

        <AppButton
          title="Save entry"
          icon="checkmark"
          onPress={handleSubmit(onSubmit as any, onInvalid as any)}
          loading={submitting}
          size="lg"
        />

        </View>
      </ScrollView>

      <SavedSheet
        visible={!!saved}
        title={saved?.queued ? 'Saved on this phone' : 'Entry saved'}
        clientNumber={saved?.clientNumber}
        pending={!!saved?.queued}
        visitor={!!saved?.visitor}
        message={
          saved?.queued
            ? saved.needsSignIn
              ? 'Your session has ended. Sign in again and it is sent then.'
              : 'It is sent by itself as soon as the phone can reach the server.'
            : 'Recorded as a visitor, without a client number.'
        }
        onDone={() => {
          setSaved(null);
          nav.goBack();
        }}
        onAnother={() => setSaved(null)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.sm },
  // Short number fields share a row; each cell keeps a readable width
  fieldRow: { flexDirection: 'row', gap: spacing.md },
  fieldCell: { flex: 1, minWidth: 0 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  helperText: { ...typography.bodySmall, color: colors.textMuted },
  banner: { marginBottom: spacing.md },
});

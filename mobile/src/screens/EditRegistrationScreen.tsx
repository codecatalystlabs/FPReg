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
import { submitEdit } from '../offline/sync';
import { regToInput } from '../offline/merge';
import { isOfflineFailure } from '../offline/errors';
import { SyncBanner } from '../components/SyncBanner';
import { formatOptionalNumberDisplay } from '../utils/numberInput';
import { AGE_GROUPS, ageGroupForAge } from '../constants';
import { logger } from '../utils/logger';
import { colors, contentColumn, haptic, spacing } from '../theme';
import type { FPRegistration, RegistrationInput, OptionSetItem } from '../types';
import type { MainStackParamList } from '../navigation/MainNavigator';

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

export function EditRegistrationScreen() {
  const { params } = useRoute<RouteP>();
  const nav = useNavigation();
  const sets = useOptionSetStore((s) => s.sets);
  const fetchSets = useOptionSetStore((s) => s.fetchAll);
  const [reg, setReg] = useState<FPRegistration | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'offline' | 'other' | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchSets();
    (async () => {
      try {
        // Offline this is the copy kept on the phone, with any unsent changes laid over it
        const data = await registrationsApi.getById(params.id);
        setReg(data);
      } catch (e) {
        setError(isOfflineFailure(e) ? 'offline' : 'other');
      } finally {
        setLoading(false);
      }
    })();
  }, [params.id, fetchSets]);

  if (loading) return <FormSkeleton />;
  if (error || !reg) {
    return (
      <ErrorState
        title="Couldn't load this entry"
        message={
          error === 'offline'
            ? 'This entry is not saved on this phone. Open it again when you are back online.'
            : 'Go back and open it again.'
        }
      />
    );
  }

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
      // Saved on the phone first, then sent if the server can be reached (offline/sync.ts)
      const outcome = await submitEdit(reg, data);
      switch (outcome.kind) {
        case 'saved':
          haptic('success');
          Alert.alert(
            'Entry updated',
            outcome.merged
              ? 'Your changes have been saved. Changes someone else made to other fields meanwhile were kept too.'
              : 'Your changes have been saved.',
            [{ text: 'OK', onPress: () => nav.goBack() }],
          );
          break;
        case 'queued':
          haptic('success');
          Alert.alert(
            'Saved on this phone',
            outcome.needsSignIn
              ? 'Your session has ended. Sign in again and your changes are sent then.'
              : 'Your changes are sent by themselves as soon as the phone can reach the server.',
            [{ text: 'OK', onPress: () => nav.goBack() }],
          );
          break;
        case 'conflict':
          haptic('warning');
          Alert.alert(
            'Someone else changed this entry',
            'They changed some of the same fields while you were editing. Your changes are kept on this phone until you choose which values to keep.',
            [
              { text: 'Later', style: 'cancel', onPress: () => nav.goBack() },
              { text: 'Choose now', onPress: () => nav.navigate('Sync') },
            ],
          );
          break;
        case 'rejected':
          haptic('error');
          Alert.alert(
            "Couldn't save your changes",
            [outcome.message, outcome.fieldErrors?.map((f) => f.message).join('\n')].filter(Boolean).join('\n\n'),
          );
          break;
      }
    } catch (e) {
      Alert.alert("Couldn't save your changes", 'They could not be stored on this phone. Your changes are still on this screen; try again.');
      logger.error('Registration', 'Update failed', e);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Reveal rise={6} style={contentColumn}>
        <SyncBanner style={styles.banner} />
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
  banner: { marginBottom: spacing.md },
});

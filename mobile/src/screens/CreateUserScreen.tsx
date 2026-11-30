import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { AppInput } from '../components/AppInput';
import { AppSelect } from '../components/AppSelect';
import { AppButton } from '../components/AppButton';
import { FormSection } from '../components/FormSection';
import { useAuthStore } from '../store/authStore';
import { usersApi } from '../api/users';
import { facilitiesApi } from '../api/facilities';
import { useAsyncList } from '../utils/useAsyncList';
import { colors, contentColumn, radii, spacing, typography, haptic } from '../theme';
import type { Facility, Role } from '../types';
import { AxiosError } from 'axios';

function rolesForCreator(meRole: Role | undefined): { value: string; label: string }[] {
  if (meRole === 'superadmin') {
    return [
      { value: 'facility_user', label: 'Facility user' },
      { value: 'reviewer', label: 'Reviewer' },
      { value: 'facility_admin', label: 'Facility admin' },
      { value: 'district_biostatistician', label: 'District biostatistician' },
    ];
  }
  if (meRole === 'district_biostatistician') {
    return [
      { value: 'facility_user', label: 'Facility user' },
      { value: 'reviewer', label: 'Reviewer' },
      { value: 'facility_admin', label: 'Facility admin' },
    ];
  }
  return [
    { value: 'facility_user', label: 'Facility user' },
    { value: 'reviewer', label: 'Reviewer' },
  ];
}

function needsFacility(role: string): boolean {
  return role === 'facility_user' || role === 'reviewer' || role === 'facility_admin';
}

export function CreateUserScreen() {
  const nav = useNavigation();
  const me = useAuthStore((s) => s.user);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('facility_user');
  const [facilityId, setFacilityId] = useState('');
  const [district, setDistrict] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const roleOptions = useMemo(() => rolesForCreator(me?.role), [me?.role]);

  useEffect(() => {
    setRole(roleOptions[0]?.value || 'facility_user');
  }, [roleOptions]);

  // Each list reports its own state to its picker: loading, failed (tap to retry) or loaded
  const picksFacility = me?.role === 'superadmin' || me?.role === 'district_biostatistician';
  const facilityList = useAsyncList<Facility>(useCallback(() => facilitiesApi.listAll(), []), picksFacility);
  const districtList = useAsyncList<string>(useCallback(() => facilitiesApi.listDistricts(), []), me?.role === 'superadmin');
  const facilities = facilityList.items;
  const districts = districtList.items;

  useEffect(() => {
    if (role === 'district_biostatistician') {
      setFacilityId('');
    } else {
      setDistrict('');
      if (needsFacility(role) && me?.role === 'facility_admin' && me.facility_id) {
        setFacilityId(me.facility_id);
      }
    }
  }, [role, me?.role, me?.facility_id]);

  const showFacilityPicker =
    needsFacility(role) &&
    me?.role !== 'facility_admin' &&
    (me?.role === 'superadmin' || me?.role === 'district_biostatistician');

  const showDistrictPicker = role === 'district_biostatistician' && me?.role === 'superadmin';

  const onSubmit = async () => {
    const err =
      !email.trim() || !password || !fullName.trim()
        ? 'Email, password and full name are required'
        : password.length < 8
          ? 'Password must be at least 8 characters'
          : needsFacility(role) && !facilityId
            ? 'Select a facility'
            : role === 'district_biostatistician' && !district.trim()
              ? 'Select or enter a district'
              : '';
    if (err) {
      Alert.alert('Check the form', err);
      return;
    }

    setSubmitting(true);
    try {
      const payload: Parameters<typeof usersApi.create>[0] = {
        email: email.trim(),
        password,
        full_name: fullName.trim(),
        role,
      };
      if (needsFacility(role)) {
        payload.facility_id = facilityId;
      }
      if (role === 'district_biostatistician') {
        payload.district = district.trim();
        payload.facility_id = null;
      }
      await usersApi.create(payload);
      haptic('success');
      Alert.alert('User created', `${fullName.trim()} can now sign in with ${email.trim()}.`, [{ text: 'OK', onPress: () => nav.goBack() }]);
    } catch (e) {
      const ax = e as AxiosError<{ message?: string; errors?: { message: string }[] }>;
      const msg =
        ax.response?.data?.errors?.map((x) => x.message).join('\n') ||
        ax.response?.data?.message ||
        'Check your connection and try again.';
      Alert.alert("Couldn't create the user", msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={contentColumn}>
          <FormSection title="Account" icon="person-add" subtitle="Created within the facilities you manage">
            <AppInput label="Full name" value={fullName} onChangeText={setFullName} autoCapitalize="words" autoComplete="name" required />
            <AppInput
              label="Email address"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              required
            />
            <AppInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              helpText="At least 8 characters"
              required
            />
          </FormSection>

          <FormSection title="Role and scope" icon="shield-checkmark">
            <AppSelect
              label="Role"
              value={role}
              options={roleOptions.map((o) => ({ value: o.value, label: o.label }))}
              onChange={setRole}
              placeholder="Select role"
              required
            />

            {showDistrictPicker && (
              <AppSelect
                label="District"
                value={district}
                options={districts.map((d) => ({ value: d, label: d }))}
                onChange={setDistrict}
                placeholder="Select district"
                noun="districts"
                loading={districtList.loading}
                loadFailed={districtList.failed}
                onRetry={districtList.reload}
                required
              />
            )}

            {showFacilityPicker && (
              <AppSelect
                label="Facility"
                value={facilityId}
                options={facilities.map((f) => ({ value: f.id, label: `${f.name} (${f.code})` }))}
                onChange={setFacilityId}
                placeholder="Select facility"
                noun="facilities"
                loading={facilityList.loading}
                loadFailed={facilityList.failed}
                onRetry={facilityList.reload}
                required
              />
            )}

            {me?.role === 'facility_admin' && needsFacility(role) && me.facility && (
              <View style={styles.fixedFac}>
                <Text style={styles.fixedFacLabel}>Facility</Text>
                <Text style={styles.fixedFacVal}>{me.facility.name} ({me.facility.code})</Text>
              </View>
            )}
          </FormSection>

          <AppButton title="Create user" onPress={onSubmit} loading={submitting} size="lg" />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  // A value the creator cannot change: shown as a filled, read-only field
  fixedFac: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  fixedFacLabel: { ...typography.bodySmall, color: colors.textMuted },
  fixedFacVal: { ...typography.bodyMedium, color: colors.text },
});

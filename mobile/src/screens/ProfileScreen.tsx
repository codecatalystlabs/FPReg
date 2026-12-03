import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert, Image, Pressable, RefreshControl } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { ZoomIn } from 'react-native-reanimated';
import Constants from 'expo-constants';
import { AxiosError } from 'axios';
import { AppCard } from '../components/AppCard';
import { AppButton } from '../components/AppButton';
import { AppInput } from '../components/AppInput';
import { AppCheckbox } from '../components/AppCheckbox';
import { Collapsible } from '../components/Reveal';
import { Skeleton } from '../components/Skeleton';
import { ActivityCalendar, DayCount } from '../components/ActivityCalendar';
import { useAuthStore } from '../store/authStore';
import { useReminderStore } from '../store/reminderStore';
import { useSavedViewsStore } from '../store/savedViewsStore';
import { authApi } from '../api/auth';
import { registrationsApi, RegistrationSummary } from '../api/registrations';
import { API_BASE_URL } from '../constants';
import { canCreateRegistration, canManageUsers, receivesReportReminders } from '../utils/permissions';
import { initials, roleLabel, todayISO } from '../utils/format';
import { addMonths, dayLabel, monthLabel, monthOf, monthRange } from '../utils/dates';
import type { FilterState } from '../utils/filters';
import { colors, contentColumn, fonts, haptic, numeric, radii, shadows, sizes, spacing, typography } from '../theme';
import { navigateToMainStack } from '../navigation/navigationHelpers';
import { useOutbox } from '../offline/outbox';
import { isOnline } from '../offline/network';
import { countWords, useSyncSummary } from '../offline/useSync';
import { useBottomSpace } from '../navigation/tabBarInset';
import type { ApiError, Role, User } from '../types';

/** What each role is for, in a sentence, so a person can see what their account lets them do. */
const ROLE_PURPOSE: Record<Role, string> = {
  facility_user: 'Records family planning visits for this facility and reads its register.',
  facility_admin: 'Records visits, corrects or deletes entries, and manages this facility’s accounts.',
  reviewer: 'Reads the register and the monthly report. Cannot add or change entries.',
  district_biostatistician: 'Checks every facility in the district, sends monthly reports to DHIS2 and manages district accounts.',
  superadmin: 'Manages facilities, accounts and audit logs for the whole country.',
};

type Activity = { summary: RegistrationSummary; days: Record<string, DayCount> };

export function ProfileScreen() {
  const nav = useNavigation();
  const bottomSpace = useBottomSpace();
  const { user, logout, refreshUser } = useAuthStore();
  const [refreshing, setRefreshing] = useState(false);

  // Facility staff see what they recorded themselves; everyone else sees the entries they oversee
  const mine = !!user && canCreateRegistration(user.role) && (user.role === 'facility_user' || user.role === 'facility_admin');
  const [month, setMonth] = useState(monthOf(todayISO()));
  const [activity, setActivity] = useState<Record<string, Activity>>({});
  const [activityState, setActivityState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selected, setSelected] = useState<string | null>(todayISO());
  const seq = useRef(0);

  const loadMonth = useCallback(
    async (m: string) => {
      const mineSeq = ++seq.current;
      setActivityState((s) => (activity[m] ? 'ready' : 'loading'));
      const [from, to] = monthRange(m);
      try {
        const res = await registrationsApi.activity({ date_from: from, date_to: to, ...(mine ? { created_by: 'me' } : {}) });
        const days: Record<string, DayCount> = {};
        res.days.forEach((d) => {
          days[d.date] = { total: d.total, new_users: d.new_users, revisits: d.revisits };
        });
        if (mineSeq !== seq.current) return;
        setActivity((a) => ({ ...a, [m]: { summary: res.summary, days } }));
        setActivityState('ready');
      } catch {
        if (mineSeq === seq.current) setActivityState((s) => (activity[m] ? 'ready' : 'error'));
      }
    },
    [mine, activity],
  );

  // Fresh numbers each time the tab comes into view: the person may just have recorded a visit
  const monthRef = useRef(month);
  monthRef.current = month;
  useFocusEffect(
    useCallback(() => {
      loadMonth(monthRef.current);
    }, [mine]),
  );

  const changeMonth = (m: string) => {
    setMonth(m);
    const today = todayISO();
    setSelected(monthOf(today) === m ? today : null);
    loadMonth(m);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshUser().catch(() => {}), loadMonth(month)]);
    setRefreshing(false);
  };

  const openEntries = (filters: FilterState) => {
    (nav as unknown as { navigate: (name: string, params: object) => void }).navigate('Submissions', {
      apply: { filters: mine ? { created_by: 'me', ...filters } : filters, at: Date.now() },
    });
  };

  const handleLogout = () => {
    const waiting = useOutbox.getState().items;
    if (waiting.length === 0) {
      Alert.alert('Sign out?', 'You will need your email address and password to sign in again.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: logout },
      ]);
      return;
    }
    // Nothing waiting is lost by signing out, but it only goes once this account signs in again
    Alert.alert(
      `${countWords(waiting)} not sent yet`,
      'They stay on this phone and are sent the next time you sign in with this account. Copies of other entries kept for offline use are deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        ...(isOnline() ? [{ text: 'Send first', onPress: () => navigateToMainStack(nav, 'Sync') }] : []),
        { text: 'Sign out', style: 'destructive' as const, onPress: logout },
      ],
    );
  };

  if (!user) return null;

  const current = activity[month];
  const thisMonth = monthOf(todayISO());

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
    >
      <View style={styles.column}>
        <StaffCard user={user} />

        {/* ---- The person's register, month by month ---- */}
        <View>
          <View style={styles.sectionHead}>
            <View style={styles.sectionTitles}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                {mine ? 'Your entries' : 'Entries you oversee'}
              </Text>
              <Text style={styles.sectionSub} numberOfLines={2}>
                {mine ? 'Visits you recorded yourself' : scopeLine(user)}
              </Text>
            </View>
          </View>

          <AppCard style={styles.activityCard}>
            <View style={styles.monthNav}>
              <IconButton icon="chevron-back" label={`Previous month, ${monthLabel(addMonths(month, -1))}`} onPress={() => changeMonth(addMonths(month, -1))} />
              <Text style={styles.monthTitle} accessibilityRole="header" accessibilityLiveRegion="polite">
                {monthLabel(month)}
              </Text>
              <IconButton
                icon="chevron-forward"
                label={`Next month, ${monthLabel(addMonths(month, 1))}`}
                disabled={month >= thisMonth}
                onPress={() => changeMonth(addMonths(month, 1))}
              />
            </View>

            {activityState === 'error' && !current ? (
              <View style={styles.activityError} accessibilityLiveRegion="polite">
                <Ionicons name="cloud-offline-outline" size={22} color={colors.textMuted} />
                <Text style={styles.activityErrorText}>This month’s entries couldn’t be loaded. Check your connection.</Text>
                <AppButton title="Try again" variant="secondary" size="sm" icon="refresh" onPress={() => loadMonth(month)} />
              </View>
            ) : (
              <>
                <MonthStory activity={current} month={month} isCurrent={month === thisMonth} mine={mine} />
                <ActivityCalendar
                  month={month}
                  days={current?.days ?? {}}
                  selected={selected}
                  onSelect={setSelected}
                  loading={!current}
                />
                {selected && current && (
                  <DayDetail day={selected} count={current.days[selected]} onOpen={() => openEntries({ date: { preset: '', from: selected, to: selected } })} />
                )}
              </>
            )}
          </AppCard>
        </View>

        <Shortcuts mine={mine} onOpen={openEntries} />

        {/* ---- Tools for the role ---- */}
        <ToolList user={user} />

        {/* ---- Account and security ---- */}
        <View>
          <Text style={[styles.sectionTitle, styles.sectionPad]} accessibilityRole="header">
            Account and security
          </Text>
          <AppCard padded={false}>
            <PasswordPanel />
          </AppCard>
        </View>

        <AppButton title="Sign out" variant="dangerQuiet" icon="log-out-outline" onPress={handleLogout} />

        <About />
      </View>
    </ScrollView>
  );
}

function scopeLine(user: User): string {
  if (user.role === 'district_biostatistician') return user.district ? `Every facility in ${user.district} District` : 'Your district';
  if (user.facility) return `Everyone at ${user.facility.name}`;
  return 'Every facility';
}

/* -------------------------------------------------------------------------------------------- */

/**
 * The account as a staff card: the seal, who the person is, what their role is for, where
 * they work, and how the register numbers clients at their facility.
 */
function StaffCard({ user }: { user: User }) {
  const district = user.role === 'district_biostatistician' ? user.district : user.facility?.district;
  const facts: Array<{ label: string; value: string; mono?: boolean }> = [];
  if (user.facility) {
    facts.push({ label: 'Facility code', value: user.facility.code || '–', mono: true });
    facts.push({ label: 'Level', value: user.facility.level || '–' });
  }
  // A biostatistician's district is already the place line above
  if (district && user.role !== 'district_biostatistician') facts.push({ label: 'District', value: district });
  if (user.facility?.subcounty) facts.push({ label: 'Sub-county', value: user.facility.subcounty });
  if (user.facility?.hsd) facts.push({ label: 'Health sub-district', value: user.facility.hsd });

  const place =
    user.role === 'district_biostatistician'
      ? user.district
        ? `${user.district} District`
        : 'No district assigned'
      : user.facility?.name || 'All facilities';

  return (
    <View style={styles.staff}>
      <View style={styles.staffTop}>
        <Image source={require('../../assets/branding/moh-logo.png')} style={styles.seal} accessibilityIgnoresInvertColors />
        <View style={styles.staffTopText}>
          <Text style={styles.staffBrand}>FP Register</Text>
          <Text style={styles.staffMinistry}>Ministry of Health · Uganda</Text>
        </View>
        <View style={[styles.status, !user.is_active && styles.statusOff]}>
          <View style={[styles.statusDot, !user.is_active && styles.statusDotOff]} />
          <Text style={[styles.statusText, !user.is_active && styles.statusTextOff]}>{user.is_active === false ? 'Inactive' : 'Active'}</Text>
        </View>
      </View>

      <View style={styles.who}>
        <Animated.View entering={ZoomIn.springify(380).dampingRatio(0.7)} style={styles.avatar}>
          <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>
            {initials(user.full_name || user.email)}
          </Text>
        </Animated.View>
        <View style={styles.whoText}>
          <Text style={styles.name} accessibilityRole="header" numberOfLines={3}>
            {user.full_name || user.email}
          </Text>
          <Text style={styles.email} selectable numberOfLines={2}>
            {user.email}
          </Text>
        </View>
      </View>

      <View style={styles.roleBlock}>
        <View style={styles.rolePill}>
          <Ionicons name="shield-checkmark" size={14} color={colors.primaryText} />
          <Text style={styles.rolePillText}>{roleLabel(user.role)}</Text>
        </View>
        <Text style={styles.rolePurpose}>{ROLE_PURPOSE[user.role]}</Text>
      </View>

      <View style={styles.placeRow}>
        <Ionicons name={user.role === 'district_biostatistician' ? 'map-outline' : 'business-outline'} size={18} color={colors.textStrong} />
        <Text style={styles.place} numberOfLines={3}>
          {place}
        </Text>
      </View>

      {facts.length > 0 && (
        <View style={styles.facts}>
          {facts.map((f) => (
            <View key={f.label} style={styles.fact} accessible accessibilityLabel={`${f.label}: ${f.value}`}>
              <Text style={styles.factLabel}>{f.label}</Text>
              <Text style={[styles.factValue, f.mono && styles.factMono]} selectable numberOfLines={2}>
                {f.value}
              </Text>
            </View>
          ))}
        </View>
      )}

      {!!user.facility?.client_code_prefix && <ClientNumberAnatomy prefix={user.facility.client_code_prefix} />}
    </View>
  );
}

/**
 * How the register builds a client number at this facility: the facility prefix, the visit
 * date as YYMMDD and the visit's place in that day's sequence (the server's format,
 * internal/repository/client_number_repo.go). Shown with today's date, so staff can read a
 * number back and know when the client was first seen.
 */
function ClientNumberAnatomy({ prefix }: { prefix: string }) {
  const t = todayISO();
  const datePart = `${t.slice(2, 4)}${t.slice(5, 7)}${t.slice(8, 10)}`;
  const parts = [
    { text: prefix, caption: 'Facility', tone: styles.partFacility },
    { text: datePart, caption: 'Visit date', tone: styles.partDate },
    { text: '001', caption: 'No. that day', tone: styles.partSeq },
  ];
  return (
    <View
      style={styles.anatomy}
      accessible
      accessibilityLabel={`Client numbers here start with ${prefix.split('').join(' ')}, then the visit date as year, month and day, then the client's number that day. The first client registered today gets ${(prefix + datePart + '001').split('').join(' ')}.`}
    >
      <Text style={styles.anatomyTitle}>How client numbers are made here</Text>
      <View style={styles.anatomyRow}>
        {parts.map((p) => (
          <View key={p.caption} style={styles.part}>
            <View style={[styles.partBox, p.tone]}>
              <Text style={styles.partText} maxFontSizeMultiplier={1.3}>
                {p.text}
              </Text>
            </View>
            <Text style={styles.partCaption}>{p.caption}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.anatomyNote}>The first client registered today gets {prefix + datePart}001. Visitors get no number.</Text>
    </View>
  );
}

/* -------------------------------------------------------------------------------------------- */

/** The month in a sentence or two, instead of a row of big numbers. */
function MonthStory({ activity, month, isCurrent, mine }: { activity?: Activity; month: string; isCurrent: boolean; mine: boolean }) {
  if (!activity) {
    return (
      <View style={styles.story} accessibilityLabel="Loading this month" accessible>
        <Skeleton width="82%" height={14} />
        <Skeleton width="56%" height={12} style={styles.storyGap} />
      </View>
    );
  }
  const { summary, days } = activity;
  const name = monthLabel(month).split(' ')[0];
  const active = Object.values(days).filter((d) => d.total > 0).length;
  let busiest: string | null = null;
  Object.entries(days).forEach(([d, c]) => {
    if (c.total > 0 && (!busiest || c.total > days[busiest].total)) busiest = d;
  });

  if (summary.total === 0) {
    return (
      <View style={styles.story}>
        <Text style={styles.storyText}>
          {mine ? `You haven’t recorded any entries in ${name}${isCurrent ? ' yet' : ''}.` : `No entries were recorded in ${name}${isCurrent ? ' yet' : ''}.`}
        </Text>
        {mine && isCurrent && <Text style={styles.storyMeta}>Each visit you record lights up its day below.</Text>}
      </View>
    );
  }

  const b = busiest as string | null;
  return (
    <View style={styles.story} accessibilityLiveRegion="polite">
      <Text style={styles.storyText}>
        <Text style={styles.storyStrong}>{summary.total.toLocaleString('en-GB')}</Text> {summary.total === 1 ? 'entry' : 'entries'}{' '}
        {isCurrent ? 'so far in' : 'in'} {name}: <Text style={styles.storyNew}>{summary.new_users.toLocaleString('en-GB')} new</Text> and{' '}
        <Text style={styles.storyRevisit}>{summary.revisits.toLocaleString('en-GB')} {summary.revisits === 1 ? 'revisit' : 'revisits'}</Text>.
      </Text>
      <Text style={styles.storyMeta}>
        {active} {active === 1 ? 'day' : 'days'} with entries
        {b ? ` · most on ${dayLabel(b)} (${days[b].total})` : ''}
        {summary.visitors > 0 ? ` · ${summary.visitors} ${summary.visitors === 1 ? 'visitor' : 'visitors'}` : ''}
      </Text>
    </View>
  );
}

function DayDetail({ day, count, onOpen }: { day: string; count?: DayCount; onOpen: () => void }) {
  const n = count?.total ?? 0;
  return (
    <View style={styles.dayDetail} accessibilityLiveRegion="polite">
      <View style={styles.dayDetailText}>
        <Text style={styles.dayDetailDate}>{day === todayISO() ? `Today, ${dayLabel(day)}` : dayLabel(day)}</Text>
        <Text style={styles.dayDetailCount}>
          {n === 0 ? 'No entries' : `${n} ${n === 1 ? 'entry' : 'entries'} · ${count!.new_users} new, ${count!.revisits} ${count!.revisits === 1 ? 'revisit' : 'revisits'}`}
        </Text>
      </View>
      {n > 0 && <AppButton title="See entries" size="sm" variant="secondary" icon="arrow-forward" onPress={onOpen} />}
    </View>
  );
}

/* -------------------------------------------------------------------------------------------- */

/** One tap to a filtered list: the common questions, then the person's own saved views. */
function Shortcuts({ mine, onOpen }: { mine: boolean; onOpen: (f: FilterState) => void }) {
  const userId = useAuthStore((s) => s.user?.id);
  const { lists, load } = useSavedViewsStore();
  const nav = useNavigation();
  useEffect(() => {
    if (userId) load(userId);
  }, [userId]);
  const views = (lists.submissions || []).slice(0, 3);

  const quick: Array<{ icon: keyof typeof Ionicons.glyphMap; label: string; filters: FilterState }> = [
    { icon: 'today-outline', label: 'Today', filters: { date: { preset: 'today', from: '', to: '' } } },
    { icon: 'calendar-outline', label: 'Last 7 days', filters: { date: { preset: '7d', from: '', to: '' } } },
    { icon: 'sparkles-outline', label: 'New users this month', filters: { date: { preset: 'this_month', from: '', to: '' }, type: 'new' } },
    { icon: 'people-outline', label: 'Adolescents this month (under 20)', filters: { date: { preset: 'this_month', from: '', to: '' }, age_group: ['<15', '15-19'] } },
  ];

  return (
    <View>
      <View style={styles.sectionHead}>
        <View style={styles.sectionTitles}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            Jump to entries
          </Text>
          <Text style={styles.sectionSub}>{mine ? 'Opens Entries showing only what you recorded' : 'Opens Entries with these filters set'}</Text>
        </View>
      </View>
      <AppCard padded={false}>
        {quick.map((q, i) => (
          <Row key={q.label} icon={q.icon} label={q.label} onPress={() => onOpen(q.filters)} divider={i < quick.length - 1 || views.length > 0} />
        ))}
        {views.map((v, i) => (
          <Row
            key={v.id}
            icon="bookmark"
            tone="accent"
            label={v.name}
            meta="Saved view"
            onPress={() =>
              (nav as unknown as { navigate: (name: string, params: object) => void }).navigate('Submissions', {
                apply: { filters: v.filters, search: v.search, at: Date.now() },
              })
            }
            divider={i < views.length - 1}
          />
        ))}
      </AppCard>
      {views.length === 0 && (
        <Text style={styles.hintBelow}>Views you save on the Entries screen will appear here too.</Text>
      )}
    </View>
  );
}

function ToolList({ user }: { user: User }) {
  const nav = useNavigation();
  const reminders = useReminderStore((s) => s.state);
  const loadReminders = useReminderStore((s) => s.load);
  const sync = useSyncSummary();
  const showUsers = canManageUsers(user.role);
  const showReminders = receivesReportReminders(user.role);

  useFocusEffect(
    useCallback(() => {
      if (showReminders) loadReminders(user.id);
    }, [showReminders, user.id]),
  );

  const pending = reminders?.pending_count ?? 0;
  const rows: Array<React.ComponentProps<typeof Row>> = [];
  // What this phone holds for the server: shown to everyone who records or edits entries
  if (canCreateRegistration(user.role) || sync.items.length > 0) {
    rows.push({
      icon: sync.online ? 'cloud-upload-outline' : 'cloud-offline-outline',
      label: 'Waiting to send',
      meta: sync.items.length
        ? `${countWords(sync.items)}${sync.attention.length ? `, ${sync.attention.length} need${sync.attention.length === 1 ? 's' : ''} attention` : ''}`
        : sync.online
          ? 'Everything has been sent'
          : 'Offline. Nothing waiting',
      metaTone: sync.items.length === 0 && sync.online ? 'success' : undefined,
      badge: sync.attention.length || undefined,
      onPress: () => navigateToMainStack(nav, 'Sync'),
    });
  }
  if (showUsers) {
    rows.push({ icon: 'people-outline', label: 'Users and accounts', meta: user.role === 'district_biostatistician' ? 'Your district' : undefined, onPress: () => navigateToMainStack(nav, 'Users') });
  }
  if (showReminders) {
    rows.push({
      icon: reminders && !reminders.preference.enabled ? 'notifications-off-outline' : 'notifications-outline',
      label: 'Report reminders',
      meta: !reminders ? undefined : !reminders.preference.enabled ? 'Off' : pending ? `${pending} ${pending === 1 ? 'report' : 'reports'} to send to DHIS2` : 'Every report sent',
      badge: reminders?.alert && pending ? pending : undefined,
      onPress: () => navigateToMainStack(nav, 'Reminders'),
    });
  }
  rows.push({ icon: 'book-outline', label: 'User guide', meta: 'How to fill in each column', onPress: () => (nav as unknown as { navigate: (n: string) => void }).navigate('Guide') });

  return (
    <View>
      <Text style={[styles.sectionTitle, styles.sectionPad]} accessibilityRole="header">
        Tools
      </Text>
      <AppCard padded={false}>
        {rows.map((r, i) => (
          <Row key={r.label} {...r} divider={i < rows.length - 1} />
        ))}
      </AppCard>
    </View>
  );
}

/* -------------------------------------------------------------------------------------------- */

/** Change password, opened in place. The server checks the current password. */
function PasswordPanel() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const reset = () => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setErrors({});
    setShow(false);
  };

  const submit = async () => {
    const e: typeof errors = {};
    if (!current) e.current = 'Enter the password you use now.';
    if (next.length < 8) e.next = 'Use at least 8 characters.';
    else if (next === current) e.next = 'Choose a password different from the one you use now.';
    if (!e.next && confirm !== next) e.confirm = 'This does not match the new password.';
    setErrors(e);
    if (Object.keys(e).length) {
      haptic('error');
      return;
    }
    setSaving(true);
    try {
      await authApi.changePassword(current, next);
      haptic('success');
      reset();
      setOpen(false);
      setDone(true);
    } catch (err) {
      const msg = (err as AxiosError<ApiError>).response?.data?.message;
      haptic('error');
      if (msg && /current password/i.test(msg)) setErrors({ current: 'That is not your current password.' });
      else setErrors({ form: msg ? `${msg.charAt(0).toUpperCase()}${msg.slice(1)}.`.replace(/\.\.$/, '.') : 'The password was not changed. Check your connection and try again.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View>
      <Row
        icon="key-outline"
        label="Change password"
        meta={done ? 'Changed. Use the new one next time you sign in.' : 'At least 8 characters'}
        metaTone={done ? 'success' : undefined}
        expanded={open}
        onPress={() => {
          setOpen((o) => !o);
          setDone(false);
          if (open) reset();
        }}
      />
      <Collapsible open={open}>
        <View style={styles.passwordForm}>
          <AppInput
            label="Current password"
            value={current}
            onChangeText={(t) => {
              setCurrent(t);
              if (errors.current) setErrors({ ...errors, current: undefined });
            }}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            error={errors.current}
          />
          <AppInput
            label="New password"
            value={next}
            onChangeText={(t) => {
              setNext(t);
              if (errors.next) setErrors({ ...errors, next: undefined });
            }}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            helpText={next.length > 0 && next.length < 8 ? `${8 - next.length} more ${8 - next.length === 1 ? 'character' : 'characters'} needed` : 'At least 8 characters'}
            error={errors.next}
          />
          <AppInput
            label="New password again"
            value={confirm}
            onChangeText={(t) => {
              setConfirm(t);
              if (errors.confirm) setErrors({ ...errors, confirm: undefined });
            }}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={submit}
            error={errors.confirm}
          />
          <AppCheckbox label="Show passwords" value={show} onChange={setShow} />
          {!!errors.form && (
            <Text style={styles.formError} accessibilityRole="alert">
              {errors.form}
            </Text>
          )}
          <View style={styles.formActions}>
            <AppButton
              title="Cancel"
              variant="secondary"
              onPress={() => {
                reset();
                setOpen(false);
              }}
              style={styles.formCancel}
            />
            <AppButton title="Change password" onPress={submit} loading={saving} style={styles.formSave} />
          </View>
        </View>
      </Collapsible>
    </View>
  );
}

function About() {
  const version = Constants.expoConfig?.version;
  const host = /^https?:\/\/([^/]+)/.exec(API_BASE_URL)?.[1] || API_BASE_URL;
  return (
    <View style={styles.about}>
      <Text style={styles.aboutLine}>HMIS MCH 007 Integrated Family Planning Register</Text>
      {!!version && <Text style={styles.aboutLine}>App version {version}</Text>}
      <Text style={styles.aboutLine} selectable>
        Connected to {host}
      </Text>
      <Text style={styles.aboutLine}>Ministry of Health · Uganda</Text>
    </View>
  );
}

/* -------------------------------------------------------------------------------------------- */

function IconButton({ icon, label, onPress, disabled }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed, disabled && styles.iconBtnOff]}
    >
      <Ionicons name={icon} size={20} color={disabled ? colors.textDisabled : colors.textStrong} />
    </Pressable>
  );
}

function Row({
  icon,
  label,
  meta,
  metaTone,
  onPress,
  divider,
  badge,
  tone,
  expanded,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  meta?: string;
  metaTone?: 'success';
  onPress: () => void;
  divider?: boolean;
  badge?: number;
  tone?: 'accent';
  expanded?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, meta, badge ? `${badge} waiting` : ''].filter(Boolean).join(', ')}
      accessibilityState={expanded != null ? { expanded } : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={[styles.rowDisc, tone === 'accent' && styles.rowDiscAccent]}>
        <Ionicons name={icon} size={18} color={tone === 'accent' ? colors.primaryText : colors.textStrong} />
      </View>
      <View style={[styles.rowBody, divider && styles.rowDivider]}>
        <View style={styles.rowText}>
          <Text style={styles.rowLabel} numberOfLines={2}>
            {label}
          </Text>
          {!!meta && (
            <Text style={[styles.rowMeta, metaTone === 'success' && styles.rowMetaSuccess]} numberOfLines={2}>
              {meta}
            </Text>
          )}
        </View>
        {!!badge && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        )}
        <Ionicons name={expanded != null ? (expanded ? 'chevron-up' : 'chevron-down') : 'chevron-forward'} size={18} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.sm },
  column: { ...contentColumn, gap: spacing.xl },

  // Staff card
  staff: { backgroundColor: colors.card, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.lg, ...shadows.card },
  staffTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  seal: { width: 32, height: 32 },
  staffTopText: { flex: 1, minWidth: 0 },
  staffBrand: { ...typography.bodySmallMedium, fontFamily: fonts.bold, color: colors.text },
  staffMinistry: { ...typography.caption, color: colors.textMuted },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 24, paddingHorizontal: 10, borderRadius: radii.full, backgroundColor: colors.successLight },
  statusOff: { backgroundColor: colors.dangerLight },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  statusDotOff: { backgroundColor: colors.danger },
  statusText: { ...typography.caption, fontFamily: fonts.semibold, color: colors.successText },
  statusTextOff: { color: colors.dangerText },
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.bead,
  },
  avatarText: { fontFamily: fonts.bold, fontSize: 24, letterSpacing: -0.3, color: colors.textInverse },
  whoText: { flex: 1, minWidth: 0 },
  name: { ...typography.h2, color: colors.text },
  email: { ...typography.body, color: colors.textSecondary, marginTop: 2 },
  roleBlock: { gap: spacing.sm },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    minHeight: 28,
    paddingHorizontal: spacing.md,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
  },
  rolePillText: { ...typography.bodySmallMedium, fontFamily: fonts.semibold, color: colors.primaryText },
  rolePurpose: { ...typography.body, color: colors.textSecondary },
  placeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider },
  place: { ...typography.bodyMedium, fontFamily: fonts.semibold, color: colors.text, flex: 1 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md, marginTop: -spacing.xs },
  fact: { width: '50%', paddingRight: spacing.md },
  factLabel: { ...typography.caption, color: colors.textMuted },
  factValue: { ...typography.bodyMedium, color: colors.text },
  factMono: { ...numeric, letterSpacing: 0.4 },

  anatomy: { borderRadius: radii.lg, backgroundColor: colors.surfaceSubtle, padding: spacing.md, gap: spacing.sm },
  anatomyTitle: { ...typography.bodySmallMedium, fontFamily: fonts.semibold, color: colors.text },
  anatomyRow: { flexDirection: 'row', gap: 3 },
  part: { alignItems: 'center', flexShrink: 1 },
  partBox: { paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radii.sm },
  partFacility: { backgroundColor: colors.primaryLight },
  partDate: { backgroundColor: colors.successLight },
  partSeq: { backgroundColor: colors.warningLight },
  partText: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: 0.8, ...numeric, color: colors.text },
  partCaption: { ...typography.caption, color: colors.textSecondary, marginTop: 4, textAlign: 'center' },
  anatomyNote: { ...typography.bodySmall, ...numeric, color: colors.textSecondary },

  // Sections
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: spacing.xs, marginBottom: spacing.sm },
  sectionTitles: { flex: 1, minWidth: 0 },
  sectionTitle: { ...typography.h3, color: colors.text },
  sectionPad: { paddingHorizontal: spacing.xs, marginBottom: spacing.sm },
  sectionSub: { ...typography.bodySmall, color: colors.textSecondary },
  hintBelow: { ...typography.bodySmall, color: colors.textMuted, paddingHorizontal: spacing.xs, marginTop: spacing.sm },

  activityCard: { gap: spacing.lg },
  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthTitle: { ...typography.h4, fontFamily: fonts.bold, ...numeric, color: colors.text },
  iconBtn: { width: 44, height: 44, borderRadius: radii.full, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  iconBtnPressed: { backgroundColor: colors.fillPressed },
  iconBtnOff: { backgroundColor: colors.surfaceSubtle },
  activityError: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  activityErrorText: { ...typography.body, color: colors.textSecondary, textAlign: 'center', maxWidth: 300 },

  story: { gap: 2, minHeight: 44 },
  storyGap: { marginTop: spacing.sm },
  storyText: { ...typography.bodyLarge, ...numeric, color: colors.text },
  storyStrong: { fontFamily: fonts.bold },
  storyNew: { fontFamily: fonts.semibold, color: colors.successText },
  storyRevisit: { fontFamily: fonts.semibold, color: colors.warningText },
  storyMeta: { ...typography.bodySmall, ...numeric, color: colors.textSecondary },

  dayDetail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    paddingLeft: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceSubtle,
  },
  dayDetailText: { flex: 1, minWidth: 0 },
  dayDetailDate: { ...typography.bodyMedium, fontFamily: fonts.semibold, ...numeric, color: colors.text },
  dayDetailCount: { ...typography.bodySmall, ...numeric, color: colors.textSecondary },

  // Rows
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.lg },
  rowPressed: { backgroundColor: colors.surfaceSubtle },
  rowDisc: { width: sizes.iconDisc, height: sizes.iconDisc, borderRadius: radii.full, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  rowDiscAccent: { backgroundColor: colors.primaryLight },
  rowBody: { flex: 1, minWidth: 0, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm + 2, paddingRight: spacing.lg },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowText: { flex: 1, minWidth: 0 },
  rowLabel: { ...typography.bodyMedium, color: colors.text },
  rowMeta: { ...typography.bodySmall, ...numeric, color: colors.textSecondary },
  rowMetaSuccess: { color: colors.successText },
  badge: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: radii.full, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, ...numeric, color: colors.textInverse },

  passwordForm: { gap: spacing.lg, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, paddingTop: spacing.xs },
  formError: { ...typography.bodySmall, fontFamily: fonts.medium, color: colors.dangerText },
  formActions: { flexDirection: 'row', gap: spacing.sm },
  formCancel: { paddingHorizontal: spacing.lg },
  formSave: { flex: 1 },

  about: { alignItems: 'center', gap: 2, paddingTop: spacing.xs },
  aboutLine: { ...typography.bodySmall, ...numeric, color: colors.textMuted, textAlign: 'center' },
});

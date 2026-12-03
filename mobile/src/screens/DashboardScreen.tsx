import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, StyleSheet } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { AppCard } from '../components/AppCard';
import { AppButton } from '../components/AppButton';
import { SubmissionListItem } from '../components/SubmissionListItem';
import { EmptyState } from '../components/EmptyState';
import { PressableScale } from '../components/PressableScale';
import { HomeReminders } from '../components/ReminderCard';
import { Reveal, useCountUp } from '../components/Reveal';
import { EntryRowsSkeleton, TodaySkeleton } from '../components/SkeletonLayouts';
import { useBottomSpace } from '../navigation/tabBarInset';
import { useAuthStore } from '../store/authStore';
import { useOptionSetStore } from '../store/optionSetStore';
import { registrationsApi } from '../api/registrations';
import { SyncBanner } from '../components/SyncBanner';
import { useOutboxSignature } from '../offline/useSync';
import { useIsOnline } from '../offline/network';
import { canCreateRegistration, canManageUsers } from '../utils/permissions';
import { navigateToMainStack } from '../navigation/navigationHelpers';
import { formatDate, roleLabel, todayISO } from '../utils/format';
import { colors, contentColumn, easing, fonts, numeric, radii, shadows, spacing, typography } from '../theme';
import type { FPRegistration } from '../types';

const RECENT_LIMIT = 8;

export function DashboardScreen() {
  const nav = useNavigation();
  const bottomSpace = useBottomSpace();
  const user = useAuthStore((s) => s.user);
  const fetchOptionSets = useOptionSetStore((s) => s.fetchAll);

  const [recent, setRecent] = useState<FPRegistration[]>([]);
  const [todayTotal, setTodayTotal] = useState(0);
  const [todayNew, setTodayNew] = useState(0);
  const [todayRevisit, setTodayRevisit] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  /** Offline, Today counts what this phone has: entries recorded elsewhere are missing */
  const [fromPhone, setFromPhone] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      fetchOptionSets();
      const today = todayISO();
      const res = await registrationsApi.list({ visit_date: today, per_page: 100 });
      setRecent(res.items.slice(0, RECENT_LIMIT));
      setTodayTotal(res.meta.total);
      setTodayNew(res.items.filter((r) => r.is_new_user).length);
      setTodayRevisit(res.items.filter((r) => r.is_revisit).length);
      setFromPhone(res.source === 'device');
      setStatus('ready');
    } catch {
      // Keep numbers already on screen; only an empty dashboard turns into the error state
      setStatus((s) => (s === 'ready' ? 'ready' : 'error'));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // An entry saved on this phone, sent or refused changes today's numbers
  const signature = useOutboxSignature();
  useEffect(() => {
    if (status === 'ready') load();
  }, [signature]);
  // Back online: replace what the phone had with the server's numbers
  const online = useIsOnline();
  useEffect(() => {
    if (online && (fromPhone || status === 'error')) load();
  }, [online]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const retry = () => {
    setStatus('loading');
    load();
  };

  const canCreate = !!user && canCreateRegistration(user.role);
  const scope =
    user?.role === 'district_biostatistician' && user?.district
      ? `${user.district} District`
      : user?.facility?.name || 'All facilities';
  const newEntry = () => navigateToMainStack(nav, 'NewRegistration');

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: bottomSpace }]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />
      }
    >
      <View style={styles.column}>
        <View style={styles.who}>
          <Text style={styles.userName} numberOfLines={2} accessibilityRole="header">
            {user?.full_name || user?.email}
          </Text>
          <Text style={styles.scope} numberOfLines={2}>
            {scope} · {roleLabel(user?.role)}
          </Text>
        </View>

        {/* Offline, entries waiting to send, or something that needs attention */}
        <SyncBanner />

        {/* Unsent monthly reports, on a reminder day (district biostatisticians only) */}
        <HomeReminders />

        {/* Today: the one place the brand blue fills a surface */}
        <View style={styles.today}>
          <View style={styles.todayHead}>
            <Text style={styles.todayTitle} accessibilityRole="header">
              Today
            </Text>
            <Text style={styles.todayDate}>{formatDate(todayISO())}</Text>
          </View>

          {status === 'loading' && <TodaySkeleton />}

          {status === 'error' && (
            <Reveal rise={0} style={styles.todayMessage}>
              <View accessibilityLiveRegion="polite" style={styles.todayMessage}>
                <Text style={styles.todayText}>Today's entries couldn't be loaded. Check your connection.</Text>
                <AppButton title="Try again" variant="onPrimary" icon="refresh" onPress={retry} style={styles.todayAction} />
              </View>
            </Reveal>
          )}

          {status === 'ready' && todayTotal === 0 && (
            <Reveal rise={0} style={styles.todayMessage}>
              <Text style={styles.todayText}>
                {fromPhone
                  ? 'No visits for today on this phone. Visits recorded on other devices show when you are back online.'
                  : canCreate
                    ? 'No visits recorded yet today. Start with the first client.'
                    : 'No visits recorded yet today.'}
              </Text>
              {canCreate && (
                <AppButton title="New entry" variant="onPrimary" icon="add" onPress={newEntry} style={styles.todayAction} />
              )}
            </Reveal>
          )}

          {status === 'ready' && todayTotal > 0 && (
            <TodayFigures total={todayTotal} newUsers={todayNew} revisits={todayRevisit} />
          )}
          {status === 'ready' && todayTotal > 0 && fromPhone && (
            <Text style={styles.todayNote}>Counted from this phone while offline. Visits recorded on other devices are not included.</Text>
          )}
        </View>

        {canCreate && !(status === 'ready' && todayTotal === 0) && (
          <AppButton title="New entry" icon="add" onPress={newEntry} />
        )}

        {user && canManageUsers(user.role) && (
          <AppButton
            title="Users and accounts"
            variant="secondary"
            icon="people-outline"
            onPress={() => navigateToMainStack(nav, 'Users')}
          />
        )}

        {status === 'loading' && (
          <View>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                Today's entries
              </Text>
            </View>
            <EntryRowsSkeleton />
          </View>
        )}

        {status === 'ready' && (
          <View>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                Today's entries
              </Text>
              {todayTotal > recent.length && (
                <Text style={styles.sectionMeta}>
                  Latest {recent.length} of {todayTotal}
                </Text>
              )}
            </View>
            <AppCard padded={false} style={styles.listCard}>
              {recent.length === 0 ? (
                <EmptyState
                  icon="document-text-outline"
                  title="No entries today"
                  message={
                    canCreate
                      ? 'Entries you record today will be listed here.'
                      : 'Entries recorded today will be listed here.'
                  }
                />
              ) : (
                <>
                  {recent.map((item, i) => (
                    <Reveal key={item.id} index={i} rise={8}>
                      <SubmissionListItem
                        item={item}
                        grouped
                        hideDate
                        last={i === recent.length - 1 && todayTotal <= recent.length}
                        onPress={() => navigateToMainStack(nav, 'SubmissionDetail', { id: item.id })}
                      />
                    </Reveal>
                  ))}
                  {todayTotal > recent.length && (
                    <PressableScale
                      accessibilityRole="button"
                      onPress={() => nav.navigate('Submissions' as never)}
                      scaleTo={1}
                      tint={{ rest: colors.card, pressed: colors.surfaceSubtle }}
                      style={styles.allLink}
                    >
                      <Text style={styles.allLinkText}>See all submissions</Text>
                      <Ionicons name="arrow-forward" size={16} color={colors.primaryText} />
                    </PressableScale>
                  )}
                </>
              )}
            </AppCard>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

/**
 * The Today card once the numbers are in: the count runs up to its value and the bar that
 * splits new users from revisits draws in from the left.
 */
function TodayFigures({ total, newUsers, revisits }: { total: number; newUsers: number; revisits: number }) {
  const reduced = useReducedMotion();
  const shown = useCountUp(total);
  const drawn = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    drawn.value = withDelay(120, withTiming(1, { duration: 620, easing: easing.out }));
  }, []);

  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: drawn.value }] }));
  const legend = useAnimatedStyle(() => ({ opacity: drawn.value }));

  return (
    <>
      <View
        style={styles.todayCount}
        accessible
        accessibilityLabel={`${total} ${total === 1 ? 'visit' : 'visits'} recorded today`}
      >
        <Text style={[styles.todayNum, total > 9999 && styles.todayNumLong]}>{shown}</Text>
        <Text style={styles.todayUnit}>{total === 1 ? 'visit recorded' : 'visits recorded'}</Text>
      </View>
      <Animated.View style={[styles.mixBar, bar]} accessible={false} importantForAccessibility="no-hide-descendants">
        {newUsers > 0 && <View style={[styles.mixSeg, styles.mixNew, { flexGrow: newUsers }]} />}
        {revisits > 0 && <View style={[styles.mixSeg, styles.mixRevisit, { flexGrow: revisits }]} />}
        {newUsers + revisits === 0 && <View style={[styles.mixSeg, styles.mixNone, { flexGrow: 1 }]} />}
      </Animated.View>
      <Animated.View style={[styles.legend, legend]}>
        <LegendItem color={colors.textInverse} label="New users" value={newUsers} />
        <LegendItem color={colors.todayRevisit} label="Revisits" value={revisits} />
      </Animated.View>
    </>
  );
}

function LegendItem({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <View style={styles.legendItem} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={[styles.legendKey, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
      <Text style={styles.legendValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingTop: spacing.sm },
  column: { ...contentColumn, gap: spacing.md },

  who: { paddingHorizontal: spacing.xs },
  userName: { ...typography.h3, color: colors.text },
  scope: { ...typography.bodySmall, color: colors.textSecondary },

  today: {
    backgroundColor: colors.primary,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.today,
  },
  todayHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  todayTitle: { ...typography.h3, color: colors.textInverse },
  todayDate: { ...typography.label, ...numeric, color: colors.textInverse },
  todayMessage: { alignItems: 'flex-start', gap: spacing.md },
  todayText: { ...typography.bodyLarge, color: colors.textInverse, maxWidth: 320 },
  todayNote: { ...typography.bodySmall, color: colors.textInverse },
  todayAction: { alignSelf: 'flex-start' },
  todayCount: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: spacing.md },
  todayNum: { ...typography.display, fontSize: 44, lineHeight: 48, letterSpacing: -1.2, color: colors.textInverse },
  todayNumLong: { fontSize: 36, lineHeight: 44 },
  todayUnit: { ...typography.bodyLarge, fontFamily: fonts.medium, color: colors.textInverse },
  mixBar: { flexDirection: 'row', height: 10, gap: 2, transformOrigin: 'left center' },
  mixSeg: { minWidth: 6, borderRadius: radii.full },
  mixNew: { backgroundColor: colors.textInverse },
  mixRevisit: { backgroundColor: colors.todayRevisit },
  mixNone: { backgroundColor: colors.primaryDark },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.xl, rowGap: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  legendKey: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { ...typography.label, color: colors.textInverse },
  legendValue: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 24, ...numeric, color: colors.textInverse },

  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.xs,
    marginBottom: spacing.xs,
  },
  sectionTitle: { ...typography.h3, color: colors.text },
  sectionMeta: { ...typography.bodySmall, ...numeric, color: colors.textMuted },
  listCard: { overflow: 'hidden' },
  allLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
  },
  allLinkText: { ...typography.button, color: colors.primaryText },
});

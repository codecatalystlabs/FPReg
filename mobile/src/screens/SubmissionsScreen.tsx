import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, FlatList, ActivityIndicator, RefreshControl, StyleSheet } from 'react-native';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { SubmissionListItem } from '../components/SubmissionListItem';
import { Reveal } from '../components/Reveal';
import { EntryListSkeleton } from '../components/SkeletonLayouts';
import { useBottomSpace } from '../navigation/tabBarInset';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { AppButton } from '../components/AppButton';
import { FilterBar, useListFilters } from '../components/FilterBar';
import { ListSource, registrationsApi, RegistrationSummary } from '../api/registrations';
import { SyncBanner } from '../components/SyncBanner';
import { useOutboxSignature } from '../offline/useSync';
import { useIsOnline } from '../offline/network';
import { facilitiesApi } from '../api/facilities';
import { useAuthStore } from '../store/authStore';
import { useOptionSetStore } from '../store/optionSetStore';
import { colors, contentColumn, numeric, spacing, typography } from '../theme';
import type { FPRegistration, PaginationMeta } from '../types';
import type { FilterField, FilterOption, OptionGroup } from '../utils/filters';
import type { TabParamList } from '../navigation/MainNavigator';
import { navigateToMainStack } from '../navigation/navigationHelpers';

/** The register's method columns, as the web app's Submissions filter lists them. */
const METHOD_GROUPS: OptionGroup[] = [
  { label: 'Pills', options: [{ value: 'COC', label: 'COC' }, { value: 'POP', label: 'POP' }, { value: 'ECP', label: 'ECP' }] },
  { label: 'Condoms', options: [{ value: 'MC', label: 'Male condom' }, { value: 'FC', label: 'Female condom' }] },
  { label: 'Injectables', options: [{ value: 'DMPA_IM', label: 'DMPA-IM' }, { value: 'DMPA_SC', label: 'DMPA-SC' }] },
  { label: 'Implants', options: [{ value: 'IMP3', label: 'Implant, 3 years' }, { value: 'IMP5', label: 'Implant, 5 years' }] },
  {
    label: 'IUDs',
    options: [
      { value: 'IUD_CU', label: 'Copper-T', keywords: 'iud' },
      { value: 'IUD_H3', label: 'Hormonal IUD, 3 years', keywords: 'iud' },
      { value: 'IUD_H5', label: 'Hormonal IUD, 5 years', keywords: 'iud' },
    ],
  },
  { label: 'Permanent', options: [{ value: 'TL', label: 'Tubal ligation' }, { value: 'VAS', label: 'Vasectomy' }] },
  { label: 'Fertility awareness', options: [{ value: 'SDM', label: 'Standard Days' }, { value: 'LAM', label: 'LAM' }, { value: 'TDM', label: 'Two Day' }] },
];

const AGE_GROUPS: FilterOption[] = [
  { value: '<15', label: 'Under 15', keywords: 'adolescent' },
  { value: '15-19', label: '15–19', keywords: 'adolescent youth' },
  { value: '20-24', label: '20–24', keywords: 'youth' },
  { value: '25-49', label: '25–49' },
  { value: '50+', label: '50 and above' },
];

const HTS_FALLBACK: FilterOption[] = [
  { value: 'NEG', label: 'Negative' },
  { value: 'POS', label: 'Positive' },
  { value: 'INC', label: 'Inconclusive' },
  { value: 'UKN', label: 'Unknown' },
];
const HTS_NONE: FilterOption = { value: 'NONE', label: 'Not recorded' };

const PER_PAGE = 25;

export function SubmissionsScreen() {
  const nav = useNavigation();
  const route = useRoute<RouteProp<TabParamList, 'Submissions'>>();
  const bottomSpace = useBottomSpace();
  const role = useAuthStore((s) => s.user?.role);
  const multiFacility = role === 'superadmin' || role === 'district_biostatistician';
  const htsSet = useOptionSetStore((s) => s.sets.hts_code);
  const [facilities, setFacilities] = useState<FilterOption[]>([]);
  const facilitiesAsked = useRef(false);

  const htsOptions = useMemo<FilterOption[]>(
    () => [...(htsSet?.length ? htsSet.map((o) => ({ value: o.code, label: o.label })) : HTS_FALLBACK), HTS_NONE],
    [htsSet],
  );

  const fields = useMemo<FilterField[]>(
    () => [
      { key: 'date', type: 'date', label: 'Visit date' },
      {
        key: 'type',
        type: 'choice',
        place: 'tabs',
        label: 'Client type',
        param: 'visit_type',
        anyLabel: 'All',
        options: [
          { value: 'new', label: 'New', keywords: 'new users' },
          { value: 'revisit', label: 'Revisit', keywords: 'revisits' },
        ],
      },
      { key: 'sex', type: 'choice', label: 'Sex', section: 'Client', options: [{ value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }] },
      {
        key: 'visitor',
        type: 'choice',
        label: 'Registered or visitor',
        chip: 'Client',
        section: 'Client',
        options: [
          { value: 'exclude', label: 'Registered', keywords: 'client number' },
          { value: 'only', label: 'Visitors', keywords: 'visitor' },
        ],
      },
      {
        key: 'named',
        type: 'choice',
        label: 'Client name',
        section: 'Client',
        options: [
          { value: 'yes', label: 'Recorded' },
          { value: 'no', label: 'Not recorded', keywords: 'unnamed no name' },
        ],
      },
      { key: 'age_group', type: 'multi', label: 'Age group', help: 'The HMIS age groups used in the monthly report.', options: AGE_GROUPS },
      {
        key: 'method',
        type: 'multi',
        label: 'FP method provided',
        chip: 'Method',
        groups: METHOD_GROUPS,
        help: 'Shows clients who received any of the selected methods.',
      },
      { key: 'hts', type: 'multi', label: 'HIV testing (HTS)', chip: 'HTS', options: htsOptions },
      {
        key: 'counseled',
        type: 'choice',
        label: 'FP counselling',
        chip: 'Counselling',
        section: 'Services',
        options: [
          { value: 'yes', label: 'Given', keywords: 'counseling counselled' },
          { value: 'no', label: 'Not given' },
        ],
      },
      { key: 'switching', type: 'flag', label: 'Switched method', section: 'Services', keywords: 'switching' },
      { key: 'side_effects', type: 'flag', label: 'Side effects reported', section: 'Services' },
      { key: 'referred', type: 'flag', label: 'Referred', section: 'Services', keywords: 'referral' },
      {
        key: 'facility',
        type: 'select',
        label: 'Facility',
        param: 'facility_id',
        anyLabel: 'All facilities',
        options: facilities,
        hidden: !multiFacility,
      },
      {
        key: 'created_by',
        type: 'choice',
        label: 'Recorded by',
        section: 'Recorded by and order',
        anyLabel: 'Anyone',
        options: [{ value: 'me', label: 'Me', keywords: 'my entries mine' }],
      },
      {
        key: 'sort',
        type: 'select',
        label: 'Sort by',
        chip: 'Sort',
        section: 'Recorded by and order',
        isSort: true,
        anyLabel: 'Newest visit first',
        options: [
          { value: 'visit_asc', label: 'Oldest visit first' },
          { value: 'name_asc', label: 'Name, A to Z' },
          { value: 'age_asc', label: 'Age group, youngest first' },
          { value: 'age_desc', label: 'Age group, oldest first' },
          { value: 'recent', label: 'Most recently recorded' },
        ],
      },
    ],
    [htsOptions, facilities, multiFacility],
  );

  const filters = useListFilters('submissions', fields);

  const [items, setItems] = useState<FPRegistration[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [summary, setSummary] = useState<RegistrationSummary | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /** device: the server could not be reached, so the list is what this phone has kept */
  const [source, setSource] = useState<ListSource>('server');
  /** Each load is numbered: an answer that arrives after a newer request is ignored */
  const seq = useRef(0);
  /** True from the first successful load: after that a reload keeps the rows on screen */
  const hasLoaded = useRef(false);
  /** Bumped when a new first page arrives, so only those rows play their entrance */
  const [batch, setBatch] = useState(0);

  const loadFacilities = useCallback(async () => {
    if (!multiFacility || facilitiesAsked.current) return;
    facilitiesAsked.current = true;
    try {
      const list = await facilitiesApi.listAll();
      setFacilities(
        list
          .map((f) => ({ value: f.id, label: f.code ? `${f.name} (${f.code})` : f.name, keywords: f.district || '' }))
          .sort((a, b) => a.label.localeCompare(b.label)),
      );
    } catch {
      // The list stays at "All facilities"; asking again on the next opening
      facilitiesAsked.current = false;
    }
  }, [multiFacility]);

  const params = filters.params;
  const load = useCallback(
    async (p = 1, append = false) => {
      const mine = ++seq.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(false);
      try {
        const [res, sum] = await Promise.all([
          registrationsApi.list({ ...params, page: p, per_page: PER_PAGE }),
          // Counts for the tabs: only needed with the first page
          append ? Promise.resolve(null) : registrationsApi.summary(params).catch(() => null),
        ]);
        if (mine !== seq.current) return;
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        if (!append) {
          setSummary(sum);
          if (!hasLoaded.current) setBatch((b) => b + 1);
        }
        hasLoaded.current = true;
        setMeta(res.meta);
        setSource(res.source);
        setPage(p);
      } catch {
        // A failed "load more" keeps the rows already shown
        if (mine === seq.current && !append) setError(true);
      } finally {
        if (mine === seq.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [filters.key],
  );

  // Reloads when the tab regains focus, and (because `load` changes with them) whenever a
  // filter, a tab or the search changes while the list is on screen
  useFocusEffect(
    useCallback(() => {
      load(1);
    }, [load]),
  );

  // Entries waiting on this phone are part of the list: reload when one is added, sent or refused
  const signature = useOutboxSignature();
  useEffect(() => {
    if (hasLoaded.current) load(1);
  }, [signature]);
  // Back online after showing the phone's copy: fetch the real list
  const online = useIsOnline();
  useEffect(() => {
    if (online && hasLoaded.current && source === 'device') load(1);
  }, [online]);

  // Another screen (Profile, Home) can open the list with filters already set
  const applied = useRef<number | null>(null);
  useEffect(() => {
    const a = route.params?.apply;
    if (a && a.at !== applied.current) {
      applied.current = a.at;
      filters.replace(a.filters, a.search);
    }
  }, [route.params?.apply?.at]);

  const onRefresh = () => {
    setRefreshing(true);
    load(1);
  };

  const onEndReached = () => {
    if (meta && page < meta.total_pages && !loading && !loadingMore) load(page + 1, true);
  };

  const total = meta?.total ?? 0;
  const countText = meta
    ? `${total.toLocaleString('en-GB')} ${total === 1 ? 'entry' : 'entries'}${source === 'device' ? ' saved on this phone' : ''}${filters.search ? ` matching “${filters.search}”` : ''}`
    : '';
  const reloading = loading && hasLoaded.current && !refreshing;

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <FilterBar
          filters={filters}
          placeholder="Search name, NIN, client number or phone"
          searchLabel="Search submissions by name, NIN, client number or phone"
          noun={['entry', 'entries']}
          viewExample="Adolescents this month"
          tabCounts={summary ? { '': summary.total, new: summary.new_users, revisit: summary.revisits } : undefined}
          count={async (p) => {
            const s = await registrationsApi.summary(p);
            return p.visit_type === 'new' ? s.new_users : p.visit_type === 'revisit' ? s.revisits : s.total;
          }}
          onOpenFilters={loadFacilities}
        />
        <SyncBanner style={styles.banner} />
      </View>

      {loading && !refreshing && !hasLoaded.current ? (
        <EntryListSkeleton />
      ) : error ? (
        <ErrorState title="Couldn't load submissions" onRetry={() => load(1)} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          style={reloading && styles.dimmed}
          renderItem={({ item, index }) => {
            const row = (
              <SubmissionListItem
                item={item}
                showFacility={multiFacility}
                onPress={() => navigateToMainStack(nav, 'SubmissionDetail', { id: item.id })}
              />
            );
            // Only the rows on the first screen of a fresh result arrive in sequence;
            // rows reached by scrolling are simply there
            return index < 8 ? (
              <Reveal key={`${batch}-${item.id}`} index={index} style={contentColumn}>
                {row}
              </Reveal>
            ) : (
              <View style={contentColumn}>{row}</View>
            );
          }}
          contentContainerStyle={[styles.list, { paddingBottom: bottomSpace }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />
          }
          onEndReached={onEndReached}
          onEndReachedThreshold={0.3}
          ListHeaderComponent={
            items.length > 0 || reloading ? (
              <View style={[contentColumn, styles.countRow]}>
                <Text style={styles.count} accessibilityLiveRegion="polite">
                  {reloading ? 'Updating…' : countText}
                </Text>
                {reloading && <ActivityIndicator size="small" color={colors.primary} />}
              </View>
            ) : undefined
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator color={colors.primary} style={styles.more} accessibilityLabel="Loading more" />
            ) : meta && page >= meta.total_pages && items.length > PER_PAGE ? (
              <Text style={styles.end}>That's all {total.toLocaleString('en-GB')}.</Text>
            ) : undefined
          }
          ListEmptyComponent={
            source === 'device' ? (
              <EmptyState
                icon="cloud-offline-outline"
                title={filters.narrowed ? 'Nothing on this phone matches' : 'No entries saved on this phone'}
                message="While offline, the list shows entries this phone has already loaded or recorded. The rest show when you are back online."
                action={filters.narrowed ? <AppButton title="Clear filters" variant="secondary" icon="close-circle-outline" onPress={filters.reset} /> : undefined}
              />
            ) : filters.narrowed ? (
              <EmptyState
                icon="funnel-outline"
                title="No matching submissions"
                message={
                  filters.search
                    ? `Nothing matches “${filters.search}” with these filters. Check the spelling, or search by client number.`
                    : 'No entries match these filters. Try a wider date range or remove a filter.'
                }
                action={<AppButton title="Clear filters" variant="secondary" icon="close-circle-outline" onPress={filters.reset} />}
              />
            ) : (
              <EmptyState title="No submissions yet" message="Entries recorded for your facility will be listed here." />
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  toolbar: { ...contentColumn, paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.md, zIndex: 2 },
  list: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
  dimmed: { opacity: 0.5 },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs, marginBottom: spacing.sm, minHeight: 20 },
  count: { ...typography.bodySmall, ...numeric, color: colors.textSecondary },
  banner: { marginTop: spacing.md },
  more: { paddingVertical: spacing.lg },
  end: { ...typography.bodySmall, ...numeric, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
});

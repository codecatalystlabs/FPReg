import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { usersApi } from '../api/users';
import { facilitiesApi } from '../api/facilities';
import { FilterBar, useListFilters } from '../components/FilterBar';
import type { FilterField, FilterOption } from '../utils/filters';
import { Reveal } from '../components/Reveal';
import { UserListSkeleton } from '../components/SkeletonLayouts';
import { useBottomSpace } from '../navigation/tabBarInset';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { AppButton } from '../components/AppButton';
import { UserListItem } from '../components/UserListItem';
import { useAuthStore } from '../store/authStore';
import { colors, contentColumn, numeric, spacing, typography } from '../theme';
import type { PaginationMeta, User } from '../types';
import { navigateToMainStack } from '../navigation/navigationHelpers';

const ROLE_OPTIONS: FilterOption[] = [
  { value: 'facility_user', label: 'Facility user', keywords: 'nurse midwife records' },
  { value: 'facility_admin', label: 'Facility admin' },
  { value: 'reviewer', label: 'Reviewer' },
  { value: 'district_biostatistician', label: 'District biostatistician', keywords: 'biostat' },
  { value: 'superadmin', label: 'Superadmin', keywords: 'ministry' },
];

const PER_PAGE = 50;

export function UsersScreen() {
  const nav = useNavigation();
  const bottomSpace = useBottomSpace();
  const me = useAuthStore((s) => s.user);
  const multiFacility = me?.role === 'superadmin' || me?.role === 'district_biostatistician';
  const [facilities, setFacilities] = useState<FilterOption[]>([]);
  const facilitiesAsked = useRef(false);

  const fields = useMemo<FilterField[]>(
    () => [
      {
        key: 'status',
        type: 'choice',
        place: 'tabs',
        label: 'Status',
        anyLabel: 'All',
        options: [
          { value: 'active', label: 'Active' },
          { value: 'inactive', label: 'Inactive', keywords: 'deactivated disabled' },
        ],
      },
      {
        key: 'role',
        type: 'multi',
        label: 'Role',
        // A superadmin is the only one who sees other superadmins
        options: me?.role === 'superadmin' ? ROLE_OPTIONS : ROLE_OPTIONS.filter((o) => o.value !== 'superadmin'),
      },
      { key: 'facility', type: 'select', label: 'Facility', param: 'facility_id', anyLabel: 'All facilities', options: facilities, hidden: !multiFacility },
      {
        key: 'sort',
        type: 'select',
        label: 'Sort by',
        chip: 'Sort',
        isSort: true,
        anyLabel: 'Newest first',
        options: [
          { value: 'name', label: 'Name, A to Z' },
          { value: 'role', label: 'Role, then name' },
        ],
      },
    ],
    [facilities, multiFacility, me?.role],
  );
  const filters = useListFilters('users', fields);

  const [items, setItems] = useState<User[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /** The one account whose details are open; opening another closes it */
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [statusCounts, setStatusCounts] = useState<Record<string, number> | undefined>(undefined);
  /** After the first load, coming back to the screen refreshes the list in place */
  const hasLoaded = useRef(false);
  const seq = useRef(0);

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
        const res = await usersApi.list({ ...params, page: p, per_page: PER_PAGE });
        if (mine !== seq.current) return;
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setMeta(res.meta);
        setPage(p);
        hasLoaded.current = true;
        if (!append) {
          // The tabs' counts: the same filters, each status in turn (three small requests)
          const { status: _status, ...rest } = params;
          Promise.all(
            ['', 'active', 'inactive'].map((st) =>
              usersApi.list({ ...rest, ...(st ? { status: st } : {}), page: 1, per_page: 1 }).then((r) => r.meta.total),
            ),
          )
            .then(([all, active, inactive]) => {
              if (mine === seq.current) setStatusCounts({ '': all, active, inactive });
            })
            .catch(() => {});
        }
      } catch {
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

  // Reloads on focus, and whenever the filters change while the list is on screen
  useFocusEffect(
    useCallback(() => {
      load(1);
    }, [load]),
  );

  const total = meta?.total ?? items.length;
  const reloading = loading && hasLoaded.current && !refreshing;

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <FilterBar
          filters={filters}
          placeholder="Search name or email"
          searchLabel="Search users by name or email"
          noun={['account', 'accounts']}
          viewExample="Inactive facility users"
          tabCounts={statusCounts}
          count={async (p) => (await usersApi.list({ ...p, page: 1, per_page: 1 })).meta.total}
          onOpenFilters={loadFacilities}
        />
      </View>

      {loading && !hasLoaded.current ? (
        <UserListSkeleton />
      ) : error ? (
        <ErrorState title="Couldn't load users" onRetry={() => load(1)} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(u) => u.id}
          style={reloading && styles.dimmed}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load(1);
              }}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          onEndReached={() => {
            if (meta && page < meta.total_pages && !loading && !loadingMore) load(page + 1, true);
          }}
          onEndReachedThreshold={0.3}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[styles.list, { paddingBottom: bottomSpace }]}
          ListHeaderComponent={
            <View style={[contentColumn, styles.head]}>
              <View style={styles.headText}>
                <Text style={styles.count} accessibilityLiveRegion="polite">
                  {reloading ? 'Updating…' : `${total.toLocaleString('en-GB')} ${total === 1 ? 'account' : 'accounts'}`}
                </Text>
                {me?.role === 'district_biostatistician' && (
                  <Text style={styles.hint}>Facilities in {me.district || 'your district'} only</Text>
                )}
              </View>
              <AppButton title="Create user" icon="person-add-outline" onPress={() => navigateToMainStack(nav, 'CreateUser')} />
            </View>
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color={colors.primary} style={styles.more} accessibilityLabel="Loading more" /> : undefined
          }
          ListEmptyComponent={
            filters.narrowed ? (
              <EmptyState
                icon="funnel-outline"
                title="No matching accounts"
                message={filters.search ? `Nobody matches “${filters.search}” with these filters.` : 'No accounts match these filters.'}
                action={<AppButton title="Clear filters" variant="secondary" icon="close-circle-outline" onPress={filters.reset} />}
              />
            ) : (
              <EmptyState icon="people-outline" title="No users yet" message="Accounts you create for your facilities will be listed here." />
            )
          }
          renderItem={({ item: u, index }) => (
            <Reveal index={index < 8 ? index : 0} rise={index < 8 ? 10 : 0} style={contentColumn}>
              <UserListItem
                user={u}
                isSelf={u.id === me?.id}
                expanded={expandedId === u.id}
                onToggle={() => setExpandedId((open) => (open === u.id ? null : u.id))}
              />
            </Reveal>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  toolbar: { ...contentColumn, paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.md, zIndex: 2 },
  dimmed: { opacity: 0.5 },
  more: { paddingVertical: spacing.lg },
  list: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.md,
    paddingLeft: spacing.xs,
    marginBottom: spacing.md,
  },
  headText: { flexShrink: 1 },
  count: { ...typography.h4, ...numeric, color: colors.text },
  hint: { ...typography.bodySmall, color: colors.textMuted },
});

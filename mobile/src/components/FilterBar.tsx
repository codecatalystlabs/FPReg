import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet, Keyboard } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { FilterSheet } from './FilterSheet';
import { Sheet } from './Sheet';
import { OptionChip } from './OptionChip';
import { AppButton } from './AppButton';
import { DateRangePicker } from './DateRangePicker';
import { useAuthStore } from '../store/authStore';
import { useSavedViewsStore, SavedView } from '../store/savedViewsStore';
import { DATE_PRESETS } from '../utils/dates';
import {
  ChoiceField,
  DateField,
  FilterField,
  FilterState,
  activeCount,
  clearField,
  dateOf,
  dateText,
  describeFilters,
  emptyFilters,
  filterChips,
  filterParams,
  normalizeFilters,
  suggestFilters,
  textOf,
} from '../utils/filters';
import { colors, fonts, haptic, numeric, radii, shadows, spacing, typography } from '../theme';

export interface ListFilters {
  listId: string;
  fields: FilterField[];
  state: FilterState;
  /** The search term the list was loaded with */
  search: string;
  /** Query parameters for the list, including the search; stable while nothing changes */
  params: Record<string, string>;
  /** Changes whenever the parameters do: a list reloads when it changes */
  key: string;
  set: (next: FilterState) => void;
  setSearch: (term: string) => void;
  /** Filters and search together, as a saved view or a link from another screen sets them */
  replace: (next: FilterState, search?: string) => void;
  reset: () => void;
  /** Whether anything at all narrows the list (filters, tabs or search) */
  narrowed: boolean;
}

/** Filter state for one list screen. The fields describe the filters; this holds their values. */
export function useListFilters(listId: string, fields: FilterField[]): ListFilters {
  const [state, setState] = useState<FilterState>(() => emptyFilters(fields));
  const [search, setSearchTerm] = useState('');

  // Fields can change after mount (facility names arrive, a role hides a field): keep the state in step
  const fieldsKey = fields.map((f) => `${f.key}${f.hidden ? '-' : ''}`).join(',');
  useEffect(() => {
    setState((s) => normalizeFilters(fields, s));
  }, [fieldsKey]);

  const params = useMemo(() => {
    const p = filterParams(fields, state);
    if (search) p.search = search;
    return p;
  }, [state, search, fields]);
  const key = JSON.stringify(params);

  const set = useCallback((next: FilterState) => setState(next), []);
  const setSearch = useCallback((term: string) => setSearchTerm(term.trim()), []);
  const replace = useCallback(
    (next: FilterState, term = '') => {
      setState(normalizeFilters(fields, next));
      setSearchTerm(term.trim());
    },
    [fieldsKey],
  );
  const reset = useCallback(() => {
    setState(emptyFilters(fields));
    setSearchTerm('');
  }, [fieldsKey]);

  return { listId, fields, state, search, params, key, set, setSearch, replace, reset, narrowed: Object.keys(params).some((k) => k !== 'sort') };
}

interface BarProps {
  filters: ListFilters;
  placeholder: string;
  searchLabel: string;
  /** ['entry', 'entries'] */
  noun: [string, string];
  /** Counts for the tabs above the list, by option value; '' is the "All" count */
  tabCounts?: Record<string, number | undefined>;
  /** Counts what a draft in the filter sheet would give */
  count?: (params: Record<string, string>) => Promise<number>;
  /** Called when the filter sheet opens, e.g. to load the facility list */
  onOpenFilters?: () => void;
  /** A typical saved view's name, offered as an example: 'Adolescents this month' */
  viewExample?: string;
}

/**
 * The toolbar of a filtered list, in the web app's shape: a search pill that offers matching
 * filters as you type, a Filters button with the number that are on, tabs for the one quick
 * choice, a date button, saved views, and a chip for each filter that is on. Tapping a chip's
 * label reopens its control; its cross removes it.
 */
export function FilterBar({ filters, placeholder, searchLabel, noun, tabCounts, count, onOpenFilters, viewExample }: BarProps) {
  const { fields, state, search } = filters;
  const [query, setQuery] = useState(search);
  const [focused, setFocused] = useState(false);
  const [sheet, setSheet] = useState<'filters' | 'date' | 'views' | null>(null);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
  }, []);

  // A saved view or a link can change the search from outside
  useEffect(() => setQuery(search), [search]);

  const tabsField = fields.find((f): f is ChoiceField => f.type === 'choice' && f.place === 'tabs' && !f.hidden);
  const dateField = fields.find((f): f is DateField => f.type === 'date' && !f.hidden);
  const chips = filterChips(fields, state).filter((c) => c.key !== dateField?.key);
  const n = activeCount(fields, state);
  const suggestions = focused ? suggestFilters(fields, state, query) : [];
  const typed = query.trim();
  const showSuggest = focused && typed.length >= 2 && (suggestions.length > 0 || typed !== search);
  const dateSet = !!dateField && !!dateText(dateOf(state, dateField.key));

  const openFilters = () => {
    Keyboard.dismiss();
    onOpenFilters?.();
    setSheet('filters');
  };
  const runSearch = (term = query) => {
    setFocused(false);
    Keyboard.dismiss();
    filters.setSearch(term);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.searchRow}>
        <View style={[styles.searchBar, focused && styles.searchBarFocused]}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            accessibilityLabel={searchLabel}
            style={styles.searchInput}
            placeholder={placeholder}
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.primary}
            cursorColor={colors.primary}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => runSearch()}
            onFocus={() => {
              if (blurTimer.current) clearTimeout(blurTimer.current);
              setFocused(true);
            }}
            // The suggestions stay a moment after the field lets go, so a tap on one lands
            // (on the web the field blurs before the press arrives)
            onBlur={() => {
              blurTimer.current = setTimeout(() => setFocused(false), 250);
            }}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
          />
          {query.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => {
                setQuery('');
                if (search) filters.setSearch('');
              }}
              hitSlop={12}
              style={({ pressed }) => [styles.clearBtn, pressed && styles.clearBtnPressed]}
            >
              <Ionicons name="close" size={16} color={colors.textStrong} />
            </Pressable>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={n ? `Filters, ${n} on` : 'Filters'}
          onPress={openFilters}
          style={({ pressed }) => [styles.filterBtn, n > 0 && styles.filterBtnOn, pressed && (n ? styles.filterBtnOnPressed : styles.filterBtnPressed)]}
        >
          <Ionicons name="options-outline" size={22} color={n ? colors.textInverse : colors.textStrong} />
          {n > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{n}</Text>
            </View>
          )}
        </Pressable>
      </View>

      {/* Typing offers the filters that match, as the web app's search does */}
      {showSuggest && (
        <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(100)} style={styles.suggest}>
          {typed !== search && (
            <SuggestRow icon="search" text={`Search for “${typed}”`} onPress={() => runSearch()} />
          )}
          {suggestions.map((s) => (
            <SuggestRow
              key={s.id}
              icon="funnel-outline"
              text={s.text}
              hint="Adds this filter"
              onPress={() => {
                haptic('select');
                filters.set(s.apply(state));
                setQuery(search);
                setFocused(false);
                Keyboard.dismiss();
              }}
            />
          ))}
        </Animated.View>
      )}

      {tabsField && (
        <QuickTabs
          field={tabsField}
          value={textOf(state, tabsField.key)}
          counts={tabCounts}
          onChange={(v) => filters.set({ ...state, [tabsField.key]: v })}
        />
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
        keyboardShouldPersistTaps="handled"
        style={styles.railScroll}
      >
        {dateField && (
          <RailButton
            icon="calendar-outline"
            label={dateSet ? dateText(dateOf(state, dateField.key)) : dateField.label}
            on={dateSet}
            onPress={() => setSheet('date')}
            onRemove={dateSet ? () => filters.set(clearField(fields, state, dateField.key)) : undefined}
            removeLabel={`Remove ${dateField.label} filter`}
          />
        )}
        {chips.map((c) => (
          <RailButton
            key={c.key}
            label={c.text}
            on
            onPress={openFilters}
            onRemove={() => {
              haptic('select');
              filters.set(clearField(fields, state, c.key));
            }}
            removeLabel={`Remove ${c.spoken}`}
          />
        ))}
        <RailButton icon="bookmark-outline" label="Views" on={false} onPress={() => setSheet('views')} />
        {(n > 0 || dateSet) && (
          <Pressable accessibilityRole="button" onPress={() => filters.set({ ...emptyFilters(fields), ...(tabsField ? { [tabsField.key]: state[tabsField.key] } : {}) })} style={styles.clearAll} hitSlop={6}>
            <Text style={styles.clearAllText}>Clear all</Text>
          </Pressable>
        )}
      </ScrollView>

      <FilterSheet
        visible={sheet === 'filters'}
        onClose={() => setSheet(null)}
        fields={fields}
        value={state}
        onApply={filters.set}
        count={count ? (p) => count(search ? { ...p, search } : p) : undefined}
        noun={noun}
      />
      {dateField && (
        <DateSheet
          visible={sheet === 'date'}
          onClose={() => setSheet(null)}
          field={dateField}
          state={state}
          onApply={filters.set}
        />
      )}
      <ViewsSheet visible={sheet === 'views'} onClose={() => setSheet(null)} filters={filters} example={viewExample} />
    </View>
  );
}

function SuggestRow({ icon, text, hint, onPress }: { icon: keyof typeof Ionicons.glyphMap; text: string; hint?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.suggestRow, pressed && styles.suggestRowPressed]}
    >
      <Ionicons name={icon} size={16} color={colors.textMuted} />
      <Text style={styles.suggestText} numberOfLines={1}>
        {text}
      </Text>
      {hint && <Ionicons name="add" size={18} color={colors.primaryText} />}
    </Pressable>
  );
}

function RailButton({
  icon,
  label,
  on,
  onPress,
  onRemove,
  removeLabel,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  on: boolean;
  onPress: () => void;
  onRemove?: () => void;
  removeLabel?: string;
}) {
  return (
    <View style={[styles.railItem, on && styles.railItemOn]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => [styles.railMain, !onRemove && styles.railMainSolo, pressed && (on ? styles.railPressedOn : styles.railPressed)]}
      >
        {icon && <Ionicons name={icon} size={16} color={on ? colors.primaryText : colors.textStrong} />}
        <Text style={[styles.railText, on && styles.railTextOn]} numberOfLines={1}>
          {label}
        </Text>
        {!onRemove && !on && <Ionicons name="chevron-down" size={14} color={colors.textStrong} />}
      </Pressable>
      {onRemove && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={removeLabel}
          onPress={onRemove}
          hitSlop={{ top: 6, bottom: 6, right: 6 }}
          style={({ pressed }) => [styles.railRemove, pressed && styles.railPressedOn]}
        >
          <Ionicons name="close" size={16} color={colors.primaryText} />
        </Pressable>
      )}
    </View>
  );
}

/** All / New / Revisit, with how many entries each holds under the other filters. */
function QuickTabs({
  field,
  value,
  counts,
  onChange,
}: {
  field: ChoiceField;
  value: string;
  counts?: Record<string, number | undefined>;
  onChange: (v: string) => void;
}) {
  const options = [{ value: '', label: field.anyLabel || 'All' }, ...field.options];
  return (
    <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel={field.label}>
      {options.map((o) => {
        const on = value === o.value;
        const n = counts?.[o.value];
        return (
          <Pressable
            key={o.value || 'all'}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={n != null ? `${o.label}, ${n.toLocaleString('en-GB')}` : o.label}
            onPress={() => {
              if (!on) {
                haptic('select');
                onChange(o.value);
              }
            }}
            style={({ pressed }) => [styles.tab, on && styles.tabOn, pressed && !on && styles.tabPressed]}
          >
            <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>
              {o.label}
            </Text>
            {n != null && (
              <Text style={[styles.tabCount, on && styles.tabCountOn]} numberOfLines={1}>
                {compact(n)}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** 1,240 stays as it is; 12,480 becomes 12.5k so three tabs fit on a narrow phone. */
function compact(n: number): string {
  if (n < 10000) return n.toLocaleString('en-GB');
  if (n < 1000000) return `${(n / 1000).toFixed(n < 100000 ? 1 : 0).replace(/\.0$/, '')}k`;
  return `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}m`;
}

/** The date button's sheet: a preset applies at once; custom dates apply with Done. */
function DateSheet({
  visible,
  onClose,
  field,
  state,
  onApply,
}: {
  visible: boolean;
  onClose: () => void;
  field: DateField;
  state: FilterState;
  onApply: (next: FilterState) => void;
}) {
  const current = dateOf(state, field.key);
  const [custom, setCustom] = useState({ from: current.preset ? '' : current.from, to: current.preset ? '' : current.to });
  useEffect(() => {
    if (visible) setCustom({ from: current.preset ? '' : current.from, to: current.preset ? '' : current.to });
  }, [visible]);

  const choose = (preset: (typeof DATE_PRESETS)[number]['value'] | '') => {
    onApply({ ...state, [field.key]: { preset, from: '', to: '' } });
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={field.label}
      tall
      footer={
        <AppButton
          title={custom.from ? 'Show these dates' : 'Done'}
          onPress={() => {
            if (custom.from) onApply({ ...state, [field.key]: { preset: '', from: custom.from, to: custom.to } });
            onClose();
          }}
          style={styles.flex}
        />
      }
    >
      <ScrollView contentContainerStyle={styles.datePage}>
        <View style={styles.presetWrap}>
          <OptionChip kind="radio" label="Any date" selected={!current.preset && !current.from} onPress={() => choose('')} />
          {DATE_PRESETS.map((p) => (
            <OptionChip key={p.value} kind="radio" label={p.label} selected={current.preset === p.value} onPress={() => choose(p.value)} />
          ))}
        </View>
        <Text style={styles.dateHeading} accessibilityRole="header">
          Or choose dates
        </Text>
        <DateRangePicker from={custom.from} to={custom.to} onChange={(from, to) => setCustom({ from, to })} />
      </ScrollView>
    </Sheet>
  );
}

/** Saved views: a name for a set of filters, kept on this phone for the person signed in. */
function ViewsSheet({ visible, onClose, filters, example }: { visible: boolean; onClose: () => void; filters: ListFilters; example?: string }) {
  const userId = useAuthStore((s) => s.user?.id);
  const { lists, load, save, remove } = useSavedViewsStore();
  const views = lists[filters.listId] || [];
  const [name, setName] = useState('');
  const [justSaved, setJustSaved] = useState('');

  useEffect(() => {
    if (userId) load(userId);
  }, [userId]);
  useEffect(() => {
    if (visible) {
      setName(describeFilters(filters.fields, filters.state) || (filters.search ? `“${filters.search}”` : ''));
      setJustSaved('');
    }
  }, [visible]);

  const canSave = filters.narrowed;
  const isCurrent = (v: SavedView) =>
    JSON.stringify(normalizeFilters(filters.fields, v.filters)) === JSON.stringify(filters.state) && (v.search || '') === filters.search;

  return (
    <Sheet visible={visible} onClose={onClose} title="Saved views" subtitle={views.length ? `${views.length} saved on this phone` : undefined}>
      <ScrollView contentContainerStyle={styles.viewsPage} keyboardShouldPersistTaps="handled">
        {views.length === 0 ? (
          <View style={styles.viewsEmpty}>
            <View style={styles.viewsEmptyDisc}>
              <Ionicons name="bookmark-outline" size={22} color={colors.textMuted} />
            </View>
            <Text style={styles.viewsEmptyTitle}>No saved views yet</Text>
            <Text style={styles.viewsEmptyText}>
              Set the filters you use often, then save them here to get back to them in one tap{example ? `, for example “${example}”` : ''}.
            </Text>
          </View>
        ) : (
          <View style={styles.viewsList}>
            {views.map((v, i) => {
              const on = isCurrent(v);
              return (
                <View key={v.id} style={[styles.viewRow, i < views.length - 1 && styles.viewDivider]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${v.name}${on ? ', showing now' : ''}`}
                    accessibilityHint="Shows the list with these filters"
                    onPress={() => {
                      haptic('select');
                      filters.replace(v.filters, v.search);
                      onClose();
                    }}
                    style={({ pressed }) => [styles.viewMain, pressed && styles.viewPressed]}
                  >
                    <View style={[styles.viewDisc, on && styles.viewDiscOn]}>
                      <Ionicons name={on ? 'bookmark' : 'bookmark-outline'} size={16} color={on ? colors.textInverse : colors.textStrong} />
                    </View>
                    <View style={styles.viewText}>
                      <Text style={[styles.viewName, on && styles.viewNameOn]} numberOfLines={1}>
                        {v.name}
                      </Text>
                      {(() => {
                        const described =
                          describeFilters(filters.fields, normalizeFilters(filters.fields, v.filters)) || (v.search ? `Search “${v.search}”` : 'No filters');
                        return described === v.name ? null : (
                          <Text style={styles.viewMeta} numberOfLines={1}>
                            {described}
                          </Text>
                        );
                      })()}
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete saved view ${v.name}`}
                    onPress={() => remove(filters.listId, v.id)}
                    hitSlop={4}
                    style={({ pressed }) => [styles.viewDelete, pressed && styles.viewPressed]}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.textSecondary} />
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}

        <View style={styles.saveBox}>
          <Text style={styles.saveLabel}>Save what the list shows now</Text>
          {canSave ? (
            <>
              <TextInput
                accessibilityLabel="Name for this view"
                style={styles.saveInput}
                value={name}
                onChangeText={(t) => {
                  setName(t);
                  setJustSaved('');
                }}
                placeholder={example ? `For example: ${example}` : 'Name this view'}
                placeholderTextColor={colors.textMuted}
                selectionColor={colors.primary}
                cursorColor={colors.primary}
                maxLength={48}
                returnKeyType="done"
              />
              <AppButton
                title={justSaved ? 'Saved' : 'Save view'}
                icon={justSaved ? 'checkmark' : 'bookmark-outline'}
                variant="secondary"
                disabled={!name.trim()}
                onPress={() => {
                  haptic('success');
                  save(filters.listId, name, filters.state, filters.search);
                  setJustSaved(name.trim());
                }}
              />
              {!!justSaved && (
                <Text style={styles.savedNote} accessibilityLiveRegion="polite">
                  “{justSaved}” is saved on this phone.
                </Text>
              )}
            </>
          ) : (
            <Text style={styles.saveHint}>Set a filter or search first. There is nothing to save while the list shows everything.</Text>
          )}
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  wrap: { zIndex: 2 },
  flex: { flex: 1 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 48,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: 'transparent',
    ...shadows.card,
  },
  searchBarFocused: { borderColor: colors.primary },
  searchInput: { flex: 1, minWidth: 0, alignSelf: 'stretch', padding: 0, fontFamily: fonts.regular, fontSize: 16, color: colors.text },
  clearBtn: { width: 32, height: 32, borderRadius: radii.full, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  clearBtnPressed: { backgroundColor: colors.fillPressed },
  filterBtn: {
    width: 48,
    height: 48,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  filterBtnPressed: { backgroundColor: colors.fill },
  filterBtnOn: { backgroundColor: colors.primary },
  filterBtnOnPressed: { backgroundColor: colors.primaryPressed },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, ...numeric, color: colors.primaryText },

  suggest: {
    marginTop: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    paddingVertical: spacing.xs,
    ...shadows.floating,
  },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.lg },
  suggestRowPressed: { backgroundColor: colors.surfaceSubtle },
  suggestText: { ...typography.body, color: colors.text, flex: 1 },

  tabs: {
    flexDirection: 'row',
    gap: 2,
    padding: 3,
    marginTop: spacing.md,
    borderRadius: radii.full,
    backgroundColor: colors.fill,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full,
  },
  tabOn: { backgroundColor: colors.surface, ...shadows.card },
  tabPressed: { backgroundColor: colors.fillPressed },
  tabText: { ...typography.bodyMedium, fontFamily: fonts.semibold, color: colors.textStrong, flexShrink: 1 },
  tabTextOn: { color: colors.primaryText },
  tabCount: { ...typography.caption, ...numeric, color: colors.textSecondary },
  tabCountOn: { color: colors.primaryText },

  railScroll: { marginTop: spacing.md, marginHorizontal: -spacing.lg, flexGrow: 0 },
  rail: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
  railItem: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    ...shadows.card,
  },
  railItemOn: { backgroundColor: colors.primaryLight },
  railMain: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingLeft: spacing.md + 2, paddingRight: spacing.xs, maxWidth: 240 },
  railMainSolo: { paddingRight: spacing.md + 2 },
  railPressed: { backgroundColor: colors.fill },
  railPressedOn: { backgroundColor: colors.heat1 },
  railText: { ...typography.bodySmallMedium, color: colors.text, flexShrink: 1 },
  railTextOn: { fontFamily: fonts.semibold, color: colors.primaryText },
  railRemove: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  clearAll: { height: 40, justifyContent: 'center', paddingHorizontal: spacing.sm },
  clearAllText: { ...typography.bodySmallMedium, fontFamily: fonts.semibold, color: colors.primaryText },

  datePage: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  presetWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  dateHeading: { ...typography.h4, fontFamily: fonts.bold, color: colors.text, marginTop: spacing.xl, marginBottom: spacing.sm },

  viewsPage: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.lg },
  viewsEmpty: { alignItems: 'center', paddingVertical: spacing.lg, paddingHorizontal: spacing.lg },
  viewsEmptyDisc: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  viewsEmptyTitle: { ...typography.h4, color: colors.text },
  viewsEmptyText: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: 2, maxWidth: 320 },
  viewsList: { borderRadius: radii.lg, backgroundColor: colors.surfaceSubtle, overflow: 'hidden' },
  viewRow: { flexDirection: 'row', alignItems: 'center' },
  viewDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  viewMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingLeft: spacing.md, paddingRight: spacing.sm },
  viewPressed: { backgroundColor: colors.fill },
  viewDisc: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  viewDiscOn: { backgroundColor: colors.primary },
  viewText: { flex: 1, minWidth: 0 },
  viewName: { ...typography.bodyMedium, fontFamily: fonts.semibold, color: colors.text },
  viewNameOn: { color: colors.primaryText },
  viewMeta: { ...typography.bodySmall, ...numeric, color: colors.textSecondary },
  viewDelete: { width: 48, height: 60, alignItems: 'center', justifyContent: 'center' },
  saveBox: { gap: spacing.sm },
  saveLabel: { ...typography.label, color: colors.text },
  saveInput: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  saveHint: { ...typography.body, color: colors.textSecondary },
  savedNote: { ...typography.bodySmall, color: colors.successText },
});

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, FlatList, Pressable, TextInput, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Sheet } from './Sheet';
import { OptionChip } from './OptionChip';
import { AppButton } from './AppButton';
import { DateRangePicker } from './DateRangePicker';
import { DATE_PRESETS } from '../utils/dates';
import {
  FilterField,
  FilterState,
  SelectField,
  activeCount,
  allOptions,
  dateOf,
  dateText,
  emptyFilters,
  fieldSections,
  filterParams,
  listOf,
  textOf,
} from '../utils/filters';
import { colors, fonts, haptic, numeric, radii, spacing, typography } from '../theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  fields: FilterField[];
  /** The filters in force; the sheet edits a copy until Show is pressed */
  value: FilterState;
  onApply: (next: FilterState) => void;
  /** Counts the rows a draft would give, so the button can say so before it is pressed */
  count?: (params: Record<string, string>) => Promise<number>;
  /** ['entry', 'entries'] */
  noun: [string, string];
}

type Page = { kind: 'main' } | { kind: 'date'; key: string } | { kind: 'select'; key: string };

/** Lists longer than this get their own page, with a search box. */
const INLINE_LIMIT = 8;

/**
 * Every filter for a list, grouped as the web app's filter drawer groups them. Changes are a
 * draft: the list behind does not move until "Show" is pressed, and the button says how many
 * rows that will give while the choice is being made.
 */
export function FilterSheet({ visible, onClose, fields, value, onApply, count, noun }: Props) {
  const [draft, setDraft] = useState<FilterState>(value);
  const [page, setPage] = useState<Page>({ kind: 'main' });
  const [total, setTotal] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);
  const seq = useRef(0);

  // Each opening starts from the filters in force
  useEffect(() => {
    if (visible) {
      setDraft(value);
      setPage({ kind: 'main' });
    }
  }, [visible]);

  const paramsKey = JSON.stringify(filterParams(fields, draft));
  useEffect(() => {
    if (!visible || !count) return;
    const mine = ++seq.current;
    setCounting(true);
    const t = setTimeout(async () => {
      try {
        const n = await count(JSON.parse(paramsKey));
        if (mine === seq.current) setTotal(n);
      } catch {
        if (mine === seq.current) setTotal(null);
      } finally {
        if (mine === seq.current) setCounting(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [paramsKey, visible]);

  const set = (key: string, v: FilterState[string]) => setDraft((d) => ({ ...d, [key]: v }));
  const toggleIn = (key: string, option: string) => {
    const picked = listOf(draft, key);
    set(key, picked.includes(option) ? picked.filter((x) => x !== option) : [...picked, option]);
  };

  const n = activeCount(fields, draft);
  const sections = useMemo(() => fieldSections(fields), [fields]);
  const showLabel =
    total == null
      ? counting
        ? 'Counting…'
        : `Show ${noun[1]}`
      : total === 0
        ? `No ${noun[1]} match`
        : `Show ${total.toLocaleString('en-GB')} ${total === 1 ? noun[0] : noun[1]}`;

  const apply = () => {
    haptic('light');
    onApply(draft);
    onClose();
  };

  const footer = (
    <>
      <AppButton
        title="Clear all"
        variant="secondary"
        onPress={() => setDraft({ ...emptyFilters(fields), ...keepTabs(fields, draft) })}
        disabled={n === 0}
        style={styles.clearBtn}
      />
      <AppButton title={showLabel} onPress={apply} style={styles.applyBtn} accessibilityHint="Closes the filters and updates the list" />
    </>
  );

  // ---- Pages inside the sheet ----
  if (page.kind === 'date') {
    const v = dateOf(draft, page.key);
    return (
      <Sheet visible={visible} onClose={onClose} onBack={() => setPage({ kind: 'main' })} title="Custom dates" footer={footer} tall>
        <ScrollView contentContainerStyle={styles.page}>
          <DateRangePicker from={v.preset ? '' : v.from} to={v.preset ? '' : v.to} onChange={(from, to) => set(page.key, { preset: '', from, to })} />
        </ScrollView>
      </Sheet>
    );
  }
  if (page.kind === 'select') {
    const field = fields.find((f) => f.key === page.key) as SelectField;
    return (
      <Sheet visible={visible} onClose={onClose} onBack={() => setPage({ kind: 'main' })} title={field.label} footer={footer} tall>
        <LongList
          field={field}
          value={textOf(draft, field.key)}
          onPick={(v) => {
            set(field.key, v);
            setPage({ kind: 'main' });
          }}
        />
      </Sheet>
    );
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Filters"
      subtitle={n ? `${n} on` : undefined}
      footer={footer}
      tall
    >
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {sections.map((section) => {
          const flags = section.fields.filter((f) => f.type === 'flag');
          const others = section.fields.filter((f) => f.type !== 'flag');
          const solo = section.fields.length === 1;
          return (
            <View key={section.title} style={styles.section}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                {section.title}
              </Text>
              {solo && !!section.fields[0].help && <Text style={styles.help}>{section.fields[0].help}</Text>}

              {others.map((f) => (
                <View key={f.key} style={styles.field}>
                  {!solo && <Text style={styles.fieldLabel}>{f.label}</Text>}
                  {!solo && !!f.help && <Text style={styles.help}>{f.help}</Text>}
                  <FieldControl
                    field={f}
                    draft={draft}
                    set={set}
                    toggleIn={toggleIn}
                    openDate={() => setPage({ kind: 'date', key: f.key })}
                    openSelect={() => setPage({ kind: 'select', key: f.key })}
                  />
                </View>
              ))}

              {flags.length > 0 && (
                <View style={styles.chips}>
                  {flags.map((f) => (
                    <OptionChip
                      key={f.key}
                      label={f.label}
                      selected={textOf(draft, f.key) !== ''}
                      onPress={() => set(f.key, textOf(draft, f.key) ? '' : 'yes')}
                    />
                  ))}
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

/** Clearing everything in the sheet leaves the tabs above the list as they are. */
function keepTabs(fields: FilterField[], state: FilterState): FilterState {
  const out: FilterState = {};
  fields.forEach((f) => {
    if (f.type === 'choice' && f.place === 'tabs') out[f.key] = state[f.key];
  });
  return out;
}

function FieldControl({
  field,
  draft,
  set,
  toggleIn,
  openDate,
  openSelect,
}: {
  field: FilterField;
  draft: FilterState;
  set: (key: string, v: FilterState[string]) => void;
  toggleIn: (key: string, option: string) => void;
  openDate: () => void;
  openSelect: () => void;
}) {
  if (field.type === 'date') {
    const v = dateOf(draft, field.key);
    const custom = !v.preset && !!v.from;
    return (
      <View style={styles.chips}>
        <OptionChip kind="radio" label="Any date" selected={!v.preset && !v.from} onPress={() => set(field.key, { preset: '', from: '', to: '' })} />
        {DATE_PRESETS.map((p) => (
          <OptionChip
            key={p.value}
            kind="radio"
            label={p.label}
            selected={v.preset === p.value}
            onPress={() => set(field.key, v.preset === p.value ? { preset: '', from: '', to: '' } : { preset: p.value, from: '', to: '' })}
          />
        ))}
        <OptionChip kind="radio" icon="calendar-outline" label={custom ? dateText(v) : 'Choose dates…'} selected={custom} onPress={openDate} />
      </View>
    );
  }

  if (field.type === 'choice') {
    const current = textOf(draft, field.key);
    return (
      <View style={styles.chips}>
        <OptionChip kind="radio" label={field.anyLabel || 'Any'} selected={current === ''} onPress={() => set(field.key, '')} />
        {field.options.map((o) => (
          <OptionChip key={o.value} kind="radio" label={o.label} selected={current === o.value} onPress={() => set(field.key, current === o.value ? '' : o.value)} />
        ))}
      </View>
    );
  }

  if (field.type === 'multi') {
    const picked = listOf(draft, field.key);
    if (field.groups) {
      return (
        <View style={styles.groups}>
          {field.groups.map((g) => (
            <View key={g.label}>
              <Text style={styles.groupLabel}>{g.label}</Text>
              <View style={styles.chips}>
                {g.options.map((o) => (
                  <OptionChip key={o.value} label={o.label} selected={picked.includes(o.value)} onPress={() => toggleIn(field.key, o.value)} />
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    }
    return (
      <View style={styles.chips}>
        {(field.options || []).map((o) => (
          <OptionChip key={o.value} label={o.label} selected={picked.includes(o.value)} onPress={() => toggleIn(field.key, o.value)} />
        ))}
      </View>
    );
  }

  if (field.type === 'select') {
    const current = textOf(draft, field.key);
    if (field.options.length <= INLINE_LIMIT) {
      // A short list (an ordering) reads best as radio rows
      return (
        <View style={styles.radioList} accessibilityRole="radiogroup">
          {[{ value: '', label: field.anyLabel }, ...field.options].map((o, i, all) => {
            const on = current === o.value;
            return (
              <Pressable
                key={o.value || 'any'}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  haptic('select');
                  set(field.key, o.value);
                }}
                style={({ pressed }) => [styles.radioRow, i < all.length - 1 && styles.radioDivider, pressed && styles.radioPressed]}
              >
                <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
                <Text style={[styles.radioText, on && styles.radioTextOn]}>{o.label}</Text>
              </Pressable>
            );
          })}
        </View>
      );
    }
    const label = field.options.find((o) => o.value === current)?.label;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${field.label}: ${label || field.anyLabel}`}
        accessibilityHint="Opens the list"
        onPress={openSelect}
        style={({ pressed }) => [styles.pickRow, pressed && styles.radioPressed, !!current && styles.pickRowOn]}
      >
        <Ionicons name="business-outline" size={18} color={current ? colors.primaryText : colors.textStrong} />
        <Text style={[styles.pickText, !!current && styles.radioTextOn]} numberOfLines={2}>
          {label || field.anyLabel}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={colors.textStrong} />
      </Pressable>
    );
  }
  return null;
}

/** A long list (facilities) with a search box; choosing returns to the filters. */
function LongList({ field, value, onPick }: { field: SelectField; value: string; onPick: (v: string) => void }) {
  const [q, setQ] = useState('');
  const options = useMemo(() => {
    const t = q.trim().toLowerCase();
    const all = [{ value: '', label: field.anyLabel }, ...allOptions(field)];
    return t ? all.filter((o) => o.value && (o.label.toLowerCase().includes(t) || (o.keywords || '').toLowerCase().includes(t))) : all;
  }, [q, field]);

  return (
    <View style={styles.longWrap}>
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <TextInput
          accessibilityLabel={`Search ${field.label}`}
          style={styles.searchInput}
          placeholder="Type a name, code or district"
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          value={q}
          onChangeText={setQ}
          autoCorrect={false}
          returnKeyType="search"
        />
      </View>
      <FlatList
        data={options}
        keyExtractor={(o) => o.value || 'any'}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={16}
        ListEmptyComponent={
          <Text style={styles.empty}>{field.options.length === 0 ? 'Loading the list…' : `Nothing matches "${q.trim()}".`}</Text>
        }
        renderItem={({ item }) => {
          const on = item.value === value;
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => {
                haptic('select');
                onPick(item.value);
              }}
              style={({ pressed }) => [styles.longRow, on && styles.longRowOn, pressed && styles.radioPressed]}
            >
              <View style={styles.longText}>
                <Text style={[styles.radioText, on && styles.radioTextOn]}>{item.label}</Text>
                {!!(item as { keywords?: string }).keywords && <Text style={styles.longMeta}>{(item as { keywords?: string }).keywords}</Text>}
              </View>
              {on && <Ionicons name="checkmark" size={20} color={colors.primaryText} />}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  section: { paddingVertical: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider, gap: spacing.md },
  sectionTitle: { ...typography.h4, fontFamily: fonts.bold, color: colors.text },
  field: { gap: spacing.sm },
  fieldLabel: { ...typography.label, color: colors.textSecondary },
  help: { ...typography.bodySmall, color: colors.textMuted, marginTop: -spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  groups: { gap: spacing.md },
  groupLabel: { ...typography.caption, color: colors.textMuted, marginBottom: 6 },

  radioList: { borderRadius: radii.lg, backgroundColor: colors.surfaceSubtle, overflow: 'hidden' },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.lg },
  radioDivider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  radioPressed: { backgroundColor: colors.fill },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.inputBorder, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  radioText: { ...typography.body, color: colors.text, flex: 1 },
  radioTextOn: { fontFamily: fonts.semibold, color: colors.primaryText },

  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceSubtle,
  },
  pickRowOn: { backgroundColor: colors.primaryLight },
  pickText: { ...typography.body, color: colors.text, flex: 1 },

  clearBtn: { paddingHorizontal: spacing.lg },
  applyBtn: { flex: 1 },

  longWrap: { flex: 1 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 44,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.full,
    backgroundColor: colors.bg,
  },
  searchInput: { flex: 1, minWidth: 0, padding: 0, fontFamily: fonts.regular, fontSize: 16, color: colors.text },
  longRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.xl, paddingVertical: spacing.sm },
  longRowOn: { backgroundColor: colors.primaryLight },
  longText: { flex: 1, minWidth: 0 },
  longMeta: { ...typography.bodySmall, ...numeric, color: colors.textMuted },
  empty: { ...typography.body, color: colors.textMuted, paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl },
});

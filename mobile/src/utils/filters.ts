/**
 * Filters for list screens, described as data.
 *
 * A screen lists its filters as `FilterField`s; the sheet, the chips, the search suggestions,
 * the saved views and the request parameters are all worked out from that one description.
 * This is the mobile counterpart of the web app's FilterKit (web/static/js/filters.js) and
 * sends the same parameters to the same endpoints. A new list screen describes its filters
 * here rather than building its own.
 */
import { DATE_PRESETS, DatePreset, presetRange, rangeLabel } from './dates';

export interface FilterOption {
  value: string;
  label: string;
  /** Extra words the search box matches, e.g. "iud" for Copper-T */
  keywords?: string;
}

export interface OptionGroup {
  label: string;
  options: FilterOption[];
}

interface FieldBase {
  key: string;
  label: string;
  /** Shorter name used on a chip: "Method: Implant". Defaults to the label. */
  chip?: string;
  /** Fields that share a section are grouped under its heading in the sheet. */
  section?: string;
  help?: string;
  hidden?: boolean;
  /** Query parameter, when it differs from the key. */
  param?: string;
}

/** A visit-date range: one of the presets, or a custom from/to. */
export interface DateField extends FieldBase {
  type: 'date';
}
/** One of a few options, or none. `place: 'tabs'` shows it above the list instead of in the sheet. */
export interface ChoiceField extends FieldBase {
  type: 'choice';
  options: FilterOption[];
  anyLabel?: string;
  place?: 'tabs';
}
/** Any number of options; a row matches when it has any of them. */
export interface MultiField extends FieldBase {
  type: 'multi';
  options?: FilterOption[];
  groups?: OptionGroup[];
}
/** On or off. */
export interface FlagField extends FieldBase {
  type: 'flag';
  keywords?: string;
}
/** One option from a long list (facilities) or an ordering. Opens its own sheet. */
export interface SelectField extends FieldBase {
  type: 'select';
  options: FilterOption[];
  anyLabel: string;
  /** An ordering, not a filter: it is not counted on the Filters button. */
  isSort?: boolean;
}

export type FilterField = DateField | ChoiceField | MultiField | FlagField | SelectField;

export interface DateValue {
  preset: DatePreset | '';
  from: string;
  to: string;
}

export type FilterValue = string | string[] | DateValue;
export type FilterState = Record<string, FilterValue>;

export const NO_DATE: DateValue = { preset: '', from: '', to: '' };

function blank(field: FilterField): FilterValue {
  if (field.type === 'date') return NO_DATE;
  if (field.type === 'multi') return [];
  return '';
}

/** Every field at "no filter". */
export function emptyFilters(fields: FilterField[]): FilterState {
  const out: FilterState = {};
  fields.forEach((f) => {
    out[f.key] = blank(f);
  });
  return out;
}

/**
 * A stored or passed-in state made safe for the current fields: unknown keys are dropped,
 * missing ones are blank, and values of the wrong shape are ignored. Saved views outlive
 * app updates, so they are always read through this.
 */
export function normalizeFilters(fields: FilterField[], state: FilterState | undefined): FilterState {
  const out = emptyFilters(fields);
  if (!state) return out;
  fields.forEach((f) => {
    const v = state[f.key];
    if (v == null) return;
    if (f.type === 'date') {
      if (typeof v === 'object' && !Array.isArray(v)) out[f.key] = { preset: v.preset || '', from: v.from || '', to: v.to || '' };
    } else if (f.type === 'multi') {
      if (Array.isArray(v)) out[f.key] = v.filter((x) => typeof x === 'string');
    } else if (typeof v === 'string') {
      out[f.key] = v;
    }
  });
  return out;
}

export function dateOf(state: FilterState, key: string): DateValue {
  const v = state[key];
  return v && typeof v === 'object' && !Array.isArray(v) ? v : NO_DATE;
}
export function listOf(state: FilterState, key: string): string[] {
  const v = state[key];
  return Array.isArray(v) ? v : [];
}
export function textOf(state: FilterState, key: string): string {
  const v = state[key];
  return typeof v === 'string' ? v : '';
}

/** The dates a date filter covers now: a custom start with no end means that one day. */
export function dateRange(v: DateValue): [string, string] | null {
  if (v.preset) return presetRange(v.preset);
  if (v.from) return [v.from, v.to || v.from];
  return null;
}

export function isSet(field: FilterField, state: FilterState): boolean {
  if (field.hidden) return false;
  if (field.type === 'date') return dateRange(dateOf(state, field.key)) !== null;
  if (field.type === 'multi') return listOf(state, field.key).length > 0;
  return textOf(state, field.key) !== '';
}

/** How many filters are on. An ordering is not a filter, and the tabs above the list show themselves. */
export function activeCount(fields: FilterField[], state: FilterState): number {
  return fields.filter((f) => isSet(f, state) && !(f.type === 'select' && f.isSort) && !(f.type === 'choice' && f.place === 'tabs'))
    .length;
}

export function allOptions(field: FilterField): FilterOption[] {
  if (field.type === 'multi') return field.groups ? field.groups.flatMap((g) => g.options) : field.options || [];
  if (field.type === 'choice' || field.type === 'select') return field.options;
  return [];
}

function optionLabel(field: FilterField, value: string): string {
  return allOptions(field).find((o) => o.value === value)?.label || value;
}

/** Picked values in the order the options are listed, not the order they were tapped. */
function inOrder(field: FilterField, picked: string[]): string[] {
  const order = allOptions(field).map((o) => o.value);
  const rank = (v: string) => (order.indexOf(v) === -1 ? order.length : order.indexOf(v));
  return [...picked].sort((a, b) => rank(a) - rank(b));
}

/** Query parameters for the list, summary and stats endpoints. */
export function filterParams(fields: FilterField[], state: FilterState): Record<string, string> {
  const out: Record<string, string> = {};
  fields.forEach((f) => {
    if (!isSet(f, state)) return;
    const param = f.param || f.key;
    if (f.type === 'date') {
      const range = dateRange(dateOf(state, f.key));
      if (range) {
        out.date_from = range[0];
        out.date_to = range[1];
      }
    } else if (f.type === 'multi') {
      out[param] = inOrder(f, listOf(state, f.key)).join(',');
    } else if (f.type === 'flag') {
      out[param] = 'yes';
    } else {
      out[param] = textOf(state, f.key);
    }
  });
  return out;
}

export function dateText(v: DateValue): string {
  if (v.preset) return DATE_PRESETS.find((p) => p.value === v.preset)?.label || '';
  const range = dateRange(v);
  return range ? rangeLabel(range[0], range[1]) : '';
}

export interface FilterChip {
  key: string;
  /** What the chip says: "Sex: Female" */
  text: string;
  /** Read out by screen readers on the remove button */
  spoken: string;
}

/** One removable chip per filter that is on, in the order of the fields. */
export function filterChips(fields: FilterField[], state: FilterState): FilterChip[] {
  const chips: FilterChip[] = [];
  fields.forEach((f) => {
    if (!isSet(f, state)) return;
    if (f.type === 'choice' && f.place === 'tabs') return;
    const name = f.chip || f.label;
    let text = '';
    if (f.type === 'date') {
      text = dateText(dateOf(state, f.key));
    } else if (f.type === 'flag') {
      text = name;
    } else if (f.type === 'multi') {
      const picked = inOrder(f, listOf(state, f.key));
      text = picked.length > 2 ? `${name}: ${picked.length} selected` : `${name}: ${picked.map((v) => optionLabel(f, v)).join(', ')}`;
    } else {
      text = `${name}: ${optionLabel(f, textOf(state, f.key))}`;
    }
    chips.push({ key: f.key, text, spoken: `${f.label}, ${text.replace(`${name}: `, '')}` });
  });
  return chips;
}

/** A short description of a set of filters, offered as the name of a saved view. */
export function describeFilters(fields: FilterField[], state: FilterState): string {
  const words: string[] = [];
  fields.forEach((f) => {
    if (!isSet(f, state) || (f.type === 'select' && f.isSort)) return;
    if (f.type === 'date') words.push(dateText(dateOf(state, f.key)));
    else if (f.type === 'flag') words.push(f.chip || f.label);
    else if (f.type === 'multi') {
      const picked = inOrder(f, listOf(state, f.key));
      words.push(picked.length > 2 ? `${picked.length} ${(f.chip || f.label).toLowerCase()}s` : picked.map((v) => optionLabel(f, v)).join(', '));
    } else words.push(optionLabel(f, textOf(state, f.key)));
  });
  return words.join(' · ').slice(0, 48);
}

/** The state with one field put back to "no filter". */
export function clearField(fields: FilterField[], state: FilterState, key: string): FilterState {
  const field = fields.find((f) => f.key === key);
  return field ? { ...state, [key]: blank(field) } : state;
}

export interface FilterSuggestion {
  id: string;
  /** "Sex: Female" */
  text: string;
  apply: (state: FilterState) => FilterState;
}

/**
 * Filters that match what is being typed in the search box, so "fem" offers "Sex: Female"
 * and "last" offers the date presets. A word matches from its start; filters already on are
 * left out.
 */
export function suggestFilters(fields: FilterField[], state: FilterState, query: string, limit = 4): FilterSuggestion[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const hit = (...texts: Array<string | undefined>) =>
    texts.some((t) => !!t && (t.toLowerCase().startsWith(q) || t.toLowerCase().split(/[\s,()/-]+/).some((w) => w.startsWith(q))));
  const out: FilterSuggestion[] = [];

  fields.forEach((f) => {
    if (f.hidden) return;
    const name = f.chip || f.label;
    if (f.type === 'date') {
      const current = dateOf(state, f.key);
      DATE_PRESETS.forEach((p) => {
        if (current.preset !== p.value && hit(p.label)) {
          out.push({ id: `${f.key}:${p.value}`, text: p.label, apply: (s) => ({ ...s, [f.key]: { preset: p.value, from: '', to: '' } }) });
        }
      });
    } else if (f.type === 'flag') {
      if (!isSet(f, state) && hit(f.label, f.keywords)) {
        out.push({ id: f.key, text: name, apply: (s) => ({ ...s, [f.key]: 'yes' }) });
      }
    } else if (f.type === 'multi') {
      const picked = listOf(state, f.key);
      allOptions(f).forEach((o) => {
        if (!picked.includes(o.value) && hit(o.label, o.keywords)) {
          out.push({ id: `${f.key}:${o.value}`, text: `${name}: ${o.label}`, apply: (s) => ({ ...s, [f.key]: [...listOf(s, f.key), o.value] }) });
        }
      });
    } else if (!(f.type === 'select' && f.isSort)) {
      // Long lists (facilities) would crowd out everything else: they are chosen in the sheet
      if (f.options.length > 12) return;
      f.options.forEach((o) => {
        if (textOf(state, f.key) !== o.value && hit(o.label, o.keywords)) {
          out.push({ id: `${f.key}:${o.value}`, text: `${name}: ${o.label}`, apply: (s) => ({ ...s, [f.key]: o.value }) });
        }
      });
    }
  });
  return out.slice(0, limit);
}

/** Fields grouped as the sheet shows them: a section's fields together, the rest on their own. */
export function fieldSections(fields: FilterField[]): Array<{ title: string; fields: FilterField[] }> {
  const out: Array<{ title: string; fields: FilterField[] }> = [];
  fields.forEach((f) => {
    if (f.hidden || (f.type === 'choice' && f.place === 'tabs')) return;
    const title = f.section || f.label;
    const open = f.section ? out.find((s) => s.title === title) : undefined;
    if (open) open.fields.push(f);
    else out.push({ title, fields: [f] });
  });
  return out;
}

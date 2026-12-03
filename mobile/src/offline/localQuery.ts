import type { FPRegistration } from '../types';
import { allEntries } from './cache';
import { localCreateAsEntry, useOutbox, withLocalEdit } from './outbox';
import { offlineUser } from './session';

/**
 * The server's list filters (internal/repository/registration_repo.go applyFilter), applied to
 * this phone's copies, so Submissions, Home and the counts still answer while offline.
 */

type Params = Record<string, string | number | undefined>;

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const csv = (v: unknown) =>
  str(v)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
const yesNo = (v: unknown): boolean | undefined => {
  const s = str(v).toLowerCase();
  if (s === 'yes' || s === 'true' || s === '1') return true;
  if (s === 'no' || s === 'false' || s === '0') return false;
  return undefined;
};

const METHOD_TESTS: Record<string, (r: FPRegistration) => boolean> = {
  COC: (r) => (r.pills_coc_cycles || 0) > 0,
  POP: (r) => (r.pills_pop_cycles || 0) > 0,
  ECP: (r) => (r.pills_ecp_pieces || 0) > 0,
  MC: (r) => (r.condoms_male_units || 0) > 0,
  FC: (r) => (r.condoms_female_units || 0) > 0,
  DMPA_IM: (r) => (r.injectable_dmpa_im_doses || 0) > 0,
  DMPA_SC: (r) => (r.injectable_dmpa_sc_pa_doses || 0) > 0 || (r.injectable_dmpa_sc_si_doses || 0) > 0,
  IMP3: (r) => !!r.implant_3_years,
  IMP5: (r) => !!r.implant_5_years,
  IUD_CU: (r) => !!r.iud_copper_t,
  IUD_H3: (r) => !!r.iud_hormonal_3_years,
  IUD_H5: (r) => !!r.iud_hormonal_5_years,
  TL: (r) => !!r.tubal_ligation,
  VAS: (r) => !!r.vasectomy,
  SDM: (r) => !!r.fam_standard_days,
  LAM: (r) => !!r.fam_lam,
  TDM: (r) => !!r.fam_two_day,
};

const named = (r: FPRegistration) => !!(r.surname?.trim() || r.given_name?.trim());
const counseled = (r: FPRegistration) =>
  !!(r.counseling_individual || r.counseling_as_couple || r.counseling_om || r.counseling_se || r.counseling_wd || r.counseling_ms);
const referred = (r: FPRegistration) => !!(r.referral_number?.trim() || r.referral_reason?.trim());

/** Whether an entry passes the list endpoint's filters. `ignoreType` drops visit_type, as the counts do. */
export function matchesParams(r: FPRegistration, params: Params, ignoreType = false): boolean {
  const p = params;
  if (p.facility_id && r.facility_id !== p.facility_id) return false;
  if (p.visit_date && r.visit_date !== p.visit_date) return false;
  if (p.date_from && r.visit_date < str(p.date_from)) return false;
  if (p.date_to && r.visit_date > str(p.date_to)) return false;
  if (p.sex && r.sex !== str(p.sex).toUpperCase()) return false;
  if (!ignoreType) {
    if (p.visit_type === 'new' && !r.is_new_user) return false;
    if (p.visit_type === 'revisit' && r.is_new_user) return false;
  }
  if (p.visitor === 'only' && !r.is_visitor) return false;
  if (p.visitor === 'exclude' && r.is_visitor) return false;
  const groups = csv(p.age_group).map((g) => g.replace('–', '-'));
  if (groups.length && !groups.includes(r.age_group || '')) return false;
  const n = yesNo(p.named);
  if (n !== undefined && named(r) !== n) return false;
  const methods = csv(p.method).map((m) => m.toUpperCase()).filter((m) => METHOD_TESTS[m]);
  if (methods.length && !methods.some((m) => METHOD_TESTS[m](r))) return false;
  const hts = csv(p.hts).map((c) => c.toUpperCase());
  if (hts.length) {
    const code = (r.hts_code || '').toUpperCase();
    if (!(hts.includes(code) || (hts.includes('NONE') && !code))) return false;
  }
  const c = yesNo(p.counseled);
  if (c !== undefined && counseled(r) !== c) return false;
  const sw = yesNo(p.switching);
  if (sw !== undefined && !!r.is_switching !== sw) return false;
  const se = yesNo(p.side_effects);
  if (se !== undefined && !!r.side_effects?.trim() !== se) return false;
  const rf = yesNo(p.referred);
  if (rf !== undefined && referred(r) !== rf) return false;
  if (p.created_by === 'me' && r.created_by !== offlineUser()?.id) return false;
  const q = str(p.search).trim().toLowerCase();
  if (q) {
    const hay = [
      r.surname,
      r.given_name,
      r.client_number,
      r.nin,
      r.phone_number,
      `${r.surname || ''} ${r.given_name || ''}`,
      `${r.given_name || ''} ${r.surname || ''}`,
    ]
      .filter(Boolean)
      .map((s) => String(s).toLowerCase());
    if (!hay.some((s) => s.includes(q))) return false;
  }
  return true;
}

const AGE_ORDER: Record<string, number> = { '<15': 0, '15-19': 1, '20-24': 2, '25-49': 3, '50+': 4 };
const ageRank = (r: FPRegistration) => AGE_ORDER[r.age_group || ''] ?? 5;
/** Entries not sent yet have no serial number; they sort as the newest of their day. */
const serialRank = (r: FPRegistration) => (r._local?.kind === 'create' ? Number.MAX_SAFE_INTEGER : r.serial_number || 0);
const cmp = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);

export function sortEntries(list: FPRegistration[], sort?: string): FPRegistration[] {
  const out = [...list];
  switch (sort) {
    case 'visit_asc':
      return out.sort((a, b) => cmp(a.visit_date, b.visit_date) || cmp(serialRank(a), serialRank(b)));
    case 'name_asc':
      return out.sort(
        (a, b) =>
          cmp(named(a) ? 0 : 1, named(b) ? 0 : 1) ||
          cmp((a.surname || '').toLowerCase(), (b.surname || '').toLowerCase()) ||
          cmp((a.given_name || '').toLowerCase(), (b.given_name || '').toLowerCase()) ||
          cmp(b.visit_date, a.visit_date),
      );
    case 'age_asc':
      return out.sort((a, b) => cmp(ageRank(a), ageRank(b)) || cmp(b.visit_date, a.visit_date));
    case 'age_desc':
      return out.sort((a, b) => cmp(ageRank(b), ageRank(a)) || cmp(b.visit_date, a.visit_date));
    case 'recent':
      return out.sort((a, b) => cmp(b.created_at || '', a.created_at || ''));
    default:
      return out.sort((a, b) => cmp(b.visit_date, a.visit_date) || cmp(serialRank(b), serialRank(a)));
  }
}

export interface Summary {
  total: number;
  new_users: number;
  revisits: number;
  visitors: number;
}

export function summarize(list: FPRegistration[]): Summary {
  return {
    total: list.length,
    new_users: list.filter((r) => r.is_new_user).length,
    revisits: list.filter((r) => !r.is_new_user).length,
    visitors: list.filter((r) => r.is_visitor).length,
  };
}

/** New entries waiting on this phone, drawn as entries, oldest first. */
export function pendingCreates(): FPRegistration[] {
  const user = offlineUser();
  return useOutbox
    .getState()
    .items.filter((i) => i.kind === 'create')
    .map((i) => localCreateAsEntry(i, user));
}

/** A server entry with any unsent edit from this phone laid over it. */
export function overlayEdit(reg: FPRegistration): FPRegistration {
  const item = useOutbox.getState().items.find((i) => i.kind === 'update' && i.registrationId === reg.id);
  return item ? withLocalEdit(reg, item) : reg;
}

/**
 * Everything this phone knows: its copies of server entries with unsent edits laid over them,
 * plus new entries not sent yet (on top). Edits to entries no longer copied show from the
 * snapshot taken when the edit was made.
 */
export function everythingOnPhone(): FPRegistration[] {
  const copies = allEntries();
  const ids = new Set(copies.map((r) => r.id));
  const orphanEdits = useOutbox
    .getState()
    .items.filter((i) => i.kind === 'update' && i.snapshot && i.registrationId && !ids.has(i.registrationId))
    .map((i) => withLocalEdit(i.snapshot!, i));
  return [...pendingCreates(), ...copies.map(overlayEdit), ...orphanEdits];
}

/** The list endpoint, answered from this phone. */
export function localList(params: Params): { items: FPRegistration[]; total: number } {
  const page = Math.max(1, Number(params.page) || 1);
  const perPage = Math.max(1, Number(params.per_page) || 25);
  const all = everythingOnPhone().filter((r) => matchesParams(r, params));
  const local = all.filter((r) => r._local?.kind === 'create');
  const rest = sortEntries(
    all.filter((r) => r._local?.kind !== 'create'),
    str(params.sort),
  );
  const ordered = [...sortEntries(local, str(params.sort)), ...rest];
  return { items: ordered.slice((page - 1) * perPage, page * perPage), total: ordered.length };
}

/** The summary endpoint, answered from this phone. */
export function localSummary(params: Params): Summary {
  return summarize(everythingOnPhone().filter((r) => matchesParams(r, params, true)));
}

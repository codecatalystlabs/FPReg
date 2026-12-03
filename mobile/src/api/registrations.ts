import api from './client';
import type {
  ApiResponse,
  FPRegistration,
  PaginationMeta,
  RegistrationInput,
} from '../types';
import { cacheReady, entrySavedAt, getEntry, getResponse, putEntries, putResponse, removeEntry, requestKey } from '../offline/cache';
import { isOfflineFailure, offlineError } from '../offline/errors';
import { isOnline } from '../offline/network';
import { getItem, outboxReady, useOutbox } from '../offline/outbox';
import {
  everythingOnPhone,
  localList,
  localSummary,
  matchesParams,
  overlayEdit,
  pendingCreates,
  summarize,
} from '../offline/localQuery';
import { localCreateAsEntry } from '../offline/outbox';
import { offlineUser } from '../offline/session';

export interface RegistrationListParams {
  page?: number;
  per_page?: number;
  search?: string;
  visit_date?: string;
  date_from?: string;
  date_to?: string;
  sex?: string;
  /** Any other filter the list endpoint accepts (visit_type, age_group, method, sort, …), as built by utils/filters */
  [param: string]: string | number | undefined;
}

/** A filtered set of entries counted by client type (GET /registrations/summary). */
export interface RegistrationSummary {
  total: number;
  new_users: number;
  revisits: number;
  visitors: number;
}

/** Entries counted per visit date (GET /registrations/stats?parts=by_date). */
export interface RegistrationDayCount {
  date: string;
  total: number;
  new_users: number;
  revisits: number;
}

/**
 * Where a list came from. server: the server answered (entries waiting on this phone are
 * added on top). device: the server could not be reached, so the list is what this phone
 * has kept, and may be missing entries recorded elsewhere.
 */
export type ListSource = 'server' | 'device';

/** Plain requests, no offline handling. The sync engine (offline/sync.ts) sends with these. */
export const registrationsRemote = {
  async create(
    input: RegistrationInput,
    opts: { facilityId?: string; clientRef?: string; timeout?: number } = {},
  ): Promise<FPRegistration> {
    const params = opts.facilityId ? { facility_id: opts.facilityId } : undefined;
    const body = opts.clientRef ? { ...input, client_ref: opts.clientRef } : input;
    const { data } = await api.post<ApiResponse<FPRegistration>>('/registrations', body, {
      params,
      timeout: opts.timeout,
    });
    return data.data!;
  },

  async update(
    id: string,
    input: RegistrationInput,
    opts: { baseVersion?: number; timeout?: number } = {},
  ): Promise<FPRegistration> {
    const body = opts.baseVersion != null ? { ...input, base_version: opts.baseVersion } : input;
    const { data } = await api.put<ApiResponse<FPRegistration>>(`/registrations/${id}`, body, { timeout: opts.timeout });
    return data.data!;
  },

  async list(params: RegistrationListParams): Promise<{ items: FPRegistration[]; meta: PaginationMeta }> {
    const { data } = await api.get<ApiResponse<FPRegistration[]>>('/registrations', { params });
    return {
      items: data.data || [],
      meta: data.meta || { page: 1, per_page: 25, total: 0, total_pages: 0 },
    };
  },
};

async function offlineReady() {
  await Promise.all([cacheReady(), outboxReady()]);
}

/** New entries waiting on this phone that belong in this list. */
function waitingFor(params: RegistrationListParams, ignoreType = false): FPRegistration[] {
  return pendingCreates().filter((r) => matchesParams(r, params, ignoreType));
}

export const registrationsApi = {
  /**
   * One page of entries. Online: the server's page, with this phone's unsent edits laid over
   * it and its unsent new entries on top of page 1 (and counted in the total). Offline: the
   * same filters applied to what this phone has kept.
   */
  async list(params: RegistrationListParams = {}): Promise<{
    items: FPRegistration[];
    meta: PaginationMeta;
    source: ListSource;
  }> {
    await offlineReady();
    const perPage = Number(params.per_page) || 25;
    const page = Number(params.page) || 1;
    // Once the server is known to be out of reach, answer from the phone at once instead of waiting out a timeout
    if (isOnline()) {
      try {
        const res = await registrationsRemote.list(params);
        putEntries(res.items);
        // An entry whose first send reached the server though its answer was lost is listed once, as the server has it
        const stored = new Set(res.items.map((r) => r.client_ref).filter(Boolean));
        const waiting = waitingFor(params).filter((w) => !stored.has(w.id));
        const items = res.items.map(overlayEdit);
        return {
          items: page === 1 ? [...waiting, ...items] : items,
          meta: { ...res.meta, total: res.meta.total + waiting.length },
          source: 'server',
        };
      } catch (e) {
        if (!isOfflineFailure(e)) throw e;
      }
    }
    {
      const { items, total } = localList({ ...params, page, per_page: perPage });
      return {
        items,
        meta: { page, per_page: perPage, total, total_pages: Math.max(1, Math.ceil(total / perPage)) },
        source: 'device',
      };
    }
  },

  /**
   * Counts for the same filters as `list`. The server leaves the client type out of the count,
   * so one call gives the totals for All, New and Revisit. Entries waiting on this phone are counted in.
   */
  async summary(params: RegistrationListParams = {}): Promise<RegistrationSummary> {
    await offlineReady();
    if (isOnline()) {
      try {
        const { data } = await api.get<ApiResponse<RegistrationSummary>>('/registrations/summary', { params });
        const s = data.data || { total: 0, new_users: 0, revisits: 0, visitors: 0 };
        const w = summarize(waitingFor(params, true));
        return { total: s.total + w.total, new_users: s.new_users + w.new_users, revisits: s.revisits + w.revisits, visitors: s.visitors + w.visitors };
      } catch (e) {
        if (!isOfflineFailure(e)) throw e;
      }
    }
    return localSummary(params);
  },

  /**
   * Totals and a count per visit date for the filters given: what the Profile calendar draws.
   * Offline, the answer kept from last time is used if there is one, otherwise what this phone
   * has; either way entries waiting on this phone are counted in.
   */
  async activity(params: RegistrationListParams = {}): Promise<{ summary: RegistrationSummary; days: RegistrationDayCount[] }> {
    await offlineReady();
    const key = requestKey('/registrations/stats#activity', params);
    let base: { summary: RegistrationSummary; days: RegistrationDayCount[] };
    let fromPhone = false;
    try {
      if (!isOnline()) throw offlineError();
      const { data } = await api.get<ApiResponse<{ summary?: RegistrationSummary; by_date?: RegistrationDayCount[] }>>(
        '/registrations/stats',
        { params: { ...params, parts: 'summary,by_date' } },
      );
      base = {
        summary: data.data?.summary || { total: 0, new_users: 0, revisits: 0, visitors: 0 },
        days: (data.data?.by_date || []).map((d) => ({ ...d, date: String(d.date).slice(0, 10) })),
      };
      putResponse(key, base);
    } catch (e) {
      if (!isOfflineFailure(e)) throw e;
      const kept = getResponse<typeof base>(key);
      if (kept) {
        base = kept.data;
      } else {
        // Nothing kept for this month: count what the phone has (unsent entries included)
        fromPhone = true;
        const list = everythingOnPhone().filter((r) => matchesParams(r, params, true));
        base = { summary: summarize(list), days: countByDay(list) };
      }
    }
    if (fromPhone) return base;
    const waiting = waitingFor(params, true);
    if (waiting.length === 0) return base;
    const w = summarize(waiting);
    const days = new Map(base.days.map((d) => [d.date, { ...d }]));
    countByDay(waiting).forEach((d) => {
      const cur = days.get(d.date) ?? { date: d.date, total: 0, new_users: 0, revisits: 0 };
      days.set(d.date, { date: d.date, total: cur.total + d.total, new_users: cur.new_users + d.new_users, revisits: cur.revisits + d.revisits });
    });
    return {
      summary: {
        total: base.summary.total + w.total,
        new_users: base.summary.new_users + w.new_users,
        revisits: base.summary.revisits + w.revisits,
        visitors: base.summary.visitors + w.visitors,
      },
      days: Array.from(days.values()).sort((a, b) => (a.date < b.date ? -1 : 1)),
    };
  },

  /**
   * One entry. A new entry waiting on this phone is answered from the phone; one that has
   * been sent since is followed to its server id. Offline, the copy kept on this phone is
   * returned with `_cachedAt` set. Unsent edits are laid over it either way.
   */
  async getById(id: string): Promise<FPRegistration> {
    await offlineReady();
    const waiting = getItem(id);
    if (waiting?.kind === 'create') return localCreateAsEntry(waiting, offlineUser());
    const serverId = useOutbox.getState().sent[id] ?? id;
    try {
      if (!isOnline()) throw offlineError();
      const { data } = await api.get<ApiResponse<FPRegistration>>(`/registrations/${serverId}`);
      const reg = data.data!;
      putEntries([reg]);
      return overlayEdit(reg);
    } catch (e) {
      if (!isOfflineFailure(e)) throw e;
      const kept = getEntry(serverId);
      if (kept) return { ...overlayEdit(kept), _cachedAt: entrySavedAt(serverId) };
      const edit = useOutbox.getState().items.find((i) => i.kind === 'update' && i.registrationId === serverId);
      if (edit?.snapshot) return { ...overlayEdit(edit.snapshot), _cachedAt: edit.changedAt };
      throw e;
    }
  },

  /** Deleting needs the server; there is no offline delete. */
  async remove(id: string): Promise<void> {
    await api.delete(`/registrations/${id}`);
    removeEntry(id);
  },
};

function countByDay(list: FPRegistration[]): RegistrationDayCount[] {
  const days = new Map<string, RegistrationDayCount>();
  list.forEach((r) => {
    const d = days.get(r.visit_date) ?? { date: r.visit_date, total: 0, new_users: 0, revisits: 0 };
    d.total += 1;
    if (r.is_new_user) d.new_users += 1;
    else d.revisits += 1;
    days.set(r.visit_date, d);
  });
  return Array.from(days.values()).sort((a, b) => (a.date < b.date ? -1 : 1));
}

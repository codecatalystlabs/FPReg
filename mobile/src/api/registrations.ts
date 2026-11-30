import api from './client';
import type {
  ApiResponse,
  FPRegistration,
  PaginationMeta,
  RegistrationInput,
} from '../types';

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

export const registrationsApi = {
  async list(params: RegistrationListParams = {}): Promise<{
    items: FPRegistration[];
    meta: PaginationMeta;
  }> {
    const { data } = await api.get<ApiResponse<FPRegistration[]>>('/registrations', { params });
    return {
      items: data.data || [],
      meta: data.meta || { page: 1, per_page: 25, total: 0, total_pages: 0 },
    };
  },

  /**
   * Counts for the same filters as `list`. The server leaves the client type out of the count,
   * so one call gives the totals for All, New and Revisit.
   */
  async summary(params: RegistrationListParams = {}): Promise<RegistrationSummary> {
    const { data } = await api.get<ApiResponse<RegistrationSummary>>('/registrations/summary', { params });
    return data.data || { total: 0, new_users: 0, revisits: 0, visitors: 0 };
  },

  /** Totals and a count per visit date for the filters given: what the Profile calendar draws. */
  async activity(params: RegistrationListParams = {}): Promise<{ summary: RegistrationSummary; days: RegistrationDayCount[] }> {
    const { data } = await api.get<ApiResponse<{ summary?: RegistrationSummary; by_date?: RegistrationDayCount[] }>>(
      '/registrations/stats',
      { params: { ...params, parts: 'summary,by_date' } },
    );
    return {
      summary: data.data?.summary || { total: 0, new_users: 0, revisits: 0, visitors: 0 },
      days: (data.data?.by_date || []).map((d) => ({ ...d, date: String(d.date).slice(0, 10) })),
    };
  },

  async getById(id: string): Promise<FPRegistration> {
    const { data } = await api.get<ApiResponse<FPRegistration>>(`/registrations/${id}`);
    return data.data!;
  },

  async create(input: RegistrationInput, opts?: { facilityId?: string }): Promise<FPRegistration> {
    const params =
      opts?.facilityId != null && opts.facilityId !== ''
        ? { facility_id: opts.facilityId }
        : undefined;
    const { data } = await api.post<ApiResponse<FPRegistration>>('/registrations', input, { params });
    return data.data!;
  },

  async update(id: string, input: RegistrationInput): Promise<FPRegistration> {
    const { data } = await api.put<ApiResponse<FPRegistration>>(`/registrations/${id}`, input);
    return data.data!;
  },

  async remove(id: string): Promise<void> {
    await api.delete(`/registrations/${id}`);
  },
};

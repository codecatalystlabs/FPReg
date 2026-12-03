export type Role = 'superadmin' | 'facility_admin' | 'facility_user' | 'reviewer' | 'district_biostatistician';

export interface Facility {
  id: string;
  uid?: string;
  name: string;
  code: string;
  level: string;
  subcounty: string;
  hsd: string;
  district: string;
  client_code_prefix: string;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  facility_id?: string;
  facility?: Facility;
  /** Set for district_biostatistician (no facility_id). */
  district?: string;
  is_active: boolean;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  expires_at: number;
}

export interface LoginResponse {
  tokens: TokenPair;
  user: User;
}

export interface OptionSetItem {
  id: string;
  category: string;
  code: string;
  label: string;
  description?: string;
  sort_order: number;
  is_active: boolean;
}

export type OptionSetsGrouped = Record<string, OptionSetItem[]>;

export interface FPRegistration {
  id: string;
  facility_id: string;
  facility?: Facility;
  created_by: string;
  creator?: User;
  visit_date: string;
  serial_number: number;
  client_number?: string;
  is_visitor: boolean;
  nin?: string;
  surname: string;
  given_name: string;
  phone_number?: string;
  village?: string;
  parish?: string;
  subcounty?: string;
  district?: string;
  sex: 'M' | 'F';
  /** HMIS age group ("<15", "15-19", "20-24", "25-49", "50+"). Always set by the server. */
  age_group?: string;
  /** Exact age in years; 0 when the entry was recorded with an age group only (web form). */
  age: number;
  is_new_user: boolean;
  is_revisit: boolean;
  previous_method?: string;
  hts_code?: string;
  counseling_individual: boolean;
  counseling_as_couple: boolean;
  counseling_om: boolean;
  counseling_se: boolean;
  counseling_wd: boolean;
  counseling_ms: boolean;
  is_switching: boolean;
  switching_reason?: string;
  pills_coc_cycles: number;
  pills_pop_cycles: number;
  pills_ecp_pieces: number;
  condoms_male_units: number;
  condoms_female_units: number;
  injectable_dmpa_im_doses: number;
  injectable_dmpa_sc_pa_doses: number;
  injectable_dmpa_sc_si_doses: number;
  implant_3_years: boolean;
  implant_5_years: boolean;
  iud_copper_t: boolean;
  iud_hormonal_3_years: boolean;
  iud_hormonal_5_years: boolean;
  tubal_ligation: boolean;
  vasectomy: boolean;
  fam_standard_days: boolean;
  fam_lam: boolean;
  fam_two_day: boolean;
  postpartum_fp_timing?: string;
  post_abortion_fp_timing?: string;
  implant_removal_reason?: string;
  implant_removal_timing?: string;
  iud_removal_reason?: string;
  iud_removal_timing?: string;
  side_effects?: string;
  cervical_screening_method?: string;
  cervical_cancer_status?: string;
  cervical_cancer_treatment?: string;
  breast_cancer_screening?: string;
  screened_for_sti?: boolean;
  referral_number?: string;
  referral_reason?: string;
  remarks?: string;
  created_at: string;
  updated_at: string;
  /** Goes up by one on every change. An edit sends the version it started from (base_version). */
  version?: number;
  /** The id this phone gave the entry when it saved it (see offline/outbox). */
  client_ref?: string;
  /** On the answer to a create: the server already had this client_ref and returned the stored entry. */
  replayed?: boolean;
  /** Set when the entry, or changes to it, are on this phone and not on the server yet. */
  _local?: LocalMark;
  /** Set when the entry was read from this phone's copy because the server could not be reached. */
  _cachedAt?: string;
}

/**
 * Where an entry waiting on this phone stands.
 * pending: will be sent (again) when the server can be reached.
 * rejected: the server refused it (a field it did not accept, or no permission); needs an edit.
 * conflict: an edit, and someone else changed the same fields meanwhile; needs a choice.
 * gone: an edit to an entry that has since been deleted on the server.
 */
export type OutboxStatus = 'pending' | 'rejected' | 'conflict' | 'gone';

export interface LocalMark {
  /** create: recorded on this phone, not sent yet. update: changes made on this phone, not sent yet. */
  kind: 'create' | 'update';
  status: OutboxStatus;
  outboxId: string;
}

export interface RegistrationInput {
  visit_date: string;
  is_visitor: boolean;
  nin: string;
  surname: string;
  given_name: string;
  phone_number: string;
  village: string;
  parish: string;
  subcounty: string;
  district: string;
  sex: string;
  /** One of AGE_GROUPS. The forms record the group; `age` is sent as 0. */
  age_group: string;
  age: number;
  is_new_user: boolean;
  is_revisit: boolean;
  previous_method: string;
  hts_code: string;
  counseling_individual: boolean;
  counseling_as_couple: boolean;
  counseling_om: boolean;
  counseling_se: boolean;
  counseling_wd: boolean;
  counseling_ms: boolean;
  is_switching: boolean;
  switching_reason: string;
  pills_coc_cycles: number;
  pills_pop_cycles: number;
  pills_ecp_pieces: number;
  condoms_male_units: number;
  condoms_female_units: number;
  injectable_dmpa_im_doses: number;
  injectable_dmpa_sc_pa_doses: number;
  injectable_dmpa_sc_si_doses: number;
  implant_3_years: boolean;
  implant_5_years: boolean;
  iud_copper_t: boolean;
  iud_hormonal_3_years: boolean;
  iud_hormonal_5_years: boolean;
  tubal_ligation: boolean;
  vasectomy: boolean;
  fam_standard_days: boolean;
  fam_lam: boolean;
  fam_two_day: boolean;
  postpartum_fp_timing: string;
  post_abortion_fp_timing: string;
  implant_removal_reason: string;
  implant_removal_timing: string;
  iud_removal_reason: string;
  iud_removal_timing: string;
  side_effects: string;
  cervical_screening_method: string;
  cervical_cancer_status: string;
  cervical_cancer_treatment: string;
  breast_cancer_screening: string;
  screened_for_sti: boolean | null;
  referral_number: string;
  referral_reason: string;
  remarks: string;
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
  meta?: PaginationMeta;
}

export interface PaginationMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface ApiError {
  success: false;
  message: string;
  errors?: Array<{ field?: string; message: string }>;
}

/** Report reminders (GET /reminders): which monthly reports a district still has to send to DHIS2. */
export type ReminderReportState = 'no_data' | 'submitted' | 'upcoming' | 'due_soon' | 'due_today' | 'overdue';

/** A person's own reminder schedule. There is no system-wide one. */
export interface ReminderPreference {
  enabled: boolean;
  /** Day of the month, after the reporting month, by which the report is due (1–28). */
  due_day: number;
  /** Days before the due date that reminders start. */
  lead_days: number;
  /** Days between reminders once they have started (1, 2, 3 or 7). */
  repeat_days: number;
}

export interface ReminderFacility {
  id: string;
  name: string;
  code: string;
  entries: number;
  state: 'pending' | 'failed' | 'submitted';
  /** Set when the facility cannot be sent until an administrator gives it a DHIS2 org unit. */
  blocker?: 'no_org_unit';
  submitted_at?: string;
  last_failed_at?: string;
}

export interface ReminderReport {
  /** YYYYMM */
  period: string;
  /** "October 2026" */
  label: string;
  due_date: string;
  reminders_start: string;
  state: ReminderReportState;
  /** Negative once the due date has passed. */
  days_to_due: number;
  facilities_total: number;
  submitted_count: number;
  pending_count: number;
  facilities: ReminderFacility[];
}

export interface ReminderState {
  preference: ReminderPreference;
  today: string;
  district: string;
  /** The server says to remind the person now. */
  alert: boolean;
  /** Facility reports outstanding across `reports`. */
  pending_count: number;
  next_reminder_on?: string;
  /** Current reporting month first, then earlier months that still have unsent reports. */
  reports: ReminderReport[];
}

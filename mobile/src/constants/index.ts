 export const API_BASE_URL = 'https://fpscore.health.go.ug/fpreg/api/v1';
//export const API_BASE_URL = 'http://10.66.166.32:8080/api/v1';

export const STORAGE_KEYS = {
  ACCESS_TOKEN: 'fpreg_access_token',
  REFRESH_TOKEN: 'fpreg_refresh_token',
  USER: 'fpreg_user',
  OPTION_SETS: 'fpreg_option_sets',
  /** Suffixed with the user's id: each person keeps their own saved filter views */
  SAVED_VIEWS: 'fpreg_saved_views',
  /** Which first-run screens this device has already shown (AsyncStorage, not secret) */
  ONBOARDING: 'fpreg_onboarding',
} as const;

export const ROLES = {
  SUPERADMIN: 'superadmin' as const,
  FACILITY_ADMIN: 'facility_admin' as const,
  FACILITY_USER: 'facility_user' as const,
  REVIEWER: 'reviewer' as const,
};

export const DEFAULT_PAGE_SIZE = 25;

/**
 * HMIS age groups, as stored (value) and as shown. The same list as the web app's
 * App.AGE_GROUPS and the server's models.AgeGroups: the monthly report is counted in these.
 */
export const AGE_GROUPS = [
  { value: '<15', label: '<15', long: 'Under 15 years' },
  { value: '15-19', label: '15\u201319', long: '15 to 19 years' },
  { value: '20-24', label: '20\u201324', long: '20 to 24 years' },
  { value: '25-49', label: '25\u201349', long: '25 to 49 years' },
  { value: '50+', label: '50+', long: '50 years and above' },
] as const;

/** Female clients stop at 25\u201349: the register has no 50+ column for them. */
export const OLDEST_FEMALE_AGE_GROUP = '25-49';

/** The group an exact age falls in, for entries recorded before age groups (models.AgeGroupForAge). */
export function ageGroupForAge(age: number): string {
  if (!age || age <= 0) return '';
  if (age < 15) return '<15';
  if (age <= 19) return '15-19';
  if (age <= 24) return '20-24';
  if (age <= 49) return '25-49';
  return '50+';
}

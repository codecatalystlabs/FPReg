import { ageGroupForAge } from '../constants';
import type { FPRegistration, RegistrationInput } from '../types';

/** The form values for an entry: what an edit starts from. */
export function regToInput(reg: FPRegistration): RegistrationInput {
  return {
    visit_date: reg.visit_date, is_visitor: !!reg.is_visitor, nin: reg.nin || '',
    surname: reg.surname || '', given_name: reg.given_name || '', phone_number: reg.phone_number || '',
    village: reg.village || '', parish: reg.parish || '', subcounty: reg.subcounty || '',
    district: reg.district || '', sex: reg.sex,
    // The group is what is edited. An exact age recorded earlier is kept by the server while the group stays the same
    age_group: reg.age_group || ageGroupForAge(reg.age), age: 0,
    is_new_user: !!reg.is_new_user, is_revisit: !!reg.is_revisit,
    previous_method: reg.previous_method || '', hts_code: reg.hts_code || '',
    counseling_individual: !!reg.counseling_individual, counseling_as_couple: !!reg.counseling_as_couple,
    counseling_om: !!reg.counseling_om, counseling_se: !!reg.counseling_se,
    counseling_wd: !!reg.counseling_wd, counseling_ms: !!reg.counseling_ms,
    is_switching: !!reg.is_switching, switching_reason: reg.switching_reason || '',
    pills_coc_cycles: reg.pills_coc_cycles || 0, pills_pop_cycles: reg.pills_pop_cycles || 0,
    pills_ecp_pieces: reg.pills_ecp_pieces || 0, condoms_male_units: reg.condoms_male_units || 0,
    condoms_female_units: reg.condoms_female_units || 0,
    injectable_dmpa_im_doses: reg.injectable_dmpa_im_doses || 0,
    injectable_dmpa_sc_pa_doses: reg.injectable_dmpa_sc_pa_doses || 0,
    injectable_dmpa_sc_si_doses: reg.injectable_dmpa_sc_si_doses || 0,
    implant_3_years: !!reg.implant_3_years, implant_5_years: !!reg.implant_5_years,
    iud_copper_t: !!reg.iud_copper_t, iud_hormonal_3_years: !!reg.iud_hormonal_3_years,
    iud_hormonal_5_years: !!reg.iud_hormonal_5_years,
    tubal_ligation: !!reg.tubal_ligation, vasectomy: !!reg.vasectomy,
    fam_standard_days: !!reg.fam_standard_days, fam_lam: !!reg.fam_lam, fam_two_day: !!reg.fam_two_day,
    postpartum_fp_timing: reg.postpartum_fp_timing || '',
    post_abortion_fp_timing: reg.post_abortion_fp_timing || '',
    implant_removal_reason: reg.implant_removal_reason || '',
    implant_removal_timing: reg.implant_removal_timing || '',
    iud_removal_reason: reg.iud_removal_reason || '',
    iud_removal_timing: reg.iud_removal_timing || '',
    side_effects: reg.side_effects || '',
    cervical_screening_method: reg.cervical_screening_method || '',
    cervical_cancer_status: reg.cervical_cancer_status || '',
    cervical_cancer_treatment: reg.cervical_cancer_treatment || '',
    breast_cancer_screening: reg.breast_cancer_screening || '',
    screened_for_sti: reg.screened_for_sti ?? null,
    referral_number: reg.referral_number || '', referral_reason: reg.referral_reason || '',
    remarks: reg.remarks || '',
  };
}

export type InputKey = keyof RegistrationInput;

/** Labels for the register's fields, as the forms show them. */
export const FIELD_LABELS: Partial<Record<InputKey, string>> = {
  visit_date: 'Visit date', is_visitor: 'Visitor', nin: 'NIN', surname: 'Surname', given_name: 'Given name',
  phone_number: 'Phone', village: 'Village/Cell/Zone', parish: 'Parish/Ward', subcounty: 'Subcounty/Division',
  district: 'District/City', sex: 'Sex', age_group: 'Age group', is_new_user: 'New user', is_revisit: 'Revisit',
  previous_method: 'Previous method', hts_code: 'HTS code', counseling_individual: 'Counseled individually',
  counseling_as_couple: 'Counseled as couple', counseling_om: 'Topic: OM', counseling_se: 'Topic: SE',
  counseling_wd: 'Topic: WD', counseling_ms: 'Topic: MS', is_switching: 'Switching method',
  switching_reason: 'Reason for switching', pills_coc_cycles: 'CoC cycles', pills_pop_cycles: 'POP cycles',
  pills_ecp_pieces: 'ECP pieces', condoms_male_units: 'Male condoms', condoms_female_units: 'Female condoms',
  injectable_dmpa_im_doses: 'DMPA-IM', injectable_dmpa_sc_pa_doses: 'DMPA-SC PA', injectable_dmpa_sc_si_doses: 'DMPA-SC SI',
  implant_3_years: 'Implant 3 years', implant_5_years: 'Implant 5 years', iud_copper_t: 'IUD Copper-T',
  iud_hormonal_3_years: 'IUD hormonal 3 years', iud_hormonal_5_years: 'IUD hormonal 5 years',
  tubal_ligation: 'Tubal ligation', vasectomy: 'Vasectomy', fam_standard_days: 'Standard Days', fam_lam: 'LAM',
  fam_two_day: 'Two Day Method', postpartum_fp_timing: 'Postpartum FP timing', post_abortion_fp_timing: 'Post-abortion FP timing',
  implant_removal_reason: 'Implant removal reason', implant_removal_timing: 'Implant removal timing',
  iud_removal_reason: 'IUD removal reason', iud_removal_timing: 'IUD removal timing', side_effects: 'Side effects',
  cervical_screening_method: 'Cervical screening method', cervical_cancer_status: 'Cervical cancer status',
  cervical_cancer_treatment: 'Cervical treatment', breast_cancer_screening: 'Breast cancer screening',
  screened_for_sti: 'Screened for STIs', referral_number: 'Referral number', referral_reason: 'Reason for referral',
  remarks: 'Remarks',
};

export function fieldLabel(key: string): string {
  return FIELD_LABELS[key as InputKey] ?? key.replace(/_/g, ' ');
}

/** A value as a person reads it: Yes/No, Female/Male, a dash for nothing. */
export function displayValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '–';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (key === 'sex') return value === 'F' ? 'Female' : value === 'M' ? 'Male' : String(value);
  return String(value);
}

function norm(v: unknown): unknown {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') return v.trim();
  return v;
}

function same(a: unknown, b: unknown): boolean {
  return norm(a) === norm(b);
}

/**
 * Three-way merge of an edit made on this phone (`mine`, started from `base`) with the entry
 * as it is on the server now (`theirs`). A field only one side changed takes that side's
 * value. A field both sides changed to different values is a clash, settled by `prefer`.
 */
export function mergeEdits(
  base: RegistrationInput,
  mine: RegistrationInput,
  theirs: RegistrationInput,
  prefer: 'mine' | 'theirs' = 'mine',
): { merged: RegistrationInput; clashes: InputKey[] } {
  const merged = { ...theirs } as Record<string, unknown>;
  const clashes: InputKey[] = [];
  (Object.keys(mine) as InputKey[]).forEach((k) => {
    const iChanged = !same(mine[k], base[k]);
    const theyChanged = !same(theirs[k], base[k]);
    if (iChanged && theyChanged && !same(mine[k], theirs[k])) {
      clashes.push(k);
      merged[k] = prefer === 'mine' ? mine[k] : theirs[k];
    } else if (iChanged) {
      merged[k] = mine[k];
    }
  });
  return { merged: merged as unknown as RegistrationInput, clashes };
}

/** Fields where `a` and `b` differ. */
export function changedFields(a: RegistrationInput, b: RegistrationInput): InputKey[] {
  return (Object.keys(a) as InputKey[]).filter((k) => !same(a[k], b[k]));
}

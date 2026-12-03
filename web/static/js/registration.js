document.addEventListener('DOMContentLoaded', async () => {
  if (!App.requireAuth()) return;
  App.initSidebar();

  let optionSets = {};
  try {
    const data = await App.api('GET', '/option-sets');
    optionSets = data.data;
  } catch (e) {
    // Without the lists most dropdowns are empty: say so where it will not scroll away, with a way to retry
    EntryNotice.show(`<div class="entry-errors" role="alert">
      <i class="ph-fill ph-warning-circle fp-icon" aria-hidden="true"></i>
      <div class="entry-errors__body"><p class="entry-errors__title">The answer lists couldn’t be loaded</p>
      <p class="entry-errors__text">Dropdowns such as HTS code and previous method are empty, so an entry saved now would be incomplete. Check your connection, then reload.</p>
      <button type="button" class="btn btn-sm btn-outline-danger" data-reload><i class="ph ph-arrow-clockwise" aria-hidden="true"></i>Reload the form</button></div>
    </div>`);
  }

  populateSelects(optionSets);
  setupDistrictFacilityPicker();
  setupSkipLogic();
  setupFormSubmission();
  setDefaults();
  setupFormChrome();
});

function needsFacilityPicker(user) {
  if (!user) return false;
  if (user.role === 'district_biostatistician') return true;
  if (user.role === 'superadmin' && !user.facility_id) return true;
  return false;
}

function setupDistrictFacilityPicker() {
  const u = App.user;
  if (!needsFacilityPicker(u)) return;
  const sec = document.getElementById('district_entry_facility_section');
  const sel = document.getElementById('entry_facility_id');
  if (!sec || !sel) return;
  sec.classList.remove('d-none');
  sel.required = true;
  // Not awaited: the rest of the form is usable while the district's facilities arrive.
  // The picker shows the wait, and a failure with "Try again", in the field itself.
  Picker.for(sel, { noun: ['facility', 'facilities'], icon: 'ph-hospital' }).load(() => App.facilities.options());
}

/**
 * Visit date defaults to today on this device (the local date: toISOString would give
 * yesterday between midnight and 3am in Uganda). After a save, `keepDate` carries the date
 * of the entry just saved, so a day's paper register can be keyed in without re-picking it.
 */
function setDefaults(keepDate) {
  const today = App.localDate();
  const visitDate = document.getElementById('visit_date');
  if (!visitDate) return;
  visitDate.max = today;
  if (keepDate) visitDate.value = keepDate;
  else if (!visitDate.value) visitDate.value = today;
  const note = document.getElementById('visit_date_note');
  if (note) note.hidden = !(keepDate && keepDate !== today);
}

/** The strip above the form: the entry just saved, or what stops this one from saving. */
const EntryNotice = {
  el() { return document.getElementById('entryNotice'); },
  show(html) {
    const el = this.el();
    if (!el) return;
    el.innerHTML = html;
    el.hidden = false;
    el.scrollIntoView({ block: 'start', behavior: 'auto' });
  },
  clear() {
    const el = this.el();
    if (el) { el.hidden = true; el.innerHTML = ''; }
  },
};

/** The saved entry, with the client number large enough to read out or copy onto the client's card. */
function showSaved(saved, extra) {
  const esc = (v) => App.escapeHtml(v);
  const number = saved.client_number || '';
  const who = App.clientName(saved);
  const age = App.AGE_GROUPS.find(g => g.value === saved.age_group);
  const facts = [
    who,
    [saved.sex === 'F' ? 'Female' : saved.sex === 'M' ? 'Male' : '', age ? age.label : ''].filter(Boolean).join(', '),
    saved.is_new_user ? 'New user' : saved.is_revisit ? 'Revisit' : '',
    App.formatDate(saved.visit_date),
    extra.facilityName || '',
  ].filter(Boolean);
  const chars = number.split('').map((ch, i) => `<span style="--i:${i}">${esc(ch)}</span>`).join('');
  EntryNotice.show(`<div class="entry-saved" role="status">
    <div class="entry-saved__icon" aria-hidden="true"><i class="ph-fill ph-check-circle"></i></div>
    <div class="entry-saved__body">
      <p class="entry-saved__title">Entry saved</p>
      ${number
        ? `<p class="entry-saved__num"><span class="entry-saved__label">Client number</span><span class="entry-saved__value" aria-label="${esc(number.split('').join(' '))}"><span aria-hidden="true">${chars}</span></span></p>`
        : '<p class="entry-saved__num"><span class="entry-saved__label">Visitor</span><span class="entry-saved__visitor">No client number is given to visitors.</span></p>'}
      <p class="entry-saved__facts">${facts.map(esc).join(' · ')}</p>
    </div>
    <div class="entry-saved__actions">
      ${number ? `<button type="button" class="btn btn-sm btn-outline-primary" data-copy="${esc(number)}"><i class="ph ph-copy" aria-hidden="true"></i><span>Copy number</span></button>` : ''}
      <a class="btn btn-sm btn-outline-secondary" href="${APP_BASE}/submission/${encodeURIComponent(saved.id)}"><i class="ph ph-arrow-square-out" aria-hidden="true"></i>Open entry</a>
      <button type="button" class="fp-iconbtn fp-iconbtn--sm fp-iconbtn--ghost" data-dismiss aria-label="Dismiss"><i class="ph ph-x fp-icon" aria-hidden="true"></i></button>
    </div>
  </div>`);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* older browsers, plain http */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

function populateSelects(opts) {
  // Age groups are the HMIS bands the monthly report uses (App.AGE_GROUPS).
  const ageGroup = document.getElementById('age_group');
  if (ageGroup) {
    App.AGE_GROUPS.forEach(g => {
      const opt = document.createElement('option');
      opt.value = g.value;
      opt.textContent = g.long;
      ageGroup.appendChild(opt);
    });
  }
  populateSelect('hts_code', opts.hts_code);
  populateSelect('previous_method', opts.fp_method);
  populateSelect('switching_reason', opts.switching_reason);
  populateSelect('postpartum_fp_timing', opts.postpartum_fp_timing);
  populateSelect('post_abortion_fp_timing', opts.post_abortion_fp_timing);
  populateSelect('implant_removal_reason', opts.larc_removal_reason);
  populateSelect('implant_removal_timing', opts.larc_removal_timing);
  populateSelect('iud_removal_reason', opts.larc_removal_reason);
  populateSelect('iud_removal_timing', opts.larc_removal_timing);
  populateSelect('cervical_screening_method', opts.cervical_screening_method);
  populateSelect('cervical_cancer_status', opts.cervical_cancer_status);
  populateSelect('cervical_cancer_treatment', opts.cervical_cancer_treatment);
  populateSelect('breast_cancer_screening', opts.breast_cancer_screening);

  // Side effects: render as radio-like single-select
  populateCheckboxGroup('side_effects_group', opts.side_effect);
}

function populateSelect(id, items) {
  const el = document.getElementById(id);
  if (!el || !items) return;
  items.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.code;
    opt.textContent = `${item.code} – ${item.label}`;
    el.appendChild(opt);
  });
}

function populateCheckboxGroup(containerId, items) {
  const container = document.getElementById(containerId);
  if (!container || !items) return;
  container.innerHTML = '';
  const esc = (v) => App.escapeHtml(v);
  items.forEach(item => {
    const div = document.createElement('div');
    // .form-check is kept: skip logic toggles each chip via cb.closest('.form-check')
    div.className = 'form-check chip-check';
    const code = esc(item.code);
    const desc = esc(item.description || item.label || item.code);
    div.innerHTML = `
      <input class="side-effect-check sr-input" type="checkbox"
             id="se_${code}" value="${code}">
      <label class="code-chip" for="se_${code}" title="${desc}">${code}<span class="visually-hidden">: ${desc}</span></label>`;
    container.appendChild(div);
  });
  // Enforce single-select across side-effect chips (matches collectFormData)
  container.addEventListener('change', (e) => {
    const target = e.target;
    if (!target || !target.classList.contains('side-effect-check') || !target.checked) return;
    container.querySelectorAll('.side-effect-check').forEach(cb => {
      if (cb !== target) cb.checked = false;
    });
  });
}

let refreshSkipLogic = () => {};

function setupSkipLogic() {
  // New User / Revisit mutual exclusion
  const newUser = document.getElementById('is_new_user');
  const revisit = document.getElementById('is_revisit');
  const prevMethodGroup = document.getElementById('previous_method_group');

  function toggleRevisitFields() {
    if (revisit && revisit.checked) {
      prevMethodGroup?.classList.remove('skip-hidden');
    } else {
      prevMethodGroup?.classList.add('skip-hidden');
      const pm = document.getElementById('previous_method');
      if (pm) pm.value = '';
    }
  }

  if (newUser) newUser.addEventListener('change', () => {
    if (newUser.checked && revisit) revisit.checked = false;
    toggleRevisitFields();
  });
  if (revisit) revisit.addEventListener('change', () => {
    if (revisit.checked && newUser) newUser.checked = false;
    toggleRevisitFields();
  });
  toggleRevisitFields();

  // Switching method
  const switching = document.getElementById('is_switching');
  const switchReasonGroup = document.getElementById('switching_reason_group');
  function toggleSwitching() {
    if (switching && switching.checked) {
      switchReasonGroup?.classList.remove('skip-hidden');
    } else {
      switchReasonGroup?.classList.add('skip-hidden');
      const sr = document.getElementById('switching_reason');
      if (sr) sr.value = '';
    }
  }
  if (switching) switching.addEventListener('change', toggleSwitching);
  toggleSwitching();

  // Cervical cancer treatment only if status is positive (code "2")
  const ccStatus = document.getElementById('cervical_cancer_status');
  const ccTreatmentGroup = document.getElementById('cc_treatment_group');
  function toggleCCTreatment() {
    if (ccStatus && ccStatus.value === '2') {
      ccTreatmentGroup?.classList.remove('skip-hidden');
    } else {
      ccTreatmentGroup?.classList.add('skip-hidden');
      const ct = document.getElementById('cervical_cancer_treatment');
      if (ct) ct.value = '';
    }
  }
  if (ccStatus) ccStatus.addEventListener('change', toggleCCTreatment);
  toggleCCTreatment();

  // LARC removal fields only show if implant/IUD removal reason is set
  const implantReason = document.getElementById('implant_removal_reason');
  const implantTimingGroup = document.getElementById('implant_timing_group');
  function toggleImplantTiming() {
    if (implantReason && implantReason.value) {
      implantTimingGroup?.classList.remove('skip-hidden');
    } else {
      implantTimingGroup?.classList.add('skip-hidden');
      const it = document.getElementById('implant_removal_timing');
      if (it) it.value = '';
    }
  }
  if (implantReason) implantReason.addEventListener('change', toggleImplantTiming);
  toggleImplantTiming();

  const iudReason = document.getElementById('iud_removal_reason');
  const iudTimingGroup = document.getElementById('iud_timing_group');
  function toggleIUDTiming() {
    if (iudReason && iudReason.value) {
      iudTimingGroup?.classList.remove('skip-hidden');
    } else {
      iudTimingGroup?.classList.add('skip-hidden');
      const it = document.getElementById('iud_removal_timing');
      if (it) it.value = '';
    }
  }
  if (iudReason) iudReason.addEventListener('change', toggleIUDTiming);
  toggleIUDTiming();

  // LARC mutual exclusion: only one of implant or IUD removal can be selected.
  function enforceLarcMutualExclusion() {
    const hasImpl = implantReason && implantReason.value;
    const hasIud = iudReason && iudReason.value;

    if (implantReason && iudReason) {
      iudReason.disabled = !!hasImpl;
      implantReason.disabled = !!hasIud;

      if (hasImpl) {
        iudReason.value = '';
        const it = document.getElementById('iud_removal_timing');
        if (it) it.value = '';
      }
      if (hasIud) {
        implantReason.value = '';
        const it = document.getElementById('implant_removal_timing');
        if (it) it.value = '';
      }
    }

    toggleImplantTiming();
    toggleIUDTiming();
  }

  if (implantReason) implantReason.addEventListener('change', enforceLarcMutualExclusion);
  if (iudReason) iudReason.addEventListener('change', enforceLarcMutualExclusion);
  enforceLarcMutualExclusion();

  // Post-pregnancy timings: enforce either postpartum OR post-abortion, not both
  const ppTiming = document.getElementById('postpartum_fp_timing');
  const paTiming = document.getElementById('post_abortion_fp_timing');
  function enforcePostPregExclusion(changed) {
    if (!ppTiming || !paTiming) return;
    if (changed === 'pp' && ppTiming.value) {
      paTiming.value = '';
    }
    if (changed === 'pa' && paTiming.value) {
      ppTiming.value = '';
    }
  }
  if (ppTiming) ppTiming.addEventListener('change', () => enforcePostPregExclusion('pp'));
  if (paTiming) paTiming.addEventListener('change', () => enforcePostPregExclusion('pa'));

  // Sex-specific fields: vasectomy only for M, tubal ligation only for F
  const sex = document.getElementById('sex');
  function toggleSexFields() {
    const val = sex ? sex.value : '';
    const vasGroup = document.getElementById('vasectomy_group');
    const tlGroup = document.getElementById('tubal_ligation_group');
    const cervicalGroup = document.getElementById('cervical_screening_section');
    const breastGroup = document.getElementById('breast_screening_section');
    const postPregSection = document.getElementById('post_preg_section');
    const larcSection = document.getElementById('larc_section');

    const pillsGroup = document.getElementById('pills_group');
    const condomsGroup = document.getElementById('condoms_group');
    const femaleCondomField = document.getElementById('condoms_female_field');
    const injectablesGroup = document.getElementById('injectables_group');
    const implantsGroup = document.getElementById('implants_group');
    const iudsGroup = document.getElementById('iuds_group');
    const permanentGroup = document.getElementById('permanent_group');
    const famGroup = document.getElementById('fam_group');

    if (val === 'M') {
      vasGroup?.classList.remove('skip-hidden');
      tlGroup?.classList.add('skip-hidden');
      femaleCondomField?.classList.add('skip-hidden');
      cervicalGroup?.classList.add('skip-hidden');
      breastGroup?.classList.add('skip-hidden');

      // For males: only show male condoms + vasectomy; hide all other method groups and female-only sections
      pillsGroup?.classList.add('skip-hidden');
      injectablesGroup?.classList.add('skip-hidden');
      implantsGroup?.classList.add('skip-hidden');
      iudsGroup?.classList.add('skip-hidden');
      famGroup?.classList.add('skip-hidden');
      postPregSection?.classList.add('skip-hidden');
      larcSection?.classList.add('skip-hidden');

      condomsGroup?.classList.remove('skip-hidden');
      permanentGroup?.classList.remove('skip-hidden');

      // Clear values for hidden female-only fields
      ['pills_coc_cycles', 'pills_pop_cycles', 'pills_ecp_pieces',
       'condoms_female_units',
       'injectable_dmpa_im_doses', 'injectable_dmpa_sc_pa_doses', 'injectable_dmpa_sc_si_doses'
      ].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '0';
      });
      ['implant_3_years', 'implant_5_years',
       'iud_copper_t', 'iud_hormonal_3_years', 'iud_hormonal_5_years',
       'tubal_ligation',
       'fam_standard_days', 'fam_lam', 'fam_two_day'
      ].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.checked = false;
      });
      ['postpartum_fp_timing', 'post_abortion_fp_timing',
       'implant_removal_reason', 'implant_removal_timing',
       'iud_removal_reason', 'iud_removal_timing',
       'cervical_screening_method', 'cervical_cancer_status',
       'cervical_cancer_treatment', 'breast_cancer_screening'
      ].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      toggleCCTreatment();
      enforceLarcMutualExclusion();
    } else if (val === 'F') {
      vasGroup?.classList.add('skip-hidden');
      const vasEl = document.getElementById('vasectomy');
      if (vasEl) vasEl.checked = false;
      tlGroup?.classList.remove('skip-hidden');
      femaleCondomField?.classList.remove('skip-hidden');
      cervicalGroup?.classList.remove('skip-hidden');
      breastGroup?.classList.remove('skip-hidden');
      postPregSection?.classList.remove('skip-hidden');
      larcSection?.classList.remove('skip-hidden');

      pillsGroup?.classList.remove('skip-hidden');
      condomsGroup?.classList.remove('skip-hidden');
      injectablesGroup?.classList.remove('skip-hidden');
      implantsGroup?.classList.remove('skip-hidden');
      iudsGroup?.classList.remove('skip-hidden');
      permanentGroup?.classList.remove('skip-hidden');
      famGroup?.classList.remove('skip-hidden');
    } else {
      vasGroup?.classList.remove('skip-hidden');
      tlGroup?.classList.remove('skip-hidden');
      femaleCondomField?.classList.remove('skip-hidden');
      cervicalGroup?.classList.remove('skip-hidden');
      breastGroup?.classList.remove('skip-hidden');
      postPregSection?.classList.remove('skip-hidden');
      larcSection?.classList.remove('skip-hidden');

      pillsGroup?.classList.remove('skip-hidden');
      condomsGroup?.classList.remove('skip-hidden');
      injectablesGroup?.classList.remove('skip-hidden');
      implantsGroup?.classList.remove('skip-hidden');
      iudsGroup?.classList.remove('skip-hidden');
      permanentGroup?.classList.remove('skip-hidden');
      famGroup?.classList.remove('skip-hidden');
    }

    if (typeof updateMethodGroups === 'function') {
      updateMethodGroups();
    }

    // Age group: female clients stop at 25–49, so the 50+ group is not offered for them.
    const ageEl = document.getElementById('age_group');
    if (ageEl) {
      const oldest = ageEl.querySelector('option[value="50+"]');
      if (oldest) {
        oldest.disabled = val === 'F';
        oldest.hidden = val === 'F';
      }
      if (val === 'F' && ageEl.value === '50+') ageEl.value = '';
      const help = document.getElementById('age_group_help');
      if (help) help.hidden = val !== 'F';
    }
  }
  if (sex) sex.addEventListener('change', toggleSexFields);

  // Contraceptive method skip logic: one method group at a time,
  // and within injectables/implants/IUDs only one option.
  const pillIds = ['pills_coc_cycles', 'pills_pop_cycles', 'pills_ecp_pieces'];
  const condomIds = ['condoms_male_units', 'condoms_female_units'];
  const injectableIds = ['injectable_dmpa_im_doses', 'injectable_dmpa_sc_pa_doses', 'injectable_dmpa_sc_si_doses'];
  const implantIds = ['implant_3_years', 'implant_5_years'];
  const iudIds = ['iud_copper_t', 'iud_hormonal_3_years', 'iud_hormonal_5_years'];
  const permanentIds = ['tubal_ligation', 'vasectomy'];
  const famIds = ['fam_standard_days', 'fam_lam', 'fam_two_day'];

  function getInt(id) {
    const el = document.getElementById(id);
    if (!el) return 0;
    const v = parseInt(el.value, 10);
    return isNaN(v) ? 0 : v;
  }
  function getCheck(id) {
    const el = document.getElementById(id);
    return !!(el && el.checked);
  }
  function setDisabled(ids, disabled) {
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.disabled = disabled;
      if (disabled) el.classList.add('bg-light');
      else el.classList.remove('bg-light');
    });
  }

  function clampNumberInput(id, maxVal) {
    const el = document.getElementById(id);
    if (!el) return;
    const v = parseInt(el.value, 10);
    const next = isNaN(v) ? 0 : v;
    if (next < 0) el.value = '0';
    else if (typeof maxVal === 'number' && next > maxVal) el.value = String(maxVal);
  }

  function enforceMaxes() {
    clampNumberInput('pills_coc_cycles', 3);
    clampNumberInput('pills_pop_cycles', 3);
    clampNumberInput('pills_ecp_pieces', 1);
    clampNumberInput('condoms_male_units', 144);
    // female condoms: no max
    clampNumberInput('injectable_dmpa_im_doses', 1);
    clampNumberInput('injectable_dmpa_sc_pa_doses', 4);
    clampNumberInput('injectable_dmpa_sc_si_doses', 4);
  }

  function updateMethodGroups() {
    enforceMaxes();
    const pillsVal = pillIds.some(id => getInt(id) > 0);
    const condomsVal = condomIds.some(id => getInt(id) > 0);
    const injIm = getInt('injectable_dmpa_im_doses');
    const injPa = getInt('injectable_dmpa_sc_pa_doses');
    const injSi = getInt('injectable_dmpa_sc_si_doses');
    const injectablesVal = injIm > 0 || injPa > 0 || injSi > 0;
    const implantVal = implantIds.some(id => getCheck(id));
    const iudVal = iudIds.some(id => getCheck(id));
    const permanentVal = permanentIds.some(id => getCheck(id));
    const famVal = famIds.some(id => getCheck(id));

    const anyMethod = pillsVal || condomsVal || injectablesVal || implantVal || iudVal || permanentVal || famVal;

    // One method group at a time
    setDisabled(pillIds, anyMethod && !pillsVal);
    setDisabled(condomIds, anyMethod && !condomsVal);
    setDisabled(injectableIds, anyMethod && !injectablesVal);
    setDisabled(implantIds, anyMethod && !implantVal);
    setDisabled(iudIds, anyMethod && !iudVal);
    setDisabled(permanentIds, anyMethod && !permanentVal);
    setDisabled(famIds, anyMethod && !famVal);

    // Within injectables: only one type may have a non-zero dose
    if (injectablesVal) {
      setDisabled(['injectable_dmpa_im_doses'], injectablesVal && injIm === 0);
      setDisabled(['injectable_dmpa_sc_pa_doses'], injectablesVal && injPa === 0);
      setDisabled(['injectable_dmpa_sc_si_doses'], injectablesVal && injSi === 0);
    } else {
      // No injectable chosen: follow the one-method-group rule like the other groups.
      setDisabled(injectableIds, anyMethod);
    }

    // Side effects visibility and filtering: only show when applicable and
    // show method-specific codes based on selected method type.
    const sideEffectsSection = document.getElementById('side_effects_group')?.closest('.form-section');
    const sexVal = document.getElementById('sex')?.value || '';
    const showSideEffects =
      sexVal === 'F' && (pillsVal || injectablesVal || implantVal || iudVal);

    if (sideEffectsSection) {
      if (!showSideEffects) {
        sideEffectsSection.classList.add('skip-hidden');
        document.querySelectorAll('.side-effect-check').forEach(cb => { cb.checked = false; cb.disabled = false; });
      } else {
        sideEffectsSection.classList.remove('skip-hidden');

        const allowed = new Set(['IB','HB','NB','NV','HE','MO','BR','WG','SP','AC','ETC']);
        if (iudVal) { allowed.add('CR'); allowed.add('SAP'); }
        if (injectablesVal) allowed.add('ISR');
        if (implantVal) allowed.add('INSR');

        document.querySelectorAll('.side-effect-check').forEach(cb => {
          const code = cb.value;
          const wrapper = cb.closest('.form-check');
          const ok = allowed.has(code);
          cb.disabled = !ok;
          if (!ok) cb.checked = false;
          if (wrapper) wrapper.style.display = ok ? 'inline-flex' : 'none';
        });
      }
    }
  }

  // Implants, IUDs, permanent methods, FAM: allow only one checkbox per group
  function enforceSingleCheckbox(ids, changedId) {
    ids.forEach(id => {
      if (id === changedId) return;
      const el = document.getElementById(id);
      if (el) el.checked = false;
    });
  }

  injectableIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updateMethodGroups);
  });
  pillIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updateMethodGroups);
  });
  condomIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updateMethodGroups);
  });

  implantIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => {
      if (el.checked) enforceSingleCheckbox(implantIds, id);
      updateMethodGroups();
    });
  });
  iudIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => {
      if (el.checked) enforceSingleCheckbox(iudIds, id);
      updateMethodGroups();
    });
  });
  permanentIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => {
      if (el.checked) enforceSingleCheckbox(permanentIds, id);
      updateMethodGroups();
    });
  });
  famIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => {
      if (el.checked) enforceSingleCheckbox(famIds, id);
      updateMethodGroups();
    });
  });

  refreshSkipLogic = () => {
    toggleRevisitFields();
    toggleSwitching();
    toggleCCTreatment();
    enforceLarcMutualExclusion();
    toggleSexFields();
  };

  // Initial pass runs last: toggleSexFields() -> updateMethodGroups() needs the method id lists above.
  refreshSkipLogic();
}

function collectFormData() {
  const getVal = id => (document.getElementById(id)?.value || '').trim();
  const getInt = id => parseInt(document.getElementById(id)?.value) || 0;
  const getCheck = id => document.getElementById(id)?.checked || false;
  const getBool = id => {
    const el = document.getElementById(id);
    if (!el) return null;
    if (el.type === 'checkbox') return el.checked;
    if (el.value === 'true') return true;
    if (el.value === 'false') return false;
    return null;
  };

  // Side effects: single choice only, even though UI uses checkbox styling.
  let sideEffectsValue = '';
  const sideChecked = document.querySelector('.side-effect-check:checked');
  if (sideChecked) {
    sideEffectsValue = sideChecked.value;
  }

  return {
    visit_date: getVal('visit_date'),
    is_visitor: getCheck('is_visitor'),
    nin: getVal('nin'),
    surname: getVal('surname'),
    given_name: getVal('given_name'),
    phone_number: getVal('phone_number'),
    village: getVal('village'),
    parish: getVal('parish'),
    subcounty: getVal('subcounty'),
    district: getVal('district'),
    sex: getVal('sex'),
    age_group: getVal('age_group'),
    is_new_user: getCheck('is_new_user'),
    is_revisit: getCheck('is_revisit'),
    previous_method: getVal('previous_method'),
    hts_code: getVal('hts_code'),
    counseling_individual: getCheck('counseling_individual'),
    counseling_as_couple: getCheck('counseling_as_couple'),
    counseling_om: getCheck('counseling_om'),
    counseling_se: getCheck('counseling_se'),
    counseling_wd: getCheck('counseling_wd'),
    counseling_ms: getCheck('counseling_ms'),
    is_switching: getCheck('is_switching'),
    switching_reason: getVal('switching_reason'),
    pills_coc_cycles: getInt('pills_coc_cycles'),
    pills_pop_cycles: getInt('pills_pop_cycles'),
    pills_ecp_pieces: getInt('pills_ecp_pieces'),
    condoms_male_units: getInt('condoms_male_units'),
    condoms_female_units: getInt('condoms_female_units'),
    injectable_dmpa_im_doses: getInt('injectable_dmpa_im_doses'),
    injectable_dmpa_sc_pa_doses: getInt('injectable_dmpa_sc_pa_doses'),
    injectable_dmpa_sc_si_doses: getInt('injectable_dmpa_sc_si_doses'),
    implant_3_years: getCheck('implant_3_years'),
    implant_5_years: getCheck('implant_5_years'),
    iud_copper_t: getCheck('iud_copper_t'),
    iud_hormonal_3_years: getCheck('iud_hormonal_3_years'),
    iud_hormonal_5_years: getCheck('iud_hormonal_5_years'),
    tubal_ligation: getCheck('tubal_ligation'),
    vasectomy: getCheck('vasectomy'),
    fam_standard_days: getCheck('fam_standard_days'),
    fam_lam: getCheck('fam_lam'),
    fam_two_day: getCheck('fam_two_day'),
    postpartum_fp_timing: getVal('postpartum_fp_timing'),
    post_abortion_fp_timing: getVal('post_abortion_fp_timing'),
    implant_removal_reason: getVal('implant_removal_reason'),
    implant_removal_timing: getVal('implant_removal_timing'),
    iud_removal_reason: getVal('iud_removal_reason'),
    iud_removal_timing: getVal('iud_removal_timing'),
    side_effects: sideEffectsValue,
    cervical_screening_method: getVal('cervical_screening_method'),
    cervical_cancer_status: getVal('cervical_cancer_status'),
    cervical_cancer_treatment: getVal('cervical_cancer_treatment'),
    breast_cancer_screening: getVal('breast_cancer_screening'),
    screened_for_sti: getBool('screened_for_sti'),
    referral_number: getVal('referral_number'),
    referral_reason: getVal('referral_reason'),
    remarks: getVal('remarks'),
  };
}

function setupFormSubmission() {
  const form = document.getElementById('registrationForm');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('submitBtn');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm" aria-hidden="true"></span>Saving…';

    clearValidationErrors();

    try {
      const payload = collectFormData();
      let path = '/registrations';
      const facSel = document.getElementById('entry_facility_id');
      const pickFac = needsFacilityPicker(App.user);
      const fid = pickFac ? (facSel?.value || '') : '';
      if (pickFac) {
        if (!fid) {
          showValidationErrors([{ field: 'entry_facility_id', message: 'Choose the facility this entry belongs to' }]);
          return;
        }
        path = '/registrations?facility_id=' + encodeURIComponent(fid);
      }
      const facilityName = fid ? (facSel.selectedOptions[0]?.textContent || '') : '';
      const data = await App.api('POST', path, payload);
      const saved = { ...payload, ...(data.data || {}) };
      form.dataset.saving = '1';
      form.reset();
      delete form.dataset.saving;
      // The next client is usually from the same day's register, at the same facility: keep both, and say so
      setDefaults(payload.visit_date);
      if (fid && facSel) { facSel.value = fid; facSel._picker?.sync(); }
      refreshSkipLogic();
      showSaved(saved, { facilityName });
      if (typeof Shell !== 'undefined') Shell.loadTodayBadge(true);
      document.getElementById('nin')?.focus({ preventScroll: true });
    } catch (err) {
      if (err.errors && err.errors.length > 0) {
        showValidationErrors(err.errors);
      } else {
        // Nothing typed is lost: the form stays as it was
        EntryNotice.show(`<div class="entry-errors" role="alert">
          <i class="ph-fill ph-warning-circle fp-icon" aria-hidden="true"></i>
          <div class="entry-errors__body"><p class="entry-errors__title">This entry wasn’t saved</p>
          <p class="entry-errors__text">${err.status
            ? `${App.escapeHtml(String(err.message || 'The server reported a problem').replace(/\.$/, ''))}. Everything you typed is still here: try saving again in a moment.`
            : `The server couldn’t be reached. Everything you typed is still here. ${navigator.onLine === false ? 'You’re offline: reconnect, then save again.' : 'Check your connection, then save again.'}`}</p></div>
        </div>`);
      }
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="ph ph-check-circle" aria-hidden="true"></i>Save registration';
    }
  });
}

/** Names for answers whose control has no <label for> of its own. */
const FIELD_NAMES = { sex: 'Sex', is_new_user: 'Visit type', age: 'Age', entry_facility_id: 'Reporting facility' };

/** What to focus for an answer: the visible control standing in for a hidden one. */
function focusTarget(field) {
  if (field === 'sex') return document.getElementById('sex_f');
  const el = document.getElementById(field);
  if (el && el._picker) return el._picker.input;
  return el;
}

function fieldName(field) {
  if (FIELD_NAMES[field]) return FIELD_NAMES[field];
  const el = document.getElementById(field);
  const label = el && (document.querySelector(`label[for="${CSS.escape(field)}"]`) || (el._picker && document.querySelector(`label[for="${el._picker.input.id}"]`)));
  return label ? label.textContent.replace(/\*/g, '').trim() : field.replace(/_/g, ' ');
}

/**
 * Server-side validation: each message goes under its field, the section index marks the
 * sections involved, and a summary above the form lists every problem as a link to its field.
 */
function showValidationErrors(errors) {
  const esc = (v) => App.escapeHtml(v);
  errors.forEach(err => {
    if (!err.field) return;
    const el = document.getElementById(err.field);
    if (!el) return;
    el.classList.add('is-invalid');
    const host = el._picker ? el._picker.root : el;
    if (el._picker) el._picker.control.setAttribute('data-invalid', '');
    let feedback = host.parentElement.querySelector('.invalid-feedback');
    if (!feedback) {
      feedback = document.createElement('div');
      feedback.className = 'invalid-feedback d-block';
      host.parentElement.appendChild(feedback);
    }
    feedback.textContent = err.message;
    const sec = el.closest('.form-section');
    if (sec) document.querySelector(`.section-index a[data-target="${CSS.escape(sec.id)}"]`)?.setAttribute('data-error', '');
  });
  const n = errors.length;
  EntryNotice.show(`<div class="entry-errors" role="alert" tabindex="-1">
    <i class="ph-fill ph-warning-circle fp-icon" aria-hidden="true"></i>
    <div class="entry-errors__body">
      <p class="entry-errors__title">${n === 1 ? 'One answer needs' : n + ' answers need'} attention before this entry can be saved</p>
      <ul class="entry-errors__list">${errors.map(e => `<li>${focusTarget(e.field)
        ? `<a href="#${esc(e.field)}" data-goto="${esc(e.field)}">${esc(fieldName(e.field))}</a>: ${esc(e.message)}`
        : esc(e.message)}</li>`).join('')}</ul>
    </div>
  </div>`);
  document.querySelector('#entryNotice .entry-errors')?.focus({ preventScroll: true });
}

function clearValidationErrors() {
  document.querySelectorAll('.is-invalid').forEach(el => el.classList.remove('is-invalid'));
  document.querySelectorAll('#registrationForm [data-invalid]').forEach(el => el.removeAttribute('data-invalid'));
  document.querySelectorAll('.invalid-feedback').forEach(el => el.remove());
  document.querySelectorAll('.section-index a[data-error]').forEach(a => a.removeAttribute('data-error'));
  if (document.querySelector('#entryNotice .entry-errors')) EntryNotice.clear();
}

/**
 * Presentation layer for the redesigned form. Purely additive: the original
 * inputs (#sex select, checkboxes, number fields) stay the source of truth.
 */
function setupFormChrome() {
  const form = document.getElementById('registrationForm');
  if (!form) return;

  const METHOD_QTY = ['pills_coc_cycles', 'pills_pop_cycles', 'pills_ecp_pieces',
    'condoms_male_units', 'condoms_female_units',
    'injectable_dmpa_im_doses', 'injectable_dmpa_sc_pa_doses', 'injectable_dmpa_sc_si_doses'];
  const METHOD_CHECKS = ['implant_3_years', 'implant_5_years', 'iud_copper_t', 'iud_hormonal_3_years',
    'iud_hormonal_5_years', 'tubal_ligation', 'vasectomy', 'fam_standard_days', 'fam_lam', 'fam_two_day'];

  // Sex: segmented radios mirror the hidden <select id="sex"> used by skip logic and submit.
  const sexSelect = document.getElementById('sex');
  const sexRadios = Array.from(document.querySelectorAll('input[name="sex_choice"]'));
  sexRadios.forEach(r => r.addEventListener('change', () => {
    if (!r.checked || !sexSelect) return;
    sexSelect.value = r.value;
    sexSelect.classList.remove('is-invalid');
    sexSelect.dispatchEvent(new Event('change', { bubbles: true }));
  }));
  function syncSexRadios() {
    if (!sexSelect) return;
    sexRadios.forEach(r => { r.checked = r.value === sexSelect.value; });
  }

  function refresh() {
    let count = 0;
    METHOD_QTY.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const set = (parseInt(el.value, 10) || 0) > 0;
      el.closest('.qty-field')?.classList.toggle('is-set', set);
      if (set && !el.closest('.skip-hidden')) count += 1;
    });
    METHOD_CHECKS.forEach(id => {
      const el = document.getElementById(id);
      if (el && el.checked && !el.closest('.skip-hidden')) count += 1;
    });
    const meta = document.getElementById('methodCountMeta');
    if (meta) meta.textContent = `${count} selected`;
    const counter = document.getElementById('methodCountValue');
    if (counter) counter.textContent = count;

    // Section index: hide links to sections that skip logic or role has hidden.
    document.querySelectorAll('.section-index a[data-target]').forEach(a => {
      const target = document.getElementById(a.dataset.target);
      const hidden = !target || target.classList.contains('d-none') || target.classList.contains('skip-hidden');
      a.hidden = hidden;
    });
  }

  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
  // 'reset' fires before fields are restored; read them afterwards.
  form.addEventListener('reset', () => setTimeout(() => { syncSexRadios(); refreshSkipLogic(); refresh(); }, 0));

  /* ---- Notice strip: copy the client number, jump to a field, dismiss ---- */
  document.getElementById('entryNotice')?.addEventListener('click', async (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      const ok = await copyText(copy.dataset.copy);
      const label = copy.querySelector('span');
      if (label) { label.textContent = ok ? 'Copied' : 'Couldn’t copy'; setTimeout(() => { label.textContent = 'Copy number'; }, 1800); }
      return;
    }
    if (e.target.closest('[data-dismiss]')) { EntryNotice.clear(); return; }
    if (e.target.closest('[data-reload]')) { window.location.reload(); return; }
    const go = e.target.closest('[data-goto]');
    if (go) {
      e.preventDefault();
      const target = focusTarget(go.dataset.goto);
      if (!target) return;
      (target.closest('.field, .choice-inline, .form-section') || target).scrollIntoView({ block: 'center' });
      target.focus({ preventScroll: true });
    }
  });

  document.getElementById('visitDateToday')?.addEventListener('click', () => {
    document.getElementById('visit_date').value = App.localDate();
    document.getElementById('visit_date_note').hidden = true;
    document.getElementById('visit_date').focus();
  });
  document.getElementById('visit_date')?.addEventListener('change', () => { document.getElementById('visit_date_note').hidden = true; });

  /* ---- Ctrl+Enter (⌘+Enter) saves from any field ---- */
  if (Shell.isMac) document.querySelectorAll('[data-save-mod]').forEach(k => { k.textContent = '⌘'; });
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.altKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  /* ---- Typed answers are not thrown away by accident ---- */
  let dirty = false;
  form.addEventListener('input', () => { dirty = true; });
  form.addEventListener('change', (e) => { if (e.isTrusted) dirty = true; });
  form.addEventListener('reset', () => {
    dirty = false;
    // "Clear" starts over completely; after a save the panel with the client number must stay
    if (!form.dataset.saving) { clearValidationErrors(); EntryNotice.clear(); setTimeout(() => setDefaults(), 0); }
  });
  form.querySelector('button[type="reset"]')?.addEventListener('click', async (e) => {
    if (!dirty) return;
    e.preventDefault();
    const ok = await App.confirm({ title: 'Clear this entry?', body: 'Everything typed for this client will be removed. Saved entries are not affected.', confirm: 'Clear entry', danger: true });
    if (ok) form.reset();
  });
  window.addEventListener('beforeunload', (e) => {
    if (!dirty) return;
    e.preventDefault();
    e.returnValue = '';
  });

  syncSexRadios();
  refresh();
}

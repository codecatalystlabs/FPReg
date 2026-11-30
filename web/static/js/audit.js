/* Audit logs — who did what, when, from where, and what changed.
   Filters come from FilterKit (filters.js). Each row opens in place to show the
   field-by-field changes and the full request details. */

const AUDIT_ACTIONS = {
  LOGIN: { label: 'Signed in', icon: 'ph-sign-in', tone: 'success', keywords: 'login sign in' },
  LOGIN_FAILED: { label: 'Failed sign-in', icon: 'ph-warning', tone: 'danger', keywords: 'login failed wrong password' },
  LOGOUT: { label: 'Signed out', icon: 'ph-sign-out', tone: 'neutral', keywords: 'logout sign out' },
  TOKEN_REFRESH: { label: 'Session refresh failed', icon: 'ph-arrows-clockwise', tone: 'warning', keywords: 'token refresh session' },
  CREATE: { label: 'Created', icon: 'ph-plus-circle', tone: 'accent', keywords: 'create added new' },
  UPDATE: { label: 'Updated', icon: 'ph-pencil-simple', tone: 'warning', keywords: 'update edit changed' },
  DELETE: { label: 'Deleted', icon: 'ph-trash', tone: 'danger', keywords: 'delete removed' },
  VIEW: { label: 'Viewed', icon: 'ph-eye', tone: 'neutral', keywords: 'view opened read' },
  EXPORT: { label: 'Exported', icon: 'ph-download-simple', tone: 'neutral', keywords: 'export download' },
  ADMIN_ACTION: { label: 'Admin action', icon: 'ph-shield-check', tone: 'accent', keywords: 'admin deactivate dhis2 sync' },
};
const AUDIT_TONES = {
  success: ['--badge-success-bg', '--badge-success-fg'],
  warning: ['--badge-warning-bg', '--badge-warning-fg'],
  danger: ['--danger-subtle', '--text-danger'],
  accent: ['--accent-subtle', '--accent-subtle-text'],
  neutral: ['--badge-neutral-bg', '--badge-neutral-fg'],
};
const AUDIT_ENTITIES = {
  fp_registration: { label: 'Register entry', keywords: 'registration client submission' },
  user: { label: 'User account', keywords: 'users' },
  facility: { label: 'Facility', keywords: 'facilities' },
  auth: { label: 'Sign-in and password', keywords: 'login auth password' },
  dhis2_sync: { label: 'DHIS2 sync', keywords: 'dhis2 report' },
  reminder_preference: { label: 'Report reminder settings', keywords: 'reminders notifications schedule' },
};

// Register field names as the entry form labels them.
const AUDIT_FIELDS = {
  enabled: 'Reminders on', due_day: 'Report due day', lead_days: 'Days of notice', repeat_days: 'Repeat every (days)',
  visit_date: 'Visit date', serial_number: 'Serial number', client_number: 'Client number', is_visitor: 'Visitor',
  nin: 'NIN', surname: 'Surname', given_name: 'Given name', phone_number: 'Phone number',
  village: 'Village / cell / zone', parish: 'Parish / ward', subcounty: 'Subcounty / division', district: 'District',
  sex: 'Sex', age_group: 'Age group', age: 'Age (years)', is_new_user: 'New user', is_revisit: 'Revisit',
  previous_method: 'Previous method', hts_code: 'HIV testing (HTS)',
  counseling_individual: 'Counseled individually', counseling_as_couple: 'Counseled as couple',
  counseling_om: 'Counseling: options/methods (OM)', counseling_se: 'Counseling: side effects (SE)',
  counseling_wd: 'Counseling: what to do (WD)', counseling_ms: 'Counseling: method switch (MS)',
  is_switching: 'Switching method', switching_reason: 'Reason for switching',
  pills_coc_cycles: 'CoCs (cycles)', pills_pop_cycles: 'POP (cycles)', pills_ecp_pieces: 'ECP (pieces)',
  condoms_male_units: 'Male condoms (units)', condoms_female_units: 'Female condoms (units)',
  injectable_dmpa_im_doses: 'DMPA-IM (doses)', injectable_dmpa_sc_pa_doses: 'DMPA-SC PA (doses)', injectable_dmpa_sc_si_doses: 'DMPA-SC SI (doses)',
  implant_3_years: 'Implant, 3 years', implant_5_years: 'Implant, 5 years',
  iud_copper_t: 'IUD, Copper-T', iud_hormonal_3_years: 'IUD, hormonal 3 years', iud_hormonal_5_years: 'IUD, hormonal 5 years',
  tubal_ligation: 'Tubal ligation', vasectomy: 'Vasectomy',
  fam_standard_days: 'Standard Days method', fam_lam: 'LAM', fam_two_day: 'Two Day method',
  postpartum_fp_timing: 'Post-partum FP timing', post_abortion_fp_timing: 'Post-abortion FP timing',
  implant_removal_reason: 'Implant removal reason', implant_removal_timing: 'Implant removal timing',
  iud_removal_reason: 'IUD removal reason', iud_removal_timing: 'IUD removal timing',
  side_effects: 'Side effects', cervical_screening_method: 'Cervical screening method',
  cervical_cancer_status: 'Cervical cancer status', cervical_cancer_treatment: 'Cervical cancer treatment',
  breast_cancer_screening: 'Breast cancer screening', screened_for_sti: 'Screened for STIs',
  referral_number: 'Referral number', referral_reason: 'Reason for referral', remarks: 'Remarks',
  // users and facilities
  full_name: 'Full name', email: 'Email', role: 'Role', is_active: 'Active', assigned_facility: 'Facility', password: 'Password',
  name: 'Name', code: 'Code', level: 'Level', hsd: 'HSD', client_code_prefix: 'Client code prefix', uid: 'DHIS2 UID',
};

document.addEventListener('DOMContentLoaded', () => {
  if (!App.requireAuth()) return;
  App.initSidebar();

  const $ = (id) => document.getElementById(id);
  const esc = (s) => App.escapeHtml(s);
  const role = App.user && App.user.role;
  const multiFacility = ['superadmin', 'district_biostatistician'].includes(role);

  const fieldLabel = (key) => AUDIT_FIELDS[key] || (key.charAt(0).toUpperCase() + key.slice(1)).replace(/_/g, ' ');
  const actionOf = (code) => AUDIT_ACTIONS[code] || { label: fieldLabel(String(code || 'Unknown').toLowerCase()), icon: 'ph-circle', tone: 'neutral' };
  const entityLabel = (code) => (AUDIT_ENTITIES[code] || {}).label || fieldLabel(code || 'record');

  let loadSeq = 0;
  let lastTotal = 0;
  const details = new Map(); // entry id → loaded detail
  const entries = new Map(); // entry id → list row

  if (multiFacility) document.querySelectorAll('.aud-col-facility').forEach(el => { el.hidden = false; });
  const scopeNote = $('auditScope');
  if (role === 'district_biostatistician' && App.user.district) scopeNote.textContent = `Showing activity for ${App.user.district} district.`;
  else if (role === 'facility_admin' && App.user.facility) scopeNote.textContent = `Showing activity for ${App.user.facility.name}.`;
  scopeNote.hidden = !scopeNote.textContent;

  const actionOptions = (counts = {}) => Object.entries(AUDIT_ACTIONS).map(([value, a]) => ({ value, label: a.label, keywords: a.keywords, count: counts[value] }));

  const kit = FilterKit.mount($('filters'), {
    id: 'audit',
    search: { placeholder: 'Search user, record, detail or IP address', label: 'Search audit logs', param: 'search' },
    noun: ['entry', 'entries'],
    perDefault: 50,
    viewExample: 'e.g. Failed sign-ins this month',
    fields: [
      { key: 'date', type: 'date', label: 'Date' },
      { key: 'action', type: 'multi', label: 'Action', options: actionOptions(),
        help: 'Counts are for the other filters you have set.' },
      { key: 'entity', type: 'multi', label: 'Record type', options: Object.entries(AUDIT_ENTITIES).map(([value, e]) => ({ value, label: e.label, keywords: e.keywords })) },
      { key: 'user', type: 'select', label: 'User', param: 'user_id', anyLabel: 'Anyone', missingLabel: 'Selected user', noun: ['user', 'users'], icon: 'ph-user', load: loadUsers },
      { key: 'facility', type: 'select', label: 'Facility', param: 'facility_id', anyLabel: 'All facilities', missingLabel: 'Selected facility', hidden: !multiFacility,
        noun: ['facility', 'facilities'], icon: 'ph-hospital', load: () => App.facilities.options() },
      { key: 'sort', type: 'select', label: 'Order', chip: 'Order', isSort: true, anyLabel: 'Newest first', options: [['oldest', 'Oldest first']] },
    ],
    // The summary endpoint ignores "action" so it can count every action; apply it here.
    count: async (params, draft) => {
      const sum = (await App.api('GET', '/audit-logs/summary?' + params)).data;
      if (!draft.action.length) return sum.total;
      return sum.by_action.filter(a => draft.action.includes(a.action)).reduce((n, a) => n + a.total, 0);
    },
    onChange: () => load(),
  });
  /** Every user this account may see (the API pages at 100), for the "User" filter. */
  async function loadUsers() {
    const out = [];
    let page = 1, pages = 1;
    do {
      const res = await App.api('GET', `/users?per_page=100&sort=name&page=${page}`);
      out.push(...(res.data || []));
      pages = (res.meta && res.meta.total_pages) || 1;
      page += 1;
    } while (page <= pages && page <= 20);
    return out.map(u => ({ value: u.id, label: u.full_name || u.email, keywords: u.email, meta: App.roleLabel(u.role) }));
  }

  /* ---------- Formatting ---------- */
  const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
  const fullFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });
  const rel = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  function relative(d) {
    const s = Math.round((d - Date.now()) / 1000);
    const a = Math.abs(s);
    if (a < 45) return 'just now';
    if (a < 3600) return rel.format(Math.round(s / 60), 'minute');
    if (a < 86400) return rel.format(Math.round(s / 3600), 'hour');
    if (a < 86400 * 7) return rel.format(Math.round(s / 86400), 'day');
    return '';
  }

  /** "Chrome on Windows" from a user-agent string; '' when it says nothing useful. */
  function device(ua) {
    if (!ua) return '';
    let browser = '';
    if (/okhttp|Expo|ReactNative|Dalvik|CFNetwork/i.test(ua)) browser = 'Mobile app';
    else if (/Edg\//.test(ua)) browser = 'Edge';
    else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
    else if (/Firefox\//.test(ua)) browser = 'Firefox';
    else if (/Chrome\//.test(ua)) browser = 'Chrome';
    else if (/Safari\//.test(ua)) browser = 'Safari';
    else if (/curl|Postman|python|Go-http/i.test(ua)) browser = 'API client';
    let os = '';
    if (/Android/.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
    else if (/Windows/.test(ua)) os = 'Windows';
    else if (/Mac OS X|Macintosh/.test(ua)) os = 'macOS';
    else if (/Linux|X11/.test(ua)) os = 'Linux';
    return [browser, os].filter(Boolean).join(' on ');
  }

  function showValue(key, v) {
    if (v == null || v === '') return '<span class="aud-empty">Empty</span>';
    if (v === true) return 'Yes';
    if (v === false) return 'No';
    if (key === 'sex') return v === 'F' ? 'Female' : v === 'M' ? 'Male' : esc(v);
    if (key === 'age_group') return esc((App.AGE_GROUPS.find(g => g.value === v) || {}).label || v);
    if (key === 'role') return esc(App.roleLabel(v));
    if (key === 'visit_date') return esc(FilterKit.fmtDate(v) || v);
    return esc(typeof v === 'object' ? JSON.stringify(v) : v);
  }

  /** What an entry is about, in one line. */
  function summary(e) {
    const a = e.action;
    if (e.entity === 'auth') {
      if (a === 'LOGIN_FAILED') return { main: 'Sign-in refused', sub: e.detail ? e.detail.replace(/^Failed login:\s*/i, 'Email tried: ') : '' };
      if (a === 'LOGIN') return { main: 'Signed in to FP Register', sub: '' };
      if (a === 'LOGOUT') return { main: 'Signed out', sub: '' };
      if (a === 'TOKEN_REFRESH') return { main: 'Session could not be renewed', sub: '' };
      return { main: e.detail || 'Account security', sub: '' };
    }
    if (e.entity === 'dhis2_sync') return { main: e.detail || `DHIS2 sync for ${e.entity_id}`, sub: '' };
    const main = `${entityLabel(e.entity)}${e.detail ? ' · ' + e.detail.replace(/^(Created|Updated|Deleted|Deactivated) (user|facility):\s*/i, '') : ''}`;
    let sub = '';
    if (a === 'UPDATE' || a === 'ADMIN_ACTION') {
      const fields = (e.changed_fields || []).map(fieldLabel);
      if (fields.length) sub = 'Changed ' + (fields.length > 3 ? `${fields.slice(0, 3).join(', ')} and ${fields.length - 3} more` : fields.join(', '));
      else if (a === 'UPDATE' && e.has_values) sub = 'Saved with no changes';
      if (/^Deactivated/i.test(e.detail || '')) sub = 'Account deactivated';
    }
    return { main, sub };
  }

  function badge(code) {
    const a = actionOf(code);
    const [bg, fg] = AUDIT_TONES[a.tone] || AUDIT_TONES.neutral;
    return `<span class="fp-badge" style="background:var(${bg});color:var(${fg})"><i class="ph ${a.icon} fp-icon" aria-hidden="true"></i>${esc(a.label)}</span>`;
  }

  function whoHtml(e) {
    if (!e.user) {
      return `<span class="aud-who"><span class="fp-avatar aud-avatar aud-avatar--none" aria-hidden="true"><i class="ph ph-user" aria-hidden="true"></i></span>
        <span class="aud-who__text"><span class="aud-who__name fp-muted">${e.action === 'LOGIN_FAILED' ? 'Not signed in' : 'Unknown user'}</span></span></span>`;
    }
    const name = e.user.full_name || e.user.email;
    const state = e.user.removed ? ' · removed' : !e.user.is_active ? ' · deactivated' : '';
    return `<span class="aud-who" title="${esc(e.user.email)}"><span class="fp-avatar aud-avatar" aria-hidden="true">${esc(App.initials(name))}</span>
      <span class="aud-who__text"><span class="aud-who__name">${esc(name)}</span><span class="aud-who__role">${esc(App.roleLabel(e.user.role) + state)}</span></span></span>`;
  }

  const colCount = () => document.querySelectorAll('.aud-table thead th:not([hidden])').length;

  function rowHtml(e) {
    const d = new Date(e.created_at);
    const sum = summary(e);
    const ago = relative(d);
    const dev = device(e.user_agent);
    const did = `aud-d-${e.id}`;
    return `<tr data-clickable="true" data-id="${esc(e.id)}">
      <td class="aud-when"><time datetime="${esc(e.created_at)}" title="${esc(fullFmt.format(d))}"><span class="aud-when__date">${esc(dateFmt.format(d))}, ${esc(timeFmt.format(d))}</span>${ago ? `<span class="aud-sub">${esc(ago)}</span>` : ''}</time></td>
      <td class="aud-c-who">${whoHtml(e)}</td>
      <td class="aud-c-action">${badge(e.action)}</td>
      <td class="aud-what"><span class="aud-what__main">${esc(sum.main)}</span>${sum.sub ? `<span class="aud-sub">${esc(sum.sub)}</span>` : ''}</td>
      ${multiFacility ? `<td class="aud-col-wide">${e.facility ? esc(e.facility.name) : '<span class="fp-muted">–</span>'}</td>` : ''}
      <td class="aud-col-wide aud-where"><span>${e.ip_address ? esc(e.ip_address) : '<span class="fp-muted">–</span>'}</span>${dev ? `<span class="aud-sub">${esc(dev)}</span>` : ''}</td>
      <td class="fp-num sub-row-actions"><button type="button" class="fp-iconbtn fp-iconbtn--sm fp-iconbtn--ghost aud-toggle" aria-expanded="false" aria-controls="${did}" aria-label="Details of ${esc(actionOf(e.action).label)}: ${esc(sum.main)}"><i class="ph ph-caret-down fp-icon" aria-hidden="true"></i></button></td>
    </tr>`;
  }

  /* ---------- Details ---------- */
  function metaHtml(e, d) {
    const when = new Date(e.created_at);
    const dev = device(e.user_agent);
    const rows = [];
    const add = (k, v) => { if (v) rows.push(`<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`); };
    add('When', esc(fullFmt.format(when)));
    if (e.user) {
      add('Who', `${esc(e.user.full_name || e.user.email)}<span class="aud-sub">${esc(e.user.email)} · ${esc(App.roleLabel(e.user.role))}${e.user.removed ? ' · account removed' : !e.user.is_active ? ' · account deactivated' : ''}</span>`);
    } else {
      add('Who', e.action === 'LOGIN_FAILED' ? 'Nobody was signed in' : 'Unknown user');
    }
    if (e.facility) add('Facility', `${esc(e.facility.name)}<span class="aud-sub">${esc([e.facility.level, e.facility.district && e.facility.district + ' district', e.facility.code].filter(Boolean).join(' · '))}</span>`);
    add('IP address', e.ip_address ? `<span class="aud-code">${esc(e.ip_address)}</span>` : '');
    add('Device', (dev ? esc(dev) : '') + (e.user_agent ? `<span class="aud-sub aud-ua">${esc(e.user_agent)}</span>` : ''));
    let record = esc(entityLabel(e.entity));
    if (e.entity_id && e.entity !== 'auth') record += `<span class="aud-sub aud-code">${esc(e.entity_id)}</span>`;
    add('Record', record);
    add('Log entry', `<span class="aud-code">${esc(e.id)}</span>`);

    let open = '';
    if (d && d.entity_exists) {
      const href = e.entity === 'fp_registration' ? `${APP_BASE}/submission/${encodeURIComponent(e.entity_id)}` : e.entity === 'user' ? `${APP_BASE}/admin/users` : e.entity === 'facility' ? `${APP_BASE}/admin/facilities` : '';
      const text = e.entity === 'fp_registration' ? 'Open this register entry' : e.entity === 'user' ? 'Go to users' : 'Go to facilities';
      if (href) open = `<a class="fp-btn fp-btn--secondary fp-btn--sm" style="text-decoration:none" href="${href}"><i class="ph ph-arrow-square-out fp-icon" aria-hidden="true" style="font-size:var(--icon-16)"></i>${text}</a>`;
    } else if (d && e.entity === 'fp_registration' && e.entity_id) {
      open = '<p class="fp-help">This register entry has since been deleted.</p>';
    }
    return `<dl class="aud-meta">${rows.join('')}</dl>
      <div class="aud-detail__actions">${open}<button type="button" class="fp-btn fp-btn--ghost fp-btn--sm" data-copy="${esc(e.id)}"><i class="ph ph-copy fp-icon" aria-hidden="true" style="font-size:var(--icon-16)"></i>Copy details</button></div>`;
  }

  function changesHtml(e, d) {
    if (d.changes && d.changes.length) {
      return `<h3 class="aud-detail__title">What changed <span class="fp-muted">${d.changes.length} field${d.changes.length === 1 ? '' : 's'}</span></h3>
        <div class="aud-diff-wrap"><table class="aud-diff">
          <thead><tr><th scope="col">Field</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
          <tbody>${d.changes.map(c => `<tr><th scope="row">${esc(fieldLabel(c.field))}</th><td class="aud-old">${showValue(c.field, c.old)}</td><td class="aud-new">${showValue(c.field, c.new)}</td></tr>`).join('')}</tbody>
        </table></div>`;
    }
    const keys = d.values ? Object.keys(d.values) : [];
    if (keys.length) {
      // Follow the order of the entry form where the field is known.
      const order = Object.keys(AUDIT_FIELDS);
      keys.sort((a, b) => (order.indexOf(a) < 0 ? 999 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 999 : order.indexOf(b)));
      return `<h3 class="aud-detail__title">${e.action === 'DELETE' ? 'Values when it was deleted' : 'Values recorded'} <span class="fp-muted">${keys.length} field${keys.length === 1 ? '' : 's'}</span></h3>
        <dl class="aud-values">${keys.map(k => `<div><dt>${esc(fieldLabel(k))}</dt><dd>${showValue(k, d.values[k])}</dd></div>`).join('')}</dl>
        <p class="fp-help">Fields left empty are not listed.</p>`;
    }
    if (e.action === 'UPDATE' && e.has_values) return '<h3 class="aud-detail__title">What changed</h3><p class="aud-note">The record was saved again with the same values.</p>';
    const note = {
      VIEW: 'Opening a record is logged, but nothing in it was changed.',
      LOGIN: 'A successful sign-in. No record was changed.',
      LOGOUT: 'The user signed out. No record was changed.',
      LOGIN_FAILED: 'The email or password was wrong, or the account is deactivated. Several of these in a row from one address can mean someone is guessing a password.',
      TOKEN_REFRESH: 'A browser or app tried to renew an expired session and was refused.',
    }[e.action] || (e.detail ? e.detail : 'No field values were recorded for this action.');
    return `<h3 class="aud-detail__title">About this entry</h3><p class="aud-note">${esc(note)}</p>`;
  }

  function detailInner(e, d) {
    return `<div class="aud-detail__grid"><div class="aud-detail__main">${changesHtml(e, d)}</div><div class="aud-detail__side"><h3 class="aud-detail__title">Request</h3>${metaHtml(e, d)}</div></div>`;
  }

  async function toggle(tr, force) {
    const id = tr.dataset.id;
    const e = entries.get(id);
    const btn = tr.querySelector('.aud-toggle');
    const did = `aud-d-${id}`;
    let row = document.getElementById(did);
    const open = force != null ? force : !row;
    if (!open) {
      row?.remove();
      btn.setAttribute('aria-expanded', 'false');
      tr.removeAttribute('aria-selected');
      return;
    }
    if (row) return;
    row = document.createElement('tr');
    row.id = did;
    row.className = 'aud-detail';
    row.innerHTML = `<td colspan="${colCount()}"><div class="aud-detail__body" aria-busy="true">
      <div class="aud-detail__grid"><div class="aud-detail__main"><span class="fp-skeleton" style="width:140px;height:var(--space-4)"></span><span class="fp-skeleton" style="width:90%;height:var(--space-4);margin-top:var(--space-3)"></span><span class="fp-skeleton" style="width:70%;height:var(--space-4);margin-top:var(--space-2)"></span></div>
      <div class="aud-detail__side"><h3 class="aud-detail__title">Request</h3>${metaHtml(e, null)}</div></div></div></td>`;
    tr.after(row);
    btn.setAttribute('aria-expanded', 'true');
    tr.setAttribute('aria-selected', 'true');
    const body = row.querySelector('.aud-detail__body');
    try {
      let d = details.get(id);
      if (!d) {
        d = (await App.api('GET', '/audit-logs/' + encodeURIComponent(id))).data;
        details.set(id, d);
      }
      if (!row.isConnected) return;
      body.innerHTML = detailInner(e, d);
    } catch {
      if (!row.isConnected) return;
      body.querySelector('.aud-detail__main').innerHTML = `<h3 class="aud-detail__title">What changed</h3>
        <p class="fp-note fp-note--danger" role="alert"><i class="ph ph-warning-circle fp-icon" aria-hidden="true"></i>Couldn’t load the recorded values.</p>
        <button type="button" class="fp-btn fp-btn--secondary fp-btn--sm" data-retry="${esc(id)}"><i class="ph ph-arrow-clockwise fp-icon" aria-hidden="true" style="font-size:var(--icon-16)"></i>Try again</button>`;
    } finally {
      body.removeAttribute('aria-busy');
    }
  }

  $('auditBody').addEventListener('click', async (ev) => {
    const act = ev.target.closest('[data-empty]')?.dataset.empty;
    if (act === 'clear') { kit.clear(); return; }
    if (act === 'retry') { load(); return; }

    const copy = ev.target.closest('[data-copy]');
    if (copy) {
      const id = copy.dataset.copy;
      const payload = JSON.stringify(details.get(id) || entries.get(id), null, 2);
      try {
        await navigator.clipboard.writeText(payload);
        App.showToast('Entry details copied.', 'success');
      } catch {
        App.showToast('Couldn’t copy. Your browser blocked clipboard access.', 'error');
      }
      return;
    }
    const retry = ev.target.closest('[data-retry]');
    if (retry) {
      const tr = document.querySelector(`#auditBody tr[data-id="${CSS.escape(retry.dataset.retry)}"]`);
      await toggle(tr, false);
      toggle(tr, true);
      return;
    }
    if (ev.target.closest('.aud-detail')) return; // text in the details stays selectable
    const tr = ev.target.closest('tr[data-id]');
    if (tr && (ev.target.closest('.aud-toggle') || !ev.target.closest('a, button'))) toggle(tr);
  });

  /* ---------- Loading ---------- */
  function skeleton() {
    const w = ['120px', '150px', '84px', '220px', ...(multiFacility ? ['120px'] : []), '110px', '24px'];
    return `<tr aria-hidden="true">${w.map(x => `<td><span class="fp-skeleton" style="width:${x};height:var(--space-4)"></span></td>`).join('')}</tr>`.repeat(8);
  }

  async function load() {
    const seq = ++loadSeq;
    const tbody = $('auditBody');
    tbody.setAttribute('aria-busy', 'true');
    tbody.innerHTML = skeleton();
    const params = kit.params();
    params.set('page', kit.state.page);
    params.set('per_page', kit.state.per);
    const summaryReq = App.api('GET', '/audit-logs/summary?' + kit.params()).catch(() => null);
    try {
      const data = await App.api('GET', '/audit-logs?' + params);
      if (seq !== loadSeq) return;
      const items = (data && data.data) || [];
      const meta = (data && data.meta) || { total: 0, page: 1, per_page: Number(kit.state.per), total_pages: 0 };
      if (kit.pageOutOfRange(items, meta)) return;

      lastTotal = meta.total || 0;
      $('totalCount').textContent = lastTotal.toLocaleString();
      kit.setTotal(lastTotal);
      $('exportBtn').disabled = lastTotal === 0;
      $('exportHelp').textContent = lastTotal === 0 ? 'Nothing to export: no entries match the filters' : `Export all ${lastTotal.toLocaleString()} matching entries`;
      entries.clear();
      items.forEach(e => entries.set(e.id, e));
      if (items.length) tbody.innerHTML = items.map(rowHtml).join('');
      else if (kit.hasFilters()) {
        tbody.innerHTML = FilterKit.emptyState({ kind: 'filtered', colspan: colCount(), title: 'No matching entries',
          body: 'Nothing in the audit log matches these filters. Try a wider date range or remove a filter.',
          action: '<button type="button" class="fp-btn fp-btn--secondary" data-empty="clear">Clear filters</button>' });
      } else {
        tbody.innerHTML = FilterKit.emptyState({ kind: 'none', colspan: colCount(), title: 'Nothing logged yet',
          body: 'Sign-ins, new and changed register entries, and account changes will be listed here.' });
      }
      kit.renderPager($('pager'), meta);
    } catch (err) {
      if (seq !== loadSeq) return;
      tbody.innerHTML = FilterKit.emptyState({ kind: 'error', colspan: colCount(), title: 'Couldn’t load the audit log',
        body: (err && err.message) || 'Check your connection, then try again.',
        action: '<button type="button" class="fp-btn fp-btn--secondary" data-empty="retry"><i class="ph ph-arrow-clockwise fp-icon" aria-hidden="true" style="font-size:var(--icon-16)"></i>Try again</button>' });
      $('pager').hidden = true;
    } finally {
      if (seq === loadSeq) tbody.removeAttribute('aria-busy');
    }
    const sum = await summaryReq;
    if (seq === loadSeq && sum && sum.data) {
      const counts = Object.fromEntries(sum.data.by_action.map(a => [a.action, a.total]));
      kit.setOptions('action', actionOptions(Object.fromEntries(Object.keys(AUDIT_ACTIONS).map(k => [k, counts[k] || 0]))));
    }
  }

  /* ---------- Export ---------- */
  $('exportBtn').addEventListener('click', async () => {
    const btn = $('exportBtn');
    if (btn.getAttribute('aria-busy') === 'true') return;
    const MAX = 5000;
    btn.setAttribute('aria-busy', 'true');
    const label = btn.querySelector('.btn-label');
    const icon = btn.querySelector('i');
    icon.className = 'ph ph-circle-notch fp-icon fp-spinner';
    label.textContent = 'Exporting…';
    try {
      const rows = [];
      let page = 1, pages = 1;
      do {
        const p = kit.params();
        p.set('page', page);
        p.set('per_page', 100);
        const res = await App.api('GET', '/audit-logs?' + p);
        rows.push(...(res.data || []));
        pages = (res.meta && res.meta.total_pages) || 1;
        page += 1;
      } while (page <= pages && rows.length < MAX);
      const head = ['Time', 'User', 'Email', 'Role', 'Action', 'Record type', 'Record ID', 'Detail', 'Fields changed', 'Facility', 'IP address', 'Device', 'User agent', 'Log entry'];
      FilterKit.downloadCsv(`fp-audit-log-${App.localDate()}.csv`, head, rows.slice(0, MAX).map(e => [
        e.created_at, e.user ? e.user.full_name : '', e.user ? e.user.email : '', e.user ? App.roleLabel(e.user.role) : '',
        actionOf(e.action).label, entityLabel(e.entity), e.entity_id || '', e.detail || '', (e.changed_fields || []).map(fieldLabel).join('; '),
        e.facility ? e.facility.name : '', e.ip_address || '', device(e.user_agent), e.user_agent || '', e.id,
      ]));
      App.showToast(rows.length > MAX ? `Exported the first ${MAX.toLocaleString()} entries. Narrow the filters to export the rest.` : `Exported ${Math.min(rows.length, MAX).toLocaleString()} entries.`, rows.length > MAX ? 'warning' : 'success');
    } catch {
      App.showToast('Export failed. Try again.', 'error');
    } finally {
      btn.removeAttribute('aria-busy');
      icon.className = 'ph ph-download-simple fp-icon';
      label.textContent = 'Export CSV';
    }
  });

  // A filter restored from the link needs its options so the chip can show a name
  if (kit.state.user) kit.ensureOptions('user');
  if (kit.state.facility) kit.ensureOptions('facility');
  load();
});

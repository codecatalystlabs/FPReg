/* Submissions — the register's list of entries.
   Filtering, chips, the drawer, saved views and paging come from FilterKit
   (filters.js); this file describes the filters and draws the table. */

const METHOD_GROUPS = [
  { label: 'Pills', options: [['COC', 'COC'], ['POP', 'POP'], ['ECP', 'ECP']] },
  { label: 'Condoms', options: [['MC', 'Male condom'], ['FC', 'Female condom']] },
  { label: 'Injectables', options: [['DMPA_IM', 'DMPA-IM'], ['DMPA_SC', 'DMPA-SC']] },
  { label: 'Implants', options: [['IMP3', 'Implant, 3 years'], ['IMP5', 'Implant, 5 years']] },
  { label: 'IUDs', options: [{ value: 'IUD_CU', label: 'Copper-T', keywords: 'iud' }, { value: 'IUD_H3', label: 'Hormonal, 3 years', keywords: 'iud' }, { value: 'IUD_H5', label: 'Hormonal, 5 years', keywords: 'iud' }] },
  { label: 'Permanent', options: [['TL', 'Tubal ligation'], ['VAS', 'Vasectomy']] },
  { label: 'Fertility awareness', options: [['SDM', 'Standard Days'], ['LAM', 'LAM'], ['TDM', 'Two Day']] },
];

const HTS_FALLBACK = [['NEG', 'Negative'], ['POS', 'Positive'], ['INC', 'Inconclusive'], ['UKN', 'Unknown']];
const HTS_NONE = ['NONE', 'Not recorded'];

// Links saved before the form recorded age groups carried an age range.
const LEGACY_AGE_RANGES = { '10-14': '<15', '-14': '<15', '0-14': '<15', '15-19': '15-19', '20-24': '20-24', '25-49': '25-49', '50-': '50+', '50-120': '50+' };

document.addEventListener('DOMContentLoaded', () => {
  if (!App.requireAuth()) return;
  App.initSidebar();

  const $ = (id) => document.getElementById(id);
  const esc = (s) => App.escapeHtml(s);
  const role = App.user && App.user.role;
  const multiFacility = ['superadmin', 'district_biostatistician'].includes(role);
  const canEnter = role !== 'reviewer';
  const fmt = FilterKit.fmtDate;

  let htsOptions = HTS_FALLBACK;
  let facilities = null;
  let loadSeq = 0;
  let lastTotal = 0;

  if (multiFacility) document.querySelectorAll('.submissions-facility-col').forEach(el => { el.hidden = false; });

  const kit = FilterKit.mount($('filters'), {
    id: 'submissions',
    search: { placeholder: 'Search name, client number, NIN or phone', label: 'Search submissions', param: 'search' },
    noun: ['result', 'results'],
    viewExample: 'e.g. Adolescents this month',
    fields: [
      { key: 'date', type: 'date', label: 'Visit date' },
      { key: 'type', type: 'choice', place: 'bar', label: 'Client type', param: 'visit_type', anyLabel: 'All', anyCount: 'total',
        options: [{ value: 'new', label: 'New', count: 'new_users', keywords: 'new users' }, { value: 'revisit', label: 'Revisit', count: 'revisits', keywords: 'revisits' }] },
      { key: 'sex', type: 'choice', label: 'Sex', section: 'Client', options: [['F', 'Female'], ['M', 'Male']] },
      { key: 'visitor', type: 'choice', label: 'Registered or visitor', chip: 'Client', section: 'Client',
        options: [{ value: 'exclude', label: 'Registered', keywords: 'client number' }, { value: 'only', label: 'Visitors', keywords: 'visitor' }] },
      { key: 'named', type: 'choice', label: 'Client name', section: 'Client', options: [['yes', 'Recorded'], { value: 'no', label: 'Not recorded', keywords: 'unnamed no name' }] },
      { key: 'age_group', type: 'multi', label: 'Age group', help: 'The HMIS age groups used in the monthly report.',
        options: App.AGE_GROUPS.map(g => ({ value: g.value, label: g.label, keywords: g.short + ' age years' })) },
      { key: 'method', type: 'multi', label: 'FP method provided', chip: 'Method', groups: METHOD_GROUPS,
        help: 'Shows clients who received any of the selected methods.' },
      { key: 'hts', type: 'multi', label: 'HIV testing (HTS)', chip: 'HTS', options: [...HTS_FALLBACK, HTS_NONE] },
      { key: 'counseled', type: 'choice', label: 'FP counseling', chip: 'Counseling', section: 'Services', options: [['yes', 'Given'], ['no', 'Not given']] },
      { key: 'switching', type: 'flag', label: 'Switched method', section: 'Services', keywords: 'switching' },
      { key: 'side_effects', type: 'flag', label: 'Side effects reported', section: 'Services' },
      { key: 'referred', type: 'flag', label: 'Referred', section: 'Services', keywords: 'referral' },
      { key: 'facility', type: 'select', label: 'Facility', param: 'facility_id', anyLabel: 'All facilities', missingLabel: 'Selected facility', hidden: !multiFacility },
      { key: 'mine', type: 'choice', label: 'Recorded by', section: 'Recorded by and order', anyLabel: 'Anyone',
        options: [{ value: '1', label: 'Me', keywords: 'my entries mine' }], toParams: (v, p) => p.set('created_by', 'me') },
      { key: 'sort', type: 'select', label: 'Sort by', chip: 'Sort', section: 'Recorded by and order', isSort: true, anyLabel: 'Newest visit first',
        options: [['visit_asc', 'Oldest visit first'], ['name_asc', 'Name, A to Z'], ['age_asc', 'Age group, youngest first'], ['age_desc', 'Age group, oldest first'], ['recent', 'Most recently recorded']] },
    ],
    legacy(p) {
      if (!p.has('age_min') && !p.has('age_max')) return;
      const band = LEGACY_AGE_RANGES[`${p.get('age_min') || ''}-${p.get('age_max') || ''}`];
      if (band && !p.get('age_group')) p.set('age_group', band);
      p.delete('age_min');
      p.delete('age_max');
    },
    // The summary endpoint ignores the client type, so one call serves every tab.
    count: async (params, draft) => {
      const sum = (await App.api('GET', '/registrations/summary?' + params)).data || {};
      return draft.type === 'new' ? sum.new_users : draft.type === 'revisit' ? sum.revisits : sum.total;
    },
    onOpen: () => { if (multiFacility && !facilities) loadFacilities(); },
    onChange: () => { syncSortHeaders(); load(); },
  });

  /* ---------- Sortable headers ---------- */
  const SORT_CYCLE = { visit: ['', 'visit_asc'], name: ['name_asc', ''], age: ['age_asc', 'age_desc'] };
  function syncSortHeaders() {
    document.querySelectorAll('th[data-sort-key]').forEach(th => {
      const key = th.dataset.sortKey;
      const s = kit.state.sort || '';
      let dir = 'none';
      if (key === 'visit' && (s === '' || s === 'visit_desc')) dir = 'descending';
      if (key === 'visit' && s === 'visit_asc') dir = 'ascending';
      if (key === 'name' && s === 'name_asc') dir = 'ascending';
      if (key === 'age' && s === 'age_asc') dir = 'ascending';
      if (key === 'age' && s === 'age_desc') dir = 'descending';
      th.setAttribute('aria-sort', dir);
      th.querySelector('i').className = 'ph fp-icon ' + (dir === 'ascending' ? 'ph-arrow-up' : dir === 'descending' ? 'ph-arrow-down' : 'ph-arrows-down-up');
    });
  }
  document.querySelectorAll('th[data-sort-key] button').forEach(btn => btn.addEventListener('click', () => {
    const [first, second] = SORT_CYCLE[btn.closest('th').dataset.sortKey];
    kit.set({ sort: (kit.state.sort || '') === first ? second : first });
  }));

  /* ---------- Options loaded from the server ---------- */
  async function loadFacilities() {
    facilities = [];
    try {
      const res = await App.api('GET', '/facilities?per_page=1000');
      facilities = (res.data || []).map(f => ({ value: f.id, label: f.name + (f.code ? ` (${f.code})` : ''), keywords: f.district || '' }))
        .sort((a, b) => a.label.localeCompare(b.label));
      kit.setOptions('facility', facilities);
    } catch { /* the select keeps "All facilities" */ }
  }
  async function loadOptionSets() {
    try {
      const res = await App.api('GET', '/option-sets');
      const list = res && res.data && res.data.hts_code;
      if (Array.isArray(list) && list.length) {
        htsOptions = list.map(o => [o.code, o.label]);
        kit.setOptions('hts', [...htsOptions, HTS_NONE]);
      }
    } catch { /* keep fallback labels */ }
  }

  /* ---------- Loading & rendering ---------- */
  const colCount = () => document.querySelectorAll('.sub-table thead th:not([hidden])').length;

  function skeleton() {
    const w = ['24px', '104px', '140px', ...(multiFacility ? ['120px'] : []), '16px', '48px', '88px', '56px', '40px', '96px', '32px'];
    const row = `<tr aria-hidden="true">${w.map((x, i) => `<td${i === 0 ? ' class="fp-num"' : ''}><span class="fp-skeleton" style="width:${x};height:var(--space-4);${i === 0 ? 'margin-left:auto' : ''}"></span></td>`).join('')}</tr>`;
    return row.repeat(8);
  }

  function emptyRow(kind, msg) {
    if (kind === 'filtered') {
      return FilterKit.emptyState({ kind, colspan: colCount(), title: 'No matching registrations',
        body: kit.state.q ? 'Check the spelling, or search by client number or NIN.' : 'No entries match these filters. Try widening the date range or removing a filter.',
        action: '<button type="button" class="fp-btn fp-btn--secondary" data-empty="clear">Clear filters</button>' });
    }
    if (kind === 'error') {
      return FilterKit.emptyState({ kind, colspan: colCount(), title: 'Couldn’t load submissions', body: msg || 'Check your connection, then try again.',
        action: '<button type="button" class="fp-btn fp-btn--secondary" data-empty="retry"><i class="ph ph-arrow-clockwise fp-icon" aria-hidden="true" style="font-size:var(--icon-16)"></i>Try again</button>' });
    }
    return FilterKit.emptyState({ kind, colspan: colCount(), title: 'No entries yet', body: 'Registrations will appear here as they’re saved.',
      action: canEnter ? `<a class="fp-btn fp-btn--primary" style="text-decoration:none" href="${APP_BASE}/register"><i class="ph ph-plus fp-icon" aria-hidden="true" style="font-size:var(--icon-16)"></i>New registration</a>` : '' });
  }
  $('subBody').addEventListener('click', (e) => {
    const act = e.target.closest('[data-empty]')?.dataset.empty;
    if (act === 'clear') { kit.clear(); return; }
    if (act === 'retry') { load(); return; }
    const tr = e.target.closest('tr[data-href]');
    if (tr && !e.target.closest('a, button')) window.location.href = tr.dataset.href;
  });

  function typeBadge(r) {
    const b = r.is_new_user
      ? '<span class="fp-badge" style="background:var(--badge-success-bg);color:var(--badge-success-fg)">New</span>'
      : '<span class="fp-badge" style="background:var(--badge-warning-bg);color:var(--badge-warning-fg)">Revisit</span>';
    return r.is_visitor ? b + ' <span class="fp-badge" style="background:var(--badge-neutral-bg);color:var(--badge-neutral-fg)">Visitor</span>' : b;
  }
  const htsLabel = (code) => {
    if (!code) return '<span class="fp-muted">–</span>';
    const l = Object.fromEntries(htsOptions)[code];
    return `<span title="${esc(l || code)}">${esc(l || code)}</span>`;
  };

  function rowHtml(r) {
    const name = App.clientName(r, '');
    const href = `${APP_BASE}/submission/${encodeURIComponent(r.id)}`;
    // Entries may be recorded without a name; the client number then identifies the row.
    const who = name || r.client_number || `entry ${r.serial_number}`;
    return `<tr data-clickable="true" data-href="${href}">
      <td class="fp-num fp-muted">${esc(r.serial_number)}</td>
      <td class="fp-strong">${r.client_number ? esc(r.client_number) : '<span class="sub-visitor">Visitor</span>'}</td>
      <td class="sub-name">${name ? `<span class="sub-name__primary">${esc(name)}</span>` : '<span class="fp-muted">Name not recorded</span>'}</td>
      ${multiFacility ? `<td>${esc(r.facility ? r.facility.name : '–')}</td>` : ''}
      <td>${esc(r.sex)}</td>
      <td>${esc(App.ageLabel(r))}</td>
      <td>${esc(fmt(r.visit_date))}</td>
      <td>${typeBadge(r)}</td>
      <td>${htsLabel(r.hts_code)}</td>
      <td>${r.phone_number ? esc(r.phone_number) : '<span class="fp-muted">–</span>'}</td>
      <td class="fp-num sub-row-actions">
        <span class="fp-tip fp-tip--end"><a class="fp-iconbtn fp-iconbtn--sm fp-iconbtn--ghost" href="${href}" aria-label="View ${esc(who)}"><i class="ph ph-eye fp-icon" aria-hidden="true"></i></a><span class="fp-tip__bubble" role="tooltip">View registration</span></span>
      </td>
    </tr>`;
  }

  async function load() {
    const seq = ++loadSeq;
    const tbody = $('subBody');
    tbody.setAttribute('aria-busy', 'true');
    tbody.innerHTML = skeleton();
    const params = kit.params();
    params.set('page', kit.state.page);
    params.set('per_page', kit.state.per);

    const summaryReq = App.api('GET', '/registrations/summary?' + kit.params()).catch(() => null);
    try {
      const data = await App.api('GET', '/registrations?' + params);
      if (seq !== loadSeq) return;
      const items = (data && data.data) || [];
      const meta = (data && data.meta) || { total: 0, page: 1, per_page: Number(kit.state.per), total_pages: 0 };

      // Page out of range after a filter change (e.g. from a stale link) → jump to the last page.
      if (kit.pageOutOfRange(items, meta)) return;

      lastTotal = meta.total || 0;
      $('totalCount').textContent = lastTotal.toLocaleString();
      kit.setTotal(lastTotal);
      $('exportBtn').disabled = lastTotal === 0;
      $('exportHelp').textContent = lastTotal === 0 ? 'Nothing to export: no rows match the filters' : `Export all ${lastTotal.toLocaleString()} matching rows`;
      tbody.innerHTML = items.length ? items.map(rowHtml).join('') : emptyRow(kit.hasFilters() ? 'filtered' : 'none');
      kit.renderPager($('pager'), meta);
    } catch (err) {
      if (seq !== loadSeq) return;
      tbody.innerHTML = emptyRow('error', err && (err.message || err.error) ? (err.message || err.error) : '');
      $('pager').hidden = true;
    } finally {
      if (seq === loadSeq) tbody.removeAttribute('aria-busy');
    }
    const sum = await summaryReq;
    if (seq === loadSeq) kit.setCounts(sum && sum.data);
  }

  /* ---------- Export (every matching row, not just this page) ---------- */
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
        const res = await App.api('GET', '/registrations?' + p);
        rows.push(...(res.data || []));
        pages = (res.meta && res.meta.total_pages) || 1;
        page += 1;
      } while (page <= pages && rows.length < MAX);
      const head = ['S/N', 'Client number', 'Surname', 'Given name', 'Facility', 'Sex', 'Age group', 'Visit date', 'Type', 'Visitor', 'HTS', 'Phone', 'NIN', 'Village', 'Parish', 'Subcounty', 'District'];
      FilterKit.downloadCsv(`fp-submissions-${App.localDate()}.csv`, head, rows.slice(0, MAX).map(r => [
        r.serial_number, r.client_number || '', r.surname, r.given_name, r.facility ? r.facility.name : '', r.sex, r.age_group || '', r.visit_date,
        r.is_new_user ? 'New' : 'Revisit', r.is_visitor ? 'Yes' : 'No', r.hts_code || '', r.phone_number || '', r.nin || '',
        r.village || '', r.parish || '', r.subcounty || '', r.district || '',
      ]));
      App.showToast(rows.length > MAX ? `Exported the first ${MAX.toLocaleString()} rows. Narrow the filters to export the rest.` : `Exported ${Math.min(rows.length, MAX).toLocaleString()} rows.`, rows.length > MAX ? 'warning' : 'success');
    } catch {
      App.showToast('Export failed. Try again.', 'error');
    } finally {
      btn.removeAttribute('aria-busy');
      icon.className = 'ph ph-download-simple fp-icon';
      label.textContent = 'Export CSV';
    }
  });

  /* ---------- Boot ---------- */
  loadOptionSets();
  if (multiFacility && kit.state.facility) loadFacilities();
  syncSortHeaders();
  load();
});

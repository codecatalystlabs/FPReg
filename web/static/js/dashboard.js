/* Dashboard: today's count and the last 14 days, then a report section whose
   period slicer scopes every visual below it, then today's latest entries.
   Every figure comes from the API. Each part loads, fails and retries on its
   own, and a chart value opens the register entries behind it. */
document.addEventListener('DOMContentLoaded', () => {
  if (!App.requireAuth()) return;
  App.initSidebar();

  const $ = (id) => document.getElementById(id);
  const esc = (v) => App.escapeHtml(v);
  const role = App.user && App.user.role;
  const canEnter = role !== 'reviewer';
  const multiFacility = ['superadmin', 'district_biostatistician'].includes(role);

  const now = new Date();
  const Y = now.getFullYear(), M = now.getMonth(), D = now.getDate();
  const day = (y, m, d) => new Date(y, m, d);
  const iso = (d) => App.localDate(d);
  const today = iso(now);
  const fmt = (d, opts) => d.toLocaleDateString('en-GB', opts);
  const num = Visuals.num;
  const n0 = (v) => Number(v) || 0;
  const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
  const sum = (rows, key) => rows.reduce((a, r) => a + r[key], 0);

  /** "1 – 29 November 2026", "1 September – 29 November 2026", and so on. */
  function rangeText(a, b) {
    const full = { day: 'numeric', month: 'long', year: 'numeric' };
    if (iso(a) === iso(b)) return fmt(a, full);
    if (a.getFullYear() !== b.getFullYear()) return `${fmt(a, full)} – ${fmt(b, full)}`;
    if (a.getMonth() !== b.getMonth()) return `${fmt(a, { day: 'numeric', month: 'long' })} – ${fmt(b, full)}`;
    return `${a.getDate()} – ${fmt(b, full)}`;
  }
  /** Submissions, filtered to the entries behind a chart value. */
  const entriesUrl = (from, to, extra) => `${APP_BASE}/submissions?` + new URLSearchParams({ preset: 'custom', from, to, ...extra });

  // Colour follows the entity: visit type keeps its two colours in every visual.
  const [C_NEW, C_REVISIT, C_FEMALE, C_MALE] = Visuals.COLORS;
  const VISIT_TYPE = { title: 'Visit type', items: [{ name: 'New users', color: C_NEW }, { name: 'Revisits', color: C_REVISIT }] };
  const byVisitType = (rows) => [
    { name: 'New users', color: C_NEW, values: rows.map(r => r.new_users) },
    { name: 'Revisits', color: C_REVISIT, values: rows.map(r => r.revisits) },
  ];
  const visitTypeTable = (first, rows, name) => ({
    head: [first, 'New users', 'Revisits', 'Total'],
    rows: rows.map(r => [name(r), r.new_users, r.revisits, r.total]),
    total: ['Total', sum(rows, 'new_users'), sum(rows, 'revisits'), sum(rows, 'total')],
  });
  const split = (r) => ({ total: n0(r && r.total), new_users: n0(r && r.new_users), revisits: n0(r && r.revisits) });
  const LOAD_FAILED = 'Check your connection, then try again.';

  /* ---- Today ---------------------------------------------------------- */
  $('todayLabel').textContent = fmt(now, { weekday: 'long', day: 'numeric', month: 'long' });
  $('todayLabel').dateTime = today;

  function setToday(d) {
    $('todayCount').textContent = num(d.total);
    $('todayCount').toggleAttribute('data-long', d.total > 99999);
    $('todayUnit').textContent = d.total === 1 ? 'entry recorded' : 'entries recorded';
    $('todaySplit').hidden = d.total === 0;
    $('todayEmpty').hidden = d.total > 0;
    $('todayCta').hidden = !canEnter;
    [['mixNew', d.new_users], ['mixRev', d.revisits], ['mixNone', 0]].forEach(([id, v]) => {
      $(id).style.flexGrow = v;
      $(id).hidden = v === 0;
    });
    $('newUsersCount').textContent = num(d.new_users);
    $('revisitsCount').textContent = num(d.revisits);
    $('mixBar').setAttribute('aria-label',
      `${plural(d.new_users, 'new user', 'new users')} and ${plural(d.revisits, 'revisit', 'revisits')} today`);
  }
  function todayFailed() {
    $('todayCount').textContent = '–';
    $('todayUnit').textContent = 'could not be loaded';
    $('todaySplit').hidden = true;
    $('todayEmpty').hidden = true;
  }

  /* ---- Time buckets ---------------------------------------------------- */
  /** Zero-filled buckets across [from, to]: one per day, per Monday-start week or per month. */
  function buckets(from, to, grain, rows) {
    const byDate = new Map((rows || []).map(r => [r.date, r]));
    const keyOf = (d) => {
      if (grain === 'month') return iso(d).slice(0, 7);
      if (grain === 'week') return iso(day(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));
      return iso(d);
    };
    const out = [];
    for (let d = new Date(from); d <= to; d = day(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      const key = keyOf(d);
      let b = out[out.length - 1];
      if (!b || b.key !== key) {
        b = { key, start: d, end: d, total: 0, new_users: 0, revisits: 0 };
        out.push(b);
      }
      b.end = d;
      const r = split(byDate.get(iso(d)));
      b.total += r.total;
      b.new_users += r.new_users;
      b.revisits += r.revisits;
    }
    return out;
  }
  const GRAIN = {
    day: {
      noun: 'day', axis: 'Visit date', column: 'Visit date',
      label: (b) => fmt(b.start, { day: 'numeric', month: 'short' }),
      tip: (b) => fmt(b.start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      cell: (b) => fmt(b.start, { day: 'numeric', month: 'short', year: 'numeric' }),
    },
    week: {
      noun: 'week', axis: 'Week starting', column: 'Week',
      label: (b) => fmt(b.start, { day: 'numeric', month: 'short' }),
      tip: (b) => rangeText(b.start, b.end),
      cell: (b) => rangeText(b.start, b.end),
    },
    month: {
      noun: 'month', axis: 'Month', column: 'Month',
      label: (b, i) => fmt(b.start, i === 0 || b.start.getMonth() === 0 ? { month: 'short', year: 'numeric' } : { month: 'short' }),
      tip: (b) => fmt(b.start, { month: 'long', year: 'numeric' }),
      cell: (b) => fmt(b.start, { month: 'long', year: 'numeric' }),
    },
  };
  const dateCategories = (rows, g) => rows.map((b, i) => ({
    label: g.label(b, i), tip: g.tip(b), href: b.total ? entriesUrl(iso(b.start), iso(b.end)) : null,
  }));

  /* ---- Last 14 days ---------------------------------------------------- */
  const DAYS = 14;
  const vDays = Visuals.mount('vDays');

  async function loadDays() {
    const from = day(Y, M, D - (DAYS - 1));
    vDays.loading();
    try {
      const res = await App.api('GET', `/registrations/stats?parts=by_date&date_from=${iso(from)}&date_to=${today}`);
      const rows = buckets(from, now, 'day', res.data && res.data.by_date);
      setToday(rows[rows.length - 1]);
      vDays.update({
        type: 'column',
        title: 'Entries by day and visit type',
        sub: `Last 14 days · ${rangeText(from, now)}`,
        describe: 'Stacked column chart of entries per day, split into new users and revisits.',
        legend: VISIT_TYPE,
        xTitle: 'Visit date', yTitle: 'Entries', xAnchor: 'end',
        categories: dateCategories(rows, GRAIN.day),
        series: byVisitType(rows),
        table: visitTypeTable('Visit date', rows.slice().reverse(), GRAIN.day.cell),
        file: 'entries-last-14-days',
        empty: sum(rows, 'total') ? null : {
          title: 'No entries in the last 14 days',
          text: 'Each day’s entries will show here as a column, split into new users and revisits.',
        },
      });
    } catch (e) {
      console.error(e);
      todayFailed();
      vDays.fail({ title: 'Couldn’t load the last 14 days', text: LOAD_FAILED, retry: loadDays });
    }
  }

  /* ---- Report: one period slicer, every visual below it ------------------ */
  const PERIODS = {
    this_month: { grain: 'day', range: () => [day(Y, M, 1), day(Y, M, D)] },
    last_month: { grain: 'day', range: () => [day(Y, M - 1, 1), day(Y, M, 0)] },
    '3m': { grain: 'week', range: () => [day(Y, M - 2, 1), day(Y, M, D)] },
    '12m': { grain: 'month', range: () => [day(Y, M - 11, 1), day(Y, M, D)] },
  };
  // The chosen period lives in the URL (?period=) so a link or a reload keeps it;
  // without one, the last choice in this browser applies.
  const PERIOD_KEY = 'fp.dash.period';
  const slicer = $('periodSlicer');
  let startPeriod = new URLSearchParams(location.search).get('period');
  if (!PERIODS[startPeriod]) {
    try { startPeriod = localStorage.getItem(PERIOD_KEY); } catch (e) { /* storage unavailable: start on this month */ }
  }
  if (PERIODS[startPeriod]) slicer.querySelector(`input[value="${startPeriod}"]`).checked = true;

  const CARDS = [
    { id: 'cardTotal', key: 'total', extra: {} },
    { id: 'cardNew', key: 'new_users', extra: { type: 'new' } },
    { id: 'cardRevisits', key: 'revisits', extra: { type: 'revisit' } },
    { id: 'cardVisitors', key: 'visitors', extra: { visitor: 'only' } },
  ];
  const vTrend = Visuals.mount('vTrend');
  const vSex = Visuals.mount('vSex');
  const vAge = Visuals.mount('vAge');
  const vMethods = Visuals.mount('vMethods');
  const vCounsel = Visuals.mount('vCounsel');
  const vHts = Visuals.mount('vHts');
  const vFacility = multiFacility ? Visuals.mount('vFacility') : null;
  const reportVisuals = [vTrend, vSex, vAge, vMethods, vCounsel, vHts].concat(vFacility || []);
  if (multiFacility) {
    $('vFacility').hidden = false;
    $('dash').classList.add('has-facilities');
  }

  // The register's age bands, with the Submissions filter that selects each.
  // Drill-through uses the same age-group codes the register stores.
  const AGE_GROUPS = App.AGE_GROUPS.map(g => [g.value, g.short, { age_group: g.value }]);
  const SEXES = [['F', 'Female', C_FEMALE], ['M', 'Male', C_MALE]];
  // HTS result codes as the register writes them; the code is the short axis label.
  const HTS = [['NEG', 'Negative'], ['POS', 'Positive'], ['INC', 'Inconclusive'], ['UKN', 'Unknown'], ['', 'Not recorded', 'None']];
  // Counseling type, then the register's topic codes (column 12).
  const COUNSELING = [
    ['individual', 'Individually'], ['as_couple', 'As couple'],
    ['om', 'OM · Options/methods available'], ['se', 'SE · Possible side effects'],
    ['wd', 'WD · What to do with side effects'], ['ms', 'MS · Method switch possibility'],
  ];

  function renderReport(d, p) {
    const s = d.summary || {};
    const total = n0(s.total);
    const span = rangeText(p.from, p.to);
    const none = (title) => (total ? null : { title: title || 'No entries in this period', text: `Entries with a visit date in ${span} will be charted here.` });
    const inPeriod = (extra) => entriesUrl(p.f, p.t, extra);

    $('reportRange').textContent = span;
    CARDS.forEach(c => {
      const card = $(c.id), v = n0(s[c.key]);
      const value = card.querySelector('.pbi-card__value');
      value.textContent = num(v);
      // Counts are shown in full, never abbreviated: long ones step the type down instead.
      value.dataset.size = num(v).length > 9 ? 's' : num(v).length > 6 ? 'm' : '';
      card.setAttribute('href', inPeriod(c.extra));
      card.setAttribute('aria-busy', 'false');
    });

    // Trend
    const g = GRAIN[p.grain];
    const rows = buckets(p.from, p.to, p.grain, d.by_date);
    vTrend.update({
      type: 'line',
      title: `Entries by ${g.noun} and visit type`,
      sub: p.grain === 'week' ? 'Weeks start on Monday' : '',
      describe: `Line chart of entries per ${g.noun}, one line for new users and one for revisits.`,
      legend: VISIT_TYPE,
      xTitle: g.axis, yTitle: 'Entries', xAnchor: 'end',
      categories: dateCategories(rows, g),
      series: byVisitType(rows),
      table: visitTypeTable(g.column, rows, g.cell),
      file: `entries-by-${g.noun}`,
      empty: none(),
    });

    // Sex
    const ageSex = (d.by_age_sex || []).map(r => ({ age: r.age_group, sex: r.sex, ...split(r) }));
    const known = SEXES.map(([code, name, color]) => ({ code, name, color, value: sum(ageSex.filter(r => r.sex === code), 'total') }));
    const otherSex = total - sum(known, 'value');
    const slices = known.concat(otherSex > 0 ? [{ code: '', name: 'Not recorded', color: 'var(--pbi-c-none)', value: otherSex }] : [])
      .map(x => ({ ...x, href: x.code && x.value ? inPeriod({ sex: x.code }) : null }));
    vSex.update({
      type: 'donut',
      title: 'Entries by sex',
      describe: 'Donut chart of entries by the client’s sex.',
      unit: 'entries',
      legend: { title: 'Sex', items: slices.filter(x => x.value > 0) },
      slices,
      table: {
        head: ['Sex', 'Entries', 'Share'],
        rows: slices.map(x => [x.name, x.value, Visuals.share(x.value, total)]),
        total: ['Total', total, Visuals.share(total, total)],
      },
      empty: none(),
    });

    // Age group
    const ages = AGE_GROUPS.map(([code, name, filter]) => {
      const group = ageSex.filter(r => r.age === code);
      return { name, filter, total: sum(group, 'total'), new_users: sum(group, 'new_users'), revisits: sum(group, 'revisits') };
    });
    vAge.update({
      type: 'column', mode: 'clustered',
      title: 'Entries by age group and visit type',
      describe: 'Clustered column chart of entries per age group, new users beside revisits.',
      legend: VISIT_TYPE,
      xTitle: 'Age group (years)', yTitle: 'Entries', xFit: 'shorten',
      categories: ages.map(a => ({ label: a.name, tip: `Age ${a.name}`, href: a.total ? inPeriod(a.filter) : null })),
      series: byVisitType(ages),
      table: visitTypeTable('Age group', ages, a => a.name),
      empty: none(),
    });

    // Methods: the API counts a visit once per method family, so families can add up to more than the entries.
    const methods = (d.by_method || []).map((m, i) => ({ name: m.name, codes: m.codes || [], i, ...split(m) }))
      .sort((a, b) => b.total - a.total || a.i - b.i);
    vMethods.update({
      type: 'bar',
      title: 'Visits by method and visit type',
      sub: 'A visit counts once for each method family it received',
      describe: 'Stacked bar chart of visits per method family, split into new users and revisits.',
      legend: VISIT_TYPE,
      xTitle: 'Visits', yTitle: 'Method',
      categories: methods.map(m => ({ label: m.name, href: m.total ? inPeriod({ method: m.codes.join(',') }) : null })),
      series: byVisitType(methods),
      table: {
        head: ['Method', 'New users', 'Revisits', 'Visits'],
        rows: methods.map(m => [m.name, m.new_users, m.revisits, m.total]),
      },
      empty: sum(methods, 'total') ? null : (none() || { title: 'No methods recorded in this period', text: 'Visits appear here once an entry records a method provided.' }),
    });

    // Counseling
    const c = d.counseling || {};
    const counseled = n0(c.counseled);
    const topics = COUNSELING.map(([key, name]) => ({ name, value: n0(c[key]) }));
    vCounsel.update({
      type: 'bar',
      title: 'Counseling by type and topic',
      sub: total ? `${num(counseled)} of ${plural(total, 'client', 'clients')} counseled (${Visuals.share(counseled, total)})` : '',
      describe: 'Bar chart of clients counseled, by counseling type and by topic.',
      unit: 'clients',
      xTitle: 'Clients',
      categories: topics.map(t => ({ label: t.name })),
      series: [{ name: 'Clients', color: C_NEW, values: topics.map(t => t.value) }],
      table: { head: ['Counseling', 'Clients'], rows: topics.map(t => [t.name, t.value]) },
      empty: counseled ? null : (none() || { title: 'No counseling recorded in this period', text: 'Counseling type and topics appear here once entries record them.' }),
    });

    // HIV testing status
    const htsRows = (d.by_hts || []).map(r => ({ code: r.code || '', total: n0(r.total) }));
    const hts = HTS.map(([code, name, short]) => ({ code, name, short: short || code, value: sum(htsRows.filter(r => r.code === code), 'total') }))
      .concat(htsRows.filter(r => !HTS.some(([code]) => code === r.code)).map(r => ({ code: r.code, name: r.code, short: r.code, value: r.total })));
    vHts.update({
      type: 'column',
      title: 'Entries by HIV testing status',
      describe: 'Column chart of entries by HTS result code.',
      unit: 'entries',
      xTitle: 'HIV testing (HTS)', yTitle: 'Entries', xFit: 'shorten',
      categories: hts.map(h => ({ label: h.name, short: h.short, tip: h.code ? `${h.name} (${h.code})` : h.name, href: h.value ? inPeriod({ hts: h.code || 'NONE' }) : null })),
      series: [{ name: 'Entries', color: C_NEW, values: hts.map(h => h.value) }],
      table: { head: ['HIV testing (HTS)', 'Entries'], rows: hts.map(h => [h.name, h.value]), total: ['Total', total] },
      empty: none(),
    });

    // Facilities (district and national roles)
    if (vFacility) {
      const facilities = (d.by_facility || []).map(f => ({ id: f.facility_id, name: f.name || 'Unnamed facility', ...split(f) }));
      const count = n0(d.facility_count);
      vFacility.update({
        type: 'bar',
        title: 'Entries by facility',
        sub: !count ? '' : count > facilities.length ? `Busiest ${facilities.length} of ${num(count)} facilities` : plural(count, 'facility', 'facilities'),
        describe: 'Stacked bar chart of entries per facility, split into new users and revisits.',
        legend: VISIT_TYPE,
        xTitle: 'Entries',
        categories: facilities.map(f => ({ label: f.name, href: inPeriod({ facility: f.id }) })),
        series: byVisitType(facilities),
        table: visitTypeTable('Facility', facilities, f => f.name),
        empty: none(),
      });
    }
  }

  let reportSeq = 0;
  async function loadReport() {
    const seq = ++reportSeq;
    const key = (slicer.querySelector('input:checked') || {}).value;
    const period = PERIODS[key] || PERIODS.this_month;
    const [from, to] = period.range();
    const p = { from, to, f: iso(from), t: iso(to), grain: period.grain };
    const parts = ['summary', 'by_date', 'by_age_sex', 'by_method', 'by_hts', 'counseling'].concat(multiFacility ? ['by_facility'] : []);

    reportVisuals.forEach(v => v.loading());
    CARDS.forEach(c => $(c.id).setAttribute('aria-busy', 'true'));
    try {
      const res = await App.api('GET', `/registrations/stats?date_from=${p.f}&date_to=${p.t}&parts=${parts.join(',')}`);
      if (seq !== reportSeq) return; // a newer period was chosen meanwhile
      renderReport(res.data || {}, p);
    } catch (e) {
      if (seq !== reportSeq) return;
      console.error(e);
      $('reportRange').textContent = rangeText(from, to);
      CARDS.forEach(c => {
        const card = $(c.id);
        card.querySelector('.pbi-card__value').textContent = '–';
        card.removeAttribute('href');
        card.setAttribute('aria-busy', 'false');
      });
      reportVisuals.forEach(v => v.fail({ title: 'Couldn’t load this period', text: LOAD_FAILED, retry: loadReport }));
    }
  }
  slicer.addEventListener('change', (e) => {
    const key = e.target.value;
    try { localStorage.setItem(PERIOD_KEY, key); } catch (err) { /* not saved, still applied */ }
    const url = new URL(location.href);
    if (key === 'this_month') url.searchParams.delete('period'); else url.searchParams.set('period', key);
    history.replaceState(null, '', url);
    loadReport();
  });

  /* ---- Recent entries -------------------------------------------------- */
  const tbody = $('recentBody');
  function recentState(kind) {
    if (kind === 'empty') {
      return `<tr><td colspan="4" class="state-cell"><div class="state-block">
        <div class="state-icon" aria-hidden="true"><i class="ph ph-tray"></i></div>
        <div class="state-title">No entries today</div>
        <div class="state-text">Registrations recorded today will appear here.</div>
      </div></td></tr>`;
    }
    return `<tr><td colspan="4" class="state-cell"><div class="state-block is-error">
      <div class="state-icon" aria-hidden="true"><i class="ph ph-warning"></i></div>
      <div class="state-title">Couldn’t load today’s entries</div>
      <div class="state-text">Check your connection, then try again.</div>
      <button type="button" class="btn btn-outline-secondary" id="retryRecent"><i class="ph ph-arrow-clockwise" aria-hidden="true"></i>Try again</button>
    </div></td></tr>`;
  }

  async function loadRecent() {
    try {
      const res = await App.api('GET', `/registrations?visit_date=${today}&per_page=8`);
      const items = res.data || [];
      if (!items.length) { tbody.innerHTML = recentState('empty'); return; }
      tbody.innerHTML = items.map(r => {
        const href = `${APP_BASE}/submission/${encodeURIComponent(r.id)}`;
        const type = r.is_new_user ? '<span class="type-pill is-new">New</span>'
          : r.is_revisit ? '<span class="type-pill is-revisit">Revisit</span>'
          : '<span class="type-pill is-visitor">Other</span>';
        return `
          <tr class="row-link" data-href="${href}">
            <td class="cell-mono"><a href="${href}">${esc(r.client_number || 'Visitor')}</a></td>
            <td class="fw-medium">${App.clientName(r, '') ? esc(App.clientName(r)) : '<span class="cell-muted">Name not recorded</span>'}</td>
            <td class="cell-muted">${esc(r.sex)} · ${esc(App.ageLabel(r))}</td>
            <td>${type}</td>
          </tr>`;
      }).join('');
    } catch (e) {
      console.error(e);
      tbody.innerHTML = recentState('error');
      $('retryRecent')?.addEventListener('click', loadRecent);
    }
  }
  tbody.addEventListener('click', (e) => {
    const row = e.target.closest('tr[data-href]');
    if (row && !e.target.closest('a')) window.location.href = row.dataset.href;
  });

  loadDays();
  loadReport();
  loadRecent();
});

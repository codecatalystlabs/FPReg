/* ==========================================================================
   Welcome tour — shown once per user per browser on their first visit to the
   dashboard, and again on request (Guide page, user menu, command palette).

   Four short steps: who you are signed in as, then the three things that make
   the register worth trusting: it follows the paper form column for column, it
   asks only what applies, and every saved entry is numbered and counted.
   The last step hands over to the one action that role does most.

   Loaded on demand by App.tour (app.js); styles in onboarding.css.
   Seen-state: localStorage "fp.onboarded.<user id>" = "1".
   ========================================================================== */
const Onboarding = (() => {
  const esc = (s) => App.escapeHtml(s);
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** The entry form's sections and the paper register columns each one covers (register_form.html). */
  const SECTIONS = [
    { name: 'Visit information', from: 1, to: 1 },
    { name: 'Client information', from: 2, to: 7 },
    { name: 'Visit type and history', from: 8, to: 11 },
    { name: 'Counseling and method switching', from: 12, to: 13 },
    { name: 'FP methods provided', from: 14, to: 20 },
    { name: 'Post-pregnancy family planning', from: 21, to: 21 },
    { name: 'LARC removal', from: 22, to: 22 },
    { name: 'Side effects', from: 23, to: 23 },
    { name: 'Other services', from: 24, to: 25 },
    { name: 'Referral and remarks', from: 26, to: 27 },
  ];
  const COLUMNS = 27;

  /** The one thing each role most often comes here to do. */
  const NEXT = {
    facility_user: { label: 'Record an entry', icon: 'ph-plus', path: '/register' },
    facility_admin: { label: 'Record an entry', icon: 'ph-plus', path: '/register' },
    reviewer: { label: 'Open submissions', icon: 'ph-table', path: '/submissions' },
    district_biostatistician: { label: 'Open the monthly report', icon: 'ph-chart-line', path: '/reports/fp-monthly' },
    superadmin: null,
  };

  let dialog = null;
  let step = 0;
  let opts = {};
  let timers = [];
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const stopTimers = () => { timers.forEach(clearTimeout); timers.forEach(clearInterval); timers = []; };

  function account() {
    const u = App.user || {};
    const f = u.facility;
    let where, rows;
    if (u.role === 'district_biostatistician' && u.district) {
      where = `every facility in ${u.district} District`;
      rows = [['District', u.district], ['Covers', 'Every facility in the district']];
    } else if (f) {
      where = f.name;
      rows = [['Facility', f.name], ['Facility code', f.code], ['District', f.district], ['Level', f.level]].filter(r => r[1]);
    } else {
      where = 'all facilities';
      rows = [['Covers', 'All facilities']];
    }
    return { u, where, rows, info: App.ROLE_INFO[u.role] || { summary: '', can: [] } };
  }

  /* ---------------------------------------------------------------------- */
  const STEPS = [
    {
      title: () => {
        // The whole name: names here are often written surname first, so the first word is not a given name
        const name = String((App.user && App.user.full_name) || '').trim();
        return name ? `Welcome, ${name}` : 'Welcome to FP Register';
      },
      copy: () => {
        const a = account();
        return `<p class="tour__lead">This is the HMIS MCH 007 Integrated Family Planning Register. You are signed in as a <strong>${esc(App.roleLabel(a.u.role).toLowerCase())}</strong> for <strong>${esc(a.where)}</strong>.</p>
          <ul class="tour__can">${a.info.can.map(c => `<li><i class="ph-fill ph-check-circle fp-icon" aria-hidden="true"></i><span>${esc(c)}</span></li>`).join('')}</ul>`;
      },
      stage: () => {
        const a = account();
        const name = a.u.full_name || a.u.email || '';
        return `<div class="tour-card tour-account">
          <div class="tour-account__head">
            <span class="sb-avatar tour-account__avatar" aria-hidden="true">${esc(App.initials(name))}</span>
            <div class="tour-account__who"><strong>${esc(name)}</strong><span>${esc(a.u.email || '')}</span></div>
            <span class="role-pill role-${esc(a.u.role)}">${esc(App.roleLabel(a.u.role))}</span>
          </div>
          <dl class="tour-account__facts">${a.rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
          <p class="tour-account__note"><i class="ph ph-info fp-icon" aria-hidden="true"></i><span>${a.u.role === 'superadmin'
            ? 'Everything you add or change is recorded in the audit log.'
            : 'If this is not where you work, ask the person who created your account to correct it before any entry is recorded.'}</span></p>
        </div>`;
      },
    },
    {
      title: () => 'The paper register, column for column',
      copy: () => `<p class="tour__lead">The entry form follows HMIS MCH 007 in the same order, and each section shows the register columns it covers. If you know the paper register, you already know this form.</p>
        <p class="tour__hint"><i class="ph ph-hand-pointing fp-icon" aria-hidden="true"></i>Choose a section to see its columns.</p>`,
      stage: () => `<div class="tour-card tour-map">
          <p class="tour-map__cap" id="tourMapCap">Paper register columns</p>
          <ol class="tour-map__cols" aria-labelledby="tourMapCap">${Array.from({ length: COLUMNS }, (_, i) => `<li data-col="${i + 1}">${i + 1}</li>`).join('')}</ol>
          <div class="tour-map__secs" role="group" aria-label="Sections of the entry form">${SECTIONS.map((s, i) => `
            <button type="button" class="tour-map__sec" data-sec="${i}" aria-pressed="false">
              <span class="tour-map__n" aria-hidden="true">${i + 1}</span><span class="tour-map__name">${esc(s.name)}</span>
              <span class="tour-map__range">${s.from === s.to ? `Column ${s.from}` : `Columns ${s.from}–${s.to}`}</span>
            </button>`).join('')}</div>
        </div>`,
      mount: (root) => {
        const pick = (i) => {
          const s = SECTIONS[i];
          root.querySelectorAll('[data-sec]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.sec) === i)));
          root.querySelectorAll('[data-col]').forEach(c => { const n = Number(c.dataset.col); c.toggleAttribute('data-on', n >= s.from && n <= s.to); });
        };
        let auto = 1;
        let touched = false;
        pick(auto);
        // Walks through the sections by itself until someone takes over
        if (!reduced()) {
          timers.push(setInterval(() => { if (touched) return; auto = (auto + 1) % SECTIONS.length; pick(auto); }, 1500));
        }
        const take = (e) => { const b = e.target.closest('[data-sec]'); if (!b) return; touched = true; pick(Number(b.dataset.sec)); };
        root.addEventListener('click', take);
        root.addEventListener('focusin', take);
        root.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') take(e); });
      },
    },
    {
      title: () => 'It asks only what applies',
      copy: () => `<p class="tour__lead">The paper register’s skip rules are built in. Questions that do not apply to a client are hidden, and the ones that become necessary appear, so nothing is left to memory.</p>
        <p class="tour__hint"><i class="ph ph-hand-pointing fp-icon" aria-hidden="true"></i>Try it: choose Revisit, or switch to Male.</p>`,
      stage: () => `<form class="tour-card tour-skip" onsubmit="return false" aria-label="Example of the entry form">
          <div class="tour-skip__row">
            <span class="fp-label" id="tourSexL">Sex</span>
            <div class="fp-seg" role="radiogroup" aria-labelledby="tourSexL">
              <label class="fp-seg__opt"><input type="radio" name="tour_sex" value="F" checked><span>Female</span></label>
              <label class="fp-seg__opt"><input type="radio" name="tour_sex" value="M"><span>Male</span></label>
            </div>
          </div>
          <div class="tour-skip__row">
            <span class="fp-label" id="tourVisitL">Visit type</span>
            <div class="fp-seg" role="radiogroup" aria-labelledby="tourVisitL">
              <label class="fp-seg__opt"><input type="radio" name="tour_visit" value="new" checked><span>New user</span></label>
              <label class="fp-seg__opt"><input type="radio" name="tour_visit" value="revisit"><span>Revisit</span></label>
            </div>
          </div>
          <div class="tour-skip__reveal" data-when="revisit" hidden>
            <label class="fp-label" for="tourPrev">Previous method</label>
            <span class="fp-control"><select class="fp-control__input" id="tourPrev"><option value="">Select the method used before</option><option>Injectable</option><option>Implant</option><option>Pills</option></select><i class="ph ph-caret-down fp-icon fp-control__caret" aria-hidden="true"></i></span>
          </div>
          <div class="tour-skip__row tour-skip__row--top">
            <span class="fp-label" id="tourMethL">Method groups offered</span>
            <ul class="tour-skip__methods" aria-labelledby="tourMethL">
              ${['Pills', 'Condoms', 'Injectables', 'Implants', 'IUDs'].map(m => `<li data-method="${m === 'Condoms' ? 'both' : 'F'}">${m}</li>`).join('')}
              <li data-method="F">Tubal ligation</li><li data-method="M">Vasectomy</li>
            </ul>
          </div>
          <p class="tour-skip__say" role="status" aria-live="polite"></p>
        </form>`,
      mount: (root) => {
        const say = root.querySelector('.tour-skip__say');
        const sync = (changed) => {
          const sex = root.querySelector('input[name="tour_sex"]:checked').value;
          const revisit = root.querySelector('input[name="tour_visit"]:checked').value === 'revisit';
          root.querySelector('[data-when="revisit"]').hidden = !revisit;
          root.querySelectorAll('[data-method]').forEach(li => { li.toggleAttribute('data-off', li.dataset.method !== 'both' && li.dataset.method !== sex); });
          if (changed === 'tour_visit') say.textContent = revisit ? 'A revisit: the form now asks which method the client used before.' : 'A new user: there is no previous method to ask about.';
          else if (changed === 'tour_sex') say.textContent = sex === 'M' ? 'A male client: only condoms and vasectomy are offered. Cancer screening and post-pregnancy questions are hidden too.' : 'A female client: vasectomy is hidden, the other methods are offered.';
          else say.textContent = 'A female new user: no previous method is asked for, and vasectomy is hidden.';
        };
        root.addEventListener('change', (e) => sync(e.target.name));
        sync();
      },
    },
    {
      title: () => 'Every entry is numbered and counted',
      copy: () => `<p class="tour__lead">Saving an entry gives the client their number and adds the visit to the monthly report, by method, visit type and age group. Each month those totals are sent on to DHIS2. No tallying by hand.</p>
        <p class="tour__hint"><i class="ph ph-hand-pointing fp-icon" aria-hidden="true"></i>Save the example entry again to watch the count go up.</p>`,
      stage: () => `<div class="tour-card tour-count">
          <div class="tour-count__entry">
            <div class="tour-count__who"><span class="tour-count__tag">Example entry</span><span>Female, 20–24 · New user · DMPA-IM, 1 dose</span></div>
            <button type="button" class="btn btn-success btn-sm" data-save><i class="ph ph-check-circle" aria-hidden="true"></i><span>Save entry</span></button>
          </div>
          <div class="tour-count__num" aria-live="polite">
            <span class="tour-count__label">Client number (example)</span>
            <span class="tour-count__value" data-number aria-label="Not yet assigned"><span class="tour-count__part is-blank" data-l="Facility">···</span><span class="tour-count__part is-blank" data-l="Date">······</span><span class="tour-count__part is-blank" data-l="Client of the day">···</span></span>
          </div>
          <div class="tour-count__report">
            <p class="tour-count__cap">Monthly report · Injectable DMPA-IM, new users</p>
            <table class="tour-count__table"><thead><tr>${App.AGE_GROUPS.map(g => `<th scope="col">${esc(g.short)}</th>`).join('')}<th scope="col">Total</th></tr></thead>
              <tbody><tr>${App.AGE_GROUPS.map(g => `<td${g.value === '20-24' ? ' data-cell' : ''}>0</td>`).join('')}<td data-total>0</td></tr></tbody></table>
            <p class="tour-count__dhis"><i class="ph ph-cloud-arrow-up fp-icon" aria-hidden="true"></i>Sent to DHIS2 once the month is complete</p>
          </div>
        </div>`,
      mount: (root) => {
        const u = App.user || {};
        const prefix = (u.facility && u.facility.client_code_prefix) || 'DHC';
        const d = new Date();
        const date = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
        let n = 0;
        const save = () => {
          n += 1;
          const seq = String(n).padStart(3, '0');
          const num = root.querySelector('[data-number]');
          // Same shape the server uses: facility prefix, YYMMDD, then the day's running number
          const labels = ['Facility', 'Date', 'Client of the day'];
          num.innerHTML = [prefix, date, seq].map((part, p) => `<span class="tour-count__part" data-l="${labels[p]}" style="--p:${p}">${esc(part)}</span>`).join('');
          num.setAttribute('aria-label', `Example: ${(prefix + date + seq).split('').join(' ')}`);
          const cell = root.querySelector('[data-cell]');
          const total = root.querySelector('[data-total]');
          later(() => {
            cell.textContent = String(n);
            total.textContent = String(n);
            [cell, total].forEach(el => { el.removeAttribute('data-tick'); void el.offsetWidth; el.setAttribute('data-tick', ''); });
          }, reduced() ? 0 : 520);
          root.querySelector('[data-save] span').textContent = 'Save another';
        };
        root.querySelector('[data-save]').addEventListener('click', save);
        later(save, reduced() ? 0 : 700);
      },
    },
  ];

  /* ---------------------------------------------------------------------- */
  function build() {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.className = 'tour';
    dialog.setAttribute('aria-labelledby', 'tourTitle');
    dialog.innerHTML = `
      <header class="tour__bar">
        <span class="tour__brand"><img src="${APP_BASE}/static/img/moh-logo-96.png" width="28" height="28" alt="">FP Register</span>
        <ol class="tour__dots" aria-label="Steps">${STEPS.map((_, i) => `<li><button type="button" data-go="${i}" aria-label="Step ${i + 1} of ${STEPS.length}"></button></li>`).join('')}<li class="tour__bead" aria-hidden="true"></li></ol>
        <button type="button" class="tour__skip" data-close>Skip</button>
      </header>
      <div class="tour__body">
        <section class="tour__copy">
          <h1 class="tour__title" id="tourTitle" tabindex="-1"></h1>
          <div class="tour__text"></div>
        </section>
        <section class="tour__stage" aria-label="Example"></section>
      </div>
      <footer class="tour__foot">
        <button type="button" class="fp-btn fp-btn--secondary" data-back><i class="ph ph-arrow-left fp-icon" aria-hidden="true"></i>Back</button>
        <span class="tour__count" aria-hidden="true"></span>
        <span class="tour__actions"></span>
      </footer>`;
    document.body.appendChild(dialog);

    dialog.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go) { show(Number(go.dataset.go)); return; }
      if (e.target.closest('[data-back]')) { show(step - 1); return; }
      if (e.target.closest('[data-next]')) { show(step + 1); return; }
      if (e.target.closest('[data-close]')) { dialog.close(); return; }
      const to = e.target.closest('[data-finish]');
      if (to) { const path = to.dataset.finish; dialog.close(); if (path) window.location.href = APP_BASE + path; }
    });
    dialog.addEventListener('keydown', (e) => {
      // Arrow keys move between steps, except inside a control that uses them itself
      if (e.target.closest('input, select, textarea')) return;
      if (e.key === 'ArrowRight' && step < STEPS.length - 1) { e.preventDefault(); show(step + 1); }
      if (e.key === 'ArrowLeft' && step > 0) { e.preventDefault(); show(step - 1); }
    });
    dialog.addEventListener('close', () => {
      stopTimers();
      App.tour.markSeen();
      opts.returnFocus?.focus?.();
    });
  }

  function show(i, first) {
    if (i < 0 || i >= STEPS.length) return;
    const forward = i >= step;
    step = i;
    stopTimers();
    const s = STEPS[i];
    const last = i === STEPS.length - 1;
    const title = dialog.querySelector('.tour__title');
    const text = dialog.querySelector('.tour__text');
    const stage = dialog.querySelector('.tour__stage');
    title.textContent = s.title();
    text.innerHTML = s.copy();
    stage.innerHTML = s.stage();
    if (s.mount) s.mount(stage);

    // Each step arrives from the side it was asked for
    const body = dialog.querySelector('.tour__body');
    body.dataset.dir = forward ? 'next' : 'back';
    body.removeAttribute('data-in');
    void body.offsetWidth;
    body.setAttribute('data-in', '');

    dialog.querySelectorAll('[data-go]').forEach((b, n) => { if (n === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    dialog.querySelector('.tour__dots').style.setProperty('--at', i);
    dialog.querySelector('[data-back]').hidden = i === 0;
    dialog.querySelector('.tour__count').textContent = `${i + 1} of ${STEPS.length}`;
    dialog.querySelector('.tour__skip').textContent = last ? 'Close' : 'Skip';

    const role = App.user && App.user.role;
    const next = NEXT[role];
    const here = window.location.pathname === APP_BASE + '/dashboard';
    const actions = dialog.querySelector('.tour__actions');
    if (!last) {
      actions.innerHTML = `<button type="button" class="fp-btn fp-btn--primary" data-next>${i === 0 ? 'Show me around' : 'Next'}<i class="ph ph-arrow-right fp-icon" aria-hidden="true"></i></button>`;
    } else {
      actions.innerHTML = (next ? `<button type="button" class="fp-btn fp-btn--secondary" data-finish="${here ? '' : '/dashboard'}">Go to the dashboard</button>
          <button type="button" class="fp-btn fp-btn--primary" data-finish="${next.path}"><i class="ph ${next.icon} fp-icon" aria-hidden="true"></i>${esc(next.label)}</button>`
        : `<button type="button" class="fp-btn fp-btn--primary" data-finish="${here ? '' : '/dashboard'}">Go to the dashboard</button>`);
    }
    dialog.querySelector('.tour__body').scrollTop = 0;
    if (!first) title.focus({ preventScroll: true });
  }

  return {
    open(o = {}) {
      build();
      opts = { returnFocus: document.activeElement, ...o };
      if (!dialog.open) dialog.showModal();
      step = 0;
      show(0, true);
      dialog.querySelector('[data-next]')?.focus();
    },
  };
})();

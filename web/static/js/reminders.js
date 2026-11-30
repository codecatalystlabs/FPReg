/* ==========================================================================
   Report reminders — tells a district biostatistician which facilities'
   monthly reports have not been sent to DHIS2, on their own schedule.

   The server (GET /reminders) works out what is outstanding and whether to
   remind the person now. This module shows it: a bell in the top bar, a panel
   listing each month's unsent facilities with the person's schedule settings,
   and a banner on the dashboard and the monthly report.
   Started by Shell.afterUser() in app.js. Styles: css/reminders.css.
   ========================================================================== */
const Reminders = {
  /** Mirrors models.ReminderRoles on the server; other roles get a 403. */
  ROLES: ['district_biostatistician'],
  /** Pages that carry the banner. The bell is on every page. */
  BANNER_PATHS: ['/dashboard', '/reports/fp-monthly'],
  CACHE_MS: 120000,
  LIST_LIMIT: 5,
  LEAD_OPTIONS: [0, 1, 2, 3, 5, 7, 10, 14],
  REPEAT_OPTIONS: [[1, 'Day'], [2, '2 days'], [3, '3 days'], [7, 'Week']],

  state: null,
  status: 'idle', // idle | loading | ready | error
  view: 'list',   // list | settings
  expanded: {},   // period → show every facility

  eligible() { return !!(App.user && this.ROLES.includes(App.user.role)); },

  init() {
    if (this.ready || !this.eligible()) return;
    const bar = document.querySelector('.top-bar');
    if (!bar) return;
    this.ready = true;
    this.buildBell(bar);
    this.buildPanel();
    document.querySelectorAll('.reminder-only').forEach(el => { el.hidden = false; });
    // The monthly report page announces a finished DHIS2 sync; the list is then out of date.
    document.addEventListener('fp:report-synced', () => this.load(true));
    window.addEventListener('online', () => { if (this.status === 'error') this.load(true); });
    this.load();
  },

  /* ---- Data -------------------------------------------------------------- */
  cacheKey() { return 'fp.reminders.' + ((App.user && App.user.id) || ''); },
  readCache() {
    try {
      const c = JSON.parse(sessionStorage.getItem(this.cacheKey()) || 'null');
      // A cached answer from yesterday would show yesterday's deadlines.
      if (c && Date.now() - c.at < this.CACHE_MS && c.state.today === App.localDate()) return c.state;
    } catch { /* ignore */ }
    return null;
  },
  writeCache(state) {
    try { sessionStorage.setItem(this.cacheKey(), JSON.stringify({ at: Date.now(), state })); } catch { /* ignore */ }
  },

  async load(force = false) {
    const cached = !force && this.readCache();
    if (cached) { this.apply(cached, false); return; }
    if (!this.state) { this.status = 'loading'; this.render(); }
    try {
      const res = await App.api('GET', '/reminders');
      if (res && res.data) this.apply(res.data);
    } catch {
      // Keep what is on screen if this was a refresh; only an empty panel becomes an error.
      if (!this.state) { this.status = 'error'; this.render(); }
    }
  },

  apply(state, cache = true) {
    this.state = state;
    this.status = 'ready';
    if (cache) this.writeCache(state);
    this.render();
  },

  /* ---- Words ------------------------------------------------------------- */
  esc(s) { return App.escapeHtml(s); },
  plural(n, one, many) { return `${n} ${n === 1 ? one : many}`; },
  /** "2026-11-15" → 15 Nov (the year is added when it is not this year). */
  date(iso, opts = {}) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return '';
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const fmt = { day: 'numeric', month: 'short' };
    if (opts.weekday) fmt.weekday = 'short';
    if (d.getFullYear() !== new Date().getFullYear()) fmt.year = 'numeric';
    return d.toLocaleDateString('en-GB', fmt);
  },
  ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  },
  repeatText(days) {
    return days === 1 ? 'every day' : days === 7 ? 'every week' : `every ${days} days`;
  },

  /** How one month's report stands, as a short label and a tone. */
  reportStatus(r) {
    const late = Math.abs(r.days_to_due);
    switch (r.state) {
      case 'overdue': return { tone: 'danger', label: `Overdue by ${this.plural(late, 'day', 'days')}` };
      case 'due_today': return { tone: 'warning', label: 'Due today' };
      case 'due_soon': return { tone: 'warning', label: `Due in ${this.plural(r.days_to_due, 'day', 'days')}` };
      case 'upcoming': return { tone: 'neutral', label: `Due ${this.date(r.due_date)}` };
      case 'submitted': return { tone: 'success', label: 'All sent' };
      default: return { tone: 'neutral', label: 'Nothing to send' };
    }
  },

  facilityLine(f, r) {
    const entries = this.plural(f.entries, 'entry', 'entries');
    if (f.blocker === 'no_org_unit') return { tone: 'warning', icon: 'ph-warning', text: `${entries} · No DHIS2 org unit yet. Ask a system administrator to set one.` };
    if (f.state === 'submitted') return { tone: 'success', icon: 'ph-check', text: `${entries} · Sent ${this.date((f.submitted_at || '').slice(0, 10))}` };
    if (f.state === 'failed') return { tone: 'danger', icon: 'ph-x', text: `${entries} · DHIS2 did not accept the send on ${this.date((f.last_failed_at || '').slice(0, 10))}` };
    return { tone: r.state === 'overdue' ? 'danger' : 'neutral', icon: 'ph-hospital', text: `${entries} · Not sent yet` };
  },

  reportHref(period, facilityId) {
    return `${APP_BASE}/reports/fp-monthly?period=${encodeURIComponent(period)}${facilityId ? '&facility_id=' + encodeURIComponent(facilityId) : ''}`;
  },

  bellLabel() {
    const s = this.state;
    if (!s) return 'Report reminders';
    if (!s.pending_count) return 'Report reminders: nothing to send';
    const count = `Report reminders: ${this.plural(s.pending_count, 'facility report', 'facility reports')} to send`;
    if (s.alert) return count;
    if (!s.preference.enabled) return count + ', reminders are off';
    return count + (s.next_reminder_on ? `, next reminder ${this.date(s.next_reminder_on)}` : '');
  },

  /* ---- Bell -------------------------------------------------------------- */
  buildBell(bar) {
    let actions = bar.querySelector('.top-bar-actions');
    if (!actions) {
      actions = document.createElement('div');
      actions.className = 'top-bar-actions';
      bar.appendChild(actions);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rem-bell';
    btn.id = 'remBell';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'remPanel');
    btn.innerHTML = '<i class="ph ph-bell" aria-hidden="true"></i><span class="rem-bell__count" aria-hidden="true" hidden></span>';
    btn.addEventListener('click', () => (this.panel.hidden ? this.open() : this.close()));
    // After the data-scope chip, before the page's own actions.
    const chip = actions.querySelector('.meta-chip');
    if (chip) chip.after(btn); else actions.prepend(btn);
    this.bell = btn;
  },

  renderBell() {
    if (!this.bell) return;
    const s = this.state;
    const icon = this.bell.querySelector('i');
    const count = this.bell.querySelector('.rem-bell__count');
    const off = !!s && !s.preference.enabled;
    icon.className = 'ph ' + (off ? 'ph-bell-slash' : s && s.alert ? 'ph-fill ph-bell-ringing' : 'ph-bell');
    count.hidden = !(s && s.alert && s.pending_count);
    count.textContent = s && s.pending_count > 99 ? '99+' : String((s && s.pending_count) || '');
    this.bell.setAttribute('aria-label', this.bellLabel());
    this.bell.title = this.bellLabel();
  },

  /* ---- Panel ------------------------------------------------------------- */
  buildPanel() {
    const p = document.createElement('div');
    p.className = 'rem-pop';
    p.id = 'remPanel';
    p.hidden = true;
    p.tabIndex = -1;
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-labelledby', 'remTitle');
    document.body.appendChild(p);
    this.panel = p;

    p.addEventListener('click', (e) => {
      const more = e.target.closest('[data-rem-more]');
      if (more) { this.expanded[more.dataset.remMore] = true; this.renderPanel(); this.panel.querySelector(`[data-rem-report="${more.dataset.remMore}"] .rem-list li:nth-child(${this.LIST_LIMIT + 1}) a`)?.focus(); return; }
      const act = e.target.closest('[data-rem]')?.dataset.rem;
      if (act === 'close') this.close();
      else if (act === 'settings') this.show('settings');
      else if (act === 'back') this.show('list');
      else if (act === 'retry') this.load(true);
      else if (act === 'dismiss') this.dismiss(e.target.closest('button'));
    });
    p.addEventListener('submit', (e) => { e.preventDefault(); this.save(); });
    p.addEventListener('input', (e) => { if (e.target.closest('#remForm')) this.syncForm(); });
    p.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        // Tabbing past either end closes the panel and returns to the bell, as a menu does,
        // instead of dropping focus somewhere else on the page.
        const stops = [...p.querySelectorAll('a[href], button:not(:disabled), select:not(:disabled), input:not(:disabled)')].filter(el => !el.closest('fieldset:disabled'));
        const first = stops[0], last = stops[stops.length - 1];
        const at = document.activeElement;
        if (e.shiftKey ? (at === first || at === p) : at === last) { e.preventDefault(); this.close(); }
        return;
      }
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (this.view === 'settings') this.show('list'); else this.close();
    });
    // Focus that leaves the panel (Tab past the last control) closes it, as a menu would.
    p.addEventListener('focusout', (e) => {
      if (e.relatedTarget && !p.contains(e.relatedTarget) && e.relatedTarget !== this.bell) this.close(false);
    });
    document.addEventListener('pointerdown', (e) => {
      if (!p.hidden && !p.contains(e.target) && !this.bell.contains(e.target) && !e.target.closest('[data-rem-open]')) this.close(false);
    });
    window.addEventListener('resize', () => { if (!p.hidden) this.place(); });
  },

  open(view = 'list') {
    if (!this.panel) return;
    Shell.hideTip?.();
    this.view = view;
    this.panel.hidden = false;
    this.bell.setAttribute('aria-expanded', 'true');
    this.renderPanel();
    this.place();
    this.panel.focus({ preventScroll: true });
    // A panel opened from a cached answer checks for fresh numbers quietly.
    if (this.status === 'ready' && !this.readCache()) this.load(true);
  },

  close(focus = true) {
    if (!this.panel || this.panel.hidden) return;
    this.panel.hidden = true;
    this.bell.setAttribute('aria-expanded', 'false');
    if (focus) this.bell.focus();
  },

  show(view) {
    this.view = view;
    this.renderPanel();
    this.place();
    (this.panel.querySelector(view === 'settings' ? '#remEnabled' : '[data-rem="settings"]') || this.panel).focus({ preventScroll: true });
  },

  /** Under the bell, right edges aligned, never taller than the space below it. */
  place() {
    const r = this.bell.getBoundingClientRect();
    const top = Math.round(r.bottom + 8);
    this.panel.style.top = top + 'px';
    this.panel.style.right = Math.max(8, Math.round(window.innerWidth - r.right)) + 'px';
    this.panel.style.maxHeight = `calc(100dvh - ${top + 12}px)`;
  },

  render() {
    this.renderBell();
    if (this.panel && !this.panel.hidden) this.renderPanel();
    this.renderBanner();
  },

  renderPanel() {
    const s = this.state;
    const settings = this.view === 'settings' && s;
    const district = App.user && App.user.district ? `${App.user.district} district` : '';
    const head = settings
      ? `<button type="button" class="fp-iconbtn fp-iconbtn--sm fp-iconbtn--ghost" data-rem="back" aria-label="Back to reminders"><i class="ph ph-arrow-left fp-icon" aria-hidden="true"></i></button>
         <div class="rem-pop__titles"><h2 class="rem-pop__title" id="remTitle">Reminder settings</h2><p class="rem-pop__sub">Only for you. Others set their own.</p></div>`
      : `<div class="rem-pop__titles"><h2 class="rem-pop__title" id="remTitle">Report reminders</h2>${district ? `<p class="rem-pop__sub">${this.esc(district)}</p>` : ''}</div>
         ${s ? '<button type="button" class="fp-iconbtn fp-iconbtn--sm fp-iconbtn--ghost" data-rem="settings" aria-label="Reminder settings" title="Reminder settings"><i class="ph ph-gear-six fp-icon" aria-hidden="true"></i></button>' : ''}`;
    const close = '<button type="button" class="fp-iconbtn fp-iconbtn--sm fp-iconbtn--ghost" data-rem="close" aria-label="Close reminders"><i class="ph ph-x fp-icon" aria-hidden="true"></i></button>';

    let body, foot = '';
    if (settings) {
      body = this.formHtml(s.preference);
      foot = `<div class="rem-pop__foot rem-pop__foot--form">
        <button type="button" class="fp-btn fp-btn--secondary" data-rem="back">Cancel</button>
        <button type="submit" class="fp-btn fp-btn--primary" form="remForm" id="remSave">Save settings</button>
      </div>`;
    } else if (this.status === 'error') {
      body = `<div class="rem-state rem-state--error" role="alert">
        <div class="rem-state__icon" aria-hidden="true"><i class="ph ph-wifi-slash"></i></div>
        <p class="rem-state__title">Couldn’t load your reminders</p>
        <p class="rem-state__text">Check your connection, then try again.</p>
        <button type="button" class="fp-btn fp-btn--secondary" data-rem="retry"><i class="ph ph-arrow-clockwise fp-icon" aria-hidden="true"></i>Try again</button>
      </div>`;
    } else if (!s) {
      body = `<div class="rem-skel" role="status" aria-label="Loading reminders">
        ${[55, 80, 68, 40].map(w => `<span class="skeleton" style="width:${w}%"></span>`).join('')}
      </div>`;
    } else {
      body = this.listHtml(s);
      foot = this.footHtml(s);
    }

    // Rebuilding the markup drops focus to the page; hand it back to the panel so Esc still works.
    const hadFocus = this.panel.contains(document.activeElement);
    this.panel.innerHTML = `<div class="rem-pop__head">${head}${close}</div>
      <div class="rem-pop__body">${body}</div>${foot}`;
    if (settings) this.syncForm();
    if (hadFocus) this.panel.focus({ preventScroll: true });
  },

  listHtml(s) {
    if (!(App.user && App.user.district)) {
      return `<div class="rem-state">
        <div class="rem-state__icon" aria-hidden="true"><i class="ph ph-map-pin"></i></div>
        <p class="rem-state__title">No district on your account</p>
        <p class="rem-state__text">Reminders follow the facilities in your district. Ask a system administrator to assign yours.</p>
      </div>`;
    }
    const current = s.reports[0];
    if (!s.pending_count && current && current.state === 'no_data') {
      return `<div class="rem-state">
        <div class="rem-state__icon" aria-hidden="true"><i class="ph ph-tray"></i></div>
        <p class="rem-state__title">Nothing to send for ${this.esc(current.label)}</p>
        <p class="rem-state__text">No facility in your district recorded a family planning method that month.</p>
      </div>`;
    }
    return s.reports.map(r => this.reportHtml(r)).join('');
  },

  reportHtml(r) {
    const st = this.reportStatus(r);
    const pending = r.facilities.filter(f => f.state !== 'submitted');
    const all = this.expanded[r.period];
    const shown = all ? pending : pending.slice(0, this.LIST_LIMIT);
    const meta = r.state === 'no_data'
      ? 'No facility recorded a family planning method this month.'
      : `${r.submitted_count} of ${this.plural(r.facilities_total, 'facility', 'facilities')} sent to DHIS2${['overdue', 'due_soon', 'submitted'].includes(r.state) ? ` · due ${this.date(r.due_date)}` : ''}`;
    const rows = shown.map(f => {
      const line = this.facilityLine(f, r);
      return `<li><a class="rem-fac" data-tone="${line.tone}" href="${this.esc(this.reportHref(r.period, f.id))}">
        <span class="rem-fac__mark" aria-hidden="true"><i class="ph ${line.icon}"></i></span>
        <span class="rem-fac__text"><span class="rem-fac__name">${this.esc(f.name)}</span><span class="rem-fac__meta">${this.esc(line.text)}</span></span>
        <i class="ph ph-caret-right" aria-hidden="true"></i>
      </a></li>`;
    }).join('');
    const id = 'rem-r-' + r.period;
    return `<section class="rem-report" data-rem-report="${this.esc(r.period)}" aria-labelledby="${id}">
      <div class="rem-report__head">
        <h3 class="rem-report__title" id="${id}">${this.esc(r.label)}</h3>
        <span class="rem-badge rem-badge--${st.tone}">${this.esc(st.label)}</span>
      </div>
      <p class="rem-report__meta">${this.esc(meta)}</p>
      ${rows ? `<ul class="rem-list" aria-label="Facilities still to send for ${this.esc(r.label)}">${rows}</ul>` : ''}
      ${pending.length > shown.length ? `<button type="button" class="rem-more" data-rem-more="${this.esc(r.period)}">Show ${pending.length - shown.length} more</button>` : ''}
      ${r.state === 'submitted' ? `<p class="rem-report__done"><i class="ph ph-fill ph-check-circle fp-icon" aria-hidden="true"></i>Every facility with entries has been sent.</p>` : ''}
    </section>`;
  },

  footHtml(s) {
    if (!s.preference.enabled) {
      return `<div class="rem-pop__foot"><p class="rem-pop__note">Reminders are off. This list still shows what is unsent.</p>
        <button type="button" class="fp-btn fp-btn--secondary" data-rem="settings">Turn on</button></div>`;
    }
    if (s.alert) {
      return `<div class="rem-pop__foot"><p class="rem-pop__note">Repeats ${this.repeatText(s.preference.repeat_days)} until every report is sent.</p>
        <button type="button" class="fp-btn fp-btn--secondary" data-rem="dismiss">Remind me later</button></div>`;
    }
    if (s.pending_count && s.next_reminder_on) {
      return `<div class="rem-pop__foot"><p class="rem-pop__note">Next reminder: ${this.esc(this.date(s.next_reminder_on, { weekday: true }))}.</p></div>`;
    }
    return '';
  },

  /* ---- Settings ---------------------------------------------------------- */
  formHtml(p) {
    const days = Array.from({ length: 28 }, (_, i) => i + 1);
    const leads = [...new Set([...this.LEAD_OPTIONS, p.lead_days])].sort((a, b) => a - b);
    const leadLabel = (n) => (n === 0 ? 'On the due date' : `${this.plural(n, 'day', 'days')} before`);
    return `<form class="rem-form" id="remForm" novalidate>
      <label class="rem-switch">
        <span class="rem-switch__text">
          <span class="rem-switch__label">Remind me about unsent reports</span>
          <span class="rem-switch__hint">On this bell, the dashboard and the mobile app.</span>
        </span>
        <input type="checkbox" role="switch" class="rem-toggle" id="remEnabled" name="enabled" ${p.enabled ? 'checked' : ''}>
      </label>
      <fieldset class="rem-schedule" id="remSchedule">
        <legend class="sr-only">Schedule</legend>
        <div class="rem-field">
          <label class="form-label" for="remDue">Reports are due on the</label>
          <div class="rem-inline">
            <select class="form-select" id="remDue" name="due_day" aria-describedby="remDueHint">${days.map(d => `<option value="${d}" ${d === p.due_day ? 'selected' : ''}>${this.ordinal(d)}</option>`).join('')}</select>
            <span id="remDueHint">of the month after the one reported</span>
          </div>
        </div>
        <div class="rem-field">
          <label class="form-label" for="remLead">Start reminding me</label>
          <select class="form-select" id="remLead" name="lead_days">${leads.map(n => `<option value="${n}" ${n === p.lead_days ? 'selected' : ''}>${leadLabel(n)}</option>`).join('')}</select>
        </div>
        <div class="rem-field">
          <span class="form-label" id="remRepeatLabel">Then repeat every</span>
          <div class="fp-seg" role="radiogroup" aria-labelledby="remRepeatLabel">
            ${this.REPEAT_OPTIONS.map(([v, label]) => `<label class="fp-seg__opt"><input type="radio" name="remRepeat" value="${v}" ${v === p.repeat_days ? 'checked' : ''}><span>${label}</span></label>`).join('')}
          </div>
        </div>
      </fieldset>
      <p class="rem-preview" id="remPreview" aria-live="polite"></p>
      <p class="rem-form__error" id="remError" role="alert" hidden></p>
    </form>`;
  },

  readForm() {
    const f = this.panel.querySelector('#remForm');
    if (!f) return null;
    return {
      enabled: f.querySelector('#remEnabled').checked,
      due_day: Number(f.querySelector('#remDue').value),
      lead_days: Number(f.querySelector('#remLead').value),
      repeat_days: Number((f.querySelector('input[name="remRepeat"]:checked') || {}).value || 1),
    };
  },

  /** Keeps the schedule fields and the plain-words summary in step with the form. */
  syncForm() {
    const v = this.readForm();
    if (!v) return;
    this.panel.querySelector('#remSchedule').disabled = !v.enabled;
    // Reminders cannot start before the reported month has ended.
    const start = Math.max(1, v.due_day - v.lead_days);
    this.panel.querySelector('#remPreview').textContent = v.enabled
      ? `Each month you’ll be reminded from the ${this.ordinal(start)}${start === v.due_day ? ', the due date' : ''}, then ${this.repeatText(v.repeat_days)}, until every facility’s report for the month before has been sent to DHIS2.`
      : 'You won’t be reminded. Unsent reports are still listed when you open the bell.';
  },

  async save() {
    const v = this.readForm();
    const btn = this.panel.querySelector('#remSave');
    const err = this.panel.querySelector('#remError');
    if (!v || !btn || btn.disabled) return;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = 'Saving…';
    err.hidden = true;
    try {
      const res = await App.api('PUT', '/reminders/preferences', v);
      if (!res) return;
      this.apply(res.data);
      this.show('list');
      App.showToast(v.enabled ? 'Reminder settings saved.' : 'Reminders turned off.', 'success');
    } catch (e) {
      const detail = (e && e.errors && e.errors.map(x => x.message.replace(/\.?$/, '.')).join(' ')) || 'Check your connection and try again.';
      err.textContent = `Settings were not saved. ${detail}`;
      err.hidden = false;
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = 'Save settings';
    }
  },

  async dismiss(btn) {
    if (btn) { if (btn.disabled) return; btn.disabled = true; }
    const fromBanner = !!(btn && btn.closest('.rem-banner'));
    try {
      const res = await App.api('POST', '/reminders/dismiss');
      if (!res) return;
      this.apply(res.data);
      const next = res.data.next_reminder_on;
      App.showToast(`Reminder hidden${next ? ' until ' + this.date(next, { weekday: true }) : ''}. Unsent reports stay on the bell.`, 'info');
      if (fromBanner) this.bell.focus();
    } catch {
      if (btn) btn.disabled = false;
      App.showToast('The reminder could not be hidden. Check your connection and try again.', 'error');
    }
  },

  /* ---- Banner ------------------------------------------------------------ */
  bannerPage() {
    const path = window.location.pathname;
    return this.BANNER_PATHS.some(p => path === APP_BASE + p);
  },

  renderBanner() {
    const main = document.getElementById('main');
    if (!main || !this.bannerPage()) return;
    let el = document.getElementById('remBanner');
    const s = this.state;
    if (!s || !s.alert) { if (el) el.remove(); return; }

    const open = s.reports.filter(r => r.pending_count > 0);
    const danger = open.some(r => r.state === 'overdue');
    const parts = open.map(r => `${r.label} (${this.reportStatus(r).label.toLowerCase()})`);
    const list = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0];
    if (!el) {
      el = document.createElement('section');
      el.id = 'remBanner';
      el.className = 'rem-banner';
      el.setAttribute('aria-label', 'Report reminder');
      main.prepend(el);
      el.addEventListener('click', (e) => {
        const act = e.target.closest('[data-rem-banner]')?.dataset.remBanner;
        if (act === 'open') this.open();
        else if (act === 'dismiss') this.dismiss(e.target.closest('button'));
      });
    }
    el.dataset.tone = danger ? 'danger' : 'warning';
    el.innerHTML = `<div class="rem-banner__icon" aria-hidden="true"><i class="ph ph-fill ${danger ? 'ph-warning-circle' : 'ph-bell-ringing'}"></i></div>
      <div class="rem-banner__text">
        <h2 class="rem-banner__title">${this.esc(this.plural(s.pending_count, 'facility report', 'facility reports'))} still to send to DHIS2</h2>
        <p class="rem-banner__detail">${this.esc(list)}.</p>
      </div>
      <div class="rem-banner__actions">
        <button type="button" class="fp-btn fp-btn--secondary" data-rem-banner="dismiss">Remind me later</button>
        <button type="button" class="fp-btn fp-btn--primary" data-rem-banner="open" data-rem-open>See facilities</button>
      </div>`;
  },
};

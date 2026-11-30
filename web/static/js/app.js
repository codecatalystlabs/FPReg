const APP_BASE = window.APP_BASE || '';
const API_BASE = APP_BASE + '/api/v1';

const App = {
  token: localStorage.getItem('access_token'),
  refreshToken: localStorage.getItem('refresh_token'),
  user: JSON.parse(localStorage.getItem('user') || 'null'),

  isLoggedIn() {
    return !!this.token;
  },

  setAuth(tokens, user) {
    this.token = tokens.access_token;
    this.refreshToken = tokens.refresh_token;
    this.user = user;
    localStorage.setItem('access_token', tokens.access_token);
    localStorage.setItem('refresh_token', tokens.refresh_token);
    localStorage.setItem('user', JSON.stringify(user));
  },

  clearAuth() {
    this.token = null;
    this.refreshToken = null;
    this.user = null;
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
  },

  async apiForm(method, path, formData) {
    const opts = { method, body: formData, headers: {} };
    if (this.token) {
      opts.headers['Authorization'] = 'Bearer ' + this.token;
    }

    let res = await fetch(API_BASE + path, opts);

    if (res.status === 401 && this.refreshToken) {
      const refreshed = await this.tryRefresh();
      if (refreshed) {
        if (this.token) {
          opts.headers['Authorization'] = 'Bearer ' + this.token;
        }
        res = await fetch(API_BASE + path, opts);
      } else {
        this.clearAuth();
        window.location.href = APP_BASE + '/';
        return null;
      }
    }

    const data = await res.json();
    if (!res.ok) {
      throw { status: res.status, ...data };
    }
    return data;
  },

  async api(method, path, body = null) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (this.token) {
      opts.headers['Authorization'] = 'Bearer ' + this.token;
    }
    if (body) {
      opts.body = JSON.stringify(body);
    }

    let res = await fetch(API_BASE + path, opts);

    if (res.status === 401 && this.refreshToken) {
      const refreshed = await this.tryRefresh();
      if (refreshed) {
        opts.headers['Authorization'] = 'Bearer ' + this.token;
        res = await fetch(API_BASE + path, opts);
      } else {
        this.clearAuth();
        window.location.href = APP_BASE + '/';
        return null;
      }
    }

    const data = await res.json();
    if (!res.ok) {
      throw { status: res.status, ...data };
    }
    return data;
  },

  async tryRefresh() {
    try {
      const res = await fetch(API_BASE + '/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: this.refreshToken }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      this.token = data.data.tokens.access_token;
      this.refreshToken = data.data.tokens.refresh_token;
      localStorage.setItem('access_token', this.token);
      localStorage.setItem('refresh_token', this.refreshToken);
      return true;
    } catch {
      return false;
    }
  },

  requireAuth() {
    if (!this.isLoggedIn()) {
      window.location.href = APP_BASE + '/';
      return false;
    }
    return true;
  },

  async logout() {
    try {
      await this.api('POST', '/auth/logout', { refresh_token: this.refreshToken });
    } catch (e) { /* ignore */ }
    this.clearAuth();
    window.location.href = APP_BASE + '/';
  },

  showToast(message, type = 'success') {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const colors = {
      success: 'bg-success',
      error: 'bg-danger',
      warning: 'bg-warning text-dark',
      info: 'bg-info text-dark'
    };

    const id = 'toast-' + Date.now();
    const html = `
      <div id="${id}" class="toast align-items-center text-white ${colors[type] || colors.success} border-0"
           role="${type === 'error' ? 'alert' : 'status'}" data-bs-autohide="true" data-bs-delay="${type === 'error' || type === 'warning' ? 9000 : 4000}">
        <div class="d-flex">
          <div class="toast-body">${message}</div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Dismiss"></button>
        </div>
      </div>`;
    container.insertAdjacentHTML('beforeend', html);
    const el = document.getElementById(id);
    new bootstrap.Toast(el).show();
    el.addEventListener('hidden.bs.toast', () => el.remove());
  },

  escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  },

  roleLabel(role) {
    const labels = {
      superadmin: 'Superadmin',
      facility_admin: 'Facility admin',
      facility_user: 'Facility user',
      reviewer: 'Reviewer',
      district_biostatistician: 'District biostatistician',
    };
    if (labels[role]) return labels[role];
    const s = String(role || '').replace(/_/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  },

  initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    return parts.slice(0, 2).map(p => p[0]).join('').toUpperCase();
  },

  initMobileNav() {
    const sidebar = document.getElementById('sidebar');
    const toggle = document.getElementById('menuToggle');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (!sidebar || !toggle || toggle.dataset.bound) return;
    toggle.dataset.bound = '1';

    const setOpen = (open) => {
      sidebar.classList.toggle('show', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
      if (backdrop) backdrop.hidden = !open;
      if (open) (sidebar.querySelector('.sb-link[aria-current="page"]') || sidebar.querySelector('.sb-link'))?.focus();
    };

    toggle.addEventListener('click', () => setOpen(!sidebar.classList.contains('show')));
    if (backdrop) backdrop.addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sidebar.classList.contains('show')) {
        setOpen(false);
        toggle.focus();
      }
    });
    window.matchMedia('(min-width: 992px)').addEventListener('change', (mq) => { if (mq.matches) setOpen(false); });
  },

  markActiveNav() {
    const path = window.location.pathname;
    document.querySelectorAll('#sidebar .sb-link').forEach(link => {
      const href = link.getAttribute('href');
      const isSubmissionDetail = path.startsWith(APP_BASE + '/submission/') && href === APP_BASE + '/submissions';
      const active = href === path || (href !== '/' && href !== APP_BASE + '/' && path.startsWith(href)) || isSubmissionDetail;
      if (!active) return;
      link.setAttribute('aria-current', 'page');
      // Spec: fill weight marks the active/selected item only.
      const icon = link.querySelector('i.ph');
      if (icon) { icon.classList.remove('ph'); icon.classList.add('ph-fill'); }
    });
  },

  initSidebar() {
    this.initMobileNav();
    this.markActiveNav();
    Shell.init();
    if (!this.user) {
      // Token present but profile missing from storage: fetch it so the shell is complete.
      if (this.token) {
        this.api('GET', '/auth/me').then(res => {
          if (!res || !res.data) return;
          this.user = res.data;
          localStorage.setItem('user', JSON.stringify(res.data));
          this.applyUser();
          Shell.afterUser();
        }).catch(() => {});
      }
      return;
    }
    this.applyUser();
    Shell.afterUser();
  },

  applyUser() {
    const user = this.user;
    if (!user) return;

    const displayName = user.full_name || user.email;
    document.querySelectorAll('.user-name').forEach(el => {
      el.textContent = displayName;
      el.title = displayName;
    });
    document.querySelectorAll('.user-email').forEach(el => { el.textContent = user.email || ''; el.title = user.email || ''; });
    document.querySelectorAll('.user-role').forEach(el => el.textContent = this.roleLabel(user.role));
    document.querySelectorAll('.user-avatar').forEach(el => el.textContent = this.initials(displayName));
    document.querySelectorAll('.user-facility').forEach(el => {
      if (user.role === 'district_biostatistician' && user.district) {
        el.textContent = 'District: ' + user.district;
      } else {
        el.textContent = user.facility ? user.facility.name : 'All facilities';
      }
      el.title = el.textContent;
    });

    const role = user.role;
    const adminNavRoles = ['superadmin', 'facility_admin', 'district_biostatistician'];
    if (!adminNavRoles.includes(role)) {
      document.querySelectorAll('.admin-only').forEach(el => el.style.display = 'none');
    }
    const auditNavRoles = ['superadmin', 'facility_admin', 'district_biostatistician'];
    if (!auditNavRoles.includes(role)) {
      document.querySelectorAll('.facility-admin-audit').forEach(el => el.style.display = 'none');
    }
    if (role !== 'superadmin') {
      document.querySelectorAll('.superadmin-only').forEach(el => el.style.display = 'none');
    }

    // Reviewer: read-only for FP register data entry (sidebar + dashboard/submissions CTAs)
    if (role === 'reviewer') {
      document.querySelectorAll('a[href*="/register"]').forEach((el) => {
        el.style.display = 'none';
      });
    }
  },

  /** HMIS age groups, as stored (value) and as shown (label). The entry form, filters,
      tables and the dashboard all read this list. */
  AGE_GROUPS: [
    { value: '<15', label: 'Under 15', long: 'Under 15 years', short: '<15' },
    { value: '15-19', label: '15–19', long: '15–19 years', short: '15–19' },
    { value: '20-24', label: '20–24', long: '20–24 years', short: '20–24' },
    { value: '25-49', label: '25–49', long: '25–49 years', short: '25–49' },
    { value: '50+', label: '50 and above', long: '50 years and above', short: '50+' },
  ],
  /** Age as shown in tables: the age group, or the exact age for entries that have one. */
  ageLabel(r) {
    const g = this.AGE_GROUPS.find(x => x.value === r.age_group);
    if (g) return g.short;
    return r.age ? String(r.age) : '–';
  },
  /** A client's name, or a stand-in when the entry was recorded without one. */
  clientName(r, fallback = 'Name not recorded') {
    return `${r.surname || ''} ${r.given_name || ''}`.trim() || fallback;
  },

  /** Local calendar date as YYYY-MM-DD (toISOString would give the UTC date). */
  localDate(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  },

  /** Saved filter views, per user, in this browser. Each belongs to a list page
      (`page` is the FilterKit id; views saved before pages were tracked are Submissions views). */
  views: {
    PAGES: {
      submissions: { path: '/submissions', label: 'Submissions' },
      audit: { path: '/admin/audit-logs', label: 'Audit logs' },
      users: { path: '/admin/users', label: 'Users' },
      facilities: { path: '/admin/facilities', label: 'Facilities' },
    },
    key() { return 'fp.views.' + ((App.user && App.user.id) || 'anon'); },
    all() {
      try { return (JSON.parse(localStorage.getItem(this.key()) || '[]') || []).map(v => ({ page: 'submissions', ...v })); } catch { return []; }
    },
    list(page = 'submissions') { return this.all().filter(v => v.page === page); },
    write(list) {
      try { localStorage.setItem(this.key(), JSON.stringify(list)); } catch { /* storage full or blocked */ }
      document.dispatchEvent(new CustomEvent('fp:views-changed'));
    },
    save(name, query, page = 'submissions') {
      const others = this.all().filter(v => v.page !== page);
      const mine = this.list(page).filter(v => v.name.toLowerCase() !== name.toLowerCase());
      const view = { id: Date.now().toString(36), name, query, page };
      this.write([view, ...mine.slice(0, 11), ...others]);
      return view;
    },
    remove(id) { this.write(this.all().filter(v => v.id !== id)); },
    href(v) { return APP_BASE + ((this.PAGES[v.page] || this.PAGES.submissions).path) + '?' + v.query; },
  },
  todayLabel() {
    return new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  },

  formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
};

/* ==========================================================================
   Shell — advanced sidebar: icon rail, live badges, saved views, network
   status, user menu, keyboard shortcuts and the command palette.
   ========================================================================== */
const Shell = {
  isMac: /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || ''),
  desktop: window.matchMedia('(min-width: 992px)'),

  init() {
    if (this.ready || !document.getElementById('sidebar')) return;
    this.ready = true;
    this.sidebar = document.getElementById('sidebar');
    if (this.isMac) document.querySelectorAll('[data-kbd-mod]').forEach(k => { k.textContent = '⌘K'; });
    if (this.isMac) document.querySelectorAll('[data-sb-tip-meta="Ctrl K"]').forEach(k => { k.dataset.sbTipMeta = '⌘K'; });
    this.initSearch();
    this.initRail();
    this.initTips();
    this.initNet();
    this.initUserMenu();
    this.initKeys();
  },

  afterUser() {
    this.loadTodayBadge();
    const user = document.getElementById('sbUser');
    if (user && App.user) user.dataset.sbTip = (App.user.full_name || App.user.email) + ' · ' + App.roleLabel(App.user.role);
    // Report reminders (reminders.js) for the roles that send reports on to DHIS2.
    if (typeof Reminders !== 'undefined') Reminders.init();
    // First visit to the dashboard on this browser: the welcome tour, once.
    App.tour.maybeStart();
  },

  /* ---- Header search: a visible way into the command palette ---------- */
  initSearch() {
    const bar = document.querySelector('.top-bar');
    const title = bar && bar.querySelector('.top-bar-title');
    if (!title || bar.querySelector('.top-search')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'top-search';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-keyshortcuts', this.isMac ? 'Meta+K' : 'Control+K');
    btn.innerHTML = '<i class="ph ph-magnifying-glass fp-icon" aria-hidden="true"></i>'
      + '<span class="top-search__text">Search clients or jump to a page</span>'
      + `<kbd class="kbd" aria-hidden="true">${this.isMac ? '⌘K' : 'Ctrl K'}</kbd>`;
    btn.addEventListener('click', () => Palette.open());
    title.after(btn);
  },

  /* ---- Icon rail ------------------------------------------------------- */
  initRail() {
    const btn = document.getElementById('sbCollapse');
    if (!btn) return;
    this.syncRailButton();
    btn.addEventListener('click', () => this.setRail(!document.documentElement.classList.contains('sb-rail')));
  },
  setRail(on) {
    document.documentElement.classList.toggle('sb-rail', on);
    try { localStorage.setItem('fp.sidebar', on ? 'rail' : 'full'); } catch { /* ignore */ }
    this.syncRailButton();
    this.hideTip();
  },
  syncRailButton() {
    const btn = document.getElementById('sbCollapse');
    if (!btn) return;
    const rail = document.documentElement.classList.contains('sb-rail');
    const label = rail ? 'Expand sidebar' : 'Collapse sidebar';
    btn.setAttribute('aria-expanded', String(!rail));
    btn.setAttribute('aria-label', label);
    btn.dataset.sbTip = label;
  },
  isRail() { return this.desktop.matches && document.documentElement.classList.contains('sb-rail'); },

  /* ---- Sidebar tooltips: every item in rail mode, icon-only controls always.
     One floating bubble, outside the scrolling nav so it is never clipped. */
  initTips() {
    const tip = document.createElement('div');
    tip.className = 'sb-tip';
    tip.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tip);
    this.tip = tip;
    const show = (e) => {
      const el = e.target.closest('[data-sb-tip]');
      if (!el || !el.dataset.sbTip || !(this.isRail() || el.hasAttribute('data-sb-tip-always'))) return;
      const r = el.getBoundingClientRect();
      const badge = el.querySelector('.sb-badge:not([hidden])');
      const meta = badge ? badge.textContent.trim() : (el.dataset.sbTipMeta || '');
      tip.innerHTML = App.escapeHtml(el.dataset.sbTip) + (meta ? `<span class="sb-tip__meta">${App.escapeHtml(meta)}</span>` : '');
      tip.style.left = (r.right + 8) + 'px';
      tip.style.top = (r.top + r.height / 2) + 'px';
      tip.dataset.show = '';
    };
    this.sidebar.addEventListener('mouseover', show);
    this.sidebar.addEventListener('focusin', show);
    this.sidebar.addEventListener('mouseleave', () => this.hideTip());
    this.sidebar.addEventListener('focusout', () => this.hideTip());
    this.sidebar.querySelector('.sb-nav')?.addEventListener('scroll', () => this.hideTip(), { passive: true });
  },
  hideTip() { if (this.tip) delete this.tip.dataset.show; },

  /* ---- Network status: tell people when saving will fail -------------- */
  initNet() {
    window.addEventListener('online', () => { App.showToast('Back online.', 'success'); this.loadTodayBadge(true); });
    window.addEventListener('offline', () => { App.showToast('You’re offline. Entries can’t be saved until you reconnect.', 'warning'); });
  },

  /* ---- Live badge: today's entries ------------------------------------ */
  async loadTodayBadge(force = false) {
    const badge = document.getElementById('sbTodayBadge');
    if (!badge || !App.token) return;
    const today = App.localDate();
    const key = 'fp.todayCount.' + ((App.user && App.user.id) || '');
    let n = null;
    try {
      const c = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (!force && c && c.date === today && Date.now() - c.at < 60000) n = c.n;
    } catch { /* ignore */ }
    if (n === null) {
      try {
        const res = await App.api('GET', '/registrations?visit_date=' + today + '&per_page=1');
        n = (res && res.meta && res.meta.total) || 0;
        try { sessionStorage.setItem(key, JSON.stringify({ date: today, n, at: Date.now() })); } catch { /* ignore */ }
      } catch { return; }
    }
    this.setTodayBadge(n);
  },
  setTodayBadge(n) {
    const badge = document.getElementById('sbTodayBadge');
    if (!badge) return;
    badge.hidden = !n;
    badge.innerHTML = n ? `<span>${n > 99 ? '99+' : n}</span><span class="sr-only"> recorded today</span>` : '';
    badge.title = n ? `${n} recorded today` : '';
  },

  /** Canonical query string for comparing views: sorted keys, no paging. */
  normQuery(q) {
    const p = new URLSearchParams(q);
    p.delete('page');
    return [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
  },

  /* ---- User menu ------------------------------------------------------ */
  initUserMenu() {
    const btn = document.getElementById('sbUser');
    const menu = document.getElementById('sbUserMenu');
    if (!btn || !menu) return;
    const items = () => [...menu.querySelectorAll('[role="menuitem"]')].filter(el => !el.hidden);
    const close = (focus = true) => {
      if (menu.hidden) return;
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      if (focus) btn.focus();
    };
    const open = () => {
      this.hideTip();
      menu.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      const r = btn.getBoundingClientRect();
      if (this.isRail()) {
        menu.style.left = (r.right + 8) + 'px';
        menu.style.bottom = (window.innerHeight - r.bottom) + 'px';
      } else {
        menu.style.left = Math.max(8, r.left) + 'px';
        menu.style.bottom = (window.innerHeight - r.top + 8) + 'px';
      }
      items()[0]?.focus();
    };
    btn.addEventListener('click', () => (menu.hidden ? open() : close()));
    menu.addEventListener('keydown', (e) => {
      const list = items();
      const i = list.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); list[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); list[list.length - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'Tab') { close(false); }
    });
    menu.addEventListener('click', (e) => {
      const act = e.target.closest('[data-action]')?.dataset.action;
      if (!act) return;
      close(false);
      if (act === 'palette') Palette.open();
      else if (act === 'shortcuts') Palette.open('', { shortcuts: true });
      else if (act === 'reminders') Reminders.open();
      else if (act === 'tour') App.tour.start({ returnFocus: btn });
      else if (act === 'logout') App.logout();
    });
    document.addEventListener('pointerdown', (e) => {
      if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) close(false);
    });
  },

  /* ---- Keyboard shortcuts --------------------------------------------- */
  shortcuts: [
    ['Ctrl K', 'Search clients, pages and commands'],
    ['/', 'Focus the search on this page'],
    ['G then D', 'Go to dashboard'],
    ['G then S', 'Go to submissions'],
    ['G then N', 'New entry'],
    ['G then R', 'FP monthly report'],
    ['[', 'Collapse or expand the sidebar'],
    ['?', 'Show these shortcuts'],
  ],
  initKeys() {
    let gAt = 0;
    const go = { d: '/dashboard', s: '/submissions', n: '/register', r: '/reports/fp-monthly' };
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        Palette.toggle();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target;
      if (t.closest && t.closest('input, textarea, select, [contenteditable="true"], dialog[open]')) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.key === '/') {
        const target = document.querySelector('[data-search-focus]');
        e.preventDefault();
        if (target) { target.focus(); target.select?.(); } else Palette.open();
      } else if (e.key === '?') {
        e.preventDefault();
        Palette.open('', { shortcuts: true });
      } else if (e.key === '[' && this.desktop.matches) {
        e.preventDefault();
        this.setRail(!document.documentElement.classList.contains('sb-rail'));
      } else if (e.key.toLowerCase() === 'g') {
        gAt = Date.now();
      } else if (gAt && Date.now() - gAt < 900 && go[e.key.toLowerCase()]) {
        const href = APP_BASE + go[e.key.toLowerCase()];
        gAt = 0;
        const link = document.querySelector(`#sidebar a[href="${href}"]`);
        if (link && link.style.display !== 'none') window.location.href = href;
      } else {
        gAt = 0;
      }
    });
  },
};

/* ==========================================================================
   Command palette — pages, saved views, actions, and live client search.
   ========================================================================== */
const Palette = {
  build() {
    if (this.el) return;
    const d = document.createElement('dialog');
    d.className = 'cmdk';
    d.setAttribute('aria-label', 'Search and commands');
    d.innerHTML = `
      <div class="cmdk__search">
        <i class="ph ph-magnifying-glass fp-icon" aria-hidden="true"></i>
        <input class="cmdk__input" id="cmdkInput" type="text" autocomplete="off" spellcheck="false"
          placeholder="Search clients by name, client number or NIN, or jump to a page"
          role="combobox" aria-expanded="true" aria-controls="cmdkList" aria-autocomplete="list" aria-label="Search">
        <kbd class="kbd" aria-hidden="true">Esc</kbd>
      </div>
      <div class="cmdk__list" id="cmdkList" role="listbox" aria-label="Results"></div>
      <div class="sr-only" id="cmdkLive" role="status" aria-live="polite"></div>
      <div class="cmdk__foot" aria-hidden="true">
        <span><kbd class="kbd">↑</kbd><kbd class="kbd">↓</kbd> to move</span>
        <span><kbd class="kbd">Enter</kbd> to open</span>
        <span><kbd class="kbd">?</kbd> shortcuts</span>
      </div>`;
    document.body.appendChild(d);
    this.el = d;
    this.input = d.querySelector('#cmdkInput');
    this.list = d.querySelector('#cmdkList');
    this.live = d.querySelector('#cmdkLive');
    this.input.addEventListener('input', () => { this.mode = null; this.render(); });
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    this.list.addEventListener('click', (e) => {
      const opt = e.target.closest('[role="option"]');
      if (opt) this.activate(Number(opt.dataset.index));
    });
    this.list.addEventListener('mousemove', (e) => {
      const opt = e.target.closest('[role="option"]');
      if (opt && Number(opt.dataset.index) !== this.active) this.setActive(Number(opt.dataset.index), false);
    });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => { this.returnFocus?.focus?.(); });
  },

  open(q = '', opts = {}) {
    this.build();
    this.returnFocus = document.activeElement;
    this.mode = opts.shortcuts ? 'shortcuts' : null;
    if (!this.el.open) this.el.showModal();
    this.input.value = q;
    this.render();
    this.input.focus();
  },
  toggle() { if (this.el && this.el.open) this.el.close(); else this.open(); },

  commands() {
    const out = [];
    document.querySelectorAll('#sidebar a.sb-link').forEach(a => {
      if (a.style.display === 'none' || a.closest('.sb-group')?.style.display === 'none') return;
      const icon = (a.querySelector('i')?.className.match(/ph-[a-z0-9-]+/g) || []).filter(c => c !== 'ph-fill').pop() || 'ph-arrow-right';
      out.push({ group: 'Go to', title: a.querySelector('.fp-navitem__label')?.textContent.trim() || a.textContent.trim(), icon, href: a.getAttribute('href'), meta: a.dataset.sbTipMeta || '' });
    });
    const canOpen = (path) => [...document.querySelectorAll('#sidebar a.sb-link')].some(a => a.getAttribute('href') === APP_BASE + path && a.style.display !== 'none' && a.closest('.sb-group')?.style.display !== 'none');
    App.views.all().forEach(v => {
      const page = App.views.PAGES[v.page] || App.views.PAGES.submissions;
      if (canOpen(page.path)) out.push({ group: 'Saved views', title: v.name, icon: 'ph-bookmark-simple', href: App.views.href(v), meta: page.label, keywords: 'view filter ' + page.label });
    });
    const canEnter = !App.user || App.user.role !== 'reviewer';
    if (canEnter) out.push({ group: 'Actions', title: 'Record a new registration', icon: 'ph-plus', href: `${APP_BASE}/register`, keywords: 'new entry add client' });
    if (typeof Reminders !== 'undefined' && Reminders.ready) {
      out.push({ group: 'Actions', title: 'Report reminders', icon: 'ph-bell', run: () => Reminders.open(), keywords: 'notifications unsent dhis2 monthly report due overdue' });
      out.push({ group: 'Actions', title: 'Reminder settings', icon: 'ph-gear-six', run: () => Reminders.open('settings'), keywords: 'notifications schedule due day repeat turn off' });
    }
    out.push({ group: 'Actions', title: 'Show today’s submissions', icon: 'ph-calendar-check', href: `${APP_BASE}/submissions?preset=today`, keywords: 'today filter' });
    if (Shell.desktop.matches) out.push({ group: 'Actions', title: document.documentElement.classList.contains('sb-rail') ? 'Expand sidebar' : 'Collapse sidebar', icon: 'ph-sidebar-simple', run: () => Shell.setRail(!document.documentElement.classList.contains('sb-rail')), meta: '[' });
    out.push({ group: 'Actions', title: 'Take the welcome tour', icon: 'ph-signpost', run: () => App.tour.start(), keywords: 'onboarding introduction help getting started walkthrough' });
    out.push({ group: 'Actions', title: 'Keyboard shortcuts', icon: 'ph-keyboard', run: () => this.open('', { shortcuts: true }), keep: true, meta: '?' });
    out.push({ group: 'Actions', title: 'Sign out', icon: 'ph-sign-out', run: () => App.logout() });
    return out;
  },

  match(item, q) {
    if (!q) return 1;
    const hay = (item.title + ' ' + (item.keywords || '') + ' ' + item.group).toLowerCase();
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.every(t => hay.includes(t))) return 0;
    return item.title.toLowerCase().startsWith(terms[0]) ? 2 : 1;
  },

  render() {
    const q = this.input.value.trim();
    if (this.mode === 'shortcuts') {
      this.items = [];
      this.list.setAttribute('role', 'list');
      this.list.setAttribute('aria-label', 'Keyboard shortcuts');
      this.live.textContent = '';
      this.list.innerHTML = '<div class="cmdk__group" aria-hidden="true">Keyboard shortcuts</div>' + Shell.shortcuts.map(([k, d]) => {
        const keys = (Shell.isMac ? k.replace('Ctrl', '⌘') : k).split(' then ').map(x => `<kbd class="kbd">${App.escapeHtml(x)}</kbd>`).join(' then ');
        return `<div class="cmdk__item" role="listitem" style="cursor:default"><span class="cmdk__item-text">${App.escapeHtml(d)}</span><span class="cmdk__item-meta">${keys}</span></div>`;
      }).join('');
      this.input.removeAttribute('aria-activedescendant');
      return;
    }
    this.list.setAttribute('role', 'listbox');
    this.list.setAttribute('aria-label', 'Results');
    const base = this.commands().map(it => ({ it, s: this.match(it, q) })).filter(x => x.s).sort((a, b) => b.s - a.s).map(x => x.it);
    this.items = [...(this.clients || []).filter(() => q.length >= 2), ...base];
    this.searchClients(q);
    this.paint(q);
  },

  paint(q) {
    if (!this.items.length && !this.searching) {
      this.list.innerHTML = `<div class="cmdk__empty" role="presentation">No pages or clients match “${App.escapeHtml(q)}”.</div>`;
      this.live.textContent = 'No results';
      this.input.removeAttribute('aria-activedescendant');
      return;
    }
    let html = '';
    let group = '';
    if (this.searching && q.length >= 2) html += '<div class="cmdk__status" role="presentation"><i class="ph ph-circle-notch fp-icon fp-spinner" aria-hidden="true"></i>Searching clients…</div>';
    this.live.textContent = this.searching && q.length >= 2 ? 'Searching clients…' : `${this.items.length} result${this.items.length === 1 ? '' : 's'}`;
    this.items.forEach((it, i) => {
      if (it.group !== group) { group = it.group; html += `<div class="cmdk__group" role="presentation">${App.escapeHtml(group)}</div>`; }
      html += `<div class="cmdk__item" role="option" id="cmdk-opt-${i}" data-index="${i}" aria-selected="false">
        <i class="ph ${it.icon} fp-icon" aria-hidden="true"></i>
        <span class="cmdk__item-text"><span class="cmdk__item-title">${this.hl(it.title, q)}</span>${it.sub ? `<span class="cmdk__item-sub">${App.escapeHtml(it.sub)}</span>` : ''}</span>
        ${it.meta ? `<span class="cmdk__item-meta">${App.escapeHtml(it.meta)}</span>` : ''}
      </div>`;
    });
    this.list.innerHTML = html;
    this.setActive(Math.min(this.active || 0, Math.max(0, this.items.length - 1)), false);
  },

  hl(text, q) {
    const safe = App.escapeHtml(text);
    const t = q.split(/\s+/).filter(x => x.length > 1)[0];
    if (!t) return safe;
    const i = text.toLowerCase().indexOf(t.toLowerCase());
    if (i < 0) return safe;
    return App.escapeHtml(text.slice(0, i)) + '<mark>' + App.escapeHtml(text.slice(i, i + t.length)) + '</mark>' + App.escapeHtml(text.slice(i + t.length));
  },

  searchClients(q) {
    clearTimeout(this.timer);
    if (q.length < 2) { this.clients = []; this.searching = false; return; }
    if (q === this.lastQ) return;
    this.searching = true;
    const seq = (this.seq = (this.seq || 0) + 1);
    this.timer = setTimeout(async () => {
      try {
        const res = await App.api('GET', '/registrations?search=' + encodeURIComponent(q) + '&per_page=6');
        if (seq !== this.seq) return;
        this.lastQ = q;
        this.clients = ((res && res.data) || []).map(r => ({
          group: 'Clients',
          title: App.clientName(r),
          sub: [r.client_number || 'Visitor', App.formatDate(r.visit_date), r.facility && r.facility.name].filter(Boolean).join(' · '),
          icon: 'ph-user',
          href: `${APP_BASE}/submission/${r.id}`,
          meta: r.sex + ' · ' + App.ageLabel(r),
        }));
      } catch { if (seq === this.seq) this.clients = []; }
      if (seq !== this.seq) return;
      this.searching = false;
      const qq = this.input.value.trim();
      const base = this.commands().map(it => ({ it, s: this.match(it, qq) })).filter(x => x.s).sort((a, b) => b.s - a.s).map(x => x.it);
      this.items = [...this.clients, ...base];
      this.active = 0;
      this.paint(qq);
    }, 220);
  },

  setActive(i, scroll = true) {
    this.active = i;
    this.list.querySelectorAll('[role="option"]').forEach(o => o.setAttribute('aria-selected', String(Number(o.dataset.index) === i)));
    const el = this.list.querySelector(`#cmdk-opt-${i}`);
    if (el) {
      this.input.setAttribute('aria-activedescendant', el.id);
      if (scroll) el.scrollIntoView({ block: 'nearest' });
    }
  },

  onKey(e) {
    const n = (this.items || []).length;
    if (e.key === 'ArrowDown' && n) { e.preventDefault(); this.setActive((this.active + 1) % n); }
    else if (e.key === 'ArrowUp' && n) { e.preventDefault(); this.setActive((this.active - 1 + n) % n); }
    else if (e.key === 'Enter' && n) { e.preventDefault(); this.activate(this.active); }
    else if (e.key === '?' && !this.input.value) { e.preventDefault(); this.mode = 'shortcuts'; this.render(); }
  },

  activate(i) {
    const it = this.items[i];
    if (!it) return;
    if (it.run) { if (!it.keep) this.el.close(); it.run(); return; }
    if (it.href) { this.el.close(); window.location.href = it.href; }
  },
};

/* ==========================================================================
   Picker — the one way to fill a <select> from the server.

   Long, server-loaded lists (facilities, districts, users) get a type-to-filter
   box that always says what state it is in: loading, loaded, nothing to choose,
   or failed with a way to try again. The <select> stays in the page as the
   source of truth, so existing code keeps reading and setting `select.value`
   and listening for `change`.

     const p = Picker.for(select, { noun: ['facility', 'facilities'], icon: 'ph-hospital' });
     p.load(async () => (await App.facilities.all()).map(App.facilities.option));

   The loader returns [{ value, label, keywords?, meta? }], or fills the
   <select> itself and returns nothing. Call p.sync() after setting
   `select.value` from code.
   ========================================================================== */
class PickerControl {
  constructor(select, opts) {
    this.select = select;
    this.opts = { noun: ['option', 'options'], icon: 'ph-magnifying-glass', limit: 60, ...opts };
    this.id = 'fpc' + (++PickerControl.seq);
    this.state = 'ready';
    this.active = -1;
    this.shown = [];
    this.seq = 0;
    this.build();
    this.bind();
    this.sync();
  }

  get one() { return this.opts.noun[0]; }
  get many() { return this.opts.noun[1]; }

  build() {
    const select = this.select;
    // FilterKit wraps its selects in .fp-control with a caret; plain forms use a bare .form-select.
    this.shell = select.closest('.fp-control') || select;
    const root = document.createElement('div');
    root.className = 'fp-combo';
    root.innerHTML = `
      <div class="fp-control fp-combo__control">
        <i class="ph ${App.escapeHtml(this.opts.icon)} fp-icon fp-combo__lead" aria-hidden="true"></i>
        <input class="fp-control__input fp-combo__input" id="${this.id}-input" type="text" role="combobox" autocomplete="off" spellcheck="false"
          aria-autocomplete="list" aria-expanded="false" aria-controls="${this.id}-list">
        <button type="button" class="fp-combo__clear" aria-label="Clear ${App.escapeHtml(this.one)}" hidden><i class="ph ph-x fp-icon" aria-hidden="true"></i></button>
        <span class="fp-combo__state" aria-hidden="true"></span>
      </div>
      <div class="fp-combo__pop" hidden>
        <div class="fp-combo__list" id="${this.id}-list" role="listbox"></div>
        <p class="fp-combo__foot" hidden></p>
      </div>
      <p class="fp-combo__msg" hidden></p>
      <span class="sr-only" role="status" aria-live="polite"></span>`;
    this.shell.after(root);
    this.shell.hidden = true;
    this.root = root;
    this.control = root.querySelector('.fp-combo__control');
    this.input = root.querySelector('.fp-combo__input');
    this.clearBtn = root.querySelector('.fp-combo__clear');
    this.stateEl = root.querySelector('.fp-combo__state');
    this.pop = root.querySelector('.fp-combo__pop');
    this.list = root.querySelector('.fp-combo__list');
    this.foot = root.querySelector('.fp-combo__foot');
    this.msg = root.querySelector('.fp-combo__msg');
    this.live = root.querySelector('[role="status"]');

    // The visible box takes over the select's label and description.
    const label = select.id && document.querySelector(`label[for="${CSS.escape(select.id)}"]`);
    if (label) label.htmlFor = this.input.id;
    else if (this.opts.labelledby) this.input.setAttribute('aria-labelledby', this.opts.labelledby);
    else this.input.setAttribute('aria-label', select.getAttribute('aria-label') || this.one);
    this.list.setAttribute('aria-label', this.many);
    const described = select.getAttribute('aria-describedby');
    this.msg.id = this.id + '-msg';
    this.input.setAttribute('aria-describedby', [described, this.msg.id].filter(Boolean).join(' '));
  }

  bind() {
    const { input, select } = this;
    this.control.addEventListener('mousedown', (e) => {
      if (e.target.closest('.fp-combo__clear') || input.disabled) return;
      if (e.target !== input) { e.preventDefault(); input.focus(); }
      if (!this.isOpen) this.open();
    });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => { if (!this.isOpen) this.open(input.value); else this.render(input.value); });
    input.addEventListener('keydown', (e) => this.onKey(e));
    input.addEventListener('blur', () => this.close());
    // Choosing with the mouse must not take focus out of the box first.
    this.pop.addEventListener('mousedown', (e) => e.preventDefault());
    this.pop.addEventListener('click', (e) => {
      const opt = e.target.closest('[role="option"]');
      if (opt) this.choose(opt.dataset.value);
    });
    this.clearBtn.addEventListener('click', () => { this.choose(''); input.focus(); });
    this.msg.addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) this.load(); });

    // Options, disabled and required can all be changed on the <select> by other code.
    new MutationObserver(() => { this.cache = null; this.sync(); })
      .observe(select, { childList: true, attributes: true, attributeFilter: ['disabled', 'required'] });
    if (select.form) select.form.addEventListener('reset', () => setTimeout(() => this.sync(), 0));
  }

  /** Options of the <select>, without its empty choice. */
  items() {
    if (!this.cache) {
      this.cache = [...this.select.options].filter(o => o.value !== '').map(o => {
        const meta = o.dataset.meta || '';
        return { value: o.value, label: o.textContent, meta, hay: (o.textContent + ' ' + (o.dataset.kw || '') + ' ' + meta).toLowerCase() };
      });
    }
    return this.cache;
  }
  emptyOption() { return [...this.select.options].find(o => o.value === ''); }

  /** Replace the options, keeping the empty choice and whatever is selected. */
  setOptions(list) {
    const select = this.select;
    const empty = this.emptyOption();
    const current = select.value;
    const currentLabel = current ? select.selectedOptions[0]?.textContent : '';
    const frag = document.createDocumentFragment();
    if (empty) frag.appendChild(new Option(empty.textContent, ''));
    let found = false;
    (list || []).forEach(o => {
      const opt = new Option(o.label, o.value);
      if (o.keywords) opt.dataset.kw = o.keywords;
      if (o.meta) opt.dataset.meta = o.meta;
      if (String(o.value) === current) found = true;
      frag.appendChild(opt);
    });
    // A selected value the list does not hold (another district, since removed) is kept, not dropped.
    if (current && !found) frag.appendChild(new Option(currentLabel || current, current));
    select.replaceChildren(frag);
    select.value = current;
    this.cache = null;
    this.sync();
  }

  /** Run the loader (or run it again) and show how it is going. */
  async load(fn) {
    if (fn) this.loader = fn;
    if (!this.loader) return false;
    const seq = ++this.seq;
    this.setState('loading');
    try {
      const res = await this.loader(this);
      if (seq !== this.seq) return false;
      if (Array.isArray(res)) this.setOptions(res);
      this.cache = null;
      this.loaded = true;
      this.setState(this.items().length ? 'ready' : 'empty');
      return true;
    } catch (e) {
      if (seq !== this.seq) return false;
      this.setState('error');
      return false;
    }
  }

  setState(state) {
    const was = this.state;
    this.state = state;
    if (state !== 'ready') this.close();
    this.sync();
    const n = this.items().length;
    this.live.textContent = state === 'loading' ? `Loading ${this.many}…`
      : state === 'error' ? `Couldn’t load ${this.many}.`
      : state === 'empty' ? `No ${this.many} to choose from.`
      : was === 'loading' ? `${n.toLocaleString()} ${n === 1 ? this.one : this.many} loaded.` : '';
  }

  /** Bring the visible box in line with the <select>. */
  sync() {
    const { select, input, state } = this;
    // A hidden required <select> cannot be focused by the browser's own validation: the box carries it.
    if (select.required) { this.required = true; select.required = false; }
    const locked = select.disabled;
    const busy = state === 'loading';
    const chosen = select.value ? select.selectedOptions[0] : null;
    const empty = this.emptyOption();
    if (!this.isOpen) input.value = chosen ? chosen.textContent : '';
    input.placeholder = busy ? `Loading ${this.many}…`
      : state === 'error' ? `Couldn’t load ${this.many}`
      : state === 'empty' ? `No ${this.many} to choose from`
      : (empty ? empty.textContent : `Choose a ${this.one}`);
    input.disabled = locked || state !== 'ready';
    input.required = !!this.required && !input.disabled;
    input.setCustomValidity(input.required && !select.value ? `Choose a ${this.one} from the list.` : '');
    this.root.dataset.state = state;
    this.root.toggleAttribute('data-locked', locked);
    this.root.setAttribute('aria-busy', String(busy));
    this.control.toggleAttribute('data-disabled', input.disabled);
    this.clearBtn.hidden = !(chosen && empty && !this.required && !input.disabled);
    this.stateEl.innerHTML = busy ? '<i class="ph ph-circle-notch fp-icon fp-spinner"></i>'
      : state === 'error' ? '<i class="ph ph-warning-circle fp-icon"></i>'
      : locked ? '<i class="ph ph-lock-simple fp-icon"></i>'
      : '<i class="ph ph-caret-down fp-icon"></i>';
    const failed = state === 'error';
    this.msg.hidden = !failed;
    this.msg.innerHTML = failed
      ? `<i class="ph ph-warning-circle fp-icon" aria-hidden="true"></i><span>Couldn’t load ${App.escapeHtml(this.many)}. Check your connection.</span><button type="button" class="fp-combo__retry" data-retry>Try again</button>`
      : '';
  }

  setRequired(on) { this.required = !!on; this.select.required = false; this.sync(); }

  get isOpen() { return !this.pop.hidden; }

  open(q = '') {
    if (this.input.disabled || this.state !== 'ready') return;
    this.pop.hidden = false;
    this.input.setAttribute('aria-expanded', 'true');
    // Open upwards when the space under the box is short and there is more above it.
    const r = this.control.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    this.root.toggleAttribute('data-up', below < 300 && r.top > below);
    this.render(q);
  }

  close() {
    if (!this.isOpen) return;
    this.pop.hidden = true;
    this.input.setAttribute('aria-expanded', 'false');
    this.input.removeAttribute('aria-activedescendant');
    this.sync();
  }

  render(q = '') {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all = this.items();
    const first = terms[0] || '';
    const matches = terms.length
      ? all.filter(it => terms.every(t => it.hay.includes(t))).sort((a, b) => (b.label.toLowerCase().startsWith(first) ? 1 : 0) - (a.label.toLowerCase().startsWith(first) ? 1 : 0))
      : all;
    const empty = this.emptyOption();
    const rows = [];
    if (!terms.length && empty && !this.required) rows.push({ value: '', label: empty.textContent, any: true });
    rows.push(...matches.slice(0, this.opts.limit));
    this.shown = rows;
    const current = this.select.value;
    this.list.innerHTML = rows.length ? rows.map((it, i) => `
      <div class="fp-combo__opt${it.any ? ' fp-combo__opt--any' : ''}" role="option" id="${this.id}-o${i}" data-value="${App.escapeHtml(it.value)}" aria-selected="${String(it.value === current)}">
        <span class="fp-combo__label">${this.mark(it.label, terms)}</span>
        ${it.meta ? `<span class="fp-combo__meta">${App.escapeHtml(it.meta)}</span>` : ''}
        <i class="ph ph-check fp-icon fp-combo__tick" aria-hidden="true"></i>
      </div>`).join('')
      : `<p class="fp-combo__none">No ${App.escapeHtml(this.one)} matches “${App.escapeHtml(q.trim())}”.</p>`;
    const more = matches.length - Math.min(matches.length, this.opts.limit);
    this.foot.hidden = !more;
    this.foot.textContent = more ? `Showing ${this.opts.limit} of ${matches.length.toLocaleString()}. Type a name${this.one === 'facility' ? ', code or district' : ''} to narrow the list.` : '';
    const selected = rows.findIndex(it => it.value === current);
    this.setActive(terms.length ? (rows.length ? 0 : -1) : Math.max(selected, rows.length ? 0 : -1));
  }

  mark(label, terms) {
    const t = terms.find(x => x.length > 1) || terms[0];
    const i = t ? label.toLowerCase().indexOf(t) : -1;
    if (i < 0) return App.escapeHtml(label);
    return App.escapeHtml(label.slice(0, i)) + '<mark>' + App.escapeHtml(label.slice(i, i + t.length)) + '</mark>' + App.escapeHtml(label.slice(i + t.length));
  }

  setActive(i) {
    this.active = i;
    this.list.querySelectorAll('[role="option"]').forEach((o, n) => o.toggleAttribute('data-active', n === i));
    const el = this.list.querySelector(`#${this.id}-o${i}`);
    if (el) { this.input.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); }
    else this.input.removeAttribute('aria-activedescendant');
  }

  onKey(e) {
    const n = this.shown.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!this.isOpen) { this.open(); return; }
      if (n) this.setActive((this.active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
    } else if (e.key === 'Enter') {
      if (!this.isOpen) return;
      e.preventDefault();
      if (this.shown[this.active]) this.choose(this.shown[this.active].value);
    } else if (e.key === 'Escape') {
      if (!this.isOpen) return;
      // Close the list only; the dialog or drawer around it stays open.
      e.preventDefault();
      e.stopPropagation();
      this.close();
    }
  }

  choose(value) {
    const changed = this.select.value !== value;
    this.select.value = value;
    this.close();
    this.sync();
    if (changed) {
      this.select.dispatchEvent(new Event('input', { bubbles: true }));
      this.select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
}
PickerControl.seq = 0;

const Picker = {
  /** The picker for a <select>, made on first use. */
  for(select, opts = {}) {
    if (!select) return null;
    if (!select._picker) select._picker = new PickerControl(select, opts);
    return select._picker;
  },
};

/** Every facility the signed-in user may see: all pages, fetched once per page view and shared. */
App.facilities = {
  cached: null,
  all() {
    if (!this.cached) {
      this.cached = (async () => {
        const out = [];
        let page = 1, pages = 1;
        do {
          const res = await App.api('GET', `/facilities?page=${page}&per_page=2000`);
          out.push(...((res && res.data) || []));
          pages = (res && res.meta && res.meta.total_pages) || 1;
          page += 1;
        } while (page <= pages);
        return out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      })();
      // A failed fetch is not remembered, so "Try again" really tries again.
      this.cached.catch(() => { this.cached = null; });
    }
    return this.cached;
  },
  option(f) {
    return { value: f.id, label: f.name + (f.code ? ` (${f.code})` : ''), keywords: [f.district, f.level, f.subcounty].filter(Boolean).join(' '), meta: f.district || '' };
  },
  options() { return this.all().then(list => list.map(this.option)); },
};

/**
 * Ask before something that cannot be taken back. Resolves true when confirmed.
 *   if (!(await App.confirm({ title, body, confirm: 'Deactivate', danger: true }))) return;
 */
App.confirm = function ({ title, body = '', confirm = 'Confirm', cancel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'fp-confirm';
    d.setAttribute('aria-labelledby', 'fpConfirmTitle');
    d.innerHTML = `
      <div class="fp-confirm__icon${danger ? ' is-danger' : ''}" aria-hidden="true"><i class="ph ${danger ? 'ph-warning' : 'ph-question'}"></i></div>
      <h2 class="fp-confirm__title" id="fpConfirmTitle">${App.escapeHtml(title)}</h2>
      ${body ? `<p class="fp-confirm__body">${App.escapeHtml(body)}</p>` : ''}
      <div class="fp-confirm__actions">
        <button type="button" class="fp-btn fp-btn--secondary" data-act="cancel">${App.escapeHtml(cancel)}</button>
        <button type="button" class="fp-btn ${danger ? 'fp-btn--destructive' : 'fp-btn--primary'}" data-act="ok">${App.escapeHtml(confirm)}</button>
      </div>`;
    document.body.appendChild(d);
    const back = document.activeElement;
    let ok = false;
    d.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'ok') ok = true;
      if (act || e.target === d) d.close();
    });
    d.addEventListener('close', () => { d.remove(); back?.focus?.(); resolve(ok); });
    d.showModal();
    // The safe choice has focus, so Enter by reflex does not destroy anything.
    d.querySelector('[data-act="cancel"]').focus();
  });
};

/** What each role can do, in the product's words. Used by the welcome tour and the user form. */
App.ROLE_INFO = {
  facility_user: {
    summary: 'Records family planning visits for one facility.',
    can: ['Record a register entry for each client visit', 'Find and correct entries for your facility', 'Read your facility’s monthly report'],
  },
  reviewer: {
    summary: 'Reads entries and reports for one facility. Cannot add or change entries.',
    can: ['Read every entry recorded at your facility', 'Check the monthly report against the register', 'Preview what would be sent to DHIS2'],
  },
  facility_admin: {
    summary: 'Runs one facility: entries, its users, its monthly report and DHIS2 sync.',
    can: ['Record, correct and delete entries for your facility', 'Create accounts for facility users and reviewers', 'Send your facility’s monthly report to DHIS2'],
  },
  district_biostatistician: {
    summary: 'Oversees every facility in one district, including reports and DHIS2 sync.',
    can: ['See entries from every facility in your district', 'Send each facility’s monthly report to DHIS2', 'Create accounts for facility staff in your district'],
  },
  superadmin: {
    summary: 'Full access to every facility, user, report and the audit log.',
    can: ['Manage facilities and user accounts', 'See entries and reports for every facility', 'Review the audit log of every change'],
  },
};

/** The first-run tour lives in its own files and is fetched only when it is shown. */
App.tour = {
  VERSION: '20261130.1',
  key() { return 'fp.onboarded.' + ((App.user && App.user.id) || 'anon'); },
  seen() { try { return localStorage.getItem(this.key()) === '1'; } catch { return true; } },
  markSeen() { try { localStorage.setItem(this.key(), '1'); } catch { /* storage blocked: the tour simply shows again */ } },
  load() {
    if (!this.loading) {
      this.loading = new Promise((resolve, reject) => {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = `${APP_BASE}/static/css/onboarding.css?v=${this.VERSION}`;
        document.head.appendChild(css);
        const js = document.createElement('script');
        js.src = `${APP_BASE}/static/js/onboarding.js?v=${this.VERSION}`;
        js.onload = resolve;
        js.onerror = () => { this.loading = null; reject(new Error('tour unavailable')); };
        document.head.appendChild(js);
      });
    }
    return this.loading;
  },
  /** Open the tour now (Guide page, user menu, command palette). */
  async start(opts = {}) {
    try { await this.load(); } catch { App.showToast('Couldn’t open the tour. Check your connection and try again.', 'error'); return; }
    Onboarding.open(opts);
  },
  /** First visit to the dashboard on this browser: offer the tour once. */
  maybeStart() {
    if (!App.user || this.seen()) return;
    if (window.location.pathname !== APP_BASE + '/dashboard') return;
    this.start({ firstRun: true });
  },
};

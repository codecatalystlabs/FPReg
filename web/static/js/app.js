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
           role="alert" data-bs-autohide="true" data-bs-delay="4000">
        <div class="d-flex">
          <div class="toast-body">${message}</div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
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
    const items = () => [...menu.querySelectorAll('[role="menuitem"]')];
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
    out.push({ group: 'Actions', title: 'Show today’s submissions', icon: 'ph-calendar-check', href: `${APP_BASE}/submissions?preset=today`, keywords: 'today filter' });
    if (Shell.desktop.matches) out.push({ group: 'Actions', title: document.documentElement.classList.contains('sb-rail') ? 'Expand sidebar' : 'Collapse sidebar', icon: 'ph-sidebar-simple', run: () => Shell.setRail(!document.documentElement.classList.contains('sb-rail')), meta: '[' });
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

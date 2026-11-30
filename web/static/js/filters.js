/* FilterKit — reusable advanced filters for any list page.

   A page describes its filters once, as a schema; the kit builds the toolbar,
   the removable chips, the filter drawer, date presets, saved views and the
   pager, keeps everything in the URL (shareable, bookmarkable, back/forward
   works) and tells the page when to reload.

     const kit = FilterKit.mount(document.getElementById('filters'), {
       id: 'submissions',                       // namespace for saved views
       search: { placeholder: 'Search name…', param: 'search' },
       noun: ['result', 'results'],
       fields: [
         { key: 'date', type: 'date', label: 'Visit date' },               // toolbar button with presets
         { key: 'type', type: 'choice', label: 'Client type', place: 'bar', anyLabel: 'All',
           param: 'visit_type', options: [['new', 'New'], ['revisit', 'Revisit']] },
         { key: 'sex', type: 'choice', label: 'Sex', section: 'Client', options: [['F', 'Female'], ['M', 'Male']] },
         { key: 'method', type: 'multi', label: 'FP method', section: 'FP method provided', groups: [...] },
         { key: 'referred', type: 'flag', label: 'Referred', section: 'Services' },
         { key: 'facility', type: 'select', label: 'Facility', section: 'Facility', anyLabel: 'All facilities' },
         { key: 'sort', type: 'select', label: 'Sort by', section: 'Order', isSort: true, options: [...] },
       ],
       count: async (params) => 42,             // optional: live result count on the drawer's button
       onChange: (kit) => load(),               // called whenever filters, page or page size change
     });

   Field types: date · choice (one of, segmented) · multi (any of, chips) · flag (on/off chip) · select.
   Options are [value, label] pairs or { value, label, keywords, count } objects.
   A select whose options come from the server takes `load: async () => options` (and `noun`,
   `icon`): it becomes a type-to-filter Picker that shows loading, empty and failed states,
   fetched the first time the drawer opens. kit.ensureOptions(key) fetches earlier, e.g. so a
   chip restored from the URL shows the facility's name.

   kit.params()        URLSearchParams for the API (no paging)
   kit.state           current values, including q, page and per
   kit.set(patch)      change values programmatically
   kit.setOptions(key, options), kit.setCounts({ choiceValue: n }), kit.setTotal(n)
   kit.renderPager(navEl, meta), kit.hasFilters(), kit.clear()

   Typing in the search box also offers matching filter values ("fem" → Sex: Female),
   so most filters can be set from the keyboard without opening the drawer. */

const FilterKit = (() => {
  const esc = (s) => App.escapeHtml(s);

  const PRESETS = [
    ['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'],
    ['this_month', 'This month'], ['last_month', 'Last month'], ['this_year', 'This year'],
  ];
  const PRESET_LABEL = Object.fromEntries(PRESETS);

  function presetRange(preset) {
    const t = new Date();
    const d = (y, m, day) => App.localDate(new Date(y, m, day));
    const Y = t.getFullYear(), M = t.getMonth(), D = t.getDate();
    switch (preset) {
      case 'today': return [d(Y, M, D), d(Y, M, D)];
      case 'yesterday': return [d(Y, M, D - 1), d(Y, M, D - 1)];
      case '7d': return [d(Y, M, D - 6), d(Y, M, D)];
      case '30d': return [d(Y, M, D - 29), d(Y, M, D)];
      case 'this_month': return [d(Y, M, 1), d(Y, M, D)];
      case 'last_month': return [d(Y, M - 1, 1), d(Y, M, 0)];
      case 'this_year': return [d(Y, 0, 1), d(Y, M, D)];
      default: return ['', ''];
    }
  }
  const fmtDate = (iso) => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  const normOption = (o) => Array.isArray(o) ? { value: String(o[0]), label: String(o[1]) } : { ...o, value: String(o.value), label: String(o.label ?? o.value) };
  const isEmpty = (v) => Array.isArray(v) ? v.length === 0 : !v;

  let seq = 0;

  class Kit {
    constructor(root, cfg) {
      this.root = root;
      this.cfg = cfg;
      this.uid = 'fk' + (++seq);
      this.noun = cfg.noun || ['result', 'results'];
      this.perOptions = (cfg.perOptions || [25, 50, 100]).map(String);
      this.perDefault = String(cfg.perDefault || this.perOptions[0]);
      this.searchCfg = cfg.search === false ? null : { placeholder: 'Search', label: 'Search', param: 'search', ...(cfg.search || {}) };
      this.fields = (cfg.fields || []).filter(f => !f.hidden).map(f => {
        const field = { param: f.key, ...f };
        if (f.groups) field.groups = f.groups.map(g => ({ label: g.label, options: g.options.map(normOption) }));
        field.options = (f.options || []).map(normOption);
        return field;
      });
      this.dateField = this.fields.find(f => f.type === 'date') || null;
      this.barFields = this.fields.filter(f => f.place === 'bar' && f.type === 'choice');
      this.drawerFields = this.fields.filter(f => f.type !== 'date' && !this.barFields.includes(f));
      this.counts = {};
      this.total = null;
      this.state = this.readURL();
      this.build();
      this.bind();
      this.sync();
    }

    $(name) { return document.getElementById(`${this.uid}-${name}`); }
    field(key) { return this.fields.find(f => f.key === key); }
    optionsOf(f) { return f.groups ? f.groups.flatMap(g => g.options) : f.options; }
    optLabel(f, value) { const o = this.optionsOf(f).find(x => x.value === String(value)); return o ? o.label : (f.missingLabel || String(value)); }

    /* ---------- State and URL ---------- */
    empty() {
      const s = { q: '', page: 1, per: this.perDefault };
      if (this.dateField) Object.assign(s, { preset: '', from: '', to: '' });
      this.fields.forEach(f => { if (f.type !== 'date') s[f.key] = f.type === 'multi' ? [] : ''; });
      return s;
    }
    readURL() {
      const p = new URLSearchParams(location.search);
      if (this.cfg.legacy) this.cfg.legacy(p);
      const s = this.empty();
      Object.keys(s).forEach(k => {
        const v = p.get(k);
        if (v == null || v === '') return;
        s[k] = Array.isArray(s[k]) ? v.split(',').filter(Boolean) : v;
      });
      s.page = Math.max(1, parseInt(s.page, 10) || 1);
      if (!this.perOptions.includes(String(s.per))) s.per = this.perDefault;
      if (s.preset && s.preset !== 'custom' && !PRESET_LABEL[s.preset]) s.preset = '';
      this.fields.forEach(f => {
        if (f.type === 'choice' && s[f.key] && !f.options.some(o => o.value === s[f.key])) s[f.key] = '';
        if (f.type === 'flag' && s[f.key] && s[f.key] !== 'yes') s[f.key] = '';
      });
      return s;
    }
    query(s = this.state, withPage = true) {
      const p = new URLSearchParams();
      Object.keys(s).forEach(k => {
        let v = s[k];
        if (Array.isArray(v)) v = v.join(',');
        if (k === 'per' && String(v) === this.perDefault) return;
        if (k === 'page' && (!withPage || Number(v) <= 1)) return;
        if (v !== '' && v != null) p.set(k, v);
      });
      return p.toString();
    }
    writeURL(push) {
      const qs = this.query();
      const url = location.pathname + (qs ? '?' + qs : '');
      if (url === location.pathname + location.search) return;
      history[push ? 'pushState' : 'replaceState'](null, '', url);
      document.dispatchEvent(new CustomEvent('fp:filters-changed'));
    }
    commit(push = true) {
      this.writeURL(push);
      this.sync();
      if (this.cfg.onChange) this.cfg.onChange(this);
    }

    /* ---------- Dates ---------- */
    dateRange(s = this.state) {
      if (!this.dateField) return ['', ''];
      if (s.preset && s.preset !== 'custom') return presetRange(s.preset);
      return [s.from || '', s.to || ''];
    }
    dateLabel(s = this.state) {
      if (!this.dateField) return '';
      if (s.preset && PRESET_LABEL[s.preset]) return PRESET_LABEL[s.preset];
      if (s.from && s.to) return s.from === s.to ? fmtDate(s.from) : `${fmtDate(s.from)} – ${fmtDate(s.to)}`;
      if (s.from) return `From ${fmtDate(s.from)}`;
      if (s.to) return `Until ${fmtDate(s.to)}`;
      return '';
    }

    /* ---------- API params ---------- */
    params(s = this.state, { skip = [] } = {}) {
      const p = new URLSearchParams();
      if (this.searchCfg && s.q) p.set(this.searchCfg.param, s.q.trim());
      this.fields.forEach(f => {
        if (skip.includes(f.key)) return;
        if (f.type === 'date') {
          const [from, to] = this.dateRange(s);
          const names = f.params || ['date_from', 'date_to'];
          if (from) p.set(names[0], from);
          if (to) p.set(names[1], to);
          return;
        }
        const v = s[f.key];
        if (isEmpty(v)) return;
        if (f.toParams) { f.toParams(v, p); return; }
        p.set(f.param, Array.isArray(v) ? v.join(',') : v);
      });
      return p;
    }

    /* ---------- Active filters ---------- */
    active(s = this.state) {
      const out = [];
      this.fields.forEach(f => {
        if (f.type === 'date') {
          const label = this.dateLabel(s);
          if (label) out.push({ f, id: f.key, key: f.label, val: label, clear: x => { x.preset = ''; x.from = ''; x.to = ''; } });
          return;
        }
        const v = s[f.key];
        if (isEmpty(v) || this.barFields.includes(f)) return;
        let key = f.chip != null ? f.chip : f.label, val;
        if (f.type === 'flag') { key = ''; val = f.label; }
        else if (f.type === 'multi') val = v.map(x => this.optLabel(f, x)).join(', ');
        else val = this.optLabel(f, v);
        out.push({ f, id: f.key, key, val, clear: x => { x[f.key] = Array.isArray(v) ? [] : ''; } });
      });
      return out;
    }
    hasFilters(s = this.state) {
      return !!(s.q || this.barFields.some(f => s[f.key]) || this.active(s).some(a => !a.f.isSort));
    }
    clear() {
      const per = this.state.per;
      this.state = this.empty();
      this.state.per = per;
      this.commit(true);
    }
    set(patch, { push = true } = {}) {
      Object.assign(this.state, patch);
      if (!('page' in patch)) this.state.page = 1;
      this.commit(push);
    }
    setPage(n) { this.state.page = n; this.commit(true); }

    /* ---------- Build ---------- */
    build() {
      const id = (n) => `${this.uid}-${n}`;
      const sc = this.searchCfg;
      const drawerCount = this.drawerFields.length;

      this.root.classList.add('fp-card');
      if (!this.root.getAttribute('aria-label')) this.root.setAttribute('aria-label', 'Filters');
      this.root.innerHTML = `
        <div class="flt">
          <div class="flt__row">
            ${sc ? `<div class="flt__searchwrap">
              <label class="fp-control flt__search">
                <i class="ph ph-magnifying-glass fp-icon" aria-hidden="true"></i>
                <span class="sr-only">${esc(sc.label)}</span>
                <input class="fp-control__input" id="${id('search')}" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false"
                  placeholder="${esc(sc.placeholder)}" data-search-focus aria-keyshortcuts="/"
                  role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="${id('sug')}">
                <button type="button" class="flt__clear-search" id="${id('searchClear')}" aria-label="Clear search" hidden><i class="ph ph-x" aria-hidden="true"></i></button>
                <kbd class="kbd" aria-hidden="true">/</kbd>
              </label>
              <div class="flt-sug" id="${id('sug')}" role="listbox" aria-label="Matching filters" hidden></div>
            </div>` : ''}
            ${this.dateField ? `<button type="button" class="fp-btn fp-btn--secondary" id="${id('dateBtn')}" aria-haspopup="dialog" aria-expanded="false" aria-controls="${id('datePop')}">
              <i class="ph ph-calendar-blank fp-icon" aria-hidden="true"></i><span id="${id('dateLabel')}"></span><i class="ph ph-caret-down fp-icon flt-caret" aria-hidden="true" style="font-size:var(--icon-16)"></i>
            </button>` : ''}
            ${this.barFields.map(f => `<div class="fp-seg flt-seg" role="radiogroup" aria-label="${esc(f.label)}" data-bar="${esc(f.key)}">
              ${[{ value: '', label: f.anyLabel || 'All', count: f.anyCount }, ...f.options].map(o => `
                <label class="fp-seg__opt"><input type="radio" name="${id('bar-' + f.key)}" value="${esc(o.value)}"><span>${esc(o.label)} <span class="flt-seg__count" data-count="${esc(o.count || '')}"></span></span></label>`).join('')}
            </div>`).join('')}
            <span class="flt__spacer"></span>
            ${drawerCount ? `<button type="button" class="fp-btn fp-btn--secondary" id="${id('moreBtn')}" aria-haspopup="dialog" aria-controls="${id('drawer')}" aria-keyshortcuts="F">
              <i class="ph ph-sliders-horizontal fp-icon" aria-hidden="true"></i>Filters<span class="flt-btn-count" id="${id('moreCount')}" hidden></span>
            </button>` : ''}
            <button type="button" class="fp-btn fp-btn--secondary" id="${id('viewsBtn')}" aria-haspopup="dialog" aria-expanded="false" aria-controls="${id('viewsPop')}">
              <i class="ph ph-bookmark-simple fp-icon" aria-hidden="true"></i><span class="flt-label-wide">Views</span><i class="ph ph-caret-down fp-icon flt-caret" aria-hidden="true" style="font-size:var(--icon-16)"></i>
            </button>
          </div>
          <div class="flt__chips" id="${id('chips')}" hidden>
            <span class="sr-only" id="${id('chipsLabel')}">Active filters</span>
            <div id="${id('chipList')}" class="flt-chiplist" role="list" aria-labelledby="${id('chipsLabel')}"></div>
            <button type="button" class="fp-btn fp-btn--ghost fp-btn--sm" id="${id('clearAll')}">Clear all</button>
            <span class="flt__summary" id="${id('summary')}" aria-live="polite"></span>
          </div>
        </div>`;

      const layer = document.createElement('div');
      layer.innerHTML = `
        ${this.dateField ? `<div class="flt-pop" id="${id('datePop')}" role="dialog" aria-label="${esc(this.dateField.label)}" hidden>
          <div class="flt-pop__list" id="${id('datePresets')}" role="group" aria-label="Date presets"></div>
          <form class="flt-pop__section" id="${id('dateForm')}">
            <span class="fp-label">Custom range</span>
            <div class="flt-pop__grid">
              <label class="fp-field"><span class="fp-help">From</span><span class="fp-control"><input type="date" class="fp-control__input" id="${id('from')}" aria-describedby="${id('dateErr')}"></span></label>
              <label class="fp-field"><span class="fp-help">To</span><span class="fp-control"><input type="date" class="fp-control__input" id="${id('to')}" aria-describedby="${id('dateErr')}"></span></label>
            </div>
            <p class="fp-help fp-help--error" id="${id('dateErr')}" role="alert" hidden><i class="ph ph-warning-circle fp-icon" aria-hidden="true"></i><span></span></p>
            <div class="flt-pop__actions"><button type="submit" class="fp-btn fp-btn--primary fp-btn--sm">Apply range</button></div>
          </form>
        </div>` : ''}
        <div class="flt-pop" id="${id('viewsPop')}" role="dialog" aria-label="Saved views" hidden>
          <div class="flt-pop__list" id="${id('viewsList')}"></div>
          <form class="flt-pop__section" id="${id('viewForm')}">
            <label class="fp-field">
              <span class="fp-label">Save current filters</span>
              <span class="fp-control"><input class="fp-control__input" id="${id('viewName')}" maxlength="40" autocomplete="off"></span>
              <span class="fp-help">Reopen it from this menu, or search for it with ${Shell.isMac ? '⌘K' : 'Ctrl K'}.</span>
            </label>
            <div class="flt-pop__actions"><button type="submit" class="fp-btn fp-btn--primary fp-btn--sm"><i class="ph ph-bookmark-simple fp-icon" aria-hidden="true" style="font-size:var(--icon-16)"></i>Save view</button></div>
          </form>
          <div class="flt-pop__foot">
            <button type="button" class="fp-btn fp-btn--ghost fp-btn--sm" id="${id('copyLink')}"><i class="ph ph-link-simple fp-icon" aria-hidden="true" style="font-size:var(--icon-16)"></i>Copy link to this view</button>
          </div>
        </div>
        ${drawerCount ? `<dialog class="flt-drawer" id="${id('drawer')}" aria-labelledby="${id('drawerTitle')}">
          <div class="flt-drawer__head">
            <div class="flt-drawer__titles">
              <h2 class="flt-drawer__title" id="${id('drawerTitle')}">Filters</h2>
              <p class="flt-drawer__sub">${this.cfg.count ? 'The count updates as you choose.' : 'Choose, then show the results.'}</p>
            </div>
            <button type="button" class="fp-iconbtn fp-iconbtn--ghost" data-close aria-label="Close filters"><i class="ph ph-x fp-icon" aria-hidden="true"></i></button>
          </div>
          <form class="flt-drawer__body" id="${id('form')}" novalidate>${this.sectionsHtml()}</form>
          <div class="flt-drawer__foot">
            <button type="button" class="fp-btn fp-btn--ghost" id="${id('reset')}">Reset all</button>
            <button type="submit" form="${id('form')}" class="fp-btn fp-btn--primary" id="${id('apply')}"><span class="flt-live" id="${id('live')}" aria-live="polite">Show results</span></button>
          </div>
        </dialog>` : ''}`;
      document.body.appendChild(layer);
      this.layer = layer;
      this.form = drawerCount ? this.$('form') : null;
      this.drawer = drawerCount ? this.$('drawer') : null;
      // Server-loaded selects (facilities, users) become type-to-filter pickers that show their loading state.
      this.pickers = {};
      if (this.form) this.drawerFields.filter(f => f.type === 'select' && f.load).forEach(f => {
        this.pickers[f.key] = Picker.for(this.form.elements[f.key], {
          noun: f.noun || [f.label.toLowerCase(), f.label.toLowerCase() + 's'], icon: f.icon || 'ph-magnifying-glass', labelledby: `${this.uid}-l-${f.key}`,
        });
      });
    }

    /** Drawer sections, in schema order; fields sharing a `section` name sit together. */
    sectionsHtml() {
      const sections = [];
      this.drawerFields.forEach(f => {
        const title = f.section || f.label;
        let sec = sections.find(x => x.title === title);
        if (!sec) { sec = { title, fields: [] }; sections.push(sec); }
        sec.fields.push(f);
      });
      return sections.map((sec, i) => {
        const sid = `${this.uid}-sec${i}`;
        const keys = sec.fields.map(f => f.key).join(' ');
        let html = '';
        let flags = [];
        const flushFlags = () => {
          if (!flags.length) return;
          html += `<div class="flt-chips" role="group" aria-label="${esc(sec.title)} options">${flags.map(f => `
            <label class="fp-chip fp-chip--checkbox"><input class="fp-chip__input" type="checkbox" name="${esc(f.key)}" value="yes"><span class="fp-chip__mark"><i class="ph ph-check" aria-hidden="true"></i></span>${esc(f.label)}</label>`).join('')}</div>`;
          flags = [];
        };
        sec.fields.forEach(f => {
          if (f.type === 'flag') { flags.push(f); return; }
          flushFlags();
          html += `<div data-field="${esc(f.key)}">${this.fieldHtml(f, sec.fields.length === 1 && sec.title === f.label)}</div>`;
        });
        flushFlags();
        const help = sec.fields.length === 1 && sec.fields[0].help ? `<p class="fp-help flt-sec__help">${esc(sec.fields[0].help)}</p>` : '';
        return `<section class="flt-sec" aria-labelledby="${sid}" data-keys="${esc(keys)}">
          <div class="flt-sec__head"><h3 class="flt-sec__title" id="${sid}">${esc(sec.title)}</h3><button type="button" class="flt-sec__reset" data-reset="${esc(keys)}" hidden>Reset</button></div>
          ${help}${html}</section>`;
      }).join('');
    }

    fieldHtml(f, labelIsTitle) {
      const lid = `${this.uid}-l-${f.key}`;
      const label = labelIsTitle ? `<span class="sr-only" id="${lid}">${esc(f.label)}</span>` : `<span class="fp-label" id="${lid}">${esc(f.label)}</span>`;
      if (f.type === 'choice') {
        return `<div class="fp-field">${label}<div class="fp-seg" role="radiogroup" aria-labelledby="${lid}">
          ${[{ value: '', label: f.anyLabel || 'Any' }, ...f.options].map(o => `<label class="fp-seg__opt"><input type="radio" name="${esc(f.key)}" value="${esc(o.value)}"><span>${esc(o.label)}</span></label>`).join('')}
        </div></div>`;
      }
      if (f.type === 'select' && f.load) {
        return `<div class="fp-field">${label}<span class="fp-control">
          <select class="fp-control__input" name="${esc(f.key)}">${this.selectOptionsHtml(f)}</select>
          <i class="ph ph-caret-down fp-icon fp-control__caret" aria-hidden="true"></i></span></div>`;
      }
      if (f.type === 'select') {
        return `<label class="fp-field">${label}<span class="fp-control">
          <select class="fp-control__input" name="${esc(f.key)}">${this.selectOptionsHtml(f)}</select>
          <i class="ph ph-caret-down fp-icon fp-control__caret" aria-hidden="true"></i></span></label>`;
      }
      // multi
      return `<div class="fp-field">${label}<div data-multi="${esc(f.key)}" class="d-flex flex-column gap-3" role="group" aria-labelledby="${lid}">${this.multiHtml(f)}</div></div>`;
    }
    selectOptionsHtml(f) {
      return `<option value="">${esc(f.anyLabel || 'Any')}</option>` + f.options.map(o => `<option value="${esc(o.value)}"${o.keywords ? ` data-kw="${esc(o.keywords)}"` : ''}${o.meta ? ` data-meta="${esc(o.meta)}"` : ''}>${esc(o.label)}</option>`).join('');
    }
    multiHtml(f) {
      const chip = (o) => `<label class="fp-chip fp-chip--checkbox"><input class="fp-chip__input" type="checkbox" name="${esc(f.key)}" value="${esc(o.value)}"><span class="fp-chip__mark"><i class="ph ph-check" aria-hidden="true"></i></span>${esc(o.label)}${o.count != null ? ` <span class="flt-opt-count">${Number(o.count).toLocaleString()}</span>` : ''}</label>`;
      if (f.groups) {
        return f.groups.map(g => `<div role="group" aria-label="${esc(g.label)}"><p class="flt-group-label">${esc(g.label)}</p>
          <div class="flt-chips" style="margin-top:var(--space-2)">${g.options.map(chip).join('')}</div></div>`).join('');
      }
      if (!f.options.length) return `<p class="fp-help">${esc(f.emptyText || 'No options yet.')}</p>`;
      return `<div class="flt-chips">${f.options.map(chip).join('')}</div>`;
    }

    /** Replace a field's options after loading them (facilities, users, option sets). */
    setOptions(key, options) {
      const f = this.field(key);
      if (!f) return;
      f.options = (options || []).map(normOption);
      if (this.form) {
        if (f.type === 'select' && this.form.elements[key]) {
          this.form.elements[key].innerHTML = this.selectOptionsHtml(f);
        } else if (f.type === 'multi') {
          const box = this.form.querySelector(`[data-multi="${CSS.escape(key)}"]`);
          if (box) box.innerHTML = this.multiHtml(f);
        }
        if (this.drawer.open) this.stateToForm(this.draft || this.state);
        this.pickers[key]?.sync();
      }
      this.renderChips();
    }

    /**
     * Fetch a field's options from its `load` function, once. The drawer's picker shows the
     * wait, an empty list or a failure with "Try again"; chips get real labels when it lands.
     */
    ensureOptions(key) {
      const f = this.field(key);
      if (!f || !f.load || f.loaded) return Promise.resolve();
      if (f.loading) return f.loading;
      const run = async () => { this.setOptions(key, await f.load()); f.loaded = true; };
      const picker = this.pickers[key];
      f.loading = (picker ? picker.load(run) : run().catch(() => {})).finally(() => { f.loading = null; });
      return f.loading;
    }

    /* ---------- Toolbar ---------- */
    sync() {
      const s = this.state;
      if (this.searchCfg) {
        const input = this.$('search');
        if (document.activeElement !== input) input.value = s.q;
        this.$('searchClear').hidden = !input.value;
      }
      if (this.dateField) this.$('dateLabel').textContent = this.dateLabel() || this.dateField.anyLabel || 'Any date';
      this.barFields.forEach(f => {
        this.root.querySelectorAll(`[data-bar="${CSS.escape(f.key)}"] input`).forEach(r => { r.checked = r.value === (s[f.key] || ''); });
      });
      this.renderChips();
      this.renderSummary();
    }

    renderChips() {
      const list = this.active();
      this.$('chips').hidden = list.length === 0 && !this.state.q && !this.barFields.some(f => this.state[f.key]);
      this.$('chipList').innerHTML = list.map(a => {
        const full = (a.key ? a.key + ': ' : '') + a.val;
        return `<span class="flt-chip" role="listitem" title="${esc(full)}">
          <button type="button" class="flt-chip__body" data-edit="${esc(a.id)}" aria-label="Change filter ${esc(full)}">${a.key ? `<span class="flt-chip__key">${esc(a.key)}:</span>` : ''}<span class="flt-chip__val">${esc(a.val)}</span></button>
          <button type="button" class="flt-chip__x" data-chip="${esc(a.id)}" aria-label="Remove filter ${esc(full)}"><i class="ph ph-x fp-icon" aria-hidden="true"></i></button>
        </span>`;
      }).join('');
      const more = this.$('moreBtn');
      if (more) {
        const n = list.filter(a => this.drawerFields.includes(a.f)).length;
        const c = this.$('moreCount');
        c.hidden = n === 0;
        c.textContent = n;
        more.setAttribute('aria-label', n ? `Filters, ${n} active` : 'Filters');
      }
    }
    renderSummary() {
      const el = this.$('summary');
      if (!el) return;
      el.textContent = this.total == null ? '' : `${this.total.toLocaleString()} ${this.total === 1 ? this.noun[0] : this.noun[1]}`;
    }
    /** Total rows matching the current filters; shown beside the chips. */
    setTotal(n) { this.total = n; this.renderSummary(); }
    /** Counts for toolbar choices, keyed by each option's `count` name. */
    setCounts(counts) {
      this.counts = counts || {};
      this.root.querySelectorAll('[data-count]').forEach(el => {
        const n = el.dataset.count ? this.counts[el.dataset.count] : null;
        el.textContent = n == null ? '' : Number(n).toLocaleString();
      });
    }

    /* ---------- Type-to-filter suggestions ---------- */
    suggestions(text) {
      const terms = text.toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.length || terms.join('').length < 2) return [];
      const s = this.state;
      const out = [];
      const matches = (hay) => {
        const words = hay.toLowerCase().split(/[^a-z0-9+<]+/).filter(Boolean);
        return terms.every(t => words.some(w => w.startsWith(t)));
      };
      const add = (f, valueLabel, hay, apply) => {
        if (out.length < 6 && matches(`${f.label} ${f.section || ''} ${hay}`)) out.push({ key: f.type === 'flag' ? '' : (f.chip != null ? f.chip : f.label), val: valueLabel, apply });
      };
      this.fields.forEach(f => {
        if (f.isSort) return;
        if (f.type === 'date') {
          PRESETS.forEach(([v, l]) => { if (s.preset !== v) add(f, l, l, x => { x.preset = v; x.from = ''; x.to = ''; }); });
          return;
        }
        if (f.type === 'flag') {
          if (!s[f.key]) add(f, f.label, f.keywords || '', x => { x[f.key] = 'yes'; });
          return;
        }
        this.optionsOf(f).forEach(o => {
          const on = f.type === 'multi' ? s[f.key].includes(o.value) : s[f.key] === o.value;
          if (on) return;
          add(f, o.label, `${o.label} ${o.value} ${o.keywords || ''}`, x => {
            x[f.key] = f.type === 'multi' ? [...x[f.key], o.value] : o.value;
          });
        });
      });
      return out;
    }
    renderSuggestions() {
      const input = this.$('search');
      const box = this.$('sug');
      this.sug = document.activeElement === input ? this.suggestions(input.value) : [];
      this.sugIndex = -1;
      input.removeAttribute('aria-activedescendant');
      if (!this.sug.length) { box.hidden = true; input.setAttribute('aria-expanded', 'false'); return; }
      box.innerHTML = '<p class="flt-sug__head" role="presentation">Filter by</p>' + this.sug.map((x, i) => `
        <div class="flt-sug__opt" role="option" id="${this.uid}-sug-${i}" data-index="${i}" aria-selected="false">
          <i class="ph ph-funnel-simple fp-icon" aria-hidden="true"></i>${x.key ? `<span class="flt-sug__key">${esc(x.key)}:</span>` : ''}<span class="flt-sug__val">${esc(x.val)}</span><kbd class="kbd" aria-hidden="true">Enter</kbd>
        </div>`).join('');
      box.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }
    moveSuggestion(step) {
      if (!this.sug || !this.sug.length) return false;
      const n = this.sug.length;
      // -1 is "no suggestion": Enter then runs a plain search.
      this.sugIndex = ((this.sugIndex + 1 + step + (n + 1)) % (n + 1)) - 1;
      const input = this.$('search');
      this.$('sug').querySelectorAll('[role="option"]').forEach(o => o.setAttribute('aria-selected', String(Number(o.dataset.index) === this.sugIndex)));
      if (this.sugIndex >= 0) input.setAttribute('aria-activedescendant', `${this.uid}-sug-${this.sugIndex}`);
      else input.removeAttribute('aria-activedescendant');
      return true;
    }
    applySuggestion(i) {
      const x = this.sug && this.sug[i];
      if (!x) return;
      clearTimeout(this.searchTimer);
      x.apply(this.state);
      this.state.q = '';
      this.state.page = 1;
      const input = this.$('search');
      input.value = '';
      this.hideSuggestions();
      this.commit(true);
      input.focus();
    }
    hideSuggestions() {
      this.sug = [];
      this.sugIndex = -1;
      const box = this.$('sug');
      if (box) box.hidden = true;
      const input = this.$('search');
      if (input) { input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
    }

    /* ---------- Events ---------- */
    bind() {
      window.addEventListener('popstate', () => {
        this.state = this.readURL();
        this.sync();
        if (this.cfg.onChange) this.cfg.onChange(this);
      });

      if (this.searchCfg) this.bindSearch();

      this.barFields.forEach(f => {
        this.root.querySelectorAll(`[data-bar="${CSS.escape(f.key)}"] input`).forEach(r => r.addEventListener('change', () => {
          this.state[f.key] = r.value;
          this.state.page = 1;
          this.commit(true);
        }));
      });

      this.$('chipList').addEventListener('click', (e) => {
        const edit = e.target.closest('[data-edit]');
        if (edit) { this.editFilter(edit.dataset.edit); return; }
        const btn = e.target.closest('[data-chip]');
        if (!btn) return;
        const a = this.active().find(x => x.id === btn.dataset.chip);
        if (!a) return;
        a.clear(this.state);
        this.state.page = 1;
        this.commit(true);
        // Keep focus in the chip row so keyboard users aren't dropped to <body>.
        requestAnimationFrame(() => (this.$('chipList').querySelector('.flt-chip__x') || this.$('search') || this.$('viewsBtn')).focus());
      });
      this.$('clearAll').addEventListener('click', () => {
        this.clear();
        (this.$('search') || this.$('viewsBtn')).focus();
      });

      this.bindPopovers();
      if (this.dateField) this.bindDate();
      this.bindViews();
      if (this.drawer) this.bindDrawer();

      // F opens the filter drawer, the way / focuses search.
      document.addEventListener('keydown', (e) => {
        if (e.key.toLowerCase() !== 'f' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || !this.drawer) return;
        if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
        if (document.querySelector('dialog[open], .modal.show')) return;
        e.preventDefault();
        this.openDrawer();
      });
    }

    bindSearch() {
      const input = this.$('search');
      const clear = this.$('searchClear');
      const runSearch = (push) => {
        clearTimeout(this.searchTimer);
        const v = input.value.trim();
        if (v === this.state.q) return;
        this.state.q = v;
        this.state.page = 1;
        this.commit(push);
      };
      input.addEventListener('input', () => {
        clear.hidden = !input.value;
        this.renderSuggestions();
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => runSearch(false), 300);
      });
      input.addEventListener('focus', () => this.renderSuggestions());
      input.addEventListener('blur', () => setTimeout(() => this.hideSuggestions(), 120));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' && this.moveSuggestion(1)) { e.preventDefault(); return; }
        if (e.key === 'ArrowUp' && this.moveSuggestion(-1)) { e.preventDefault(); return; }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (this.sugIndex >= 0) this.applySuggestion(this.sugIndex);
          else { this.hideSuggestions(); runSearch(true); }
          return;
        }
        if (e.key === 'Escape') {
          if (this.sug && this.sug.length) { e.preventDefault(); e.stopPropagation(); this.hideSuggestions(); return; }
          if (input.value) { e.preventDefault(); e.stopPropagation(); clearAll(); }
        }
      });
      const clearAll = () => {
        input.value = '';
        clear.hidden = true;
        this.hideSuggestions();
        runSearch(true);
        input.focus();
      };
      clear.addEventListener('click', (e) => { e.preventDefault(); clearAll(); });
      // mousedown, not click: the input must not lose focus (and close the list) first.
      this.$('sug').addEventListener('mousedown', (e) => {
        const opt = e.target.closest('[role="option"]');
        if (!opt) return;
        e.preventDefault();
        this.applySuggestion(Number(opt.dataset.index));
      });
    }

    /* ---------- Popovers ---------- */
    bindPopovers() {
      this.openPop = null;
      document.addEventListener('pointerdown', (e) => {
        if (this.openPop && !this.openPop.pop.contains(e.target) && !this.openPop.btn.contains(e.target)) this.hidePop();
      });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.openPop) { e.preventDefault(); this.hidePop(true); } });
      window.addEventListener('resize', () => this.hidePop());
      document.querySelector('.content-area')?.addEventListener('scroll', () => this.hidePop(), { passive: true });
    }
    showPop(pop, btn) {
      this.hidePop();
      const r = btn.getBoundingClientRect();
      pop.hidden = false;
      const w = pop.offsetWidth, h = pop.offsetHeight;
      pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
      // Open below the button; flip above when there is no room (short phone screens).
      const below = r.bottom + 6;
      pop.style.top = (below + h > window.innerHeight - 8 && r.top - 6 - h > 8 ? r.top - 6 - h : Math.max(8, Math.min(below, window.innerHeight - h - 8))) + 'px';
      btn.setAttribute('aria-expanded', 'true');
      this.openPop = { pop, btn };
      pop.querySelector('button, input, a')?.focus();
    }
    hidePop(restoreFocus) {
      if (!this.openPop) return;
      this.openPop.pop.hidden = true;
      this.openPop.btn.setAttribute('aria-expanded', 'false');
      if (restoreFocus) this.openPop.btn.focus();
      this.openPop = null;
    }
    togglePop(pop, btn, render) {
      if (this.openPop && this.openPop.pop === pop) { this.hidePop(true); return; }
      render();
      this.showPop(pop, btn);
    }

    bindDate() {
      const presets = this.$('datePresets');
      const render = () => {
        const s = this.state;
        presets.innerHTML = [['', this.dateField.anyLabel || 'Any date'], ...PRESETS].map(([v, l]) => {
          const [a, b] = presetRange(v);
          const hint = v ? (a === b ? fmtDate(a) : `${fmtDate(a).replace(/ \d{4}$/, '')} – ${fmtDate(b)}`) : '';
          const on = (s.preset || '') === v && !(v === '' && (s.from || s.to));
          return `<button type="button" class="fp-menu__item" aria-pressed="${on}" data-preset="${v}">
            <i class="ph ${on ? 'ph-check' : 'ph-calendar-blank'} fp-icon" aria-hidden="true"></i>${esc(l)}${hint ? `<span class="fp-menu__meta">${esc(hint)}</span>` : ''}</button>`;
        }).join('');
        const [f, t] = this.dateRange();
        const custom = s.preset === 'custom' || !s.preset;
        this.$('from').value = custom ? (s.from || '') : f;
        this.$('to').value = custom ? (s.to || '') : t;
        this.$('dateErr').hidden = true;
        ['from', 'to'].forEach(n => this.$(n).removeAttribute('aria-invalid'));
      };
      this.$('dateBtn').addEventListener('click', () => this.togglePop(this.$('datePop'), this.$('dateBtn'), render));
      presets.addEventListener('click', (e) => {
        const b = e.target.closest('[data-preset]');
        if (!b) return;
        Object.assign(this.state, { preset: b.dataset.preset, from: '', to: '', page: 1 });
        this.hidePop(true);
        this.commit(true);
      });
      presets.addEventListener('keydown', (e) => {
        const items = [...presets.querySelectorAll('button')];
        const i = items.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
        if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      });
      this.$('dateForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const from = this.$('from').value, to = this.$('to').value;
        const err = this.$('dateErr');
        const fail = (msg) => {
          err.querySelector('span').textContent = msg;
          err.hidden = false;
          ['from', 'to'].forEach(n => this.$(n).setAttribute('aria-invalid', 'true'));
          this.$('from').focus();
        };
        if (!from && !to) return fail('Choose a start or end date');
        if (from && to && from > to) return fail('The start date is after the end date');
        Object.assign(this.state, { preset: 'custom', from, to, page: 1 });
        this.hidePop(true);
        this.commit(true);
      });
    }

    /* ---------- Saved views ---------- */
    bindViews() {
      const page = this.cfg.id;
      const list = this.$('viewsList');
      const name = this.$('viewName');
      const suggestName = () => {
        const parts = [];
        this.barFields.forEach(f => { if (this.state[f.key]) parts.push(this.optLabel(f, this.state[f.key])); });
        this.active().filter(a => !a.f.isSort).slice(0, 3).forEach(a => parts.push(a.val));
        if (this.state.q) parts.push(`“${this.state.q}”`);
        return parts.join(' · ').slice(0, 40);
      };
      const render = () => {
        const views = App.views.list(page);
        const cur = Shell.normQuery(this.query(this.state, false));
        list.innerHTML = views.length ? views.map(v => {
          const on = Shell.normQuery(v.query) === cur;
          return `<div class="flt-view">
            <a class="fp-menu__item" href="?${esc(v.query)}" data-view-query="${esc(v.query)}" ${on ? 'aria-current="true"' : ''}>
              <i class="ph ${on ? 'ph-check' : 'ph-bookmark-simple'} fp-icon" aria-hidden="true"></i><span>${esc(v.name)}</span></a>
            <button type="button" class="fp-iconbtn fp-iconbtn--sm fp-iconbtn--ghost flt-view__del" data-del-view="${esc(v.id)}" aria-label="Delete view ${esc(v.name)}"><i class="ph ph-trash fp-icon" aria-hidden="true" style="font-size:var(--icon-16)"></i></button>
          </div>`;
        }).join('') : '<p class="flt-pop__empty">No saved views yet. Set some filters, then save them here to reuse in one click.</p>';
        name.value = '';
        name.placeholder = suggestName() || this.cfg.viewExample || 'Name this view';
        name.dataset.suggested = suggestName();
      };
      this.$('viewsBtn').addEventListener('click', () => this.togglePop(this.$('viewsPop'), this.$('viewsBtn'), render));
      list.addEventListener('click', (e) => {
        const del = e.target.closest('[data-del-view]');
        if (del) {
          const v = App.views.list(page).find(x => x.id === del.dataset.delView);
          App.views.remove(del.dataset.delView);
          render();
          if (v) App.showToast(`Deleted view “${esc(v.name)}”.`, 'info');
          name.focus();
          return;
        }
        const a = e.target.closest('[data-view-query]');
        if (!a) return;
        e.preventDefault();
        history.pushState(null, '', location.pathname + '?' + a.dataset.viewQuery);
        this.state = this.readURL();
        this.hidePop(true);
        this.sync();
        if (this.cfg.onChange) this.cfg.onChange(this);
        document.dispatchEvent(new CustomEvent('fp:filters-changed'));
      });
      this.$('viewForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const label = (name.value.trim() || name.dataset.suggested || '').trim();
        if (!label) { name.focus(); return; }
        App.views.save(label, this.query(this.state, false), page);
        this.hidePop(true);
        App.showToast(`Saved view “${esc(label)}”. Open it from Views or with ${Shell.isMac ? '⌘K' : 'Ctrl K'}.`, 'success');
        document.dispatchEvent(new CustomEvent('fp:filters-changed'));
      });
      this.$('copyLink').addEventListener('click', async () => {
        const qs = this.query(this.state, false);
        const url = location.origin + location.pathname + (qs ? '?' + qs : '');
        let ok = false;
        try { await navigator.clipboard.writeText(url); ok = true; } catch { /* clipboard blocked: fall back below */ }
        if (!ok) {
          const ta = document.createElement('textarea');
          ta.value = url;
          ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;opacity:0';
          document.body.appendChild(ta);
          ta.select();
          try { ok = document.execCommand('copy'); } catch { ok = false; }
          ta.remove();
        }
        this.hidePop(true);
        App.showToast(ok ? 'Link copied. Anyone with access sees the same filters.' : 'Couldn’t copy the link. Copy it from the address bar instead.', ok ? 'success' : 'error');
      });
    }

    /* ---------- Drawer ---------- */
    stateToForm(s) {
      const form = this.form;
      this.drawerFields.forEach(f => {
        const v = s[f.key];
        if (f.type === 'choice') form.querySelectorAll(`input[name="${CSS.escape(f.key)}"]`).forEach(r => { r.checked = r.value === (v || ''); });
        else if (f.type === 'flag') form.elements[f.key].checked = !!v;
        else if (f.type === 'select') {
          const el = form.elements[f.key];
          // A value whose options have not loaded yet gets a stand-in option so it is not lost.
          if (v && ![...el.options].some(o => o.value === v)) el.add(new Option(f.missingLabel || 'Selected', v));
          el.value = v || '';
          this.pickers[f.key]?.sync();
        }
        else form.querySelectorAll(`input[name="${CSS.escape(f.key)}"]`).forEach(c => { c.checked = v.includes(c.value); });
      });
    }
    formToState(base) {
      const form = this.form;
      const s = { ...base };
      this.drawerFields.forEach(f => {
        if (f.type === 'choice') s[f.key] = form.querySelector(`input[name="${CSS.escape(f.key)}"]:checked`)?.value || '';
        else if (f.type === 'flag') s[f.key] = form.elements[f.key].checked ? 'yes' : '';
        else if (f.type === 'select') s[f.key] = form.elements[f.key].value;
        else s[f.key] = [...form.querySelectorAll(`input[name="${CSS.escape(f.key)}"]:checked`)].map(c => c.value);
      });
      s.page = 1;
      return s;
    }
    updateLive() {
      const draft = this.formToState(this.state);
      this.draft = draft;
      this.form.querySelectorAll('[data-reset]').forEach(btn => {
        btn.hidden = !btn.dataset.reset.split(' ').some(k => !isEmpty(draft[k]));
      });
      const live = this.$('live');
      if (!this.cfg.count) { live.textContent = 'Show results'; return; }
      live.textContent = 'Counting…';
      clearTimeout(this.liveTimer);
      const n = (this.liveSeq = (this.liveSeq || 0) + 1);
      this.liveTimer = setTimeout(async () => {
        try {
          const total = await this.cfg.count(this.params(draft), draft);
          if (n !== this.liveSeq) return;
          live.textContent = total ? `Show ${Number(total).toLocaleString()} ${total === 1 ? this.noun[0] : this.noun[1]}` : `No matching ${this.noun[1]}`;
        } catch {
          if (n === this.liveSeq) live.textContent = 'Apply filters';
        }
      }, 250);
    }
    openDrawer(focusKey) {
      if (!this.drawer || this.drawer.open) return;
      this.hidePop();
      if (this.cfg.onOpen) this.cfg.onOpen(this);
      this.drawerFields.forEach(f => { if (f.load) this.ensureOptions(f.key); });
      this.stateToForm(this.state);
      this.drawer.showModal();
      this.updateLive();
      if (!focusKey) return;
      const sec = [...this.form.querySelectorAll('.flt-sec')].find(x => x.dataset.keys.split(' ').includes(focusKey));
      if (!sec) return;
      sec.scrollIntoView({ block: 'start' });
      sec.dataset.flash = '';
      setTimeout(() => { delete sec.dataset.flash; }, 1600);
      if (this.pickers[focusKey]) { this.pickers[focusKey].input.focus(); return; }
      (sec.querySelector(`[name="${CSS.escape(focusKey)}"]:checked`) || sec.querySelector(`[name="${CSS.escape(focusKey)}"]`))?.focus();
    }
    /** A chip's label reopens the control that set it. */
    editFilter(key) {
      const f = this.field(key);
      if (!f) return;
      if (f.type === 'date') this.$('dateBtn').click();
      else this.openDrawer(key);
    }
    bindDrawer() {
      const form = this.form, drawer = this.drawer;
      form.addEventListener('change', () => this.updateLive());
      form.addEventListener('click', (e) => {
        const r = e.target.closest('[data-reset]');
        if (!r) return;
        const blank = this.empty();
        const draft = this.formToState(this.state);
        r.dataset.reset.split(' ').forEach(k => { draft[k] = blank[k]; });
        this.stateToForm(draft);
        this.updateLive();
        r.closest('.flt-sec').querySelector('input:not([disabled]), select:not([hidden])')?.focus();
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        this.state = this.formToState(this.state);
        drawer.close();
        this.commit(true);
      });
      this.$('reset').addEventListener('click', () => {
        const blank = this.empty();
        const draft = { ...this.state };
        this.drawerFields.forEach(f => { draft[f.key] = blank[f.key]; });
        this.stateToForm(draft);
        this.updateLive();
      });
      drawer.querySelector('[data-close]').addEventListener('click', () => drawer.close());
      drawer.addEventListener('click', (e) => { if (e.target === drawer) drawer.close(); });
      drawer.addEventListener('close', () => { this.draft = null; this.$('moreBtn').focus(); });
      this.$('moreBtn').addEventListener('click', () => this.openDrawer());
    }

    /* ---------- Pager ---------- */
    /** Rows-per-page select, range text and page buttons, inside a <nav class="pager">. */
    renderPager(nav, meta) {
      if (!nav.dataset.fk) {
        nav.dataset.fk = '1';
        nav.classList.add('pager');
        nav.setAttribute('aria-label', 'Pagination');
        nav.innerHTML = `
          <div class="pager__info">
            <label class="d-flex align-items-center gap-2 mb-0">
              <span>Rows per page</span>
              <span class="fp-control pager__per">
                <select class="fp-control__input" data-per>${this.perOptions.map(o => `<option>${o}</option>`).join('')}</select>
                <i class="ph ph-caret-down fp-icon fp-control__caret" aria-hidden="true"></i>
              </span>
            </label>
            <span data-range aria-live="polite"></span>
          </div>
          <div class="pager__pages" data-pages></div>`;
        nav.querySelector('[data-per]').addEventListener('change', (e) => { this.state.per = e.target.value; this.state.page = 1; this.commit(true); });
        nav.querySelector('[data-pages]').addEventListener('click', (e) => {
          const b = e.target.closest('[data-page]');
          if (!b || b.disabled) return;
          this.setPage(Number(b.dataset.page));
          document.querySelector('.content-area')?.scrollTo({ top: 0 });
        });
      }
      const total = (meta && meta.total) || 0;
      nav.hidden = total === 0;
      nav.querySelector('[data-per]').value = String(this.state.per);
      if (!total) return;
      const per = meta.per_page, page = meta.page, pages = meta.total_pages || 1;
      const a = (page - 1) * per + 1, b = Math.min(total, page * per);
      nav.querySelector('[data-range]').textContent = `${a.toLocaleString()}–${b.toLocaleString()} of ${total.toLocaleString()}`;
      const nums = new Set([1, pages, page, page - 1, page + 1]);
      if (page <= 3) [2, 3, 4].forEach(n => nums.add(n));
      if (page >= pages - 2) [pages - 1, pages - 2, pages - 3].forEach(n => nums.add(n));
      const list = [...nums].filter(n => n >= 1 && n <= pages).sort((x, y) => x - y);
      let html = `<button type="button" class="pager__page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Previous page"><i class="ph ph-caret-left" aria-hidden="true"></i></button>`;
      list.forEach((n, i) => {
        if (i && n - list[i - 1] > 1) html += '<span class="pager__gap" aria-hidden="true">…</span>';
        html += `<button type="button" class="pager__page" data-page="${n}" ${n === page ? 'aria-current="page"' : ''} aria-label="Page ${n}">${n}</button>`;
      });
      html += `<button type="button" class="pager__page" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Next page"><i class="ph ph-caret-right" aria-hidden="true"></i></button>`;
      nav.querySelector('[data-pages]').innerHTML = html;
    }

    /** True when the page asked for is past the last one; moves to the last page and reloads. */
    pageOutOfRange(items, meta) {
      if (items.length || !meta || !(meta.total > 0) || this.state.page <= meta.total_pages) return false;
      this.state.page = meta.total_pages;
      this.writeURL(false);
      if (this.cfg.onChange) this.cfg.onChange(this);
      return true;
    }
  }

  /** Standard table states, so every list page words them the same way. */
  function emptyState({ kind, colspan, title, body, action = '' }) {
    const error = kind === 'error';
    const icon = error ? 'ph ph-warning-circle' : kind === 'filtered' ? 'ph-duotone ph-magnifying-glass' : 'ph-duotone ph-tray';
    return `<tr class="fp-table__empty"><td colspan="${colspan}"><div class="fp-empty" ${error ? 'role="alert"' : ''}>
      <span class="fp-empty__icon" ${error ? 'style="background:var(--danger-subtle);color:var(--icon-danger)"' : ''}><i class="${icon}" aria-hidden="true"></i></span>
      <h2 class="fp-empty__title">${esc(title)}</h2><p class="fp-empty__body">${esc(body)}</p>${action}</div></td></tr>`;
  }

  /** CSV cell that spreadsheets will not run as a formula. */
  function csvCell(v) {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function downloadCsv(filename, head, rows) {
    const lines = [head.map(csvCell).join(',')].concat(rows.map(r => r.map(csvCell).join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return { mount: (root, cfg) => new Kit(root, cfg), presetRange, fmtDate, emptyState, downloadCsv, PRESETS };
})();

document.addEventListener('DOMContentLoaded', async () => {
  if (!App.requireAuth()) return;
  App.initSidebar();

  const yearEl = document.getElementById('filterYear');
  const monthEl = document.getElementById('filterMonth');
  const facilityEl = document.getElementById('filterFacilityId');
  const forceResyncEl = document.getElementById('dhis2ForceResync');
  const btn = document.getElementById('btnLoadReport');
  const btnPreview = document.getElementById('btnPreviewDHIS2');
  const btnSync = document.getElementById('btnSyncDHIS2');
  const tbody = document.getElementById('fpReportBody');
  const dhModalEl = document.getElementById('dhis2Modal');

  const now = new Date();
  yearEl.value = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  monthEl.value = mm;

  // A report reminder links here with ?period=YYYYMM&facility_id=…: open on that report.
  const linked = new URLSearchParams(window.location.search);
  const linkedPeriod = /^(20\d{2})(0[1-9]|1[0-2])$/.exec(linked.get('period') || '');
  if (linkedPeriod) {
    yearEl.value = linkedPeriod[1];
    monthEl.value = linkedPeriod[2];
  }
  const linkedFacility = linked.get('facility_id') || '';

  const METHODS = [
    { code: 'FP01', name: 'Combined Oral Contraceptives Pills (COCs)' },
    { code: 'FP02', name: 'Progesterone Only Pills (POP)' },
    { code: 'FP03', name: 'Emergency Contraceptive Pills (ECP)' },
    { code: 'FP04', name: 'Injectable DMPA Intramuscular (3 months)' },
    { code: 'FP05_PA', name: 'Injectable DMPA-SC (PA)' },
    { code: 'FP05_SI', name: 'Injectable DMPA-SC (SI)' },
    { code: 'FP06', name: '3-year Implant' },
    { code: 'FP07', name: '5-year Implant' },
    { code: 'FP08', name: 'IUD Copper-T' },
    { code: 'FP09', name: 'IUD Hormonal' },
    { code: 'FP10', name: 'FAM-SDM (Cycle Beads)' },
    { code: 'FP11', name: 'FAM-LAM' },
    { code: 'FP12', name: 'FAM Two Day Method' },
    { code: 'FP13', name: 'Female Condoms' },
    { code: 'FP14', name: 'Male Condoms' },
  ];

  const AGE_KEYS = ['BELOW_15', '15_19', '20_24', '25_49', '50_PLUS'];

  function escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function showDHIS2Modal(title, summaryHtml, jsonObj) {
    document.getElementById('dhis2ModalTitle').textContent = title;
    document.getElementById('dhis2ModalSummary').innerHTML = summaryHtml;
    const rawWrap = document.getElementById('dhis2ModalRawWrap');
    const pre = document.getElementById('dhis2ModalBody');
    if (jsonObj != null) {
      try {
        pre.textContent = JSON.stringify(jsonObj, null, 2);
      } catch {
        pre.textContent = String(jsonObj);
      }
      if (rawWrap) { rawWrap.open = false; rawWrap.hidden = false; }
    } else if (rawWrap) {
      pre.textContent = '';
      rawWrap.open = false;
      rawWrap.hidden = true;
    }
    const m = bootstrap.Modal.getOrCreateInstance(dhModalEl);
    m.show();
  }

  const userRole = App.user && App.user.role;
  const lockedFacilityRoles = ['facility_user', 'reviewer', 'facility_admin'];

  function canPostToDHIS2() {
    return ['superadmin', 'facility_admin', 'district_biostatistician'].includes(userRole);
  }

  function canPreviewDHIS2() {
    return userRole !== 'facility_user';
  }

  function applyDhis2ControlsVisibility() {
    const wrap = document.getElementById('fpReportDhis2Controls');
    if (!wrap) return;
    if (!canPreviewDHIS2()) {
      wrap.classList.add('d-none');
      return;
    }
    wrap.classList.remove('d-none');
    if (!canPostToDHIS2()) {
      if (btnSync) btnSync.classList.add('d-none');
      const fc = forceResyncEl && forceResyncEl.closest('.form-check');
      if (fc) fc.classList.add('d-none');
    }
  }

  // The facility box is a Picker: it shows that the list is loading, lets you type to find one
  // facility among thousands, and offers "Try again" when the list cannot be fetched.
  const facilityPicker = Picker.for(facilityEl, { noun: ['facility', 'facilities'], icon: 'ph-hospital' });
  function loadFacilitiesDropdown() { return facilityPicker.load(fillFacilities); }

  async function fillFacilities() {
    const sel = facilityEl;
    const helpEl = document.getElementById('facilityFilterHelp');

    if (lockedFacilityRoles.includes(userRole) && App.user && App.user.facility_id) {
      let f = App.user.facility;
      if (!f) {
        try {
          const res = await App.api('GET', `/facilities/${App.user.facility_id}`);
          f = res.data;
        } catch (e) {
          console.error(e);
          App.showToast('Could not load your facility', 'error');
        }
      }
      if (f && f.uid) orgUnitNames[f.uid] = f.name;
      sel.innerHTML = '';
      const opt = document.createElement('option');
      opt.value = App.user.facility_id;
      opt.textContent = f ? `${f.name} (${f.code})` : 'Your facility';
      sel.appendChild(opt);
      sel.value = App.user.facility_id;
      sel.disabled = true;
      if (helpEl) {
        helpEl.textContent =
          'Your assigned facility (read-only). The monthly table includes only this site.';
      }
      return;
    }

    {
      const list = await App.facilities.all();
      const keep = sel.value;
      sel.disabled = false;
      sel.innerHTML = '<option value="">All allowed facilities (combined totals in table)</option>';
      list.forEach((f) => {
        if (f && f.uid) orgUnitNames[f.uid] = f.name;
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = `${f.name} (${f.code})`;
        // Shown beside the name in the picker, and searchable
        if (f.district) { opt.dataset.meta = f.district; opt.dataset.kw = f.district; }
        sel.appendChild(opt);
      });
      const uid = App.user && App.user.facility_id;
      if (linkedFacility && Array.from(sel.options).some((o) => o.value === linkedFacility)) {
        sel.value = linkedFacility;
      } else if (userRole !== 'superadmin' && uid && Array.from(sel.options).some((o) => o.value === uid)) {
        sel.value = uid;
      } else if (keep && Array.from(sel.options).some((o) => o.value === keep)) {
        sel.value = keep;
      }
      if (helpEl) {
        if (userRole === 'superadmin') {
          helpEl.textContent =
            'Leave as “all” for national totals, or choose one facility (required for DHIS2 sync).';
        } else if (userRole === 'district_biostatistician') {
          helpEl.textContent =
            'Leave as “all” for your whole district, or pick one facility. DHIS2 uses each facility’s org unit.';
        } else {
          helpEl.textContent = 'Choose a facility to filter the table.';
        }
      }
    }
  }

  function currentPeriod() {
    const year = parseInt(yearEl.value, 10);
    const month = monthEl.value;
    if (!year || !month) return '';
    return String(year) + month;
  }

  function emptyMatrix() {
    const matrix = {};
    METHODS.forEach((m) => {
      matrix[m.code] = {
        NEW: { BELOW_15: 0, '15_19': 0, '20_24': 0, '25_49': 0, '50_PLUS': 0 },
        REVISIT: { BELOW_15: 0, '15_19': 0, '20_24': 0, '25_49': 0, '50_PLUS': 0 },
      };
    });
    return matrix;
  }

  function addCellsToMatrix(matrix, cells) {
    (cells || []).forEach((c) => {
      const code = c.method_code || c.method;
      const vt = c.visit_type;
      const ag = c.age_group;
      if (!code || !matrix[code]) return;
      if (!vt || !matrix[code][vt]) return;
      if (matrix[code][vt][ag] == null) return;
      matrix[code][vt][ag] += c.value || 0;
    });
  }

  async function loadReport() {
    const period = currentPeriod();
    if (!period) {
      App.showToast('Select year and month', 'warning');
      return;
    }
    const params = new URLSearchParams({ period });
    if (facilityEl.value.trim()) params.set('facility_id', facilityEl.value.trim());

    const tfoot = document.getElementById('fpReportFoot');
    const stateRow = (icon, title, text, isError) => `<tr><td colspan="8" class="state-cell"><div class="state-block${isError ? ' is-error' : ''}">
        <div class="state-icon" aria-hidden="true"><i class="ph ${icon}"></i></div>
        <div class="state-title">${title}</div>
        <div class="state-text">${text}</div>
      </div></td></tr>`;

    tfoot.classList.add('d-none');
    tbody.innerHTML = Array.from({ length: 6 }, () =>
      `<tr class="skeleton-row"><td colspan="8"><span class="skeleton" style="width:${40 + Math.round(Math.random() * 45)}%"></span></td></tr>`).join('');
    btn.disabled = true;

    try {
      const res = await App.api('GET', '/reports/family-planning/monthly?' + params.toString());
      const data = res.data;
      const facilities = (data && data.facilities) || [];
      if (facilities.length === 0) {
        tbody.innerHTML = stateRow('ph-tray', 'No data for this period', 'No registrations were recorded for the selected month and facility.');
        return;
      }

      const matrix = emptyMatrix();
      facilities.forEach((f) => addCellsToMatrix(matrix, f.cells));

      const colTotals = [0, 0, 0, 0, 0, 0];
      const rows = [];
      METHODS.forEach((m) => {
        ['NEW', 'REVISIT'].forEach((vt, j) => {
          const row = matrix[m.code][vt];
          let total = 0;
          const cells = AGE_KEYS.map((a, i) => {
            const v = Number(row[a] || 0);
            total += v;
            colTotals[i] += v;
            return `<td class="${i === 0 ? 'td-first-age ' : ''}${v ? 'has-value' : ''}">${v}</td>`;
          }).join('');
          colTotals[5] += total;
          rows.push(`
            <tr class="${j === 0 ? 'pair-start' : ''}">
              ${j === 0 ? `<td class="td-method">${escapeHtml(m.name)}</td>` : `<td class="td-method"><span class="visually-hidden">${escapeHtml(m.name)}</span></td>`}
              <td class="td-visit">${vt === 'NEW' ? 'New users' : 'Revisits'}</td>
              ${cells}
              <td class="td-total ${total ? 'has-value' : ''}">${total}</td>
            </tr>
          `);
        });
      });

      tbody.innerHTML = rows.join('');
      tfoot.innerHTML = `<tr><td colspan="2">Total</td>${colTotals.map((t) => `<td>${t}</td>`).join('')}</tr>`;
      tfoot.classList.remove('d-none');
    } catch (e) {
      console.error(e);
      const msg = (e && e.message) || 'Failed to load report';
      App.showToast(msg, 'error');
      tbody.innerHTML = stateRow('ph-warning', 'Couldn’t load the report', escapeHtml(msg) + ' Try again in a moment.', true);
    } finally {
      btn.disabled = false;
    }
  }

  async function previewDHIS2() {
    const period = currentPeriod();
    if (!period) {
      App.showToast('Select year and month', 'warning');
      return;
    }
    const params = new URLSearchParams({ period });
    if (facilityEl.value.trim()) params.set('facility_id', facilityEl.value.trim());
    try {
      const res = await App.api('GET', '/reports/family-planning/payload-preview?' + params.toString());
      const previews = res.data || [];
      const n = previews.reduce((acc, p) => acc + (p.data_values && p.data_values.length ? p.data_values.length : 0), 0);
      const missing = previews.reduce((acc, p) => acc + (p.missing_mappings && p.missing_mappings.length ? p.missing_mappings.length : 0), 0);
      const mergedMiss = {};
      previews.forEach((p) => {
        (p.missing_mapping_with_values || []).forEach((r) => {
          const k = r.local_indicator_key;
          mergedMiss[k] = (mergedMiss[k] || 0) + (r.value || 0);
        });
      });
      const missRows = Object.keys(mergedMiss)
        .sort()
        .map((k) => `<tr><td><code class="small">${escapeHtml(k)}</code></td><td class="text-end">${mergedMiss[k]}</td></tr>`)
        .join('');
      const missTable =
        missRows.length > 0
          ? `<p class="mb-1"><strong>Counts with no DHIS2 UIDs yet</strong></p><div class="table-responsive"><table class="table table-sm table-bordered"><thead><tr><th>local_indicator_key</th><th class="text-end">Count</th></tr></thead><tbody>${missRows}</tbody></table></div>`
          : '';
      const summary = [
        '<p><strong>Payload preview</strong></p>',
        '<ul class="small mb-0">',
        `<li>Facilities in preview: <strong>${previews.length}</strong></li>`,
        `<li>Data values ready to post: <strong>${n}</strong></li>`,
        `<li>Missing mapping keys (distinct): <strong>${missing}</strong></li>`,
        '</ul>',
        missTable,
      ].join('');
      showDHIS2Modal('DHIS2 payload preview', summary, previews);
      App.showToast(`Preview: ${n} data value(s) across ${previews.length} org unit(s).`, 'info');
    } catch (e) {
      console.error(e);
      const msg = (e && e.message) || 'Preview failed';
      showDHIS2Modal('DHIS2 preview error', `<p class="text-danger">${escapeHtml(msg)}</p>`, e);
      App.showToast(msg, 'error');
    }
  }

  const orgUnitNames = {};

  function formatPeriodLabel(period) {
    if (!period || period.length !== 6) return period || '';
    const y = Number(period.slice(0, 4));
    const m = Number(period.slice(4, 6));
    if (!y || !m) return period;
    return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  }

  function parseDHIS2Response(body) {
    if (!body) return null;
    try {
      const parsed = typeof body === 'string' ? JSON.parse(body) : body;
      const inner = parsed && parsed.response && typeof parsed.response === 'object' ? parsed.response : parsed;
      const ic = inner && inner.importCount ? inner.importCount : {};
      const conflicts = Array.isArray(inner && inner.conflicts) ? inner.conflicts : [];
      return {
        httpStatus: parsed.httpStatus || '',
        status: (inner && inner.status) || parsed.status || '',
        message: parsed.message || (inner && inner.description) || '',
        description: (inner && inner.description) || '',
        imported: Number(ic.imported || 0),
        updated: Number(ic.updated || 0),
        ignored: Number(ic.ignored || 0),
        deleted: Number(ic.deleted || 0),
        conflicts,
        rejectedCount: Array.isArray(inner && inner.rejectedIndexes) ? inner.rejectedIndexes.length : 0,
      };
    } catch {
      return {
        httpStatus: '',
        status: '',
        message: String(body).slice(0, 260),
        description: '',
        imported: 0,
        updated: 0,
        ignored: 0,
        deleted: 0,
        conflicts: [],
        rejectedCount: 0,
      };
    }
  }

  function countPayloadValues(payloadJson) {
    if (!payloadJson) return 0;
    try {
      const p = typeof payloadJson === 'string' ? JSON.parse(payloadJson) : payloadJson;
      return Array.isArray(p && p.dataValues) ? p.dataValues.length : 0;
    } catch {
      return 0;
    }
  }

  function formatSyncSummaryHtml(o) {
    if (!o) {
      return '<div class="alert alert-secondary mb-0">No sync result was returned by the server.</div>';
    }
    const logs = Array.isArray(o.logs) ? o.logs : [];
    const parsedLogs = logs.map((l) => ({
      log: l,
      sent: countPayloadValues(l.payload_json),
      dhis: parseDHIS2Response(l.response_body),
    }));

    const okCount = parsedLogs.filter((x) => x.log.success).length;
    const failCount = parsedLogs.length - okCount;
    const totImported = parsedLogs.reduce((s, x) => s + (x.dhis ? x.dhis.imported : 0), 0);
    const totUpdated = parsedLogs.reduce((s, x) => s + (x.dhis ? x.dhis.updated : 0), 0);
    const totIgnored = parsedLogs.reduce((s, x) => s + (x.dhis ? x.dhis.ignored : 0), 0);
    const totSent = parsedLogs.reduce((s, x) => s + x.sent, 0);

    // Overall status banner
    let bannerClass = 'alert-info';
    let bannerIcon = 'ph-info';
    let bannerTitle = 'Nothing sent to DHIS2';
    let bannerText = '';

    if (parsedLogs.length === 0) {
      if ((o.skipped_already_synced || 0) > 0) {
        bannerTitle = 'Already synced';
        bannerText = 'All values for this period have already been sent to DHIS2. Tick "Force re-sync" if you want to send them again.';
      } else if ((o.skipped_no_data_values || 0) > 0 || (o.total_data_values || 0) === 0) {
        bannerTitle = 'Nothing to sync';
        bannerText = 'No mapped family planning counts were found to send for this selection.';
      } else {
        bannerText = 'No batches were posted to DHIS2.';
      }
    } else if (failCount === 0) {
      bannerClass = 'alert-success';
      bannerIcon = 'ph-check-circle';
      bannerTitle = 'Synced to DHIS2';
      const pieces = [];
      if (totImported) pieces.push(`${totImported} new`);
      if (totUpdated) pieces.push(`${totUpdated} updated`);
      if (totIgnored) pieces.push(`${totIgnored} unchanged`);
      const detail = pieces.length ? ` (${pieces.join(', ')})` : '';
      bannerText = `Sent ${totSent} value${totSent === 1 ? '' : 's'} across ${okCount} ${okCount === 1 ? 'facility' : 'facilities'}${detail}.`;
    } else if (okCount > 0) {
      bannerClass = 'alert-warning';
      bannerIcon = 'ph-warning';
      bannerTitle = 'Synced with errors';
      bannerText = `${okCount} of ${parsedLogs.length} ${parsedLogs.length === 1 ? 'batch' : 'batches'} succeeded, and ${failCount} failed. Review the issues below.`;
    } else {
      bannerClass = 'alert-danger';
      bannerIcon = 'ph-x-circle';
      bannerTitle = 'DHIS2 sync failed';
      const firstErr = parsedLogs.find((x) => !x.log.success);
      const firstConflict = firstErr && firstErr.dhis && firstErr.dhis.conflicts && firstErr.dhis.conflicts[0];
      if (firstConflict && firstConflict.value) {
        bannerText = `DHIS2 rejected the submission: ${firstConflict.value}`;
      } else if (firstErr && firstErr.dhis && firstErr.dhis.message) {
        bannerText = firstErr.dhis.message;
      } else if (firstErr && firstErr.log.response_status_code) {
        bannerText = `DHIS2 returned HTTP ${firstErr.log.response_status_code}.`;
      } else {
        bannerText = 'The server could not complete the sync to DHIS2.';
      }
    }

    const parts = [
      `<div class="alert ${bannerClass} d-flex align-items-start gap-2 mb-3" role="status">
        <i class="ph-fill ${bannerIcon}" style="font-size:1.35rem;line-height:1.2;flex-shrink:0;" aria-hidden="true"></i>
        <div>
          <div class="fw-semibold">${escapeHtml(bannerTitle)}</div>
          <div class="small">${escapeHtml(bannerText)}</div>
        </div>
      </div>`,
    ];

    // Summary metrics strip
    const stats = [
      { label: 'Facilities', value: o.preview_facility_count ?? 0 },
      { label: 'Values sent', value: totSent },
      { label: 'Imported', value: totImported, tone: totImported ? 'text-success' : '' },
      { label: 'Updated', value: totUpdated, tone: totUpdated ? 'text-primary' : '' },
      { label: failCount > 0 ? 'Ignored' : 'Unchanged', value: totIgnored, tone: failCount > 0 && totIgnored ? 'text-danger' : '' },
    ];
    parts.push(
      '<div class="row g-2 mb-3">',
      ...stats.map(
        (st) =>
          `<div class="col"><div class="border rounded p-2 text-center" style="background:var(--fp-surface-2);">
            <div class="fw-bold fs-5 ${st.tone || ''}">${st.value}</div>
            <div class="text-muted" style="font-size:0.75rem;">${escapeHtml(st.label)}</div>
          </div></div>`,
      ),
      '</div>',
    );

    if ((o.skipped_already_synced || 0) > 0 || (o.skipped_no_data_values || 0) > 0) {
      const notes = [];
      if (o.skipped_already_synced) notes.push(`${o.skipped_already_synced} facility skipped (already synced)`);
      if (o.skipped_no_data_values) notes.push(`${o.skipped_no_data_values} facility skipped (no mapped values)`);
      parts.push(`<p class="small text-muted mb-2">${escapeHtml(notes.join(' · '))}</p>`);
    }

    // Per-batch human-readable breakdown
    if (parsedLogs.length > 0) {
      parts.push('<div class="d-flex flex-column gap-2 mb-2">');
      parsedLogs.forEach(({ log, sent, dhis }) => {
        const facLabel = orgUnitNames[log.orgunit_uid] || log.orgunit_uid || 'Facility';
        const periodLabel = formatPeriodLabel(log.period);
        const badge = log.success
          ? '<span class="badge text-bg-success">Synced</span>'
          : '<span class="badge text-bg-danger">Failed</span>';
        const httpNote = log.response_status_code
          ? `HTTP ${log.response_status_code}${dhis && dhis.httpStatus ? ' ' + dhis.httpStatus : ''}`
          : 'No HTTP response';

        let bodyLine = '';
        if (log.success && dhis) {
          const bits = [];
          if (dhis.imported) bits.push(`${dhis.imported} new`);
          if (dhis.updated) bits.push(`${dhis.updated} updated`);
          if (dhis.ignored) bits.push(`${dhis.ignored} unchanged`);
          bodyLine = bits.length
            ? `${sent} values sent — ${bits.join(', ')}.`
            : `${sent} values sent — ${dhis.message || 'Import successful.'}`;
        } else if (dhis) {
          bodyLine = dhis.message || dhis.description || 'DHIS2 rejected this batch.';
          if (dhis.ignored && sent) {
            bodyLine += ` (${dhis.ignored} of ${sent} values ignored)`;
          }
        } else {
          bodyLine = 'No response details returned.';
        }

        let conflictsHtml = '';
        if (dhis && dhis.conflicts && dhis.conflicts.length > 0) {
          const items = dhis.conflicts.map((c) => {
            const idxCount = Array.isArray(c.indexes) ? c.indexes.length : 0;
            const affected = idxCount ? ` <span class="text-muted">(${idxCount} ${idxCount === 1 ? 'value' : 'values'} affected)</span>` : '';
            const code = c.errorCode ? `<code class="me-1">${escapeHtml(c.errorCode)}</code>` : '';
            return `<li>${code}${escapeHtml(c.value || 'Conflict')}${affected}</li>`;
          });
          conflictsHtml = `<ul class="small text-danger mb-0 mt-1 ps-3">${items.join('')}</ul>`;
        }

        parts.push(
          `<div class="border rounded p-2">
            <div class="d-flex justify-content-between align-items-center gap-2 flex-wrap">
              <div class="fw-semibold small">${escapeHtml(facLabel)}${periodLabel ? ` <span class="text-muted fw-normal">· ${escapeHtml(periodLabel)}</span>` : ''}</div>
              <div class="d-flex align-items-center gap-2">
                <span class="small text-muted">${escapeHtml(httpNote)}</span>
                ${badge}
              </div>
            </div>
            <div class="small mt-1 ${log.success ? 'text-muted' : 'text-danger'}">${escapeHtml(bodyLine)}</div>
            ${conflictsHtml}
          </div>`,
        );
      });
      parts.push('</div>');
    }

    const msgs = o.detail_messages || [];
    if (msgs.length) {
      parts.push('<p class="mb-1 mt-2 small fw-semibold">Notes</p><ul class="small mb-2">');
      msgs.forEach((m) => parts.push(`<li>${escapeHtml(m)}</li>`));
      parts.push('</ul>');
    }

    const mm = o.missing_mapping_with_values || [];
    if (mm.length) {
      parts.push(
        '<p class="mb-1 mt-2 small fw-semibold">Unmapped indicators (not sent to DHIS2)</p>',
        '<div class="table-responsive"><table class="table table-sm table-bordered mb-0"><thead><tr><th>Indicator</th><th class="text-end">Count</th></tr></thead><tbody>',
      );
      mm.forEach((row) => {
        parts.push(
          `<tr><td><code class="small">${escapeHtml(row.local_indicator_key)}</code></td><td class="text-end">${row.value ?? 0}</td></tr>`,
        );
      });
      parts.push('</tbody></table></div>');
    }

    return parts.join('');
  }

  async function syncToDHIS2() {
    const period = currentPeriod();
    if (!period) {
      App.showToast('Select year and month', 'warning');
      return;
    }
    const fid = facilityEl.value.trim();
    const role = App.user && App.user.role;
    if (role === 'superadmin' && !fid) {
      App.showToast('Select a facility, then Sync to DHIS2 (superadmin).', 'warning');
      return;
    }
    const monthName = new Date(Number(period.slice(0, 4)), Number(period.slice(4)) - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    const facilityName = fid && facilityEl.selectedOptions[0] ? facilityEl.selectedOptions[0].textContent : '';
    const sure = await App.confirm({
      title: `Send the ${monthName} report to DHIS2?`,
      body: fid ? `The totals for ${facilityName} will be posted to DHIS2.` : 'The totals for every facility you can see will be posted to DHIS2, one facility at a time.',
      confirm: 'Send to DHIS2',
    });
    if (!sure) return;

    try {
      const body = {
        period,
        facility_ids: fid ? [fid] : [],
        force: !!(forceResyncEl && forceResyncEl.checked),
      };
      const res = await App.api('POST', '/reports/family-planning/sync', body);
      const o = res.data;
      const logs = (o && o.logs) || [];
      const ok = logs.filter((l) => l.success).length;
      const bad = logs.length - ok;
      const summaryHtml = formatSyncSummaryHtml(o);
      showDHIS2Modal('DHIS2 sync result', summaryHtml, o);
      // Report reminders count what is still unsent; a sync may have just changed that.
      document.dispatchEvent(new CustomEvent('fp:report-synced'));
      if (logs.length === 0) {
        App.showToast('Sync finished: nothing new to send (see details).', 'info');
      } else if (bad === 0) {
        App.showToast(`Synced ${ok} ${ok === 1 ? 'facility' : 'facilities'} to DHIS2.`, 'success');
      } else {
        App.showToast(`DHIS2 sync: ${ok} succeeded, ${bad} failed.`, 'warning');
      }
    } catch (e) {
      console.error(e);
      const msg = (e && e.message) || 'Could not sync to DHIS2. Check your connection and try again.';
      const errList = Array.isArray(e && e.errors) && e.errors.length
        ? `<ul class="small mb-0 mt-2 ps-3">${e.errors.map((x) => `<li>${escapeHtml((x && x.message) || String(x))}</li>`).join('')}</ul>`
        : '';
      showDHIS2Modal(
        'DHIS2 sync failed',
        `<div class="alert alert-danger d-flex align-items-start gap-2 mb-0" role="alert">
          <i class="ph-fill ph-x-circle" style="font-size:1.35rem;line-height:1.2;flex-shrink:0;" aria-hidden="true"></i>
          <div>
            <div class="fw-semibold">Could not complete DHIS2 sync</div>
            <div class="small">${escapeHtml(msg)}</div>
            ${errList}
          </div>
        </div>`,
        e
      );
      App.showToast(msg, 'error');
    }
  }

  btn.addEventListener('click', loadReport);
  if (btnPreview) btnPreview.addEventListener('click', previewDHIS2);
  if (btnSync) btnSync.addEventListener('click', syncToDHIS2);

  await loadFacilitiesDropdown();
  applyDhis2ControlsVisibility();
  loadReport();
});

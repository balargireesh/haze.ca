/**
 * MODULE: Daily sales (cash & card per shift)
 * Turn on/off with "module.sales" in the Settings tab.
 * Staff: Sales Entry (shop, date, shift, cash, card, notes). One entry per shop + date + shift; saving again updates it.
 * Manager: Daily Sales (totals per day and shop, missing entries, notes, export).
 */
(function () {
  'use strict';
  var A = window.App, esc = A.esc, MOD = 'sales';

  A.module({ id: MOD, title: 'Daily sales' });

  function money(n) { return '$' + (Number(n) || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function num(v) { var n = Number(String(v || '').replace(/[$,\s]/g, '')); return isNaN(n) ? 0 : n; }

  /* ================= Sales entry (staff) ================= */
  A.page({
    id: 'sales-entry', title: 'Sales Entry', icon: '💵', group: 'Sales', module: MOD, sub: 'Cash & card per shift',
    render: function (el) {
      var cfg = A.state.config, shifts = cfg.salesShifts || [], stores = A.multi() ? A.myStores() : [];
      var defStore = A.store() || (stores.length === 1 ? stores[0] : '');
      el.innerHTML = '<form class="card" id="sf">' +
        (A.multi() ? '<label class="f">Shop<select name="store" required><option value="">Choose…</option>' + stores.map(function (s) { return '<option' + (s === defStore ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select></label>' : '') +
        '<div class="grid2"><label class="f">Date<input type="date" name="date" value="' + A.today() + '" max="' + A.today() + '" required></label>' +
        '<label class="f">Shift<select name="shift" required>' + (shifts.length ? '<option value="">Choose…</option>' + shifts.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('') : '<option value="">Whole day</option>') + '</select></label></div>' +
        '<div class="grid2"><label class="f">Cash ($)<input name="cash" inputmode="decimal" placeholder="0.00" autocomplete="off"></label>' +
        '<label class="f">Card ($)<input name="card" inputmode="decimal" placeholder="0.00" autocomplete="off"></label></div>' +
        '<div class="card tight row" style="background:var(--accent-soft);border:0;margin-bottom:12px"><span class="grow">Total</span><b id="tot" style="font-size:1.25rem">$0.00</b></div>' +
        '<label class="f">Notes<textarea name="notes" placeholder="Optional: e.g. till short $5, card machine down 2–3 pm"></textarea></label>' +
        '<div id="exist"></div><button class="btn primary block big" id="sb">Save sales</button></form>' +
        '<h2>Recent entries</h2><div id="recent">' + A.spinner() + '</div>';
      var f = A.$('#sf', el), recent = [];
      function total() { A.$('#tot', el).textContent = money(num(f.cash.value) + num(f.card.value)); }
      f.cash.oninput = f.card.oninput = total;
      function key() { return (f.store ? f.store.value : '') + '|' + f.date.value + '|' + f.shift.value; }
      function check() {
        var k = key(), r = recent.filter(function (x) { return x.store + '|' + x.date + '|' + x.shift === k; })[0];
        A.$('#exist', el).innerHTML = r ? '<div class="card tight small" style="background:var(--warn-soft);border:0;color:var(--warn);margin-bottom:12px">Already entered by ' + esc(r.by) + ' (' + money(r.total) + '). Saving will update it.</div>' : '';
        if (r && !f.cash.value && !f.card.value) { f.cash.value = r.cash.toFixed(2); f.card.value = r.card.toFixed(2); f.notes.value = r.notes || ''; total(); }
      }
      ['date', 'shift', 'store'].forEach(function (n) { if (f[n]) f[n].addEventListener('change', check); });
      function loadRecent() {
        return A.api('sales.mine', { store: A.store() }).then(function (list) {
          recent = list;
          A.$('#recent', el).innerHTML = list.length ? '<div class="card list">' + list.slice(0, 20).map(function (r, i) {
            return '<div class="item row" data-i="' + i + '" style="cursor:pointer"><div class="grow"><b>' + esc(A.fmtDay(r.date)) + '</b> · ' + esc(r.shift || 'Day') + (A.multi() && r.store ? ' ' + A.storeLabel(r.store) : '') +
              '<div class="small muted">Cash ' + money(r.cash) + ' · Card ' + money(r.card) + ' · ' + esc(r.by) + (r.updatedBy ? ' (edited by ' + esc(r.updatedBy) + ')' : '') + '</div>' +
              (r.notes ? '<div class="small">📝 ' + esc(r.notes) + '</div>' : '') + '</div><b>' + money(r.total) + '</b></div>';
          }).join('') + '</div>' : '<div class="card empty">No sales entered in the last 2 weeks.</div>';
          A.on(el, '#recent [data-i]', 'click', function (e, n) {
            var r = list[+n.dataset.i];
            if (f.store) f.store.value = r.store; f.date.value = r.date; f.shift.value = r.shift;
            f.cash.value = r.cash.toFixed(2); f.card.value = r.card.toFixed(2); f.notes.value = r.notes || '';
            total(); check(); window.scrollTo(0, 0);
          });
          check();
        });
      }
      f.onsubmit = function (e) {
        e.preventDefault();
        var d = A.form(f);
        A.busy(A.$('#sb', el), function () {
          return A.api('sales.save', d).then(function (r) {
            A.toast('Saved: ' + money(r.total) + ' for ' + (r.shift || 'the day'));
            f.cash.value = ''; f.card.value = ''; f.notes.value = ''; f.shift.value = ''; total();
            return loadRecent();
          });
        });
      };
      return loadRecent();
    }
  });

  /* ================= Daily sales (manager) ================= */
  A.page({
    id: 'sales', title: 'Daily Sales', icon: '📈', group: 'Sales', role: 'manager', module: MOD, sub: 'Totals, missing entries, notes',
    render: function (el, params) {
      var mode = params.view || 'week';
      el.innerHTML = '<div class="seg" style="margin-bottom:12px">' + [['day', 'Day'], ['week', 'Week'], ['month', '4 weeks']].map(function (m) { return '<button data-v="' + m[0] + '" class="' + (m[0] === mode ? 'on' : '') + '">' + m[1] + '</button>'; }).join('') + '</div><div id="wn"></div><div id="wb"></div>';
      A.on(el, '.seg button', 'click', function (e, b) { location.hash = '#/sales?view=' + b.dataset.v; });
      var days = mode === 'day' ? 1 : mode === 'week' ? 7 : 28;
      var start = mode === 'day' ? A.today() : mode === 'week' ? A.weekStart(A.today()) : A.addDays(A.weekStart(A.today()), -21);
      A.weekNav(A.$('#wn', el), start, function (from, to) {
        var body = A.$('#wb', el); body.innerHTML = A.spinner();
        A.api('sales.report', { from: from, to: to }).then(function (d) { draw(d); }, function (e) { body.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; });
      }, { days: days, label: days === 1 ? function (a) { return A.fmtDay(a, true); } : null });

      function draw(d) {
        var rows = d.rows, shifts = d.shifts.length ? d.shifts : [''], stores = d.stores;
        var dates = []; for (var x = d.from; x <= d.to; x = A.addDays(x, 1)) dates.push(x);
        var tCash = 0, tCard = 0; rows.forEach(function (r) { tCash += r.cash; tCard += r.card; });
        var today = A.today(), missing = [];
        dates.forEach(function (dt) {
          if (dt >= today) return; // today's shifts may not be finished yet
          stores.forEach(function (st) {
            shifts.forEach(function (sh) { if (!rows.some(function (r) { return r.date === dt && r.store === st && r.shift === sh; })) missing.push({ date: dt, store: st, shift: sh }); });
          });
        });
        var byStore = {};
        rows.forEach(function (r) { var k = r.store || '—'; byStore[k] = byStore[k] || { cash: 0, card: 0 }; byStore[k].cash += r.cash; byStore[k].card += r.card; });
        var html = '<div class="stats"><div class="stat"><b>' + money(tCash + tCard) + '</b><span>total sales</span></div><div class="stat"><b>' + money(tCash) + '</b><span>cash</span></div><div class="stat"><b>' + money(tCard) + '</b><span>card</span></div><div class="stat"><b style="color:' + (missing.length ? 'var(--warn)' : 'inherit') + '">' + missing.length + '</b><span>missing (before today)</span></div></div>' +
          '<div class="row" style="margin:12px 0"><div class="grow small muted">' + (A.multi() ? esc(d.store || 'All my stores (' + stores.length + ')') : '') + '</div><button class="btn sm primary" id="ex">Export</button></div>';
        if (A.multi() && stores.length > 1) {
          html += '<h2 style="margin-top:4px">By shop</h2>' + A.table(['Shop', 'Cash', 'Card', 'Total'], stores.map(function (s) { var b = byStore[s] || { cash: 0, card: 0 }; return [s, money(b.cash), money(b.card), { html: '<b>' + money(b.cash + b.card) + '</b>' }]; }), [1, 2, 3]);
        }
        html += '<h2>By day</h2>';
        dates.slice().reverse().forEach(function (dt) {
          var dr = rows.filter(function (r) { return r.date === dt; });
          var miss = missing.filter(function (m) { return m.date === dt; });
          if (!dr.length && !miss.length) return;
          var c = 0, k = 0; dr.forEach(function (r) { c += r.cash; k += r.card; });
          html += '<div class="day"><div class="day-h' + (dt === today ? ' today' : '') + '"><span>' + esc(A.fmtDay(dt, true)) + '</span><span>' + money(c + k) + '</span></div><div class="card tight">' +
            (dr.length ? dr.sort(function (a, b) { return (a.store + a.shift) < (b.store + b.shift) ? -1 : 1; }).map(function (r) {
              return '<div class="row" style="margin:4px 0"><div class="grow">' + (A.multi() ? '<b>' + esc(r.store) + '</b> · ' : '') + esc(r.shift || 'Day') + ' <span class="small muted">· ' + esc(r.by) + '</span>' +
                '<div class="small muted">Cash ' + money(r.cash) + ' · Card ' + money(r.card) + '</div>' + (r.notes ? '<div class="small">📝 ' + esc(r.notes) + '</div>' : '') + '</div><b>' + money(r.total) + '</b><button class="btn sm ghost" data-edit="' + esc(r.id) + '">Edit</button></div>';
            }).join('') : '') +
            (miss.length ? '<div class="chips">' + miss.map(function (m) { return '<span class="chip warn">Missing: ' + esc((A.multi() ? m.store + ' · ' : '') + (m.shift || 'Day')) + '</span>'; }).join('') + '</div>' : '') +
            '</div></div>';
        });
        if (!rows.length && !missing.length) html += '<div class="card empty">No sales in this period.</div>';
        A.$('#wb', el).innerHTML = html;
        A.$('#ex', el).onclick = function () {
          if (!rows.length) return A.toast('Nothing to export', true);
          var out = [['Date', 'Shop', 'Shift', 'Cash', 'Card', 'Total', 'Entered by', 'Entered at', 'Edited by', 'Edited at', 'Notes']];
          rows.slice().sort(function (a, b) { return (a.date + a.store + a.shift) < (b.date + b.store + b.shift) ? -1 : 1; })
            .forEach(function (r) { out.push([r.date, r.store, r.shift, r.cash.toFixed(2), r.card.toFixed(2), r.total.toFixed(2), r.by, r.created, r.updatedBy, r.updated, r.notes]); });
          A.csv('haze-sales-' + d.from + (d.to !== d.from ? '-to-' + d.to : '') + (d.store ? '-' + d.store.replace(/\W+/g, '-') : '') + '.csv', out);
        };
        A.on(el, '[data-edit]', 'click', function (e, b) { editModal(rows.filter(function (r) { return r.id === b.dataset.edit; })[0]); });
      }
      function editModal(r) {
        A.modal('Edit sales', '<p class="small muted" style="margin-top:0">' + esc(A.fmtDay(r.date, true)) + ' · ' + esc(r.shift || 'Day') + (A.multi() ? ' · ' + esc(r.store) : '') + '<br>Entered by ' + esc(r.by) + '. Changes are logged.</p>' +
          '<form id="ef"><div class="grid2"><label class="f">Cash ($)<input name="cash" inputmode="decimal" value="' + r.cash.toFixed(2) + '"></label><label class="f">Card ($)<input name="card" inputmode="decimal" value="' + r.card.toFixed(2) + '"></label></div>' +
          '<label class="f">Notes<textarea name="notes">' + esc(r.notes || '') + '</textarea></label><button class="btn primary block" id="es">Save</button></form>',
          function (m, mm) {
            A.$('#ef', m).onsubmit = function (e) {
              e.preventDefault();
              var f = A.form(e.target); f.store = r.store; f.date = r.date; f.shift = r.shift;
              A.busy(A.$('#es', m), function () { return A.api('sales.save', f).then(function () { mm.close(); A.toast('Updated'); A.render(); }); });
            };
          });
      }
    }
  });
})();

/**
 * MODULE: Product transfer
 * Turn on/off with "module.transfer" in the Settings tab.
 * Creates a transfer with a code (HZ-XXXXX), sends the code on WhatsApp, and lets the
 * receiving store confirm it with the code.
 */
(function () {
  'use strict';
  var A = window.App, esc = A.esc;

  A.module({ id: 'transfer', title: 'Product transfer' });

  function waLink(t) {
    var cfg = A.state.config || {}, dest = (cfg.storeInfo || []).filter(function (x) { return x.name === t.to; })[0];
    var num = (dest && dest.whatsapp) || cfg.whatsapp || '';
    var lines = ['*Haze product transfer*', 'Code: *' + t.code + '*', 'From: ' + t.from, 'To: ' + t.to, ''];
    t.items.forEach(function (i) { lines.push('• ' + i.name + ': ' + qtyText(i)); });
    var tt = totals(t.items); lines.push('Total: ' + tt.c + ' cartons, ' + tt.s + ' singles');
    if (t.notes) lines.push('', 'Notes: ' + t.notes);
    lines.push('', 'Sent by ' + t.createdBy + ' · ' + t.createdAt.slice(0, 16));
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(lines.join('\n'));
  }
  /** Cartons / singles of an item (older transfers had one qty — shown as singles). */
  function q(i) { return { c: Number(i.cartons) || 0, s: Number(i.singles) || (i.cartons === undefined ? Number(i.qty) || 0 : 0) }; }
  function qtyText(i) { var x = q(i), p = []; if (x.c) p.push(x.c + ' carton' + (x.c === 1 ? '' : 's')); if (x.s) p.push(x.s + ' single' + (x.s === 1 ? '' : 's')); return p.join(' + ') || '0'; }
  function totals(items) { var t = { c: 0, s: 0 }; items.forEach(function (i) { var x = q(i); t.c += x.c; t.s += x.s; }); return t; }
  /** Print a transfer sheet (same plain layout as the stocktake printout). */
  function printTransfer(t) {
    var old = document.getElementById('printArea'); if (old) old.remove();
    var tt = totals(t.items), d = document.createElement('div');
    d.id = 'printArea';
    d.innerHTML = '<div class="p-head">' + esc(A.fmtDT(A.nowLocal())) + '</div>' +
      '<h1>Product Transfer from ' + esc(t.from) + ' to ' + esc(t.to) + '</h1>' +
      '<div class="p-meta">Code: <b>' + esc(t.code) + '</b> &nbsp;·&nbsp; Sent ' + esc(A.fmtDT(t.createdAt)) + ' by ' + esc(t.createdBy) +
      (t.receivedAt ? ' &nbsp;·&nbsp; Received ' + esc(A.fmtDT(t.receivedAt)) + ' by ' + esc(t.receivedBy) : '') + '</div>' +
      '<table><thead><tr><th class="p-prod">Product</th><th>Crtn</th><th>Singles</th></tr></thead><tbody>' +
      t.items.map(function (i) { var x = q(i); return '<tr><td>' + esc(i.name) + '</td><td>' + x.c + '</td><td>' + x.s + '</td></tr>'; }).join('') +
      '</tbody><tfoot><tr><td><b>Total</b></td><td><b>' + tt.c + '</b></td><td><b>' + tt.s + '</b></td></tr></tfoot></table>' +
      (t.notes ? '<p class="p-notes">Notes: ' + esc(t.notes) + '</p>' : '');
    document.body.appendChild(d);
    var done = function () { var x = document.getElementById('printArea'); if (x) x.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(function () {
      try { window.print(); } catch (e) { A.toast('Printing is not available here. Open the app in Safari or Chrome.', true); }
    }, 60);
  }
  A.printTransfer = printTransfer;
  function statusChip(s) { return '<span class="chip ' + (s === 'received' ? 'ok' : s === 'cancelled' ? 'gray' : 'warn') + '">' + esc(s) + '</span>'; }
  function storeOptions(sel) { return (A.state.config.stores || []).map(function (s) { return '<option' + (s === sel ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join(''); }

  A.page({
    id: 'transfer-new', title: 'New Transfer', icon: '📦', group: 'Transfers', module: 'transfer',
    render: function (el) {
      var last = A.store() || A.LS.get('lastFromStore', '');
      el.innerHTML = '<form id="tf"><div class="card"><div class="grid2"><label class="f">From store<select name="from" required><option value="">Choose…</option>' + storeOptions(last) + '</select></label>' +
        '<label class="f">To store<select name="to" required><option value="">Choose…</option>' + storeOptions('') + '</select></label></div></div>' +
        '<h2>Products</h2><div class="row small muted thead" style="padding:0 12px 4px"><span class="grow">Product</span><span style="width:86px">Cartons</span><span style="width:80px">Singles</span><span style="width:34px"></span></div><div id="items"></div><button type="button" class="btn sm" id="addi">+ Add product</button>' +
        '<h2>Notes</h2><div class="card"><textarea name="notes" class="input" placeholder="Optional"></textarea></div>' +
        '<button class="btn primary block big" style="margin-top:16px" id="ts">Create transfer &amp; get code</button></form>';
      var items = App.$('#items', el);
      function addRow() {
        var d = document.createElement('div'); d.className = 'card tight row titem';
        d.innerHTML = '<input class="input grow" placeholder="Product name" data-n style="margin:0"><input class="input" type="number" min="0" step="1" inputmode="numeric" placeholder="Crtn" aria-label="Cartons" data-c style="margin:0;width:86px"><input class="input" type="number" min="0" step="1" inputmode="numeric" placeholder="Singles" aria-label="Singles" data-s style="margin:0;width:80px"><button type="button" class="btn ghost sm" aria-label="Remove">✕</button>';
        d.querySelector('button').onclick = function () { if (items.children.length > 1) d.remove(); };
        items.appendChild(d);
        return d;
      }
      addRow();
      App.$('#addi', el).onclick = function () { addRow().querySelector('[data-n]').focus(); };
      App.$('#tf', el).onsubmit = function (e) {
        e.preventDefault();
        var f = A.form(e.target);
        f.items = A.$$('#items .row', el).map(function (r) { return { name: r.querySelector('[data-n]').value.trim(), cartons: r.querySelector('[data-c]').value, singles: r.querySelector('[data-s]').value }; })
          .filter(function (i) { return i.name || i.cartons || i.singles; });
        A.busy(A.$('#ts', el), function () {
          return A.api('transfer.create', f).then(function (t) { A.LS.set('lastFromStore', f.from); showCode(t, true); A.render(); });
        });
      };
    }
  });

  function showCode(t, fresh) {
    var cfg0 = A.state.config || {}, dst = (cfg0.storeInfo || []).filter(function (x) { return x.name === t.to; })[0];
    var hasWa = !!((dst && dst.whatsapp) || cfg0.whatsapp);
    A.modal(fresh ? 'Transfer created' : 'Transfer ' + t.code,
      '<div class="code-big">' + esc(t.code) + '</div>' +
      '<div class="small muted" style="margin-bottom:10px">' + esc(t.from) + ' → ' + esc(t.to) + ' · ' + statusChip(t.status) + '</div>' +
      (fresh ? (t.emailedTo ? '<div class="card tight small" style="margin-bottom:10px;background:var(--ok-soft);border:0;color:var(--ok)">✉️ Email sent to ' + esc(t.to) + ' (' + esc(t.emailedTo) + ')</div>'
        : '<div class="hint" style="margin-bottom:10px">No email sent — add an email for ' + esc(t.to) + ' on the Stores page.</div>') : '') +
      '<div class="card list small" style="margin-bottom:14px">' + t.items.map(function (i) { return '<div class="item row"><div class="grow">' + esc(i.name) + '</div><b>' + esc(qtyText(i)) + '</b></div>'; }).join('') +
      (function () { var tt = totals(t.items); return '<div class="item row muted"><div class="grow">Total</div><b>' + tt.c + ' cartons · ' + tt.s + ' singles</b></div>'; })() + '</div>' +
      (t.notes ? '<p class="small">' + esc(t.notes) + '</p>' : '') +
      '<p class="small muted">Created by ' + esc(t.createdBy) + ', ' + esc(A.fmtDT(t.createdAt)) + (t.receivedAt ? '<br>Received by ' + esc(t.receivedBy) + ', ' + esc(A.fmtDT(t.receivedAt)) : '') + '</p>' +
      '<div class="stack">' +
      (t.status === 'sent' && A.feature('whatsapp') ? '<a class="btn ok block" target="_blank" rel="noopener" href="' + esc(waLink(t)) + '">Send code on WhatsApp</a>' + (hasWa ? '' : '<div class="hint">No WhatsApp number is set for ' + esc(t.to) + ' (Stores page) or in Settings, so WhatsApp will ask you who to send it to.</div>') : '') +
      (t.status === 'sent' && !fresh ? '<button class="btn primary block" id="rcv">✓ Mark as received at ' + esc(t.to) + '</button>' : '') +
      '<button class="btn block" id="pr">🖨️ Print transfer sheet</button>' +
      '<button class="btn block" id="cp">Copy code</button>' +
      (t.status === 'sent' && (t.createdById === A.state.user.id || A.can('manager')) ? '<button class="btn ghost block" id="cx" style="color:var(--bad)">Cancel transfer</button>' : '') + '</div>',
      function (m, mm) {
        A.$('#pr', m).onclick = function () { printTransfer(t); };
        var rcv = A.$('#rcv', m);
        if (rcv) rcv.onclick = function () {
          A.busy(rcv, function () { return A.api('transfer.receive', { code: t.code }).then(function (nt) { mm.close(); A.toast('Received ' + nt.code); showCode(nt); A.render(); }); });
        };
        A.$('#cp', m).onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(t.code) : Promise.reject()).then(function () { A.toast('Code copied'); }, function () { A.toast(t.code); }); };
        var cx = A.$('#cx', m);
        if (cx) cx.onclick = function () {
          A.ask('Cancel transfer?', t.code + ' will be marked cancelled.', { ok: 'Cancel transfer', danger: true }).then(function (ok) {
            if (ok === null) return;
            A.api('transfer.cancel', { id: t.id }).then(function () { mm.close(); A.toast('Cancelled'); A.render(); }, A.fail);
          });
        };
      });
  }

  /* Find a transfer by its code (everyone). Without the code nothing is shown. */
  A.page({
    id: 'transfer-find', title: 'Find / Receive Transfer', icon: '🔎', group: 'Transfers', module: 'transfer', sub: 'Enter the transfer code',
    render: function (el, params) {
      el.innerHTML = '<div class="card"><p class="small muted" style="margin-top:0">Type the code from the WhatsApp message, email or printed sheet to view, print or receive a transfer.</p>' +
        '<form id="ff" class="row"><input class="input grow" name="code" placeholder="e.g. HZ-7K2PQ" autocapitalize="characters" autocomplete="off" style="margin:0" value="' + esc(params.code || '') + '"><button class="btn primary" id="fb">Open</button></form></div>';
      var f = A.$('#ff', el);
      f.onsubmit = function (e) {
        e.preventDefault();
        var code = A.form(f).code;
        if (!code) return A.toast('Enter the code', true);
        A.busy(A.$('#fb', el), function () { return A.api('transfer.lookup', { code: code }).then(function (t) { showCode(t); }); });
      };
      if (params.code) f.requestSubmit ? f.requestSubmit() : f.onsubmit(new Event('submit'));
    }
  });

  /* Full transfer history — managers only. */
  A.page({
    id: 'transfers', title: 'Transfer History', icon: '🔁', group: 'Transfers', role: 'manager', module: 'transfer', sub: 'All shops · managers only',
    render: function (el, params) {
      var filter = params.status || '', fstore = params.store || '';
      el.innerHTML = '<p class="small muted" style="margin:0 0 4px">All shops share this list. Only managers can see it; staff open a transfer by its code.</p>' +
        '<div class="row wrap" style="margin:10px 0"><div class="seg" id="seg">' + [['', 'All'], ['sent', 'In transit'], ['received', 'Received'], ['cancelled', 'Cancelled']].map(function (s) { return '<button data-s="' + s[0] + '" class="' + (s[0] === filter ? 'on' : '') + '">' + s[1] + '</button>'; }).join('') + '</div>' +
        '<select class="input" id="fst" style="margin:0;width:auto;min-height:38px;padding:6px 10px"><option value="">Every store</option>' + (A.state.config.stores || []).map(function (s) { return '<option' + (s === fstore ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>' +
        '<div class="grow"></div><button class="btn sm primary" id="ex">Export</button></div><div id="tl">' + A.spinner() + '</div>';
      var nav = function (st, fs) { var q = []; if (st) q.push('status=' + st); if (fs) q.push('store=' + encodeURIComponent(fs)); location.hash = '#/transfers' + (q.length ? '?' + q.join('&') : ''); };
      A.on(el, '#seg button', 'click', function (e, b) { nav(b.dataset.s, fstore); });
      A.$('#fst', el).onchange = function () { nav(filter, this.value); };
      return A.api('transfer.list', { status: filter, filterStore: fstore, limit: 5000 }).then(function (list) {
        A.$('#ex', el).onclick = function () {
          if (!list.length) return A.toast('Nothing to export', true);
          var rows = [['Code', 'Status', 'From store', 'To store', 'Product', 'Cartons', 'Singles', 'Created by', 'Created at', 'Received by', 'Received at', 'Notes']];
          list.forEach(function (t) { (t.items.length ? t.items : [{ name: '' }]).forEach(function (i) { var x = q(i); rows.push([t.code, t.status, t.from, t.to, i.name || '', x.c, x.s, t.createdBy, t.createdAt, t.receivedBy, t.receivedAt, t.notes]); }); });
          A.csv('haze-transfers-' + (filter || 'all') + (fstore ? '-' + fstore.replace(/\W+/g, '-') : '') + '-' + A.today() + '.csv', rows);
        };
        var shown = list.slice(0, 200);
        A.$('#tl', el).innerHTML = list.length ? (list.length > 200 ? '<p class="small muted">Showing the latest 200 of ' + list.length + '. Export includes all.</p>' : '') + '<div class="card list">' + shown.map(function (t, i) {
          var tt = totals(t.items);
          return '<div class="item row" data-i="' + i + '" style="cursor:pointer"><div class="grow"><b>' + esc(t.code) + '</b> ' + statusChip(t.status) +
            '<div class="small muted">' + esc(t.from) + ' → ' + esc(t.to) + ' · ' + t.items.length + ' product' + (t.items.length > 1 ? 's' : '') + ' · ' + tt.c + ' cartons, ' + tt.s + ' singles</div></div><div class="small muted right">' + esc(A.fmtDT(t.createdAt)) + '</div></div>';
        }).join('') + '</div>' : '<div class="card empty">No transfers yet.</div>';
        A.on(el, '[data-i]', 'click', function (e, n) { showCode(list[+n.dataset.i]); });
      });
    }
  });
})();

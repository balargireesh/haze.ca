/**
 * HAZE — core app
 * Login, navigation, shared helpers, notifications, account, users, settings and the kiosk.
 * Feature modules live in js/modules/ and register themselves with App.module() and App.page().
 */
(function () {
  'use strict';
  var CFG = window.HAZE_CONFIG || {};
  var DEMO = !CFG.API_URL;
  var ROLE_RANK = { staff: 1, supervisor: 2, manager: 3 };
  var GROUPS = ['Me', 'Sales', 'Team', 'Transfers', 'Admin', 'Account'];

  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('haze_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('haze_' + k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem('haze_' + k); } catch (e) {} }
  };

  var App = window.App = {
    DEMO: DEMO, LS: LS, ROLE_RANK: ROLE_RANK,
    state: { token: LS.get('token', null), user: LS.get('user', null), config: LS.get('config', null), unread: 0 },
    modules: {}, pages: [], cleanup: []
  };

  /* ---------------- API ---------------- */
  App.api = function (action, payload, token) {
    payload = payload || {};
    if (payload.store === undefined && App.multi() && token !== null) payload.store = App.store();
    var req = { action: action, token: token === undefined ? App.state.token : token, payload: payload };
    var p;
    if (DEMO) {
      p = new Promise(function (res) { setTimeout(function () { res(JSON.parse(JSON.stringify(window.handleRequest(JSON.parse(JSON.stringify(req)))))); }, 120); });
    } else {
      p = fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req), redirect: 'follow' })
        .then(function (r) { return r.json(); });
    }
    return p.then(null, function () { throw new Error('Cannot reach the server. Check your internet connection.'); })
      .then(function (res) {
        if (!res.ok) {
          if (res.code === 'auth' && action !== 'login') App.logout(true);
          if (res.code === 'module') App.refreshMe();
          var e = new Error(res.error || 'Something went wrong.'); e.code = res.code; throw e;
        }
        return res.data;
      });
  };

  /* ---------------- helpers ---------------- */
  var esc = App.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  };
  App.$ = function (sel, el) { return (el || document).querySelector(sel); };
  App.$$ = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };
  App.rank = function (role) { return ROLE_RANK[role || (App.state.user && App.state.user.role)] || 0; };
  App.can = function (role) { return App.rank() >= ROLE_RANK[role]; };
  /* ---- multi-store ---- */
  /** Optional staff pages switched on in Settings (or per person for My Hours). */
  App.staffPage = function (k) { var c = App.state.config; return !!(c && c.staffPages && c.staffPages[k]); };
  /** Hidden features (switches in Settings). Missing flag = hidden. */
  App.feature = function (k) { var c = App.state.config; return !!(c && c.features && c.features[k] === true); };
  App.multi = function () { return !!(App.state.config && App.state.config.multistore); };
  App.myStores = function () { return (App.state.config && App.state.config.myStores) || []; };
  /** Store currently selected in the switcher. '' = all of my stores. */
  App.store = function () {
    if (!App.multi()) return '';
    var mine = App.myStores();
    if (mine.length === 1) return mine[0];
    var s = LS.get('store', '');
    return mine.indexOf(s) >= 0 ? s : '';
  };
  /** Opening hours for a store: {open24, open, close}. Falls back to the default shop hours. */
  App.storeHours = function (name) {
    var c = App.state.config || {}, info = (c.storeInfo || []).filter(function (x) { return x.name === name; })[0];
    if (info && info.open24) return { open24: true, open: '00:00', close: '24:00', label: 'Open 24 hours' };
    var o = (info && info.open) || c.shopOpen || '09:00', cl = (info && info.close) || c.shopClose || '22:00';
    return { open24: false, open: o, close: cl, label: App.fmtTime(o) + ' – ' + App.fmtTime(cl) };
  };
  /** Phone location for the GPS lock. Resolves {lat, lng, accuracy}; rejects with a friendly message. */
  App.getPosition = function () {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) return reject(new Error('This phone or browser cannot share its location.'));
      navigator.geolocation.getCurrentPosition(function (pos) {
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy || 0) });
      }, function (err) {
        var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
        if (err && err.code === 1) reject(new Error('Location is blocked for this app. ' + (ios ? 'iPhone: Settings → Privacy & Security → Location Services → Safari Websites → While Using the App, then try again.' : 'Android: open Chrome → ⋮ → Settings → Site settings → Location, allow this site, then try again.')));
        else if (err && err.code === 3) reject(new Error('Finding your location took too long. Check that Location is on and try again.'));
        else reject(new Error('Could not find your location. Check that Location is on and try again.'));
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    });
  };
  /* ---- this phone's ID (for the one-phone-per-account lock) ---- */
  App.deviceId = function () {
    var id = LS.get('device', '');
    if (!id || id.length < 16) {
      var a = new Uint8Array(16);
      try { crypto.getRandomValues(a); } catch (e) { for (var i = 0; i < 16; i++) a[i] = Math.floor(Math.random() * 256); }
      id = Array.prototype.map.call(a, function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
      LS.set('device', id);
    }
    return id;
  };
  App.deviceInfo = function () {
    var ua = navigator.userAgent, d = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Windows/.test(ua) ? 'Windows PC' : /Mac/.test(ua) ? 'Mac' : 'Device';
    var b = /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : /Firefox/.test(ua) ? 'Firefox' : 'browser';
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
    return d + ' · ' + (standalone ? 'home-screen app' : b);
  };

  /* ---- selfie for punches: resolves with a small JPEG data URL ---- */
  App.takePhoto = function (title) {
    var km = Number((App.state.config || {}).photoKeepMonths) || 6, keep = km + (km === 1 ? ' month' : ' months');
    return new Promise(function (resolve, reject) {
      var stream = null, done = false;
      function stop() { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
      function shrink(src, w0, h0) {
        var w = Math.min(480, w0), h = Math.round(h0 * w / w0), c = document.createElement('canvas');
        c.width = w; c.height = h; c.getContext('2d').drawImage(src, 0, 0, w, h);
        return c.toDataURL('image/jpeg', 0.6);
      }
      var m = App.modal(title || 'Take a photo',
        '<div class="cam" id="camw"><video id="cv" playsinline autoplay muted></video></div>' +
        '<button class="btn primary block big" id="snap" disabled>📸 Take photo</button>' +
        '<p class="hint" style="text-align:center;margin-top:10px">🔒 This photo is only used to confirm it is really you punching in at the store. Only your store\'s supervisors and managers can see it, and it is deleted automatically after ' + keep + '.</p>' +
        '<input type="file" accept="image/*" capture="user" id="cf" class="hide">',
        function (el, mm) {
          var v = el.querySelector('#cv'), snap = el.querySelector('#snap'), cf = el.querySelector('#cf'), useFile = false;
          function finish(url) { done = true; stop(); mm.close(); resolve(url); }
          function fallback() { useFile = true; el.querySelector('#camw').innerHTML = '<p class="small muted" style="text-align:center;padding:20px 0">Tap the button to open the camera.</p>'; snap.disabled = false; }
          if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false })
              .then(function (st) { stream = st; v.srcObject = st; snap.disabled = false; }, fallback);
          } else fallback();
          snap.onclick = function () {
            if (useFile) return cf.click();
            if (!v.videoWidth) return App.toast('Camera is starting…');
            finish(shrink(v, v.videoWidth, v.videoHeight));
          };
          cf.onchange = function () {
            var f = cf.files && cf.files[0]; if (!f) return;
            var img = new Image(), url = URL.createObjectURL(f);
            img.onload = function () { var out = shrink(img, img.naturalWidth, img.naturalHeight); URL.revokeObjectURL(url); finish(out); };
            img.onerror = function () { App.toast('Could not read that photo', true); };
            img.src = url;
          };
        });
      var obs = new MutationObserver(function () { if (!document.body.contains(m.el)) { obs.disconnect(); stop(); if (!done) reject(new Error('Photo cancelled — the punch was not saved.')); } });
      obs.observe(document.body, { childList: true });
    });
  };
  /** Upload a punch photo in the background; keeps it in a queue and retries if the signal is bad. */
  App.queuePhoto = function (punchId, image) {
    var q = LS.get('photoQueue', []); q.push({ punchId: punchId, image: image, tries: 0 }); LS.set('photoQueue', q.slice(-5));
    App.flushPhotos();
  };
  App.flushPhotos = function () {
    if (App._flushing || !App.state.token) return;
    var q = LS.get('photoQueue', []); if (!q.length) return;
    App._flushing = true;
    var item = q[0];
    App.api('clock.photo', { punchId: item.punchId, image: item.image }).then(function () {
      var r = LS.get('photoQueue', []).filter(function (x) { return x.punchId !== item.punchId; }); LS.set('photoQueue', r);
      App._flushing = false; App.flushPhotos();
    }, function (e) {
      var r = LS.get('photoQueue', []);
      r.forEach(function (x) { if (x.punchId === item.punchId) x.tries++; });
      r = r.filter(function (x) { return x.tries < 6 && !/not found|Too late/i.test(e.message || ''); });
      LS.set('photoQueue', r); App._flushing = false;
      if (r.length) setTimeout(App.flushPhotos, 8000);
    });
  };
  App.showPhoto = function (punchId) {
    App.api('photo.get', { punchId: punchId }).then(function (d) {
      App.modal(d.name + ' · ' + (App.PUNCH[d.type] || d.type), '<img src="' + d.image + '" alt="Punch photo" style="width:100%;border-radius:12px;transform:scaleX(-1)"><p class="small muted" style="text-align:center">' + esc(App.fmtDT(d.time)) + '</p>');
    }, App.fail);
  };
  App.storeLabel = function (s) { return App.multi() && s ? '<span class="chip gray">📍 ' + esc(s) + '</span>' : ''; };
  App.spinner = function () { return '<div class="spinner"></div>'; };
  App.on = function (el, sel, ev, fn) { App.$$(sel, el).forEach(function (n) { n.addEventListener(ev, function (e) { fn.call(n, e, n); }); }); };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  App.tz = function () { return (App.state.config && App.state.config.timezone) || LS.get('kioskTz', '') || 'America/Vancouver'; };
  App.nowLocal = function () {
    var p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: App.tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
  };
  App.today = function () { return App.nowLocal().slice(0, 10); };
  App.toMin = function (s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) / 60000 : NaN;
  };
  App.addDays = function (d, n) { var x = new Date((App.toMin(d) + n * 1440) * 60000); return x.getUTCFullYear() + '-' + pad(x.getUTCMonth() + 1) + '-' + pad(x.getUTCDate()); };
  App.dow = function (d) { return new Date(d + 'T00:00:00Z').getUTCDay(); };
  App.weekStart = function (d) { return App.addDays(d, -((App.dow(d) + 6) % 7)); };
  App.fmtDay = function (d, long) {
    if (!d) return '';
    return new Date(d + 'T12:00:00Z').toLocaleDateString('en-CA', { timeZone: 'UTC', weekday: long ? 'long' : 'short', month: 'short', day: 'numeric' });
  };
  App.fmtTime = function (t) {
    if (!t) return '';
    t = String(t); if (t.length > 8) t = t.slice(11, 16);
    var h = +t.slice(0, 2), m = t.slice(3, 5);
    return (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM');
  };
  App.fmtDT = function (s) { return s ? App.fmtDay(s.slice(0, 10)) + ', ' + App.fmtTime(s) : ''; };
  App.hrs = function (min) {
    min = Math.round(min || 0);
    var h = Math.floor(min / 60), m = min % 60;
    return h ? h + 'h' + (m ? ' ' + pad(m) + 'm' : '') : m + 'm';
  };
  App.dec = function (min) { return (Math.round((min || 0) / 60 * 100) / 100).toFixed(2); };
  App.range = function (from, to) { return App.fmtDay(from) + ' – ' + App.fmtDay(to); };
  App.PUNCH = { 'in': 'Punch in', out: 'Punch out', break_start: 'Break start', break_end: 'Break end' }; // labels (old break punches still display)
  App.PUNCH_CHOICES = { 'in': 'Punch in', out: 'Punch out' };

  App.toast = function (msg, bad) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
    clearTimeout(App._tt); App._tt = setTimeout(function () { t.className = ''; }, bad ? 4200 : 2600);
  };
  App.fail = function (e) { App.toast(e && e.message ? e.message : String(e), true); };

  /** Bottom-sheet modal. Returns {el, close}. */
  App.modal = function (title, html, onMount) {
    var ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = '<div class="sheet" role="dialog" aria-modal="true"><div class="sheet-h"><h3>' + esc(title) + '</h3><button class="btn ghost sm" data-x>✕</button></div><div class="sheet-b">' + html + '</div></div>';
    document.body.appendChild(ov);
    var m = { el: ov.querySelector('.sheet-b'), close: function () { if (ov.parentNode) ov.parentNode.removeChild(ov); } };
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target.hasAttribute('data-x')) m.close(); });
    if (onMount) onMount(m.el, m);
    var first = ov.querySelector('input:not([type=hidden]), select, textarea');
    if (first && window.innerWidth > 640) first.focus();
    return m;
  };
  /** Ask for confirmation (optionally with a text box). Resolves with the text, or null if cancelled. */
  App.ask = function (title, text, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var done = false;
      var m = App.modal(title, '<p class="muted" style="margin-top:0">' + esc(text || '') + '</p>' +
        (opts.input ? '<label class="f">' + esc(opts.input) + '<textarea id="askv" placeholder="' + esc(opts.placeholder || '') + '"></textarea></label>' : '') +
        '<div class="btns"><button class="btn ' + (opts.danger ? 'bad' : 'primary') + ' grow" id="asky">' + esc(opts.ok || 'Confirm') + '</button><button class="btn" id="askn">Cancel</button></div>',
        function (el, mm) {
          el.querySelector('#asky').onclick = function () {
            var v = opts.input ? el.querySelector('#askv').value.trim() : '';
            if (opts.input && opts.required && !v) { App.toast(opts.required, true); return; }
            done = true; mm.close(); resolve(v);
          };
          el.querySelector('#askn').onclick = function () { mm.close(); };
        });
      var obs = new MutationObserver(function () { if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) resolve(null); } });
      obs.observe(document.body, { childList: true });
    });
  };
  App.form = function (el) {
    var o = {};
    App.$$('input[name], select[name], textarea[name]', el).forEach(function (i) { o[i.name] = i.type === 'checkbox' ? i.checked : i.value.trim(); });
    return o;
  };
  /** Run an async action with a button showing it is busy. */
  App.busy = function (btn, fn) {
    if (btn.disabled) return;
    var t = btn.innerHTML; btn.disabled = true; btn.innerHTML = '…';
    return Promise.resolve().then(fn).then(function (r) { btn.disabled = false; btn.innerHTML = t; return r; }, function (e) { btn.disabled = false; btn.innerHTML = t; App.fail(e); });
  };
  /** Export rows as a CSV file (opens in Excel / Google Sheets). Offers download, share and copy so it works on every device. */
  App.csvText = function (rows) {
    return rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n\r]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\r\n');
  };
  App.download = function (filename, text) {
    var blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };
  App.csv = function (filename, rows) {
    var text = App.csvText(rows), n = Math.max(0, rows.length - 1);
    var file = null;
    try { file = new File(['\ufeff' + text], filename, { type: 'text/csv' }); } catch (e) {}
    var canShare = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
    App.modal('Export ' + n + ' row' + (n === 1 ? '' : 's'),
      '<p class="muted small" style="margin-top:0">' + esc(filename) + ' — opens in Excel or Google Sheets.</p><div class="stack">' +
      '<button class="btn primary block" id="xd">Download CSV file</button>' +
      (canShare ? '<button class="btn block" id="xs">Share / save to Files</button>' : '') +
      '<button class="btn block" id="xc">Copy as table (paste into Excel or Sheets)</button></div>',
      function (m, mm) {
        App.$('#xd', m).onclick = function () { try { App.download(filename, text); App.toast('Download started'); } catch (e) { App.toast('Download blocked here — use Copy instead', true); } };
        var xs = App.$('#xs', m);
        if (xs) xs.onclick = function () { navigator.share({ files: [file], title: filename }).catch(function () {}); };
        App.$('#xc', m).onclick = function () {
          var tsv = rows.map(function (r) { return r.map(function (c) { return String(c == null ? '' : c).replace(/[\t\n\r]+/g, ' '); }).join('\t'); }).join('\n');
          (navigator.clipboard ? navigator.clipboard.writeText(tsv) : Promise.reject()).then(function () { App.toast('Copied — paste into a spreadsheet'); mm.close(); }, function () {
            m.innerHTML = '<p class="small muted">Select all and copy:</p><textarea class="input" style="height:220px;font-size:12px" readonly>' + esc(tsv) + '</textarea>';
            App.$('textarea', m).select();
          });
        };
      });
  };
  App.table = function (head, rows, numCols) {
    numCols = numCols || [];
    return '<div class="tablewrap"><table><thead><tr>' + head.map(function (h, i) { return '<th' + (numCols.indexOf(i) >= 0 ? ' class="num"' : '') + '>' + esc(h) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + (rows.length ? rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (numCols.indexOf(i) >= 0 ? ' class="num"' : '') + '>' + (c && c.html != null ? c.html : esc(c)) + '</td>'; }).join('') + '</tr>'; }).join('') :
      '<tr><td colspan="' + head.length + '" class="muted">Nothing to show.</td></tr>') + '</tbody></table></div>';
  };
  /** Week navigator. onChange(start, end) is called right away and on every move. */
  App.weekNav = function (el, start, onChange, opts) {
    opts = opts || {};
    var days = opts.days || 7, cur = start;
    el.innerHTML = '<div class="weeknav"><button class="btn sm" data-p>‹</button><div class="lbl"></div><button class="btn sm" data-n>›</button></div>';
    function go() {
      var end = App.addDays(cur, days - 1);
      el.querySelector('.lbl').textContent = (opts.label ? opts.label(cur, end) : App.range(cur, end));
      onChange(cur, end);
    }
    el.querySelector('[data-p]').onclick = function () { cur = App.addDays(cur, -days); go(); };
    el.querySelector('[data-n]').onclick = function () { cur = App.addDays(cur, days); go(); };
    go();
    return { reload: go, get: function () { return [cur, App.addDays(cur, days - 1)]; } };
  };
  App.userOptions = function (users, selected, blank) {
    return (blank ? '<option value="">' + esc(blank) + '</option>' : '') + users.map(function (u) { return '<option value="' + esc(u.id) + '"' + (u.id === selected ? ' selected' : '') + '>' + esc(u.name) + '</option>'; }).join('');
  };
  App.every = function (ms, fn) { var id = setInterval(fn, ms); App.cleanup.push(function () { clearInterval(id); }); };

  /* ---------------- modules & pages ---------------- */
  /** Register a module. id must match the "module.<id>" key in the Settings tab. */
  App.module = function (def) { App.modules[def.id] = def; };
  /** Register a page: {id, title, icon, group, role, module, render(el, params)} */
  App.page = function (def) { App.pages.push(def); };
  App.moduleOn = function (id) { var m = App.state.config && App.state.config.modules; return !id || !!(m && m[id]); };
  App.visiblePages = function () {
    return App.pages.filter(function (p) {
      return App.moduleOn(p.module) && App.can(p.role || 'staff') && (!p.visible || p.visible()) && !p.hidden;
    });
  };
  App.go = function (hash) { if (location.hash === hash) App.render(); else location.hash = hash; };

  /* ---------------- session ---------------- */
  App.setSession = function (data) {
    App.state.token = data.token || App.state.token; App.state.user = data.user; App.state.config = data.config;
    LS.set('token', App.state.token); LS.set('user', data.user); LS.set('config', data.config);
  };
  App.logout = function (silent) {
    if (!silent && App.state.token) App.api('logout').catch(function () {});
    App.state.token = null; App.state.user = null;
    LS.del('token'); LS.del('user');
    if (!silent) App.toast('Logged out');
    App.go('#/');
  };
  App.refreshMe = function () {
    if (!App.state.token) return Promise.resolve();
    return App.api('me').then(function (d) {
      var before = JSON.stringify(App.state.config && App.state.config.modules) + (App.state.user && App.state.user.role);
      App.setSession(d);
      if (before !== JSON.stringify(d.config.modules) + d.user.role) App.render();
    }).catch(function () {});
  };
  App.refreshUnread = function () {
    if (!App.state.token) return;
    App.api('notif.list').then(function (d) { App.state.unread = d.unread; var b = App.$('#bellBadge'); if (b) { b.textContent = d.unread; b.classList.toggle('hide', !d.unread); } }).catch(function () {});
  };

  /* ---------------- start & routing ---------------- */
  App.start = function () {
    if (DEMO && window.HazeDemo && HazeDemo.isEmpty()) HazeDemo.seed();
    if (!DEMO && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
    window.addEventListener('hashchange', function () { App.$$('.overlay').forEach(function (o) { o.remove(); }); App.render(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var o = App.$$('.overlay').pop(); if (o) o.remove(); } });
    App.render();
    if (App.state.token) { App.refreshMe(); App.refreshUnread(); setTimeout(App.flushPhotos, 3000); }
    setInterval(function () { if (!document.hidden) App.refreshUnread(); }, 300000); // every 5 minutes, only while the app is on screen
    document.addEventListener('visibilitychange', function () { if (!document.hidden) App.refreshUnread(); });
  };

  App.render = function () {
    App.cleanup.forEach(function (f) { try { f(); } catch (e) {} });
    App.cleanup = [];
    var hash = location.hash.replace(/^#\/?/, '');
    var parts = hash.split('?'), id = parts[0] || '', params = {};
    (parts[1] || '').split('&').forEach(function (kv) { if (kv) { var a = kv.split('='); params[decodeURIComponent(a[0])] = decodeURIComponent(a[1] || ''); } });
    var root = document.getElementById('app');
    if (id === 'kiosk') return renderKiosk(root);
    if (!App.state.token || !App.state.user) return renderLogin(root);
    var page = id ? App.visiblePages().filter(function (p) { return p.id === id; })[0] : null;
    if (id && !page) { location.replace('#/'); return; }
    renderShell(root, page);
    var view = App.$('#view');
    window.scrollTo(0, 0);
    try {
      var r = page ? page.render(view, params) : renderHome(view);
      if (r && r.catch) r.catch(function (e) { view.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; });
    } catch (e) { view.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; }
  };

  function renderShell(root, page) {
    var cfg = App.state.config || {}, vis = App.visiblePages();
    var tabs = [{ id: '', icon: '🏠', title: 'Home' }];
    ['clock', 'sales-entry', 'transfer-new'].forEach(function (pid) { var p = vis.filter(function (x) { return x.id === pid; })[0]; if (p) tabs.push(p); });
    tabs.push({ id: 'notifications', icon: '🔔', title: 'Alerts' });
    var cur = page ? page.id : '';
    root.innerHTML =
      '<header class="topbar">' +
      (page ? '<button class="iconbtn" id="back" aria-label="Back">‹</button>' : '<div class="logo" style="width:34px;height:34px;font-size:1rem;margin:0;border-radius:10px">' + esc((cfg.siteName || 'H').charAt(0)) + '</div>') +
      '<div class="title">' + esc(page ? page.title : (cfg.siteName || 'Haze')) + '</div>' +
      '<button class="iconbtn" id="bell" aria-label="Notifications">🔔<span class="badge' + (App.state.unread ? '' : ' hide') + '" id="bellBadge">' + App.state.unread + '</span></button>' +
      '</header>' +
      (App.multi() ? storeBar() : '') +
      (DEMO ? '<div class="demo-bar">Demo mode — data is stored only in this browser. <a href="#" id="demoReset">Reset demo</a></div>' : '') +
      '<main id="view"></main>' +
      '<nav class="tabbar">' + tabs.map(function (t) { return '<a href="#/' + t.id + '" class="' + (t.id === cur ? 'on' : '') + '"><span>' + t.icon + '</span>' + esc(t.title.replace('My ', '').replace('New Transfer', 'Transfer').replace('Sales Entry', 'Sales').replace('Notifications', 'Alerts')) + '</a>'; }).join('') + '</nav>';
    var sw = App.$('#storeSel');
    if (sw) sw.onchange = function () { LS.set('store', this.value); App.render(); };
    if (page) App.$('#back').onclick = function () { if (history.length > 1) history.back(); else App.go('#/'); };
    App.$('#bell').onclick = function () { App.go('#/notifications'); };
    if (DEMO) App.$('#demoReset').onclick = function (e) { e.preventDefault(); HazeDemo.reset(); HazeDemo.seed(); App.logout(true); App.toast('Demo reset'); };
  }

  function storeBar() {
    var mine = App.myStores(), cur = App.store();
    if (!mine.length) return '';
    return '<div class="storebar">📍 ' + (mine.length === 1 ? '<b>' + esc(mine[0]) + '</b>' :
      '<select id="storeSel" aria-label="Store"><option value="">All my stores (' + mine.length + ')</option>' +
      mine.map(function (s) { return '<option' + (s === cur ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>') + '</div>';
  }

  /* ---------------- login ---------------- */
  function renderLogin(root) {
    var cfg = App.state.config || {};
    var name = cfg.siteName || CFG.APP_NAME || 'Haze';
    root.innerHTML = '<div class="login"><div class="card">' +
      '<div class="logo">' + esc(name.charAt(0)) + '</div><h1 style="font-size:1.45rem">' + esc(name) + '</h1><p class="muted" style="margin:4px 0 20px">Log in with your name and password.</p>' +
      '<div id="lerr"></div><form id="lf"><label class="f">Name<input name="name" autocomplete="username" autocapitalize="words" required></label>' +
      '<label class="f">Password<input name="password" type="password" autocomplete="current-password" required></label>' +
      '<button class="btn primary block big" id="lb">Log in</button></form>' +
      '<p class="small muted" style="margin:18px 0 0;text-align:center"><a href="#/kiosk">Shared tablet clock-in (PIN)</a></p>' +
      (DEMO ? '<div class="card tight small" style="margin-top:16px;background:var(--accent-soft);border:0"><b>Demo logins</b> (password 1234)<br>Maya — owner (all stores) · Lee — Maple Ridge manager<br>Sam — Abbotsford supervisor · Priya, Jordan, Alex — staff<br>Tablet: key <b>demo</b>, PINs 1111 / 2222 / 3333 / 4444 / 5555</div>' : '') +
      '</div></div>';
    App.$('#lf').onsubmit = function (e) {
      e.preventDefault();
      var f = App.form(e.target); f.device = navigator.userAgent;
      App.busy(App.$('#lb'), function () {
        return App.api('login', f, null).then(function (d) { App.setSession(d); App.refreshUnread(); App.go('#/'); });
      }).catch(function () {});
    };
  }

  /* ---------------- home ---------------- */
  function renderHome(view) {
    var u = App.state.user, vis = App.visiblePages();
    var h = new Date().getHours();
    var html = '<div class="hello"><h1>' + (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + ', ' + esc(u.name) + '</h1><div class="muted small">' +
      esc(App.fmtDay(App.today(), true)) + ' · ' + esc(u.role.charAt(0).toUpperCase() + u.role.slice(1)) + (App.multi() ? ' · ' + esc(App.store() || 'All my stores') : '') + '</div></div><div id="homeTop"></div>';
    GROUPS.forEach(function (g) {
      var ps = vis.filter(function (p) { return (p.group || 'Me') === g && !p.noTile; });
      if (!ps.length) return;
      html += '<h2>' + esc(g === 'Me' ? 'My work' : g) + '</h2><div class="tiles">' + ps.map(function (p) {
        return '<a class="tile" href="#/' + p.id + '"><span class="ic">' + p.icon + '</span><b>' + esc(p.title) + '</b>' + (p.sub ? '<span class="small muted">' + esc(p.sub) + '</span>' : '') + '</a>';
      }).join('') + '</div>';
    });
    view.innerHTML = html;
    var top = App.$('#homeTop');
    Object.keys(App.modules).forEach(function (k) {
      var m = App.modules[k];
      if (m.homeCard && App.moduleOn(k)) { var d = document.createElement('div'); top.appendChild(d); m.homeCard(d); }
    });
  }

  /* ---------------- core pages ---------------- */
  /* ---------------- Announcements (top of Alerts) ---------------- */
  var photoCache = {};
  function loadPhoto(img) {
    var id = img.getAttribute('data-ph');
    if (photoCache[id]) { img.src = photoCache[id]; return; }
    App.api('ann.photo', { photoId: id }).then(function (d) { photoCache[id] = d.image; img.src = d.image; }, function () { img.alt = 'Photo unavailable'; });
  }
  function shrinkFile(file, max) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
        c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not read that photo.')); };
      img.src = url;
    });
  }
  function renderAnnouncements(box, tag) {
    var cfg = App.state.config || {}, tags = cfg.annTags || [], mgr = App.can('manager');
    box.innerHTML = App.spinner();
    App.api('ann.list', { tag: tag, manage: mgr }).then(function (list) {
      var today = App.today();
      var html = '<div class="row" style="margin:0 0 10px"><h2 class="grow" style="margin:0">Announcements</h2>' + (mgr ? '<button class="btn primary sm" id="annNew">+ New</button>' : '') + '</div>';
      if (tags.length) html += '<div class="chips" style="margin:0 0 10px">' + ['', ].concat(tags).map(function (t) {
        return '<a href="#/notifications' + (t ? '?tag=' + encodeURIComponent(t) : '') + '" class="chip' + (t === tag ? '' : ' gray') + '" style="text-decoration:none;padding:5px 12px">' + esc(t || 'All') + '</a>';
      }).join('') + '</div>';
      html += list.length ? list.map(function (a, i) {
        var expired = a.until && a.until < today;
        return '<div class="card" style="margin-bottom:10px' + (expired ? ';opacity:.6' : '') + '">' +
          (a.tags.length ? '<div class="chips" style="margin:0 0 6px">' + a.tags.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
          '<h3 style="font-size:1.08rem">' + esc(a.title) + '</h3>' +
          (a.body ? '<div style="white-space:pre-wrap;margin-top:6px">' + esc(a.body) + '</div>' : '') +
          (a.photos.length ? '<div class="annph">' + a.photos.map(function (p) { return '<img data-ph="' + esc(p) + '" alt="Announcement photo" loading="lazy">'; }).join('') + '</div>' : '') +
          '<div class="small muted" style="margin-top:8px">' + esc(a.by) + ' · ' + esc(App.fmtDT(a.created)) + (a.updated ? ' · edited' : '') +
          (App.multi() ? ' · ' + (a.stores ? '📍 ' + esc(a.stores.join(', ')) : 'All stores') : '') + (a.until ? ' · ' + (expired ? 'ended ' : 'until ') + esc(App.fmtDay(a.until)) : '') + '</div>' +
          (a.mine ? '<div class="btns" style="margin-top:8px"><button class="btn sm" data-ae="' + i + '">Edit</button><button class="btn sm ghost" data-ar="' + i + '" style="color:var(--bad)">Remove</button></div>' : '') +
          '</div>';
      }).join('') : '<div class="card empty">' + (tag ? 'No ' + esc(tag) + ' announcements.' : 'No announcements yet.') + '</div>';
      box.innerHTML = html;
      App.$$('img[data-ph]', box).forEach(function (img) { loadPhoto(img); img.onclick = function () { if (img.src) App.modal('Photo', '<img src="' + img.src + '" style="width:100%;border-radius:12px" alt="">'); }; });
      var nb = App.$('#annNew', box); if (nb) nb.onclick = function () { editAnnouncement(null, box, tag); };
      App.on(box, '[data-ae]', 'click', function (e, b) { editAnnouncement(list[+b.dataset.ae], box, tag); });
      App.on(box, '[data-ar]', 'click', function (e, b) {
        var a = list[+b.dataset.ar];
        App.ask('Remove announcement?', '"' + a.title + '" will be hidden for everyone.', { ok: 'Remove', danger: true }).then(function (v) {
          if (v === null) return;
          App.api('ann.remove', { id: a.id }).then(function () { App.toast('Removed'); renderAnnouncements(box, tag); }, App.fail);
        });
      });
    }, function (e) { box.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; });
  }
  function editAnnouncement(a, box, tag) {
    var cfg = App.state.config || {}, tags = cfg.annTags || [], isNew = !a, owner = cfg.allStores !== false;
    a = a || { title: '', body: '', tags: [], stores: owner ? null : (App.store() ? [App.store()] : App.myStores().slice(0, 1)), photos: [], until: '' };
    var keep = a.photos.slice(), added = [];
    App.modal(isNew ? 'New announcement' : 'Edit announcement',
      '<form id="af"><label class="f">Title<input name="title" maxlength="120" required value="' + esc(a.title) + '" placeholder="e.g. New flavours arriving Friday"></label>' +
      '<label class="f">Message<textarea name="body" placeholder="Details, prices, dates…">' + esc(a.body) + '</textarea></label>' +
      (tags.length ? '<div class="f" style="font-size:.85rem;font-weight:600;color:var(--muted);margin-bottom:12px">Tags<div class="chips" style="margin-top:6px">' + tags.map(function (t) {
        return '<label class="chip gray" style="cursor:pointer;padding:6px 12px"><input type="checkbox" data-tag="' + esc(t) + '"' + (a.tags.indexOf(t) >= 0 ? ' checked' : '') + ' style="margin-right:6px">' + esc(t) + '</label>';
      }).join('') + '</div></div>' : '') +
      (App.multi() ? '<div class="f" style="font-size:.85rem;font-weight:600;color:var(--muted);margin-bottom:12px">Send to' +
        (owner ? '<label class="check" style="margin:8px 0 4px"><input type="checkbox" data-allst' + (!a.stores ? ' checked' : '') + '> <b>All stores</b></label>' : '') +
        App.myStores().map(function (st) { return '<label class="check" style="margin:4px 0"><input type="checkbox" data-st="' + esc(st) + '"' + (a.stores && a.stores.indexOf(st) >= 0 ? ' checked' : '') + '> ' + esc(st) + '</label>'; }).join('') + '</div>' : '') +
      '<label class="f">Show until (optional)<input type="date" name="until" value="' + esc(a.until) + '"><div class="hint">Leave empty to keep showing it.</div></label>' +
      '<div class="f" style="font-size:.85rem;font-weight:600;color:var(--muted)">Photos (up to 3)</div><div class="annph" id="phs" style="margin:6px 0 8px"></div>' +
      '<label class="btn sm" style="margin-bottom:14px">📷 Add photos<input type="file" accept="image/*" multiple id="pf" class="hide"></label>' +
      (!isNew ? '<label class="check"><input type="checkbox" name="notifyAgain"> Notify staff again about this update</label>' : '') +
      '<button class="btn primary block big" id="as">' + (isNew ? 'Post announcement' : 'Save changes') + '</button></form>',
      function (m, mm) {
        var phs = App.$('#phs', m);
        function drawPhotos() {
          phs.innerHTML = keep.map(function (id, i) { return '<div class="phx"><img data-ph="' + esc(id) + '" alt=""><button type="button" data-k="' + i + '" aria-label="Remove photo">✕</button></div>'; }).join('') +
            added.map(function (src, i) { return '<div class="phx"><img src="' + src + '" alt=""><button type="button" data-n="' + i + '" aria-label="Remove photo">✕</button></div>'; }).join('');
          App.$$('img[data-ph]', phs).forEach(loadPhoto);
          App.on(phs, '[data-k]', 'click', function (e, b) { keep.splice(+b.dataset.k, 1); drawPhotos(); });
          App.on(phs, '[data-n]', 'click', function (e, b) { added.splice(+b.dataset.n, 1); drawPhotos(); });
        }
        drawPhotos();
        App.$('#pf', m).onchange = function () {
          var files = Array.prototype.slice.call(this.files || []), room = 3 - keep.length - added.length;
          if (files.length > room) App.toast('Up to 3 photos — added the first ' + Math.max(room, 0), true);
          Promise.all(files.slice(0, Math.max(room, 0)).map(function (f) { return shrinkFile(f, 1080); })).then(function (urls) { added = added.concat(urls); drawPhotos(); }, App.fail);
          this.value = '';
        };
        var ac = App.$('[data-allst]', m);
        var sync = function () { App.$$('[data-st]', m).forEach(function (c) { c.disabled = !!(ac && ac.checked); }); };
        if (ac) { ac.onchange = sync; sync(); }
        App.$('#af', m).onsubmit = function (e) {
          e.preventDefault();
          var f = App.form(e.target);
          var payload = { id: a.id, title: f.title, body: f.body, until: f.until, notifyAgain: !!f.notifyAgain,
            tags: App.$$('[data-tag]', m).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.tag; }),
            allStores: !!(ac && ac.checked), stores: App.$$('[data-st]', m).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.st; }),
            keepPhotos: keep, images: added };
          App.busy(App.$('#as', m), function () { return App.api('ann.save', payload).then(function () { mm.close(); App.toast(isNew ? 'Announcement posted' : 'Saved'); renderAnnouncements(box, tag); }); });
        };
      });
  }

  App.page({
    id: 'notifications', title: 'Alerts', icon: '🔔', group: 'Account', noTile: true,
    render: function (el, params) {
      el.innerHTML = '<div id="annBox"></div><div id="notifBox">' + App.spinner() + '</div>';
      renderAnnouncements(App.$('#annBox', el), params.tag || '');
      var nb = App.$('#notifBox', el);
      return App.api('notif.list').then(function (d) {
        var html = '';
        if (d.reminders && d.reminders.length) {
          html += '<h2 style="margin-top:0">Upcoming shifts</h2>' + d.reminders.map(function (s) {
            return '<div class="shift"><div class="t">' + esc(App.fmtDay(s.date)) + '</div><div class="grow">' + esc(App.fmtTime(s.start) + ' – ' + App.fmtTime(s.end)) + (s.position ? ' · ' + esc(s.position) : '') + '</div></div>';
          }).join('');
        }
        html += '<div class="row" style="margin:18px 0 10px"><h2 class="grow" style="margin:0">Notifications</h2>' + (d.unread ? '<button class="btn sm" id="mr">Mark all read</button>' : '') + '</div>';
        html += d.items.length ? '<div class="card list">' + d.items.map(function (n) {
          return '<div class="item' + (n.read ? '' : '') + '"><div' + (n.read ? '' : ' style="font-weight:600"') + '>' + (n.read ? '' : '<span class="dot in" style="width:8px;height:8px;box-shadow:none"></span>') + esc(n.text) + '</div><div class="small muted">' + esc(App.fmtDT(n.created)) + '</div></div>';
        }).join('') + '</div>' : '<div class="card empty">No notifications yet.</div>';
        nb.innerHTML = html;
        var mr = App.$('#mr', el);
        if (mr) mr.onclick = function () { App.busy(mr, function () { return App.api('notif.read').then(function () { App.state.unread = 0; App.render(); }); }); };
        App.state.unread = d.unread;
      });
    }
  });

  App.page({
    id: 'account', title: 'My Account', icon: '👤', group: 'Account',
    render: function (el) {
      var u = App.state.user, cfg = App.state.config || {};
      var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      el.innerHTML = '<div class="card"><h3>' + esc(u.name) + '</h3><div class="muted small">' + esc(u.role) + (cfg.version ? ' · app v' + esc(cfg.version) : '') + '</div></div>' +
        '<h2>Add to home screen</h2><div class="card small">' +
        (ios ? 'In Safari tap the <b>Share</b> button, then <b>Add to Home Screen</b>.' : 'In Chrome tap the <b>⋮</b> menu, then <b>Add to Home screen</b> or <b>Install app</b>.') +
        ' Haze then opens full-screen like a normal app.' + '<div id="inst"></div></div>' +
        '<h2>Change password</h2><form class="card" id="pf"><label class="f">Current password<input type="password" name="old" required autocomplete="current-password"></label>' +
        '<label class="f">New password<input type="password" name="password" required minlength="4" autocomplete="new-password"></label><button class="btn primary" id="pb">Save password</button></form>' +
        '<h2>Session</h2><button class="btn bad block" id="lo">Log out</button>';
      if (window._installEvt) {
        App.$('#inst', el).innerHTML = '<button class="btn primary sm" style="margin-top:10px">Install now</button>';
        App.$('#inst button', el).onclick = function () { window._installEvt.prompt(); };
      }
      App.$('#pf', el).onsubmit = function (e) {
        e.preventDefault();
        App.busy(App.$('#pb', el), function () { return App.api('account.password', App.form(e.target)).then(function () { e.target.reset(); App.toast('Password changed'); }); });
      };
      App.$('#lo', el).onclick = function () { App.logout(); };
    }
  });
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); window._installEvt = e; });

  App.page({
    id: 'users', title: 'Users & PINs', icon: '👥', group: 'Admin', role: 'manager',
    render: function (el) {
      el.innerHTML = App.spinner();
      return App.api('users.list').then(function (users) {
        var sc = App.store();
        if (sc) users = users.filter(function (x) { return !x.stores || x.stores.indexOf(sc) >= 0; });
        el.innerHTML = '<div class="row" style="margin-bottom:12px"><div class="grow muted small">' + users.length + ' accounts' + (sc ? ' at ' + esc(sc) : '') + '. PINs are for the shared clock-in tablet.</div><button class="btn primary sm" id="add">+ Add person</button></div>' +
          '<div class="card list">' + users.map(function (u) {
            return '<div class="item row clickable" data-id="' + esc(u.id) + '" style="cursor:pointer"><div class="grow"><b>' + esc(u.name) + '</b><div class="small muted">' + esc(u.role) + (u.phone ? ' · ' + esc(u.phone) : '') + (App.multi() ? ' · 📍 ' + esc(u.stores ? u.stores.join(', ') : 'All stores') : '') + '</div></div>' +
              (u.hasDevice ? '<span class="chip gray">📱</span> ' : '') + (u.showHours ? '<span class="chip ok">Hours</span> ' : '') + (u.hasPin ? '<span class="chip">PIN</span>' : '<span class="chip gray">no PIN</span>') + (u.active ? '' : '<span class="chip bad">off</span>') + '</div>';
          }).join('') + '</div>';
        App.$('#add', el).onclick = function () { editUser(null); };
        App.on(el, '[data-id]', 'click', function (e, n) { editUser(users.filter(function (x) { return x.id === n.dataset.id; })[0]); });
      });
      function editUser(u) {
        u = u || { role: 'staff', active: true, stores: App.store() ? [App.store()] : null };
        var cfg = App.state.config, allS = cfg.stores || [], canAll = cfg.allStores !== false;
        var storesHTML = '<div class="f" style="font-size:.85rem;font-weight:600;color:var(--muted);margin-bottom:12px">Stores this person works at' +
          (App.multi() ? '' : '<div class="hint">Only used when multi-store mode is on (Settings → multistore.enabled).</div>') +
          (canAll ? '<label class="check" style="margin:8px 0 4px"><input type="checkbox" data-allst' + (!u.stores ? ' checked' : '') + '> All stores (owner / area manager)</label>' : '') +
          allS.map(function (s) {
            var mine = canAll || App.myStores().indexOf(s) >= 0;
            return mine ? '<label class="check" style="margin:4px 0"><input type="checkbox" data-st="' + esc(s) + '"' + (u.stores && u.stores.indexOf(s) >= 0 ? ' checked' : '') + '> ' + esc(s) + '</label>' : '';
          }).join('') + '</div>';
        App.modal(u.id ? 'Edit ' + u.name : 'Add person',
          '<form id="uf"><label class="f">Name (used to log in)<input name="name" value="' + esc(u.name || '') + '" required></label>' +
          '<div class="grid2"><label class="f">Role<select name="role">' + ['staff', 'supervisor', 'manager'].map(function (r) { return '<option' + (u.role === r ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select></label>' +
          '<label class="f">Phone<input name="phone" type="tel" value="' + esc(u.phone || '') + '"></label></div>' +
          '<label class="f">' + (u.id ? 'New password (leave blank to keep)' : 'Password') + '<input name="password" type="text" autocomplete="off" ' + (u.id ? '' : 'required') + '></label>' +
          '<label class="f">' + (u.hasPin ? 'New clock-in PIN (leave blank to keep)' : 'Clock-in PIN (4–6 digits)') + '<input name="pin" inputmode="numeric" pattern="\\d{4,6}" autocomplete="off"></label>' +
          (u.hasPin ? '<label class="check"><input type="checkbox" name="clearPin"> Remove PIN</label>' : '') +
          (u.id ? '<div class="card tight small" style="margin-bottom:12px;background:var(--bg)"><b>Registered phone:</b> ' + (u.hasDevice ? esc(u.deviceInfo || 'yes') + (u.deviceSince ? ' · since ' + esc(App.fmtDT(u.deviceSince)) : '') +
            '<label class="check" style="margin:8px 0 0"><input type="checkbox" name="resetDevice"> Reset phone (they can register a new one at their next punch)</label>' : '<span class="muted">none yet — set at their first phone punch</span>') + '</div>' : '') +
          storesHTML + '<label class="check"><input type="checkbox" name="showHours"' + (u.showHours ? ' checked' : '') + '> Can see <b>My Hours</b> (their own hours worked), even when it is switched off for everyone</label>' +
          '<label class="check"><input type="checkbox" name="active"' + (u.active ? ' checked' : '') + '> Account active</label>' +
          '<button class="btn primary block" id="us">Save</button></form>',
          function (m, mm) {
            var ac = App.$('[data-allst]', m);
            var sync = function () { App.$$('[data-st]', m).forEach(function (c) { c.disabled = !!(ac && ac.checked); }); };
            if (ac) { ac.onchange = sync; sync(); }
            App.$('#uf', m).onsubmit = function (e) {
              e.preventDefault();
              var f = App.form(e.target); f.id = u.id;
              var all = App.$('[data-allst]', m);
              if (all && all.checked) f.stores = 'ALL';
              else f.stores = App.$$('[data-st]', m).filter(function (c) { return c.checked; }).map(function (c) { return c.dataset.st; });
              if (f.stores !== 'ALL' && !f.stores.length && !canAll) return App.toast('Choose at least one store', true);
              if (f.stores !== 'ALL' && !f.stores.length) f.stores = 'ALL';
              App.busy(App.$('#us', m), function () { return App.api('users.save', f).then(function () { mm.close(); App.toast('Saved'); App.render(); }); });
            };
          });
      }
    }
  });

  App.page({
    id: 'stores', title: 'Stores', icon: '🏬', group: 'Admin', role: 'manager', sub: 'Hours, phone, email',
    render: function (el) {
      el.innerHTML = App.spinner();
      return App.api('stores.list', { store: '' }).then(function (list) {
        var cfg = App.state.config, owner = cfg.allStores !== false;
        var mine = App.multi() && !owner ? list.filter(function (x) { return App.myStores().indexOf(x.name) >= 0; }) : list;
        el.innerHTML = '<div class="row" style="margin-bottom:12px"><div class="grow muted small">' + mine.length + ' store' + (mine.length === 1 ? '' : 's') + (App.multi() ? '' : ' · multi-store mode is off (Settings)') + '</div>' +
          (owner ? '<button class="btn primary sm" id="add">+ Add store</button>' : '') + '</div>' +
          mine.map(function (x, i) {
            var h = App.storeHours(x.name);
            return '<div class="card" data-i="' + i + '" style="cursor:pointer"><div class="row"><h3 class="grow">' + esc(x.name) + '</h3>' + (x.active ? '' : '<span class="chip gray">off</span>') + '<span class="chip' + (x.open24 ? ' ok' : '') + '">' + esc(x.open24 ? '24 hours' : h.label) + '</span></div>' +
              '<div class="small muted" style="margin-top:6px">' + [x.phone && '📞 ' + esc(x.phone), x.email && '✉️ ' + esc(x.email), x.address && '📍 ' + esc(x.address), x.whatsapp && '💬 WhatsApp ' + esc(x.whatsapp), (x.lat !== '' && x.lng !== '' ? '🛰️ GPS lock: within ' + esc(x.radius) + ' m' : '🛰️ No GPS location set (phones not checked)')].filter(Boolean).join('<br>') + ((x.open24 || x.open) ? '' : '<br><i>Hours not set — using default shop hours</i>') + '</div></div>';
          }).join('');
        var add = App.$('#add', el);
        if (add) add.onclick = function () { edit(null); };
        App.on(el, '[data-i]', 'click', function (e, n) { edit(mine[+n.dataset.i]); });
      });
      function edit(x) {
        var isNew = !x; x = x || { active: true, open24: false, open: '09:00', close: '21:00' };
        App.modal(isNew ? 'Add store' : x.name,
          '<form id="sf"><label class="f">Store name<input name="name" value="' + esc(x.name || '') + '" ' + (isNew ? 'required' : 'readonly') + '>' + (isNew ? '<div class="hint">Cannot be changed later.</div>' : '') + '</label>' +
          '<div class="f" style="font-size:.85rem;font-weight:600;color:var(--muted)">Opening hours</div>' +
          '<div class="seg" id="hp" style="margin:6px 0 12px">' + [['24', '24 hours'], ['16', '16 hours'], ['10', '10 hours'], ['c', 'Custom']].map(function (b) { return '<button type="button" data-h="' + b[0] + '">' + b[1] + '</button>'; }).join('') + '</div>' +
          '<label class="check"><input type="checkbox" name="open24"' + (x.open24 ? ' checked' : '') + '> Open 24 hours</label>' +
          '<div class="grid2" id="oc"><label class="f">Opens<input type="time" name="open" value="' + esc(x.open || '09:00') + '"></label><label class="f">Closes<input type="time" name="close" value="' + esc(x.close || '21:00') + '"><div class="hint">After midnight is fine (e.g. 02:00).</div></label></div>' +
          '<label class="f">Phone<input name="phone" type="tel" value="' + esc(x.phone || '') + '"></label>' +
          '<label class="f">Email<input name="email" type="email" value="' + esc(x.email || '') + '"></label>' +
          '<label class="f">Address<input name="address" value="' + esc(x.address || '') + '"></label>' +
          '<label class="f">WhatsApp for transfer codes<input name="whatsapp" inputmode="tel" placeholder="e.g. 16045551234" value="' + esc(x.whatsapp || '') + '"><div class="hint">Transfers sent TO this store go to this number. Blank = the main whatsapp.number.</div></label>' +
          '<div class="card tight" style="margin:4px 0 14px;background:var(--bg)"><b>Store location (GPS lock)</b><div class="hint" style="margin-bottom:8px">Phones can only punch in and out within the allowed distance of this spot. Stand inside the store and tap the button, or paste numbers from Google Maps (right-click → the numbers at the top).</div>' +
          '<button type="button" class="btn sm" id="here">📍 Use my current location</button> <span class="small muted" id="herest"></span>' +
          '<div class="grid2" style="margin-top:10px"><label class="f">Latitude<input name="lat" inputmode="decimal" placeholder="e.g. 49.0504" value="' + esc(x.lat === '' || x.lat == null ? '' : x.lat) + '"></label>' +
          '<label class="f">Longitude<input name="lng" inputmode="decimal" placeholder="e.g. -122.3045" value="' + esc(x.lng === '' || x.lng == null ? '' : x.lng) + '"></label></div>' +
          '<label class="f">Allowed distance (metres)<input name="radius" type="number" min="30" max="5000" step="10" placeholder="150" value="' + esc(x.lat !== '' && x.lat != null && x.radius ? x.radius : '') + '"><div class="hint">150 m works for most shops. Use more for a large mall or if GPS is weak inside.</div></label>' +
          '<div class="small" id="maplink"></div><div class="hint">Leave latitude and longitude empty to turn the GPS lock off for this store.</div></div>' +
          '<label class="check"><input type="checkbox" name="active"' + (x.active ? ' checked' : '') + '> Store active</label>' +
          '<button class="btn primary block" id="ss">Save store</button></form>',
          function (m, mm) {
            var la = App.$('[name=lat]', m), lo = App.$('[name=lng]', m), ml = App.$('#maplink', m);
            var showMap = function () { ml.innerHTML = la.value && lo.value ? '<a href="https://www.google.com/maps?q=' + encodeURIComponent(la.value + ',' + lo.value) + '" target="_blank" rel="noopener">Check this spot on Google Maps ↗</a>' : ''; };
            la.oninput = lo.oninput = showMap; showMap();
            App.$('#here', m).onclick = function () {
              var st = App.$('#herest', m); st.textContent = 'Finding location…';
              App.getPosition().then(function (pos) {
                la.value = pos.lat.toFixed(6); lo.value = pos.lng.toFixed(6); showMap();
                st.textContent = 'Got it (accurate to about ' + pos.accuracy + ' m).' + (pos.accuracy > 100 ? ' Try again near a window for a better fix.' : '');
              }, function (e) { st.textContent = ''; App.toast(e.message, true); });
            };
            var o24 = App.$('[name=open24]', m), oc = App.$('#oc', m);
            var sync = function () { oc.classList.toggle('hide', o24.checked); };
            o24.onchange = sync; sync();
            App.on(m, '[data-h]', 'click', function (e, b) {
              var h = b.dataset.h, op = App.$('[name=open]', m);
              if (h === '24') { o24.checked = true; }
              else if (h !== 'c') {
                o24.checked = false;
                var st = op.value || '08:00', mins = (+st.slice(0, 2) * 60 + +st.slice(3, 5) + (+h) * 60) % 1440;
                App.$('[name=close]', m).value = (mins / 60 < 10 ? '0' : '') + Math.floor(mins / 60) + ':' + (mins % 60 < 10 ? '0' : '') + mins % 60;
              } else o24.checked = false;
              sync();
            });
            App.$('#sf', m).onsubmit = function (e) {
              e.preventDefault();
              var f = App.form(e.target); f.original = isNew ? '' : x.name;
              App.busy(App.$('#ss', m), function () { return App.api('stores.save', f).then(function () { mm.close(); App.toast('Store saved'); return App.refreshMe().then(App.render); }); });
            };
          });
      }
    }
  });

  App.page({
    id: 'settings', title: 'Settings', icon: '⚙️', group: 'Admin', role: 'manager', sub: 'Modules & rules',
    render: function (el) {
      el.innerHTML = App.spinner();
      return App.api('settings.get').then(function (rows) {
        var groups = {};
        rows.forEach(function (r) { var g = r.key.split('.')[0]; (groups[g] = groups[g] || []).push(r); });
        var names = { site: 'Site', module: 'Modules (turn systems on/off)', multistore: 'Multi-store', transfer: 'Transfers', sales: 'Daily sales', staff: 'Optional staff pages (switches)', feature: 'Hidden pages (switches)', archive: 'Archive (nightly)', whatsapp: 'WhatsApp', shop: 'Shop hours', schedule: 'Schedule', attendance: 'Attendance rules', supervisor: 'Supervisor permissions', clock: 'Clock-in (GPS, phone lock, photo)', kiosk: 'Shared tablet (kiosk)', session: 'Login' };
        var html = '<p class="muted small" style="margin-top:0">These are the rows of the <b>Settings</b> tab in the spreadsheet. You can edit them here or in the sheet.</p><form id="sf">';
        Object.keys(groups).forEach(function (g) {
          html += '<h2>' + esc(names[g] || g) + '</h2><div class="card">' + groups[g].map(function (r) {
            var bool = /^(true|false)$/i.test(r.value);
            return bool ? '<label class="check"><input type="checkbox" data-key="' + esc(r.key) + '"' + (/^true$/i.test(r.value) ? ' checked' : '') + '><span><b>' + esc(r.key) + '</b><div class="hint">' + esc(r.description) + '</div></span></label>'
              : '<label class="f">' + esc(r.key) + '<input data-key="' + esc(r.key) + '" value="' + esc(r.value) + '"><div class="hint">' + esc(r.description) + '</div></label>';
          }).join('') + '</div>';
        });
        html += '<div style="position:sticky;bottom:calc(70px + var(--safe-bottom));margin-top:14px"><button class="btn primary block big" id="ss">Save settings</button></div></form>' +
          '<h2>Stores</h2><div class="card small">The store list comes from the <b>Stores</b> tab in the spreadsheet: add a row to add a store, or set active to FALSE to hide one.</div>' +
          '<h2>This device</h2><div class="card small">To use this tablet as the shared clock-in screen, set <b>kiosk.key</b> above, save, then open <a href="#/kiosk">Kiosk mode</a> and enter the same key.</div>';
        el.innerHTML = html;
        App.$('#sf', el).onsubmit = function (e) {
          e.preventDefault();
          var vals = {};
          App.$$('[data-key]', el).forEach(function (i) { vals[i.dataset.key] = i.type === 'checkbox' ? (i.checked ? 'TRUE' : 'FALSE') : i.value; });
          App.busy(App.$('#ss', el), function () { return App.api('settings.save', { values: vals }).then(function (d) { App.state.config = d.config; App.LS.set('config', d.config); App.toast(d.changed.length ? 'Saved ' + d.changed.length + ' change(s)' : 'No changes'); }); });
        };
      });
    }
  });

  /* ---------------- shared tablet (kiosk) ---------------- */
  function renderKiosk(root) {
    var key = LS.get('kioskKey', '');
    if (!key) {
      root.innerHTML = '<div class="login"><div class="card"><h1 style="font-size:1.3rem">Set up clock-in tablet</h1><p class="muted small">Enter the <b>kiosk.key</b> from the Settings tab. Only a manager should do this.</p>' +
        '<form id="kf"><label class="f">Kiosk key<input name="key" required autocomplete="off"></label><div id="kst"></div><button class="btn primary block" id="kb">Start kiosk</button></form>' +
        '<p class="small" style="text-align:center"><a href="#/">Back to login</a></p></div></div>';
      App.$('#kf').onsubmit = function (e) {
        e.preventDefault();
        var f = App.form(e.target), k = f.key;
        App.busy(App.$('#kb'), function () {
          return App.api('kiosk.check', { key: k }, null).then(function (d) {
            if (d.multistore && !f.store) {
              App.$('#kst').innerHTML = '<label class="f">Which store is this tablet in?<select name="store" required><option value="">Choose…</option>' + d.stores.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('') + '</select></label>';
              App.toast('Now choose the store for this tablet');
              return;
            }
            LS.set('kioskKey', k); LS.set('kioskName', d.siteName + (f.store ? ' · ' + f.store : '')); LS.set('kioskTz', d.timezone); LS.set('kioskStore', f.store || '');
            App.render();
          });
        });
      };
      return;
    }
    var pin = '', timer;
    function idle() {
      clearTimeout(timer); pin = '';
      root.innerHTML = '<div class="kiosk"><div class="muted" style="color:#cfc7e6">' + esc(LS.get('kioskName', 'Haze')) + ' · Clock-in</div><div class="now" id="kn"></div><div style="color:#cfc7e6" id="kd"></div>' +
        '<div class="pinshow" id="pv">&nbsp;</div><div class="pad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, '→'].map(function (k) { return '<button data-k="' + k + '">' + k + '</button>'; }).join('') + '</div>' +
        '<div class="small" style="opacity:.7">Enter your PIN</div><a href="#/" id="kx" style="color:#cfc7e6;font-size:.8rem;margin-top:30px">Exit kiosk</a></div>';
      tick();
      App.on(root, '[data-k]', 'click', function (e, b) {
        var k = b.dataset.k;
        if (k === 'C') pin = ''; else if (k === '→') return lookup(); else if (pin.length < 6) pin += k;
        App.$('#pv').innerHTML = pin ? pin.replace(/./g, '•') : '&nbsp;';
      });
      App.$('#kx').onclick = function (e) { e.preventDefault(); App.ask('Exit kiosk mode?', 'This tablet will need the kiosk key again.', { ok: 'Exit' }).then(function (v) { if (v !== null) { LS.del('kioskKey'); App.go('#/'); } }); };
    }
    function tick() { var n = App.$('#kn'); if (!n) return; var now = App.nowLocal(); n.textContent = App.fmtTime(now); App.$('#kd').textContent = App.fmtDay(now.slice(0, 10), true); }
    App.every(10000, tick);
    function lookup() {
      if (pin.length < 4) return App.toast('Enter your 4–6 digit PIN', true);
      App.api('kiosk.lookup', { key: key, pin: pin }, null).then(function (d) { showActions(d); }, function (e) { if (e.code === 'kiosk') { LS.del('kioskKey'); } App.fail(e); idle(); });
    }
    function showActions(d) {
      var st = d.status, acts = st.state === 'out' ? [['in', 'Punch in', 'ok']] : [['out', 'Punch out', 'bad']];
      root.innerHTML = '<div class="kiosk"><h1 style="font-size:2rem">Hi ' + esc(d.name) + '</h1><p style="color:#cfc7e6">' +
        (st.state === 'out' ? 'You are clocked out.' : 'Clocked in since ' + App.fmtTime(st.inAt || st.since)) +
        (st.currentShift ? '<br>Shift: ' + App.fmtTime(st.currentShift.start) + ' – ' + App.fmtTime(st.currentShift.end) : st.nextShift ? '<br>Next shift: ' + App.fmtDay(st.nextShift.date) + ' ' + App.fmtTime(st.nextShift.start) : '') +
        '</p><div class="stack" style="margin:20px 0">' + acts.map(function (a) { return '<button class="btn big ' + a[2] + '" data-t="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div><button class="btn ghost" style="color:#fff" id="kc">Cancel</button></div>';
      App.on(root, '[data-t]', 'click', function (e, b) {
        App.busy(b, function () {
          var photo = d.photoWanted ? App.takePhoto('Photo for ' + d.name) : Promise.resolve(null);
          return photo.then(function (img) { return App.api('kiosk.punch', { key: key, pin: pin, type: b.dataset.t, store: LS.get('kioskStore', '') }, null).then(function (r) {
            if (img && r.status && r.status.punchId) {
              var up = function (n) { App.api('kiosk.photo', { key: key, pin: pin, punchId: r.status.punchId, image: img }, null).catch(function () { if (n < 3) setTimeout(function () { up(n + 1); }, 4000); }); };
              up(0);
            }
            return r; }); }).then(function (r) {
            root.innerHTML = '<div class="kiosk"><div style="font-size:4rem">✓</div><h1>' + esc(App.PUNCH[b.dataset.t]) + '</h1><p style="color:#cfc7e6">' + esc(r.name) + ' · ' + App.fmtTime(App.nowLocal()) + '</p></div>';
            timer = setTimeout(idle, 2500);
          });
        });
      });
      App.$('#kc').onclick = idle;
      timer = setTimeout(idle, 30000);
    }
    idle();
  }
})();

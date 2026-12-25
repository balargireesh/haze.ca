/**
 * MODULE: Schedule & attendance
 * Turn on/off with "module.schedule" in the Settings tab.
 * Staff: time clock (with GPS lock and missed-punch requests) and time off.
 * Optional staff pages, each with a switch in Settings: My Schedule, My Hours (also per person), Shift Requests, My Availability.
 * Supervisor: team schedule, approvals, attendance review, team board.
 * Manager: everything above plus schedule management, corrections and reports.
 */
(function () {
  'use strict';
  var A = window.App, esc = A.esc, MOD = 'schedule';
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var EXC = { late: 'warn', early: 'warn', absent: 'bad', missed: 'bad', notin: 'warn', 'break': 'warn', nobreak: 'warn', unscheduled: 'gray', extra: 'gray' };
  var STATUS_CHIP = { pending: 'warn', recommended: '', approved: 'ok', rejected: 'bad' };

  function shiftTime(s) { return A.fmtTime(s.start) + ' – ' + A.fmtTime(s.end); }
  function excChips(list) { return list && list.length ? '<div class="chips">' + list.map(function (x) { return '<span class="chip ' + (EXC[x.type] || '') + '">' + esc(x.text) + '</span>'; }).join('') + '</div>' : ''; }
  function shiftCard(s, opts) {
    opts = opts || {};
    var cls = 'shift' + (s.status === 'draft' ? ' draft' : '') + (!s.userId ? ' open' : '') + (opts.click ? ' clickable' : '');
    return '<div class="' + cls + '"' + (opts.attr || '') + '><div class="grow"><div class="t">' + shiftTime(s) + ' <span class="small muted" style="font-weight:400">' + A.hrs(s.minutes) + '</span></div>' +
      '<div class="small muted">' + (opts.showName ? (s.userId ? esc(s.userName) : '<b style="color:var(--ok)">Open shift</b>') + (s.position ? ' · ' : '') : '') + esc(s.position || '') + '</div>' +
      (s.notes ? '<div class="small">📝 ' + esc(s.notes) + '</div>' : '') + (A.multi() && s.store && !opts.noStore ? '<div class="chips" style="margin-top:4px">' + A.storeLabel(s.store) + '</div>' : '') + (opts.extra || '') + '</div>' +
      (s.status === 'draft' ? '<span class="chip warn">Draft</span>' : s.status === 'cancelled' ? '<span class="chip gray">Cancelled</span>' : '') + (opts.right || '') + '</div>';
  }
  function reqStatus(r) { return '<span class="chip ' + (STATUS_CHIP[r.status] || '') + '">' + esc(r.status) + '</span>'; }
  function reqSummary(r) {
    var d = r.data || {}, s = r.shift, t = r.targetShift;
    switch (r.type) {
      case 'missed_punch': return esc(A.PUNCH[d.type] || d.type) + ' on ' + esc(A.fmtDay(d.date)) + ' at ' + esc(A.fmtTime(d.time));
      case 'correction': return esc(A.PUNCH[d.type] || d.type) + ' ' + esc(A.fmtDT(d.oldTime)) + ' → ' + esc(A.fmtTime(d.time));
      case 'swap': return (s ? esc(A.fmtDay(s.date)) + ' ' + shiftTime(s) : 'shift') + ' with ' + esc(r.targetName) + (t ? ' (for their ' + esc(A.fmtDay(t.date)) + ' ' + shiftTime(t) + ')' : '');
      case 'offer': return (s ? esc(A.fmtDay(s.date)) + ' ' + shiftTime(s) : 'shift') + ' → ' + (r.targetName ? esc(r.targetName) : 'anyone (open shift)');
      case 'open_shift': return s ? esc(A.fmtDay(s.date)) + ' ' + shiftTime(s) + (s.position ? ' · ' + esc(s.position) : '') : 'open shift';
      case 'time_off': return esc(A.fmtDay(d.from)) + (d.to !== d.from ? ' – ' + esc(A.fmtDay(d.to)) : '');
      case 'availability': return (d.kind === 'temporary' ? 'Temporary ' + esc(A.fmtDay(d.from)) + ' – ' + esc(A.fmtDay(d.to)) + ': ' : 'Preferred: ') + DAYS.map(function (k) { var v = (d.weekly || {})[k] || 'any'; return k + ' ' + (v === 'any' ? 'any' : v === 'off' ? 'off' : v); }).join(', ');
      case 'flag': return 'About ' + esc(r.targetName) + ' on ' + esc(A.fmtDay(d.date));
    }
    return '';
  }
  function reqCard(r, actions) {
    var d = r.data || {};
    return '<div class="item"><div class="row"><div class="grow"><b>' + esc(r.typeLabel) + '</b>' + (actions !== undefined ? ' · ' + esc(r.userName) : '') + '</div>' + reqStatus(r) + '</div>' +
      '<div class="small">' + reqSummary(r) + '</div>' + (A.multi() && r.store ? '<div class="chips" style="margin:2px 0">' + A.storeLabel(r.store) + '</div>' : '') + (d.reason || d.note ? '<div class="small muted">“' + esc(d.reason || d.note) + '”</div>' : '') +
      (r.reviewNote ? '<div class="small" style="margin-top:4px">💬 ' + esc(r.reviewNote) + '</div>' : '') +
      '<div class="small muted">Sent ' + esc(A.fmtDT(r.created)) + (r.reviewedAt ? ' · reviewed by ' + esc(r.reviewedBy) : '') + '</div>' + (actions || '') + '</div>';
  }
  function weekOf(today) { return A.weekStart(today || A.today()); }


  /* ================= Time clock ================= */
  function clockHTML(st, compact) {
    var label = st.state === 'out' ? 'Clocked out' : 'Clocked in';
    var acts = st.state === 'out' ? [['in', 'Punch in', 'ok']] : [['out', 'Punch out', 'bad']];
    var shift = st.currentShift ? 'Shift now: ' + shiftTime(st.currentShift) + (st.currentShift.position ? ' · ' + esc(st.currentShift.position) : '')
      : st.nextShift ? 'Next shift: ' + esc(A.fmtDay(st.nextShift.date)) + ', ' + shiftTime(st.nextShift) : 'No upcoming shifts';
    return '<div class="card clock"><div><span class="dot ' + st.state + '"></span><span class="state" style="font-size:1rem">' + label + '</span></div>' +
      (st.since && st.state !== 'out' ? '<div class="timer" data-since="' + esc(st.since) + '">–</div><div class="small muted">since ' + A.fmtTime(st.since) + '</div>' : '<div class="timer">' + A.fmtTime(A.nowLocal()) + '</div>') +
      '<div class="small" style="margin:8px 0 14px">' + shift + '</div>' +
      (A.multi() && st.state !== 'out' && st.store ? '<div style="margin:-6px 0 12px">' + A.storeLabel(st.store) + '</div>' : '') +
      (A.multi() && st.state === 'out' && st.mobileAllowed !== false && A.myStores().length > 1 ? '<label class="f" style="text-align:left">Store you are working at<select id="pstore">' +
        A.myStores().map(function (x) { var d = (st.currentShift && st.currentShift.store) || A.store(); return '<option' + (x === d ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></label>' : '') +
      (st.mobileAllowed === false ? '<div class="card tight small muted">Phone clock-in is off. Use the shop tablet.</div>' :
        '<div class="btns">' + acts.map(function (a) { return '<button class="btn big grow ' + a[2] + '" data-punch="' + a[0] + '">' + a[1] + '</button>'; }).join('') + '</div>') +
      (st.missed && st.missed.length ? '<div class="chips" style="justify-content:center;margin-top:10px"><span class="chip bad">Missed punch-out from ' + esc(A.fmtDT(st.missed[0])) + ' — send a correction in My Attendance</span></div>' : '') +
      (compact ? '' : '<div class="small muted" style="margin-top:12px">Hours worked today: <b>' + A.hrs(st.todayPaid) + '</b></div>') + '</div>';
  }
  function mountClock(el, compact) {
    function draw(st) {
      el.innerHTML = clockHTML(st, compact) + (compact ? '' : todayList(st));
      A.on(el, '[data-punch]', 'click', function (e, b) {
        var t = b.dataset.punch;
        var ps = A.$('#pstore', el);
        var go = function () { return A.busy(b, function () {
          var payload = { type: t, store: ps ? ps.value : A.store(), deviceId: A.deviceId(), deviceInfo: A.deviceInfo() }, photo = null;
          var pic = A.state.config.punchPhoto ? A.takePhoto(t === 'in' ? 'Selfie to punch in' : 'Selfie to punch out').then(function (img) { photo = img; }) : Promise.resolve();
          var loc = A.state.config.requireLocation ? A.getPosition().then(function (pos) { payload.lat = pos.lat; payload.lng = pos.lng; payload.accuracy = pos.accuracy; }, function (e) { payload.locError = e.message; }) : Promise.resolve();
          return pic.then(function () { return loc; }).then(function () { return A.api('clock.punch', payload); })
            .then(function (ns) { if (photo && ns.punchId) A.queuePhoto(ns.punchId, photo); return ns; }).catch(function (e) { if (e.code === 'gps' && payload.locError) e.message = payload.locError; throw e; }).then(function (ns) { A.toast(A.PUNCH[t] + ' at ' + A.fmtTime(A.nowLocal())); draw(ns); }); }); };
        if (t === 'out') A.ask('Punch out?', 'This ends your shift.', { ok: 'Punch out', danger: true }).then(function (v) { if (v !== null) go(); });
        else go();
      });
      runTimer();
    }
    function runTimer() {
      var n = A.$('[data-since]', el); if (!n) return;
      var since = A.toMin(n.dataset.since);
      n.textContent = A.hrs(A.toMin(A.nowLocal()) - since);
    }
    A.every(30000, runTimer);
    el.innerHTML = A.spinner();
    return A.api('clock.status').then(draw);
  }
  function todayList(st) {
    var rows = [];
    (st.today || []).forEach(function (s) {
      if (s.in) rows.push(['Punch in', s.in]);
      if (s.out) rows.push(['Punch out', s.out]);
    });
    return '<h2>Today’s punches</h2>' + (rows.length ? '<div class="card list">' + rows.map(function (r) { return '<div class="item row"><div class="grow">' + r[0] + '</div><b>' + A.fmtTime(r[1]) + '</b></div>'; }).join('') + '</div>' : '<div class="card empty">No punches today.</div>');
  }

  A.module({
    id: MOD, title: 'Schedule & attendance',
    homeCard: function (el) { mountClock(el, true).catch(function (e) { el.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; }); }
  });

  A.page({
    id: 'clock', title: 'Time Clock', icon: '⏱️', group: 'Me', module: MOD,
    render: function (el) {
      el.innerHTML = '<div id="clk"></div>' + (A.feature('punchRequests') || A.feature('approvals') ? '<button class="btn block" style="margin-top:14px" id="corr">Report a missed or wrong punch</button>' : '<p class="small muted" style="text-align:center;margin-top:12px">Forgot to punch or wrong time? Tell your manager.</p>') + '<div id="myreq"></div>';
      if (A.$('#corr', el)) A.$('#corr', el).onclick = function (e) {
        var b = e.currentTarget;
        A.busy(b, function () {
          var to = A.today(), from = A.addDays(to, -13);
          return A.api('clock.recent', {}).then(function (punches) { correctionModal(punches, from); });
        });
      };
      A.api('req.list', { scope: 'mine' }).then(function (all) {
        var reqs = all.filter(function (r) { return r.type === 'missed_punch' || r.type === 'correction'; }).slice(0, 5);
        if (reqs.length) A.$('#myreq', el).innerHTML = '<h2>My punch corrections</h2><div class="card list">' + reqs.map(function (r) { return reqCard(r); }).join('') + '</div>';
      }).catch(function () {});
      return mountClock(A.$('#clk', el), false);
    }
  });

  function correctionModal(punches, from) {
    var opts = punches.filter(function (p) { return !p.voided; }).map(function (p) { return '<option value="' + esc(p.id) + '" data-date="' + esc(p.time.slice(0, 10)) + '">' + esc(A.PUNCH[p.type] + ' · ' + A.fmtDT(p.time)) + '</option>'; }).join('');
    A.modal('Attendance correction',
      '<div class="seg" id="mode" style="margin-bottom:14px"><button class="on" data-m="missed">I forgot to punch</button><button data-m="fix">A time is wrong</button></div>' +
      '<form id="cf"><div id="missed"><div class="grid2"><label class="f">Date<input type="date" name="date" value="' + esc(A.today()) + '" max="' + esc(A.today()) + '"></label>' +
      '<label class="f">Punch<select name="type">' + Object.keys(A.PUNCH_CHOICES).map(function (k) { return '<option value="' + k + '"' + (k === 'out' ? ' selected' : '') + '>' + A.PUNCH[k] + '</option>'; }).join('') + '</select></label></div></div>' +
      '<div id="fix" class="hide"><label class="f">Which punch (last 2 weeks)<select name="punchId">' + (opts || '<option value="">No punches this week</option>') + '</select></label></div>' +
      '<label class="f">Correct time<input type="time" name="time" required></label>' +
      '<label class="f">Reason<textarea name="reason" required placeholder="e.g. Forgot to punch out, left at 5 pm"></textarea></label>' +
      '<button class="btn primary block" id="cs">Send to manager</button></form>',
      function (m, mm) {
        var mode = 'missed';
        A.on(m, '#mode button', 'click', function (e, b) {
          mode = b.dataset.m; A.$$('#mode button', m).forEach(function (x) { x.classList.toggle('on', x === b); });
          A.$('#missed', m).classList.toggle('hide', mode !== 'missed'); A.$('#fix', m).classList.toggle('hide', mode !== 'fix');
        });
        A.$('#cf', m).onsubmit = function (e) {
          e.preventDefault();
          var f = A.form(e.target);
          var payload = mode === 'missed' ? { type: 'missed_punch', data: { date: f.date, type: f.type, time: f.time, reason: f.reason } }
            : { type: 'correction', data: { punchId: f.punchId, time: f.time, reason: f.reason } };
          A.busy(A.$('#cs', m), function () { return A.api('req.create', payload).then(function () { mm.close(); A.toast('Sent for approval'); A.render(); }); });
        };
      });
  }

  /* ================= My schedule ================= */
  A.page({
    id: 'my-schedule', title: 'My Schedule', icon: '📅', group: 'Me', module: MOD, visible: function () { return A.staffPage('mySchedule'); },
    render: function (el) {
      el.innerHTML = '<div id="wn"></div><div id="wb"></div>';
      var today = A.today();
      A.weekNav(A.$('#wn', el), weekOf(), function (from, to) {
        var body = A.$('#wb', el); body.innerHTML = A.spinner();
        A.api('sched.list', { from: from, to: to, mine: true }).then(function (d) {
          var me = A.state.user.id, mine = d.shifts.filter(function (s) { return s.userId === me; }), open = d.shifts.filter(function (s) { return !s.userId && s.status === 'published'; });
          var total = mine.reduce(function (t, s) { return t + s.minutes; }, 0);
          var html = '<div class="stats"><div class="stat"><b>' + mine.length + '</b><span>shifts</span></div><div class="stat"><b>' + A.hrs(total) + '</b><span>scheduled</span></div></div>';
          for (var i = 0; i < 7; i++) {
            var day = A.addDays(from, i), ss = mine.filter(function (s) { return s.date === day; });
            html += '<div class="day"><div class="day-h' + (day === today ? ' today' : '') + '"><span>' + esc(A.fmtDay(day, true)) + (day === today ? ' · Today' : '') + '</span></div>' +
              (ss.length ? ss.map(function (s) { return shiftCard(s); }).join('') : '<div class="small muted" style="padding:2px 4px 6px">Day off</div>') + '</div>';
          }
          if (open.length) html += '<h2>Open shifts you can request</h2>' + open.map(function (s) { return shiftCard(s, { extra: '<div class="small muted">' + esc(A.fmtDay(s.date)) + '</div>', right: '<button class="btn sm primary" data-open="' + esc(s.id) + '">Request</button>' }); }).join('');
          body.innerHTML = html;
          A.on(body, '[data-open]', 'click', function (e, b) { requestOpen(b.dataset.open, b); });
        }, function (e) { body.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; });
      });
    }
  });
  function requestOpen(id, b) {
    A.busy(b, function () { return A.api('req.create', { type: 'open_shift', shiftId: id }).then(function () { A.toast('Request sent to your manager'); b.textContent = 'Requested'; b.disabled = true; }); });
  }

  /* ================= My attendance ================= */
  A.page({
    id: 'my-attendance', title: 'My Hours', icon: '🧾', group: 'Me', module: MOD, sub: 'Hours worked & punches', visible: function () { return A.staffPage('myAttendance'); },
    render: function (el) {
      el.innerHTML = '<div id="wn"></div><div id="wb"></div>';
      A.weekNav(A.$('#wn', el), weekOf(), function (from, to) {
        var body = A.$('#wb', el); body.innerHTML = A.spinner();
        Promise.all([A.api('att.mine', { from: from, to: to }), A.api('req.list', { scope: 'mine' })]).then(function (res) {
          var d = res[0], reqs = res[1].filter(function (r) { return r.type === 'missed_punch' || r.type === 'correction'; }).slice(0, 10);
          var paid = 0, brk = 0, sched = 0, late = 0, exc = 0;
          d.days.forEach(function (x) { paid += x.paid; brk += x.breakMin; sched += x.scheduled; x.exceptions.forEach(function (e) { if (e.type === 'late') late++; if (e.type !== 'notin') exc++; }); });
          var html = '<div class="stats"><div class="stat"><b>' + A.hrs(paid) + '</b><span>hours worked</span></div><div class="stat"><b>' + A.hrs(sched) + '</b><span>scheduled</span></div><div class="stat"><b>' + late + '</b><span>late arrivals</span></div></div>' +
            '<button class="btn block" style="margin-top:12px" id="corr">Report a missed or wrong punch</button>';
          d.days.slice().reverse().forEach(function (x) {
            if (!x.shifts.length && !x.sessions.length) return;
            html += '<div class="day"><div class="day-h"><span>' + esc(A.fmtDay(x.date, true)) + '</span><span>' + A.hrs(x.paid) + '</span></div><div class="card tight">' +
              (x.shifts.length ? '<div class="small muted">Scheduled ' + x.shifts.map(shiftTime).join(', ') + '</div>' : '') +
              x.sessions.map(function (s) {
                return '<div style="margin-top:4px">' + (s.in ? A.fmtTime(s.in) : '?') + ' → ' + (s.out ? A.fmtTime(s.out) : s.open ? '<span class="chip ok">now</span>' : '?') +
                  (s.breaks.length ? ' <span class="small muted">· breaks ' + s.breaks.map(function (b) { return A.fmtTime(b.start) + '–' + (b.end ? A.fmtTime(b.end) : '?'); }).join(', ') + ' (' + A.hrs(s.breakMin) + ')</span>' : '') + '</div>';
              }).join('') + excChips(x.exceptions) + '</div></div>';
          });
          if (!d.days.some(function (x) { return x.shifts.length || x.sessions.length; })) html += '<div class="card empty" style="margin-top:12px">No shifts or punches this week.</div>';
          if (reqs.length) html += '<h2>My correction requests</h2><div class="card list">' + reqs.map(function (r) { return reqCard(r); }).join('') + '</div>';
          body.innerHTML = html;
          A.$('#corr', body).onclick = function () { correctionModal(d.punches, from); };
        }, function (e) { body.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; });
      });
    }
  });
  /* ================= Shift requests ================= */
  A.page({
    id: 'shift-requests', title: 'Shift Requests', icon: '🔄', group: 'Me', module: MOD, sub: 'Swap, offer, pick up', visible: function () { return A.staffPage('shiftRequests'); },
    render: function (el) {
      var today = A.today();
      el.innerHTML = A.spinner();
      return Promise.all([A.api('sched.list', { from: today, to: A.addDays(today, 34), mine: true }), A.api('req.list', { scope: 'mine' }), A.api('users.names', { store: '' })]).then(function (res) {
        var me = A.state.user.id, nowM = A.toMin(A.nowLocal());
        var future = res[0].shifts.filter(function (s) { return s.status === 'published' && A.toMin(s.date + ' ' + s.start) > nowM; });
        var mine = future.filter(function (s) { return s.userId === me; }), open = future.filter(function (s) { return !s.userId; });
        var reqs = res[1].filter(function (r) { return ['swap', 'offer', 'open_shift'].indexOf(r.type) >= 0; });
        var people = res[2].filter(function (u) { return u.id !== me; });
        var html = '<h2 style="margin-top:0">My upcoming shifts</h2>' + (mine.length ? mine.map(function (s) {
          return shiftCard(s, { extra: '<div class="small muted">' + esc(A.fmtDay(s.date, true)) + '</div>', right: '<div class="btns" style="flex-direction:column"><button class="btn sm" data-swap="' + s.id + '">Swap</button><button class="btn sm" data-offer="' + s.id + '">Offer</button></div>' });
        }).join('') : '<div class="card empty">No upcoming shifts.</div>');
        html += '<h2>Open shifts</h2>' + (open.length ? open.map(function (s) { return shiftCard(s, { extra: '<div class="small muted">' + esc(A.fmtDay(s.date, true)) + '</div>', right: '<button class="btn sm primary" data-open="' + s.id + '">Request</button>' }); }).join('') : '<div class="card empty">No open shifts right now.</div>');
        html += '<h2>My requests</h2>' + (reqs.length ? '<div class="card list">' + reqs.map(function (r) { return reqCard(r); }).join('') + '</div>' : '<div class="card empty">No shift requests yet.</div>');
        el.innerHTML = html;
        A.on(el, '[data-open]', 'click', function (e, b) { requestOpen(b.dataset.open, b); });
        A.on(el, '[data-swap]', 'click', function (e, b) { swapModal(mine.filter(function (s) { return s.id === b.dataset.swap; })[0], people, 'swap'); });
        A.on(el, '[data-offer]', 'click', function (e, b) { swapModal(mine.filter(function (s) { return s.id === b.dataset.offer; })[0], people, 'offer'); });
      });
    }
  });
  function swapModal(s, people, type) {
    if (A.multi() && s.store) people = people.filter(function (u) { return !u.stores || u.stores.indexOf(s.store) >= 0; });
    A.modal(type === 'swap' ? 'Swap shift' : 'Offer shift',
      '<div class="card tight small" style="margin-bottom:12px">' + esc(A.fmtDay(s.date, true)) + ' · ' + shiftTime(s) + '</div><form id="sf">' +
      '<label class="f">' + (type === 'swap' ? 'Swap with' : 'Give to') + '<select name="targetUserId"' + (type === 'swap' ? ' required' : '') + '>' + A.userOptions(people, '', type === 'swap' ? 'Choose a coworker' : 'Anyone (post as open shift)') + '</select></label>' +
      (type === 'swap' ? '<label class="f">Take one of their shifts in return (optional)<select name="targetShiftId"><option value="">No — just give my shift</option></select></label>' : '') +
      '<label class="f">Note<textarea name="note" placeholder="Optional"></textarea></label><p class="hint">A manager' + (A.state.config.perms.supervisorSwaps ? ' or supervisor' : '') + ' approves before anything changes.</p>' +
      '<button class="btn primary block" id="ss">Send request</button></form>',
      function (m, mm) {
        var sel = A.$('[name=targetShiftId]', m);
        if (sel) A.$('[name=targetUserId]', m).onchange = function () {
          sel.innerHTML = '<option value="">No — just give my shift</option>';
          if (!this.value) return;
          A.api('sched.userShifts', { userId: this.value }).then(function (list) {
            sel.innerHTML += list.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(A.fmtDay(x.date) + ' ' + A.fmtTime(x.start) + '–' + A.fmtTime(x.end)) + '</option>'; }).join('');
          });
        };
        A.$('#sf', m).onsubmit = function (e) {
          e.preventDefault();
          var f = A.form(e.target);
          A.busy(A.$('#ss', m), function () {
            return A.api('req.create', { type: type, shiftId: s.id, targetUserId: f.targetUserId, data: { targetShiftId: f.targetShiftId, note: f.note } })
              .then(function () { mm.close(); A.toast('Request sent'); A.render(); });
          });
        };
      });
  }

  /* ================= Availability (switch: staff.availability) ================= */
  A.page({
    id: 'availability', title: 'My Availability', icon: '🗓️', group: 'Me', module: MOD, visible: function () { return A.staffPage('availability'); },
    render: function (el) {
      el.innerHTML = A.spinner();
      return A.api('req.list', { scope: 'mine', type: 'availability' }).then(function (reqs) {
        el.innerHTML = '<form class="card" id="af"><div class="seg" id="ak" style="margin-bottom:12px"><button type="button" class="on" data-k="preferred">Usual weekly</button><button type="button" data-k="temporary">Temporary change</button></div>' +
          '<div id="tmp" class="grid2 hide"><label class="f">From<input type="date" name="from"></label><label class="f">To<input type="date" name="to"></label></div>' +
          DAYS.map(function (d) {
            return '<div class="row" style="margin-bottom:8px"><b style="width:42px">' + d + '</b><select class="input" data-day="' + d + '" style="margin:0;width:auto"><option value="any">Any time</option><option value="hours">These hours</option><option value="off">Not available</option></select>' +
              '<input type="time" class="input hide" data-from="' + d + '" style="margin:0;width:auto" value="09:00"><input type="time" class="input hide" data-to="' + d + '" style="margin:0;width:auto" value="17:00"></div>';
          }).join('') + '<label class="f">Note<input name="note" placeholder="Optional"></label><button class="btn primary" id="ab">Send availability</button></form>' +
          '<h2>My availability requests</h2>' + (reqs.length ? '<div class="card list">' + reqs.map(function (r) { return reqCard(r); }).join('') + '</div>' : '<div class="card empty">No requests yet.</div>');
        var kind = 'preferred';
        A.on(el, '#ak button', 'click', function (e, b) { kind = b.dataset.k; A.$$('#ak button', el).forEach(function (x) { x.classList.toggle('on', x === b); }); A.$('#tmp', el).classList.toggle('hide', kind !== 'temporary'); });
        A.on(el, '[data-day]', 'change', function (e, s) { var d = s.dataset.day, h = s.value !== 'hours'; A.$('[data-from=' + d + ']', el).classList.toggle('hide', h); A.$('[data-to=' + d + ']', el).classList.toggle('hide', h); });
        A.$('#af', el).onsubmit = function (e) {
          e.preventDefault();
          var weekly = {};
          DAYS.forEach(function (d) { var v = A.$('[data-day=' + d + ']', el).value; weekly[d] = v === 'hours' ? A.$('[data-from=' + d + ']', el).value + '-' + A.$('[data-to=' + d + ']', el).value : v; });
          var f = A.form(e.target);
          A.busy(A.$('#ab', el), function () { return A.api('req.create', { type: 'availability', data: { kind: kind, weekly: weekly, from: f.from, to: f.to, note: f.note } }).then(function () { A.toast('Availability sent'); A.render(); }); });
        };
      });
    }
  });

  /* ================= Time off ================= */
  A.page({
    id: 'time-off', title: 'Time Off', icon: '🌴', group: 'Me', module: MOD, visible: function () { return A.feature('timeOff'); },
    render: function (el) {
      el.innerHTML = A.spinner();
      return A.api('req.list', { scope: 'mine', type: 'time_off' }).then(function (reqs) {
        var t = A.today();
        el.innerHTML = '<h2 style="margin-top:0">Request time off</h2><form class="card" id="tf"><div class="grid2"><label class="f">From<input type="date" name="from" min="' + t + '" required></label><label class="f">To<input type="date" name="to" min="' + t + '" required></label></div>' +
          '<label class="f">Reason<input name="reason" placeholder="Optional"></label><button class="btn primary" id="tb">Request time off</button></form>' +
          '<h2>My time-off requests</h2>' + (reqs.length ? '<div class="card list">' + reqs.map(function (r) { return reqCard(r); }).join('') + '</div>' : '<div class="card empty">No requests yet.</div>');
        A.$('#tf', el).onsubmit = function (e) {
          e.preventDefault();
          A.busy(A.$('#tb', el), function () { return A.api('req.create', { type: 'time_off', data: A.form(e.target) }).then(function () { A.toast('Time-off request sent'); A.render(); }); });
        };
      });
    }
  });

  /* ================= Team board (announcements, instructions, handover, incidents) ================= */
  A.page({
    id: 'board', title: 'Team Board', icon: '📣', group: 'Team', module: MOD, sub: 'Announcements & notes',
    render: function (el) {
      el.innerHTML = A.spinner();
      return A.api('posts.list').then(function (posts) {
        var kinds = { announcement: '📣 Announcement', instruction: '📝 Shift instruction', handover: '🤝 Handover note', incident: '⚠️ Incident report' };
        el.innerHTML = (A.can('supervisor') ? '<form class="card" id="pf"><label class="f">Type<select name="kind">' + Object.keys(kinds).map(function (k) { return '<option value="' + k + '">' + kinds[k] + '</option>'; }).join('') + '</select></label>' +
          '<label class="f">Message<textarea name="text" required></textarea></label>' + (A.multi() ? '<p class="hint" style="margin:-4px 0 10px">Posting to: <b>' + esc(A.store() || 'All stores') + '</b> (change with the store switcher at the top)</p>' : '') + '<button class="btn primary" id="pb">Post</button><div class="hint">Announcements and instructions notify all staff. Incident reports notify managers.</div></form><h2>Recent</h2>' : '') +
          (posts.length ? '<div class="card list">' + posts.map(function (p) {
            return '<div class="item"><div class="small"><b>' + (kinds[p.kind] || esc(p.kindLabel)) + '</b> · ' + esc(p.by) + ' · <span class="muted">' + esc(A.fmtDT(p.created)) + '</span> ' + (A.multi() ? (p.store ? A.storeLabel(p.store) : '<span class="chip gray">All stores</span>') : '') + '</div><div style="white-space:pre-wrap;margin-top:4px">' + esc(p.text) + '</div></div>';
          }).join('') + '</div>' : '<div class="card empty">Nothing posted yet.</div>');
        var f = A.$('#pf', el);
        if (f) f.onsubmit = function (e) { e.preventDefault(); A.busy(A.$('#pb', el), function () { return A.api('posts.create', A.form(e.target)).then(function () { A.toast('Posted'); A.render(); }); }); };
      });
    }
  });

  /* ================= Schedule management / team schedule ================= */
  A.page({
    id: 'team-schedule', icon: '🗓️', group: 'Team', role: 'supervisor', module: MOD, visible: function () { return A.feature('scheduleManagement'); },
    get title() { return A.can('manager') ? 'Schedule Management' : 'Team Schedule'; },
    get sub() { return A.can('manager') ? 'Create & publish' : 'Coverage'; },
    render: function (el) {
      var canEdit = A.can('manager') || A.state.config.perms.supervisorAssign, mgr = A.can('manager');
      var filter = '';
      el.innerHTML = '<div id="wn"></div><div id="tb"></div><div id="wb"></div>';
      var nav = A.weekNav(A.$('#wn', el), A.LS.get('schedWeek', weekOf()), function (from, to) {
        A.LS.set('schedWeek', from);
        var body = A.$('#wb', el); body.innerHTML = A.spinner();
        A.api('sched.list', { from: from, to: to }).then(function (d) { draw(d, from, to); }, function (e) { body.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; });
      });
      function conflicts(s, d) {
        var out = [];
        if (!s.userId) return out;
        d.timeOff.forEach(function (t) { if (t.userId === s.userId && s.date >= t.from && s.date <= t.to) out.push('Approved time off'); });
        var av = d.availability[s.userId];
        if (av) {
          var k = DAYS[(A.dow(s.date) + 6) % 7], v = null;
          (av.temporary || []).forEach(function (t) { if (s.date >= t.from && s.date <= t.to) v = t.weekly[k]; });
          if (v === null && av.weekly) v = av.weekly[k];
          if (v === 'off') out.push('Not available on ' + k);
          else if (v && v !== 'any') { var r = v.split('-'); if (s.start < r[0] || (s.end > r[1] && s.end > s.start)) out.push('Outside availability ' + v); }
        }
        var h = A.storeHours(s.store);
        if (!h.open24) {
          var mm = function (t) { return +t.slice(0, 2) * 60 + +t.slice(3, 5); };
          var o = mm(h.open), c = mm(h.close), a = mm(s.start), e = mm(s.end);
          if (c <= o) c += 1440; if (e <= a) e += 1440;
          var fits = function (k) { return a + k >= o && e + k <= c; };
          if (!fits(0) && !fits(1440)) out.push('Outside store hours (' + h.label + ')');
        }
        return out;
      }
      function draw(d, from, to) {
        var shifts = d.shifts.filter(function (s) { return s.status !== 'cancelled' && (!filter || s.userId === filter || (filter === 'open' && !s.userId)); });
        var drafts = d.shifts.filter(function (s) { return s.status === 'draft'; }).length;
        var open = d.shifts.filter(function (s) { return !s.userId && s.status !== 'cancelled'; }).length;
        var total = shifts.reduce(function (t, s) { return t + s.minutes; }, 0), nConf = 0;
        var hoursBy = {};
        d.shifts.forEach(function (s) { if (s.userId && s.status !== 'cancelled') hoursBy[s.userId] = (hoursBy[s.userId] || 0) + s.minutes; });
        A.$('#tb', el).innerHTML = '<div class="row wrap" style="margin-bottom:10px">' +
          '<select class="input" id="flt" style="margin:0;width:auto;min-width:140px"><option value="">Everyone</option><option value="open"' + (filter === 'open' ? ' selected' : '') + '>Open shifts</option>' + A.userOptions(d.users, filter) + '</select><div class="grow"></div>' +
          (canEdit ? '<button class="btn primary sm" id="add">+ Shift</button>' : '') + (mgr ? '<button class="btn sm" id="copy">Copy last week</button><button class="btn sm ' + (drafts ? 'ok' : '') + '" id="pub"' + (drafts ? '' : ' disabled') + '>Publish' + (drafts ? ' (' + drafts + ')' : '') + '</button>' : '') +
          '<button class="btn sm" id="avail">Time off</button></div>';
        var html = '';
        for (var i = 0; i < 7; i++) {
          var day = A.addDays(from, i), ss = shifts.filter(function (s) { return s.date === day; });
          var off = d.timeOff.filter(function (t) { return day >= t.from && day <= t.to; });
          html += '<div class="day"><div class="day-h' + (day === A.today() ? ' today' : '') + '"><span>' + esc(A.fmtDay(day, true)) + '</span><span>' + ss.length + ' shift' + (ss.length === 1 ? '' : 's') + '</span></div>' +
            (off.length ? '<div class="chips" style="margin:0 0 6px">' + off.map(function (t) { return '<span class="chip gray">🌴 ' + esc(t.name) + ' off</span>'; }).join('') + '</div>' : '') +
            (ss.length ? ss.map(function (s) {
              var c = conflicts(s, d); nConf += c.length;
              return shiftCard(s, { showName: true, click: canEdit, attr: canEdit ? ' data-id="' + s.id + '"' : '', extra: c.length ? '<div class="chips">' + c.map(function (x) { return '<span class="chip bad">⚠ ' + esc(x) + '</span>'; }).join('') + '</div>' : '' });
            }).join('') : '<div class="small muted" style="padding:2px 4px 6px">No shifts</div>') + '</div>';
        }
        var hsc = A.multi() ? A.store() : '';
        var summary = (hsc || !A.multi() ? '<p class="small muted" style="margin:0 0 8px">🕘 ' + esc(A.multi() ? hsc + ': ' : 'Shop hours: ') + esc(A.storeHours(hsc).label) + '</p>' : '') + '<div class="stats"><div class="stat"><b>' + A.hrs(total) + '</b><span>scheduled</span></div><div class="stat"><b style="color:' + (open ? 'var(--warn)' : 'inherit') + '">' + open + '</b><span>open / uncovered</span></div><div class="stat"><b style="color:' + (nConf ? 'var(--bad)' : 'inherit') + '">' + nConf + '</b><span>conflicts</span></div><div class="stat"><b>' + drafts + '</b><span>unpublished</span></div></div>' +
          '<details class="card tight small" style="margin-top:10px"><summary>Hours per person</summary>' + d.users.map(function (u) {
            var m = hoursBy[u.id] || 0;
            return '<div class="row" style="margin-top:6px"><span class="grow">' + esc(u.name) + '</span><b>' + A.hrs(m) + '</b></div>';
          }).join('') + '</details>';
        A.$('#wb', el).innerHTML = summary + html;
        A.$('#flt', el).onchange = function () { filter = this.value; draw(d, from, to); };
        if (canEdit) {
          A.$('#add', el).onclick = function () { shiftModal(null, d, from); };
          A.on(el, '[data-id]', 'click', function (e, n) { shiftModal(d.shifts.filter(function (s) { return s.id === n.dataset.id; })[0], d, from); });
        }
        A.$('#avail', el).onclick = function () { availModal(d, from, to); };
        if (mgr) {
          A.$('#pub', el).onclick = function () {
            A.ask('Publish week?', drafts + ' draft shift(s)' + (A.multi() ? ' at ' + (A.store() || 'all your stores') : '') + ' will be published and staff will be notified.', { ok: 'Publish' }).then(function (v) {
              if (v === null) return;
              A.api('sched.publish', { from: from, to: to }).then(function (r) { A.toast('Published ' + r.published + ' shifts'); nav.reload(); }, A.fail);
            });
          };
          A.$('#copy', el).onclick = function () {
            A.ask('Copy last week?', 'All shifts from ' + A.range(A.addDays(from, -7), A.addDays(from, -1)) + ' will be copied into this week as drafts. Overlapping ones are skipped.', { ok: 'Copy' }).then(function (v) {
              if (v === null) return;
              A.api('sched.copyWeek', { from: A.addDays(from, -7), to: from }).then(function (r) { A.toast('Copied ' + r.copied + (r.skipped ? ', skipped ' + r.skipped : '')); nav.reload(); }, A.fail);
            });
          };
        }
      }
      function shiftModal(s, d, from) {
        var defStore = A.store() || (A.myStores().length === 1 ? A.myStores()[0] : ''), dh = A.storeHours(defStore);
        var isNew = !s; s = s || { store: defStore, date: A.today() >= from && A.today() <= A.addDays(from, 6) ? A.today() : from, start: dh.open24 ? '09:00' : dh.open, end: '17:00', userId: '', position: '', notes: '' };
        A.modal(isNew ? 'New shift' : 'Edit shift',
          '<form id="shf">' + (A.multi() ? '<label class="f">Store<select name="store" required><option value="">Choose…</option>' + A.myStores().map(function (x) { return '<option' + (x === s.store ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></label>' : '') +
          '<label class="f">Date<input type="date" name="date" value="' + esc(s.date) + '" required></label>' +
          '<div class="grid2"><label class="f">Start<input type="time" name="start" value="' + esc(s.start) + '" required></label><label class="f">End<input type="time" name="end" value="' + esc(s.end) + '" required></label></div>' +
          '<label class="f">Employee<select name="userId">' + A.userOptions(d.users, s.userId, 'Open shift (anyone can request)') + '</select>' + (A.multi() ? '<div class="hint">Only people assigned to the chosen store can be booked there.</div>' : '') + '</label>' +
          '<label class="f">Position<input name="position" list="pos" value="' + esc(s.position) + '"><datalist id="pos">' + (A.state.config.positions || []).map(function (p) { return '<option value="' + esc(p) + '">'; }).join('') + '</datalist></label>' +
          '<label class="f">Notes / instructions<textarea name="notes">' + esc(s.notes) + '</textarea></label>' +
          (isNew ? '<label class="f">Repeat weekly for<select name="repeatWeeks">' + [0, 1, 2, 3, 4, 6, 8, 12].map(function (n) { return '<option value="' + n + '">' + (n ? n + ' more week' + (n > 1 ? 's' : '') : 'Does not repeat') + '</option>'; }).join('') + '</select></label>' : '') +
          (isNew || s.status === 'draft' ? '<label class="check"><input type="checkbox" name="publish"> Publish now (notify the employee)</label>' : '<p class="hint">This shift is published — the employee will be notified of changes.</p>') +
          '<div class="btns"><button class="btn primary grow" id="shs">Save</button>' + (isNew ? '' : '<button type="button" class="btn bad" id="shx">' + (s.status === 'draft' ? 'Delete' : 'Cancel shift') + '</button>') + '</div></form>',
          function (m, mm) {
            A.$('#shf', m).onsubmit = function (e) {
              e.preventDefault();
              var f = A.form(e.target); f.id = s.id;
              A.busy(A.$('#shs', m), function () {
                return A.api('sched.save', f).then(function (r) {
                  mm.close(); A.toast('Saved' + (r.repeated ? ' + ' + r.repeated + ' repeats' : '') + (r.skipped && r.skipped.length ? ' (skipped ' + r.skipped.length + ' overlaps)' : '')); nav.reload();
                });
              });
            };
            var x = A.$('#shx', m);
            if (x) x.onclick = function () {
              A.ask(s.status === 'draft' ? 'Delete draft shift?' : 'Cancel this shift?', s.status === 'draft' ? '' : 'The employee will be notified. The record is kept as cancelled.', { ok: 'Yes', danger: true }).then(function (v) {
                if (v === null) return;
                A.api('sched.cancel', { id: s.id }).then(function () { mm.close(); A.toast('Done'); nav.reload(); }, A.fail);
              });
            };
          });
      }
      function availModal(d, from, to) {
        var off = d.timeOff.filter(function (t) { return t.to >= from && t.from <= to; });
        var avHTML = A.staffPage('availability') ? '<h3 style="margin:14px 0 6px">Availability</h3>' + d.users.map(function (u) {
          var w = (d.availability[u.id] || {}).weekly;
          return '<div class="small" style="margin-bottom:6px"><b>' + esc(u.name) + ':</b> ' + (w ? DAYS.map(function (k) { return k + ' ' + (w[k] === 'off' ? 'off' : w[k] === 'any' ? 'any' : esc(w[k])); }).join(' · ') : '<span class="muted">any time</span>') + '</div>';
        }).join('') : '';
        A.modal('Time off this week', (off.length ? '<div class="card list">' + off.map(function (t) {
          return '<div class="item"><b>' + esc(t.name) + '</b><div class="small">🌴 ' + esc(A.range(t.from, t.to)) + (t.reason ? ' · ' + esc(t.reason) : '') + '</div></div>';
        }).join('') + '</div>' : '<div class="card empty">Nobody has approved time off this week.</div>') + '' + avHTML + '<p class="hint">Only approved time off' + (A.staffPage('availability') ? ' and availability are' : ' is') + ' shown. Pending requests are in Approvals.</p>');
      }
    }
  });

  /* ================= Report missed punch (Home button) + Punch corrections (managers) ================= */
  A.page({
    id: 'missed-punch', title: 'Report Missed Punch', icon: '✋', group: 'Me', module: MOD, sub: 'Forgot to punch or wrong time',
    visible: function () { return A.feature('punchRequests') || A.feature('approvals'); },
    render: function (el) {
      el.innerHTML = '<div class="card"><p style="margin-top:0">Forgot to punch in or out, or a punch time is wrong? Send it to your manager here. They check it and fix your record.</p>' +
        '<button class="btn primary block big" id="open">Report a missed or wrong punch</button></div><div id="myreq">' + A.spinner() + '</div>';
      var openForm = function () {
        var b = A.$('#open', el);
        A.busy(b, function () { var to = A.today(), from = A.addDays(to, -13); return A.api('clock.recent', {}).then(function (punches) { correctionModal(punches, from); }); });
      };
      A.$('#open', el).onclick = openForm;
      A.api('req.list', { scope: 'mine' }).then(function (all) {
        var reqs = all.filter(function (r) { return r.type === 'missed_punch' || r.type === 'correction'; }).slice(0, 15);
        A.$('#myreq', el).innerHTML = '<h2>My requests</h2>' + (reqs.length ? '<div class="card list">' + reqs.map(function (r) { return reqCard(r); }).join('') + '</div>' : '<div class="card empty">No requests yet.</div>');
      }, function () { A.$('#myreq', el).innerHTML = ''; });
    }
  });

  A.page({
    id: 'punch-corrections', title: 'Punch Corrections', icon: '🛠️', group: 'Team', role: 'supervisor', module: MOD, sub: 'Missed & wrong punches',
    visible: function () { return A.feature('punchRequests') && !A.feature('approvals'); },
    render: function (el, params) {
      var tab = params.tab || 'open', mgr = A.can('manager');
      el.innerHTML = '<div class="seg" style="margin-bottom:12px">' + [['open', 'Waiting'], ['done', 'Done']].map(function (t) { return '<button data-t="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div><div id="rl">' + A.spinner() + '</div>';
      A.on(el, '.seg button', 'click', function (e, b) { location.hash = '#/punch-corrections?tab=' + b.dataset.t; });
      return A.api('req.list', { scope: 'review', status: tab }).then(function (all) {
        var me = A.state.user.id, list = all.filter(function (r) { return r.type === 'missed_punch' || r.type === 'correction'; });
        A.$('#rl', el).innerHTML = list.length ? '<div class="card list">' + list.map(function (r) {
          var acts = '';
          if (tab === 'open' && (mgr || r.userId !== me)) {
            acts = '<div class="btns" style="margin-top:8px">' + (mgr ? '<button class="btn sm ok" data-d="approve" data-id="' + r.id + '">Approve</button><button class="btn sm bad" data-d="reject" data-id="' + r.id + '">Reject</button>'
              : '<button class="btn sm" data-d="recommend" data-id="' + r.id + '">Add recommendation</button>') + '</div>';
          }
          return reqCard(r, acts);
        }).join('') + '</div>' : '<div class="card empty">' + (tab === 'open' ? 'No punch corrections waiting. 🎉' : 'No reviewed corrections yet.') + '</div>';
        A.on(el, '[data-d]', 'click', function (e, b) {
          var d = b.dataset.d, r = list.filter(function (x) { return x.id === b.dataset.id; })[0];
          A.ask(d === 'approve' ? 'Approve this correction?' : d === 'reject' ? 'Reject this correction?' : 'Your recommendation',
            d === 'approve' ? 'The punch will be added. The original record is kept and the change is logged.' : '',
            { ok: d === 'approve' ? 'Approve' : d === 'reject' ? 'Reject' : 'Send', danger: d === 'reject', input: d === 'recommend' ? 'Note for the manager' : 'Note (optional)', required: d === 'recommend' ? 'Write a note' : '' })
            .then(function (note) {
              if (note === null) return;
              A.api('req.review', { id: r.id, decision: d, note: note }).then(function () { A.toast('Done'); A.render(); }, A.fail);
            });
        });
      });
    }
  });

  /* ================= Approvals ================= */
  A.page({
    id: 'approvals', icon: '✅', group: 'Team', role: 'supervisor', module: MOD, visible: function () { return A.feature('approvals'); },
    title: 'Requests & Approvals',
    sub: 'Time off & punch corrections',
    render: function (el, params) {
      var tab = params.tab || 'open', mgr = A.can('manager'), supSwaps = A.state.config.perms.supervisorSwaps;
      el.innerHTML = '<div class="seg" style="margin-bottom:12px">' + [['open', 'Waiting'], ['done', 'Done']].map(function (t) { return '<button data-t="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div><div id="rl">' + A.spinner() + '</div>';
      A.on(el, '.seg button', 'click', function (e, b) { location.hash = '#/approvals?tab=' + b.dataset.t; });
      return A.api('req.list', { scope: 'review', status: tab }).then(function (list) {
        var me = A.state.user.id;
        A.$('#rl', el).innerHTML = list.length ? '<div class="card list">' + list.map(function (r) {
          var acts = '';
          if (tab === 'open' && (mgr || (r.userId !== me && r.targetUserId !== me))) {
            var shiftType = ['swap', 'offer', 'open_shift'].indexOf(r.type) >= 0;
            var canDecide = mgr || (shiftType && supSwaps);
            acts = '<div class="btns" style="margin-top:8px">' + (canDecide ? '<button class="btn sm ok" data-d="approve" data-id="' + r.id + '">Approve</button><button class="btn sm bad" data-d="reject" data-id="' + r.id + '">Reject</button>' : '') +
              (!mgr ? '<button class="btn sm" data-d="recommend" data-id="' + r.id + '">Add recommendation</button>' : '') + '</div>';
          }
          return reqCard(r, acts);
        }).join('') + '</div>' : '<div class="card empty">' + (tab === 'open' ? 'Nothing waiting. 🎉' : 'No reviewed requests yet.') + '</div>';
        A.on(el, '[data-d]', 'click', function (e, b) {
          var d = b.dataset.d, r = list.filter(function (x) { return x.id === b.dataset.id; })[0];
          var titles = { approve: 'Approve ' + r.typeLabel.toLowerCase() + '?', reject: 'Reject request?', recommend: 'Your recommendation' };
          var text = d === 'approve' && (r.type === 'missed_punch' || r.type === 'correction') ? 'The punch will be added. The original record is kept and the change is logged.' : d === 'approve' && r.shift ? 'The shift will be reassigned and both people notified.' : '';
          A.ask(titles[d], text, { ok: d === 'approve' ? 'Approve' : d === 'reject' ? 'Reject' : 'Send', danger: d === 'reject', input: d === 'recommend' ? 'Note for the manager' : 'Note (optional)', required: d === 'recommend' ? 'Write a note' : '' }).then(function (note) {
            if (note === null) return;
            A.api('req.review', { id: r.id, decision: d, note: note }).then(function () { A.toast('Done'); A.render(); }, A.fail);
          });
        });
      });
    }
  });

  /* ================= Attendance review / employee attendance ================= */
  A.page({
    id: 'att-review', icon: '🔍', group: 'Team', role: 'supervisor', module: MOD, sub: 'Exceptions & corrections',
    get title() { return A.can('manager') ? 'Employee Attendance' : 'Attendance Review'; },
    render: function (el, params) {
      var uid = params.u || '', mgr = A.can('manager');
      el.innerHTML = '<div id="wn"></div><div id="wb"></div>';
      var nav = A.weekNav(A.$('#wn', el), params.w || weekOf(), function (from, to) {
        var body = A.$('#wb', el); body.innerHTML = A.spinner();
        A.api('att.team', { from: from, to: to, userId: uid }).then(function (d) { uid ? person(d, from, to) : team(d, from, to); }, function (e) { body.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; });
      });
      function team(d, from) {
        A.$('#wb', el).innerHTML = '<p class="small muted" style="margin-top:0">Tap a person to see punches' + (mgr ? ', correct records and view change history.' : ' and flag problems.') + '</p><div class="card list">' + d.users.map(function (x) {
          var paid = 0, ex = [];
          x.days.forEach(function (dd) { paid += dd.paid; dd.exceptions.forEach(function (e) { if (e.type !== 'notin') ex.push(e); }); });
          var counts = {}; ex.forEach(function (e) { counts[e.type] = (counts[e.type] || 0) + 1; });
          return '<a class="item row" style="text-decoration:none;color:inherit" href="#/att-review?u=' + x.user.id + '&w=' + from + '"><div class="grow"><b>' + esc(x.user.name) + '</b><div class="chips">' +
            Object.keys(counts).map(function (k) { return '<span class="chip ' + (EXC[k] || '') + '">' + counts[k] + ' ' + k + '</span>'; }).join('') + (ex.length ? '' : '<span class="chip ok">No issues</span>') + '</div></div><b>' + A.hrs(paid) + '</b></a>';
        }).join('') + '</div>';
      }
      function person(d, from, to) {
        var x = d.users[0];
        if (!x) { A.$('#wb', el).innerHTML = '<div class="card empty">Not found.</div>'; return; }
        var self = x.user.id === A.state.user.id;
        var paid = 0; x.days.forEach(function (dd) { paid += dd.paid; });
        var html = '<div class="row" style="margin-bottom:10px"><a class="btn sm" href="#/att-review?w=' + from + '">‹ Team</a><h3 class="grow">' + esc(x.user.name) + '</h3><b>' + A.hrs(paid) + '</b></div>' +
          (mgr ? '<button class="btn sm primary" id="addp">+ Add punch</button>' : '') + (self && !mgr ? '<div class="card tight small muted">You cannot change or flag your own attendance.</div>' : '');
        x.days.slice().reverse().forEach(function (day) {
          var ps = d.punches.filter(function (p) { return p.time.slice(0, 10) === day.date; });
          if (!ps.length && !day.shifts.length) return;
          html += '<div class="day"><div class="day-h"><span>' + esc(A.fmtDay(day.date, true)) + '</span><span>' + A.hrs(day.paid) + (day.breakMin ? ' · break ' + A.hrs(day.breakMin) : '') + '</span></div><div class="card tight">' +
            (day.shifts.length ? '<div class="small muted">Scheduled ' + day.shifts.map(shiftTime).join(', ') + '</div>' : '<div class="small muted">Not scheduled</div>') +
            ps.map(function (p) {
              return '<div class="row" style="margin-top:6px"><div class="grow' + (p.voided ? ' struck' : '') + '">' + esc(A.PUNCH[p.type]) + ' <b>' + A.fmtTime(p.time) + '</b> <span class="small muted">' + (A.multi() && p.store ? '📍 ' + esc(p.store) + ' · ' : '') + esc(p.source) + (p.distance !== '' && p.distance != null ? ' · 🛰️ ' + esc(p.distance) + ' m from store' : '') + (p.photoMissing ? ' <span class="chip warn">photo missing</span>' : '') + (p.source === 'correction' ? ' by ' + esc(p.by) : '') + '</span>' +
                (p.note ? '<div class="small muted">' + esc(p.note) + '</div>' : '') + '</div>' +
                (p.hasPhoto ? '<button class="btn sm" data-photo="' + p.id + '" aria-label="View photo">📷</button>' : '') +
                (mgr && !p.voided ? '<button class="btn sm" data-edit="' + p.id + '">Edit</button><button class="btn sm" data-void="' + p.id + '">Void</button>' : '') + '</div>';
            }).join('') + excChips(day.exceptions) +
            (!mgr && !self ? '<button class="btn sm" style="margin-top:8px" data-flag="' + day.date + '">Flag a problem</button>' : '') + '</div></div>';
        });
        html += '<h2>Change history</h2>' + (d.history.length ? '<div class="card list small">' + d.history.map(function (h) {
          var det = h.details || {};
          var what = det.mode === 'add' ? 'Added ' + (A.PUNCH[det.added.type] || '') + ' ' + A.fmtDT(det.added.time) : det.mode === 'void' ? 'Voided ' + (A.PUNCH[det.original.type] || '') + ' ' + A.fmtDT(det.original.time)
            : det.mode === 'edit' ? 'Changed ' + (A.PUNCH[det.original.type] || '') + ' ' + A.fmtDT(det.original.time) + ' → ' + A.fmtTime(det.added.time) : h.action === 'att.flag' ? 'Flagged ' + (det.date || '') + ': ' + (det.note || '') : h.action;
          return '<div class="item"><b>' + esc(what) + '</b><div class="muted">' + esc(h.by) + ' · ' + esc(A.fmtDT(h.time)) + (det.reason ? ' · “' + esc(det.reason) + '”' : '') + '</div></div>';
        }).join('') + '</div>' : '<div class="card empty">No changes recorded.</div>');
        A.$('#wb', el).innerHTML = html;
        var add = A.$('#addp', el);
        if (add) add.onclick = function () { punchModal(x.user, null); };
        A.on(el, '[data-photo]', 'click', function (e, b) { A.showPhoto(b.dataset.photo); });
        A.on(el, '[data-edit]', 'click', function (e, b) { punchModal(x.user, d.punches.filter(function (p) { return p.id === b.dataset.edit; })[0]); });
        A.on(el, '[data-void]', 'click', function (e, b) {
          A.ask('Void this punch?', 'It stays on record (crossed out) and the change is logged.', { ok: 'Void', danger: true, input: 'Reason (required)', required: 'A reason is required' }).then(function (reason) {
            if (reason === null) return;
            A.api('att.correct', { userId: x.user.id, mode: 'void', punchId: b.dataset.void, reason: reason }).then(function () { A.toast('Voided'); nav.reload(); }, A.fail);
          });
        });
        A.on(el, '[data-flag]', 'click', function (e, b) {
          A.ask('Flag attendance', 'Managers will be notified to review ' + x.user.name + ' on ' + A.fmtDay(b.dataset.flag) + '.', { ok: 'Flag', input: 'What looks wrong?', required: 'Describe the problem' }).then(function (note) {
            if (note === null) return;
            A.api('att.flag', { userId: x.user.id, date: b.dataset.flag, note: note }).then(function () { A.toast('Flagged for manager'); }, A.fail);
          });
        });
      }
      function punchModal(user, p) {
        var t = p ? p.time.slice(0, 16).replace(' ', 'T') : A.nowLocal().slice(0, 16).replace(' ', 'T');
        A.modal(p ? 'Edit punch' : 'Add punch for ' + user.name,
          '<form id="pf">' + (p ? '<div class="card tight small" style="margin-bottom:12px">Original: ' + esc(A.PUNCH[p.type]) + ' ' + esc(A.fmtDT(p.time)) + ' — it will be kept and crossed out.</div>' :
            '<label class="f">Punch type<select name="type">' + Object.keys(A.PUNCH_CHOICES).map(function (k) { return '<option value="' + k + '">' + A.PUNCH[k] + '</option>'; }).join('') + '</select></label>') +
          '<label class="f">Date & time<input type="datetime-local" name="time" value="' + esc(t) + '" required></label>' +
          '<label class="f">Reason (required)<textarea name="reason" required></textarea></label><button class="btn primary block" id="ps">Save correction</button></form>',
          function (m, mm) {
            A.$('#pf', m).onsubmit = function (e) {
              e.preventDefault();
              var f = A.form(e.target);
              var payload = p ? { userId: user.id, mode: 'edit', punchId: p.id, time: f.time, reason: f.reason } : { userId: user.id, mode: 'add', type: f.type, time: f.time, reason: f.reason };
              A.busy(A.$('#ps', m), function () { return A.api('att.correct', payload).then(function () { mm.close(); A.toast('Corrected'); nav.reload(); }); });
            };
          });
      }
    }
  });

  /* ================= Reports ================= */
  var REPORTS = {
    daily: 'Daily attendance', weekly: 'Weekly attendance', hours: 'Working hours', late: 'Late arrivals & absences',
    svsa: 'Scheduled vs actual'
  };
  A.page({
    id: 'reports', title: 'Attendance Reports', icon: '📊', group: 'Team', role: 'manager', module: MOD, sub: 'Export to Excel',
    render: function (el) {
      var ws = weekOf();
      el.innerHTML = '<div class="card"><label class="f">Report<select id="rt">' + Object.keys(REPORTS).map(function (k) { return '<option value="' + k + '">' + REPORTS[k] + '</option>'; }).join('') + '</select></label>' +
        '<div class="grid2"><label class="f">From<input type="date" id="rf" value="' + ws + '"></label><label class="f">To<input type="date" id="rto" value="' + A.addDays(ws, 6) + '"></label></div>' +
        '<p class="hint" style="margin:-4px 0 10px">Reports cover the last ' + (A.state.config.archiveMonths || 6) + ' months. Older attendance is in the archive spreadsheet.</p>' +
        '<div class="btns"><button class="btn primary grow" id="run">Show report</button><button class="btn" id="exp" disabled>Export CSV</button></div></div><div id="out" style="margin-top:14px"></div>';
      var last = null;
      A.$('#rt', el).onchange = function () { if (this.value === 'daily') A.$('#rto', el).value = A.$('#rf', el).value; };
      A.$('#run', el).onclick = function () {
        var type = A.$('#rt', el).value, from = A.$('#rf', el).value, to = A.$('#rto', el).value;
        if (type === 'daily') to = from;
        A.busy(this, function () {
          var calls = [A.api('att.team', { from: from, to: to })];
          if (type === 'svsa' || type === 'hours') calls.push(A.api('att.hours', { from: from, to: to }));
          return Promise.all(calls).then(function (res) {
            last = build(type, from, to, res[0], res[1]);
            A.$('#out', el).innerHTML = '<h2 style="margin-top:0">' + esc(REPORTS[type]) + ' · ' + esc(A.range(from, to)) + '</h2>' + A.table(last.head, last.rows, last.num || []);
            A.$('#exp', el).disabled = false;
          });
        });
      };
      A.$('#exp', el).onclick = function () { if (last) A.csv(last.file, [last.head].concat(last.rows)); };
    }
  });
  function build(type, from, to, att, ts) {
    var R = { head: [], rows: [], num: [], file: type + '-' + from + (to !== from ? '-to-' + to : '') + '.csv' };
    function ex(day, types) { return day.exceptions.filter(function (e) { return !types || types.indexOf(e.type) >= 0; }).map(function (e) { return e.text; }).join('; '); }
    if (type === 'daily') {
      R.head = ['Name', 'Scheduled', 'In', 'Out', 'Hours worked', 'Exceptions']; R.num = [4];
      att.users.forEach(function (x) {
        var d = x.days[0]; if (!d.shifts.length && !d.sessions.length) return;
        var s = d.sessions[0] || {}, l = d.sessions[d.sessions.length - 1] || {};
        R.rows.push([x.user.name, d.shifts.map(function (z) { return z.start + '-' + z.end; }).join(', '), s.in ? s.in.slice(11, 16) : '', l.out ? l.out.slice(11, 16) : '', A.dec(d.paid), ex(d)]);
      });
    } else if (type === 'weekly') {
      var dates = att.users.length ? att.users[0].days.map(function (d) { return d.date; }) : [];
      R.head = ['Name'].concat(dates.map(function (d) { return A.fmtDay(d); })).concat(['Total']);
      R.num = dates.map(function (d, i) { return i + 1; }).concat([dates.length + 1]);
      att.users.forEach(function (x) { var t = 0; R.rows.push([x.user.name].concat(x.days.map(function (d) { t += d.paid; return d.paid ? A.dec(d.paid) : (d.exceptions.some(function (e) { return e.type === 'absent'; }) ? 'ABS' : ''); })).concat([A.dec(t)])); });
    } else if (type === 'hours') {
      R.head = ['Name', 'Role', 'Days worked', 'Hours worked'].concat(ts.store ? ['Hours at ' + ts.store] : []); R.num = ts.store ? [2, 3, 4] : [2, 3];
      ts.rows.forEach(function (r) { R.rows.push([r.name, r.role, r.daysWorked, A.dec(r.paidMin)].concat(ts.store ? [A.dec(r.storeMin)] : [])); });
    } else if (type === 'late') {
      R.head = ['Date', 'Name', 'Type', 'Detail'];
      att.users.forEach(function (x) { x.days.forEach(function (d) { d.exceptions.forEach(function (e) { if (['late', 'absent', 'early', 'missed'].indexOf(e.type) >= 0) R.rows.push([d.date, x.user.name, e.type, e.text]); }); }); });
      R.rows.sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
    } else if (type === 'svsa') {
      R.head = ['Name', 'Scheduled hours', 'Hours worked', 'Difference', 'Late', 'Early leave', 'Absent']; R.num = [1, 2, 3, 4, 5, 6];
      ts.rows.forEach(function (r) { R.rows.push([r.name, A.dec(r.schedMin), A.dec(r.paidMin), A.dec(r.paidMin - r.schedMin), r.late, r.early, r.absent]); });
    }
    return R;
  }
})();

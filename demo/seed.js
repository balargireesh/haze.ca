/** DEMO ONLY — fills the in-browser demo with sample people, shifts and punches. */
(function (global) {
  function weekStart(d) { var dow = (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7; return addDays_(d, -dow); }
  global.HazeDemo.seed = function () {
    CACHE = {};
    setup();
    CACHE = {};
    var admin = read_('Users')[0];
    admin.name = 'Maya'; admin.password = makeSecret_('1234'); admin.pin = makeSecret_('1111'); admin.stores = 'ALL'; update_('Users', admin);
    var people = [
      { name: 'Sam', role: 'supervisor', pw: '1234', pin: '2222', stores: 'Haze Abbotsford' },
      { name: 'Priya', role: 'staff', pw: '1234', pin: '3333', stores: 'Haze Abbotsford' },
      { name: 'Jordan', role: 'staff', pw: '1234', pin: '4444', stores: 'Haze Abbotsford, Haze Maple Ridge' },
      { name: 'Alex', role: 'staff', pw: '1234', pin: '5555', stores: 'Haze Maple Ridge' },
      { name: 'Lee', role: 'manager', pw: '1234', pin: '6666', stores: 'Haze Maple Ridge' },
      { name: 'Nora', role: 'staff', pw: '1234', pin: '7777', stores: 'Haze Maple Ridge' }
    ];
    var ids = { Maya: admin.id };
    people.forEach(function (p) {
      var id = id_('U'); ids[p.name] = id;
      append_('Users', { id: id, name: p.name, password: makeSecret_(p.pw), pin: makeSecret_(p.pin), role: p.role, active: 'TRUE', phone: '', created: nowLocal_(), stores: p.stores });
    });
    settingsSave_({ values: { 'kiosk.key': 'demo', 'attendance.blockEarlyPunch': 'FALSE', 'multistore.enabled': 'TRUE' } }, read_('Users')[0]);
    var AB = 'Haze Abbotsford', MR = 'Haze Maple Ridge';
    // sample store details (demo only)
    var sampleHours = { 'Haze Abbotsford': ['TRUE', '', ''], 'Haze Maple Ridge': ['FALSE', '08:00', '00:00'], 'Haze Surrey Central': ['FALSE', '10:00', '20:00'] };
    read_('Stores').forEach(function (r) { var h = sampleHours[r.name]; if (h) { r.open24 = h[0]; r.open = h[1]; r.close = h[2]; r.phone = '604-555-01' + (10 + r._row); r.email = r.name.toLowerCase().replace(/\W+/g, '') + '@example.com'; update_('Stores', r); } });

    var now = nowLocal_(), today = now.slice(0, 10), ws = weekStart(today);
    var plan = [
      ['Priya', '09:00', '17:00', 'Cashier', AB], ['Jordan', '13:00', '21:00', 'Stock', AB], ['Sam', '10:00', '18:00', 'Supervisor', AB], ['Alex', '17:00', '22:00', 'Closing', MR], ['Nora', '09:00', '17:00', 'Cashier', MR]
    ];
    for (var i = -7; i < 7; i++) { // last week + this week
      var d = addDays_(ws, i);
      plan.forEach(function (p, k) {
        if (((i + 14) + k) % 5 === 4) return; // days off
        append_('Shifts', { id: id_('SH'), date: d, start: p[1], end: p[2], userId: ids[p[0]], position: p[3], notes: k === 0 && i === 0 ? 'Count the till at handover' : '', status: 'published', createdBy: admin.id, updatedAt: now, store: p[4] });
      });
      if (i === 5 || i === -2) append_('Shifts', { id: id_('SH'), date: d, start: '12:00', end: '18:00', userId: '', position: 'Cashier', notes: 'Weekend rush', status: 'published', createdBy: admin.id, updatedAt: now, store: MR });
    }
    // next week as drafts
    for (var j = 7; j < 14; j++) {
      append_('Shifts', { id: id_('SH'), date: addDays_(ws, j), start: '09:00', end: '17:00', userId: ids.Priya, position: 'Cashier', notes: '', status: 'draft', createdBy: admin.id, updatedAt: now, store: AB });
    }
    // past punches for this week
    var pstore = '';
    function punch(name, date, type, time) { append_('Punches', { id: id_('P'), userId: ids[name], type: type, time: date + ' ' + time + ':00', utc: '', source: 'app', by: ids[name], voided: 'FALSE', note: '', store: pstore }); }
    for (var x = -7; x < 7; x++) {
      var dd = addDays_(ws, x);
      if (dd >= today) break;
      shifts_().filter(function (s) { return s.date === dd && s.userId; }).forEach(function (s) {
        var n = nameOf_(s.userId); pstore = s.store;
        if (n === 'Jordan' && (x === 1 || x === -6)) return; // absences
        var late = (n === 'Alex' && (x + 14) % 2 === 0) ? 12 : 0;
        var inM = toMin_(dd + ' ' + s.start) - 3 + late, outM = shiftEndMin_(s) + 2;
        punch(n, dd, 'in', fromMin_(inM).slice(11));
        if (!(n === 'Priya' && x === -4)) punch(n, fromMin_(outM).slice(0, 10), 'out', fromMin_(outM).slice(11));
      });
    }
    // sample sales for the last 6 days (demo only)
    var shiftNames = ['Morning', 'Evening', 'Night'];
    for (var sd = 1; sd <= 6; sd++) {
      var sdate = addDays_(today, -sd);
      [[AB, ids.Priya], [MR, ids.Alex]].forEach(function (pair, si) {
        shiftNames.forEach(function (sn, k) {
          if (si === 1 && sn === 'Night') return; // Maple Ridge closes at midnight
          if (sd === 2 && si === 1 && sn === 'Evening') return; // a missing entry
          var cash = 180 + ((sd * 37 + k * 53 + si * 19) % 260), card = 420 + ((sd * 71 + k * 29 + si * 41) % 540);
          append_('Sales', { id: id_('SA'), store: pair[0], date: sdate, shift: sn, cash: cash.toFixed(2), card: card.toFixed(2), total: (cash + card).toFixed(2),
            notes: sd === 1 && k === 0 && si === 0 ? 'Card machine was down 10–10:30, took cash only' : '', userId: pair[1], created: sdate + ' 23:00:00', updatedBy: '', updated: '' });
        });
      });
    }
    append_('Posts', { id: id_('PO'), kind: 'announcement', text: 'Welcome to the new Haze app! Punch in and out here from now on.', by: admin.id, created: now, store: '' });
    append_('Requests', { id: id_('R'), type: 'time_off', userId: ids.Jordan, targetUserId: '', shiftId: '', data: JSON.stringify({ from: addDays_(today, 10), to: addDays_(today, 12), reason: 'Family visit' }), status: 'pending', reviewNote: '', reviewedBy: '', reviewedAt: '', created: now, store: '' });
    append_('Transfers', { id: id_('TR'), code: 'HZ-DEMO1', from: 'Haze Abbotsford', to: 'Haze Maple Ridge', items: JSON.stringify([{ name: 'Sample product A', cartons: 2, singles: 6 }, { name: 'Sample product B', cartons: 0, singles: 4 }]), notes: 'Demo transfer', status: 'sent', createdBy: ids.Sam, createdAt: now, receivedBy: '', receivedAt: '' });
    CACHE = {};
  };
})(typeof window !== 'undefined' ? window : globalThis);

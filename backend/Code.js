/**
 * HAZE WEBSITE — BACKEND (Google Apps Script)
 * ------------------------------------------------------------------
 * Paste this whole file into the "Website Settings" spreadsheet:
 *   Extensions → Apps Script → Code.gs  (replace everything)
 * Then run setup() once and deploy as a Web app (see README.md).
 *
 * Every tab, setting, account and record lives in that one spreadsheet.
 * The same file also runs in the browser for the demo (demo/mock-gas.js).
 */

var HAZE_VERSION = '1.4.1';

/* ---------- Sheet tabs and their columns ---------- */
var TABS = {
  Settings:      ['key', 'value', 'description'],
  Users:         ['id', 'name', 'password', 'pin', 'role', 'active', 'phone', 'created', 'stores', 'showHours', 'deviceId', 'deviceInfo', 'deviceSince'],
  Sessions:      ['token', 'userId', 'expires', 'device'],
  Stores:        ['name', 'active', 'open24', 'open', 'close', 'phone', 'email', 'address', 'whatsapp', 'lat', 'lng', 'radius'],
  Transfers:     ['id', 'code', 'from', 'to', 'items', 'notes', 'status', 'createdBy', 'createdAt', 'receivedBy', 'receivedAt'],
  Shifts:        ['id', 'date', 'start', 'end', 'userId', 'position', 'notes', 'status', 'createdBy', 'updatedAt', 'store'],
  Punches:       ['id', 'userId', 'type', 'time', 'utc', 'source', 'by', 'voided', 'note', 'store', 'lat', 'lng', 'distance', 'photo', 'photoReq'],
  Requests:      ['id', 'type', 'userId', 'targetUserId', 'shiftId', 'data', 'status', 'reviewNote', 'reviewedBy', 'reviewedAt', 'created', 'store'],
  Notifications: ['id', 'userId', 'text', 'created', 'read'],
  Posts:         ['id', 'kind', 'text', 'by', 'created', 'store'],
  Audit:         ['id', 'time', 'userId', 'action', 'details'],
  Announcements: ['id', 'title', 'body', 'tags', 'stores', 'photos', 'until', 'by', 'created', 'updated', 'active'],
  Sales:         ['id', 'store', 'date', 'shift', 'cash', 'card', 'total', 'notes', 'userId', 'created', 'updatedBy', 'updated']
};

/* ---------- Default settings (written to the Settings tab by setup) ---------- */
var DEFAULT_SETTINGS = [
  ['site.name', 'Haze', 'Name shown in the app'],
  ['site.timezone', 'America/Vancouver', 'Shop time zone (IANA name). All times follow this.'],
  ['module.transfer', 'TRUE', 'Product transfer module: TRUE = on, FALSE = off'],
  ['module.schedule', 'TRUE', 'Schedule & attendance module: TRUE = on, FALSE = off'],
  ['module.sales', 'FALSE', 'Daily sales module (cash and card per shift): TRUE = on, FALSE = off (off by default)'],
  ['sales.shifts', 'Morning,Evening,Night', 'Shift names for sales entry, comma separated'],
  ['sales.editDays', '1', 'How many days back staff may still edit their own sales entry (managers can always edit)'],
  ['multistore.enabled', 'FALSE', 'Multi-store mode: TRUE = schedules, staff and attendance are kept per store (Stores tab). FALSE = one shop, works exactly like before'],
  ['transfer.emailStores', 'TRUE', 'Email the receiving store when a transfer is created (uses the email on the Stores page)'],
  ['transfer.emailOnReceive', 'TRUE', 'Also email the sending store when a transfer is received (turn off to halve the number of emails)'],
  ['whatsapp.number', '', 'WhatsApp number that receives transfer codes: digits with country code, e.g. 16045551234'],
  ['shop.open', '09:00', 'Default opening time (HH:mm). Each store can set its own hours in Stores.'],
  ['shop.close', '22:00', 'Default closing time (HH:mm). Each store can set its own hours in Stores.'],
  ['schedule.positions', 'Cashier,Stock,Supervisor,Opening,Closing', 'Shift positions, comma separated'],
  ['attendance.graceMins', '5', 'Minutes after shift start before a punch-in counts as late (and before end for early leave)'],
  ['attendance.earlyPunchMins', '15', 'How many minutes before shift start staff may punch in'],
  ['attendance.blockEarlyPunch', 'TRUE', 'Block punch-ins earlier than attendance.earlyPunchMins before a scheduled shift'],
  ['attendance.allowUnscheduled', 'TRUE', 'Allow punch-in when no shift is scheduled'],
  ['attendance.autoCloseHours', '16', 'An open shift older than this many hours is treated as a missed punch-out'],
  ['supervisor.canAssignShifts', 'FALSE', 'Supervisors may create, assign and reassign shifts'],
  ['clock.allowMobile', 'TRUE', 'Staff may punch in from their own phone after logging in'],
  ['feature.scheduleManagement', 'FALSE', 'Show Schedule Management / Team Schedule to managers and supervisors (building and publishing shifts)'],
  ['feature.approvals', 'FALSE', 'Show Requests & Approvals to managers and supervisors, and the "Report a missed or wrong punch" button to staff'],
  ['ann.tags', 'Promotion,New product,Price change,Event,Important', 'Tags managers can put on announcements, comma separated'],
  ['feature.punchRequests', 'TRUE', 'Show the Report Missed Punch button to staff and the Punch Corrections page to managers'],
  ['feature.timeOff', 'FALSE', 'Show the Time Off page to staff (time-off requests)'],
  ['transfer.whatsapp', 'FALSE', 'Show the "Send code on WhatsApp" button on transfers'],
  ['staff.mySchedule', 'FALSE', 'Show the My Schedule page to staff (their own weekly shifts)'],
  ['staff.myAttendance', 'FALSE', 'Show the My Hours page to all staff (hours worked and punches). Can also be turned on for one person in Users & PINs.'],
  ['staff.shiftRequests', 'FALSE', 'Show the Shift Requests page (swap, offer, pick up open shifts)'],
  ['staff.availability', 'FALSE', 'Show the My Availability page (staff send their available days and hours)'],
  ['supervisor.canApproveSwaps', 'TRUE', 'Supervisors may approve or reject shift swaps, offers and open-shift requests (only used when staff.shiftRequests is on)'],
  ['clock.deviceLock', 'FALSE', 'One phone per account: each account can only punch from the phone it first punched from, and a phone can only punch for one account. Managers can reset a phone in Users & PINs.'],
  ['clock.photo', 'FALSE', 'Selfie at punch: the front camera takes a photo when punching in or out (phone and shop tablet). Managers see it in Employee Attendance.'],
  ['clock.photoKeepMonths', '6', 'Punch photos older than this many months are deleted from Google Drive every night'],
  ['clock.requireLocation', 'TRUE', 'GPS lock: phone punches only work within the store\'s allowed distance (set each store\'s location on the Stores page). Stores without a location are not checked. The shop tablet is never checked.'],
  ['clock.defaultRadius', '150', 'Default allowed distance from a store, in metres (each store can set its own)'],
  ['kiosk.key', '', 'Secret code that turns a shared shop tablet into a PIN clock-in kiosk (blank = kiosk off)'],
  ['session.hours', '720', 'How long a login stays valid, in hours'],
  ['archive.months', '6', 'Punches, requests, posts, notifications and logs older than this move to the archive spreadsheet every night. Shifts, transfers, users and stores always stay.'],
  ['archive.lastRun', '', 'Filled in automatically after each nightly archive (when and how many rows moved)']
];

var DEFAULT_STORES = ['Haze Abbotsford', 'Haze Maple Ridge', 'Haze Surrey Central', 'Haze Commercial', 'Snack and Munch'];
var ROLE_RANK = { staff: 1, supervisor: 2, manager: 3 };
var PUNCH_TYPES = { 'in': 'Punch in', 'out': 'Punch out' }; // breaks were removed in v1.2 (old break punches are still read)
var REQ_TYPES = {
  missed_punch: 'Missed punch', correction: 'Attendance correction', swap: 'Shift swap', offer: 'Shift offer',
  open_shift: 'Open shift request', time_off: 'Time off', availability: 'Availability', flag: 'Attendance flag'
};
var CACHE = {};
// Optional request types: only accepted when their staff page is switched on in Settings
var SWITCHED_REQ_TYPES = { swap: 'staff.shiftRequests', offer: 'staff.shiftRequests', open_shift: 'staff.shiftRequests', availability: 'staff.availability' };
// Settings from older versions that are no longer used (hidden from the Settings page)
var RETIRED_SETTINGS = ['break.unpaid', 'overtime.dailyHours', 'overtime.weeklyHours', 'payperiod.start', 'payperiod.days', 'break.requiredAfterHours'];

/* =================================================================
 * HTTP entry points
 * ================================================================= */
function doGet(e) {
  return json_({ ok: true, data: { app: 'Haze', version: HAZE_VERSION } });
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Bad request' }); }
  return json_(handleRequest(req));
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function handleRequest(req) {
  CACHE = {};
  var lock = null;
  try {
    req = req || {};
    var route = ROUTES[req.action];
    if (!route) throw err_('Unknown action: ' + req.action);
    if (route.write && typeof LockService !== 'undefined') { lock = LockService.getScriptLock(); lock.waitLock(20000); }
    ensureSetup_();
    if (route.module && !on_('module.' + route.module)) throw err_('This module is turned off in settings.', 'module');
    var user = null;
    if (route.role) {
      user = auth_(req.token);
      if (rank_(user.role) < ROLE_RANK[route.role]) throw err_('You do not have permission for this.');
    }
    return { ok: true, data: route.fn(req.payload || {}, user, req) };
  } catch (e) {
    return { ok: false, error: e && e.userMsg ? e.userMsg : ('Server error: ' + (e && e.message ? e.message : e)), code: e && e.code };
  } finally {
    if (lock) { try { lock.releaseLock(); } catch (x) {} }
  }
}

function err_(msg, code) { var e = new Error(msg); e.userMsg = msg; e.code = code || ''; return e; }

/* =================================================================
 * Routes: action → handler, minimum role, module, writes?
 * To add a system: write handlers, add routes here with module:'yourmodule',
 * and add 'module.yourmodule' to DEFAULT_SETTINGS. See README.
 * ================================================================= */
var ROUTES = {
  'ping':             { fn: function () { return { pong: true, version: HAZE_VERSION }; } },
  'login':            { fn: login_, write: true },
  'logout':           { fn: logout_, role: 'staff', write: true },
  'me':               { fn: function (p, u) { return { user: pub_(u), config: config_(u) }; }, role: 'staff' },
  'account.password': { fn: changePassword_, role: 'staff', write: true },
  'users.names':      { fn: usersNames_, role: 'staff' },
  'users.list':       { fn: usersList_, role: 'manager' },
  'users.save':       { fn: usersSave_, role: 'manager', write: true },
  'settings.get':     { fn: settingsGet_, role: 'manager' },
  'stores.list':      { fn: storesList_, role: 'staff' },
  'stores.save':      { fn: storesSave_, role: 'manager', write: true },
  'settings.save':    { fn: settingsSave_, role: 'manager', write: true },
  'notif.list':       { fn: notifList_, role: 'staff' },
  'notif.read':       { fn: notifRead_, role: 'staff', write: true },

  'transfer.list':    { fn: trList_, role: 'manager', module: 'transfer' }, // history: managers only
  'transfer.lookup':  { fn: trLookup_, role: 'staff', module: 'transfer' },  // anyone, but only with the exact code
  'transfer.create':  { fn: trCreate_, role: 'staff', module: 'transfer', write: true },
  'transfer.receive': { fn: trReceive_, role: 'staff', module: 'transfer', write: true },
  'transfer.cancel':  { fn: trCancel_, role: 'staff', module: 'transfer', write: true },

  'sched.list':       { fn: schedList_, role: 'staff', module: 'schedule' },
  'sched.userShifts': { fn: schedUserShifts_, role: 'staff', module: 'schedule' },
  'sched.save':       { fn: schedSave_, role: 'supervisor', module: 'schedule', write: true },
  'sched.cancel':     { fn: schedCancel_, role: 'supervisor', module: 'schedule', write: true },
  'sched.publish':    { fn: schedPublish_, role: 'manager', module: 'schedule', write: true },
  'sched.copyWeek':   { fn: schedCopy_, role: 'manager', module: 'schedule', write: true },
  'clock.status':     { fn: clockStatus_, role: 'staff', module: 'schedule' },
  'clock.punch':      { fn: clockPunch_, role: 'staff', module: 'schedule', write: true },
  'clock.recent':     { fn: clockRecent_, role: 'staff', module: 'schedule' },
  'kiosk.check':      { fn: kioskCheck_, module: 'schedule' },
  'kiosk.lookup':     { fn: kioskLookup_, module: 'schedule' },
  'kiosk.punch':      { fn: kioskPunch_, module: 'schedule', write: true },
  'kiosk.photo':      { fn: kioskPhoto_, module: 'schedule', write: true },
  'clock.photo':      { fn: clockPhoto_, role: 'staff', module: 'schedule', write: true },
  'photo.get':        { fn: photoGet_, role: 'supervisor', module: 'schedule' },
  'att.mine':         { fn: attMine_, role: 'staff', module: 'schedule' },
  'att.team':         { fn: attTeam_, role: 'supervisor', module: 'schedule' },
  'att.correct':      { fn: attCorrect_, role: 'manager', module: 'schedule', write: true },
  'att.flag':         { fn: attFlag_, role: 'supervisor', module: 'schedule', write: true },
  'req.create':       { fn: reqCreate_, role: 'staff', module: 'schedule', write: true },
  'req.list':         { fn: reqList_, role: 'staff', module: 'schedule' },
  'req.review':       { fn: reqReview_, role: 'supervisor', module: 'schedule', write: true },
  'att.hours':        { fn: hoursSummary_, role: 'supervisor', module: 'schedule' },
  'sales.save':       { fn: salesSave_, role: 'staff', module: 'sales', write: true },
  'sales.mine':       { fn: salesMine_, role: 'staff', module: 'sales' },
  'sales.report':     { fn: salesReport_, role: 'manager', module: 'sales' },
  'ann.list':         { fn: annList_, role: 'staff' },
  'ann.save':         { fn: annSave_, role: 'manager', write: true },
  'ann.remove':       { fn: annRemove_, role: 'manager', write: true },
  'ann.photo':        { fn: annPhoto_, role: 'staff' },
  'posts.list':       { fn: postsList_, role: 'staff', module: 'schedule' },
  'posts.create':     { fn: postsCreate_, role: 'supervisor', module: 'schedule', write: true }
};

/* =================================================================
 * Spreadsheet storage layer
 * ================================================================= */
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) {
    sh = ss_().insertSheet(name);
    var h = TABS[name] || ['id'];
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
    if (sh.setFrozenRows) sh.setFrozenRows(1);
  }
  return sh;
}

function head_(name) {
  if (!CACHE['#' + name]) {
    var sh = sheet_(name);
    var lc = Math.max(sh.getLastColumn(), 1);
    var h = sh.getRange(1, 1, 1, lc).getValues()[0].map(function (x) { return String(x).trim(); });
    // add any missing standard columns at the end
    var want = TABS[name] || [];
    var missing = want.filter(function (k) { return h.indexOf(k) < 0; });
    if (missing.length) {
      h = h.filter(function (k) { return k; }).concat(missing);
      sh.getRange(1, 1, 1, h.length).setValues([h]);
    }
    CACHE['#' + name] = h;
  }
  return CACHE['#' + name];
}

function cellIn_(v) {
  if (v instanceof Date) {
    var tz = (CACHE._s && CACHE._s['site.timezone']) || 'America/Vancouver';
    if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
      if (v.getFullYear() < 1901) return Utilities.formatDate(v, tz, 'HH:mm');
      var full = Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm:ss');
      return /00:00:00$/.test(full) ? full.slice(0, 10) : full;
    }
    return v.toISOString();
  }
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}

function cellOut_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'object') v = JSON.stringify(v);
  v = String(v);
  // keep dates, times, codes and numbers as plain text (stop Sheets auto-converting them)
  if (/^[=+\-@]/.test(v) || /^[\d\s:\/.\-]+$/.test(v)) return "'" + v;
  return v;
}

var CACHED_TABS = { Users: 1, Settings: 1, Stores: 1 }; // remembered for a few minutes between requests
function scriptCache_() { try { return typeof CacheService !== 'undefined' ? CacheService.getScriptCache() : null; } catch (e) { return null; } }
function dropCache_(name) { var c = scriptCache_(); if (c) try { c.remove('tab_' + name); } catch (e) {} }

function read_(name) {
  if (CACHE[name]) return CACHE[name];
  var sc = CACHED_TABS[name] ? scriptCache_() : null;
  if (sc) {
    try { var hit = sc.get('tab_' + name); if (hit) { CACHE[name] = JSON.parse(hit); return CACHE[name]; } } catch (e) {}
  }
  var h = head_(name);
  var vals = sheet_(name).getDataRange().getValues();
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    var o = { _row: i + 1 }, empty = true;
    for (var j = 0; j < h.length; j++) {
      if (!h[j]) continue;
      var v = cellIn_(vals[i][j]);
      o[h[j]] = v;
      if (v !== '') empty = false;
    }
    if (!empty) out.push(o);
  }
  CACHE[name] = out;
  if (sc) { try { var js = JSON.stringify(out); if (js.length < 90000) sc.put('tab_' + name, js, 300); } catch (e) {} }
  return out;
}

function append_(name, obj) {
  var h = head_(name);
  sheet_(name).appendRow(h.map(function (k) { return cellOut_(obj[k]); }));
  delete CACHE[name]; if (CACHED_TABS[name]) dropCache_(name);
  if (name === 'Settings') delete CACHE._s;
  return obj;
}

function update_(name, obj) {
  var h = head_(name), sh = sheet_(name), key = h[0];
  // Safety: make sure the row still holds this record (rows can move if someone edits the sheet or after archiving)
  if (obj[key] !== undefined && obj[key] !== '') {
    var at = cellIn_(sh.getRange(obj._row, 1, 1, 1).getValues()[0][0]);
    if (at !== String(obj[key])) {
      var col = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 1).getValues(), found = 0;
      for (var i = 1; i < col.length; i++) { if (cellIn_(col[i][0]) === String(obj[key])) { found = i + 1; break; } }
      if (!found) throw err_('That record was moved or deleted in the spreadsheet. Please refresh and try again.');
      obj._row = found;
    }
  }
  sh.getRange(obj._row, 1, 1, h.length).setValues([h.map(function (k) { return cellOut_(obj[k]); })]);
  delete CACHE[name]; if (CACHED_TABS[name]) dropCache_(name);
  if (name === 'Settings') delete CACHE._s;
  return obj;
}

/* =================================================================
 * Setup
 * ================================================================= */
function setup() {
  CACHE = {};
  Object.keys(TABS).forEach(function (t) { sheet_(t); head_(t); });
  var have = {};
  read_('Settings').forEach(function (r) { have[r.key] = 1; });
  DEFAULT_SETTINGS.forEach(function (d) { if (!have[d[0]]) append_('Settings', { key: d[0], value: d[1], description: d[2] }); });
  if (!read_('Stores').length) DEFAULT_STORES.forEach(function (s) { append_('Stores', { name: s, active: 'TRUE' }); });
  if (!read_('Users').length) {
    append_('Users', { id: id_('U'), name: 'admin', password: 'admin123', pin: '', role: 'manager', active: 'TRUE', phone: '', created: nowLocal_() });
  }
  // remove expired logins
  var sh = sheet_('Sessions'), rows = read_('Sessions'), now = Date.now();
  for (var i = rows.length - 1; i >= 0; i--) { if (Number(rows[i].expires) < now && sh.deleteRow) sh.deleteRow(rows[i]._row); }
  CACHE = {};
  ['Users', 'Settings', 'Stores'].forEach(dropCache_);
  var trig = installNightly_();
  return 'Setup complete. ' + trig + ' Log in as admin / admin123 if this is a new sheet, and change the password.';
}

function ensureSetup_() {
  if (!ss_().getSheetByName('Settings') || !ss_().getSheetByName('Users')) setup();
}

/* =================================================================
 * Small helpers
 * ================================================================= */
function settings_() {
  if (CACHE._s) return CACHE._s;
  var m = {};
  DEFAULT_SETTINGS.forEach(function (d) { m[d[0]] = d[1]; });
  CACHE._s = m; // provisional, so dates read below can use the time zone
  read_('Settings').forEach(function (r) { if (r.key) m[String(r.key).trim()] = String(r.value).trim(); });
  CACHE._s = m;
  return m;
}
function isTrue_(v) { return /^(true|yes|y|1|on|enabled?)$/i.test(String(v == null ? '' : v).trim()); }
function on_(k) { return isTrue_(settings_()[k]); }
function num_(k, d) { var v = settings_()[k]; var n = Number(v); return (v === '' || v == null || isNaN(n)) ? d : n; }
function list_(s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(String); }
function rank_(r) { return ROLE_RANK[String(r || '').toLowerCase()] || 0; }
function id_(p) { return (p || '') + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase(); }
function uuid_() {
  return (typeof Utilities !== 'undefined' && Utilities.getUuid) ? Utilities.getUuid() : id_('T') + Math.random().toString(36).slice(2);
}
function pad_(n) { return (n < 10 ? '0' : '') + n; }
function tz_() { return settings_()['site.timezone'] || 'America/Vancouver'; }

/** Current date-time in the shop time zone, "YYYY-MM-DD HH:mm:ss". */
function nowLocal_() {
  var d = new Date(), tz = tz_();
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) return Utilities.formatDate(d, tz, 'yyyy-MM-dd HH:mm:ss');
  var p = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
  return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
}
/** "YYYY-MM-DD HH:mm[:ss]" → minutes (shop-local clock, no time zone maths needed). */
function toMin_(s) {
  s = String(s || '');
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) / 60000;
}
function fromMin_(min) {
  var d = new Date(min * 60000);
  return d.getUTCFullYear() + '-' + pad_(d.getUTCMonth() + 1) + '-' + pad_(d.getUTCDate()) + ' ' + pad_(d.getUTCHours()) + ':' + pad_(d.getUTCMinutes());
}
function addDays_(date, n) { return fromMin_(toMin_(date) + n * 1440).slice(0, 10); }
function isDate_(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')); }
function normTime_(t) {
  var m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m || +m[1] > 23 || +m[2] > 59) return '';
  return pad_(+m[1]) + ':' + m[2];
}
/** First date still in the main sheet (older punches and requests are in the archive). */
function archiveCutoff_() {
  var months = Math.max(1, num_('archive.months', 6)), d = nowLocal_().slice(0, 10).split('-');
  var dt = new Date(Date.UTC(+d[0], +d[1] - 1 - months, +d[2]));
  return dt.getUTCFullYear() + '-' + pad_(dt.getUTCMonth() + 1) + '-' + pad_(dt.getUTCDate());
}
function needLiveRange_(p) {
  var cut = archiveCutoff_();
  if (p.from < cut) throw err_('Attendance older than ' + num_('archive.months', 6) + ' months (before ' + cut + ') has been moved to the archive spreadsheet. Choose a later date.');
}
function needRange_(p, maxDays) {
  if (!isDate_(p.from) || !isDate_(p.to) || p.from > p.to) throw err_('Choose a valid date range.');
  if ((toMin_(p.to) - toMin_(p.from)) / 1440 > (maxDays || 93)) throw err_('Date range is too long.');
}
function byKey_(k) { return function (a, b) { return a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0; }; }

function audit_(u, action, details) {
  append_('Audit', { id: id_('A'), time: nowLocal_(), userId: u ? u.id : '', action: action, details: typeof details === 'string' ? details : JSON.stringify(details || {}) });
}
function notify_(uid, text) {
  if (!uid) return;
  append_('Notifications', { id: id_('N'), userId: uid, text: text, created: nowLocal_(), read: 'FALSE' });
}
function notifyRole_(minRole, text, exceptId, about) {
  activeUsers_().forEach(function (x) { if (rank_(x.role) >= ROLE_RANK[minRole] && x.id !== exceptId && (!about || sharesStore_(x, about))) notify_(x.id, text); });
}

/* =================================================================
 * Multi-store access (only active when multistore.enabled = TRUE)
 * Users.stores: blank or ALL = every store; otherwise a comma list of store names.
 * ================================================================= */
function multi_() { return on_('multistore.enabled'); }
function userStores_(u) { var s = String((u && u.stores) || '').trim(); return (!s || /^all$/i.test(s)) ? null : list_(s); }
function allStores_(u) { return !multi_() || userStores_(u) === null; }
function myStores_(u) { var l = userStores_(u); return l === null ? stores_() : l; }
function canStore_(u, store) { if (!multi_() || !store) return true; var l = userStores_(u); return l === null || l.indexOf(store) >= 0; }
/** Shared store between two people (always true in single-store mode). */
function sharesStore_(a, b) {
  if (!multi_()) return true;
  var la = userStores_(a), lb = userStores_(b);
  if (la === null || lb === null) return true;
  return la.some(function (x) { return lb.indexOf(x) >= 0; });
}
/** The store the caller is looking at: '' = every store they can see. */
function scope_(p, u) {
  if (!multi_()) return '';
  var s = String(p.store || '').trim();
  if (s) { if (!canStore_(u, s)) throw err_('You do not have access to ' + s + '.'); return s; }
  var l = userStores_(u);
  return l && l.length === 1 ? l[0] : '';
}
/** Is an item with this store visible for this scope? */
function inScope_(u, scope, store) { if (!multi_()) return true; return scope ? store === scope : canStore_(u, store); }
/** Is this person part of the store(s) being viewed? */
function personInScope_(viewer, x, scope) {
  if (!multi_()) return true;
  var l = userStores_(x);
  if (l === null && rank_(x.role) >= 3 && x.id !== viewer.id && (scope || !allStores_(viewer))) return false; // owners stay out of store staff lists
  if (scope) return l === null || l.indexOf(scope) >= 0;
  return sharesStore_(viewer, x);
}

/* =================================================================
 * Users, login, sessions
 * ================================================================= */
function users_() {
  var rows = read_('Users'), changed = false;
  rows.forEach(function (u) {
    if (!u.id && u.name) { u.id = id_('U'); update_('Users', u); changed = true; } // rows typed straight into the sheet
  });
  if (changed) rows = read_('Users');
  return rows.filter(function (u) { return u.id && u.name; });
}
function isActive_(u) { return u && (u.active === '' || isTrue_(u.active)); }
function activeUsers_() { return users_().filter(isActive_); }
function userById_(id) { if (!id) return null; return users_().filter(function (u) { return u.id === id; })[0] || null; }
function nameOf_(id) { var u = userById_(id); return u ? u.name : ''; }
function roleOf_(u) { var r = String(u.role || 'staff').toLowerCase(); return ROLE_RANK[r] ? r : 'staff'; }
function pub_(u) {
  return u ? { id: u.id, name: u.name, role: roleOf_(u), phone: u.phone || '', active: isActive_(u), hasPin: !!u.pin, created: u.created || '', stores: userStores_(u), showHours: isTrue_(u.showHours), hasDevice: !!u.deviceId, deviceInfo: u.deviceInfo || '', deviceSince: u.deviceSince || '' } : null;
}

function hash_(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s);
  return b.map(function (x) { x = (x < 0 ? x + 256 : x).toString(16); return x.length < 2 ? '0' + x : x; }).join('');
}
function makeSecret_(plain) { var salt = uuid_().replace(/-/g, '').slice(0, 10); return 'sha256$' + salt + '$' + hash_(salt + plain); }
function checkSecret_(stored, plain) {
  stored = String(stored || ''); plain = String(plain || '');
  if (!stored || !plain) return false;
  if (stored.indexOf('sha256$') === 0) { var p = stored.split('$'); return hash_(p[1] + plain) === p[2]; }
  return stored === plain; // plain text typed into the sheet; upgraded to a hash on first use
}

function login_(p) {
  var name = String(p.name || '').trim().toLowerCase(), pw = String(p.password || '');
  var u = users_().filter(function (x) { return String(x.name).trim().toLowerCase() === name; })[0];
  if (!u || !isActive_(u) || !checkSecret_(u.password, pw)) throw err_('Wrong name or password.');
  if (String(u.password).indexOf('sha256$') !== 0) { u.password = makeSecret_(pw); update_('Users', u); }
  var token = uuid_();
  append_('Sessions', { token: token, userId: u.id, expires: String(Date.now() + num_('session.hours', 720) * 3600000), device: String(p.device || '').slice(0, 80) });
  audit_(u, 'login', '');
  return { token: token, user: pub_(u), config: config_(u) };
}

function logout_(p, u, req) {
  var s = read_('Sessions').filter(function (x) { return x.token === req.token; })[0];
  if (s) { s.expires = '0'; update_('Sessions', s); }
  return { ok: true };
}

function auth_(token) {
  if (!token) throw err_('Please log in.', 'auth');
  var s = read_('Sessions').filter(function (x) { return x.token === token; })[0];
  if (!s || Number(s.expires) < Date.now()) throw err_('Your login expired. Please log in again.', 'auth');
  var u = userById_(s.userId);
  if (!u || !isActive_(u)) throw err_('This account is turned off.', 'auth');
  u.role = roleOf_(u);
  return u;
}

function config_(u) {
  var s = settings_();
  var c = {
    siteName: s['site.name'] || 'Haze', timezone: tz_(), now: nowLocal_(), version: HAZE_VERSION, modules: {},
    whatsapp: String(s['whatsapp.number'] || '').replace(/\D/g, ''), stores: stores_(), storeInfo: storeInfo_(), positions: list_(s['schedule.positions']),
    shopOpen: s['shop.open'], shopClose: s['shop.close'],
    perms: { supervisorAssign: on_('supervisor.canAssignShifts'), supervisorSwaps: on_('supervisor.canApproveSwaps'), mobileClock: on_('clock.allowMobile') },
    multistore: multi_(), myStores: multi_() ? myStores_(u) : [], allStores: allStores_(u), archiveMonths: num_('archive.months', 6),
    requireLocation: on_('clock.requireLocation'),
    salesShifts: list_(s['sales.shifts']), annTags: list_(s['ann.tags']),
    deviceLock: on_('clock.deviceLock'), punchPhoto: on_('clock.photo'), photoKeepMonths: num_('clock.photoKeepMonths', 6),
    features: { scheduleManagement: on_('feature.scheduleManagement'), approvals: on_('feature.approvals'), punchRequests: on_('feature.punchRequests'), timeOff: on_('feature.timeOff'), whatsapp: on_('transfer.whatsapp') },
    staffPages: { mySchedule: on_('staff.mySchedule'), myAttendance: canSeeHours_(u), shiftRequests: on_('staff.shiftRequests'), availability: on_('staff.availability') }
  };
  Object.keys(s).forEach(function (k) { if (k.indexOf('module.') === 0) c.modules[k.slice(7)] = isTrue_(s[k]); });
  return c;
}

function canSeeHours_(u) { return on_('staff.myAttendance') || isTrue_(u && u.showHours); }

function changePassword_(p, u) {
  if (!checkSecret_(u.password, p.old)) throw err_('Current password is wrong.');
  if (String(p.password || '').length < 4) throw err_('New password must be at least 4 characters.');
  u.password = makeSecret_(String(p.password)); update_('Users', u);
  audit_(u, 'account.password', '');
  return { ok: true };
}

function usersNames_(p, u) {
  var sc = scope_(p, u);
  return activeUsers_().filter(function (x) { return personInScope_(u, x, sc); }).map(function (x) { return { id: x.id, name: x.name, role: roleOf_(x), stores: userStores_(x) }; }).sort(byKey_('name'));
}
function usersList_(p, u) { return users_().filter(function (x) { return sharesStore_(u, x); }).map(pub_).sort(byKey_('name')); }

function usersSave_(p, me) {
  var all = users_();
  var u = p.id ? all.filter(function (x) { return x.id === p.id; })[0] : null;
  if (p.id && !u) throw err_('User not found.');
  var name = String(p.name || '').trim();
  if (!name) throw err_('Name is required.');
  if (all.some(function (x) { return x.id !== p.id && String(x.name).trim().toLowerCase() === name.toLowerCase(); })) throw err_('Another account already uses that name.');
  var role = String(p.role || 'staff').toLowerCase();
  if (!ROLE_RANK[role]) throw err_('Role must be staff, supervisor or manager.');
  if (u && u.id === me.id && (role !== 'manager' || p.active === false)) throw err_('You cannot remove your own manager access.');
  // store access
  var storesVal = u ? (u.stores || '') : '';
  if (p.stores !== undefined) {
    var want = p.stores === 'ALL' || (Array.isArray(p.stores) && p.stores.indexOf('ALL') >= 0) ? 'ALL' : (Array.isArray(p.stores) ? p.stores : list_(p.stores));
    var known = stores_();
    if (want !== 'ALL') want.forEach(function (s) { if (known.indexOf(s) < 0) throw err_('Unknown store: ' + s); });
    if (multi_()) {
      if (want === 'ALL' && !allStores_(me)) throw err_('Only an all-stores manager can give access to every store.');
      if (want !== 'ALL') {
        if (!want.length) throw err_('Choose at least one store.');
        want.forEach(function (s) { if (!canStore_(me, s)) throw err_('You do not manage ' + s + '.'); });
      }
    }
    storesVal = want === 'ALL' ? 'ALL' : want.join(', ');
  }
  if (multi_() && u && !sharesStore_(me, u)) throw err_('That person is not in your store.');
  if (multi_() && u && !allStores_(me) && userStores_(u) === null) throw err_('Only an all-stores manager can edit this account.');
  var isNew = !u;
  if (isNew) {
    if (String(p.password || '').length < 4) throw err_('Set a password of at least 4 characters.');
    u = { id: id_('U'), created: nowLocal_() };
  }
  u.name = name; u.role = role; u.phone = String(p.phone || '').trim(); u.active = p.active === false ? 'FALSE' : 'TRUE'; u.stores = storesVal;
  if (p.showHours !== undefined) u.showHours = p.showHours ? 'TRUE' : 'FALSE';
  if (p.resetDevice) { u.deviceId = ''; u.deviceInfo = ''; u.deviceSince = ''; }
  if (p.password) { if (String(p.password).length < 4) throw err_('Password must be at least 4 characters.'); u.password = makeSecret_(String(p.password)); }
  if (p.clearPin) u.pin = '';
  if (p.pin) {
    var pin = String(p.pin).trim();
    if (!/^\d{4,6}$/.test(pin)) throw err_('PIN must be 4–6 digits.');
    if (all.some(function (x) { return x.id !== u.id && x.pin && checkSecret_(x.pin, pin); })) throw err_('That PIN is already used by someone else.');
    u.pin = makeSecret_(pin);
  }
  if (isNew) append_('Users', u); else update_('Users', u);
  audit_(me, isNew ? 'users.create' : 'users.update', { target: u.id, name: name, role: role, active: u.active, passwordChanged: !!p.password, pinChanged: !!(p.pin || p.clearPin), deviceReset: !!p.resetDevice });
  return pub_(u);
}

function settingsGet_() {
  var rows = read_('Settings'), seen = {}, out = [];
  rows.forEach(function (r) { if (r.key && RETIRED_SETTINGS.indexOf(r.key) < 0) { seen[r.key] = 1; out.push({ key: r.key, value: r.value, description: r.description }); } });
  DEFAULT_SETTINGS.forEach(function (d) { if (!seen[d[0]]) out.push({ key: d[0], value: d[1], description: d[2] }); });
  return out;
}
function settingsSave_(p, u) {
  if (multi_() && !allStores_(u)) throw err_('Only an all-stores manager can change settings.');
  var vals = p.values || {}, rows = read_('Settings'), changed = [];
  Object.keys(vals).forEach(function (k) {
    var v = String(vals[k] == null ? '' : vals[k]).trim();
    var r = rows.filter(function (x) { return x.key === k; })[0];
    if (r) { if (r.value !== v) { r.value = v; update_('Settings', r); changed.push(k); } }
    else {
      var d = DEFAULT_SETTINGS.filter(function (x) { return x[0] === k; })[0];
      append_('Settings', { key: k, value: v, description: d ? d[2] : '' }); changed.push(k);
    }
  });
  if (changed.length) audit_(u, 'settings.save', { keys: changed });
  return { changed: changed, config: config_(u) };
}

/* =================================================================
 * Notifications & posts
 * ================================================================= */
function notifList_(p, u) {
  var mine = read_('Notifications').filter(function (n) { return n.userId === u.id; }).sort(byKey_('created')).reverse().slice(0, 60);
  var res = { items: mine.map(function (n) { return { id: n.id, text: n.text, created: n.created, read: isTrue_(n.read) }; }), reminders: [] };
  res.unread = res.items.filter(function (n) { return !n.read; }).length;
  if (on_('module.schedule')) {
    var nowM = toMin_(nowLocal_());
    shifts_().filter(function (s) {
      var st = toMin_(s.date + ' ' + s.start);
      return s.userId === u.id && s.status === 'published' && st > nowM && st - nowM <= 1440;
    }).sort(byKey_('date')).forEach(function (s) { res.reminders.push(shiftOut_(s)); });
  }
  return res;
}
function notifRead_(p, u) {
  read_('Notifications').filter(function (n) { return n.userId === u.id && !isTrue_(n.read); }).forEach(function (n) { n.read = 'TRUE'; update_('Notifications', n); });
  return { ok: true };
}

var POST_KINDS = { announcement: 'Announcement', instruction: 'Shift instruction', handover: 'Handover note', incident: 'Incident report' };
function postsList_(p, u) {
  var sc = scope_(p, u);
  return read_('Posts').filter(function (x) { return (!p.kind || x.kind === p.kind) && (!x.store || inScope_(u, sc, x.store)); }).sort(byKey_('created')).reverse().slice(0, 80)
    .map(function (x) { return { id: x.id, kind: x.kind, kindLabel: POST_KINDS[x.kind] || x.kind, text: x.text, by: nameOf_(x.by), created: x.created, store: x.store || '' }; });
}
function postsCreate_(p, u) {
  var kind = POST_KINDS[p.kind] ? p.kind : 'announcement';
  var text = String(p.text || '').trim();
  if (!text) throw err_('Write something first.');
  var store = scope_(p, u);
  if (multi_() && !store && !allStores_(u)) throw err_('Choose which store this is for.');
  var rec = { id: id_('PO'), kind: kind, text: text.slice(0, 2000), by: u.id, created: nowLocal_(), store: store };
  append_('Posts', rec);
  var short = (store ? '[' + store + '] ' : '') + (text.length > 80 ? text.slice(0, 80) + '…' : text);
  var reach = function (x) { return !store || canStore_(x, store); };
  if (kind === 'announcement' || kind === 'instruction') {
    activeUsers_().forEach(function (x) { if (x.id !== u.id && reach(x)) notify_(x.id, POST_KINDS[kind] + ' from ' + u.name + ': ' + short); });
  } else if (kind === 'incident') {
    activeUsers_().forEach(function (x) { if (x.id !== u.id && rank_(x.role) >= 3 && reach(x)) notify_(x.id, 'Incident report from ' + u.name + ': ' + short); });
  }
  audit_(u, 'posts.create', { kind: kind });
  return { id: rec.id };
}

/* =================================================================
 * MODULE: Product transfer
 * ================================================================= */
function storeRows_() { return read_('Stores').filter(function (r) { return r.name; }); }
function storeOut_(r) {
  return { name: r.name, active: r.active === '' || isTrue_(r.active), open24: isTrue_(r.open24), open: r.open || '', close: r.close || '',
    phone: r.phone || '', email: r.email || '', address: r.address || '', whatsapp: String(r.whatsapp || '').replace(/\D/g, ''),
    lat: r.lat === '' || r.lat == null ? '' : Number(r.lat), lng: r.lng === '' || r.lng == null ? '' : Number(r.lng), radius: Number(r.radius) || num_('clock.defaultRadius', 150) };
}
function storeInfo_() { return storeRows_().map(storeOut_); }
function storesList_() { return storeInfo_(); }
function storesSave_(p, u) {
  var name = String(p.name || '').trim();
  if (!name) throw err_('Store name is required.');
  var rows = storeRows_(), row = rows.filter(function (r) { return r.name === p.original || (!p.original && r.name === name); })[0];
  if (p.original && !row) throw err_('Store not found.');
  if (!p.original && row) throw err_('A store with that name already exists.');
  if (!row && multi_() && !allStores_(u)) throw err_('Only an all-stores manager can add stores.');
  if (row && !canStore_(u, row.name)) throw err_('You do not manage ' + row.name + '.');
  if (row && name !== row.name) throw err_('Store names cannot be changed after they are created (old records use the name). Turn this store off and add a new one instead.');
  var open24 = !!p.open24, op = normTime_(p.open), cl = normTime_(p.close);
  if (!open24 && (!op || !cl)) throw err_('Enter opening and closing times, or choose Open 24 hours.');
  if (!open24 && op === cl) throw err_('Opening and closing time cannot be the same. Choose Open 24 hours instead.');
  var email = String(p.email || '').trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err_('That email address does not look right.');
  var rec = row || {};
  rec.name = name; rec.active = p.active === false ? 'FALSE' : 'TRUE'; rec.open24 = open24 ? 'TRUE' : 'FALSE';
  rec.open = open24 ? '' : op; rec.close = open24 ? '' : cl;
  rec.phone = String(p.phone || '').trim(); rec.email = email; rec.address = String(p.address || '').trim();
  rec.whatsapp = String(p.whatsapp || '').replace(/\D/g, '');
  var la = String(p.lat == null ? '' : p.lat).trim(), lo = String(p.lng == null ? '' : p.lng).trim();
  if (la || lo) {
    if (isNaN(+la) || isNaN(+lo) || Math.abs(+la) > 90 || Math.abs(+lo) > 180 || !la || !lo) throw err_('Enter a valid latitude (−90 to 90) and longitude (−180 to 180), or use "Use my current location".');
    rec.lat = String(Math.round(+la * 1e6) / 1e6); rec.lng = String(Math.round(+lo * 1e6) / 1e6);
  } else { rec.lat = ''; rec.lng = ''; }
  var rad = String(p.radius == null ? '' : p.radius).trim();
  if (rad && (isNaN(+rad) || +rad < 30 || +rad > 5000)) throw err_('Allowed distance must be between 30 and 5000 metres.');
  rec.radius = rad ? String(Math.round(+rad)) : '';
  if (row) update_('Stores', rec); else append_('Stores', rec);
  audit_(u, row ? 'stores.update' : 'stores.create', { name: name });
  return storeOut_(rec);
}
function stores_() {
  return read_('Stores').filter(function (r) { return r.name && (r.active === '' || isTrue_(r.active)); }).map(function (r) { return r.name; });
}
function rand_(n) { var c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = ''; for (var i = 0; i < n; i++) s += c.charAt(Math.floor(Math.random() * c.length)); return s; }
function trOut_(t) {
  var items = []; try { items = JSON.parse(t.items || '[]'); } catch (e) {}
  return { id: t.id, code: t.code, from: t.from, to: t.to, items: items, notes: t.notes, status: t.status,
    createdBy: nameOf_(t.createdBy), createdById: t.createdBy, createdAt: t.createdAt, receivedBy: nameOf_(t.receivedBy), receivedAt: t.receivedAt };
}
/** Cartons / singles of an item (older transfers stored a single qty, shown as singles). */
function itemQty_(i) { return { cartons: Number(i.cartons) || 0, singles: Number(i.singles) || (i.cartons === undefined ? Number(i.qty) || 0 : 0) }; }
function qtyText_(i) {
  var q = itemQty_(i), parts = [];
  if (q.cartons) parts.push(q.cartons + ' carton' + (q.cartons === 1 ? '' : 's'));
  if (q.singles) parts.push(q.singles + ' single' + (q.singles === 1 ? '' : 's'));
  return parts.join(' + ') || '0';
}
/** Sends a transfer email to a store, if it has an email address. Returns the address used, or ''. */
function trEmail_(storeName, t, kind) {
  if (!on_('transfer.emailStores') || typeof MailApp === 'undefined') return '';
  var st = storeRows_().filter(function (r) { return r.name === storeName; })[0];
  var to = st && String(st.email || '').trim();
  if (!to) return '';
  var items = []; try { items = JSON.parse(t.items || '[]'); } catch (e) {}
  var esc = function (x) { return String(x == null ? '' : x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var site = settings_()['site.name'] || 'Haze';
  var subject = kind === 'received' ? site + ' transfer ' + t.code + ' was received at ' + t.to : site + ' transfer ' + t.code + ': ' + t.from + ' → ' + t.to;
  var lines = items.map(function (i) { return '• ' + i.name + ': ' + qtyText_(i); });
  var body = (kind === 'received' ? 'Transfer ' + t.code + ' was received at ' + t.to + ' by ' + nameOf_(t.receivedBy) + ' on ' + t.receivedAt + '.'
    : 'A product transfer is on its way to ' + t.to + '.\n\nCode: ' + t.code + '\nFrom: ' + t.from + '\nTo: ' + t.to + '\nSent by: ' + nameOf_(t.createdBy) + ' on ' + t.createdAt) +
    '\n\nProducts:\n' + lines.join('\n') + (t.notes ? '\n\nNotes: ' + t.notes : '') +
    (kind === 'received' ? '' : '\n\nWhen it arrives, open the ' + site + ' app → Transfers → enter the code ' + t.code + ' → Receive.');
  var html = '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1d1a24">' +
    '<h2 style="margin:0 0 6px">' + esc(kind === 'received' ? 'Transfer received' : 'Incoming product transfer') + '</h2>' +
    '<div style="font-size:28px;font-weight:bold;letter-spacing:2px;color:#6b4eff;margin:10px 0">' + esc(t.code) + '</div>' +
    '<p>' + esc(t.from) + ' → <b>' + esc(t.to) + '</b><br>Sent by ' + esc(nameOf_(t.createdBy)) + ', ' + esc(t.createdAt) +
    (kind === 'received' ? '<br>Received by ' + esc(nameOf_(t.receivedBy)) + ', ' + esc(t.receivedAt) : '') + '</p>' +
    '<table cellpadding="6" style="border-collapse:collapse;border:1px solid #ddd"><tr style="background:#f4f2f7"><th align="left">Product</th><th align="right">Cartons</th><th align="right">Singles</th></tr>' +
    items.map(function (i) { var q = itemQty_(i); return '<tr><td style="border-top:1px solid #ddd">' + esc(i.name) + '</td><td align="right" style="border-top:1px solid #ddd">' + esc(q.cartons) + '</td><td align="right" style="border-top:1px solid #ddd">' + esc(q.singles) + '</td></tr>'; }).join('') + '</table>' +
    (t.notes ? '<p>Notes: ' + esc(t.notes) + '</p>' : '') +
    (kind === 'received' ? '' : '<p>When it arrives: open the ' + esc(site) + ' app → Transfers → enter <b>' + esc(t.code) + '</b> → Receive.</p>') + '</div>';
  try { MailApp.sendEmail({ to: to, subject: subject, body: body, htmlBody: html, name: site }); return to; }
  catch (e) { audit_(null, 'transfer.emailFailed', { code: t.code, to: to, error: String(e && e.message || e) }); return ''; }
}

function trCreate_(p, u) {
  var from = String(p.from || '').trim(), to = String(p.to || '').trim();
  if (!from || !to) throw err_('Choose both stores.');
  if (from === to) throw err_('"From" and "To" must be different stores.');
  var whole = function (v) { var n = Math.floor(Number(v) || 0); return n > 0 ? n : 0; };
  var items = (p.items || []).map(function (i) { return { name: String(i.name || '').trim(), cartons: whole(i.cartons), singles: whole(i.singles) }; })
    .filter(function (i) { return i.name || i.cartons || i.singles; });
  if (items.some(function (i) { return !i.name; })) throw err_('Every row needs a product name.');
  if (items.some(function (i) { return !i.cartons && !i.singles; })) throw err_('Enter cartons or singles for every product.');
  if (!items.length) throw err_('Add at least one product with cartons or singles.');
  var codes = {}; read_('Transfers').forEach(function (t) { codes[t.code] = 1; });
  var code; do { code = 'HZ-' + rand_(5); } while (codes[code]);
  var t = { id: id_('TR'), code: code, from: from, to: to, items: JSON.stringify(items), notes: String(p.notes || '').slice(0, 500),
    status: 'sent', createdBy: u.id, createdAt: nowLocal_(), receivedBy: '', receivedAt: '' };
  append_('Transfers', t);
  var mailed = trEmail_(to, t, 'created');
  audit_(u, 'transfer.create', { code: code, emailed: mailed });
  var out = trOut_(t); out.emailedTo = mailed;
  return out;
}
/** The transfer list is shared by all shops, in single- and multi-store mode. */
function trList_(p) {
  return read_('Transfers').filter(function (t) {
    return t.id && (!p.status || t.status === p.status) && (!p.filterStore || t.from === p.filterStore || t.to === p.filterStore);
  }).sort(byKey_('createdAt')).reverse().slice(0, Number(p.limit) || 200).map(trOut_);
}
function findTransfer_(code) {
  code = String(code || '').trim().toUpperCase().replace(/\s/g, '');
  if (code && code.indexOf('HZ-') !== 0) code = 'HZ-' + (code.length === 7 && code.indexOf('HZ') === 0 ? code.slice(2) : code);
  return read_('Transfers').filter(function (t) { return t.code === code; })[0] || null;
}
/** Staff can open a transfer only if they know its code. */
function trLookup_(p, u) {
  var t = findTransfer_(p.code);
  if (!t) throw err_('No transfer found with that code. Check the code and try again.');
  audit_(u, 'transfer.view', { code: t.code });
  return trOut_(t);
}
function trReceive_(p, u) {
  var t = findTransfer_(p.code);
  if (!t) throw err_('No transfer found with that code.');
  if (t.status === 'received') throw err_('Already received on ' + t.receivedAt + ' by ' + nameOf_(t.receivedBy) + '.');
  if (t.status === 'cancelled') throw err_('That transfer was cancelled.');
  t.status = 'received'; t.receivedBy = u.id; t.receivedAt = nowLocal_();
  update_('Transfers', t);
  if (t.createdBy !== u.id) notify_(t.createdBy, 'Transfer ' + t.code + ' was received at ' + t.to + ' by ' + u.name + '.');
  var mailed = on_('transfer.emailOnReceive') ? trEmail_(t.from, t, 'received') : '';
  audit_(u, 'transfer.receive', { code: t.code, emailed: mailed });
  return trOut_(t);
}
function trCancel_(p, u) {
  var t = read_('Transfers').filter(function (x) { return x.id === p.id; })[0];
  if (!t) throw err_('Transfer not found.');
  if (t.createdBy !== u.id && rank_(u.role) < 3) throw err_('Only the sender or a manager can cancel.');
  if (t.status !== 'sent') throw err_('Only transfers that are not yet received can be cancelled.');
  t.status = 'cancelled'; update_('Transfers', t);
  audit_(u, 'transfer.cancel', { code: t.code });
  return trOut_(t);
}

/* =================================================================
 * MODULE: Schedule — shifts
 * ================================================================= */
function shifts_() { return read_('Shifts').filter(function (s) { return s.id && s.status !== 'deleted'; }); }
function shiftById_(id) { return shifts_().filter(function (s) { return s.id === id; })[0] || null; }
function shiftStartMin_(s) { return toMin_(s.date + ' ' + s.start); }
function shiftEndMin_(s) { var a = toMin_(s.date + ' ' + s.start), b = toMin_(s.date + ' ' + s.end); return b <= a ? b + 1440 : b; }
function shiftOut_(s) {
  return { id: s.id, date: s.date, start: s.start, end: s.end, userId: s.userId, userName: nameOf_(s.userId), position: s.position,
    notes: s.notes, status: s.status, minutes: shiftEndMin_(s) - shiftStartMin_(s), store: s.store || '' };
}
function overlap_(userId, sh, excl) {
  if (!userId) return null;
  var a = shiftStartMin_(sh), b = shiftEndMin_(sh);
  return shifts_().filter(function (s) {
    return s.userId === userId && s.status !== 'cancelled' && (excl || []).indexOf(s.id) < 0 &&
      Math.abs(toMin_(s.date) - toMin_(sh.date)) <= 1440 && shiftStartMin_(s) < b && shiftEndMin_(s) > a;
  })[0] || null;
}
function canAssign_(u) { return rank_(u.role) >= 3 || (rank_(u.role) === 2 && on_('supervisor.canAssignShifts')); }

function approvedReqs_(type) {
  return read_('Requests').filter(function (r) { return r.type === type && r.status === 'approved'; }).map(function (r) {
    var d = {}; try { d = JSON.parse(r.data || '{}'); } catch (e) {}
    return { id: r.id, userId: r.userId, data: d, reviewedAt: r.reviewedAt, created: r.created };
  });
}
function availability_() {
  var out = {};
  approvedReqs_('availability').sort(byKey_('reviewedAt')).forEach(function (r) {
    var o = out[r.userId] = out[r.userId] || { weekly: null, temporary: [] };
    if (r.data.kind === 'temporary') o.temporary.push({ from: r.data.from, to: r.data.to, weekly: r.data.weekly, note: r.data.note });
    else o.weekly = r.data.weekly;
  });
  return out;
}

function schedList_(p, u) {
  needRange_(p, 62);
  var sc = scope_(p, u);
  var all = shifts_().filter(function (s) { return s.date >= p.from && s.date <= p.to; });
  var team = rank_(u.role) >= 2 && !p.mine;
  if (!team && rank_(u.role) < 2 && !on_('staff.mySchedule') && !on_('staff.shiftRequests')) throw err_('My Schedule is switched off.');
  var list = team ? all.filter(function (s) { return inScope_(u, sc, s.store); })
    : all.filter(function (s) { return s.status === 'published' && (s.userId === u.id || (!s.userId && canStore_(u, s.store))); });
  var res = { shifts: list.map(shiftOut_).sort(function (a, b) { return (a.date + a.start) < (b.date + b.start) ? -1 : 1; }) };
  if (team) {
    res.users = activeUsers_().filter(function (x) { return personInScope_(u, x, sc); }).map(pub_).sort(byKey_('name'));
    res.store = sc;
    res.timeOff = approvedReqs_('time_off').filter(function (r) { return r.data.from <= p.to && r.data.to >= p.from; })
      .map(function (r) { return { userId: r.userId, name: nameOf_(r.userId), from: r.data.from, to: r.data.to, reason: r.data.reason }; });
    res.availability = availability_();
  }
  return res;
}

function schedUserShifts_(p) {
  var today = nowLocal_().slice(0, 10), until = addDays_(today, 35);
  return shifts_().filter(function (s) { return s.userId === p.userId && s.status === 'published' && s.date >= today && s.date <= until; })
    .sort(byKey_('date')).map(function (s) { return { id: s.id, date: s.date, start: s.start, end: s.end, position: s.position, store: s.store || '' }; });
}

function schedSave_(p, u) {
  if (!canAssign_(u)) throw err_('You are not allowed to assign shifts.');
  var old = p.id ? shiftById_(p.id) : null;
  if (p.id && !old) throw err_('Shift not found.');
  if (old && old.status === 'cancelled') throw err_('That shift was cancelled.');
  var date = String(p.date || ''), start = normTime_(p.start), end = normTime_(p.end);
  if (!isDate_(date)) throw err_('Choose a date.');
  if (!start || !end) throw err_('Enter start and end times as HH:mm.');
  if (start === end) throw err_('Start and end cannot be the same.');
  var userId = String(p.userId || '');
  if (userId && !userById_(userId)) throw err_('Employee not found.');
  var store = '';
  if (multi_()) {
    store = String(p.store || (old && old.store) || '').trim();
    if (!store) throw err_('Choose the store for this shift.');
    if (stores_().indexOf(store) < 0) throw err_('Unknown store: ' + store);
    if (!canStore_(u, store) || (old && !canStore_(u, old.store))) throw err_('You do not manage ' + store + '.');
    if (userId && !canStore_(userById_(userId), store)) throw err_(nameOf_(userId) + ' is not assigned to ' + store + '. Add the store to their account first.');
  }
  var rec = old || { id: id_('SH'), status: p.publish ? 'published' : 'draft', createdBy: u.id };
  rec.store = store;
  var oldUser = old ? old.userId : '';
  var changedTime = old && (old.date !== date || old.start !== start || old.end !== end);
  rec.date = date; rec.start = start; rec.end = end; rec.userId = userId;
  rec.position = String(p.position || '').trim(); rec.notes = String(p.notes || '').trim().slice(0, 500);
  if (p.publish && rec.status === 'draft') rec.status = 'published';
  var clash = overlap_(userId, rec, [rec.id]);
  if (clash) throw err_(nameOf_(userId) + ' already has an overlapping shift on ' + clash.date + ' (' + clash.start + '–' + clash.end + ').');
  rec.updatedAt = nowLocal_();
  if (old) update_('Shifts', rec); else append_('Shifts', rec);

  if (rec.status === 'published') {
    var label = date + ' ' + start + '–' + end + (store ? ' at ' + store : '');
    if (userId && userId !== oldUser) notify_(userId, 'You were assigned a shift: ' + label + (rec.position ? ' (' + rec.position + ')' : '') + '.');
    else if (userId && changedTime) notify_(userId, 'Your shift changed: now ' + label + '.');
    if (oldUser && oldUser !== userId) notify_(oldUser, 'Your shift on ' + old.date + ' ' + old.start + '–' + old.end + ' was reassigned.');
  }
  var created = 0, skipped = [];
  var reps = Math.min(12, Math.max(0, parseInt(p.repeatWeeks, 10) || 0));
  if (!old && reps) {
    for (var i = 1; i <= reps; i++) {
      var copy = { id: id_('SH'), date: addDays_(date, 7 * i), start: start, end: end, userId: userId, position: rec.position, notes: rec.notes,
        status: rec.status, createdBy: u.id, updatedAt: nowLocal_(), store: store };
      if (overlap_(userId, copy, [])) { skipped.push(copy.date); continue; }
      append_('Shifts', copy); created++;
    }
  }
  audit_(u, old ? 'sched.update' : 'sched.create', { shift: rec.id, date: date, start: start, end: end, userId: userId, repeats: created });
  return { shift: shiftOut_(rec), repeated: created, skipped: skipped };
}

function schedCancel_(p, u) {
  if (!canAssign_(u)) throw err_('You are not allowed to change shifts.');
  var s = shiftById_(p.id);
  if (!s) throw err_('Shift not found.');
  if (!canStore_(u, s.store)) throw err_('You do not manage ' + s.store + '.');
  var wasPublished = s.status === 'published';
  s.status = wasPublished ? 'cancelled' : 'deleted'; s.updatedAt = nowLocal_();
  update_('Shifts', s);
  if (wasPublished && s.userId) notify_(s.userId, 'Your shift on ' + s.date + ' ' + s.start + '–' + s.end + ' was cancelled.');
  audit_(u, 'sched.cancel', { shift: s.id, date: s.date, userId: s.userId });
  return { ok: true };
}

function schedPublish_(p, u) {
  needRange_(p, 62);
  var n = 0, who = {}, sc = scope_(p, u);
  shifts_().filter(function (s) { return s.status === 'draft' && s.date >= p.from && s.date <= p.to && inScope_(u, sc, s.store); }).forEach(function (s) {
    s.status = 'published'; s.updatedAt = nowLocal_(); update_('Shifts', s); n++;
    if (s.userId) who[s.userId] = (who[s.userId] || 0) + 1;
  });
  Object.keys(who).forEach(function (id) { notify_(id, 'Your schedule for ' + p.from + ' to ' + p.to + ' was published (' + who[id] + ' shift' + (who[id] > 1 ? 's' : '') + ').'); });
  var openS = shifts_().filter(function (s) { return s.status === 'published' && !s.userId && s.date >= p.from && s.date <= p.to && inScope_(u, sc, s.store); });
  if (n && openS.length) activeUsers_().forEach(function (x) {
    var k = openS.filter(function (s) { return canStore_(x, s.store); }).length;
    if (rank_(x.role) === 1 && k) notify_(x.id, k + ' open shift' + (k > 1 ? 's are' : ' is') + ' available to request.');
  });
  audit_(u, 'sched.publish', { from: p.from, to: p.to, count: n });
  return { published: n };
}

function schedCopy_(p, u) {
  if (!isDate_(p.from) || !isDate_(p.to)) throw err_('Choose the weeks to copy.');
  var delta = Math.round((toMin_(p.to) - toMin_(p.from)) / 1440), end = addDays_(p.from, 6), copied = 0, skipped = 0, sc = scope_(p, u);
  shifts_().filter(function (s) { return s.status !== 'cancelled' && s.date >= p.from && s.date <= end && inScope_(u, sc, s.store); }).forEach(function (s) {
    var c = { id: id_('SH'), date: addDays_(s.date, delta), start: s.start, end: s.end, userId: s.userId, position: s.position, notes: s.notes,
      status: 'draft', createdBy: u.id, updatedAt: nowLocal_(), store: s.store || '' };
    if (overlap_(c.userId, c, [])) { skipped++; return; }
    append_('Shifts', c); copied++;
  });
  audit_(u, 'sched.copyWeek', { from: p.from, to: p.to, copied: copied });
  return { copied: copied, skipped: skipped };
}

/* =================================================================
 * MODULE: Schedule — attendance engine
 * ================================================================= */
function userPunches_(uid, includeVoided) {
  return read_('Punches').filter(function (p) { return p.userId === uid && (includeVoided || !isTrue_(p.voided)); }).sort(byKey_('time'));
}

/** Turns a user's punches into work sessions (in → breaks → out). */
function sessions_(punches, now) {
  var S = [], cur = null, nowM = toMin_(now), stale = num_('attendance.autoCloseHours', 16) * 60;
  punches.forEach(function (p) {
    var t = p.time;
    if (p.type === 'in') {
      if (cur) { cur.missingOut = true; S.push(cur); }
      cur = { date: t.slice(0, 10), in: t, inId: p.id, out: '', outId: '', breaks: [], onBreak: false, store: p.store || '' };
    } else if (p.type === 'out') {
      if (!cur) { S.push({ date: t.slice(0, 10), in: '', out: t, outId: p.id, breaks: [], orphanOut: true, store: p.store || '' }); return; }
      if (cur.onBreak) { var lb = cur.breaks[cur.breaks.length - 1]; lb.end = t; lb.autoEnded = true; cur.onBreak = false; }
      cur.out = t; cur.outId = p.id; S.push(cur); cur = null;
    } else if (p.type === 'break_start') {
      if (cur && !cur.onBreak) { cur.breaks.push({ start: t, end: '' }); cur.onBreak = true; }
    } else if (p.type === 'break_end') {
      if (cur && cur.onBreak) { cur.breaks[cur.breaks.length - 1].end = t; cur.onBreak = false; }
    }
  });
  if (cur) { if (nowM - toMin_(cur.in) > stale) cur.missingOut = true; else cur.open = true; S.push(cur); }
  S.forEach(function (s) {
    var end = s.out || (s.open ? now : '');
    s.elapsed = s.in && end ? Math.max(0, Math.round(toMin_(end) - toMin_(s.in))) : 0;
    s.breakMin = 0;
    s.breaks.forEach(function (b) {
      var be = b.end || (s.open ? now : '');
      b.minutes = be ? Math.max(0, Math.round(toMin_(be) - toMin_(b.start))) : 0;
      s.breakMin += b.minutes;
    });
    s.paid = Math.max(0, s.elapsed - s.breakMin); // hours worked = time on shift minus breaks
  });
  return S;
}

/** Day-by-day attendance with exceptions for one user. */
function days_(uid, from, to, store) {
  var now = nowLocal_(), nowM = toMin_(now), g = num_('attendance.graceMins', 5);
  var ss = sessions_(userPunches_(uid), now);
  var shifts = shifts_().filter(function (s) { return s.userId === uid && s.status === 'published' && s.date >= from && s.date <= to; });
  if (store && multi_()) {
    ss = ss.filter(function (x) { return x.store === store; });
    shifts = shifts.filter(function (x) { return x.store === store; });
  }
  var out = [];
  for (var d = from; d <= to; d = addDays_(d, 1)) {
    var day = { date: d, shifts: shifts.filter(function (s) { return s.date === d; }).sort(byKey_('start')).map(shiftOut_),
      sessions: ss.filter(function (s) { return s.date === d; }), exceptions: [], paid: 0, breakMin: 0, scheduled: 0 };
    day.sessions.forEach(function (s) { day.paid += s.paid; day.breakMin += s.breakMin; });
    day.shifts.forEach(function (sh) { day.scheduled += sh.minutes; });
    var real = day.sessions.filter(function (s) { return s.in; });
    day.shifts.forEach(function (sh, i) {
      var st = toMin_(d + ' ' + sh.start), en = st + sh.minutes, se = real[i];
      var label = sh.start + '–' + sh.end;
      if (!se) {
        if (nowM > en) day.exceptions.push({ type: 'absent', text: 'Absent: no punch-in for ' + label });
        else if (nowM > st + g) day.exceptions.push({ type: 'notin', text: 'Not punched in yet for ' + label });
        return;
      }
      var lateBy = Math.round(toMin_(se.in) - st);
      if (lateBy > g) day.exceptions.push({ type: 'late', minutes: lateBy, text: 'Late by ' + lateBy + ' min' });
      if (se.out) {
        var earlyBy = Math.round(en - toMin_(se.out));
        if (earlyBy > g) day.exceptions.push({ type: 'early', minutes: earlyBy, text: 'Left ' + earlyBy + ' min early' });
      }
    });
    if (real.length > day.shifts.length && day.shifts.length) day.exceptions.push({ type: 'extra', text: 'Extra punch-in without a matching shift' });
    if (real.length && !day.shifts.length) day.exceptions.push({ type: 'unscheduled', text: 'Worked without a scheduled shift' });
    day.sessions.forEach(function (s) {
      if (s.missingOut) day.exceptions.push({ type: 'missed', text: 'Missed punch-out (in at ' + s.in.slice(11, 16) + ')' });
      if (s.orphanOut) day.exceptions.push({ type: 'missed', text: 'Punch-out at ' + s.out.slice(11, 16) + ' without a punch-in' });
      // (break flags removed in v1.2)
    });
    out.push(day);
  }
  return out;
}

function clockState_(uid) {
  var now = nowLocal_(), nowM = toMin_(now), today = now.slice(0, 10);
  var ss = sessions_(userPunches_(uid), now);
  var open = ss.filter(function (s) { return s.open; })[0];
  var st = { state: 'out', since: '', now: now };
  if (open) { st.state = open.onBreak ? 'break' : 'in'; st.since = open.onBreak ? open.breaks[open.breaks.length - 1].start : open.in; st.inAt = open.in; st.session = open; st.store = open.store || ''; }
  else { var last = ss[ss.length - 1]; if (last && last.out) st.since = last.out; }
  var mine = shifts_().filter(function (s) { return s.userId === uid && s.status === 'published'; });
  var cur = mine.filter(function (s) { return shiftStartMin_(s) - 60 <= nowM && shiftEndMin_(s) >= nowM; }).sort(byKey_('start'))[0];
  var next = mine.filter(function (s) { return shiftStartMin_(s) > nowM; }).sort(function (a, b) { return shiftStartMin_(a) - shiftStartMin_(b); })[0];
  st.currentShift = cur ? shiftOut_(cur) : null;
  st.nextShift = next ? shiftOut_(next) : null;
  st.today = ss.filter(function (s) { return s.date === today || s.open; });
  st.todayPaid = 0; st.today.forEach(function (s) { st.todayPaid += s.paid; });
  st.mobileAllowed = on_('clock.allowMobile');
  st.multistore = multi_();
  st.missed = ss.filter(function (s) { return s.missingOut && toMin_(s.in) > nowM - 3 * 1440; }).map(function (s) { return s.in; });
  return st;
}

/* ---------- One phone per account ---------- */
function deviceCheck_(u, dev) {
  if (!on_('clock.deviceLock')) return;
  var id = String((dev && dev.id) || '').trim();
  if (id.length < 16) throw err_('This phone could not be identified. Update the app (close and reopen it) and try again.', 'device');
  var other = users_().filter(function (x) { return x.id !== u.id && x.deviceId === id && isActive_(x); })[0];
  if (other) throw err_('This phone is registered to ' + other.name + '. Each phone can only punch for one person. Use your own phone, or ask a manager.', 'device');
  if (!u.deviceId) {
    var fresh = userById_(u.id);
    fresh.deviceId = id; fresh.deviceInfo = String((dev && dev.info) || '').slice(0, 80); fresh.deviceSince = nowLocal_().slice(0, 16);
    update_('Users', fresh);
    audit_(u, 'device.register', { target: u.id, info: fresh.deviceInfo });
    return;
  }
  if (u.deviceId !== id) throw err_('Your account is locked to another phone (' + (u.deviceInfo || 'registered phone') + '). Use that phone, or ask a manager to reset it.', 'device');
}

function punch_(u, type, source, wantStore, gpsIn, dev) {
  if (!PUNCH_TYPES[type]) throw err_('Unknown punch type.');
  var st = clockState_(u.id), nowM = toMin_(st.now);
  var store = '';
  if (multi_()) {
    if (type === 'in') {
      store = String(wantStore || '').trim() || (st.currentShift && st.currentShift.store) || '';
      if (!store) { var mine = userStores_(u); if (mine && mine.length === 1) store = mine[0]; }
      if (!store) throw err_('Choose which store you are working at, then punch in.');
      if (!canStore_(u, store)) throw err_('You are not assigned to ' + store + '.');
    } else store = (st.session && st.session.store) || String(wantStore || '');
  }
  if (type === 'in') {
    if (st.state !== 'out') throw err_('You are already punched in (since ' + st.since.slice(11, 16) + '). A second punch-in is blocked.');
    var early = num_('attendance.earlyPunchMins', 15);
    var sh = st.currentShift || st.nextShift;
    if (on_('attendance.blockEarlyPunch') && sh) {
      var startM = toMin_(sh.date + ' ' + sh.start);
      if (startM - nowM > early && startM - nowM < 12 * 60) throw err_('Too early. You can punch in from ' + fromMin_(startM - early).slice(11) + '.');
    }
    var scheduledSoon = st.currentShift || (st.nextShift && toMin_(st.nextShift.date + ' ' + st.nextShift.start) - nowM <= Math.max(early, 60));
    if (!on_('attendance.allowUnscheduled') && !scheduledSoon) throw err_('You have no shift scheduled now.');
  }
  if (type === 'out' && st.state === 'out') throw err_('You are not punched in, so punch-out is blocked. Send a missed-punch request instead.');
  var gps = source === 'app' ? gpsCheck_(multi_() ? store : '', gpsIn || {}) : {};
  if (source === 'app') deviceCheck_(u, dev);
  var pid = id_('P');
  append_('Punches', { id: pid, userId: u.id, type: type, time: nowLocal_(), utc: new Date().toISOString(), source: source, by: u.id, voided: 'FALSE', note: '', store: store,
    lat: gps.lat || '', lng: gps.lng || '', distance: gps.distance || '', photo: '', photoReq: on_('clock.photo') ? 'TRUE' : '' });
  var res = clockState_(u.id);
  res.punched = type; res.punchId = pid; res.photoWanted = on_('clock.photo');
  return res;
}

/* ---------- GPS lock ---------- */
function distanceM_(a1, o1, a2, o2) {
  var R = 6371000, r = Math.PI / 180, da = (a2 - a1) * r, dO = (o2 - o1) * r;
  var h = Math.sin(da / 2) * Math.sin(da / 2) + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) * Math.sin(dO / 2);
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}
/** Checks a phone's position against the store. Returns {lat,lng,distance} to record, or {} when no check applies. */
function gpsCheck_(storeName, p) {
  if (!on_('clock.requireLocation')) return {};
  var located = storeInfo_().filter(function (x) { return x.active && x.lat !== '' && x.lng !== ''; });
  var targets = storeName ? located.filter(function (x) { return x.name === storeName; }) : located;
  if (!targets.length) return {}; // this store has no location set
  var lat = Number(p.lat), lng = Number(p.lng), acc = Number(p.accuracy) || 0;
  if (p.lat === undefined || p.lat === null || p.lat === '' || isNaN(lat) || isNaN(lng)) throw err_('Location is needed to punch from your phone. Allow location for this app and try again, or use the shop tablet.', 'gps');
  if (acc > 1000) throw err_('Your phone could not find your location accurately (±' + Math.round(acc) + ' m). Step near a window or turn on Wi-Fi, then try again.', 'gps');
  var best = null;
  targets.forEach(function (t) { var d = distanceM_(lat, lng, t.lat, t.lng); if (!best || d - t.radius < best.d - best.t.radius) best = { d: d, t: t }; });
  var slack = Math.min(acc, 50); // allow for normal GPS error indoors
  if (best.d > best.t.radius + slack) throw err_('You are about ' + (best.d >= 1000 ? (Math.round(best.d / 100) / 10) + ' km' : best.d + ' m') + ' from ' + best.t.name + '. You need to be at the store (within ' + best.t.radius + ' m) to punch from your phone.', 'gps');
  return { lat: String(Math.round(lat * 1e6) / 1e6), lng: String(Math.round(lng * 1e6) / 1e6), distance: String(best.d) };
}

function clockStatus_(p, u) { return clockState_(u.id); }
/** Own punches from the last 14 days, for the missed/wrong punch form (no hours or totals). */
function clockRecent_(p, u) { var to = nowLocal_().slice(0, 10); return punchesIn_(u.id, addDays_(to, -13), to, false); }
function clockPunch_(p, u) {
  if (!on_('clock.allowMobile')) throw err_('Phone clock-in is turned off. Please use the shop tablet.');
  return punch_(u, p.type, 'app', p.store, { lat: p.lat, lng: p.lng, accuracy: p.accuracy }, { id: p.deviceId, info: p.deviceInfo });
}

/* ---------- Shared tablet (kiosk) ---------- */
function kioskUser_(p) {
  var key = settings_()['kiosk.key'];
  if (!key || String(p.key || '') !== String(key)) throw err_('This device is not an authorised clock-in tablet.', 'kiosk');
  if (!p.pin) return null;
  var pin = String(p.pin);
  var u = activeUsers_().filter(function (x) { return x.pin && checkSecret_(x.pin, pin); })[0];
  if (!u) throw err_('PIN not recognised.');
  if (String(u.pin).indexOf('sha256$') !== 0) { u.pin = makeSecret_(pin); update_('Users', u); }
  return u;
}
function kioskCheck_(p) {
  kioskUser_({ key: p.key });
  return { siteName: settings_()['site.name'], timezone: tz_(), multistore: multi_(), stores: multi_() ? stores_() : [] };
}
function kioskLookup_(p) { var u = kioskUser_(p); return { name: u.name, status: clockState_(u.id), photoWanted: on_('clock.photo') }; }
function kioskPunch_(p) {
  var u = kioskUser_(p);
  if (multi_() && p.type === 'in' && !p.store) throw err_('This tablet has no store set. Exit kiosk and set it up again.');
  return { name: u.name, status: punch_(u, p.type, 'kiosk', p.store) };
}

/* ---------- Attendance views ---------- */
function attMine_(p, u) {
  if (!canSeeHours_(u) && rank_(u.role) < 2) throw err_('My Hours is switched off. Ask your manager for your hours.');
  needRange_(p, 62);
  needLiveRange_(p);
  return { days: days_(u.id, p.from, p.to), punches: punchesIn_(u.id, p.from, p.to, false) };
}
function punchesIn_(uid, from, to, withVoided) {
  var end = addDays_(to, 1);
  return userPunches_(uid, withVoided).filter(function (x) { return x.time >= from && x.time < end; })
    .map(function (x) { return { id: x.id, type: x.type, time: x.time, source: x.source, by: nameOf_(x.by), voided: isTrue_(x.voided), note: x.note, store: x.store || '', distance: x.distance === '' || x.distance == null ? '' : Number(x.distance),
      hasPhoto: !!x.photo, photoMissing: isTrue_(x.photoReq) && !x.photo }; });
}
function attTeam_(p, u) {
  needRange_(p, 62);
  needLiveRange_(p);
  var sc = scope_(p, u);
  var list = p.userId ? [userById_(p.userId)].filter(Boolean) : activeUsers_().filter(function (x) { return personInScope_(u, x, sc); });
  if (p.userId && list[0] && !sharesStore_(u, list[0])) throw err_('That person is not in your store.');
  var res = { store: sc, users: list.sort(byKey_('name')).map(function (x) { return { user: pub_(x), days: days_(x.id, p.from, p.to, sc) }; }) };
  if (p.userId) {
    res.punches = punchesIn_(p.userId, p.from, p.to, true).filter(function (x) { return !sc || !x.store || x.store === sc; });
    res.history = read_('Audit').filter(function (a) { return a.action.indexOf('att.') === 0 && a.details.indexOf(p.userId) >= 0; })
      .sort(byKey_('time')).reverse().slice(0, 100).map(function (a) {
        var d = {}; try { d = JSON.parse(a.details); } catch (e) {}
        return { time: a.time, by: nameOf_(a.userId), action: a.action, details: d };
      });
  }
  return res;
}

function attCorrect_(p, u) {
  var target = userById_(p.userId);
  if (!target) throw err_('Employee not found.');
  if (!sharesStore_(u, target)) throw err_('That person is not in your store.');
  var reason = String(p.reason || '').trim();
  if (reason.length < 3) throw err_('A reason is required for every correction.');
  var mode = p.mode, info = { target: target.id, mode: mode, reason: reason };
  if (mode === 'void' || mode === 'edit') {
    var orig = read_('Punches').filter(function (x) { return x.id === p.punchId && x.userId === target.id; })[0];
    if (!orig) throw err_('Punch not found.');
    if (isTrue_(orig.voided)) throw err_('That punch is already voided.');
    info.original = { id: orig.id, type: orig.type, time: orig.time };
    orig.voided = 'TRUE'; orig.note = (orig.note ? orig.note + ' | ' : '') + 'Voided by ' + u.name + ' ' + nowLocal_() + ': ' + reason;
    update_('Punches', orig);
    if (mode === 'edit') p.type = orig.type;
  }
  if (mode === 'add' || mode === 'edit') {
    if (!PUNCH_TYPES[p.type]) throw err_('Choose the punch type.');
    var time = String(p.time || '').replace('T', ' ');
    if (isNaN(toMin_(time)) || time.length < 16) throw err_('Enter the correct date and time.');
    if (time.length === 16) time += ':00';
    if (toMin_(time) > toMin_(nowLocal_())) throw err_('A punch cannot be in the future.');
    var pst = mode === 'edit' && info.original ? (read_('Punches').filter(function (x) { return x.id === info.original.id; })[0] || {}).store : '';
    var rec = { id: id_('P'), userId: target.id, type: p.type, time: time, utc: '', source: 'correction', by: u.id, voided: 'FALSE', note: reason, store: pst || scope_(p, u) || '' };
    append_('Punches', rec);
    info.added = { id: rec.id, type: rec.type, time: time };
  } else if (mode !== 'void') throw err_('Unknown correction.');
  audit_(u, 'att.correct', info);
  var when = (info.added || info.original).time.slice(0, 10);
  notify_(target.id, 'Your attendance on ' + when + ' was corrected by ' + u.name + ': ' + reason);
  return { ok: true };
}

function attFlag_(p, u) {
  var target = userById_(p.userId);
  if (!target) throw err_('Employee not found.');
  var note = String(p.note || '').trim();
  if (!note) throw err_('Describe what looks wrong.');
  if (!sharesStore_(u, target)) throw err_('That person is not in your store.');
  var r = { id: id_('R'), type: 'flag', userId: u.id, targetUserId: target.id, shiftId: '', data: JSON.stringify({ date: p.date, note: note }),
    status: 'pending', reviewNote: '', reviewedBy: '', reviewedAt: '', created: nowLocal_(), store: scope_(p, u) };
  append_('Requests', r);
  audit_(u, 'att.flag', { target: target.id, date: p.date, note: note });
  notifyRole_('manager', u.name + ' flagged attendance for ' + target.name + ' on ' + p.date + ': ' + note, u.id, target);
  return { ok: true };
}

/* =================================================================
 * MODULE: Schedule — requests & approvals
 * ================================================================= */
function reqOut_(r) {
  var d = {}; try { d = JSON.parse(r.data || '{}'); } catch (e) {}
  var sh = r.shiftId ? shiftById_(r.shiftId) : null, th = d.targetShiftId ? shiftById_(d.targetShiftId) : null;
  return { id: r.id, type: r.type, typeLabel: REQ_TYPES[r.type] || r.type, userId: r.userId, userName: nameOf_(r.userId),
    targetUserId: r.targetUserId, targetName: nameOf_(r.targetUserId), shift: sh ? shiftOut_(sh) : null, targetShift: th ? shiftOut_(th) : null,
    data: d, status: r.status, reviewNote: r.reviewNote, reviewedBy: nameOf_(r.reviewedBy), reviewedAt: r.reviewedAt, created: r.created, store: r.store || '' };
}

function futureOwnShift_(id, uid) {
  var s = shiftById_(id);
  if (!s || s.status !== 'published') throw err_('Shift not found.');
  if (uid !== undefined && s.userId !== uid) throw err_('That shift is not assigned to this person.');
  if (shiftStartMin_(s) <= toMin_(nowLocal_())) throw err_('That shift has already started.');
  return s;
}

function reqCreate_(p, u) {
  var type = p.type, d = p.data || {}, now = nowLocal_();
  if (!REQ_TYPES[type] || type === 'flag') throw err_('Unknown request type.');
  if (SWITCHED_REQ_TYPES[type] && !on_(SWITCHED_REQ_TYPES[type])) throw err_('This kind of request is switched off. Please ask your manager.');
  if (type === 'time_off' && !on_('feature.timeOff')) throw err_('Time-off requests are switched off. Please ask your manager.');
  if ((type === 'missed_punch' || type === 'correction') && !on_('feature.punchRequests') && !on_('feature.approvals')) throw err_('Punch corrections are handled by your manager directly. Please tell them the right time.');
  var r = { id: id_('R'), type: type, userId: u.id, targetUserId: '', shiftId: '', data: '', status: 'pending', reviewNote: '', reviewedBy: '', reviewedAt: '', created: now };
  var clean = { reason: String(d.reason || d.note || '').trim().slice(0, 500) };
  if (type === 'missed_punch') {
    if (!isDate_(d.date) || !PUNCH_TYPES[d.type] || !normTime_(d.time)) throw err_('Choose the date, punch type and time.');
    clean.date = d.date; clean.type = d.type; clean.time = normTime_(d.time);
    if (toMin_(clean.date + ' ' + clean.time) > toMin_(now)) throw err_('That time is in the future.');
    if (!clean.reason) throw err_('Add a reason.');
  } else if (type === 'correction') {
    var orig = read_('Punches').filter(function (x) { return x.id === d.punchId && x.userId === u.id && !isTrue_(x.voided); })[0];
    if (!orig) throw err_('Choose one of your punches.');
    var nt = normTime_(d.time); if (!nt) throw err_('Enter the correct time.');
    clean.punchId = orig.id; clean.type = orig.type; clean.oldTime = orig.time; clean.date = isDate_(d.date) ? d.date : orig.time.slice(0, 10); clean.time = nt;
    if (toMin_(clean.date + ' ' + nt) > toMin_(now)) throw err_('That time is in the future.');
    if (!clean.reason) throw err_('Add a reason.');
  } else if (type === 'swap' || type === 'offer') {
    var s = futureOwnShift_(p.shiftId, u.id); r.shiftId = s.id;
    if (p.targetUserId) {
      var t = userById_(p.targetUserId);
      if (!t || !isActive_(t) || t.id === u.id) throw err_('Choose a coworker.');
      if (!canStore_(t, s.store)) throw err_(t.name + ' is not assigned to ' + s.store + '.');
      r.targetUserId = t.id;
    } else if (type === 'swap') throw err_('Choose who to swap with.');
    if (type === 'swap' && d.targetShiftId) { var ts = futureOwnShift_(d.targetShiftId, r.targetUserId); clean.targetShiftId = ts.id; }
  } else if (type === 'open_shift') {
    var os = futureOwnShift_(p.shiftId);
    if (os.userId) throw err_('That shift is no longer open.');
    if (!canStore_(u, os.store)) throw err_('That shift is at a store you are not assigned to.');
    if (overlap_(u.id, os, [])) throw err_('You already work at that time.');
    r.shiftId = os.id;
  } else if (type === 'time_off') {
    if (!isDate_(d.from) || !isDate_(d.to) || d.from > d.to) throw err_('Choose valid dates.');
    clean.from = d.from; clean.to = d.to;
  } else if (type === 'availability') {
    clean.kind = d.kind === 'temporary' ? 'temporary' : 'preferred';
    clean.weekly = {};
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(function (k) {
      var v = String((d.weekly || {})[k] || 'any').trim();
      clean.weekly[k] = /^(any|off)$/.test(v) || /^\d{2}:\d{2}-\d{2}:\d{2}$/.test(v) ? v : 'any';
    });
    if (clean.kind === 'temporary') {
      if (!isDate_(d.from) || !isDate_(d.to) || d.from > d.to) throw err_('Choose the dates this change applies to.');
      clean.from = d.from; clean.to = d.to;
    }
  }
  var dup = read_('Requests').some(function (x) {
    return x.userId === u.id && x.type === type && (x.status === 'pending' || x.status === 'recommended') && r.shiftId && x.shiftId === r.shiftId;
  });
  if (dup) throw err_('You already have a pending request for this shift.');
  r.data = JSON.stringify(clean);
  if (r.shiftId) r.store = (shiftById_(r.shiftId) || {}).store || '';
  else if (multi_()) { var ms = userStores_(u); r.store = ms && ms.length === 1 ? ms[0] : String(p.store || ''); }
  append_('Requests', r);
  var shiftTypes = { swap: 1, offer: 1, open_shift: 1 }, attTypes = { missed_punch: 1, correction: 1 };
  var msg = 'New ' + REQ_TYPES[type].toLowerCase() + ' request from ' + u.name + '.';
  activeUsers_().forEach(function (x) {
    if (x.id === u.id) return;
    if (r.store ? !canStore_(x, r.store) : !sharesStore_(x, u)) return;
    var rk = rank_(x.role);
    if (rk >= 3 || (rk === 2 && (shiftTypes[type] || attTypes[type]))) notify_(x.id, msg);
  });
  if (r.targetUserId) {
    var sh = shiftById_(r.shiftId);
    notify_(r.targetUserId, u.name + (type === 'swap' ? ' asked to swap shifts with you' : ' offered you a shift') + ': ' + sh.date + ' ' + sh.start + '–' + sh.end + '. A manager will confirm.');
  }
  audit_(u, 'req.create', { id: r.id, type: type });
  return reqOut_(r);
}

function reqList_(p, u) {
  var rows = read_('Requests').filter(function (r) { return r.id; });
  if (p.scope === 'review' && rank_(u.role) >= 2) {
    var sc = scope_(p, u);
    rows = rows.filter(function (r) {
      if (!multi_()) return true;
      if (r.store) return inScope_(u, sc, r.store);
      var who = userById_(r.userId);
      return who ? personInScope_(u, who, sc) : false;
    });
    if (p.status === 'open') rows = rows.filter(function (r) { return r.status === 'pending' || r.status === 'recommended'; });
    else if (p.status === 'done') rows = rows.filter(function (r) { return r.status === 'approved' || r.status === 'rejected'; });
  } else {
    rows = rows.filter(function (r) { return r.userId === u.id || (r.targetUserId === u.id && r.type !== 'flag'); });
  }
  if (p.type) rows = rows.filter(function (r) { return r.type === p.type; });
  return rows.sort(byKey_('created')).reverse().slice(0, 200).map(reqOut_);
}

function reqReview_(p, u) {
  var r = read_('Requests').filter(function (x) { return x.id === p.id; })[0];
  if (!r) throw err_('Request not found.');
  if (r.status === 'approved' || r.status === 'rejected') throw err_('This request was already ' + r.status + '.');
  var dec = p.decision, note = String(p.note || '').trim(), mgr = rank_(u.role) >= 3;
  if (['approve', 'reject', 'recommend'].indexOf(dec) < 0) throw err_('Unknown decision.');
  if (!mgr && (r.userId === u.id || r.targetUserId === u.id)) throw err_('You cannot review a request about yourself.');
  if (multi_() && (r.store ? !canStore_(u, r.store) : !sharesStore_(u, userById_(r.userId)))) throw err_('This request belongs to a store you do not manage.');
  var shiftType = { swap: 1, offer: 1, open_shift: 1 }[r.type];
  if (!mgr && dec !== 'recommend' && !(shiftType && on_('supervisor.canApproveSwaps'))) throw err_('Only a manager can ' + dec + ' this. You can add a recommendation.');
  if (dec === 'recommend' && !note) throw err_('Add a note with your recommendation.');
  if (dec === 'approve') applyReq_(r, u);
  r.status = dec === 'approve' ? 'approved' : dec === 'reject' ? 'rejected' : 'recommended';
  if (note) r.reviewNote = (r.reviewNote ? r.reviewNote + ' | ' : '') + u.name + ': ' + note;
  r.reviewedBy = u.id; r.reviewedAt = nowLocal_();
  update_('Requests', r);
  var label = REQ_TYPES[r.type];
  if (r.type !== 'flag') notify_(r.userId, 'Your ' + label.toLowerCase() + ' request was ' + r.status + ' by ' + u.name + (note ? ': ' + note : '.'));
  if (dec === 'recommend') notifyRole_('manager', u.name + ' added a recommendation on a ' + label.toLowerCase() + ' request.', u.id, userById_(r.userId));
  if (dec === 'approve' && r.targetUserId && r.type !== 'flag') notify_(r.targetUserId, label + ' with ' + nameOf_(r.userId) + ' was approved.');
  audit_(u, 'req.' + dec, { id: r.id, type: r.type, note: note });
  return reqOut_(r);
}

function applyReq_(r, u) {
  var d = {}; try { d = JSON.parse(r.data || '{}'); } catch (e) {}
  if (r.type === 'missed_punch') {
    var rec = { id: id_('P'), userId: r.userId, type: d.type, time: d.date + ' ' + d.time + ':00', utc: '', source: 'correction', by: u.id, voided: 'FALSE', note: 'Request ' + r.id + ': ' + (d.reason || ''), store: r.store || '' };
    append_('Punches', rec);
    audit_(u, 'att.correct', { target: r.userId, mode: 'add', request: r.id, added: { id: rec.id, type: rec.type, time: rec.time }, reason: d.reason });
  } else if (r.type === 'correction') {
    var orig = read_('Punches').filter(function (x) { return x.id === d.punchId; })[0];
    if (!orig || isTrue_(orig.voided)) throw err_('The original punch was already changed. Reject this request and correct it manually.');
    orig.voided = 'TRUE'; orig.note = (orig.note ? orig.note + ' | ' : '') + 'Replaced via request ' + r.id;
    update_('Punches', orig);
    var nr = { id: id_('P'), userId: r.userId, type: orig.type, time: d.date + ' ' + d.time + ':00', utc: '', source: 'correction', by: u.id, voided: 'FALSE', note: 'Request ' + r.id + ': ' + (d.reason || ''), store: orig.store || r.store || '' };
    append_('Punches', nr);
    audit_(u, 'att.correct', { target: r.userId, mode: 'edit', request: r.id, original: { id: orig.id, type: orig.type, time: orig.time }, added: { id: nr.id, type: nr.type, time: nr.time }, reason: d.reason });
  } else if (r.type === 'swap' || r.type === 'offer') {
    var sh = futureOwnShift_(r.shiftId, r.userId);
    if (r.type === 'swap' && d.targetShiftId) {
      var th = futureOwnShift_(d.targetShiftId, r.targetUserId);
      if (overlap_(r.targetUserId, sh, [sh.id, th.id])) throw err_(nameOf_(r.targetUserId) + ' would have overlapping shifts.');
      if (overlap_(r.userId, th, [sh.id, th.id])) throw err_(nameOf_(r.userId) + ' would have overlapping shifts.');
      th.userId = r.userId; th.updatedAt = nowLocal_(); update_('Shifts', th);
    } else if (r.targetUserId && overlap_(r.targetUserId, sh, [sh.id])) throw err_(nameOf_(r.targetUserId) + ' already works at that time.');
    sh.userId = r.targetUserId || ''; sh.updatedAt = nowLocal_(); update_('Shifts', sh);
    audit_(u, 'sched.reassign', { shift: sh.id, from: r.userId, to: sh.userId, request: r.id });
  } else if (r.type === 'open_shift') {
    var os = futureOwnShift_(r.shiftId);
    if (os.userId) throw err_('That shift was already taken.');
    if (overlap_(r.userId, os, [os.id])) throw err_(nameOf_(r.userId) + ' already works at that time.');
    os.userId = r.userId; os.updatedAt = nowLocal_(); update_('Shifts', os);
    audit_(u, 'sched.reassign', { shift: os.id, from: '', to: r.userId, request: r.id });
  }
}

/* =================================================================
 * MODULE: Schedule — hours worked (used by Reports)
 * ================================================================= */
function hoursCalc_(x, from, to, store) {
  var days = days_(x.id, from, to);
  var t = { userId: x.id, name: x.name, role: roleOf_(x), paidMin: 0, breakMin: 0, schedMin: 0, daysWorked: 0, late: 0, early: 0, absent: 0, missed: 0, exceptions: 0 };
  days.forEach(function (d) {
    t.paidMin += d.paid; t.breakMin += d.breakMin; t.schedMin += d.scheduled;
    if (d.sessions.some(function (s) { return s.in; })) t.daysWorked++;
    d.exceptions.forEach(function (e) {
      if (e.type === 'late') t.late++; else if (e.type === 'early') t.early++; else if (e.type === 'absent') t.absent++; else if (e.type === 'missed') t.missed++;
      if (e.type !== 'notin') t.exceptions++;
    });
  });
  if (store && multi_()) { t.storeMin = 0; days_(x.id, from, to, store).forEach(function (d) { t.storeMin += d.paid; }); }
  return t;
}
function hoursSummary_(p, u) {
  needRange_(p, 62);
  needLiveRange_(p);
  var sc = scope_(p, u);
  return { from: p.from, to: p.to, store: sc, rows: activeUsers_().filter(function (x) { return personInScope_(u, x, sc); }).sort(byKey_('name')).map(function (x) { return hoursCalc_(x, p.from, p.to, sc); }) };
}

/* =================================================================
 * Nightly archive & cleanup
 * Every night (about 3 AM) rows older than archive.months (default 6) move from
 *   Punches, Requests, Posts, Notifications, Audit
 * into a yearly archive spreadsheet "<site name> Archive <year>" in the owner's Google Drive.
 * Expired logins (Sessions) are deleted. Shifts, Transfers, Users, Stores and Settings always stay.
 * Pending requests are never archived. Run nightlyArchive() by hand any time to test it.
 * ================================================================= */
var ARCHIVE_PLAN = [
  { tab: 'Punches', field: 'time' },
  { tab: 'Requests', field: 'created', keep: function (o) { return o.status === 'pending' || o.status === 'recommended'; } },
  { tab: 'Posts', field: 'created' },
  { tab: 'Notifications', field: 'created' },
  { tab: 'Audit', field: 'time' }
];

function installNightly_() {
  if (typeof ScriptApp === 'undefined') return '';
  var have = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'nightlyArchive'; });
  if (!have) ScriptApp.newTrigger('nightlyArchive').timeBased().everyDays(1).atHour(3).create();
  return 'Nightly archive is scheduled (about 3 AM).';
}

function archiveBook_(year) {
  var props = typeof PropertiesService !== 'undefined' ? PropertiesService.getScriptProperties() : null;
  var key = 'archive_' + year, id = props ? props.getProperty(key) : null, book = null;
  if (id) { try { book = SpreadsheetApp.openById(id); } catch (e) { book = null; } }
  if (!book) {
    book = SpreadsheetApp.create((settings_()['site.name'] || 'Haze') + ' Archive ' + year);
    if (props) props.setProperty(key, book.getId());
  }
  return book;
}
function archiveSheet_(book, tab, head) {
  var sh = book.getSheetByName(tab);
  if (!sh) {
    sh = book.insertSheet(tab);
    sh.getRange(1, 1, 1, head.length).setValues([head]);
    var first = book.getSheetByName('Sheet1');
    if (first && first.getLastRow && first.getLastRow() === 0 && book.deleteSheet) { try { book.deleteSheet(first); } catch (e) {} }
  }
  return sh;
}

/** Rewrites a tab keeping only rows where keepRow(obj) is true; returns removed rows. */
function splitTab_(tab, keepRow) {
  var sh = sheet_(tab), head = head_(tab), vals = sh.getDataRange().getValues();
  var keep = [], gone = [];
  for (var i = 1; i < vals.length; i++) {
    var row = [], o = {}, empty = true;
    for (var j = 0; j < head.length; j++) { var v = cellIn_(vals[i][j]); row.push(v); o[head[j]] = v; if (v !== '') empty = false; }
    if (empty) continue;
    (keepRow(o) ? keep : gone).push(row);
  }
  if (!gone.length) return { head: head, gone: [] };
  var lastRow = Math.max(sh.getLastRow(), 2);
  sh.getRange(2, 1, lastRow - 1, head.length).clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, head.length).setValues(keep.map(function (r) { return r.map(cellOut_); }));
  delete CACHE[tab];
  return { head: head, gone: gone };
}

function nightlyArchive() {
  var lock = typeof LockService !== 'undefined' ? LockService.getScriptLock() : null;
  if (lock) lock.waitLock(300000);
  try {
    CACHE = {};
    var cut = archiveCutoff_(), moved = {}, total = 0;
    ARCHIVE_PLAN.forEach(function (plan) {
      var fieldIdx;
      var res = splitTab_(plan.tab, function (o) {
        var d = String(o[plan.field] || '').slice(0, 10);
        return !d || d >= cut || (plan.keep && plan.keep(o));
      });
      if (!res.gone.length) return;
      fieldIdx = res.head.indexOf(plan.field);
      var byYear = {};
      res.gone.forEach(function (r) { var y = String(r[fieldIdx]).slice(0, 4) || 'old'; (byYear[y] = byYear[y] || []).push(r); });
      Object.keys(byYear).forEach(function (y) {
        var ash = archiveSheet_(archiveBook_(y), plan.tab, res.head), rows = byYear[y];
        ash.getRange(ash.getLastRow() + 1, 1, rows.length, res.head.length).setValues(rows.map(function (r) { return r.map(cellOut_); }));
      });
      moved[plan.tab] = res.gone.length; total += res.gone.length;
    });
    var now = Date.now();
    var ses = splitTab_('Sessions', function (o) { return Number(o.expires) > now; });
    moved.SessionsDeleted = ses.gone.length;
    moved.PhotoMonthsDeleted = cleanupPhotos_();
    var summary = nowLocal_().slice(0, 16) + ': moved ' + total + ' rows older than ' + cut + ' ' + JSON.stringify(moved);
    var row = read_('Settings').filter(function (r) { return r.key === 'archive.lastRun'; })[0];
    if (row) { row.value = summary; update_('Settings', row); } else append_('Settings', { key: 'archive.lastRun', value: summary, description: 'Filled in automatically after each nightly archive' });
    append_('Audit', { id: id_('A'), time: nowLocal_(), userId: '', action: 'archive.nightly', details: JSON.stringify({ cutoff: cut, moved: moved }) });
    return summary;
  } finally { if (lock) try { lock.releaseLock(); } catch (e) {} }
}

/* =================================================================
 * MODULE: Daily sales (cash & card per shift)
 * Turn on/off with module.sales. One entry per store + date + shift; saving again updates it.
 * Sales rows are never archived.
 * ================================================================= */
function money_(v, label) {
  var t = String(v == null ? '' : v).replace(/[$,\s]/g, '');
  if (t === '') return 0;
  var n = Number(t);
  if (isNaN(n) || n < 0) throw err_(label + ' must be a number of 0 or more.');
  if (n > 1000000) throw err_(label + ' looks too large. Please check it.');
  return Math.round(n * 100) / 100;
}
function saleOut_(r) {
  return { id: r.id, store: r.store, date: r.date, shift: r.shift, cash: Number(r.cash) || 0, card: Number(r.card) || 0, total: Number(r.total) || 0,
    notes: r.notes, by: nameOf_(r.userId), byId: r.userId, created: r.created, updatedBy: nameOf_(r.updatedBy), updated: r.updated };
}
function salesSave_(p, u) {
  var date = String(p.date || nowLocal_().slice(0, 10)), shift = String(p.shift || '').trim();
  if (!isDate_(date)) throw err_('Choose the date.');
  if (date > nowLocal_().slice(0, 10)) throw err_('Sales cannot be entered for a future date.');
  var shifts = list_(settings_()['sales.shifts']);
  if (shifts.length && shifts.indexOf(shift) < 0) throw err_('Choose the shift.');
  var store = '';
  if (multi_()) {
    store = String(p.store || '').trim();
    if (!store) { var mine = userStores_(u); if (mine && mine.length === 1) store = mine[0]; }
    if (!store) throw err_('Choose the store.');
    if (!canStore_(u, store)) throw err_('You are not assigned to ' + store + '.');
  }
  var cash = money_(p.cash, 'Cash'), card = money_(p.card, 'Card');
  if (!cash && !card && !String(p.notes || '').trim()) throw err_('Enter the cash and card amounts.');
  var mgr = rank_(u.role) >= 3;
  var row = read_('Sales').filter(function (r) { return r.store === store && r.date === date && r.shift === shift; })[0];
  if (row && !mgr) {
    var days = Math.round((toMin_(nowLocal_().slice(0, 10)) - toMin_(row.date)) / 1440);
    if (days > num_('sales.editDays', 1)) throw err_('This entry is locked. Ask a manager to change it.');
  }
  if (!mgr) {
    var back = Math.round((toMin_(nowLocal_().slice(0, 10)) - toMin_(date)) / 1440);
    if (back > num_('sales.editDays', 1)) throw err_('You can only enter sales for the last ' + num_('sales.editDays', 1) + ' day(s). Ask a manager.');
  }
  var rec = row || { id: id_('SA'), store: store, date: date, shift: shift, userId: u.id, created: nowLocal_() };
  var before = row ? { cash: row.cash, card: row.card } : null;
  rec.cash = cash.toFixed(2); rec.card = card.toFixed(2); rec.total = (cash + card).toFixed(2);
  rec.notes = String(p.notes || '').trim().slice(0, 500);
  if (row) { rec.updatedBy = u.id; rec.updated = nowLocal_(); update_('Sales', rec); } else append_('Sales', rec);
  audit_(u, row ? 'sales.update' : 'sales.create', { id: rec.id, store: store, date: date, shift: shift, cash: rec.cash, card: rec.card, before: before });
  return saleOut_(rec);
}
function salesMine_(p, u) {
  var since = addDays_(nowLocal_().slice(0, 10), -13);
  return read_('Sales').filter(function (r) { return r.date >= since && (r.userId === u.id || r.updatedBy === u.id || (multi_() ? canStore_(u, r.store) && (!p.store || r.store === p.store) : true)); })
    .sort(function (a, b) { return (b.date + b.shift) < (a.date + a.shift) ? -1 : 1; }).slice(0, 60).map(saleOut_);
}
function salesReport_(p, u) {
  needRange_(p, 93);
  var sc = scope_(p, u);
  var rows = read_('Sales').filter(function (r) { return r.date >= p.from && r.date <= p.to && inScope_(u, sc, r.store); }).map(saleOut_);
  var stores = multi_() ? (sc ? [sc] : myStores_(u)) : [''];
  return { from: p.from, to: p.to, store: sc, stores: stores, shifts: list_(settings_()['sales.shifts']), rows: rows };
}

/* =================================================================
 * Punch photos (selfie at punch) — stored privately in Google Drive
 * Folder: "<site name> Punch Photos" / YYYY-MM / <date> <time> <name> <type>.jpg
 * The punch is saved first; the photo arrives a moment later (clock.photo / kiosk.photo).
 * ================================================================= */
function photoRoot_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('photoRoot'), f = null;
  if (id) { try { f = DriveApp.getFolderById(id); } catch (e) { f = null; } }
  if (!f) { f = DriveApp.createFolder((settings_()['site.name'] || 'Haze') + ' Punch Photos'); props.setProperty('photoRoot', f.getId()); }
  return f;
}
function photoMonth_(root, ym) {
  var it = root.getFoldersByName(ym);
  return it.hasNext() ? it.next() : root.createFolder(ym);
}
function savePhoto_(u, p) {
  var punch = read_('Punches').filter(function (x) { return x.id === p.punchId && x.userId === u.id; })[0];
  if (!punch) throw err_('Punch not found.');
  if (punch.photo) return { ok: true, already: true };
  if (toMin_(nowLocal_()) - toMin_(punch.time) > 24 * 60) throw err_('Too late to add a photo to this punch.');
  var data = String(p.image || '').replace(/^data:image\/\w+;base64,/, '');
  if (!data || data.length > 600000) throw err_('Photo missing or too large.');
  var bytes = Utilities.base64Decode(data);
  var name = punch.time.replace(/:/g, '-') + ' ' + u.name + ' ' + punch.type + '.jpg';
  var file = photoMonth_(photoRoot_(), punch.time.slice(0, 7)).createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
  punch.photo = file.getId();
  update_('Punches', punch);
  return { ok: true };
}
function clockPhoto_(p, u) { return savePhoto_(u, p); }
function kioskPhoto_(p) { var u = kioskUser_(p); return savePhoto_(u, p); }
function photoGet_(p, u) {
  var punch = read_('Punches').filter(function (x) { return x.id === p.punchId; })[0];
  if (!punch || !punch.photo) throw err_('No photo for this punch.');
  var who = userById_(punch.userId);
  if (multi_() && who && !sharesStore_(u, who)) throw err_('That person is not in your store.');
  var blob;
  try { blob = DriveApp.getFileById(punch.photo).getBlob(); } catch (e) { throw err_('The photo was deleted (photos are kept for ' + num_('clock.photoKeepMonths', 6) + ' months).'); }
  audit_(u, 'photo.view', { punch: punch.id, target: punch.userId });
  return { image: 'data:image/jpeg;base64,' + Utilities.base64Encode(blob.getBytes()), name: who ? who.name : '', time: punch.time, type: punch.type };
}
/** Nightly: delete month folders of photos older than clock.photoKeepMonths. */
function cleanupPhotos_() {
  if (typeof DriveApp === 'undefined' || typeof PropertiesService === 'undefined') return 0;
  var id = PropertiesService.getScriptProperties().getProperty('photoRoot');
  if (!id) return 0;
  var root; try { root = DriveApp.getFolderById(id); } catch (e) { return 0; }
  var months = Math.max(1, num_('clock.photoKeepMonths', 6)), d = nowLocal_().slice(0, 10).split('-');
  var cut = new Date(Date.UTC(+d[0], +d[1] - 1 - months, 1)), cutYm = cut.getUTCFullYear() + '-' + pad_(cut.getUTCMonth() + 1);
  var it = root.getFolders(), n = 0;
  while (it.hasNext()) { var f = it.next(); if (/^\d{4}-\d{2}$/.test(f.getName()) && f.getName() < cutYm) { f.setTrashed(true); n++; } }
  return n;
}

/* =================================================================
 * Announcements (shown at the top of Alerts)
 * Managers post to all stores or chosen stores, with tags and up to 3 photos.
 * Only the person who posted can edit or remove it. Photos live in Google Drive.
 * ================================================================= */
function driveFolder_(propKey, name) {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty(propKey), f = null;
  if (id) { try { f = DriveApp.getFolderById(id); } catch (e) { f = null; } }
  if (!f) { f = DriveApp.createFolder((settings_()['site.name'] || 'Haze') + ' ' + name); props.setProperty(propKey, f.getId()); }
  return f;
}
function annStores_(a) { var s = String(a.stores || '').trim(); return (!s || s === 'ALL') ? null : list_(s); }
function annVisible_(a, u) {
  if (!isTrue_(a.active === '' ? 'TRUE' : a.active)) return false;
  if (!multi_()) return true;
  var st = annStores_(a); if (st === null) return true;
  return st.some(function (x) { return canStore_(u, x); });
}
function annOut_(a, u) {
  var st = annStores_(a);
  // Only the author and all-stores managers see the full list of shops; everyone else sees just their own shop(s)
  if (st && a.by !== u.id && !allStores_(u)) st = st.filter(function (x) { return canStore_(u, x); });
  return { id: a.id, title: a.title, body: a.body, tags: list_(a.tags), stores: st, photos: list_(a.photos), until: a.until || '',
    by: nameOf_(a.by), mine: a.by === u.id, created: a.created, updated: a.updated || '' };
}
function annList_(p, u) {
  var today = nowLocal_().slice(0, 10);
  return read_('Announcements').filter(function (a) {
    if (!a.id || !annVisible_(a, u)) return false;
    if (a.until && a.until < today && !(p.manage && a.by === u.id)) return false;
    return !p.tag || list_(a.tags).indexOf(p.tag) >= 0;
  }).sort(byKey_('created')).reverse().slice(0, Number(p.limit) || 60).map(function (a) { return annOut_(a, u); });
}
/** Adds many notifications in one write (fast even for hundreds of people). */
function notifyMany_(ids, text) {
  if (!ids.length) return;
  var h = head_('Notifications'), sh = sheet_('Notifications'), now = nowLocal_();
  var rows = ids.map(function (uid) { var o = { id: id_('N'), userId: uid, text: text, created: now, read: 'FALSE' }; return h.map(function (k) { return cellOut_(o[k]); }); });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, h.length).setValues(rows);
  delete CACHE.Notifications;
}
function annSave_(p, u) {
  var title = String(p.title || '').trim(), body = String(p.body || '').trim();
  if (!title) throw err_('Add a title.');
  if (title.length > 120) throw err_('Keep the title under 120 characters.');
  var allowed = list_(settings_()['ann.tags']);
  var tags = (p.tags || []).map(String).filter(function (t) { return allowed.indexOf(t) >= 0; });
  // target stores
  var stores = 'ALL';
  if (multi_()) {
    if (p.allStores || p.stores === 'ALL') { if (!allStores_(u)) throw err_('Only an all-stores manager can post to every store. Choose your store(s).'); stores = 'ALL'; }
    else {
      var pick = (p.stores || []).filter(function (x) { return stores_().indexOf(x) >= 0; });
      if (!pick.length) throw err_('Choose at least one store, or All stores.');
      pick.forEach(function (x) { if (!canStore_(u, x)) throw err_('You do not manage ' + x + '.'); });
      stores = pick.join(', ');
    }
  }
  var until = String(p.until || '').trim();
  if (until && !isDate_(until)) throw err_('Choose a valid "show until" date.');
  var old = p.id ? read_('Announcements').filter(function (a) { return a.id === p.id; })[0] : null;
  if (p.id && !old) throw err_('Announcement not found.');
  if (old && old.by !== u.id) throw err_('Only ' + nameOf_(old.by) + ' can edit this announcement.');
  // photos: keep the ones still listed, add new uploads (max 3)
  var keep = (p.keepPhotos || []).filter(function (id) { return old && list_(old.photos).indexOf(id) >= 0; });
  var imgs = (p.images || []).slice(0, Math.max(0, 3 - keep.length));
  var ids = keep.slice();
  if (imgs.length) {
    var folder = driveFolder_('annPhotos', 'Announcement Photos');
    imgs.forEach(function (img, i) {
      var data = String(img || '').replace(/^data:image\/\w+;base64,/, '');
      if (!data || data.length > 1500000) throw err_('A photo is missing or too large.');
      var f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(data), 'image/jpeg', nowLocal_().replace(/:/g, '-') + ' ' + title.slice(0, 40) + ' ' + (i + 1) + '.jpg'));
      ids.push(f.getId());
    });
  }
  var rec = old || { id: id_('AN'), by: u.id, created: nowLocal_(), active: 'TRUE' };
  rec.title = title; rec.body = body.slice(0, 3000); rec.tags = tags.join(', '); rec.stores = stores; rec.photos = ids.join(','); rec.until = until;
  if (old) { rec.updated = nowLocal_(); update_('Announcements', rec); } else append_('Announcements', rec);
  if (!old || p.notifyAgain) {
    var reach = activeUsers_().filter(function (x) { return x.id !== u.id && annVisible_(rec, x); }).map(function (x) { return x.id; });
    notifyMany_(reach, (tags.length ? '[' + tags.join(', ') + '] ' : '') + (old ? 'Updated: ' : '') + title);
  }
  audit_(u, old ? 'ann.update' : 'ann.create', { id: rec.id, title: title, stores: stores });
  return annOut_(rec, u);
}
function annRemove_(p, u) {
  var a = read_('Announcements').filter(function (x) { return x.id === p.id; })[0];
  if (!a) throw err_('Announcement not found.');
  if (a.by !== u.id) throw err_('Only ' + nameOf_(a.by) + ' can remove this announcement.');
  a.active = 'FALSE'; a.updated = nowLocal_(); update_('Announcements', a);
  audit_(u, 'ann.remove', { id: a.id, title: a.title });
  return { ok: true };
}
function annPhoto_(p, u) {
  var a = read_('Announcements').filter(function (x) { return list_(x.photos).indexOf(p.photoId) >= 0; })[0];
  if (!a || !annVisible_(a, u)) throw err_('Photo not found.');
  var blob;
  try { blob = DriveApp.getFileById(p.photoId).getBlob(); } catch (e) { throw err_('This photo was deleted.'); }
  return { image: 'data:image/jpeg;base64,' + Utilities.base64Encode(blob.getBytes()) };
}

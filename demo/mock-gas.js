/**
 * DEMO ONLY — a tiny stand-in for Google Sheets so the site can run without a spreadsheet.
 * Used when js/config.js has no API_URL. Data is stored in this browser (localStorage).
 * Not used at all once the real Apps Script URL is set.
 */
(function (global) {
  var KEY = 'haze_demo_db_v12';
  var mem = {};
  var store = (function () {
    try { return JSON.parse(global.localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  })();
  function save() { try { global.localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} }
  function unq(v) { v = v == null ? '' : v; return (typeof v === 'string' && v.charAt(0) === "'") ? v.slice(1) : v; }

  function Sheet(name) { this.name = name; }
  Sheet.prototype.rows = function () { return store[this.name]; };
  Sheet.prototype.getLastColumn = function () { var m = 0; this.rows().forEach(function (r) { if (r.length > m) m = r.length; }); return m; };
  Sheet.prototype.getLastRow = function () { return this.rows().length; };
  Sheet.prototype.getDataRange = function () {
    var self = this;
    return { getValues: function () { var w = self.getLastColumn(); return self.rows().length ? self.rows().map(function (r) { var c = r.slice(); while (c.length < w) c.push(''); return c; }) : [[]]; } };
  };
  Sheet.prototype.appendRow = function (vals) { this.rows().push(vals.map(unq)); save(); return this; };
  Sheet.prototype.deleteRow = function (r) { this.rows().splice(r - 1, 1); save(); };
  Sheet.prototype.setFrozenRows = function () {};
  Sheet.prototype.getRange = function (r, c, nr, nc) {
    var self = this; nr = nr || 1; nc = nc || 1;
    var rng = {
      setValues: function (v) {
        var rows = self.rows();
        for (var i = 0; i < nr; i++) {
          while (rows.length < r + i) rows.push([]);
          var row = rows[r - 1 + i];
          for (var j = 0; j < nc; j++) row[c - 1 + j] = unq(v[i][j]);
        }
        save(); return rng;
      },
      getValues: function () {
        var out = [];
        for (var i = 0; i < nr; i++) { var row = self.rows()[r - 1 + i] || []; var o = []; for (var j = 0; j < nc; j++) o.push(row[c - 1 + j] == null ? '' : row[c - 1 + j]); out.push(o); }
        return out;
      },
      setFontWeight: function () { return rng; },
      clearContent: function () { var rows = self.rows(); for (var i = 0; i < nr; i++) { var row = rows[r - 1 + i]; if (row) for (var j = 0; j < nc; j++) row[c - 1 + j] = ''; } save(); return rng; }
    };
    return rng;
  };

  var ss = {
    getSheetByName: function (n) { return store[n] ? new Sheet(n) : null; },
    insertSheet: function (n) { store[n] = []; save(); return new Sheet(n); }
  };
  // Archive spreadsheets (demo: kept in memory only)
  var books = {};
  function Book(id, name) {
    var tabs = {};
    this.getId = function () { return id; }; this.getName = function () { return name; }; this.tabs = tabs;
    this.getSheetByName = function (n) { return tabs[n] || null; };
    this.insertSheet = function (n) { var rows = []; var sh = new Sheet('__' + id + '_' + n); store['__' + id + '_' + n] = rows; tabs[n] = sh; return sh; };
  }
  global.SpreadsheetApp = {
    getActiveSpreadsheet: function () { return ss; },
    create: function (name) { var id = 'ARCH' + Object.keys(books).length; books[id] = new Book(id, name); return books[id]; },
    openById: function (id) { if (!books[id]) throw new Error('not found'); return books[id]; }
  };
  var props = {};
  global.PropertiesService = { getScriptProperties: function () { return { getProperty: function (k) { return props[k] || null; }, setProperty: function (k, v) { props[k] = v; } }; } };
  global.__books = books;
  // Demo Google Drive for punch photos (kept in memory, lost on reload)
  var files = {}, folders = {}, fid = 0;
  function Folder(name) { var id = 'F' + (++fid); this.id = id; this.name = name; this.kids = []; this.trashed = false; folders[id] = this; }
  Folder.prototype.getId = function () { return this.id; };
  Folder.prototype.getName = function () { return this.name; };
  Folder.prototype.setTrashed = function (t) { this.trashed = t; };
  function iter(list) { var i = 0; return { hasNext: function () { return i < list.length; }, next: function () { return list[i++]; } }; }
  Folder.prototype.getFolders = function () { return iter(this.kids.filter(function (k) { return k instanceof Folder && !k.trashed; })); };
  Folder.prototype.getFoldersByName = function (n) { return iter(this.kids.filter(function (k) { return k instanceof Folder && k.name === n && !k.trashed; })); };
  Folder.prototype.createFolder = function (n) { var f = new Folder(n); this.kids.push(f); return f; };
  Folder.prototype.createFile = function (blob) { var id = 'D' + (++fid); files[id] = { id: id, blob: blob, folder: this }; this.kids.push(files[id]); return { getId: function () { return id; } }; };
  global.DriveApp = {
    createFolder: function (n) { return new Folder(n); },
    getFolderById: function (id) { if (!folders[id]) throw new Error('no folder'); return folders[id]; },
    getFileById: function (id) { var f = files[id]; if (!f || f.folder.trashed) throw new Error('no file'); return { getBlob: function () { return f.blob; } }; }
  };
  global.__drive = { files: files, folders: folders };


  // Demo-only digest (not cryptographic) — the real backend uses Google's SHA-256.
  function fakeDigest(s) {
    var out = [], h = 2166136261;
    for (var k = 0; k < 32; k++) {
      for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i) + k; h = Math.imul(h, 16777619) >>> 0; }
      out.push((h & 255) - 128);
    }
    return out;
  }
  global.Utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    computeDigest: function (alg, s) { return fakeDigest(String(s)); },
    getUuid: function () { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
  };

  global.Utilities.base64Decode = function (b64) { return { b64: b64 }; };
  global.Utilities.base64Encode = function (bytes) { return bytes.b64; };
  global.Utilities.newBlob = function (bytes, type, name) { return { getBytes: function () { return bytes; }, type: type, name: name }; };
  // Demo: emails are not really sent; they are recorded so the app can show "Email sent".
  global.MailApp = { sent: [], sendEmail: function (o) { this.sent.push({ to: o.to, subject: o.subject }); } };

  global.HazeDemo = {
    store: function () { return store; },
    reset: function () { store = {}; save(); },
    isEmpty: function () { return !store.Users; }
  };
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * ระบบขอเบิกค่าตอบแทนล่วงเวลา — Google Apps Script (ฝั่งเซิร์ฟเวอร์)
 * เข้าสู่ระบบด้วยชื่อผู้ใช้/รหัสผ่านที่ผู้ดูแลกำหนด (ไม่ใช้ Google login)
 *
 * Script Properties ที่ต้องตั้ง (Project Settings > Script properties):
 *   SESSION_SECRET  = ข้อความสุ่มยาว ๆ (ใช้เซ็นโทเคนเข้าสู่ระบบ)
 *   ADMIN_USERNAME  = ชื่อผู้ใช้ผู้ดูแลคนแรก (เช่น admin)
 *   ADMIN_PASSWORD  = รหัสผ่านผู้ดูแลคนแรก (อย่างน้อย 6 ตัว; เปลี่ยนในระบบแล้วลบ property นี้ทิ้งได้)
 * แล้วรันฟังก์ชัน setup() หนึ่งครั้งเพื่อสร้างชีตเริ่มต้น
 */
var USERS_SHEET = '_Users', INDEX_SHEET = '_Index', CONFIG_SHEET = '_Config';
var USER_COLS = ['id', 'username', 'name', 'position', 'acting', 'dept', 'supName', 'supPos', 'role', 'active', 'deleted', 'salt', 'pw'];
var SESSION_HOURS = 8;
var INDEX_COLS = ['uid', 'ym', 'reqCount', 'actCount', 'hours', 'filled', 'sent', 'updatedAt'];
var DOC_COLS = ['ym', 'seq', 'reqDay', 'day', 'task', 'in', 'out', 'h', 'skip', 'sent'];

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function props_() { return PropertiesService.getScriptProperties(); }

/* ---------- จุดเข้า ---------- */
function doGet() { return json_({ ok: true, data: 'OT system API is running' }); }

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var req = JSON.parse(e.postData.contents);
    var writes = { saveMonth: 1, upsertUser: 1, deleteUser: 1, saveConfig: 1, changePassword: 1, importUsers: 1 };
    if (writes[req.action]) lock.waitLock(20000);
    return json_({ ok: true, data: route_(req) });
  } catch (err) {
    return json_({ ok: false, error: err.message, code: err.code || 'error' });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function fail_(msg, code) { var e = new Error(msg); e.code = code; throw e; }

/* ---------- รหัสผ่านและโทเคน ---------- */
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function hash_(salt, pw) {
  var h = salt + '|' + pw;
  for (var i = 0; i < 1000; i++) h = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt));
  return h;
}
function secret_() {
  var k = props_().getProperty('SESSION_SECRET');
  if (!k || k.length < 16) fail_('ยังไม่ได้ตั้ง SESSION_SECRET (อย่างน้อย 16 ตัวอักษร)', 'error');
  return k;
}
function sign_(txt) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(txt, secret_())); }
function makeToken_(uid) { var body = uid + '.' + (Date.now() + SESSION_HOURS * 3600 * 1000); return body + '.' + sign_(body); }
function verifyToken_(token) {
  var p = String(token || '').split('.');
  if (p.length !== 3) fail_('กรุณาเข้าสู่ระบบ', 'unauthorized');
  if (sign_(p[0] + '.' + p[1]) !== p[2]) fail_('โทเคนไม่ถูกต้อง', 'unauthorized');
  if (Number(p[1]) < Date.now()) fail_('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่', 'unauthorized');
  return p[0];
}
function doLogin_(username, password) {
  username = String(username || '').trim().toLowerCase();
  var cache = CacheService.getScriptCache(), key = 'fail_' + username, fails = Number(cache.get(key) || 0);
  if (fails >= 5) fail_('ใส่รหัสผิดหลายครั้ง กรุณารอ 10 นาที', 'forbidden');
  var u = users_().filter(function (x) { return String(x.username).toLowerCase() === username; })[0];
  if (!u || !u.pw || hash_(u.salt, String(password || '')) !== u.pw) {
    cache.put(key, String(fails + 1), 600);
    fail_('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', 'forbidden');
  }
  if (!u.active) fail_('บัญชีถูกปิดใช้งาน', 'forbidden');
  cache.remove(key);
  return u;
}

/* ---------- ตาราง ---------- */
function sheet_(name, cols) {
  var s = ss_().getSheetByName(name);
  if (!s) {
    s = ss_().insertSheet(name);
    s.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    s.setFrozenRows(1);
    s.getRange(2, 1, s.getMaxRows() - 1, cols.length).setNumberFormat('@');
  }
  return s;
}
function readAll_(s, cols) {
  var n = s.getLastRow();
  if (n < 2) return [];
  var vals = s.getRange(2, 1, n - 1, cols.length).getValues();
  return vals.map(function (r, i) {
    var o = { _row: i + 2 };
    cols.forEach(function (c, j) { o[c] = r[j] === null ? '' : r[j]; });
    return o;
  });
}
function users_() {
  return readAll_(sheet_(USERS_SHEET, USER_COLS), USER_COLS).filter(function (u) { return String(u.deleted) !== 'true'; }).map(function (u) {
    u.active = String(u.active) === 'true';
    return u;
  });
}
function pubUser_(u) {
  var o = {}; USER_COLS.forEach(function (c) { if (['deleted', 'salt', 'pw'].indexOf(c) < 0) o[c] = u[c]; });
  o.active = !!u.active; return o;
}
function me_(token) {
  var uid = verifyToken_(token);
  var u = users_().filter(function (x) { return String(x.id) === uid; })[0];
  if (!u) fail_('ไม่พบบัญชี', 'unauthorized');
  if (!u.active) fail_('บัญชีถูกปิดใช้งาน', 'forbidden');
  return u;
}
function writeUser_(u, password) {
  var s = sheet_(USERS_SHEET, USER_COLS);
  var found = readAll_(s, USER_COLS).filter(function (x) { return x.id === u.id; })[0];
  var salt = found ? String(found.salt) : '', pw = found ? String(found.pw) : '';
  if (password) { salt = Utilities.getUuid(); pw = hash_(salt, password); }
  var o = Object.assign({}, u, { deleted: 'false', salt: salt, pw: pw });
  var row = USER_COLS.map(function (c) { return o[c] === undefined ? '' : String(o[c]); });
  if (found) s.getRange(found._row, 1, 1, row.length).setValues([row]);
  else s.getRange(s.getLastRow() + 1, 1, 1, row.length).setValues([row]);
}

/* ---------- ตั้งค่าเอกสาร ---------- */
function getCfg_() {
  var s = sheet_(CONFIG_SHEET, ['form', 'json']), out = {};
  readAll_(s, ['form', 'json']).forEach(function (r) { try { out[r.form] = JSON.parse(r.json); } catch (e) {} });
  return out;
}

/* ---------- เส้นทางคำสั่ง ---------- */
function route_(req) {
  if (req.action === 'login') { var lu = doLogin_(req.username, req.password); return { token: makeToken_(lu.id), user: pubUser_(lu), cfg: getCfg_() }; }
  var u = me_(req.token), isAdmin = u.role === 'admin';
  function guard(uid) { if (String(uid) !== String(u.id) && !isAdmin) fail_('ไม่มีสิทธิ์', 'forbidden'); }
  function adminOnly() { if (!isAdmin) fail_('ไม่มีสิทธิ์', 'forbidden'); }
  switch (req.action) {
    case 'me': return { user: pubUser_(u), cfg: getCfg_() };
    case 'importUsers': adminOnly(); return importUsers_(req.users || []);
    case 'changePassword': return changePassword_(u, req.oldPassword, req.newPassword);
    case 'getIndex': guard(req.uid); return getIndex_(req.uid);
    case 'getMonth': guard(req.uid); return getMonth_(req.uid, req.ym);
    case 'saveMonth': guard(req.uid); return saveMonth_(req.uid, req.ym, req.entries || [], !!req.sent);
    case 'listUsers': adminOnly(); return users_().map(pubUser_);
    case 'upsertUser': adminOnly(); return upsertUser_(req.user);
    case 'deleteUser': adminOnly(); return deleteUser_(req.id, u.id);
    case 'getOverview': adminOnly(); return getOverview_(req.ym);
    case 'saveConfig': adminOnly(); return saveConfig_(req.form, req.cfg);
  }
  fail_('ไม่รู้จักคำสั่ง ' + req.action, 'error');
}

function getIndex_(uid) {
  return readAll_(sheet_(INDEX_SHEET, INDEX_COLS), INDEX_COLS).filter(function (r) { return String(r.uid) === String(uid); }).map(idxOut_);
}
function idxOut_(r) {
  return { uid: String(r.uid), ym: String(r.ym), reqCount: Number(r.reqCount) || 0, actCount: Number(r.actCount) || 0, hours: Number(r.hours) || 0, filled: String(r.filled) === 'true', sent: String(r.sent) === 'true', updatedAt: String(r.updatedAt) };
}
function tabName_(uid) { return 'U_' + String(uid).replace(/[^A-Za-z0-9_-]/g, ''); }

function getMonth_(uid, ym) {
  var s = ss_().getSheetByName(tabName_(uid));
  if (!s) return { entries: [], sent: false };
  var rows = readAll_(s, DOC_COLS).filter(function (r) { return String(r.ym) === String(ym); });
  rows.sort(function (a, b) { return Number(a.seq) - Number(b.seq); });
  return {
    sent: rows.length ? String(rows[0].sent) === 'true' : false,
    entries: rows.map(function (r) {
      return { reqDay: String(r.reqDay), day: String(r.day), task: String(r.task), in: String(r.in), out: String(r.out), h: String(r.h), skip: String(r.skip) === 'true' };
    })
  };
}

function saveMonth_(uid, ym, entries, sent) {
  if (!/^\d{4}-\d{2}$/.test(String(ym))) fail_('รูปแบบเดือนไม่ถูกต้อง', 'error');
  var s = sheet_(tabName_(uid), DOC_COLS);
  // ลบแถวเดิมของเดือนนี้ แล้วเขียนใหม่ทั้งชุด (เก็บแค่ของคนนี้ จึงเร็วและไม่ปะปนกัน)
  var n = s.getLastRow();
  if (n >= 2) {
    var yms = s.getRange(2, 1, n - 1, 1).getValues();
    for (var i = yms.length - 1; i >= 0; i--) if (String(yms[i][0]) === String(ym)) s.deleteRow(i + 2);
  }
  if (entries.length) {
    var rows = entries.map(function (e, i) {
      return [ym, i + 1, e.reqDay || '', e.day || '', e.task || '', e.in || '', e.out || '', e.h === undefined ? '' : String(e.h), e.skip ? 'true' : 'false', sent ? 'true' : 'false'];
    });
    var start = s.getLastRow() + 1;
    s.getRange(start, 1, rows.length, DOC_COLS.length).setNumberFormat('@').setValues(rows);
  }
  // อัปเดตดัชนีกลาง (หน้าแรกอ่านแค่ชีตนี้ จึงโหลดเร็ว)
  var act = entries.filter(function (e) { return !e.skip && e.day; });
  var hours = act.reduce(function (a, e) { return a + (parseFloat(e.h) || 0); }, 0);
  var row = [uid, ym, entries.filter(function (e) { return e.reqDay; }).length, act.length, Math.round(hours * 10) / 10,
    (act.length > 0 && act.every(function (e) { return (parseFloat(e.h) || 0) > 0; })) ? 'true' : 'false', sent ? 'true' : 'false', new Date().toISOString()].map(String);
  var xs = sheet_(INDEX_SHEET, INDEX_COLS), all = readAll_(xs, INDEX_COLS);
  var f = all.filter(function (r) { return String(r.uid) === String(uid) && String(r.ym) === String(ym); })[0];
  if (!entries.length) { if (f) xs.deleteRow(f._row); }
  else if (f) xs.getRange(f._row, 1, 1, row.length).setValues([row]);
  else xs.getRange(xs.getLastRow() + 1, 1, 1, row.length).setNumberFormat('@').setValues([row]);
  return { ok: true };
}

function upsertUser_(u) {
  if (!u || !u.username || !u.name) fail_('ต้องระบุชื่อผู้ใช้และชื่อ-นามสกุล', 'error');
  u.username = String(u.username).trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(u.username)) fail_('ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - ความยาว 3-30 ตัว', 'error');
  var dup = users_().filter(function (x) { return String(x.username).toLowerCase() === u.username && x.id !== u.id; })[0];
  if (dup) fail_('ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว', 'error');
  var password = String(u.password || '');
  if (!u.id && password.length < 6) fail_('รหัสผ่านต้องมีอย่างน้อย 6 ตัว', 'error');
  if (password && password.length < 6) fail_('รหัสผ่านต้องมีอย่างน้อย 6 ตัว', 'error');
  if (!u.id) u.id = 'u' + Date.now();
  u.role = u.role === 'admin' ? 'admin' : 'user';
  delete u.password;
  writeUser_(u, password);
  return pubUser_(u);
}
function importUsers_(list) {
  if (list.length > 300) fail_('นำเข้าได้ครั้งละไม่เกิน 300 รายการ', 'error');
  var done = 0, errors = [], stamp = Date.now();
  var byName = {}; users_().forEach(function (x) { byName[String(x.username).toLowerCase()] = x; });
  list.forEach(function (u, i) {
    try {
      var key = String(u.username || '').trim().toLowerCase(), ex = byName[key];
      if (ex) { u.id = ex.id; delete u.password; } else { u.id = 'u' + stamp + '_' + i; }
      upsertUser_(u); done++;
    } catch (err) { errors.push({ username: String(u.username || ''), message: err.message }); }
  });
  return { done: done, errors: errors };
}
function changePassword_(u, oldPw, newPw) {
  if (hash_(u.salt, String(oldPw || '')) !== u.pw) fail_('รหัสผ่านเดิมไม่ถูกต้อง', 'error');
  if (String(newPw || '').length < 6) fail_('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัว', 'error');
  writeUser_(pubUser_(u), String(newPw));
  return { ok: true };
}
function deleteUser_(id, myId) {
  if (id === myId) fail_('ลบบัญชีของตนเองไม่ได้', 'error');
  var s = sheet_(USERS_SHEET, USER_COLS), f = readAll_(s, USER_COLS).filter(function (x) { return x.id === id; })[0];
  if (!f) return { ok: true };
  // ไม่ลบข้อมูลจริง: ทำเครื่องหมายว่าลบและปิดใช้งาน แท็บ U_<id> ยังอยู่เป็นหลักฐาน
  s.getRange(f._row, USER_COLS.indexOf('deleted') + 1).setValue('true');
  s.getRange(f._row, USER_COLS.indexOf('active') + 1).setValue('false');
  return { ok: true };
}
function getOverview_(ym) {
  var idx = readAll_(sheet_(INDEX_SHEET, INDEX_COLS), INDEX_COLS).filter(function (r) { return String(r.ym) === String(ym); }).map(idxOut_);
  return users_().filter(function (u) { return u.active; }).map(function (u) {
    var r = idx.filter(function (i) { return i.uid === String(u.id); })[0] || { reqCount: 0, actCount: 0, hours: 0, filled: false, sent: false };
    return { uid: u.id, name: u.name, ym: ym, reqCount: r.reqCount, actCount: r.actCount, hours: r.hours, filled: r.filled, sent: r.sent };
  });
}
function saveConfig_(form, cfg) {
  if (['req', 'sum', 'sign', 'calc'].indexOf(form) < 0) fail_('ชื่อแบบฟอร์มไม่ถูกต้อง', 'error');
  var s = sheet_(CONFIG_SHEET, ['form', 'json']), f = readAll_(s, ['form', 'json']).filter(function (r) { return r.form === form; })[0];
  var row = [form, JSON.stringify(cfg || {})];
  if (f) s.getRange(f._row, 1, 1, 2).setValues([row]); else s.getRange(s.getLastRow() + 1, 1, 1, 2).setValues([row]);
  return { ok: true };
}

/* ---------- รันครั้งเดียวหลังวางโค้ด ---------- */
function setup() {
  sheet_(USERS_SHEET, USER_COLS); sheet_(INDEX_SHEET, INDEX_COLS); sheet_(CONFIG_SHEET, ['form', 'json']);
  var def = ss_().getSheetByName('Sheet1') || ss_().getSheetByName('ชีต1');
  if (def && ss_().getSheets().length > 1) ss_().deleteSheet(def);
  secret_();
  var un = props_().getProperty('ADMIN_USERNAME'), pw = props_().getProperty('ADMIN_PASSWORD');
  if (!un || !pw || pw.length < 6) throw new Error('ตั้ง Script properties ADMIN_USERNAME และ ADMIN_PASSWORD (6 ตัวขึ้นไป) ก่อน แล้วรัน setup() อีกครั้ง');
  if (!users_().length) {
    writeUser_({ id: 'u' + Date.now(), username: un.toLowerCase(), name: 'ผู้ดูแลระบบ', position: 'ผู้ดูแลระบบ', acting: '', dept: '', supName: '', supPos: '', role: 'admin', active: true }, pw);
  }
  Logger.log('พร้อมใช้งาน — ผู้ดูแลระบบคนแรก: ' + un + ' (เข้าระบบแล้วเปลี่ยนรหัสผ่าน และลบ ADMIN_PASSWORD ออกจาก Script properties)');
}

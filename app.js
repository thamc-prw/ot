// ระบบขอเบิกค่าตอบแทนล่วงเวลา — ส่วนหน้าเว็บ (ไม่ต้องใช้ framework)
(function () {
  'use strict';
  var CFG = window.APP_CONFIG, API = window.API;
  var MM = 3.7795;
  var MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  var MS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  /* ---------- helpers ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(s) { var v = parseFloat(s); return isNaN(v) ? 0 : v; }
  function fmt(n) { return n > 0 ? String(Math.round(n * 10) / 10) : ''; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function parts(ym) { var a = ym.split('-'); return { y: Number(a[0]), m: Number(a[1]) }; }
  function dim(ym) { var p = parts(ym); return new Date(p.y - 543, p.m, 0).getDate(); }
  function ymLabel(ym) { var p = parts(ym); return MONTHS[p.m - 1] + ' ' + p.y; }
  function fmtDate(ym, day) { var p = parts(ym); return day + ' ' + MS[p.m - 1] + ' ' + String(p.y).slice(2); }
  function prevYm(ym) { var p = parts(ym); return p.m === 1 ? (p.y - 1) + '-12' : p.y + '-' + pad(p.m - 1); }
  var NOW = new Date();
  var NOW_YM = (NOW.getFullYear() + 543) + '-' + pad(NOW.getMonth() + 1);
  function isoOf(ym, day) { var p = parts(ym); return day ? ((p.y - 543) + '-' + pad(p.m) + '-' + pad(Number(day))) : ''; }
  function dayFromIso(ym, v) { if (!v) return ''; var a = v.split('-'), p = parts(ym); if (Number(a[0]) !== p.y - 543 || Number(a[1]) !== p.m) return ''; return String(Number(a[2])); }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function posLine(u) { return u.position + (u.acting ? 'ปฏิบัติหน้าที่' + u.acting : ''); }
  var TRASH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  var LOGO = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

  /* ---------- ค่าเริ่มต้นของเอกสาร (ผู้ดูแลแก้ได้ในแท็บ ตั้งค่าเอกสาร) ---------- */
  var HOURS_CFG = { title: 'หลักฐานการจ่ายเงินค่าตอบแทนการปฏิบัติงานนอกเวลา ประจำเดือน', posLabel: 'ตำแหน่ง', colDate: 'วันที่', colTask: 'ภาระงาน', colHours: 'รวมชั่วโมง', totalLabel: 'รวม', sigWorker: 'ผู้ปฏิบัติงาน', sigSup: 'หัวหน้างาน', mt: 17, mx: 15, fs: 14, rowH: 12, minRows: 8, cw: [15, 67, 18], sigW: 105, sigGap: 15, sigAlign: 'right', font: 'TH Sarabun New', fontCustom: '' };
  var SIGN_CFG = { title: 'ตารางบันทึกลงชื่อเข้าปฏิบัติงานหน่วยงาน (แนบเบิก)', colSeq: 'ลำดับ', colName: 'ชื่อ - นามสกุล', colPos: 'ตำแหน่ง', colDept: 'หน่วยงาน', colDate: 'วัน/เดือน/ปี', colTime: 'เวลาลงปฏิบัติงาน', colIn: 'เข้า', colOut: 'ออก', colSign: 'ลายมือชื่อ', note: 'หมายเหตุ (พนักงานต้อง scan นิ้ว ลงเวลาเข้าและออก)', cert: 'ขอรับรองการปฏิบัติงานจริง', sigWorker: 'ผู้ปฏิบัติงาน', sigSup: 'หัวหน้างาน', mt: 17, mx: 13, fs: 13, rowH: 14, minRows: 8, cw: [6, 16, 16, 17, 12, 8, 8, 17], sigW: 95, sigGap: 10, sigAlign: 'right', font: 'TH Sarabun New', fontCustom: '' };
  var CALC_DEFAULT = { workEnd: '16:30', rounding: 'h1', weekday: 'after', weekend: 'full', breakH: 0 };
  var DEFAULTS = { req: HOURS_CFG, sum: HOURS_CFG, sign: SIGN_CFG };
  var RANGE = { mt: [5, 40, 1], mx: [5, 30, 1], fs: [12, 18, 0.5], rowH: [8, 20, 0.5], minRows: [4, 12, 1], sigW: [60, 140, 5], sigGap: [5, 40, 1] };
  var NUM_LABEL = { mt: 'ขอบบน (มม.)', mx: 'ขอบซ้าย-ขวา (มม.)', fs: 'ขนาดตัวอักษร (พอยต์)', rowH: 'ความสูงแถว (มม.)', minRows: 'จำนวนแถวขั้นต่ำต่อหน้า', sigW: 'กว้างบล็อกลายเซ็น (มม.)', sigGap: 'ระยะห่างลายเซ็น (มม.)' };
  var NUM_KEYS = ['mt', 'mx', 'fs', 'rowH', 'minRows', 'sigW', 'sigGap'];
  var HOURS_TEXT = [['title', 'หัวเรื่อง (ก่อนชื่อเดือน)'], ['posLabel', 'คำหน้าตำแหน่งในหัวตาราง'], ['colDate', 'หัวคอลัมน์ที่ 1'], ['colTask', 'หัวคอลัมน์ที่ 2'], ['colHours', 'หัวคอลัมน์ที่ 3'], ['totalLabel', 'คำว่า รวม'], ['sigWorker', 'ป้ายลายเซ็นผู้ปฏิบัติงาน'], ['sigSup', 'ป้ายลายเซ็นหัวหน้างาน']];
  var SIGN_TEXT = [['title', 'หัวเรื่องตาราง'], ['colSeq', 'หัวคอลัมน์ ลำดับ'], ['colName', 'หัวคอลัมน์ ชื่อ-นามสกุล'], ['colPos', 'หัวคอลัมน์ ตำแหน่ง'], ['colDept', 'หัวคอลัมน์ หน่วยงาน'], ['colDate', 'หัวคอลัมน์ วัน/เดือน/ปี'], ['colTime', 'หัวกลุ่ม เวลาลงปฏิบัติงาน'], ['colIn', 'หัวคอลัมน์ เข้า'], ['colOut', 'หัวคอลัมน์ ออก'], ['colSign', 'หัวคอลัมน์ ลายมือชื่อ'], ['note', 'หมายเหตุใต้ตาราง'], ['cert', 'ข้อความรับรอง'], ['sigWorker', 'ป้ายลายเซ็นผู้ปฏิบัติงาน'], ['sigSup', 'ป้ายลายเซ็นหัวหน้างาน']];
  function effCfg(form) {
    var out = Object.assign({}, DEFAULTS[form], S.cfg[form] || {});
    Object.keys(RANGE).forEach(function (k) {
      var v = parseFloat(out[k]), r = RANGE[k];
      out[k] = isNaN(v) ? DEFAULTS[form][k] : Math.min(r[1], Math.max(r[0], v));
    });
    var n = DEFAULTS[form].cw.length;
    out.cw = (Array.isArray(out.cw) && out.cw.length === n && out.cw.every(function (x) { return !isNaN(parseFloat(x)); })) ? out.cw.map(Number) : DEFAULTS[form].cw.slice();
    if (['left', 'center', 'right'].indexOf(out.sigAlign) < 0) out.sigAlign = 'right';
    out.font = String(out.font || 'TH Sarabun New'); out.fontCustom = String(out.fontCustom || '');
    return out;
  }

  /* ---------- state ---------- */
  var S = {
    user: null, cfg: Object.assign(clone(DEFAULTS), { calc: clone(CALC_DEFAULT) }), view: 'home', ym: NOW_YM, step: 1, preview: false, viewUid: '',
    index: [], doc: null, users: [], adminTab: 'users', cfgForm: 'req', ovYm: prevYm(NOW_YM), ovRows: [],
    form: null, formErr: false, imp: { rows: [], file: '', supName: '', supPos: '', role: 'user', pwMode: 'code', pwFixed: '', result: null, busy: false, err: '' }, confirmDel: '', q: '', toast: '', loginErr: '', dirty: false
  };
  var $app = document.getElementById('app');

  function statusOf(r, ym) {
    if (!r || !r.actCount) return { label: 'ยังไม่มีรายการ', cls: 'chip-gray', action: false };
    if (r.sent) return { label: 'ส่งเอกสารแล้ว', cls: 'chip-green', action: false };
    if (r.filled) return { label: 'กรอกครบ พร้อมพิมพ์', cls: 'chip-teal', action: false };
    if (ym < NOW_YM) return { label: 'ครบเดือน · รอบันทึกจริง', cls: 'chip-amber', action: true };
    return { label: 'ขอล่วงหน้า', cls: 'chip-blue', action: false };
  }
  function rowFromDoc(doc) {
    var act = doc.entries.filter(function (e) { return !e.skip && e.day; });
    return {
      reqCount: doc.entries.filter(function (e) { return e.reqDay; }).length, actCount: act.length,
      hours: act.reduce(function (a, e) { return a + num(e.h); }, 0),
      filled: act.length > 0 && act.every(function (e) { return num(e.h) > 0; }), sent: !!doc.sent
    };
  }
  function monthKeys() {
    var k = S.index.map(function (r) { return r.ym; });
    k.push(NOW_YM);
    return k.filter(function (v, i) { return k.indexOf(v) === i; }).sort().reverse();
  }
  function fyOf(ym) { var p = parts(ym); return p.m >= 10 ? p.y + 1 : p.y; }
  function monthSelectHtml(selected) {
    var keys = monthKeys().concat([selected]), fy = fyOf(NOW_YM);
    for (var f = fy - 1; f <= fy + 1; f++) for (var i = 0; i < 12; i++) { var m = ((9 + i) % 12) + 1, y = m >= 10 ? f - 1 : f; keys.push(y + '-' + pad(m)); }
    keys = keys.filter(function (v, i) { return keys.indexOf(v) === i; }).sort();
    var groups = {}; keys.forEach(function (k) { (groups[fyOf(k)] = groups[fyOf(k)] || []).push(k); });
    return Object.keys(groups).sort().map(function (g) {
      return '<optgroup label="ปีงบประมาณ ' + g + '">' + groups[g].map(function (k) { return '<option value="' + k + '"' + (k === selected ? ' selected' : '') + '>' + ymLabel(k) + '</option>'; }).join('') + '</optgroup>';
    }).join('');
  }

  /* ---------- toast / loading ---------- */
  var toastTimer;
  function flash(msg) {
    S.toast = msg; var el = document.getElementById('toast');
    if (el) { el.textContent = msg; el.style.display = 'block'; } else render();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { S.toast = ''; var t = document.getElementById('toast'); if (t) t.style.display = 'none'; }, 2800);
  }
  function fail(e) {
    if (e && (e.code === 'unauthorized')) { logout(e.message); return; }
    flash((e && e.message) || 'เกิดข้อผิดพลาด');
  }

  /* ---------- data loading (แสดงข้อมูลแคชทันที แล้วอัปเดตจากเซิร์ฟเวอร์) ---------- */
  function loadIndex() {
    var key = 'ot_idx_' + S.viewUid, c = lsGet(key);
    if (c) { S.index = c; render(); }
    return API.call('getIndex', { uid: S.viewUid }).then(function (r) { S.index = r; lsSet(key, r); render(); }).catch(fail);
  }
  function openMonth(ym) {
    S.ym = ym; S.view = 'doc'; S.step = ym < NOW_YM ? 2 : 1; S.preview = false; S.dirty = false;
    var key = 'ot_doc_' + S.viewUid + '_' + ym, c = lsGet(key);
    S.doc = c || { entries: [], sent: false };
    render();
    return API.call('getMonth', { uid: S.viewUid, ym: ym }).then(function (r) {
      if (S.dirty || S.ym !== ym) return;
      S.doc = { entries: r.entries || [], sent: !!r.sent }; lsSet(key, S.doc); render();
    }).catch(fail);
  }
  var saveTimer;
  function scheduleSave() {
    S.dirty = true; setSaveState('กำลังบันทึก...');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(doSave, 900);
  }
  function doSave() {
    var uid = S.viewUid, ym = S.ym, doc = clone(S.doc);
    lsSet('ot_doc_' + uid + '_' + ym, doc);
    return API.call('saveMonth', { uid: uid, ym: ym, entries: doc.entries, sent: doc.sent }).then(function () {
      if (S.viewUid === uid && S.ym === ym) S.dirty = false;
      var r = rowFromDoc(doc); r.uid = uid; r.ym = ym;
      S.index = S.index.filter(function (x) { return x.ym !== ym; }); S.index.push(r); lsSet('ot_idx_' + uid, S.index);
      setSaveState('บันทึกแล้ว ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }));
    }).catch(function (e) { setSaveState('บันทึกไม่สำเร็จ'); fail(e); });
  }
  function setSaveState(t) { var el = document.getElementById('saveState'); if (el) el.textContent = t; }
  function flushSave() { if (S.dirty) { clearTimeout(saveTimer); return doSave(); } return Promise.resolve(); }

  var cfgTimer;
  function scheduleCfgSave(form) {
    clearTimeout(cfgTimer);
    cfgTimer = setTimeout(function () {
      API.call('saveConfig', { form: form, cfg: S.cfg[form] }).then(function () { flash('บันทึกการตั้งค่าเอกสารแล้ว ใช้กับทุกคนทันที'); }).catch(fail);
    }, 900);
  }

  /* ---------- session ---------- */
  function startSession(r) {
    S.user = r.user; S.viewUid = r.user.id; S.view = 'home';
    ['req', 'sum', 'sign'].forEach(function (f) { S.cfg[f] = Object.assign({}, clone(DEFAULTS[f]), (r.cfg && r.cfg[f]) || {}); });
    S.cfg.calc = Object.assign({}, CALC_DEFAULT, (r.cfg && r.cfg.calc) || {});
    if (r.user.role === 'admin') API.call('listUsers').then(function (u) { S.users = u; render(); }).catch(fail);
    render(); loadIndex();
  }
  function tryLogin(action, payload) {
    return API.call(action || 'me', payload).then(function (r) {
      if (r.token) { API.token = r.token; sessionStorage.setItem('ot_token', r.token); }
      S.loginErr = ''; startSession(r);
    }).catch(function (e) {
      sessionStorage.removeItem('ot_token'); API.token = ''; S.user = null; S.loginErr = e.message || 'เข้าสู่ระบบไม่สำเร็จ'; render();
    });
  }
  function logout(msg) {
    S.user = null; S.loginErr = msg || ''; API.token = ''; API.demoUid = ''; sessionStorage.removeItem('ot_token'); S.doc = null; S.view = 'home'; render();
  }
  function submitLogin() {
    var u = document.getElementById('lgUser').value.trim(), p = document.getElementById('lgPass').value;
    if (!u || !p) { S.loginErr = 'กรอกชื่อผู้ใช้และรหัสผ่าน'; render(); return; }
    tryLogin('login', { username: u, password: p });
  }

  /* ---------- คำนวณชั่วโมงจากเวลาเข้า-ออก ---------- */
  function toMin(t) { var m = /^(\d{1,2})[.:](\d{2})$/.exec(String(t || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
  function hm(min) { var h = Math.floor(min / 60), m = Math.round(min % 60); return h + ' ชม.' + (m ? ' ' + m + ' นาที' : ''); }
  function calcInfo(ym, day, tin, tout) {
    var a = toMin(tin), b = toMin(tout), c = Object.assign({}, CALC_DEFAULT, S.cfg.calc || {});
    if (a == null || b == null || !day) return { h: '', note: '' };
    if (b <= a) return { h: '', note: 'เวลาออกต้องมากกว่าเวลาเข้า (ข้ามเที่ยงคืนให้กรอกชั่วโมงเอง)' };
    var p = parts(ym), dow = new Date(p.y - 543, p.m - 1, Number(day)).getDay(), weekend = dow === 0 || dow === 6, span, why;
    var full = weekend ? c.weekend === 'full' : c.weekday === 'full';
    if (full) { span = b - a - (weekend ? num(c.breakH) * 60 : 0); why = (weekend ? 'วันเสาร์-อาทิตย์' : 'วันทำการ') + ' นับทั้งช่วงเวลาเข้า–ออก = ' + hm(span); }
    else { var we = toMin(c.workEnd); if (we == null) we = 990; span = b - Math.max(a, we); why = (weekend ? 'วันเสาร์-อาทิตย์' : 'วันทำการ') + ' นับเฉพาะหลัง ' + c.workEnd + ' = ' + hm(Math.max(0, span)); }
    span = Math.max(0, span);
    var v = c.rounding === 'exact' ? Math.round(span / 6) / 10 : c.rounding === 'h05' ? Math.floor(span / 30) / 2 : Math.floor(span / 60);
    return { h: v > 0 ? String(v) : '0', note: why + ' → ' + v + ' ชม.' };
  }
  function calcHours(ym, day, tin, tout) { return calcInfo(ym, day, tin, tout).h; }
  // เขียนทับ ชม. อัตโนมัติได้ ถ้าผู้ใช้ยังไม่ได้พิมพ์ตัวเลขเองในช่องนี้
  function canAuto(e, prev) { return !e._m && (e.h === '' || e.h == null || String(e.h) === '0' || String(e.h) === prev); }

  /* ---------- A4 forms ---------- */
  var FONT_LIST = ['TH Sarabun New', 'Sarabun', 'Noto Sans Thai', 'Noto Serif Thai', 'Prompt', 'Kanit', 'Niramit', 'K2D', 'Krub', 'Pridi', 'Taviraj', 'Mitr'];
  function fontStack(c) {
    var n = String(c.fontCustom || c.font || 'TH Sarabun New').replace(/['";<>{}]/g, '');
    return "'" + n + "','TH Sarabun New','Sarabun',sans-serif";
  }
  function hoursSheet(base, rows, total, c) {
    var list = rows.slice(); while (list.length < c.minRows) list.push({ date: '', task: '', hours: '' });
    var rowH = c.rowH * MM, gap = c.sigGap * MM, pos = base.posLine, short = pos.split('ปฏิบัติหน้าที่')[0];
    var td = 'border:1px solid #000;padding:4px;text-align:center;vertical-align:middle';
    var body = list.map(function (r) {
      return '<tr style="height:' + rowH + 'px"><td style="' + td + '">' + esc(r.date) + '</td><td style="' + td + ';padding:4px 8px;line-height:1.15">' + esc(r.task) + '</td><td style="' + td + '">' + esc(r.hours) + '</td></tr>';
    }).join('');
    var th = 'border:1px solid #000;padding:8px 4px;font-weight:700;text-align:center';
    return '<div class="sheet" style="width:794px;height:1123px;box-sizing:border-box;padding:' + (c.mt * MM) + 'px ' + (c.mx * MM) + 'px 40px;background:#fff;color:#000;font-family:' + fontStack(c) + ';font-size:' + (c.fs * 4 / 3) + 'px;line-height:1.3;display:flex;flex-direction:column;overflow:hidden">' +
      '<table style="width:100%;border-collapse:collapse;table-layout:fixed"><colgroup><col style="width:' + c.cw[0] + '%"><col style="width:' + c.cw[1] + '%"><col style="width:' + c.cw[2] + '%"></colgroup>' +
      '<thead><tr><th colspan="3" style="border:1px solid #000;padding:12px 8px;font-weight:700;text-align:center;line-height:1.4"><div>' + esc(c.title) + ' ' + esc(base.monthLabel) + '</div><div>' + esc(base.name) + ' ' + esc(c.posLabel) + ' ' + esc(short) + '</div></th></tr>' +
      '<tr><th style="' + th + '">' + esc(c.colDate) + '</th><th style="' + th + '">' + esc(c.colTask) + '</th><th style="' + th + '">' + esc(c.colHours) + '</th></tr></thead>' +
      '<tbody>' + body + '<tr style="height:' + rowH + 'px"><td colspan="2" style="' + td + ';font-weight:700">' + esc(c.totalLabel) + '</td><td style="' + td + ';font-weight:700">' + esc(total) + '</td></tr></tbody></table>' +
      '<div style="margin:' + gap + 'px 0 0;width:' + (c.sigW * MM) + 'px;display:flex;flex-direction:column;gap:' + gap + 'px;text-align:center;margin-left:' + (c.sigAlign === 'left' ? '0' : 'auto') + ';margin-right:' + (c.sigAlign === 'right' ? '0' : 'auto') + '">' +
      '<div><div style="white-space:pre">' + esc(c.sigWorker) + ' : ....................................................</div><div style="margin-top:6px">' + esc(base.name) + '</div><div style="line-height:1.2">' + esc(pos) + '</div></div>' +
      '<div><div style="white-space:pre">' + esc(c.sigSup) + ' : ........................................................</div><div style="margin-top:6px">' + esc(base.supName) + '</div><div style="line-height:1.2">' + esc(base.supPos) + '</div></div>' +
      '</div></div>';
  }
  function signSheet(base, rows, c) {
    var list = rows.map(function (r, i) { return { seq: i === 0 ? '1' : '', name: i === 0 ? base.name : '', pos: i === 0 ? base.posLine.split('ปฏิบัติหน้าที่')[0] : '', dept: i === 0 ? base.dept : '', date: r.date, tin: r.tin, tout: r.tout }; });
    while (list.length < c.minRows) list.push({ seq: '', name: '', pos: '', dept: '', date: '', tin: '', tout: '' });
    var rowH = c.rowH * MM, gap = c.sigGap * MM;
    var td = 'border:1px solid #000;padding:2px;text-align:center;vertical-align:middle';
    var body = list.map(function (r) {
      return '<tr style="height:' + rowH + 'px"><td style="' + td + ';font-weight:700">' + esc(r.seq) + '</td><td style="' + td + ';padding:2px 4px;line-height:1.1">' + esc(r.name) + '</td><td style="' + td + ';padding:2px 4px;line-height:1.1">' + esc(r.pos) + '</td><td style="' + td + ';padding:2px 4px;line-height:1.1">' + esc(r.dept) + '</td><td style="' + td + '">' + esc(r.date) + '</td><td style="' + td + '">' + esc(r.tin) + '</td><td style="' + td + '">' + esc(r.tout) + '</td><td style="border:1px solid #000"></td></tr>';
    }).join('');
    var th = 'border:1px solid #000;padding:4px 2px;font-weight:700;text-align:center';
    return '<div class="sheet" style="width:794px;height:1123px;box-sizing:border-box;padding:' + (c.mt * MM) + 'px ' + (c.mx * MM) + 'px 40px;background:#fff;color:#000;font-family:' + fontStack(c) + ';font-size:' + (c.fs * 4 / 3) + 'px;line-height:1.25;display:flex;flex-direction:column;overflow:hidden">' +
      '<div style="text-align:center;font-weight:700;font-size:1.1em;border:1px solid #000;border-bottom:0;padding:10px 8px">' + esc(c.title) + '</div>' +
      '<table style="width:100%;border-collapse:collapse;table-layout:fixed"><colgroup>' + c.cw.map(function (w) { return '<col style="width:' + w + '%">'; }).join('') + '</colgroup>' +
      '<thead><tr><th rowspan="2" style="' + th + '">' + esc(c.colSeq) + '</th><th rowspan="2" style="' + th + '">' + esc(c.colName) + '</th><th rowspan="2" style="' + th + '">' + esc(c.colPos) + '</th><th rowspan="2" style="' + th + '">' + esc(c.colDept) + '</th><th rowspan="2" style="' + th + '">' + esc(c.colDate) + '</th><th colspan="2" style="' + th + '">' + esc(c.colTime) + '</th><th rowspan="2" style="' + th + '">' + esc(c.colSign) + '</th></tr>' +
      '<tr><th style="' + th + '">' + esc(c.colIn) + '</th><th style="' + th + '">' + esc(c.colOut) + '</th></tr></thead><tbody>' + body + '</tbody></table>' +
      '<div style="margin-top:16px;font-size:0.95em">' + esc(c.note) + '</div>' +
      '<div style="margin-top:' + gap + 'px;width:' + (c.sigW * MM) + 'px;text-align:center;display:flex;flex-direction:column;gap:' + gap + 'px;margin-left:' + (c.sigAlign === 'left' ? '0' : 'auto') + ';margin-right:' + (c.sigAlign === 'right' ? '0' : 'auto') + '">' +
      '<div><div>' + esc(c.cert) + '</div><div style="margin-top:26px;white-space:pre">' + esc(c.sigWorker) + ' :………………………………………………………</div><div>(' + esc(base.name) + ')</div><div style="line-height:1.2">' + esc(base.posLine) + '</div></div>' +
      '<div><div style="white-space:pre">' + esc(c.sigSup) + ' :………………….……………………………………</div><div>(' + esc(base.supName) + ')</div><div style="line-height:1.2">' + esc(base.supPos) + '</div></div></div></div>';
  }
  var SAMPLE_BASE = { monthLabel: 'เดือน ปี', name: 'ชื่อ-นามสกุลผู้ปฏิบัติงาน', posLine: 'ตำแหน่ง', dept: 'หน่วยงาน', supName: 'ชื่อหัวหน้างาน', supPos: 'ตำแหน่งหัวหน้างาน' };
  var SAMPLE_ROWS = [];

  /* ---------- views ---------- */
  function owner() { return (S.users.filter(function (u) { return u.id === S.viewUid; })[0]) || S.user; }
  function headerHtml() {
    var admin = S.user.role === 'admin';
    function nv(v, t) { return '<button class="nv' + (S.view === v ? ' on' : '') + '" data-act="go" data-v="' + v + '">' + t + '</button>'; }
    return '<header class="noprint" style="background:#fff;border-bottom:1px solid #DAD6CE"><div style="max-width:1312px;margin:0 auto;padding:12px 24px;display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between">' +
      '<div style="display:flex;align-items:center;gap:12px"><div aria-hidden="true" style="width:44px;height:44px;border-radius:10px;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center">' + LOGO + '</div><div><div style="font-size:19px;font-weight:700;line-height:1.2">ระบบขอเบิกค่าตอบแทนล่วงเวลา</div><div style="font-size:14px;color:#5C6070">' + esc(CFG.ORG_NAME) + '</div></div></div>' +
      '<nav aria-label="เมนูหลัก" style="display:flex;gap:6px;flex-wrap:wrap">' + nv('home', 'ประวัติเอกสาร') + nv('doc', 'เอกสารรายเดือน') + (admin ? nv('admin', 'ผู้ดูแลระบบ') : '') + '</nav>' +
      '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap"><div style="text-align:right"><div style="font-size:15px;font-weight:600">' + esc(S.user.name) + '</div><div style="font-size:13px;color:#5C6070">' + (admin ? 'ผู้ดูแลระบบ' : esc(posLine(S.user))) + '</div></div><a class="btn btn-sm" style="text-decoration:none" href="docs/manual.pdf" target="_blank" rel="noopener">คู่มือการใช้งาน</a><a class="btn btn-sm" style="text-decoration:none" href="docs/manual.pdf" download="คู่มือการใช้งาน-ระบบขอเบิกค่าตอบแทนล่วงเวลา.pdf">ดาวน์โหลดคู่มือ</a><button class="btn btn-sm" data-act="go" data-v="pw">เปลี่ยนรหัสผ่าน</button><button class="btn btn-sm" data-act="logout">ออกจากระบบ</button></div></div></header>';
  }
  function chip(st) { return '<span class="chip ' + st.cls + '">' + st.label + '</span>'; }

  function homeHtml() {
    var u = owner(), admin = S.user.role === 'admin';
    var rows = monthKeys().map(function (m) {
      var r = S.index.filter(function (x) { return x.ym === m; })[0] || { reqCount: 0, actCount: 0, hours: 0, filled: false, sent: false };
      return { m: m, r: r, st: statusOf(r, m) };
    });
    var action = rows.filter(function (x) { return x.st.action; })[0];
    var totalH = rows.reduce(function (a, x) { return a + num(x.r.hours); }, 0);
    var pick = admin ? '<label class="lbl" style="width:280px">ดูประวัติของ<select class="inp" data-bind="viewUid">' + S.users.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === S.viewUid ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></label>' : '';
    return '<section style="display:flex;flex-direction:column;gap:20px"><div class="row between"><div><h1>ประวัติเอกสารรายเดือน</h1><p class="muted" style="margin:6px 0 0">' + esc(u.name) + ' · ' + esc(posLine(u)) + ' · ' + esc(u.dept) + '</p></div><div class="row">' + pick + '<button class="btn btn-primary" data-act="openMonth" data-ym="' + NOW_YM + '">+ ขอปฏิบัติงานเดือนนี้ (' + ymLabel(NOW_YM) + ')</button></div></div>' +
      (action ? '<div class="alert alert-warn row between" style="align-items:center"><div><div style="font-size:18px;font-weight:700">เดือน' + ymLabel(action.m) + ' ครบเดือนแล้ว</div><div>ขอล่วงหน้าไว้แล้ว เลือกเดือนนี้กลับมาแก้ไข เพิ่มหรือเปลี่ยนวันที่ปฏิบัติจริง กรอกเวลา แล้วพิมพ์เอกสารได้เลย</div></div><button class="btn btn-primary" data-act="openMonth" data-ym="' + action.m + '">บันทึกการปฏิบัติจริงเดือน' + ymLabel(action.m) + '</button></div>' : '') +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px">' +
      '<div class="card" style="padding:16px 20px"><div class="muted" style="font-size:14px">เอกสารที่มีรายการ</div><div style="font-size:32px;font-weight:700">' + rows.filter(function (x) { return x.r.actCount || x.r.reqCount; }).length + '</div></div>' +
      '<div class="card" style="padding:16px 20px"><div class="muted" style="font-size:14px">รอบันทึกการปฏิบัติจริง</div><div style="font-size:32px;font-weight:700;color:#6B4200">' + rows.filter(function (x) { return x.st.action; }).length + '</div></div>' +
      '<div class="card" style="padding:16px 20px"><div class="muted" style="font-size:14px">ชั่วโมงจริงรวม (ทุกเดือนที่แสดง)</div><div style="font-size:32px;font-weight:700">' + (fmt(totalH) || '0') + '</div></div></div>' +
      '<div class="card" style="overflow-x:auto"><table class="tbl"><thead><tr><th>เดือน</th><th>วันที่ขอ</th><th>วันที่ปฏิบัติจริง</th><th>ชม.จริง</th><th>สถานะ</th><th></th></tr></thead><tbody>' +
      rows.map(function (x) { return '<tr><td style="font-weight:600">' + ymLabel(x.m) + '</td><td>' + x.r.reqCount + '</td><td>' + x.r.actCount + '</td><td>' + (fmt(num(x.r.hours)) || '—') + '</td><td>' + chip(x.st) + '</td><td style="text-align:right"><button class="btn btn-sm" data-act="openMonth" data-ym="' + x.m + '">เปิดเอกสาร</button></td></tr>'; }).join('') +
      '</tbody></table></div></section>';
  }

  function docModel() {
    var doc = S.doc, ym = S.ym, u = owner();
    var idx = doc.entries.map(function (e, i) { return { e: e, i: i }; });
    var byDay = function (a, b) { return num(a.e.day || a.e.reqDay) - num(b.e.day || b.e.reqDay); };
    var act = idx.filter(function (x) { return !x.e.skip && x.e.day; }).sort(byDay).map(function (x) { return x.e; });
    var req = idx.filter(function (x) { return x.e.reqDay; }).sort(function (a, b) { return num(a.e.reqDay) - num(b.e.reqDay); });
    var base = { monthLabel: ymLabel(ym), name: u.name, posLine: posLine(u), dept: u.dept, supName: u.supName, supPos: u.supPos };
    return { idx: idx, byDay: byDay, act: act, req: req, base: base };
  }
  function capacity(c, sign) {
    var rowPx = c.rowH * MM;
    var rest = sign ? 1123 - c.mt * MM - 40 - 50 - 70 - 40 - 280 - 2 * c.sigGap * MM : 1123 - c.mt * MM - 40 - 150 - 2 * 110 - 2 * c.sigGap * MM - rowPx;
    return Math.max(1, Math.floor(rest / rowPx));
  }
  function docHtml() {
    var ym = S.ym, m = docModel(), st = statusOf(rowFromDoc(S.doc), ym), step = S.step;
    var opts = monthSelectHtml(ym);
    var u = owner();
    var tabs = ['ขอปฏิบัติงาน', 'สรุปการปฏิบัติงาน', 'ตารางลงลายมือชื่อ'].map(function (t, i) { return '<button class="tab' + (step === i + 1 ? ' on' : '') + '" data-act="step" data-step="' + (i + 1) + '"><span class="n">' + (i + 1) + '</span>' + t + '</button>'; }).join('');
    var head = '<div class="noprint row between"><div><div class="muted" style="font-size:15px">' + esc(u.name) + ' · ' + esc(u.dept) + '</div><h1 style="font-size:28px">เอกสารเบิกค่าตอบแทนนอกเวลา เดือน' + ymLabel(ym) + '</h1></div><div class="row"><label class="lbl" style="width:220px">เลือกเดือน<select class="inp" data-bind="month">' + opts + '</select></label><span style="margin-bottom:8px">' + chip(st) + '</span></div></div>' +
      (st.action ? '<div class="noprint alert alert-warn"><strong>ครบเดือนแล้ว</strong> · โหลดรายการที่ขอล่วงหน้ากลับมาแล้ว ไปที่ขั้นที่ 2 เพื่อปรับวันที่ที่ปฏิบัติจริง เพิ่มวันที่ขาด และกรอกเวลาเข้า–ออกกับชั่วโมง ตารางลงลายมือชื่อจะดึงเวลาไปให้เอง</div>' : '') +
      '<div class="noprint row" role="tablist" aria-label="ขั้นตอนเอกสาร" style="align-items:center">' + tabs + '<span id="saveState" class="muted" style="font-size:14px;margin-left:8px">' + (S.dirty ? 'กำลังบันทึก...' : '') + '</span><button class="btn btn-primary" style="margin-left:auto" data-act="preview">' + (S.preview ? 'กลับไปแก้ไข' : 'พรีวิวเอกสาร') + '</button></div>';
    return '<section style="display:flex;flex-direction:column;gap:18px">' + head + (S.preview ? previewHtml(m) : editorHtml(m)) + '</section>';
  }
  function editorHtml(m) {
    var ym = S.ym, step = S.step, dMin = isoOf(ym, 1), dMax = isoOf(ym, dim(ym)), u = owner(), body = '';
    var cs = step === 3 ? effCfg('sign') : effCfg(step === 1 ? 'req' : 'sum');
    var cap = capacity(cs, step === 3), count = step === 1 ? m.req.length : m.act.length;
    var warn = count > cap ? '<div class="alert alert-bad">รายการเกินกว่าที่ A4 หน้าเดียวรองรับ (ตามการตั้งค่าปัจจุบันได้ประมาณ ' + cap + ' รายการ) ให้ผู้ดูแลลดความสูงแถวหรือขนาดตัวอักษรในแท็บ ตั้งค่าเอกสาร</div>' : '';
    if (step === 1) {
      body = '<div class="card" style="padding:18px 20px;display:flex;flex-direction:column;gap:14px"><div class="row between" style="align-items:center"><div><div style="font-size:19px;font-weight:700">รายการขอปฏิบัติงานนอกเวลา</div><div class="muted" style="font-size:14px">เลือกวันที่จากปฏิทิน และระบุรายการงาน ไม่ต้องใส่เวลา · คีย์ล่วงหน้าได้ตลอดเดือน</div></div><button class="btn btn-primary" data-act="addReq">+ เพิ่มวันที่ขอ</button></div>' +
        m.req.map(function (x) {
          return '<div class="ecard erow"><label class="lbl f-date"><span>วันที่ขอ · <span style="font-weight:500">' + fmtDate(ym, x.e.reqDay) + '</span></span><input class="inp" type="date" min="' + dMin + '" max="' + dMax + '" value="' + isoOf(ym, x.e.reqDay) + '" data-bind="reqDate" data-i="' + x.i + '"></label>' +
            '<label class="lbl f-task">รายการ / ภาระงาน<input class="inp" type="text" value="' + esc(x.e.task) + '" data-bind="task" data-i="' + x.i + '"></label><button class="btn btn-danger f-btn" style="padding:0;width:44px" data-act="delReq" data-i="' + x.i + '" aria-label="ลบรายการ">' + TRASH + '</button></div>';
        }).join('') + (m.req.length ? '' : '<div class="empty">ยังไม่มีรายการในเดือนนี้ กด “เพิ่มวันที่ขอ” เพื่อเริ่มขอปฏิบัติงาน</div>') + '</div>';
    } else if (step === 2) {
      var list = m.idx.slice().sort(m.byDay);
      body = '<div class="card" style="padding:18px 20px;display:flex;flex-direction:column;gap:14px"><div class="row between" style="align-items:center"><div><div style="font-size:19px;font-weight:700">บันทึกการปฏิบัติจริง</div><div class="muted" style="font-size:14px">เปลี่ยนวันที่ เพิ่มวัน หรือทำเครื่องหมายว่าไม่ได้ปฏิบัติได้ หากทำงานนอกวันที่ขอไว้</div></div><button class="btn btn-primary" data-act="addAct">+ เพิ่มวันปฏิบัติ</button></div>' +
        list.map(function (x) {
          var e = x.e, tag = e.skip ? 'ไม่ได้ปฏิบัติ' : (!e.reqDay ? 'เพิ่มนอกวันที่ขอ' : (e.day !== e.reqDay ? 'ปฏิบัติต่างจากที่ขอ (ขอไว้ ' + fmtDate(ym, e.reqDay) + ')' : ''));
          var auto = calcHours(ym, e.day, e.in, e.out), hint = (auto !== '' && String(e.h) !== auto) ? '<button class="btn btn-sm" style="margin-top:2px" data-act="recalc" data-i="' + x.i + '">คำนวณใหม่ (' + auto + ' ชม.)</button>' : '';
          return '<div class="ecard erows" style="opacity:' + (e.skip ? '.55' : '1') + '">' + (tag ? '<div><span class="chip ' + (e.skip ? 'chip-gray' : 'chip-amber') + '">' + esc(tag) + '</span></div>' : '') +
            '<div class="erow"><label class="lbl f-date"><span>วันที่ปฏิบัติ · <span style="font-weight:500">' + (e.day ? fmtDate(ym, e.day) : '—') + '</span></span><input class="inp" type="date" min="' + dMin + '" max="' + dMax + '" value="' + isoOf(ym, e.day) + '" data-bind="actDate" data-i="' + x.i + '"></label><label class="lbl f-task">รายการ / ภาระงาน<input class="inp" type="text" value="' + esc(e.task) + '" data-bind="task" data-i="' + x.i + '"></label></div>' +
            '<div class="erow"><label class="lbl f-date">เวลาเข้า (สแกนนิ้ว)<input class="inp" type="time" value="' + esc((e.in || '').replace('.', ':')) + '" data-bind="in" data-i="' + x.i + '"></label><label class="lbl f-date">เวลาออก (สแกนนิ้ว)<input class="inp" type="time" value="' + esc((e.out || '').replace('.', ':')) + '" data-bind="out" data-i="' + x.i + '"></label><label class="lbl f-date">ชม.ที่ปฏิบัติจริง (คำนวณให้ แก้ได้)<input class="inp" type="number" min="0" step="0.5" value="' + esc(e.h) + '" data-bind="h" data-i="' + x.i + '"></label><div class="f-task" style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap"><span class="muted" id="cn' + x.i + '" style="font-size:14px;flex:1 1 220px;align-self:center">' + esc(calcInfo(ym, e.day, e.in, e.out).note) + '</span>' + hint + '<button class="btn btn-sm btn-danger" style="margin-left:auto;white-space:nowrap" data-act="delAct" data-i="' + x.i + '">' + (e.reqDay ? (e.skip ? 'ใช้รายการนี้' : 'ไม่ได้ปฏิบัติ') : 'ลบรายการ') + '</button></div></div></div>';
        }).join('') + (list.length ? '' : '<div class="empty">ยังไม่มีรายการ กด “เพิ่มวันปฏิบัติ” หรือไปขั้นที่ 1 เพื่อขอปฏิบัติงานก่อน</div>') + '</div>';
    } else {
      var miss = m.act.filter(function (e) { return !e.in || !e.out; }).length;
      body = '<div class="card" style="padding:18px 20px;display:flex;flex-direction:column;gap:14px"><div class="row between" style="align-items:center"><div><div style="font-size:19px;font-weight:700">เวลาเข้า–ออกจากหน้าสรุป</div><div class="muted" style="font-size:14px">ระบบดึงวันที่และเวลาจากขั้นที่ 2 ให้อัตโนมัติ กดพรีวิวเพื่อดูตาราง</div></div><button class="btn" data-act="step" data-step="2">แก้ไขที่ขั้นที่ 2</button></div>' +
        (miss ? '<div class="alert alert-warn">มี ' + miss + ' วันที่ยังไม่มีเวลาเข้าหรือออก กรอกให้ครบที่ขั้นที่ 2</div>' : '') +
        '<div style="overflow-x:auto;border:1px solid #DAD6CE;border-radius:10px"><table class="tbl"><thead><tr><th>วันที่</th><th>เข้า</th><th>ออก</th></tr></thead><tbody>' +
        m.act.map(function (e) { return '<tr><td style="font-weight:600">' + fmtDate(ym, e.day) + '</td><td>' + esc(e.in || '—') + '</td><td>' + esc(e.out || '—') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        (m.act.length ? '' : '<div class="empty">ยังไม่มีรายการปฏิบัติงานในเดือนนี้</div>') + '</div>';
    }
    return '<div class="noprint" style="max-width:960px;display:flex;flex-direction:column;gap:14px">' + warn + body +
      '<div class="card" style="padding:16px 20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px 20px;font-size:15px"><div><div class="muted" style="font-size:13px">ผู้ปฏิบัติงาน</div><div style="font-weight:600">' + esc(u.name) + '</div><div>' + esc(posLine(u)) + '</div></div><div><div class="muted" style="font-size:13px">หัวหน้างาน</div><div style="font-weight:600">' + esc(u.supName) + '</div><div>' + esc(u.supPos) + '</div></div><div class="muted" style="grid-column:1 / -1;font-size:13px">ข้อมูลผู้ลงนามและรูปแบบเอกสารกำหนดโดยผู้ดูแลระบบ ทุกคนจึงได้แบบฟอร์มเหมือนกัน</div></div></div>';
  }
  function sheetFor(m) {
    var ym = S.ym, step = S.step;
    if (step === 1) return hoursSheet(m.base, m.req.map(function (x) { return { date: fmtDate(ym, x.e.reqDay), task: x.e.task, hours: '' }; }), '', effCfg('req'));
    if (step === 2) return hoursSheet(m.base, m.act.map(function (e) { return { date: fmtDate(ym, e.day), task: e.task, hours: fmt(num(e.h)) }; }), fmt(m.act.reduce(function (a, e) { return a + num(e.h); }, 0)), effCfg('sum'));
    return signSheet(m.base, m.act.map(function (e) { return { date: fmtDate(ym, e.day), tin: e.in || '', tout: e.out || '' }; }), effCfg('sign'));
  }
  function previewHtml(m) {
    var z = Math.min(1, Math.max(0.5, (Math.min(window.innerWidth, 1312) - 80) / 794));
    var names = ['', 'แบบขอปฏิบัติงาน', 'แบบสรุปการปฏิบัติงาน', 'ตารางลงลายมือชื่อ'];
    return '<div style="display:flex;flex-direction:column;gap:12px;max-width:100%;margin:0 auto"><div class="noprint row between" style="align-items:center"><div style="font-size:16px;font-weight:700">ตัวอย่างเอกสาร A4 แนวตั้ง · ' + names[S.step] + '</div><div class="row"><button class="btn" data-act="preview">← กลับไปแก้ไข</button><button class="btn" data-act="toggleSent">' + (S.doc.sent ? 'ยกเลิกสถานะส่งแล้ว' : 'ทำเครื่องหมายว่าส่งแล้ว') + '</button><button class="btn btn-primary" data-act="print">พิมพ์หน้านี้</button></div></div>' +
      '<div style="overflow-x:auto;max-width:100%"><div class="pv" style="zoom:' + z + '">' + sheetFor(m) + '</div></div></div>';
  }

  /* ---------- admin ---------- */
  function adminHtml() {
    var t = S.adminTab;
    function tab(k, n) { return '<button class="tab' + (t === k ? ' on' : '') + '" data-act="aTab" data-tab="' + k + '">' + n + '</button>'; }
    return '<section style="display:flex;flex-direction:column;gap:18px"><div class="row between"><div><h1>ผู้ดูแลระบบ</h1><p class="muted" style="margin:6px 0 0">จัดการยูสเซอร์ ดูภาพรวมรายเดือน และตั้งค่ารูปแบบเอกสารที่ทุกคนใช้ร่วมกัน</p></div><div class="row">' + tab('users', 'จัดการยูสเซอร์') + tab('ov', 'ภาพรวมรายเดือน') + tab('imp', 'นำเข้าพนักงาน') + tab('doc', 'ตั้งค่าเอกสาร') + '</div></div>' +
      (t === 'users' ? usersHtml() : t === 'ov' ? overviewHtml() : t === 'imp' ? importHtml() : settingsHtml()) + '</section>';
  }
  var FIELDS = [['username', 'ชื่อผู้ใช้ (ใช้เข้าสู่ระบบ)'], ['name', 'ชื่อ-นามสกุล (พร้อมคำนำหน้า)'], ['position', 'ตำแหน่ง'], ['acting', 'ปฏิบัติหน้าที่ (ถ้ามี)'], ['dept', 'หน่วยงาน / แผนก'], ['supName', 'ชื่อหัวหน้างาน'], ['supPos', 'ตำแหน่งหัวหน้างาน']];
  function usersHtml() {
    var q = S.q.trim(), f = S.form;
    var list = S.users.filter(function (u) { return !q || (u.name + u.position + u.dept + u.username).indexOf(q) >= 0; });
    var form = '';
    if (f) {
      form = '<div class="card" style="padding:20px;display:flex;flex-direction:column;gap:16px;border:2px solid var(--accent)"><div style="font-size:19px;font-weight:700">' + (f.id ? 'แก้ไขยูสเซอร์' : 'เพิ่มยูสเซอร์ใหม่') + '</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px 18px">' +
        FIELDS.map(function (x) { return '<label class="lbl">' + x[1] + '<input class="inp" type="text" value="' + esc(f[x[0]]) + '" data-bind="uf" data-k="' + x[0] + '"></label>'; }).join('') +
        '<label class="lbl">รหัสผ่าน ' + (f.id ? '(ปล่อยว่าง = ไม่เปลี่ยน)' : '(อย่างน้อย 6 ตัว)') + '<input class="inp" type="text" autocomplete="off" value="' + esc(f.password || '') + '" data-bind="uf" data-k="password"></label><label class="lbl">บทบาท<select class="inp" data-bind="urole"><option value="user"' + (f.role === 'user' ? ' selected' : '') + '>ผู้ใช้ทั่วไป (คีย์และพิมพ์เอกสารของตนเอง)</option><option value="admin"' + (f.role === 'admin' ? ' selected' : '') + '>ผู้ดูแลระบบ (จัดการยูสเซอร์ ดูทุกคน)</option></select></label>' +
        '<label style="display:flex;align-items:center;gap:10px;min-height:44px;align-self:end"><input type="checkbox" style="width:22px;height:22px" data-bind="uactive"' + (f.active ? ' checked' : '') + '> เปิดใช้งานบัญชี</label></div>' +
        (S.formErr ? '<div role="alert" style="color:#912018;font-weight:600">กรุณากรอกชื่อผู้ใช้ ชื่อ-นามสกุล และรหัสผ่าน (ผู้ใช้ใหม่) ให้ครบ</div>' : '') +
        '<div class="row"><button class="btn btn-primary" data-act="saveUser">บันทึก</button><button class="btn" data-act="cancelForm">ยกเลิก</button></div></div>';
    }
    return '<div style="display:flex;flex-direction:column;gap:16px"><div class="row between"><label class="lbl" style="width:320px">ค้นหาชื่อ / ตำแหน่ง / หน่วยงาน<input class="inp" type="search" value="' + esc(S.q) + '" data-bind="q" placeholder="พิมพ์เพื่อกรองรายชื่อ"></label><button class="btn btn-primary" data-act="addUser">+ เพิ่มยูสเซอร์</button></div>' + form +
      '<div class="card" style="overflow-x:auto"><table class="tbl"><thead><tr><th>ชื่อ-นามสกุล</th><th>ตำแหน่ง / หน่วยงาน</th><th>หัวหน้างาน</th><th>บทบาท</th><th>สถานะ</th><th></th></tr></thead><tbody>' +
      list.map(function (u) {
        var ctl = S.confirmDel === u.id ? '<span style="font-size:14px;margin-right:6px">ลบ ' + esc(u.name) + '?</span><button class="btn btn-sm btn-danger" data-act="doDel" data-id="' + esc(u.id) + '">ยืนยันลบ</button> <button class="btn btn-sm" data-act="cancelDel">ยกเลิก</button>' : '<button class="btn btn-sm" data-act="editUser" data-id="' + esc(u.id) + '">แก้ไข</button> <button class="btn btn-sm btn-danger" data-act="askDel" data-id="' + esc(u.id) + '">ลบ</button>';
        return '<tr><td><div style="font-weight:600">' + esc(u.name) + '</div><div class="muted" style="font-size:13px">' + esc(u.username) + '</div></td><td><div>' + esc(posLine(u)) + '</div><div class="muted" style="font-size:13px">' + esc(u.dept) + '</div></td><td>' + esc(u.supName) + '</td><td><span class="chip ' + (u.role === 'admin' ? 'chip-blue' : 'chip-gray') + '">' + (u.role === 'admin' ? 'ผู้ดูแลระบบ' : 'ผู้ใช้ทั่วไป') + '</span></td><td><span class="chip ' + (u.active ? 'chip-green' : 'chip-gray') + '">' + (u.active ? 'ใช้งาน' : 'ปิดใช้งาน') + '</span></td><td style="text-align:right;white-space:nowrap">' + ctl + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="muted" style="margin:0;font-size:14px">เมื่อลบยูสเซอร์ ระบบเก็บแท็บข้อมูลรายคนไว้เป็นหลักฐาน และถอดสิทธิ์เข้าใช้งานเท่านั้น</p></div>';
  }
  /* ---------- นำเข้าพนักงานจาก Excel ---------- */
  var IMP_HEAD = ['Employee Code', 'First Name', 'Last Name', 'Job Title', 'Position', 'Department'];
  var IMP_ALIAS = { code: ['employeecode', 'รหัสพนักงาน', 'รหัส'], first: ['firstname', 'ชื่อ'], last: ['lastname', 'นามสกุล'], job: ['jobtitle', 'ตำแหน่ง'], pos: ['position'], dept: ['department', 'หน่วยงาน', 'แผนก'] };
  function normH(h) { return String(h == null ? '' : h).toLowerCase().replace(/[\s_]/g, ''); }
  function parseSheetRows(aoa) {
    if (!aoa.length) return [];
    var head = aoa[0].map(normH), col = {};
    Object.keys(IMP_ALIAS).forEach(function (k) { col[k] = head.findIndex(function (h) { return IMP_ALIAS[k].indexOf(h) >= 0; }); });
    if (col.code < 0 || col.first < 0) throw new Error('ไม่พบหัวคอลัมน์ Employee Code / First Name ให้ใช้ไฟล์ตามเทมเพลต');
    function g(r, k) { return col[k] >= 0 && r[col[k]] != null ? String(r[col[k]]).trim() : ''; }
    return aoa.slice(1).filter(function (r) { return r.some(function (c) { return String(c == null ? '' : c).trim() !== ''; }); }).map(function (r) {
      return { code: g(r, 'code'), first: g(r, 'first'), last: g(r, 'last'), job: g(r, 'job'), pos: g(r, 'pos'), dept: g(r, 'dept') };
    });
  }
  function impPlan() {
    var I = S.imp, seen = {};
    return I.rows.map(function (r) {
      var username = r.code.toLowerCase(), name = (r.first + ' ' + r.last).trim(), err = '', ex = S.users.filter(function (u) { return String(u.username).toLowerCase() === username; })[0];
      if (!username || !name) err = 'ไม่มีรหัสพนักงานหรือชื่อ';
      else if (!/^[a-z0-9._-]{3,30}$/.test(username)) err = 'รหัสใช้ได้เฉพาะ a-z 0-9 . _ - (3-30 ตัว)';
      else if (seen[username]) err = 'รหัสซ้ำในไฟล์';
      var pw = I.pwMode === 'code' ? r.code : I.pwFixed;
      if (!err && !ex && pw.length < 6) err = 'รหัสผ่านเริ่มต้นสั้นกว่า 6 ตัว';
      seen[username] = 1;
      var user = null;
      if (!err) {
        user = ex ? Object.assign(clone(ex), { name: name, position: r.job || ex.position, dept: r.dept || ex.dept }) :
          { id: '', username: username, password: pw, name: name, position: r.job, acting: '', dept: r.dept, supName: I.supName, supPos: I.supPos, role: I.role, active: true };
      }
      return { r: r, name: name, username: username, status: err ? 'err' : ex ? 'upd' : 'new', err: err, user: user };
    });
  }
  function importHtml() {
    var I = S.imp, plan = impPlan(), nNew = plan.filter(function (p) { return p.status === 'new'; }).length, nUpd = plan.filter(function (p) { return p.status === 'upd'; }).length, nErr = plan.filter(function (p) { return p.status === 'err'; }).length;
    var chipOf = { new: '<span class="chip chip-green">เพิ่มใหม่</span>', upd: '<span class="chip chip-blue">อัปเดต</span>', err: '<span class="chip chip-gray">ข้าม</span>' };
    var res = I.result ? '<div class="alert alert-ok" role="status">นำเข้าเสร็จ: สำเร็จ ' + I.result.done + ' รายการ' + (I.result.errors.length ? ' · ไม่สำเร็จ ' + I.result.errors.length + ' รายการ (' + I.result.errors.map(function (e) { return esc(e.username + ': ' + e.message); }).join('; ') + ')' : '') + '</div>' : '';
    return '<div style="display:flex;flex-direction:column;gap:16px;max-width:1000px">' + res +
      '<div class="card" style="padding:18px 20px;display:flex;flex-direction:column;gap:14px"><div class="row between" style="align-items:center"><div><div style="font-size:19px;font-weight:700">นำเข้าข้อมูลพนักงานจากไฟล์ Excel</div><div class="muted" style="font-size:14px">คอลัมน์: ' + IMP_HEAD.join(' · ') + ' · รหัสพนักงานใช้เป็นชื่อผู้ใช้ · Job Title → ตำแหน่ง · Department → หน่วยงาน (คอลัมน์ Position ภาษาอังกฤษไม่ถูกนำเข้า)</div></div><button class="btn" data-act="impTemplate">ดาวน์โหลดเทมเพลต .xlsx</button></div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px 18px"><label class="lbl">เลือกไฟล์ (.xlsx / .xls / .csv)<input class="inp" type="file" accept=".xlsx,.xls,.csv" data-bind="impFile"></label>' +
      '<label class="lbl">ชื่อหัวหน้างาน (ใช้กับผู้ที่เพิ่มใหม่ทุกคน)<input class="inp" type="text" value="' + esc(I.supName) + '" data-bind="impf" data-k="supName"></label><label class="lbl">ตำแหน่งหัวหน้างาน<input class="inp" type="text" value="' + esc(I.supPos) + '" data-bind="impf" data-k="supPos"></label>' +
      '<label class="lbl">บทบาทของผู้ที่เพิ่มใหม่<select class="inp" data-bind="impf" data-k="role"><option value="user"' + (I.role === 'user' ? ' selected' : '') + '>ผู้ใช้ทั่วไป</option><option value="admin"' + (I.role === 'admin' ? ' selected' : '') + '>ผู้ดูแลระบบ</option></select></label>' +
      '<label class="lbl">รหัสผ่านเริ่มต้น<select class="inp" data-bind="impf" data-k="pwMode"><option value="code"' + (I.pwMode === 'code' ? ' selected' : '') + '>ใช้รหัสพนักงาน</option><option value="fixed"' + (I.pwMode === 'fixed' ? ' selected' : '') + '>กำหนดรหัสเดียวกันทุกคน</option></select></label>' +
      (I.pwMode === 'fixed' ? '<label class="lbl">รหัสผ่านเริ่มต้น (6 ตัวขึ้นไป)<input class="inp" type="text" value="' + esc(I.pwFixed) + '" data-bind="impf" data-k="pwFixed"></label>' : '') + '</div>' +
      '<div class="muted" style="font-size:14px">รหัสพนักงานที่มีอยู่แล้วจะถูกอัปเดตชื่อ/ตำแหน่ง/หน่วยงานเท่านั้น ไม่เปลี่ยนรหัสผ่านและไม่แตะข้อมูลเอกสาร · พนักงานควรเปลี่ยนรหัสผ่านเองหลังเข้าระบบครั้งแรก</div>' +
      (I.err ? '<div class="alert alert-bad" role="alert">' + esc(I.err) + '</div>' : '') + '</div>' +
      (plan.length ? '<div class="card" style="padding:18px 20px;display:flex;flex-direction:column;gap:12px"><div class="row between" style="align-items:center"><div style="font-size:17px;font-weight:700">ตัวอย่างก่อนนำเข้า · ไฟล์ ' + esc(I.file) + ' · เพิ่มใหม่ ' + nNew + ' · อัปเดต ' + nUpd + ' · ข้าม ' + nErr + '</div><button class="btn btn-primary" data-act="impRun"' + ((nNew + nUpd === 0 || I.busy) ? ' disabled' : '') + '>' + (I.busy ? 'กำลังนำเข้า...' : 'นำเข้า ' + (nNew + nUpd) + ' รายการ') + '</button></div>' +
        '<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>สถานะ</th><th>รหัสพนักงาน (ชื่อผู้ใช้)</th><th>ชื่อ-นามสกุล</th><th>ตำแหน่ง</th><th>หน่วยงาน</th></tr></thead><tbody>' +
        plan.map(function (p) { return '<tr><td>' + chipOf[p.status] + (p.err ? ' <span class="muted" style="font-size:13px">' + esc(p.err) + '</span>' : '') + '</td><td>' + esc(p.r.code) + '</td><td>' + esc(p.name) + '</td><td>' + esc(p.r.job) + '</td><td>' + esc(p.r.dept) + '</td></tr>'; }).join('') + '</tbody></table></div></div>' : '') + '</div>';
  }
  function impTemplate() {
    if (!window.XLSX) { flash('โหลดไลบรารี Excel ไม่สำเร็จ'); return; }
    var aoa = [IMP_HEAD, ['10000001', 'นายตัวอย่าง', 'นามสกุลตัวอย่าง', 'ตำแหน่งตัวอย่าง', 'Position', 'หน่วยงานตัวอย่าง'], ['10000002', 'นางสาวตัวอย่าง', 'นามสกุลตัวอย่าง', 'ตำแหน่งตัวอย่าง', 'Position', 'หน่วยงานตัวอย่าง']];
    var ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 16 }, { wch: 18 }, { wch: 20 }, { wch: 24 }, { wch: 18 }, { wch: 24 }];
    for (var r = 1; r <= 2; r++) ws['A' + (r + 1)].t = 's';
    var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Sheet1'); XLSX.writeFile(wb, 'employee_template.xlsx');
  }
  function impLoad(file) {
    var I = S.imp; I.err = ''; I.result = null; I.rows = []; I.file = file ? file.name : '';
    if (!file) { render(); return; }
    if (!window.XLSX) { I.err = 'โหลดไลบรารี Excel ไม่สำเร็จ'; render(); return; }
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var wb = XLSX.read(fr.result, { type: 'array' }), ws = wb.Sheets[wb.SheetNames[0]];
        I.rows = parseSheetRows(XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }));
        if (!I.rows.length) I.err = 'ไม่พบข้อมูลพนักงานในไฟล์';
      } catch (e) { I.err = e.message || 'อ่านไฟล์ไม่สำเร็จ'; }
      render();
    };
    fr.readAsArrayBuffer(file);
  }
  function impRun() {
    var I = S.imp, users = impPlan().filter(function (p) { return p.user; }).map(function (p) { return p.user; });
    if (!users.length) return;
    I.busy = true; render();
    API.call('importUsers', { users: users }).then(function (r) {
      I.result = r; I.rows = []; I.file = ''; I.busy = false; return API.call('listUsers');
    }).then(function (u) { S.users = u; render(); }).catch(function (e) { I.busy = false; I.err = e.message; render(); });
  }

  function overviewHtml() {
    var opts = monthSelectHtml(S.ovYm);
    return '<div style="display:flex;flex-direction:column;gap:16px"><label class="lbl" style="width:240px">เดือน<select class="inp" data-bind="ovYm">' + opts + '</select></label><div class="card" style="overflow-x:auto"><table class="tbl"><thead><tr><th>ชื่อ-นามสกุล</th><th>วันที่ปฏิบัติ</th><th>ชม.จริง</th><th>สถานะ</th><th></th></tr></thead><tbody>' +
      S.ovRows.map(function (o) { return '<tr><td style="font-weight:600">' + esc(o.name) + '</td><td>' + o.actCount + '</td><td>' + (fmt(num(o.hours)) || '—') + '</td><td>' + chip(statusOf(o, S.ovYm)) + '</td><td style="text-align:right"><button class="btn btn-sm" data-act="ovOpen" data-uid="' + esc(o.uid) + '">เปิดเอกสาร</button></td></tr>'; }).join('') + '</tbody></table></div></div>';
  }
  function cfgTabs() {
    var f = S.cfgForm;
    return [['req', 'ขอปฏิบัติงาน'], ['sum', 'สรุปการปฏิบัติงาน'], ['sign', 'ตารางลงลายมือชื่อ'], ['calc', 'คำนวณชั่วโมง']].map(function (x, i) { return '<button class="tab' + (f === x[0] ? ' on' : '') + '" data-act="cfgTab" data-f="' + x[0] + '"><span class="n">' + (i + 1) + '</span>' + x[1] + '</button>'; }).join('');
  }
  function calcHtml() {
    var c = Object.assign({}, CALC_DEFAULT, S.cfg.calc || {});
    function sel(k, opts) { return '<select class="inp" data-bind="calcf" data-k="' + k + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(c[k]) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; }
    return '<div class="card" style="padding:18px 20px;display:flex;flex-direction:column;gap:14px;max-width:760px"><div><div style="font-size:19px;font-weight:700">เกณฑ์คำนวณ ชม.ที่ปฏิบัติจริง</div><div class="muted" style="font-size:14px">ระบบคำนวณจากเวลาเข้า–ออกที่กรอก (ผู้ใช้แก้ตัวเลขเองได้เสมอ) ใช้กับทุกคนทันที ค่าเริ่มต้นตั้งตามรูปแบบที่ใช้ในไฟล์ตัวอย่าง ควรตรวจกับระเบียบของหน่วยงาน</div></div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px 18px"><label class="lbl">เวลาเลิกงานปกติ (วันทำการนับเฉพาะเวลาหลังจากนี้)<input class="inp" type="time" value="' + esc(c.workEnd) + '" data-bind="calcf" data-k="workEnd"></label>' +
      '<label class="lbl">การปัดเศษ' + sel('rounding', [['h1', 'ปัดลงเป็นชั่วโมงเต็ม'], ['h05', 'ปัดลงเป็นครึ่งชั่วโมง'], ['exact', 'ไม่ปัด (ทศนิยม 1 ตำแหน่ง)']]) + '</label>' +
      '<label class="lbl">วันทำการ (จันทร์-ศุกร์)' + sel('weekday', [['after', 'นับเฉพาะเวลาหลังเลิกงาน'], ['full', 'นับทั้งช่วงเวลาเข้า–ออก']]) + '</label><label class="lbl">เสาร์-อาทิตย์' + sel('weekend', [['full', 'นับทั้งช่วงเวลาเข้า–ออก'], ['weekday', 'นับเฉพาะหลังเวลาเลิกงาน เหมือนวันทำการ']]) + '</label>' +
      '<label class="lbl">หักพักกลางวันวันเสาร์-อาทิตย์ (ชม.)<input class="inp" type="number" min="0" step="0.5" value="' + esc(c.breakH) + '" data-bind="calcf" data-k="breakH"></label></div>' +
      '<div class="muted" style="font-size:14px">วันหยุดนักขัตฤกษ์ระบบไม่ทราบ ให้แก้ตัวเลขชั่วโมงในหน้าสรุปด้วยตนเอง</div></div>';
  }
  function settingsHtml() {
    if (S.cfgForm === 'calc') return '<div style="display:flex;flex-direction:column;gap:16px"><div class="row">' + cfgTabs() + '</div>' + calcHtml() + '</div>';
    var f = S.cfgForm, c = effCfg(f), raw = S.cfg[f];
    var texts = (f === 'sign' ? SIGN_TEXT : HOURS_TEXT).map(function (t) { return '<label class="lbl">' + t[1] + '<input class="inp" type="text" value="' + esc(raw[t[0]] != null ? raw[t[0]] : c[t[0]]) + '" data-bind="cfgText" data-k="' + t[0] + '"></label>'; }).join('');
    var nums = NUM_KEYS.map(function (k) { var r = RANGE[k]; return '<label class="lbl">' + NUM_LABEL[k] + '<input class="inp" type="number" min="' + r[0] + '" max="' + r[1] + '" step="' + r[2] + '" value="' + esc(raw[k] != null ? raw[k] : c[k]) + '" data-bind="cfgNum" data-k="' + k + '"></label>'; }).join('');
    return '<div style="display:flex;flex-direction:column;gap:16px"><div class="row">' + cfgTabs() + '</div><div style="display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start">' +
      '<div style="flex:1 1 440px;min-width:0;display:flex;flex-direction:column;gap:16px"><div class="card" style="padding:18px 20px;display:flex;flex-direction:column;gap:14px"><div style="font-size:19px;font-weight:700">ข้อความและชื่อในเอกสาร</div>' + texts + '</div>' +
      '<div class="card" style="padding:18px 20px;display:flex;flex-direction:column;gap:14px"><div><div style="font-size:19px;font-weight:700">ฟอนต์ของเอกสารนี้</div><div class="muted" style="font-size:14px">TH Sarabun New ต้องมีฟอนต์ติดตั้งในเครื่องที่ใช้พิมพ์ (หรือใส่ไฟล์ใน fonts/) · ฟอนต์อื่นโหลดจาก Google Fonts ต้องต่ออินเทอร์เน็ต · เปลี่ยนฟอนต์แล้วอาจต้องปรับขนาดตัวอักษร</div></div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px 16px"><label class="lbl">เลือกฟอนต์<select class="inp" data-bind="cfgFont">' + FONT_LIST.map(function (n) { return '<option value="' + n + '"' + (c.font === n ? ' selected' : '') + ' style="font-family:\'' + n + '\'">' + n + '</option>'; }).join('') + '</select></label><label class="lbl">หรือพิมพ์ชื่อฟอนต์อื่นที่ติดตั้งในเครื่อง (ถ้ากรอก จะใช้ช่องนี้แทน)<input class="inp" type="text" value="' + esc(c.fontCustom) + '" data-bind="cfgText" data-k="fontCustom"></label></div></div>' +
      '<div class="card" style="padding:18px 20px;display:flex;flex-direction:column;gap:14px"><div><div style="font-size:19px;font-weight:700">จัดหน้ากระดาษและเลเอาต์</div><div class="muted" style="font-size:14px">กระดาษ A4 แนวตั้ง · ปรับแล้วใช้กับทุกคนทันที ดูผลที่ตัวอย่างด้านขวา</div><div style="font-size:15px;margin-top:6px;padding:10px 12px;background:#F4F2EE;border-radius:8px"><strong>ความกว้างคอลัมน์:</strong> ลากเส้นแบ่งคอลัมน์ในตัวอย่างด้วยเมาส์ (หรือโฟกัสเส้นแล้วกดลูกศรซ้าย/ขวา)<div id="cwText" style="color:#4A4E5C;margin-top:2px"></div></div></div>' +
      '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px">' + nums + '<label class="lbl">ตำแหน่งบล็อกลายเซ็น<select class="inp" data-bind="cfgAlign"><option value="left"' + (c.sigAlign === 'left' ? ' selected' : '') + '>ชิดซ้าย</option><option value="center"' + (c.sigAlign === 'center' ? ' selected' : '') + '>กึ่งกลาง</option><option value="right"' + (c.sigAlign === 'right' ? ' selected' : '') + '>ชิดขวา</option></select></label></div>' +
      '<div class="row"><button class="btn" data-act="resetCfg">คืนค่าเริ่มต้นของแบบนี้</button></div></div></div>' +
      '<div style="flex:0 0 auto;max-width:100%;overflow-x:auto"><div class="pv" id="cfgPreview"></div></div></div></div>';
  }
  function handleGeom(f, c) {
    var tot = c.cw.reduce(function (a, b) { return a + b; }, 0), tl = c.mx * MM, tw = 794 - 2 * tl, fsPx = c.fs * 4 / 3, rowPx = c.rowH * MM, out = [], acc = 0;
    for (var k = 0; k < c.cw.length - 1; k++) {
      acc += c.cw[k]; var top, h;
      if (f === 'sign') { var tH = 22 + fsPx * 1.1 * 1.25, hr = 10 + fsPx * 1.25; top = c.mt * MM + tH + (k === 5 ? hr : 0); h = (k === 5 ? hr : 2 * hr) + c.minRows * rowPx; }
      else { var tH2 = 26 + fsPx * 1.4 * 2, hr2 = 18 + fsPx * 1.3; top = c.mt * MM + tH2; h = hr2 + c.minRows * rowPx + (k === 1 ? rowPx : 0); }
      out.push({ k: k, x: tl + acc / tot * tw, top: top, h: h });
    }
    return { list: out, tot: tot, tw: tw };
  }
  var MIN_CW = { req: 10, sum: 10, sign: 4 };
  function refreshCfgPreview() {
    var box = document.getElementById('cfgPreview'); if (!box) return;
    var f = S.cfgForm, c = effCfg(f);
    var sheet = f === 'sign' ? signSheet(SAMPLE_BASE, SAMPLE_ROWS.map(function (r) { return { date: r[0], tin: r[3], tout: r[4] }; }), c)
      : hoursSheet(SAMPLE_BASE, SAMPLE_ROWS.map(function (r) { return { date: r[0], task: r[1], hours: f === 'sum' ? r[2] : '' }; }), '', c);
    var z = Math.min(0.78, Math.max(0.45, (Math.min(window.innerWidth, 1312) - 120) / 794 / 1.6));
    var g = handleGeom(f, c);
    var hs = g.list.map(function (h) { return '<div class="hd" data-k="' + h.k + '" role="separator" aria-orientation="vertical" tabindex="0" aria-label="ลากเพื่อปรับความกว้างคอลัมน์ที่ ' + (h.k + 1) + '" style="position:absolute;pointer-events:auto;cursor:col-resize;touch-action:none;display:flex;justify-content:center;width:18px;left:' + (h.x - 9) + 'px;top:' + h.top + 'px;height:' + h.h + 'px"><div class="ln"></div></div>'; }).join('');
    box.innerHTML = '<div style="width:' + Math.round(794 * z) + 'px;height:' + Math.round(1123 * z) + 'px;position:relative"><div style="position:relative;width:794px;height:1123px;transform:scale(' + z + ');transform-origin:0 0">' + sheet + '<div class="hdbox" style="position:absolute;left:0;top:0;width:794px;height:1123px;pointer-events:none">' + hs + '</div></div></div>';
    var t = document.getElementById('cwText'); if (t) t.textContent = 'ปัจจุบัน ' + c.cw.map(function (x) { return x + '%'; }).join(' · ');
  }
  function adjustCw(arr, k, d, min) {
    var a = arr.slice(), dd = Math.max(min - a[k], Math.min(a[k + 1] - min, d)); a[k] += dd; a[k + 1] -= dd;
    return a.map(function (x) { return Math.round(x * 10) / 10; });
  }
  function setCw(arr) { S.cfg[S.cfgForm].cw = arr; refreshCfgPreview(); }

  function pwHtml() {
    return '<section style="max-width:420px;display:flex;flex-direction:column;gap:14px"><h1>เปลี่ยนรหัสผ่าน</h1><label class="lbl">รหัสผ่านเดิม<input class="inp" id="pwOld" type="password" autocomplete="current-password"></label><label class="lbl">รหัสผ่านใหม่ (อย่างน้อย 6 ตัว)<input class="inp" id="pwNew" type="password" autocomplete="new-password"></label><div><button class="btn btn-primary" data-act="savePw">บันทึกรหัสผ่านใหม่</button></div></section>';
  }
  function savePw() {
    var o = document.getElementById('pwOld').value, n = document.getElementById('pwNew').value;
    if (n.length < 6) { flash('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัว'); return; }
    API.call('changePassword', { oldPassword: o, newPassword: n }).then(function () { flash('เปลี่ยนรหัสผ่านแล้ว'); S.view = 'home'; render(); }).catch(fail);
  }

  /* ---------- login ---------- */
  function loginHtml() {
    var body;
    if (CFG.DEMO_MODE) {
      body = '<div class="alert alert-warn" style="text-align:left">โหมดทดลอง: ข้อมูลเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น (ตั้ง DEMO_MODE เป็น false ใน config.js เพื่อใช้งานจริง)</div><label class="lbl" style="text-align:left">เข้าใช้งานในนาม<select class="inp" id="demoUser">' + API.demoUsers().map(function (u) { return '<option value="' + esc(u.id) + '">' + esc(u.name) + ' (' + (u.role === 'admin' ? 'ผู้ดูแล' : 'ผู้ใช้') + ')</option>'; }).join('') + '</select></label><button class="btn btn-primary" data-act="demoLogin">เข้าสู่ระบบ</button>';
    } else {
      body = '<label class="lbl" style="text-align:left">ชื่อผู้ใช้<input class="inp" id="lgUser" type="text" autocomplete="username" autocapitalize="none"></label><label class="lbl" style="text-align:left">รหัสผ่าน<input class="inp" id="lgPass" type="password" autocomplete="current-password"></label><button class="btn btn-primary" data-act="doLogin">เข้าสู่ระบบ</button><div class="muted" style="font-size:14px">ชื่อผู้ใช้และรหัสผ่านกำหนดโดยผู้ดูแลระบบ</div>';
    }
    return '<div class="card login"><div aria-hidden="true" style="width:56px;height:56px;border-radius:12px;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;margin:0 auto">' + LOGO + '</div><div><h1 style="font-size:24px">ระบบขอเบิกค่าตอบแทนล่วงเวลา</h1><div class="muted">' + esc(CFG.ORG_NAME) + '</div></div>' + (S.loginErr ? '<div class="alert alert-bad" role="alert">' + esc(S.loginErr) + '</div>' : '') + body + '<div style="font-size:15px"><a href="docs/manual.pdf" target="_blank" rel="noopener">เปิดอ่านคู่มือการใช้งาน</a> · <a href="docs/manual.pdf" download="คู่มือการใช้งาน-ระบบขอเบิกค่าตอบแทนล่วงเวลา.pdf">ดาวน์โหลด (PDF)</a></div></div>';
  }

  /* ---------- render ---------- */
  function render() {
    if (!S.user) { $app.innerHTML = loginHtml(); return; }
    var main = S.view === 'home' ? homeHtml() : S.view === 'doc' ? docHtml() : S.view === 'pw' ? pwHtml() : adminHtml();
    $app.innerHTML = headerHtml() + '<main class="wrap"><div id="toast" class="alert alert-ok noprint" role="status" style="display:' + (S.toast ? 'block' : 'none') + '">' + esc(S.toast) + '</div>' + main + '</main>';
    if (S.view === 'admin' && S.adminTab === 'doc') refreshCfgPreview();
  }

  /* ---------- events ---------- */
  function mutDoc(fn) { fn(S.doc); scheduleSave(); }
  function nextDay(key) { var mx = S.doc.entries.reduce(function (a, e) { return Math.max(a, num(e[key])); }, 0); return String(Math.min(dim(S.ym), mx + 1) || 1); }
  function sortEntries() { S.doc.entries.sort(function (a, b) { return num(a.day || a.reqDay) - num(b.day || b.reqDay); }); }

  document.addEventListener('click', function (ev) {
    var inp = ev.target.closest && ev.target.closest('input[type=date]');
    if (inp) { try { inp.showPicker(); } catch (e) {} return; }
    var t = ev.target.closest('[data-act]'); if (!t) return;
    var a = t.getAttribute('data-act'), i = Number(t.getAttribute('data-i'));
    switch (a) {
      case 'go':
        flushSave(); S.view = t.getAttribute('data-v');
        if (S.view === 'doc' && !S.doc) { openMonth(S.ym); return; }
        if (S.view === 'home') loadIndex();
        if (S.view === 'admin' && S.adminTab === 'ov') loadOverview();
        render(); break;
      case 'logout': logout(); break;
      case 'demoLogin': API.demoUid = document.getElementById('demoUser').value; tryLogin('login'); break;
      case 'doLogin': submitLogin(); break;
      case 'savePw': savePw(); break;
      case 'impTemplate': impTemplate(); break;
      case 'impRun': impRun(); break;
      case 'openMonth': openMonth(t.getAttribute('data-ym')); break;
      case 'step': S.step = Number(t.getAttribute('data-step')); render(); break;
      case 'preview': S.preview = !S.preview; render(); break;
      case 'print': try { window.print(); } catch (e) {} break;
      case 'toggleSent': mutDoc(function (d) { d.sent = !d.sent; }); flash(S.doc.sent ? 'บันทึกประวัติ: ส่งเอกสารเดือน' + ymLabel(S.ym) + ' แล้ว' : 'ยกเลิกสถานะส่งเอกสาร'); render(); break;
      case 'recalc': mutDoc(function (d) { var e = d.entries[i]; e.h = calcHours(S.ym, e.day, e.in, e.out); e._m = false; }); render(); break;
      case 'addReq': mutDoc(function (d) { var nd = nextDay('reqDay'); d.entries.push({ reqDay: nd, day: nd, task: '', in: '', out: '', h: '', skip: false }); }); render(); break;
      case 'addAct': mutDoc(function (d) { var nd = nextDay('day'); d.entries.push({ reqDay: '', day: nd, task: '', in: '', out: '', h: '', skip: false }); }); render(); break;
      case 'delReq': mutDoc(function (d) { var e = d.entries[i]; if (num(e.h) > 0 || e.in || e.out) e.reqDay = ''; else d.entries.splice(i, 1); }); render(); break;
      case 'delAct': mutDoc(function (d) { var e = d.entries[i]; if (e.reqDay) e.skip = !e.skip; else d.entries.splice(i, 1); }); render(); break;
      case 'aTab': S.adminTab = t.getAttribute('data-tab'); if (S.adminTab === 'ov') loadOverview(); render(); break;
      case 'addUser': S.form = { id: '', username: '', password: '', name: '', position: '', acting: '', dept: '', supName: '', supPos: '', role: 'user', active: true }; S.formErr = false; render(); break;
      case 'editUser': S.form = clone(S.users.filter(function (u) { return u.id === t.getAttribute('data-id'); })[0]); S.form.password = ''; S.formErr = false; render(); break;
      case 'cancelForm': S.form = null; render(); break;
      case 'saveUser':
        if (!S.form.username.trim() || !S.form.name.trim() || (!S.form.id && (S.form.password || '').length < 6)) { S.formErr = true; render(); break; }
        API.call('upsertUser', { user: S.form }).then(function () { S.form = null; return API.call('listUsers'); }).then(function (u) { S.users = u; flash('บันทึกยูสเซอร์แล้ว'); render(); }).catch(fail); break;
      case 'askDel': S.confirmDel = t.getAttribute('data-id'); render(); break;
      case 'cancelDel': S.confirmDel = ''; render(); break;
      case 'doDel': API.call('deleteUser', { id: t.getAttribute('data-id') }).then(function () { S.confirmDel = ''; return API.call('listUsers'); }).then(function (u) { S.users = u; flash('ลบยูสเซอร์แล้ว'); render(); }).catch(fail); break;
      case 'ovOpen': S.viewUid = t.getAttribute('data-uid'); S.doc = null; S.index = []; loadIndex().then(function () { openMonth(S.ovYm); }); break;
      case 'cfgTab': S.cfgForm = t.getAttribute('data-f'); render(); break;
      case 'resetCfg': S.cfg[S.cfgForm] = clone(DEFAULTS[S.cfgForm]); scheduleCfgSave(S.cfgForm); render(); break;
    }
  });

  function loadOverview() { API.call('getOverview', { ym: S.ovYm }).then(function (r) { S.ovRows = r; render(); }).catch(fail); }

  document.addEventListener('input', function (ev) {
    var t = ev.target, b = t.getAttribute && t.getAttribute('data-bind'); if (!b) return;
    var i = Number(t.getAttribute('data-i')), k = t.getAttribute('data-k');
    if (b === 'task') mutDoc(function (d) { d.entries[i].task = t.value; });
    else if (b === 'in' || b === 'out') {
      var oh = '';
      mutDoc(function (d) {
        var e = d.entries[i], prev = calcHours(S.ym, e.day, e.in, e.out);
        e[b] = t.value.replace(':', '.');
        var now = calcHours(S.ym, e.day, e.in, e.out);
        if (now !== '' && canAuto(e, prev)) e.h = now; else if (now === '' && !e._m && String(e.h) === prev) e.h = ''; oh = e.h;
      });
      var hi = document.querySelector('input[data-bind=h][data-i="' + i + '"]'); if (hi) hi.value = oh;
      var en = S.doc.entries[i], cn = document.getElementById('cn' + i); if (cn) cn.textContent = calcInfo(S.ym, en.day, en.in, en.out).note;
    }
    else if (b === 'h') mutDoc(function (d) { var e = d.entries[i]; e.h = t.value; e._m = t.value !== ''; });
    else if (b === 'uf') S.form[k] = t.value;
    else if (b === 'impf') { S.imp[k] = t.value; if (k === 'supName' || k === 'supPos' || k === 'pwFixed') { var pos = t.selectionStart; render(); var el2 = document.querySelector('[data-bind=impf][data-k=' + k + ']'); if (el2) { el2.focus(); try { el2.setSelectionRange(pos, pos); } catch (e) {} } } }
    else if (b === 'q') { S.q = t.value; render(); var el = document.querySelector('[data-bind=q]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
    else if (b === 'cfgText') { S.cfg[S.cfgForm][k] = t.value; refreshCfgPreview(); scheduleCfgSave(S.cfgForm); }
    else if (b === 'cfgNum') { S.cfg[S.cfgForm][k] = t.value; refreshCfgPreview(); scheduleCfgSave(S.cfgForm); }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target, b = t.getAttribute && t.getAttribute('data-bind'); if (!b) return;
    var i = Number(t.getAttribute('data-i'));
    if (b === 'reqDate') { var nd = dayFromIso(S.ym, t.value); if (!nd) { render(); return; } mutDoc(function (d) { var e = d.entries[i]; if (!e.day || e.day === e.reqDay) e.day = nd; e.reqDay = nd; sortEntries(); }); render(); }
    else if (b === 'actDate') { var nd2 = dayFromIso(S.ym, t.value); if (!nd2) { render(); return; } mutDoc(function (d) { var e = d.entries[i], prev = calcHours(S.ym, e.day, e.in, e.out); e.day = nd2; var now = calcHours(S.ym, e.day, e.in, e.out); if (now !== '' && canAuto(e, prev)) e.h = now; sortEntries(); }); render(); }
    else if (b === 'viewUid') { S.viewUid = t.value; S.index = []; S.doc = null; loadIndex(); }
    else if (b === 'month') { flushSave(); openMonth(t.value); }
    else if (b === 'ovYm') { S.ovYm = t.value; loadOverview(); }
    else if (b === 'urole') S.form.role = t.value;
    else if (b === 'impFile') impLoad(t.files && t.files[0]);
    else if (b === 'impf') { S.imp[t.getAttribute('data-k')] = t.value; render(); }
    else if (b === 'uactive') S.form.active = t.checked;
    else if (b === 'cfgFont') { S.cfg[S.cfgForm].font = t.value; refreshCfgPreview(); scheduleCfgSave(S.cfgForm); }
    else if (b === 'calcf') { S.cfg.calc[t.getAttribute('data-k')] = t.value; clearTimeout(cfgTimer); cfgTimer = setTimeout(function () { API.call('saveConfig', { form: 'calc', cfg: S.cfg.calc }).then(function () { flash('บันทึกเกณฑ์คำนวณแล้ว'); }).catch(fail); }, 700); }
    else if (b === 'cfgAlign') { S.cfg[S.cfgForm].sigAlign = t.value; refreshCfgPreview(); scheduleCfgSave(S.cfgForm); }
  });

  // ลากเส้นแบ่งคอลัมน์ในตัวอย่างเอกสาร (หน้าตั้งค่าเอกสาร)
  document.addEventListener('pointerdown', function (ev) {
    var h = ev.target.closest && ev.target.closest('.hd'); if (!h) return;
    ev.preventDefault();
    var f = S.cfgForm, c = effCfg(f), k = Number(h.getAttribute('data-k')), g = handleGeom(f, c);
    var box = h.parentElement.getBoundingClientRect(), scale = (box.width / 794) || 1, x0 = ev.clientX, start = c.cw.slice();
    function move(e2) { setCw(adjustCw(start, k, ((e2.clientX - x0) / scale) / g.tw * g.tot, MIN_CW[f])); }
    function up() { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); scheduleCfgSave(f); }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  });
  document.addEventListener('keydown', function (ev) {
    var h = ev.target.closest && ev.target.closest('.hd'); if (!h || (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight')) return;
    ev.preventDefault();
    var f = S.cfgForm, c = effCfg(f), k = Number(h.getAttribute('data-k'));
    setCw(adjustCw(c.cw, k, ev.key === 'ArrowRight' ? 1 : -1, MIN_CW[f])); scheduleCfgSave(f);
    var again = document.querySelector('.hd[data-k="' + k + '"]'); if (again) again.focus();
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && (ev.target.id === 'lgUser' || ev.target.id === 'lgPass')) submitLogin(); });
  window.addEventListener('beforeunload', function () { if (S.dirty) doSave(); });

  /* ---------- boot ---------- */
  var tok = sessionStorage.getItem('ot_token');
  if (!CFG.DEMO_MODE && tok) { API.token = tok; render(); tryLogin('me'); } else render();
})();

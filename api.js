// ชั้นเชื่อมข้อมูล: remote = Google Apps Script / demo = localStorage (ใช้ทดลอง)
(function () {
  var C = window.APP_CONFIG;
  var API = { token: '', demoUid: '' };

  function num(s) { var v = parseFloat(s); return isNaN(v) ? 0 : v; }
  function indexRow(uid, ym, entries, sent) {
    var act = entries.filter(function (e) { return !e.skip && e.day; });
    var hours = act.reduce(function (a, e) { return a + num(e.h); }, 0);
    return {
      uid: uid, ym: ym,
      reqCount: entries.filter(function (e) { return e.reqDay; }).length,
      actCount: act.length, hours: Math.round(hours * 10) / 10,
      filled: act.length > 0 && act.every(function (e) { return num(e.h) > 0; }),
      sent: !!sent, updatedAt: new Date().toISOString()
    };
  }

  /* ---------------- remote (Google Apps Script) ---------------- */
  function remote(action, payload) {
    var body = JSON.stringify(Object.assign({ action: action, token: API.token }, payload || {}));
    // ส่งเป็น text/plain เพื่อไม่ให้เบราว์เซอร์ยิง preflight (Apps Script ไม่รองรับ OPTIONS)
    return fetch(C.API_URL, { method: 'POST', body: body, redirect: 'follow' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) { var e = new Error(j.error || 'เกิดข้อผิดพลาด'); e.code = j.code; throw e; }
        return j.data;
      });
  }

  /* ---------------- demo (localStorage) ---------------- */
  var KEY = 'ot_demo_db_v2';
  function E(day, task, tin, tout, h) { return { reqDay: String(day), day: String(day), task: task, in: tin, out: tout, h: h, skip: false }; }
  function seed() {
    var sup = { supName: 'นางสาวสุพัตรา มั่นที่สุด', supPos: 'รักษาการในตำแหน่งผู้จัดการฝ่ายการเงินและบัญชี' };
    function U(o) { return Object.assign({}, o, sup); }
    var users = [
      U({ id: 'u1', username: 'sawarin', name: 'นายสวรินทร์  ศรีเกษ', position: 'นักตรวจสอบภายใน', acting: 'นักวิชาการพัสดุ', dept: 'แผนกจัดซื้อและคลังพัสดุ', role: 'user', active: true }),
      U({ id: 'u2', username: 'admin', name: 'นางสาวตัวอย่าง รักงาน', position: 'นักวิชาการการเงินและบัญชี', acting: '', dept: 'ฝ่ายการเงินและบัญชี', role: 'admin', active: true }),
      U({ id: 'u3', username: 'somchai', name: 'นายตัวอย่าง ใจดี', position: 'เจ้าพนักงานพัสดุ', acting: '', dept: 'แผนกจัดซื้อและคลังพัสดุ', role: 'user', active: true })
    ];
    var docs = {
      'u1|2569-10': { sent: true, entries: [
        E(1, 'กระทบยอดตรวจนับคลังเวชภัณฑ์', '09.13', '20.01', '3'),
        E(2, 'กระทบยอดคลังเวชภัณฑ์', '07.39', '22.02', '5'),
        E(9, 'ตรวจสอบรายการ consignment ปีงบประมาณ 2569', '07.35', '18.08', '1')] },
      'u1|2569-11': { sent: false, entries: [
        E(7, 'จัดทำข้อมูลครุภัณฑ์การแพทย์เข้าระบบงานเครื่องมือแพทย์ รพธ.', '', '', ''),
        E(8, 'จัดทำข้อมูลครุภัณฑ์การแพทย์เข้าระบบงานเครื่องมือแพทย์ รพธ.', '', '', '')] }
    };
    var index = [];
    Object.keys(docs).forEach(function (k) { var p = k.split('|'); index.push(indexRow(p[0], p[1], docs[k].entries, docs[k].sent)); });
    return { users: users, docs: docs, index: index, cfg: {} };
  }
  function load() { try { var s = localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch (e) {} var d = seed(); save(d); return d; }
  function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} }
  function pub(u) { return u; }

  function demo(action, p) {
    p = p || {};
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        try { resolve(demoSync(action, p)); } catch (e) { reject(e); }
      }, 60);
    });
  }
  function demoSync(action, p) {
    var db = load();
    var me = db.users.filter(function (u) { return u.id === API.demoUid; })[0];
    if (action === 'login' || action === 'me') {
      if (!me) throw Object.assign(new Error('ไม่พบบัญชี'), { code: 'forbidden' });
      return { user: pub(me), cfg: db.cfg };
    }
    if (!me) throw Object.assign(new Error('ยังไม่ได้เข้าสู่ระบบ'), { code: 'unauthorized' });
    var isAdmin = me.role === 'admin';
    function guard(uid) { if (uid !== me.id && !isAdmin) throw Object.assign(new Error('ไม่มีสิทธิ์'), { code: 'forbidden' }); }
    switch (action) {
      case 'getIndex': guard(p.uid); return db.index.filter(function (r) { return r.uid === p.uid; });
      case 'getMonth': guard(p.uid); return db.docs[p.uid + '|' + p.ym] || { entries: [], sent: false };
      case 'saveMonth':
        guard(p.uid);
        db.docs[p.uid + '|' + p.ym] = { entries: p.entries, sent: !!p.sent };
        db.index = db.index.filter(function (r) { return !(r.uid === p.uid && r.ym === p.ym); });
        db.index.push(indexRow(p.uid, p.ym, p.entries, p.sent));
        save(db); return { ok: true };
      case 'listUsers': if (!isAdmin) throw Object.assign(new Error('ไม่มีสิทธิ์'), { code: 'forbidden' }); return db.users;
      case 'upsertUser':
        if (!isAdmin) throw Object.assign(new Error('ไม่มีสิทธิ์'), { code: 'forbidden' });
        var u = p.user;
        if (u.id) { db.users = db.users.map(function (x) { return x.id === u.id ? u : x; }); }
        else { u.id = 'u' + Date.now(); db.users.push(u); }
        save(db); return u;
      case 'deleteUser':
        if (!isAdmin) throw Object.assign(new Error('ไม่มีสิทธิ์'), { code: 'forbidden' });
        if (p.id === me.id) throw new Error('ลบบัญชีของตนเองไม่ได้');
        db.users = db.users.filter(function (x) { return x.id !== p.id; });
        save(db); return { ok: true };
      case 'getOverview':
        if (!isAdmin) throw Object.assign(new Error('ไม่มีสิทธิ์'), { code: 'forbidden' });
        return db.users.filter(function (x) { return x.active; }).map(function (x) {
          var r = db.index.filter(function (i) { return i.uid === x.id && i.ym === p.ym; })[0] || { reqCount: 0, actCount: 0, hours: 0, filled: false, sent: false };
          return Object.assign({ uid: x.id, name: x.name, ym: p.ym }, r);
        });
      case 'changePassword': return { ok: true };
      case 'saveConfig':
        if (!isAdmin) throw Object.assign(new Error('ไม่มีสิทธิ์'), { code: 'forbidden' });
        db.cfg[p.form] = p.cfg; save(db); return { ok: true };
    }
    throw new Error('ไม่รู้จักคำสั่ง ' + action);
  }

  API.demoUsers = function () { return load().users; };
  API.call = function (action, payload) { return C.DEMO_MODE ? demo(action, payload) : remote(action, payload); };
  window.API = API;
})();

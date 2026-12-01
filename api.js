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
  function seed() {
    return { users: [{ id: 'u1', username: 'admin', name: 'ผู้ดูแลระบบ', position: 'ผู้ดูแลระบบ', acting: '', dept: '', supName: '', supPos: '', role: 'admin', active: true }], docs: {}, index: [], cfg: {} };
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
      case 'importUsers':
        if (!isAdmin) throw Object.assign(new Error('ไม่มีสิทธิ์'), { code: 'forbidden' });
        var done = 0; p.users.forEach(function (nu, i) {
          delete nu.password;
          var ex = db.users.filter(function (x) { return x.username === nu.username; })[0];
          if (ex) db.users = db.users.map(function (x) { return x === ex ? Object.assign({}, nu, { id: ex.id }) : x; });
          else { nu.id = 'u' + Date.now() + '_' + i; db.users.push(nu); }
          done++;
        });
        save(db); return { done: done, errors: [] };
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

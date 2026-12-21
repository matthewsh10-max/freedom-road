// 連線層：單機（LocalRoom）與 Firebase 多人（FirebaseRoom）介面相同
import * as E from './engine.js?v=202612212206';
import { firebaseConfig } from './firebase-config.js?v=202612212206';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';

// ---------- 單機：自己＋電腦玩家 ----------
export class LocalRoom {
  constructor(me, name, saved) {
    this.me = me; this.subs = []; this.online = new Set([me]); this.local = true;
    this.state = saved || E.newRoom('LOCAL', me, name, Date.now());
    if (!saved) { for (let i = 0; i < 3; i++) this.state = E.apply(this.state, me, { type: 'addBot' }, Date.now()); }
    this.timer = setInterval(() => this.drive(), 250);
  }
  now() { return Date.now(); }
  subscribe(fn) { this.subs.push(fn); fn(this.state); }
  emit() {
    try { localStorage.setItem('fr_local', JSON.stringify(this.state)); } catch {}
    this.subs.forEach(f => f(this.state));
  }
  async act(a) { this.state = E.apply(this.state, this.me, a, Date.now()); this.emit(); }
  drive() {
    const a = E.needsDriver(this.state, Date.now(), this.online);
    if (!a) return;
    try { this.state = E.apply(this.state, 'driver', a, Date.now()); this.emit(); } catch {}
  }
  close() { clearInterval(this.timer); try { localStorage.removeItem('fr_local'); } catch {} }
}

// ---------- Firebase ----------
let fbp = null;
export const hasFirebase = () => !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.databaseURL);

export function firebase() {
  if (!fbp) fbp = (async () => {
    const [{ initializeApp }, auth, db] = await Promise.all([
      import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-database.js'),
    ]);
    const app = initializeApp(firebaseConfig);
    const a = auth.getAuth(app);
    const user = a.currentUser || await new Promise((res, rej) => {
      const off = auth.onAuthStateChanged(a, u => { if (u) { off(); res(u); } });
      auth.signInAnonymously(a).catch(rej);
    });
    const d = db.getDatabase(app);
    let offset = 0;
    db.onValue(db.ref(d, '.info/serverTimeOffset'), sn => { offset = sn.val() || 0; });
    return { db, d, uid: user.uid, now: () => Date.now() + offset };
  })();
  return fbp;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export async function createRoom(name, market) {
  const f = await firebase();
  for (let i = 0; i < 6; i++) {
    const code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    const ref = f.db.ref(f.d, `rooms/${code}/game`);
    const st = E.newRoom(code, f.uid, name, f.now());
    st.marketData = market || null;
    const res = await f.db.runTransaction(ref, cur => (cur ? undefined : { v: st.v, s: JSON.stringify(st), t: f.now() }));
    if (res.committed) return code;
  }
  throw new Error('建立房間失敗，請再試一次');
}

export class FirebaseRoom {
  static async open(code, name) {
    const f = await firebase();
    const r = new FirebaseRoom(f, code.toUpperCase(), name);
    const snap = await f.db.get(f.db.ref(f.d, `rooms/${r.code}/game`));
    if (!snap.exists()) throw new Error('找不到這個房間代碼');
    await r.start();
    return r;
  }
  constructor(f, code, name) {
    this.f = f; this.code = code; this.name = name; this.me = f.uid;
    this.subs = []; this.online = new Set(); this.state = null; this.busy = false;
    this.gameRef = f.db.ref(f.d, `rooms/${code}/game`);
  }
  now() { return this.f.now(); }
  async start() {
    const { db, d } = this.f;
    const pres = db.ref(d, `rooms/${this.code}/presence/${this.me}`);
    this.offs = [];
    this.offs.push(db.onValue(db.ref(d, '.info/connected'), sn => {
      if (sn.val() === true) { db.onDisconnect(pres).remove(); db.set(pres, { n: this.name.slice(0, 10), t: db.serverTimestamp() }); }
    }));
    this.offs.push(db.onValue(db.ref(d, `rooms/${this.code}/presence`), sn => {
      this.online = new Set(Object.keys(sn.val() || {}));
      if (this.state) this.subs.forEach(f => f(this.state));
    }));
    this.offs.push(db.onValue(this.gameRef, sn => {
      const v = sn.val();
      if (!v) return;
      try { this.state = JSON.parse(v.s); } catch { return; }
      this.subs.forEach(f => f(this.state));
    }));
    this.pres = pres;
    await this.act({ type: 'join', name: this.name }).catch(() => {});
    this.timer = setInterval(() => this.drive(), 500);
  }
  subscribe(fn) { this.subs.push(fn); if (this.state) fn(this.state); }
  async act(a) {
    let err = null;
    const res = await this.f.db.runTransaction(this.gameRef, cur => {
      if (!cur) return cur;
      try {
        const st = JSON.parse(cur.s);
        if (a.type === 'start' && st.marketData) { a = { ...a, market: st.marketData }; }
        const ns = E.apply(st, this.me, a, this.now());
        if (a.type === 'start') delete ns.marketData;
        err = null;
        return { v: ns.v, s: JSON.stringify(ns), t: this.now() };
      } catch (e) { err = e; return undefined; }
    }, { applyLocally: false });
    if (err) throw err;
    return res;
  }
  // 由「線上第一位真人」負責電腦玩家與超時代打
  async drive() {
    const s = this.state;
    if (!s || this.busy || s.status !== 'playing') return;
    const driver = s.seats.find(id => !s.players[id].bot && this.online.has(id));
    if (driver !== this.me) return;
    const a = E.needsDriver(s, this.now(), this.online);
    if (!a) return;
    this.busy = true;
    try { await this.act(a); } catch {} finally { this.busy = false; }
  }
  close() {
    clearInterval(this.timer);
    (this.offs || []).forEach(off => off());
    if (this.pres) this.f.db.remove(this.pres).catch(() => {});
  }
}

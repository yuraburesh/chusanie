// Чушаньє: вхід, спільний холодильник, друзі та відгуки (Firebase).
// Працює лише у версії-сайті. Звʼязок із книгою: self.CH (ui.js) і self.CHC (цей файл).
import { initializeApp } from "firebase/app";
import {
  getAuth, connectAuthEmulator, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut, deleteUser,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail,
} from "firebase/auth";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, waitForPendingWrites,
  doc, getDoc, getDocFromServer, runTransaction, getDocs, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, where, orderBy, limit,
  increment, deleteField, serverTimestamp, FieldPath, Timestamp, writeBatch,
} from "firebase/firestore";
import fileConfig from "./firebase-config.js";
import { homeOf, diffHome, readHome, mergeMissing, mergeNotes, feedItems, cleanCode, cleanFeed, migrate, own, same } from "./sync.mjs";

const CH = self.CH;
const test = location.hostname == "localhost" && self.CHUSH_TEST;
const config = test || fileConfig;
if (CH && config) init();

function init() {
  const { esc, toast } = CH;
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  if (test) {
    connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "localhost", 8080);
  }
  auth.languageCode = "uk";
  const ref = (...p) => doc(db, ...p);
  const SK = "chushanie.sync", HK = "chushanie.hidden";
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch (e) { return d } };
  const store = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };

  // ── стан
  let user = null, authKnown = false, prof = null, priv = null, sync = null;
  const homes = new Map(), codes = new Set();
  let applying = false, unsubs = [], unFriends = null;
  let friends = [], friendsAt = 0, sent = { notes: {}, h: {}, mk: {}, hc: 0, nu: 0, hl: {}, fm: { on: 0, m: {}, e: {}, t: {} }, st: { b: {}, o: {} }, rp: {}, feed: null }, privT = 0;
  const hidden = new Set(load(HK, []));
  // Запити на продукти: askS = що вже в акаунті, askD = список, який бачить щотижневе завдання.
  const ASK = "ask-product";
  let askS = {}, askD = "";
  const revs = new Map();

  // ── вхід
  onAuthStateChanged(auth, async u => {
    stopAll();
    user = u; authKnown = true;
    if (u) {
      const s = load(SK, null);
      // Інша людина на цьому телефоні не повинна отримати чужі продукти.
      if (s && s.uid != u.uid) wipeLocal();
      watchPrivate(); checkPush();
    }
    paint();
  });
  function stopAll() {
    unsubs.forEach(f => f()); unsubs = []; homes.forEach(H => H.un?.()); homes.clear(); created.clear(); codes.clear(); unFriends?.(); unFriends = null; clearTimeout(privT);
    askS = {}; askD = "";
    prof = priv = sync = null; friends = []; friendsAt = 0; sent = { notes: {}, h: {}, mk: {}, hc: 0, nu: 0, hl: {}, fm: { on: 0, m: {}, e: {}, t: {} }, st: { b: {}, o: {} }, rp: {}, feed: null };
  }
  function wipeLocal() {
    applying = true;
    CH.reset(); store(SK, null);
    applying = false; CH.soft();
  }

  async function bootstrap(u) {
    const name = (pendingName || u.displayName || (u.email || "").split("@")[0] || "Кухар").slice(0, 30);
    const p = { name, emo: "🧑‍🍳" };
    // Транзакція, бо слухач може запізно повідомити, що акаунта ще немає, і повторне створення стерло б продукти.
    await runTransaction(db, async b => {
      if ((await b.get(ref("private", u.uid))).exists()) return;
      b.set(ref("profiles", u.uid), p);
      b.set(ref("private", u.uid), { hid: u.uid, homes: { [u.uid]: 1 }, notes: {}, log: [], share: 0, rev: {} });
      b.set(ref("homes", u.uid), { owner: u.uid, members: { [u.uid]: { n: p.name, e: p.emo } }, stock: {}, shop: {}, dl: {}, custom: {}, left: null, inv: null });
    });
  }
  let pendingName = "", booting = false;

  function watchPrivate() {
    const u = user;
    unsubs.push(onSnapshot(ref("private", u.uid), async s => {
      if (user != u) return;
      if (!s.exists()) {
        if (s.metadata.fromCache || booting || deleting) return;
        booting = true;
        try { await bootstrap(u) } catch (e) { fail(e) } finally { booting = false }
        return;
      }
      priv = s.data();
      applyPrivate();
      reconcile();
      paint();
    }, fail));
    unsubs.push(onSnapshot(ref("profiles", u.uid), s => { if (user == u && s.exists()) { prof = s.data(); reconcile(); paint() } }, fail));
    unFriends = onSnapshot(query(collection(db, "friends"), where("u", "array-contains", u.uid)), s => {
      if (user != u) return;
      const ids = s.docs.map(d => d.data().u.find(x => x != u.uid));
      friends = ids.map(id => friends.find(f => f.uid == id) || { uid: id, name: "…", emo: "🙂", items: null });
      friendsAt = 0; loadFriends();
    }, fail);
  }

  // ── особисте: нотатки, оцінки, історія
  function applyPrivate() {
    const S = CH.S;
    const m = mergeNotes(S.notes, priv.notes || {}, id => CH.BY[id]);
    const h = Object.entries(priv.h || {}), keys = v => h.filter(x => x[1] === v).map(x => x[0]);
    const mine = CH.mergeMine({ mk: priv.mk, hc: priv.hc, hl: priv.hl, nu: priv.nu, fm: priv.fm, rp: priv.rp, st: priv.st, logx: keys(0), log: [...(priv.log || []), ...keys(1).map(k => { const i = k.lastIndexOf("_"); return { id: k.slice(0, i), ts: +k.slice(i + 1) } })] }), asks = CH.mergeAsk(priv.ask), changed = m.changed || mine || asks;
    askS = Object.fromEntries(Object.entries(priv.ask || {}).map(([k, v]) => [k, v.ts])); askD = priv.askD || "";
    sent.notes = Object.fromEntries(Object.entries(priv.notes || {}).map(([k, v]) => [k, v.ts || 0]));
    sent.h = { ...priv.h }; sent.hc = priv.hc?.ts || 0; sent.nu = priv.nu?.ts || 0;
    sent.rp = Object.fromEntries(Object.entries(priv.rp || {}).map(([k, v]) => [k, v.ts || 0]));
    sent.fm = { on: priv.fm?.on?.ts || 0, m: Object.fromEntries(Object.entries(priv.fm?.m || {}).map(([k, v]) => [k, v.ts || 0])), e: Object.fromEntries(Object.entries(priv.fm?.e || {}).map(([k, v]) => [k, { ts: v.ts || 0, d: v.d, m: v.m }])), t: JSON.parse(JSON.stringify(priv.fm?.t || {})) };
    sent.st = JSON.parse(JSON.stringify(priv.st || {}));
    sent.hl = Object.fromEntries(Object.entries(priv.hl || {}).map(([k, v]) => [k, v.ts || 0]));
    sent.mk = JSON.parse(JSON.stringify(priv.mk || {}));
    if (changed) { applying = true; S.notes = m.notes; CH.local(); applying = false; CH.soft() }
    queuePrivate();
  }
  function queuePrivate() { clearTimeout(privT); privT = setTimeout(pushPrivate, 900) }
  function pushPrivate() {
    if (!user || !priv) return;
    const S = CH.S, up = [];
    for (const [id, n] of Object.entries(S.notes)) {
      if (!CH.BY[id] || (n.ts || 1) <= (sent.notes[id] ?? 0)) continue;
      const v = { r: n.r || 0, n: String(n.n || "").slice(0, 4000), ts: n.ts || 1 };
      up.push(new FieldPath("notes", id), v); sent.notes[id] = v.ts;
    }
    // Історія: кожен запис окремо (1 є, 0 видалено). Поле log лишилось від старих версій, його тільки читаємо.
    for (const l of S.log) { const k = l.id + "_" + l.ts; if (sent.h[k] === undefined) { up.push(new FieldPath("h", k), 1); sent.h[k] = 1 } }
    for (const k of S.logx || []) if (sent.h[k] !== 0) { up.push(new FieldPath("h", k), 0); sent.h[k] = 0 }
    // Лайки, «пізніше» й топ: кожна позначка окремо, щоб зміни з двох телефонів не затирали одна одну.
    for (const [id, m] of Object.entries(S.mk || {})) for (const f of ["f", "w", "t"]) {
      if (Math.abs(m[f] || 0) <= Math.abs(sent.mk[id]?.[f] || 0)) continue;
      up.push(new FieldPath("mk", id, f), m[f]); (sent.mk[id] ??= {})[f] = m[f];
      if (f == "t") up.push(new FieldPath("mk", id, "p"), m.p || 0);
    }
    if ((S.hc?.ts || 0) > sent.hc) { up.push("hc", { v: S.hc.v, ts: S.hc.ts }); sent.hc = S.hc.ts }
    if ((S.nu?.ts || 0) > sent.nu) { up.push("nu", { v: S.nu.v, ts: S.nu.ts }); sent.nu = S.nu.ts }
    // Сімʼя й калорії: кожна людина й кожен запис окремо. Записи старші за 35 днів і записи видалених людей прибираємо.
    if (S.fm) {
      const F = S.fm, o = sent.fm;
      if ((F.on?.ts || 0) > o.on) { up.push(new FieldPath("fm", "on"), { ...F.on }); o.on = F.on.ts }
      for (const [k, v] of Object.entries(F.m)) if (v.ts > (o.m[k] || 0)) { up.push(new FieldPath("fm", "m", k), { ...v }); o.m[k] = v.ts }
      for (const [k, v] of Object.entries(F.e)) if (v.ts > (o.e[k]?.ts || 0)) { up.push(new FieldPath("fm", "e", k), { ...v }); o.e[k] = { ts: v.ts, d: v.d, m: v.m } }
      // Підсумки старих днів: ідуть разом із видаленням самих записів
      for (const [m, l] of Object.entries(F.t || {})) for (const [d, v] of Object.entries(l)) if (o.t[m]?.[d] !== v) { up.push(new FieldPath("fm", "t", m, d), v); (o.t[m] ??= {})[d] = v }
      for (const m of Object.keys(o.t)) if (F.m[m]?.x) { up.push(new FieldPath("fm", "t", m), deleteField()); delete o.t[m] }
      const min = CH.calMin();
      for (const [k, v] of Object.entries(o.e)) if (!F.e[k] && (!(v.d >= min) || F.m[v.m]?.x)) { up.push(new FieldPath("fm", "e", k), deleteField()); delete o.e[k] }
    }
    // Статистика: кожна покупка й доставка окремо
    for (const g of Object.keys(S.st || {})) for (const [k, v] of Object.entries(S.st[g])) if (sent.st[g]?.[k] !== v) { up.push(new FieldPath("st", g, k), v); (sent.st[g] ??= {})[k] = v }
    // Раціон: ціль і меню кожної людини окремо
    for (const [k, v] of Object.entries(S.rp || {})) if (v.ts > (sent.rp[k] || 0)) { up.push(new FieldPath("rp", k), CH.rpOut()[k]); sent.rp[k] = v.ts }
    // Вигляд головного екрана: кожен список окремо.
    for (const [k, v] of Object.entries(S.hl || {})) if (v.ts > (sent.hl[k] || 0)) { up.push(new FieldPath("hl", k), v); sent.hl[k] = v.ts }
    for (const [k, v] of Object.entries(S.ask || {})) if (Math.abs(v.ts) > Math.abs(askS[k] || 0)) { up.push(new FieldPath("ask", k), { n: v.n, ts: v.ts }); askS[k] = v.ts }
    if (up.length) updateDoc(ref("private", user.uid), ...up).catch(fail);
    pushAsk();
    pushFeed();
  }
  // Відкриті запити однієї людини, без імені. Лежать поруч із відгуками (dishes/ask-product/reviews/{uid}), бо правила там
  // саме такі: один документ на людину, пише лише вона, до 600 знаків. Видалення акаунта прибирає його через rev.
  function pushAsk() {
    const t = CH.askList().map(([, x]) => x.n.replace(/\s+/g, " ")).slice(0, 12).join("\n");
    if (t == askD) return;
    askD = t;
    const b = writeBatch(db), r = ref("dishes", ASK, "reviews", user.uid);
    if (t) b.set(r, { name: "Запит", emo: "🙋", r: 5, t, ts: serverTimestamp() }); else b.delete(r);
    b.update(ref("private", user.uid), "askD", t, new FieldPath("rev", ASK), t ? 1 : deleteField());
    b.commit().catch(fail);
  }
  function pushFeed() {
    if (!priv.share) return;
    const items = feedItems(CH.S, priv.share, id => CH.BY[id]);
    const j = JSON.stringify(items);
    if (j == sent.feed) return;
    sent.feed = j;
    setDoc(ref("feed", user.uid), { items }).catch(fail);
  }

  // ── холодильники: кожен має свій документ homes/{hid}, свій доступ і свою базу для порівняння
  // sync.wait і sync.fresh = зміни й нові холодильники, про які ще невідомо, чи встигли вони зберегтися в черзі Firestore.
  // Якщо застосунок закрили саме в цю мить, після запуску їх буде надіслано знову.
  // sync = {uid, bases: {hid: останній стан, відомий серверу}, merge: {hid: 1}}; merge = додати місцеві продукти до спільних.
  const saveSync = () => store(SK, sync);
  const entry = id => CH.frs.find(x => x.id == id);
  const viewOf = x => ({ ...homeOf(...CH.frData(x.id)), name: x.name, ic: x.ic });
  const curHome = () => homes.get(CH.frCur);
  const quiet = f => { applying = true; try { return f() } finally { applying = false } };
  const meMember = c => ({ n: prof.name, e: prof.emo, ...(c ? { c } : {}) });
  let linking = false, again = false;
  // Прочитати документ просто із сервера. getDocFromServer тут не підходить: він бере стан уже відкритого слухача.
  async function fresh(r) {
    let d;
    await runTransaction(db, async t => { d = await t.get(r); throw fresh }).catch(e => { if (e != fresh) throw e });
    return d.data();
  }

  // Звести список на цьому пристрої зі списком в акаунті.
  async function reconcile() {
    if (!user || !priv || !prof || deleting) return;
    if (linking) { again = true; return }
    if (!priv.homes) {
      updateDoc(ref("private", user.uid), { homes: { [priv.hid]: 1, [user.uid]: 1 } }).catch(fail);
      return;
    }
    const u = user;
    linking = true;
    try {
      const mine = Object.keys(priv.homes);
      mine.forEach(h => created.delete(h));
      sync = load(SK, null);
      const before = !sync;
      if (before) sync = { uid: u.uid, bases: {}, merge: {} };
      // Формат до появи кількох холодильників: один hid і один base.
      if (sync.hid) {
        const x = entry("main");
        if (x) quiet(() => CH.frRename("main", sync.hid));
        sync = { uid: u.uid, bases: sync.base ? { [sync.hid]: { ...sync.base, custom: sync.base.custom || {}, name: x?.name || "Дім", ic: x?.ic || "🏠" } } : {}, merge: {} };
      }
      sync.wait ||= {}; sync.fresh ||= {};
      const names = {};
      if (before) await Promise.all(mine.map(async h => { try { names[h] = (await getDoc(ref("homes", h))).data()?.name?.toLowerCase() } catch (e) {} }));
      if (user != u) return;
      for (const x of [...CH.frs]) {
        if (mine.includes(x.id)) { delete sync.fresh[x.id]; continue }
        if (created.has(x.id) || (sync.bases[x.id] && !sync.fresh[x.id])) continue;
        // Відмічене до входу додається до холодильника з такою самою назвою, а перший холодильник до основного.
        const free = h => mine.includes(h) && !entry(h);
        const to = before && (mine.find(h => free(h) && names[h] == x.name.toLowerCase()) || (x.id == "main" && (free(priv.hid) ? priv.hid : mine.find(free))));
        if (to) { quiet(() => CH.frRename(x.id, to)); sync.merge[to] = 1 }
        else createHome(x);
      }
      for (const h of mine) if (!entry(h)) quiet(() => CH.frPut({ id: h, name: h == u.uid ? (CH.frs.some(x => x.name == "Дім") ? "Мій" : "Дім") : "Спільний", ic: "🏠" }));
      const keep = new Set([...mine, ...created]);
      const gone = CH.frs.filter(x => !keep.has(x.id)).map(x => x.id);
      if (gone.length) {
        // Те саме для списку в акаунті: видаляємо лише після відповіді сервера.
        let now = null;
        try { now = (await fresh(ref("private", u.uid)))?.homes } catch (e) {}
        if (user != u) return;
        for (const id of gone) if (now && !now[id]) forget(id); else keep.add(id);
      }
      saveSync();
      for (const x of CH.frs) if (!homes.has(x.id)) watchHome(x.id);
      for (const h of [...homes.keys()]) if (!keep.has(h)) unwatch(h);
      if (want && entry(want)) { const w = want; want = ""; quiet(() => CH.frSwitch(w)) }
    } finally { linking = false }
    paint();
    if (again) { again = false; reconcile() }
  }
  const created = new Set();
  let want = "";
  function createHome(x) {
    const id = sync.fresh[x.id] ? x.id : user.uid + "_" + (/^f_[a-z0-9]{6}$/.test(x.id) ? x.id.slice(2) : Math.random().toString(36).slice(2, 8).padEnd(6, "0"));
    const h = viewOf(x), b = writeBatch(db);
    b.set(ref("homes", id), { owner: user.uid, members: { [user.uid]: meMember() }, ...h, inv: null });
    b.update(ref("private", user.uid), new FieldPath("homes", id), 1);
    quiet(() => CH.frRename(x.id, id));
    created.add(id); sync.bases[id] = h; sync.fresh[id] = 1; delete sync.wait[id];
    b.commit().catch(fail);
  }
  function unwatch(id) { homes.get(id)?.un?.(); homes.delete(id) }
  function forget(id) {
    unwatch(id); created.delete(id);
    if (sync) { for (const k of ["bases", "merge", "wait", "fresh"]) delete sync[k]?.[id]; saveSync() }
    quiet(() => CH.frDrop(id));
  }
  function watchHome(id) {
    const H = { id, doc: null, un: null, at: 0, tm: 0, lost: sync.wait[id] };
    homes.set(id, H);
    if (!H.lost) flush(id);
    H.un = onSnapshot(ref("homes", id), snap => {
      if (!user || homes.get(id) != H) return;
      if (!snap.exists()) { if (!snap.metadata.fromCache) checkLost(id); return }
      H.doc = snap.data();
      if (!H.doc.members[user.uid]) return checkLost(id);
      paint(); settle(H);
    }, e => { if (e.code == "permission-denied") { H.dead = true; checkLost(id) } else fail(e) });
  }
  // Одразу після власної зміни може прийти знімок, у якому її ще немає. Чекаємо мить і беремо найсвіжіший.
  const SETTLE = 300;
  function settle(H) {
    if (!H.doc || homes.get(H.id) != H) return;
    clearTimeout(H.tm);
    const left = H.at + SETTLE - Date.now();
    if (left > 0) { H.tm = setTimeout(settle, left, H); return }
    // Поки відкрите вікно з кількістю чи залишками, не підміняємо під ним дані.
    if (CH.$("leftDlg").open) return;
    if (H.lost) {
      if (missing(H, H.doc).length) { recover(H); return }
      H.lost = null;
    }
    delete sync.wait[H.id];
    take(H);
  }
  // Застосунок закрили одразу після зміни. Чого з неї справді немає в документі?
  function missing(H, d) {
    const x = entry(H.id), key = p => JSON.stringify(p[0]);
    if (!x) return [];
    const seen = new Set(diffHome(H.lost, { ...H.lost, ...readHome(d, { ing: CH.ING, groups: CH.groups }) }).map(key));
    return diffHome(H.lost, viewOf(x)).filter(p => !seen.has(key(p)));
  }
  // Запис попередньої сторінки може ще бути в дорозі, а повторне віднімання спише продукт двічі.
  // Тому чекаємо, поки черга спорожніє, і звіряємось із сервером. Без інтернету лишаємо на екрані те, що відмітила людина.
  async function recover(H) {
    if (H.busy) return;
    H.busy = true;
    let d = null;
    try {
      await waitForPendingWrites(db);
      await new Promise(ok => setTimeout(ok, 800));
      d = await fresh(ref("homes", H.id));
    } catch (e) {}
    H.busy = false;
    if (homes.get(H.id) != H || !H.lost) return;
    if (!d) { setTimeout(settle, 5000, H); return }
    const up = missing(H, d), x = entry(H.id);
    H.lost = null;
    if (x && up.length) { sync.bases[H.id] = viewOf(x); saveSync(); write(H.id, up) }
    H.at = Date.now();
    settle(H);
  }
  function take(H) {
    const { id, doc: d } = H, x = entry(id);
    if (!d || !x || homes.get(id) != H) return;
    const old = migrate(d, CH.alias);
    if (old.length) { write(id, old); return }
    const own = d.owner == user.uid;
    const remote = readHome(d, { ing: CH.ING, groups: CH.groups });
    // Документи, створені до появи назв: назву дає власник.
    const shown = { ...remote, name: remote.name || (x.name == "Спільний" && !own ? "Спільний · " + (d.members[d.owner]?.n || "") : x.name).slice(0, 30), ic: remote.ic || x.ic };
    const base = own ? remote : shown;
    const local = viewOf(x), add = sync.merge[id];
    sync.bases[id] = base;
    applyHome(x, add ? { ...mergeMissing(shown, local), name: shown.name, ic: shown.ic } : shown, Object.keys(d.members).length - 1, own);
    delete sync.merge[id];
    flush(id);
    saveSync(); paint();
  }
  CH.$("leftDlg").addEventListener("close", () => setTimeout(() => homes.forEach(settle), 0));
  function applyHome(x, h, sh, own) {
    const now = viewOf(x);
    if (same(now, h) && x.sh == sh && x.own == own) return;
    quiet(() => { CH.setHome(x.id, h, { name: h.name, ic: h.ic, sh, own }); CH.local() });
    CH.soft();
  }
  function flush(id) {
    const x = entry(id), base = sync?.bases[id];
    if (!user || !x || !base) return;
    const now = viewOf(x), up = diffHome(base, now);
    if (!up.length) return;
    sync.wait[id] ||= base; sync.bases[id] = now; saveSync();
    write(id, up);
  }
  const flushAll = () => CH.frs.forEach(x => homes.has(x.id) && flush(x.id));
  function write(id, up) {
    const H = homes.get(id);
    if (H) H.at = Date.now();
    const args = [];
    for (const [path, v] of up) args.push(new FieldPath(...path), v === undefined ? deleteField() : v && v.inc !== undefined ? increment(v.inc) : v);
    updateDoc(ref("homes", id), ...args).catch(fail);
  }
  // Поля в private, коли холодильник зникає зі списку.
  const without = id => [new FieldPath("homes", id), deleteField(), ...(priv.hid == id ? ["hid", Object.keys(priv.homes).find(h => h != id) || user.uid] : [])];
  // Слухач, увімкнений за мить до створення документа, може повідомити, що його немає.
  // Тому перед тим, як прибрати продукти з телефона, перепитуємо сервер.
  const goneHome = async id => {
    try { return !(await fresh(ref("homes", id)))?.members[user?.uid] }
    catch (e) { return e.code == "permission-denied" }
  };
  async function checkLost(id) {
    const H = homes.get(id), u = user;
    if (!H || H.check) return;
    H.check = true;
    await new Promise(ok => setTimeout(ok, 700));
    const gone = user == u && await goneHome(id);
    if (user != u || homes.get(id) != H) return;
    H.check = false;
    if (gone) lostHome(id);
    else if (H.dead || !H.doc) { unwatch(id); watchHome(id) }
  }
  function lostHome(id) {
    if (!user || deleting || !homes.has(id)) return;
    const n = entry(id)?.name;
    updateDoc(ref("private", user.uid), ...without(id)).catch(fail);
    forget(id);
    toast(n ? `Холодильник «${n}» тобі більше недоступний` : "Холодильник більше недоступний");
  }

  // ── запрошення
  const ABC = "abcdefghjkmnpqrstuvwxyz23456789";
  const newCode = () => [...crypto.getRandomValues(new Uint8Array(40))].filter(x => x < 248).slice(0, 10).map(x => ABC[x % 31]).join("");
  const show = c => c.slice(0, 5) + "-" + c.slice(5);
  const link = (k, c) => location.origin + location.pathname + "?" + k + "=" + c;
  const inDays = d => Timestamp.fromMillis(Date.now() + d * 864e5);
  async function homeCode(hid) {
    const home = homes.get(hid).doc;
    if (home.inv && home.inv.exp.toMillis() > Date.now() + 36e5) return home.inv.c;
    const c = newCode(), exp = inDays(7);
    await setDoc(ref("invites", c), { k: "h", by: user.uid, hid, exp });
    await updateDoc(ref("homes", hid), { inv: { c, exp } });
    return c;
  }
  async function friendCode() {
    if (priv.fc && priv.fc.exp.toMillis() > Date.now() + 36e5) return priv.fc.c;
    const c = newCode(), exp = inDays(30);
    await setDoc(ref("invites", c), { k: "f", by: user.uid, exp });
    await updateDoc(ref("private", user.uid), { fc: { c, exp } });
    return c;
  }
  async function readInvite(raw) {
    const c = cleanCode(raw);
    if (c.length != 10) throw { say: "У коді має бути 10 символів" };
    const s = await getDocFromServer(ref("invites", c));
    if (!s.exists() || s.data().exp.toMillis() < Date.now()) throw { say: "Цей код уже не діє. Попроси новий" };
    return { c, ...s.data() };
  }
  async function joinHome(inv, copy) {
    if (homes.has(inv.hid)) throw { say: "Цей холодильник у тебе вже є" };
    await updateDoc(ref("homes", inv.hid), new FieldPath("members", user.uid), meMember(inv.c));
    const [S, P] = CH.frData(CH.frCur);
    quiet(() => CH.frPut({ id: inv.hid, name: "Спільний", ic: "🏠" }, copy ? { pantry: [...P], qty: S.qty, custom: S.custom } : null));
    if (copy) sync.merge[inv.hid] = 1;
    created.add(inv.hid); saveSync(); want = inv.hid;
    await updateDoc(ref("private", user.uid), new FieldPath("homes", inv.hid), 1);
  }
  async function addFriend(inv) {
    if (inv.by == user.uid) throw { say: "Це твій власний код" };
    const u = [inv.by, user.uid].sort();
    if (friends.some(f => f.uid == inv.by)) throw { say: "Ви вже друзі" };
    await setDoc(ref("friends", u.join("_")), { u, c: inv.c });
  }
  async function loadFriends() {
    if (!user || Date.now() - friendsAt < 3e5) return;
    friendsAt = Date.now();
    const u = user;
    await Promise.all(friends.map(async f => {
      try { const p = await getDoc(ref("profiles", f.uid)); if (p.exists()) Object.assign(f, p.data()); else f.name = "Видалений акаунт" } catch (e) {}
      try { const d = await getDoc(ref("feed", f.uid)); f.items = d.exists() ? cleanFeed(d.data().items, id => own(CH.BY, id)) : null } catch (e) {}
    }));
    if (user == u) paint();
  }

  // ── відгуки
  async function loadRev(rid, force) {
    const c = revs.get(rid);
    if (c && !force && Date.now() - c.at < 3e5) return;
    revs.set(rid, { at: Date.now(), list: c?.list || null });
    try {
      const s = await getDocs(query(collection(db, "dishes", rid, "reviews"), orderBy("ts", "desc"), limit(20)));
      if (s.metadata.fromCache && s.empty && !navigator.onLine) throw 0;
      revs.set(rid, { at: Date.now(), list: s.docs.map(d => ({ uid: d.id, ...d.data() })) });
    } catch (e) { revs.set(rid, { at: 0, list: c?.list || null, off: true }) }
    paint("rev");
  }

  // ── сповіщення про терміни: пристрій дозволяє, а раз на день надсилає робот (cloud/push)
  const PK = "chushanie.push", NK = "chushanie.nopush";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
  const pushable = "serviceWorker" in navigator && "PushManager" in self && "Notification" in self;
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  let pushOn = !!load(PK, null);
  const subId = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.endpoint)))].slice(0, 8).map(x => x.toString(16).padStart(2, "0")).join("");
  const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no({ say: "Закрий книгу, відкрий знову й повтори" }), 8000))]);
  async function putSub(sub) {
    const j = sub.toJSON(), id = await subId(sub);
    await setDoc(ref("push", user.uid), { subs: { [id]: { e: j.endpoint, p: j.keys.p256dh, a: j.keys.auth } } }, { merge: true });
    store(PK, { uid: user.uid, id }); pushOn = true;
  }
  // Після запуску: адреса пристрою могла змінитись, або дозвіл забрали в налаштуваннях телефона.
  async function checkPush() {
    const was = load(PK, null), u = user;
    if (!was || !u || !pushable) return;
    try {
      const sub = await (await swReady()).pushManager.getSubscription();
      if (user != u) return;
      if (!sub || Notification.permission != "granted") { pushOn = false; store(PK, null); updateDoc(ref("push", u.uid), new FieldPath("subs", was.id), deleteField()).catch(() => {}); paint("push") }
      else if (was.uid != u.uid || was.id != await subId(sub)) await putSub(sub);
    } catch (e) {}
  }
  async function pushOff() {
    const was = load(PK, null);
    if (!was) return;
    if (user) await updateDoc(ref("push", user.uid), new FieldPath("subs", was.id), deleteField()).catch(() => {});
    try { await (await (await swReady()).pushManager.getSubscription())?.unsubscribe() } catch (e) {}
    store(PK, null); pushOn = false;
  }
  // id = "" у «Моє» (завжди), "p" у холодильнику (лише поки вимкнено).
  function pushHTML(id) {
    if (!config.push || !authKnown || (id && (pushOn || load(NK, 0)))) return "";
    const box = (t, b) => `<div class="cl-push">${ico("c-ye", "🔔")}<span><b>Нагадувати про терміни</b><small>${t}</small></span>${id ? '<button class="cl-more" data-c="pushhide" aria-label="Не показувати">×</button>' : ""}${b || ""}</div>`;
    const what = "Телефон попередить, що скоро зіпсується, і підкаже, що приготувати.";
    if (ios && !installed) return box("На iPhone це працює з екрана «Додому»: у Safari натисни «Поділитися», потім «На початковий екран», і відкрий книгу звідти.");
    if (!pushable) return id ? "" : box("Цей браузер не вміє сповіщень.");
    if (!user) return box(what + " Для цього потрібен вхід.", '<button class="btn p w" data-c="login">Увійти</button>');
    if (Notification.permission == "denied") return box("Сповіщення заборонені. Дозволь їх у налаштуваннях телефона для «Чушаньє».");
    return pushOn ? box("Увімкнено на цьому телефоні. Приходить зранку, коли щось псується.", '<button class="btn w" data-c="pushoff">Вимкнути</button>') : box(what, '<button class="btn p w" data-c="pushon">Увімкнути</button>');
  }

  // ── вставки в сторінки книги
  const E = { rev: revHTML, acc: accHTML, fam: famHTML, feed: feedHTML, share: shareHTML, code: codeHTML, push: pushHTML, ask: () => authKnown && !user ? `<button class="btn w" data-c="login">Увійти, щоб надіслати запити</button>` : "" };
  const seen = new IntersectionObserver(es => es.forEach(x => x.isIntersecting && loadRev(x.target.dataset.id)));
  let painting = 0;
  function paint(only) {
    for (const el of document.querySelectorAll("[data-cs]")) {
      const k = el.dataset.cs;
      if (only && k != only) continue;
      const h = E[k](el.dataset.id);
      if (el._h !== h) { el._h = h; el.innerHTML = h }
      if (k == "rev" && !el._o) { el._o = 1; seen.observe(el) }
    }
    if (!only && !CH.$("fSheet").hidden && sheet && !CH.$("fBody").contains(document.activeElement)) openSheet(sheet.k, sheet.a, true);
  }
  self.CHC = {
    get signed() { return !!user },
    changed() {
      if (applying || !user) return;
      flushAll();
      if (priv) queuePrivate();
      if (sync && CH.frs.some(x => !homes.has(x.id))) reconcile();
    },
    // Відкрито вікно самої книги, а не наше.
    leave() { sheet = null },
    // true, якщо видаленням або виходом займається хмара.
    drop(id) {
      const H = homes.get(id), x = entry(id);
      if (!user || !H) return false;
      if (!H.doc) { toast("Холодильник ще завантажується. Спробуй за мить"); return true }
      const own = H.doc.owner == user.uid, b = writeBatch(db);
      if (own) b.delete(ref("homes", id)); else b.update(ref("homes", id), new FieldPath("members", user.uid), deleteField());
      b.update(ref("private", user.uid), ...without(id));
      b.commit().catch(fail);
      const n = x.name;
      forget(id); toast(own ? `«${n}» видалено` : `Ти більше не бачиш «${n}»`);
      return true;
    },
    // Пошук не знайшов відповіді: лише слова запиту й лічильник, без жодного сліду людини.
    miss(q, to) {
      if (!user) return;
      const r = doc(db, "searchmiss", q);
      runTransaction(db, async t => {
        const n = (await t.get(r)).data()?.n || 0;
        t.set(r, { n: n + 1, ts: serverTimestamp(), ...(to ? { to } : {}) }, { merge: true });
      }).catch(() => {});
    },
    paint() { if (!painting) { painting = 1; queueMicrotask(() => { painting = 0; paint() }) } },
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) loadFriends() });

  const ago = ts => { const d = Math.floor((Date.now() - ts) / 864e5); return d < 1 ? "сьогодні" : d == 1 ? "вчора" : new Date(ts).toLocaleDateString("uk-UA", { day: "numeric", month: "short" }) };
  const stars = r => r ? `<span class="cl-st" aria-label="${r} з 5">${"★".repeat(r)}<i>${"★".repeat(5 - r)}</i></span>` : "";
  const ava = (e, s = "") => `<span class="cl-av e ${s}">${esc(e || "🙂")}</span>`;
  const others = home => home ? Object.entries(home.members).filter(([id]) => id != user.uid) : [];
  const ico = (c, e) => `<span class="ico ${c} e">${e}</span>`;

  function revHTML(rid) {
    const c = revs.get(rid), all = c?.list?.filter(x => !hidden.has(x.uid)) || [];
    const mine = user && all.find(x => x.uid == user.uid);
    const avg = all.length ? (all.reduce((a, x) => a + x.r, 0) / all.length).toFixed(1).replace(".", ",") : "";
    const row = x => `<li>${ava(x.emo)}<div><b>${esc(x.name)}${friends.some(f => f.uid == x.uid) ? ' <em>друг</em>' : ""}</b>${stars(x.r)}${x.t ? `<p>${esc(x.t)}</p>` : ""}</div>${user && x.uid != user.uid ? `<button class="cl-more" data-c="rmenu" data-id="${esc(rid)}" data-u="${esc(x.uid)}" aria-label="Дії з відгуком">⋯</button>` : ""}</li>`;
    return `<div class="card tint-vi"><div class="ch">${ico("c-vi", "💬")}<h3>Відгуки людей</h3>${avg ? `<small>★ ${avg} · ${all.length >= 20 ? "20+" : all.length}</small>` : ""}</div>
    ${all.length ? `<ul class="cl-rev">${all.map(row).join("")}</ul>` : `<p class="sub">${c?.off ? "Відгуки зʼявляться, коли буде інтернет." : c?.list ? "Відгуків ще немає. Напиши перший!" : "Завантажую відгуки…"}</p>`}
    <div class="acts"><button class="btn w" data-c="review" data-id="${esc(rid)}"><span class="e">✍️</span>${mine ? "Змінити мій відгук" : "Написати відгук або пораду"}</button></div></div>`;
  }
  function accHTML() {
    if (!authKnown) return "";
    if (!user) return `<button class="summary" data-c="login"><span class="e">👨‍👩‍👧</span><span><b>Увійти</b><small>Спільний холодильник, друзі й копія даних</small></span><span class="go">›</span></button>`;
    if (!prof || !priv || !curHome()?.doc) return `<div class="card"><p class="sub">Завантажую твій акаунт…</p></div>`;
    const n = CH.frs.length, o = CH.frs.filter(x => x.sh).length;
    return `<div class="card cl-me"><button data-c="account">${ava(prof.emo, "b")}<span><b>${esc(prof.name)}</b><small>Дані збережено в акаунті</small></span><span class="go">›</span></button>
    <div class="cl-two"><button data-c="fridges">${ico("c-te", "🧊")}<span><b>Холодильник${n > 1 ? "и" : ""}</b><small>${o ? n > 1 ? `спільних: ${o} із ${n}` : "спільний" : "запросити рідних"}</small></span></button><button data-c="friends">${ico("c-pk", "🫶")}<span><b>Друзі</b><small>${friends.length ? `${friends.length} · ` : ""}${priv?.share ? "ділишся стравами" : "що вони готують"}</small></span></button></div></div>`;
  }
  function famHTML() {
    if (!authKnown) return "";
    if (!user) return `<button class="cl-fam" data-c="login">${ico("c-te", "👨‍👩‍👧")}<span><b>Спільний холодильник</b><small>Увійди, щоб вести його з рідними</small></span><span class="go">›</span></button>`;
    const home = curHome()?.doc;
    if (!home) return "";
    const o = others(home);
    return `<button class="cl-fam" data-c="family">${o.length ? `<span class="cl-avs">${Object.values(home.members).slice(0, 4).map(m => ava(m.e)).join("")}</span><span><b>Спільний холодильник</b><small>${o.map(([, m]) => esc(m.n)).join(", ")} і ти</small></span>` : `${ico("c-te", "👨‍👩‍👧")}<span><b>Вести разом</b><small>Запроси рідних у цей холодильник</small></span>`}<span class="go">›</span></button>`;
  }
  // Доступ до одного холодильника, всередині його вікна.
  function shareHTML(id) {
    if (!user) return `<h3>Спільний доступ</h3><p class="sub">Увійди, щоб вести цей холодильник разом із рідними.</p><button class="btn p w" data-c="login">Увійти</button>`;
    const home = homes.get(id)?.doc;
    if (!home) return `<p class="sub cl-e">Доступ можна буде налаштувати, коли холодильник збережеться в акаунті.</p>`;
    const own = home.owner == user.uid, o = others(home), inv = home.inv;
    return `<h3>Хто користується</h3><p class="sub">${o.length ? "Продукти, залишки й покупки спільні для всіх у списку." : "Поки що лише ти. Запроси когось, і холодильник стане спільним."}</p>
      <ul class="cl-l">${Object.entries(home.members).map(([u, m]) => `<li>${ava(m.e)}<b>${esc(m.n)}${u == user.uid ? " (ти)" : ""}</b>${own && u != user.uid ? `<button class="link" data-c="kick" data-id="${esc(id)}" data-u="${esc(u)}" data-sure="Точно?">Прибрати</button>` : ""}</li>`).join("")}</ul>
      <p class="sub cl-e">Запрошення відкриває лише цей холодильник і діє 7 днів.</p>${codes.has(id) && inv ? codeBox(inv.c, "join") : `<button class="btn p w" data-c="mkhome" data-id="${esc(id)}"><span class="e">✉️</span>Запросити</button><p class="cl-err" role="alert" hidden></p>`}`;
  }
  function codeHTML() { return user ? `<h3>Або відкрий спільний</h3><p class="sub">Встав код, який тобі надіслали.</p>${codeForm("Відкрити")}` : "" }
  function feedHTML() {
    if (!user) return "";
    const it = friends.flatMap(f => (f.items || []).map(x => ({ ...x, f }))).sort((a, b) => b.ts - a.ts).slice(0, 14);
    if (!it.length) return "";
    return `<div class="sec"><div class="sech"><h2 class="t2">${ico("c-pk", "🫶")}Що їли друзі</h2><button class="link" data-c="friends">Друзі</button></div><div class="car">${it.map(x => `<button class="cc" data-r="${x.id}"><div class="im">${CH.img(x.id)}</div><b>${esc(CH.BY[x.id].n)}</b><small>${esc(x.f.emo)} ${esc(x.f.name)} · ${x.r ? `<span class="cl-y">★ ${x.r}</span>` : ago(x.ts)}</small></button>`).join("")}</div></div>`;
  }

  // ── нижня панель
  let sheet = null, revStars = 0;
  const EMO = ["🧑‍🍳", "👩‍🍳", "👨‍🍳", "😋", "🦊", "🐼", "🐸", "🐱", "🐶", "🍕", "🍣", "🥑", "🍓", "🌶️"].filter(x => x != "🌶️");
  const top = (c, e, t, sub) => `<div class="grab"></div><h2 class="t2 cl-h">${ico(c, e)}${t}</h2>${sub ? `<p class="sub">${sub}</p>` : ""}`;
  const done = `<div class="foot"><button class="btn w" data-tclose>Готово</button></div>`;
  const codeBox = (c, k) => `<div class="cl-code"><b>${show(c)}</b><button class="btn p" data-c="share" data-k="${k}" data-code="${c}"><span class="e">📤</span>Надіслати</button></div>`;
  const F = {
    login: ({ reg } = {}) => `${top("c-or", "👋", reg ? "Створити акаунт" : "Увійти", "Продукти, оцінки й нотатки збережуться і відкриються на будь-якому телефоні.")}
      ${config.google ? `<button class="btn w cl-g" data-c="google"><svg viewBox="0 0 48 48"><path fill="#4285F4" d="M46 24.5c0-1.6-.1-3.1-.4-4.5H24v8.500h12.400a10.600 10.600 0 0 1-4.600 7v5.800h7.400c4.300-4 6.800-9.900 6.800-16.800z"/><path fill="#34A853" d="M24 47c6.200 0 11.400-2 15.200-5.600l-7.400-5.800c-2 1.400-4.700 2.200-7.800 2.200-6 0-11-4-12.800-9.500H3.500v6A23 23 0 0 0 24 47z"/><path fill="#FBBC05" d="M11.200 28.300a13.800 13.800 0 0 1 0-8.600v-6H3.500a23 23 0 0 0 0 20.600z"/><path fill="#EA4335" d="M24 10.200c3.400 0 6.400 1.200 8.800 3.400l6.500-6.500A22.900 22.900 0 0 0 3.500 13.700l7.700 6C13 14.300 18 10.200 24 10.200z"/></svg>Продовжити з Google</button>
      <div class="cl-or">або з поштою</div>` : ""}
      <form data-cf="${reg ? "reg" : "login"}" class="cl-f">${reg ? '<input name="name" placeholder="Як тебе звати" aria-label="Імʼя" maxlength="30" autocomplete="name" required>' : ""}
      <input name="email" type="email" placeholder="Пошта" aria-label="Пошта" autocomplete="email" required><input name="pass" type="password" placeholder="Пароль${reg ? ", від 6 символів" : ""}" aria-label="Пароль" minlength="6" autocomplete="${reg ? "new" : "current"}-password" required>
      <p class="cl-err" role="alert" hidden></p><button class="btn p w">${reg ? "Створити акаунт" : "Увійти"}</button></form>
      <div class="cl-row"><button class="link" data-c="${reg ? "login" : "regform"}">${reg ? "У мене вже є акаунт" : "Створити акаунт"}</button>${reg ? "" : '<button class="link" data-c="forgot">Не памʼятаю пароль</button>'}</div>
      <div class="foot"><button class="btn w" data-tclose>Поки без входу</button></div>`,
    account: () => `${top("c-or", "👤", "Мій акаунт", esc(user.email || ""))}
      <form data-cf="prof" class="cl-f"><input name="name" value="${esc(prof.name)}" maxlength="30" aria-label="Імʼя" required><div class="cl-emo">${EMO.map(e => `<label><input type="radio" name="emo" value="${e}"${e == prof.emo ? " checked" : ""}><span class="e">${e}</span></label>`).join("")}</div>
      <p class="sub">Імʼя і значок бачать друзі, сімʼя та всі, хто читає твої відгуки.</p><button class="btn p w">Зберегти</button></form>
      <button class="tool lkgo" data-look>${ico("c-or", "🍜")}<span><b>Вигляд головного екрана</b><small>Що показувати й у якому порядку</small></span><span class="go">›</span></button>
      <div class="acts"><button class="btn w" data-c="logout">Вийти</button><button class="btn w cl-del" data-c="delacc" data-sure="Точно видалити все?">Видалити акаунт</button></div>${done}`,
    friends: () => `${top("c-pk", "🫶", "Друзі", "")}
      <label class="cl-sw"><span><b>Показувати друзям мої страви</b><small>Що ти готуєш і як оцінюєш, починаючи з моменту ввімкнення. Нотаток і продуктів не видно.</small></span><input type="checkbox" data-cshare${priv.share ? " checked" : ""}></label>
      ${friends.length ? `<ul class="cl-l">${friends.map(f => `<li><button data-c="friend" data-u="${esc(f.uid)}">${ava(f.emo)}<span><b>${esc(f.name)}</b><small>${f.items ? f.items.length ? `остання страва: ${esc(CH.BY[f.items[0].id].n)}` : "ще немає страв" : "не ділиться стравами"}</small></span><span class="go">›</span></button></li>`).join("")}</ul>` : `<p class="sub cl-e">Тут поки нікого. Надішли другу запрошення.</p>`}
      <h3>Додати друга</h3><p class="sub">Хто відкриє посилання, одразу стане твоїм другом. Код діє 30 днів.</p><div id="clCode"><button class="btn p w" data-c="mkfriend"><span class="e">✉️</span>Створити запрошення</button></div>
      <h3>Маєш код від друга?</h3>${codeForm("Додати")}${done}`,
    friend: a => {
      const f = friends.find(x => x.uid == a.u);
      if (!f) return F.friends();
      return `${top("c-pk", f.emo, esc(f.name), f.items ? "" : "Не ділиться своїми стравами.")}
      ${f.items?.length ? `<ul class="cl-l">${f.items.map(x => `<li><button data-c="open" data-id="${x.id}"><span class="cl-th">${CH.img(x.id)}</span><span><b>${esc(CH.BY[x.id].n)}</b><small>${ago(x.ts)}</small></span>${stars(x.r)}</button></li>`).join("")}</ul>` : ""}
      <div class="acts"><button class="btn w" data-c="friends">Назад</button><button class="btn w cl-del" data-c="unfriend" data-u="${esc(f.uid)}" data-sure="Точно?">Видалити з друзів</button></div>${done}`;
    },
    review: a => {
      const m = revs.get(a.id)?.list?.find(x => x.uid == user.uid);
      return `${top("c-vi", "✍️", "Мій відгук", `«${esc(CH.BY[a.id].n)}». Відгук побачать усі, з твоїм імʼям.`)}
      <form data-cf="review" data-id="${esc(a.id)}" class="cl-f"><div class="rate cl-rate">${[1, 2, 3, 4, 5].map(k => `<button type="button" data-c="star" data-n="${k}" class="${k <= revStars ? "on" : ""}" aria-label="${k} з 5">★</button>`).join("")}</div>
      <textarea name="t" rows="4" maxlength="600" placeholder="Що вийшло, що змінити, з чим подати…" aria-label="Текст відгуку">${esc(m?.t || "")}</textarea><p class="cl-err" role="alert" hidden></p><button class="btn p w">Опублікувати</button></form>
      ${m ? `<div class="acts"><button class="btn w cl-del" data-c="delrev" data-id="${esc(a.id)}" data-sure="Точно?">Видалити відгук</button></div>` : ""}<div class="foot"><button class="btn w" data-tclose>Скасувати</button></div>`;
    },
    rmenu: a => `${top("c-vi", "💬", "Відгук", "Приховані відгуки цієї людини ти більше не бачитимеш.")}<div class="acts"><button class="btn w" data-c="hide" data-u="${esc(a.u)}">Приховати людину</button><button class="btn w cl-del" data-c="report" data-id="${esc(a.id)}" data-u="${esc(a.u)}">Поскаржитись</button></div>${done}`,
    invite: a => user
      ? a.inv.k == "h"
        ? `${top("c-te", "🧊", "Запрошення в холодильник", "Він зʼявиться поруч із твоїми холодильниками. Продукти, залишки й покупки в ньому спільні.")}
          <label class="cl-sw"><span><b>Скопіювати туди продукти з «${esc(entry(CH.frCur)?.name || "")}»</b><small>Лише ті, яких там ще немає</small></span><input type="checkbox" id="clAdd"></label><p class="cl-err" role="alert" hidden></p><div class="foot"><button class="btn" data-c="noinv">Ні, дякую</button><button class="btn p w" data-c="yesinv">Приєднатися</button></div>`
        : `${top("c-pk", "🫶", "Запрошення дружити", "Ви бачитимете страви одне одного, якщо хтось із вас це ввімкне.")}<p class="cl-err" role="alert" hidden></p><div class="foot"><button class="btn" data-c="noinv">Ні, дякую</button><button class="btn p w" data-c="yesinv">Додати друга</button></div>`
      : `${top("c-te", "✉️", "Тебе запросили", `Увійди, щоб прийняти запрошення. Якщо книга вже є на екрані «Додому», відкрий її там і введи код:`)}<div class="cl-code"><b>${show(a.code)}</b><button class="btn" data-c="copycode" data-code="${a.code}">Скопіювати</button></div><div class="foot"><button class="btn" data-c="noinv">Не зараз</button><button class="btn p w" data-c="login">Увійти тут</button></div>`,
  };
  const codeForm = l => `<form data-cf="code" class="addf"><input name="code" placeholder="Код запрошення" aria-label="Код запрошення" autocomplete="off" autocapitalize="off" spellcheck="false" required><button class="btn">${l}</button></form><p class="cl-err" role="alert" hidden></p>`;
  function openSheet(k, a, keep) {
    if (["account", "friends", "friend"].includes(k) && (!user || !prof || !priv)) { if (keep) closeSheet(); return }
    const b = CH.$("fBody"), y = b.scrollTop;
    const code = keep && b.querySelector("#clCode .cl-code") ? b.querySelector("#clCode").innerHTML : "";
    sheet = { k, a }; b.innerHTML = F[k](a); CH.$("fSheet").hidden = false;
    if (code && b.querySelector("#clCode")) b.querySelector("#clCode").innerHTML = code;
    b.scrollTop = keep ? y : 0;
  }
  function closeSheet() { sheet = null; CH.$("fSheet").hidden = true }
  // Панель спільна з фільтром і помічниками: якщо її закрили або зайняли, забуваємо свою.
  new MutationObserver(() => { if (CH.$("fSheet").hidden) sheet = null }).observe(CH.$("fSheet"), { attributes: true, attributeFilter: ["hidden"] });

  const SAY = {
    "auth/invalid-credential": "Пошта або пароль не підходять", "auth/wrong-password": "Пошта або пароль не підходять", "auth/user-not-found": "Пошта або пароль не підходять",
    "auth/email-already-in-use": "Акаунт із цією поштою вже є. Увійди", "auth/weak-password": "Пароль має бути від 6 символів", "auth/invalid-email": "Перевір пошту",
    "auth/network-request-failed": "Немає інтернету", "auth/too-many-requests": "Забагато спроб. Зачекай кілька хвилин", "auth/popup-blocked": "Браузер заблокував вікно Google. Увійди з поштою",
    "auth/requires-recent-login": "Для цього вийди й увійди знову", "permission-denied": "Немає доступу. Можливо, код уже не діє", unavailable: "Немає інтернету", "resource-exhausted": "Сьогодні забагато запитів. Спробуй завтра",
  };
  const say = e => e?.say || SAY[e?.code] || "Не вийшло. Спробуй ще раз";
  function fail(e) { console.warn("cloud", e?.code || e); if (["resource-exhausted", "permission-denied"].includes(e?.code) && user) toast(e.code == "permission-denied" ? "Зміну не збережено в акаунті" : say(e)) }
  function err(el, e) {
    if (["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(e?.code)) return;
    if (!e?.say) console.warn("cloud", e?.code || e);
    const p = el?.parentNode?.querySelector(".cl-err") || CH.$("fBody").querySelector(".cl-err");
    if (p) { p.textContent = say(e); p.hidden = false } else toast(say(e));
  }

  // ── запрошення з посилання
  let pend = load("chushanie.inv", null);
  {
    const q = new URLSearchParams(location.search), c = q.get("join") || q.get("friend");
    if (c) { pend = cleanCode(c); store("chushanie.inv", pend); history.replaceState(null, "", location.pathname + location.hash) }
  }
  let asked = "";
  async function askInvite() {
    if (!pend || !authKnown || (user && (!curHome()?.doc || !prof || !priv))) return;
    const st = (user?.uid || "-") + pend;
    if (asked == st) return;
    asked = st;
    if (!user) return openSheet("invite", { code: pend });
    try { openSheet("invite", { inv: await readInvite(pend) }) } catch (e) { toast(say(e)); if (e.say) dropInvite() }
  }
  const dropInvite = () => { pend = null; store("chushanie.inv", null) };
  setInterval(askInvite, 400);

  // ── дії
  let deleting = false;
  const A = {
    async pushon() {
      // Дозвіл питаємо першим: iPhone показує вікно лише одразу після дотику.
      if (await Notification.requestPermission() != "granted") { paint("push"); throw { say: "Без дозволу телефон не зможе нагадувати" } }
      const reg = await swReady(), key = Uint8Array.from(atob(config.push.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await putSub(sub); paint("push");
      reg.showNotification("Сповіщення увімкнено", { body: "Напишу зранку, коли щось почне псуватись.", icon: "icon-192.png", tag: "exp" }).catch(() => {});
    },
    async pushoff() { await pushOff(); paint("push"); toast("Сповіщення вимкнено") },
    pushhide() { store(NK, 1); paint("push"); toast("Увімкнути можна в «Моє»") },
    login: () => openSheet("login"), regform: () => openSheet("login", { reg: 1 }), account: () => openSheet("account"),
    family: () => CH.frEdit(CH.frCur), fridges: () => CH.goFridge(), friends: () => { loadFriends(); openSheet("friends") }, friend: d => openSheet("friend", { u: d.u }),
    rmenu: d => openSheet("rmenu", { id: d.id, u: d.u }),
    async google() { await signInWithPopup(auth, new GoogleAuthProvider()); closeSheet(); toast("Вітаю!") },
    async forgot() {
      const m = CH.$("fBody").querySelector("[name=email]").value.trim();
      if (!m) throw { say: "Напиши пошту вище, і я надішлю лист" };
      await sendPasswordResetEmail(auth, m); toast("Лист для зміни пароля надіслано");
    },
    async logout() {
      flushAll(); pushPrivate();
      const ok = await Promise.race([waitForPendingWrites(db).then(() => 1), new Promise(r => setTimeout(r, 6000))]);
      if (!ok) throw { say: "Ще не все збережено. Увімкни інтернет і спробуй знову" };
      await pushOff();
      await signOut(auth); wipeLocal(); closeSheet(); toast("Вихід виконано. Дані збережено в акаунті");
    },
    async delacc() {
      const u = user;
      if (Date.now() - Date.parse(u.metadata.lastSignInTime) > 24e4) throw { say: "Щоб видалити акаунт, вийди, увійди знову й повтори" };
      deleting = true;
      try {
        for (const r of Object.keys(priv.rev || {})) await deleteDoc(ref("dishes", r, "reviews", u.uid));
        for (const f of friends) await deleteDoc(ref("friends", [f.uid, u.uid].sort().join("_")));
        if (priv.fc) await deleteDoc(ref("invites", priv.fc.c));
        for (const H of [...homes.values()]) {
          H.un?.();
          if (H.doc?.owner == u.uid) await deleteDoc(ref("homes", H.id)); else await updateDoc(ref("homes", H.id), new FieldPath("members", u.uid), deleteField());
        }
        await pushOff(); await deleteDoc(ref("push", u.uid));
        await deleteDoc(ref("feed", u.uid)); await deleteDoc(ref("profiles", u.uid)); await deleteDoc(ref("private", u.uid));
        await deleteUser(u);
      } finally { deleting = false }
      store(SK, null); closeSheet(); toast("Акаунт видалено. Продукти лишились на цьому телефоні");
    },
    async mkhome(d) { await homeCode(d.id); codes.add(d.id); paint() },
    async mkfriend() { const h = codeBox(await friendCode(), "friend"); CH.$("clCode").innerHTML = h },
    async share(d) {
      const url = link(d.k, d.code), text = d.k == "join" ? `Ведімо холодильник разом у «Чушаньє». Код: ${show(d.code)}` : `Додай мене в «Чушаньє». Код: ${show(d.code)}`;
      if (navigator.share) try { return await navigator.share({ text, url }) } catch (e) { if (e.name == "AbortError") return }
      await CH.copy(text + "\n" + url);
    },
    copycode: d => CH.copy(show(d.code)),
    async kick(d) { await updateDoc(ref("homes", d.id), new FieldPath("members", d.u), deleteField(), "inv", null); toast("Доступ закрито") },
    async unfriend(d) { await deleteDoc(ref("friends", [d.u, user.uid].sort().join("_"))); openSheet("friends") },
    open(d) { closeSheet(); CH.open([d.id], d.id) },
    review(d) {
      if (!user) return openSheet("login");
      revStars = revs.get(d.id)?.list?.find(x => x.uid == user.uid)?.r || CH.S.notes[d.id]?.r || 0;
      openSheet("review", { id: d.id });
    },
    star(d) { revStars = +d.n; CH.$("fBody").querySelectorAll("[data-c=star]").forEach(b => b.classList.toggle("on", +b.dataset.n <= revStars)) },
    async delrev(d) { await deleteDoc(ref("dishes", d.id, "reviews", user.uid)); await updateDoc(ref("private", user.uid), new FieldPath("rev", d.id), deleteField()); closeSheet(); loadRev(d.id, true) },
    hide(d) { hidden.add(d.u); store(HK, [...hidden]); closeSheet(); paint("rev"); toast("Відгуки цієї людини приховано") },
    async report(d) {
      await setDoc(ref("reports", d.id + "_" + d.u + "_" + user.uid), { rid: d.id, uid: d.u, by: user.uid, ts: serverTimestamp() }).catch(e => { if (e.code != "permission-denied") throw e });
      A.hide(d); toast("Скаргу надіслано, відгук приховано");
    },
    noinv() { dropInvite(); closeSheet() },
    async yesinv() {
      const inv = sheet.a.inv;
      if (inv.k == "h") { await joinHome(inv, CH.$("clAdd").checked); toast("Холодильник додано") } else { await addFriend(inv); toast("Додано в друзі") }
      dropInvite(); closeSheet();
    },
  };
  document.addEventListener("click", async e => {
    const b = e.target.closest?.("[data-c]");
    if (!b || !A[b.dataset.c]) return;
    if (b.dataset.sure && !b._s) { b._s = 1; const t = b.textContent; b.textContent = b.dataset.sure; setTimeout(() => { b._s = 0; b.textContent = t }, 4000); return }
    const r = A[b.dataset.c](b.dataset);
    if (!r?.then) return;
    b.disabled = true;
    try { await r } catch (x) { err(b.closest("form") || b, x) } finally { b.disabled = false }
  });
  const SUB = {
    async login(f) { await signInWithEmailAndPassword(auth, f.email.value.trim(), f.pass.value); closeSheet(); toast("Вітаю!") },
    async reg(f) { pendingName = f.name.value.trim(); await createUserWithEmailAndPassword(auth, f.email.value.trim(), f.pass.value); closeSheet(); toast("Акаунт створено") },
    async prof(f) {
      const p = { name: f.name.value.trim(), emo: f.emo.value || prof.emo };
      if (!p.name) throw { say: "Напиши імʼя" };
      await setDoc(ref("profiles", user.uid), p);
      for (const id of homes.keys()) updateDoc(ref("homes", id), new FieldPath("members", user.uid, "n"), p.name, new FieldPath("members", user.uid, "e"), p.emo).catch(fail);
      closeSheet(); toast("Збережено");
    },
    async code(f) { const inv = await readInvite(f.code.value); document.activeElement?.blur(); openSheet("invite", { inv }) },
    async review(f) {
      const id = f.dataset.id;
      if (!revStars) throw { say: "Постав оцінку зірками" };
      await setDoc(ref("dishes", id, "reviews", user.uid), { name: prof.name, emo: prof.emo, r: revStars, t: f.t.value.trim(), ts: serverTimestamp() });
      updateDoc(ref("private", user.uid), new FieldPath("rev", id), 1).catch(fail);
      closeSheet(); toast("Відгук опубліковано"); loadRev(id, true);
    },
  };
  document.addEventListener("submit", async e => {
    const f = e.target;
    if (!f.dataset?.cf) return;
    e.preventDefault();
    const b = f.querySelector(".btn");
    b.disabled = true;
    const p = f.parentNode.querySelector(".cl-err"); if (p) p.hidden = true;
    // Поля з назвою name і т не можна читати як властивості форми.
    const els = Object.fromEntries([...f.elements].filter(x => x.name && x.type != "radio").map(x => [x.name, x]));
    els.dataset = f.dataset; els.emo = { value: f.querySelector("[name=emo]:checked")?.value };
    try { await SUB[f.dataset.cf](els) } catch (x) { err(f, x) } finally { b.disabled = false }
  });
  document.addEventListener("change", async e => {
    if (!e.target.matches?.("[data-cshare]")) return;
    const on = e.target.checked;
    try {
      sent.feed = null;
      await updateDoc(ref("private", user.uid), { share: on ? Date.now() : 0 });
      if (!on) await deleteDoc(ref("feed", user.uid)); else pushFeed();
      toast(on ? "Друзі бачитимуть нові страви й оцінки" : "Друзі більше не бачать твоїх страв");
    } catch (x) { e.target.checked = !on; toast(say(x)) }
  });

  const css = document.createElement("style");
  css.textContent = `[data-cs]:empty{display:none}
.cl-push{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:14px;padding:14px;border-radius:var(--r3);background:var(--card);box-shadow:var(--sh)}.cl-push>span:not(.ico){flex:1;min-width:0}.cl-push b{display:block;font-size:15px;font-weight:800}.cl-push small{display:block;font-size:13px;line-height:1.35;color:var(--ink2)}.cl-push .btn{flex:1 0 100%}
.cl-av{flex:none;display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--acc-l);font-size:19px}.cl-av.b{width:46px;height:46px;font-size:27px}
.cl-avs{display:flex;flex:none}.cl-avs .cl-av{box-shadow:0 0 0 2px var(--card)}.cl-avs .cl-av+.cl-av{margin-left:-10px}
.cl-fam,.cl-me>button,.cl-two button,.cl-l li>button{display:flex;align-items:center;gap:12px;width:100%;text-align:left}
.cl-fam{margin-top:14px;padding:10px 14px;border-radius:var(--r3);background:var(--card);box-shadow:var(--sh)}
.cl-fam>span:not(.ico):not(.go):not(.cl-avs),.cl-me button>span:not(.ico):not(.go):not(.cl-av),.cl-l button>span:not(.cl-av):not(.go):not(.cl-th):not(.cl-st){flex:1;min-width:0}
.cl-fam b,.cl-me b,.cl-l b{display:block;font-size:15px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cl-fam small,.cl-me small,.cl-l small,.cl-sw small{display:block;color:var(--mut);font-size:13px;line-height:1.3;overflow:hidden;text-overflow:ellipsis}
.cl-fam .go,.cl-me .go,.cl-l .go{color:var(--mut);font-size:22px;font-weight:800}
.cl-two{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}.cl-two button{gap:9px}
.cl-rev,.cl-l{list-style:none;margin:10px 0 0;padding:0}.cl-rev li{display:flex;gap:10px;padding:10px 0;border-top:1px solid var(--line)}.cl-rev li:first-child{border:0}.cl-rev div{flex:1;min-width:0}.cl-rev b{font-size:14px;margin-right:8px}.cl-rev em{font-style:normal;font-size:11px;padding:2px 7px;border-radius:9px;background:var(--acc-l);color:var(--acc-d)}.cl-rev p{margin:3px 0 0;font-size:14px;line-height:1.4;overflow-wrap:anywhere;white-space:pre-line}
.cl-st{color:#e69a00;font-size:13px;letter-spacing:1px;white-space:nowrap}.cl-st i{font-style:normal;color:#eadfd4}.cl-y{color:#b87900}
.cl-more{width:36px;height:36px;font-size:20px;color:var(--mut);flex:none}
.cl-l{background:var(--card);border-radius:var(--r3);box-shadow:var(--sh);padding:2px 14px;margin-top:14px}.cl-l li{display:flex;align-items:center;gap:12px;min-height:54px;padding:7px 0;border-top:1px solid var(--line)}.cl-l li:first-child{border:0}.cl-l li>b{flex:1;min-width:0}
.cl-th{flex:none;width:52px;height:40px;border-radius:10px;overflow:hidden}.cl-th img{width:100%;height:100%;object-fit:cover}.cl-th .noph{width:100%;height:100%;display:grid;place-items:center;font-size:20px}
.cl-h{display:flex;align-items:center;gap:10px;margin-bottom:6px}.cl-e{margin-top:14px}
.cl-f{display:flex;flex-direction:column;gap:10px;margin-top:12px}.cl-f input:not([type=radio]),.cl-f textarea{width:100%;min-height:48px;border:0;border-radius:var(--r1);background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);padding:0 14px;font:inherit;font-size:16px;color:var(--ink)}.cl-f textarea{padding:12px 14px;resize:vertical}.cl-f .btn{flex:none}
.cl-g{width:100%;margin-top:14px;background:#fff;box-shadow:inset 0 0 0 1.5px var(--line)}.cl-g svg{width:19px;height:19px}
.cl-or{display:flex;align-items:center;gap:10px;margin-top:14px;color:var(--mut);font-size:13px}.cl-or:before,.cl-or:after{content:"";flex:1;height:1px;background:var(--line)}
.cl-row{display:flex;justify-content:space-between;margin-top:12px}.cl-row .link{min-height:40px}
.cl-err{margin:8px 0 0;color:#c2201a;font-size:14px;font-weight:700}.cl-del{color:#c2201a}
.cl-emo{display:flex;flex-wrap:wrap;gap:6px}.cl-emo input{position:absolute;opacity:0}.cl-emo span{display:grid;place-items:center;width:42px;height:42px;border-radius:50%;font-size:23px;background:var(--card)}.cl-emo input:checked+span{box-shadow:0 0 0 3px var(--acc)}.cl-emo input:focus-visible+span{outline:2px solid var(--ink)}
.cl-code{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;padding:10px 10px 10px 18px;border-radius:var(--r3);background:var(--card);box-shadow:var(--sh)}.cl-code b{font-size:20px;letter-spacing:.06em;font-variant-numeric:tabular-nums}
.cl-sw{display:flex;align-items:center;gap:14px;margin-top:14px;padding:14px;border-radius:var(--r3);background:var(--card);box-shadow:var(--sh)}.cl-sw span{flex:1}.cl-sw b{font-size:15px}.cl-sw input{flex:none;appearance:none;-webkit-appearance:none;width:50px;height:30px;border-radius:15px;background:#d9cbbf;position:relative;transition:background .2s}.cl-sw input:after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:transform .2s}.cl-sw input:checked{background:var(--ok)}.cl-sw input:checked:after{transform:translateX(20px)}
.cl-rate{justify-content:center;gap:6px}.cl-rate button{width:46px;height:46px;font-size:36px;line-height:46px}`;
  document.head.appendChild(css);
  if (test) self.CHT = { get home() { return curHome()?.doc }, homes, get friends() { return friends }, reload: () => { friendsAt = 0; return loadFriends() } };
  paint();
}

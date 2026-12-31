// Чиста логіка синхронізації, без Firebase, щоб її можна було перевірити тестами.
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const r2 = x => Math.round(x * 100) / 100;
const byKey = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1));

// Терміни продукту: a куплено, d придатний до, o відкрито (дні РРРР-ММ-ДД), w місце.
const DAY = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, EXF = ["a", "d", "o", "w"];
const dates = v => { const o = {}; for (const f of EXF) if (typeof v?.[f] == "string" && (f == "w" ? /^[rfz]$/ : DAY).test(v[f])) o[f] = v[f]; return o };
// Свій продукт: форма картинки, колір, напис, термін, місце, одиниця, заміна в рецептах. Чуже й зіпсоване відкидаємо.
const OWNX = { i: /^[a-z0-9]{1,20}$/, c: /^[a-z]{1,10}$/, t: /^[^]{1,40}$/, w: /^[rfz]$/, u: /^(г|мл|шт)$/, e: /^(?!my_)[a-z0-9]{1,30}$/ };
const ownX = c => { const o = {}; for (const f in OWNX) if (typeof c?.[f] == "string" && OWNX[f].test(c[f])) o[f] = c[f]; if (Number.isInteger(c?.s) && c.s > 0 && c.s <= 3650) o.s = c.s; return o };
// Стан книги → вигляд у базі. {} у stock означає «є, без кількості».
export function homeOf(S, P) {
  const stock = {}, shop = {}, dl = {}, custom = {};
  for (const c of S.custom || []) custom[c.k] = norm({ ...ownX(c), k: c.k, n: c.n, g: c.g });
  for (const k of P) { const q = S.qty?.[k]; stock[k] = { ...(q && q.n > 0 ? { n: r2(q.n), u: q.u } : {}), ...dates(S.exp?.[k]) } }
  let o = 0;
  for (const s of S.shop || []) { if (!s.o || s.o <= o) s.o = Math.max(o + 1, s.o || Date.now()); o = s.o; shop[s.id] = norm(s) }
  for (const d of S.dl || []) dl[d.id + "_" + d.ts] = norm(d);
  return { stock: byKey(stock), shop: byKey(shop), dl: byKey(dl), custom: byKey(custom), left: S.left ? norm(S.left) : null };
}
// Однаковий порядок полів, щоб порівнювати рядками (Firestore сортує ключі).
function norm(x) {
  if (Array.isArray(x)) return x.map(norm);
  if (x && typeof x == "object") return byKey(Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => [k, norm(v)])));
  return x;
}
// Документ із бази → той самий вигляд. Нуль і менше означає, що продукт закінчився.
// Дані пишуть інші люди, тому все, що потрапить на сторінку, перевіряється.
// Продукти, яких ця версія книги не знає, пропускаємо: у базі вони лишаються для новіших версій.
const UNIT = new Set(["г", "мл", "шт"]);
export const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export function readHome(d, { ing = null, groups = null } = {}) {
  const stock = {}, custom = {}, shop = {}, dl = {};
  for (const [k, c] of Object.entries(d.custom || {}))
    if (/^my_[a-z0-9]{1,20}$/.test(k) && typeof c?.n == "string" && (!groups || own(groups, c.g))) custom[k] = norm({ ...ownX(c), g: c.g, k, n: c.n.slice(0, 60) });
  const known = k => own(custom, k) || !ing || (own(ing, k) && !k.startsWith("my_"));
  for (const [id, s] of Object.entries(d.shop || {})) if (s && typeof s.name == "string") shop[id] = norm({ ...s, id, k: s.k && known(s.k) ? s.k : "" });
  for (const [id, x] of Object.entries(d.dl || {})) if (x && +x.n > 0) dl[id] = norm({ ...x, n: +x.n, ts: +x.ts || 0, nm: typeof x.nm == "string" ? x.nm.slice(0, 60) : undefined });
  for (const [k, v] of Object.entries(d.stock || {})) {
    if (!known(k) || !v) continue;
    if (typeof v.n != "number") stock[k] = dates(v);
    else if (r2(v.n) > 0 && UNIT.has(v.u)) stock[k] = { n: r2(v.n), u: v.u, ...dates(v) };
  }
  return { stock: byKey(stock), shop: byKey(shop), dl: byKey(dl), custom: byKey(custom), left: d.left ? norm(d.left) : null, name: typeof d.name == "string" && d.name.trim() ? d.name.slice(0, 30) : null, ic: typeof d.ic == "string" && d.ic ? d.ic.slice(0, 20) : null };
}
// Список змін: [шлях, значення]; undefined = видалити, {inc} = додати до числа.
export function diffHome(a, b) {
  const out = [];
  for (const k in b.stock) {
    const x = a.stock[k], y = b.stock[k];
    if (x && same(x, y)) continue;
    // Різниця, а не нове число: два телефони можуть віднімати одночасно.
    if (x && (x.n > 0) == (y.n > 0) && x.u == y.u) {
      if (y.n > 0 && x.n !== y.n) out.push([["stock", k, "n"], { inc: r2(y.n - x.n) }]);
      for (const f of EXF) if (x[f] !== y[f]) out.push([["stock", k, f], y[f]]);
    } else out.push([["stock", k], y]);
  }
  for (const k in a.stock) if (!(k in b.stock)) out.push([["stock", k], undefined]);
  for (const m of ["shop", "dl", "custom"]) {
    for (const k in b[m]) if (!same(a[m][k], b[m][k])) out.push([[m, k], b[m][k]]);
    for (const k in a[m]) if (!(k in b[m])) out.push([[m, k], undefined]);
  }
  if (!same(a.left, b.left)) out.push([["left"], b.left]);
  for (const f of ["name", "ic"]) if (b[f] && a[f] !== b[f]) out.push([[f], b[f]]);
  return out;
}
export function mergeMissing(remote, local) {
  const shop = { ...remote.shop }, have = new Set(Object.values(shop).filter(s => !s.done).map(s => s.k || s.name));
  for (const [id, s] of Object.entries(local.shop)) if (!shop[id] && !have.has(s.k || s.name)) shop[id] = s;
  return { stock: byKey({ ...local.stock, ...remote.stock }), shop: byKey(shop), dl: byKey({ ...local.dl, ...remote.dl }), custom: byKey({ ...local.custom, ...remote.custom }), left: remote.left || local.left };
}
// Продукти обʼєднали в новій версії книги: переносимо старі ключі в базі.
export function migrate(d, alias) {
  const out = [];
  for (const [k, v] of Object.entries(d.stock || {})) if (own(alias, k)) {
    if (!own(d.stock, alias[k])) out.push([["stock", alias[k]], v]);
    out.push([["stock", k], undefined]);
  }
  return out;
}
export const cleanFeed = (items, known) => (Array.isArray(items) ? items : []).filter(x => x && known(x.id)).map(x => ({ id: x.id, ts: +x.ts || 0, r: Math.max(0, Math.min(5, x.r | 0)) })).slice(0, 40);
// Для кожної страви лишається новіша нотатка.
export function mergeNotes(local, remote, known) {
  const notes = { ...local };
  let changed = false;
  for (const [id, n] of Object.entries(remote)) {
    if (!known(id)) continue;
    if (!notes[id] || (n.ts || 0) > (notes[id].ts || 0)) { notes[id] = { r: n.r || 0, n: n.n || "", ts: n.ts }; changed = true }
  }
  return { notes, changed };
}
// Для друзів: лише страви й оцінки після ввімкнення, без тексту нотаток.
export function feedItems(S, since, known) {
  const out = [], done = new Set();
  for (const l of S.log) if (l.ts >= since && known(l.id) && !done.has(l.id)) { done.add(l.id); out.push({ id: l.id, ts: l.ts, r: S.notes[l.id]?.r || 0 }) }
  for (const [id, n] of Object.entries(S.notes)) if (n.r && (n.ts || 0) >= since && known(id) && !done.has(id)) out.push({ id, ts: n.ts, r: n.r });
  return out.sort((a, b) => b.ts - a.ts).slice(0, 40);
}
export const cleanCode = x => String(x || "").toLowerCase().replace(/^.*[?&](join|friend)=/, "").replace(/[^a-z0-9]/g, "").slice(0, 10);

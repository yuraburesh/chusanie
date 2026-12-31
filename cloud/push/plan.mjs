// Чиста логіка щоденної розсилки, без мережі: що псується і що сказати.
import vm from "node:vm";
// Рецепти, продукти й терміни беремо з самої книги, тому робот завжди знає те саме, що й додаток.
export function loadBook(html) {
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x => x[1]).find(x => x.includes("const SHELF="));
  if (!code) throw new Error("у книзі немає таблиці термінів");
  const c = vm.createContext({});
  vm.runInContext(code + "\n;this.B={R,ING,OWNS:typeof OWNS=='undefined'?null:OWNS,ownShelf:typeof ownShelf=='undefined'?null:ownShelf,GROUPS:typeof GROUPS=='undefined'?{}:GROUPS,expOf,dishExp,useUp,isDay,dayStr}", c);
  return { ...c.B, BY: Object.fromEntries(c.B.R.map(r => [r.id, r])) };
}
export const todayIn = (tz, now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const short = n => n.replace(/\s*\([^)]*\)/g, "").split(" / ")[0].trim();
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export function dueIn(B, home, hid, today) {
  const out = [];
  for (const [k, v] of Object.entries(home.stock || {})) {
    if (!v || (typeof v.n == "number" && v.n <= 0)) continue;
    const cu = own(home.custom || {}, k) ? home.custom[k] : null, ing = own(B.ING, k) ? B.ING[k] : cu ? [String(cu.n).slice(0, 60), cu.g] : null;
    if (cu && B.OWNS) B.OWNS[k] = B.ownShelf(cu);
    const e = ing && B.expOf(k, ing[1], v, today);
    if (e && e.st != "ok") out.push({ k, key: hid + "|" + k, n: short(ing[0]), ...e });
  }
  for (const [id, d] of Object.entries(home.dl || {})) {
    const r = d && own(B.BY, d.id) ? B.BY[d.id] : null;
    if (!d || !(+d.n > 0) || !(r || typeof d.nm == "string")) continue;
    const e = B.dishExp(d, r, today);
    if (e.st != "ok") out.push({ key: hid + "|" + id, dish: true, n: r ? r.n : d.nm.slice(0, 60), ...e });
  }
  return out.sort((a, b) => a.left - b.left || a.n.localeCompare(b.n, "uk"));
}
const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " і " + a.at(-1);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const when = l => l < 0 ? "термін минув" : l == 0 ? "останній день" : l == 1 ? "до завтра" : `ще ${l} ${l < 5 ? "дні" : "днів"}`;
// homes: [{id, data}], seen: {ключ: дата, про яку вже казали}. null = сьогодні мовчимо.
// Кажемо про нове, ще раз в останній день і один раз, коли термін минув, а не щодня про те саме.
export function message(B, homes, seen, today) {
  const all = homes.flatMap(h => dueIn(B, h.data, h.id, today)).sort((a, b) => a.left - b.left);
  const mark = x => x.d + (x.left < 0 ? "x" : x.left == 0 ? "0" : "");
  const fresh = all.filter(x => x.left >= -2 && (seen || {})[x.key] !== mark(x) && !((seen || {})[x.key] === x.d + "0" && x.left > 0));
  const next = Object.fromEntries(all.map(x => [x.key, mark(x)]));
  if (!fresh.length) return { msg: null, seen: next, n: all.length };
  const soon = all.filter(x => x.left >= 0), gone = fresh.filter(x => x.left < 0), show = soon.length ? soon : gone;
  const title = (soon.length ? "Треба зʼїсти: " : "Термін минув: ") + list(show.slice(0, 3).map(x => x.n.toLowerCase())) + (show.length > 3 ? ` та ще ${show.length - 3}` : "");
  const lines = [];
  if (soon.length) lines.push(cap(soon.slice(0, 3).map(x => `${x.n.toLowerCase()} ${when(x.left)}`).join(", ")) + ".");
  const ks = soon.filter(x => x.k).map(x => x.k);
  if (ks.length) {
    const have = new Set(homes.flatMap(h => Object.keys(h.data.stock || {})));
    const food = B.R.filter(r => !/Соус|Кола|Компоти|Смузі|Кава|коктейлі/.test(r.b));
    const ideas = B.useUp(ks, food, have, Object.fromEntries(ks.map((k, i) => [k, i]))).slice(0, 3).map(o => o.r.n);
    if (ideas.length) lines.push("Приготуй: " + ideas.join(", ") + ".");
  }
  if (soon.length && gone.length) lines.push("Термін минув: " + gone.slice(0, 3).map(x => x.n.toLowerCase()).join(", ") + ".");
  return { msg: { title, body: lines.join("\n"), n: all.length }, seen: next, n: all.length };
}
// Адресу пристрою записує сам користувач, тому надсилаємо лише на справжні служби сповіщень.
export function goodSub(s) {
  try {
    const u = new URL(s.e);
    return u.protocol == "https:" && !u.port && /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname) && typeof s.p == "string" && typeof s.a == "string";
  } catch (e) { return false }
}

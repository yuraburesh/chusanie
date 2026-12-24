// Щоденна розсилка «скоро зіпсується». Запускає .github/workflows/expiry-push.yml.
// Журнал GitHub публічний, тому сюди пишуться лише кількості: ні імен, ні продуктів, ні адрес.
import { readFileSync } from "node:fs";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, collection, getDocs, doc, updateDoc, deleteField, FieldPath } from "firebase/firestore";
import webpush from "web-push";
import config from "../firebase-config.js";
import { loadBook, message, goodSub, todayIn } from "./plan.mjs";

// Один секрет репозиторію PUSH_ROBOT: {"email","pass","priv"}: вхід робота й закритий ключ сповіщень.
const { PUSH_ROBOT, EMULATOR } = process.env;
let K = null;
try { K = JSON.parse(PUSH_ROBOT) } catch (e) {}
if (!PUSH_ROBOT) { console.log("Секрет PUSH_ROBOT ще не доданий, розсилку пропущено"); process.exit(0) }
if (!K?.email || !K.pass || !K.priv) { console.log("Секрет PUSH_ROBOT вставлено неправильно, розсилку пропущено"); process.exit(0) }
const send = globalThis.PUSH_SEND || ((s, body, o) => webpush.sendNotification(s, body, o));
webpush.setVapidDetails("https://yuraburesh.github.io/chusanie/", config.push, K.priv);
const app = initializeApp(EMULATOR ? { apiKey: "x", projectId: EMULATOR } : config), auth = getAuth(app), db = getFirestore(app);
if (EMULATOR) { connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); connectFirestoreEmulator(db, "127.0.0.1", 8080) }
const B = loadBook(readFileSync(new URL("../../index.html", import.meta.url), "utf8"));
const today = todayIn("Europe/Warsaw"), count = { людей: 0, надіслано: 0, мовчимо: 0, застарілих: 0, помилок: 0 };
try {
  await signInWithEmailAndPassword(auth, K.email, K.pass);
  const [people, homes] = await Promise.all([getDocs(collection(db, "push")), getDocs(collection(db, "homes"))]);
  for (const p of people.docs) {
    const { subs = {}, sent, seen } = p.data();
    // Другий запуск за день потрібен лише тоді, коли перший не відбувся.
    if (sent == today || !Object.keys(subs).length) continue;
    count.людей++;
    try {
      const m = message(B, homes.docs.filter(h => h.data().members?.[p.id]).map(h => ({ id: h.id, data: h.data() })), seen, today);
      const dead = [];
      let ok = !m.msg;
      if (m.msg) for (const [id, s] of Object.entries(subs).slice(0, 10)) {
        if (!goodSub(s)) { dead.push(id); continue }
        try { await send({ endpoint: s.e, keys: { p256dh: s.p, auth: s.a } }, JSON.stringify(m.msg), { TTL: 43200, urgency: "normal", timeout: 15000 }); ok = true; count.надіслано++ }
        catch (e) { if (e.statusCode == 404 || e.statusCode == 410) { dead.push(id); count.застарілих++ } else { count.помилок++; console.log("помилка доставки, код", e.statusCode || "мережа") } }
      } else count.мовчимо++;
      const up = dead.flatMap(id => [new FieldPath("subs", id), deleteField()]);
      if (ok) up.push("sent", today, "seen", m.seen);
      if (up.length) await updateDoc(doc(db, "push", p.id), ...up);
    } catch (e) { count.помилок++; console.log("помилка для однієї людини:", e.code || e.name) }
  }
} catch (e) { console.log("робот не зміг прочитати базу:", e.code || e.name); process.exitCode = 1 }
console.log(count);
if (count.помилок) process.exitCode = 1;
process.exit();

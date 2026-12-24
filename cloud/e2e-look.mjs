// Вигляд головної на двох телефонах. SITE=<тека сайту> PORT=5072 firebase emulators:exec --project demo-chush "node e2e-look.mjs"
import {createRequire} from "module";import http from "http";import fs from "fs";import path from "path";import assert from "assert";
const {chromium}=createRequire("/")("playwright");
const root=process.env.SITE,port=+process.env.PORT,M={html:"text/html",js:"text/javascript",json:"application/json",webp:"image/webp",png:"image/png"};
http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split("?")[0]).replace(/\/$/,"/index.html"));fs.readFile(f,(e,d)=>{r.writeHead(e?404:200,{"content-type":M[f.split(".").pop()]||"text/plain"});r.end(e?"":d)})}).listen(port);
const b=await chromium.launch(),errs=[],ok=s=>console.log("·",s),mail="l"+Date.now()+"@example.com";
const dev=async n=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:"block",locale:"uk-UA"});await c.addInitScript(()=>{self.CHUSH_TEST={apiKey:"x",authDomain:"localhost",projectId:"demo-chush",appId:"1:1:web:1"}});await c.route(/^https:/,r=>r.abort());const p=await c.newPage();p.on("pageerror",e=>errs.push(n+": "+e.message));p.on("console",m=>{if(m.text().startsWith("cloud"))errs.push(n+" "+m.text())});p.setDefaultTimeout(12000);await p.goto(`http://localhost:${port}/?test`);return p};
const login=async(p,reg)=>{await p.click("#tabbar [data-v=mine]");await p.click("[data-cs=acc] [data-c=login]");if(reg){await p.click("[data-c=regform]");await p.fill("[data-cf=reg] [name=name]","Юра")}const f=reg?"reg":"login";await p.fill(`[data-cf=${f}] [name=email]`,mail);await p.fill(`[data-cf=${f}] [name=pass]`,"test-pass-1");await p.click(`[data-cf=${f}] .btn`);await p.waitForSelector(".cl-me")};
const sw=(p,k)=>p.click(`#v-look [data-lk="${k}"] [data-lsw]`),hid=(p,l,k,v=true)=>p.waitForFunction(([l,k,v])=>!!CH.S.hl?.[l]?.h.includes(k)==v,[l,k,v],{timeout:15000});
try{
const A=await dev("A");await login(A,true);await A.click("[data-c=account]");await A.locator("#fBody [data-look]").scrollIntoViewIfNeeded();if(process.env.OUT)await A.screenshot({path:process.env.OUT+"/account.png"});await A.click("#fBody [data-look]");assert.ok(await A.locator("#fSheet").isHidden());
await sw(A,"trend");await A.focus('#v-look [data-lk="ct"] .dh');await A.keyboard.press("ArrowUp");await A.waitForTimeout(1800);
const B=await dev("B");await login(B,false);await hid(B,"root","trend");await B.click("#tabbar [data-v=home]");
const h=p=>p.$$eval("#v-home h2",x=>x.map(y=>y.textContent));await A.click("#tabbar [data-v=home]");assert.deepEqual(await h(B),await h(A));ok("другий телефон отримав той самий вигляд");
await A.context().setOffline(true);await B.context().setOffline(true);await A.click("#v-home [data-look]");await sw(A,"oc");await B.click("#v-home [data-look]");await B.click('[data-lin="cat"]');await sw(B,"Суп");await A.waitForTimeout(1200);
await A.context().setOffline(false);await B.context().setOffline(false);for(const p of [A,B]){await hid(p,"root","oc");await hid(p,"cat","Суп")}ok("офлайн-зміни різних списків зійшлися");
await A.click("[data-lreset]");await hid(B,"root","trend",false);await hid(B,"cat","Суп",false);ok("скидання дійшло до другого");
await sw(A,"quick");await hid(B,"root","quick");await A.click("#tabbar [data-v=mine]");await A.click("[data-c=account]");await A.click("[data-c=logout]");await A.waitForSelector("[data-cs=acc] [data-c=login]");assert.equal(await A.evaluate(()=>CH.S.hl),null);await login(A,false);await hid(A,"root","quick");ok("вихід очищає, вхід повертає");
}catch(e){console.log("✗",e.stack.slice(0,800));process.exitCode=1}
console.log("помилки:",errs);await b.close();process.exit();

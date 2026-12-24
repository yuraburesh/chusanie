// Сімʼя й калорії на двох телефонах. Запуск з cloud/: SITE=<тека сайту> PORT=5073 firebase emulators:exec "node ../cal-next/e2e-cal.mjs"
// CHUSH_TEST обовʼязковий: без нього сторінка на localhost працює зі справжньою базою.
import {createRequire} from "module";import http from "http";import fs from "fs";import path from "path";import assert from "assert";
const {chromium}=createRequire("/")("playwright");
const root=process.env.SITE,port=+process.env.PORT,M={html:"text/html",js:"text/javascript",json:"application/json",webp:"image/webp",png:"image/png"};
http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split("?")[0]).replace(/\/$/,"/index.html"));fs.readFile(f,(e,d)=>{r.writeHead(e?404:200,{"content-type":M[f.split(".").pop()]||"text/plain"});r.end(e?"":d)})}).listen(port);
const b=await chromium.launch(),errs=[];const ok=s=>console.log("·",s);const mail="c"+Date.now()+"@example.com";
const dev=async n=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:"block",locale:"uk-UA"});await c.addInitScript(()=>{self.CHUSH_TEST={apiKey:"x",authDomain:"localhost",projectId:"demo-chush",appId:"1:1:web:1"}});await c.route(/^https:/,r=>r.abort());const p=await c.newPage();p.on("pageerror",e=>errs.push(n+": "+e.message));p.on("console",m=>{if(m.text().startsWith("cloud"))errs.push(n+" "+m.text())});p.setDefaultTimeout(12000);await p.goto(`http://localhost:${port}/?test`);return p};
const wait=(p,f,a)=>p.waitForFunction(f,a,{timeout:15000});
const login=async(p,reg)=>{await p.click("#tabbar [data-v=mine]");await p.click("[data-cs=acc] [data-c=login]");if(reg){await p.click("[data-c=regform]");await p.fill("[data-cf=reg] [name=name]","Юра")}const f=reg?"reg":"login";await p.fill(`[data-cf=${f}] [name=email]`,mail);await p.fill(`[data-cf=${f}] [name=pass]`,"test-pass-1");await p.click(`[data-cf=${f}] .btn`);await p.waitForSelector(".cl-me")};
const doc=async(c,re)=>{const r=await fetch(`http://localhost:8080/v1/projects/demo-chush/databases/(default)/documents/${c}`,{headers:{Authorization:"Bearer owner"}});return JSON.stringify((await r.json()).documents?.filter(d=>re.test(JSON.stringify(d)))||[])};
try{
const A=await dev("A");
// профіль зʼявляється ще до входу
await A.click("#tabbar [data-v=mine]");await A.click("[data-calon]");await A.fill("[data-cn2=n]","Тестик");await A.click("[data-cv=m]");await A.fill("[data-cn2=y]","30");await A.fill("[data-cn2=h]","181");await A.fill("[data-cn2=w]","83");await A.click("#cOk");await A.waitForSelector("[data-calon]:checked");
await login(A,true);await A.waitForTimeout(2500);const B=await dev("B");await login(B,false);await B.waitForSelector("[data-calon]:checked");await wait(B,()=>/Тестик/.test(document.querySelector(".calm").innerText));ok("профіль і вимикач на другому телефоні");
await A.click("#tabbar [data-v=home]");await B.click("#tabbar [data-v=home]");
const eat=async(p,n,k)=>{await p.click("[data-caladd]");await p.fill("#eN",n);await p.fill("#eK",String(k));await p.click("#eOk")};
await Promise.all([eat(A,"Каша",300),eat(B,"Кава",100)]);for(const p of[A,B])await wait(p,()=>/Зʼїдено 400 з/.test(document.querySelector(".calb").innerText));ok("одночасні записи складаються");
await B.click(".calb [data-calx]");await wait(A,()=>document.querySelectorAll(".call li").length==1);ok("видалення видно на обох");
await A.waitForTimeout(1500);assert.match(await doc("private",/Тестик/),/"w":\{"integerValue":"83"/);assert.equal(await doc("homes",/Тестик|"fm"/),"[]");assert.equal(await doc("profiles",/Тестик|"fm"/),"[]");ok("вага лише в особистому документі");
await A.click(".calb [data-calfam]");await A.click('[data-caled="me"]');await A.click("#cDel");await wait(B,()=>!document.querySelector(".calb"));await A.waitForTimeout(6500);
const d=await doc("private",/"fm"/);assert.ok(!/Тестик|"w":\{"integerValue":"83"|Каша|Кава/.test(d));ok("після видалення в базі нічого не лишилось");
}catch(e){console.log("✗",e.stack.slice(0,900));process.exitCode=1}
console.log("помилки:",errs);await b.close();process.exit();

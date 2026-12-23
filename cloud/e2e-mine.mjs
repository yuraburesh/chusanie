// Синхронізація лайків, топу й історії між двома телефонами. Запуск: SITE=<тека сайту> PORT=5071 firebase emulators:exec "node e2e-mine.mjs"
// CHUSH_TEST обовʼязковий: без нього сторінка на localhost працює зі справжньою базою.
import {createRequire} from "module";import http from "http";import fs from "fs";import path from "path";import assert from "assert";
const {chromium}=createRequire("/")("playwright");
const root=process.env.SITE,port=+process.env.PORT,M={html:"text/html",js:"text/javascript",json:"application/json",webp:"image/webp",png:"image/png"};
http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split("?")[0]).replace(/\/$/,"/index.html"));fs.readFile(f,(e,d)=>{r.writeHead(e?404:200,{"content-type":M[f.split(".").pop()]||"text/plain"});r.end(e?"":d)})}).listen(port);
const b=await chromium.launch(),errs=[];const ok=s=>console.log("·",s);const mail="m"+Date.now()+"@example.com";
const dev=async n=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:"block",locale:"uk-UA"});await c.addInitScript(()=>{self.CHUSH_TEST={apiKey:"x",authDomain:"localhost",projectId:"demo-chush",appId:"1:1:web:1"}});await c.route(/^https:/,r=>r.abort());const p=await c.newPage();p.on("pageerror",e=>errs.push(n+": "+e.message));p.on("console",m=>{if(m.text().startsWith("cloud"))errs.push(n+" "+m.text())});p.setDefaultTimeout(12000);await p.goto(`http://localhost:${port}/?test`);return p};
const st=(p,f,a)=>p.evaluate(f,a),wait=(p,f,a)=>p.waitForFunction(f,a,{timeout:15000});const tap=(p,f,id)=>st(p,([f,id])=>{const x=document.createElement("button");x.dataset.mk=f+":"+id;document.body.append(x);x.click();x.remove()},[f,id]);
const mk=(id,f)=>[id,f];const on=([id,f])=>(CH.S.mk?.[id]?.[f]||0)>0,off=([id,f])=>(CH.S.mk?.[id]?.[f]||0)<=0;
const login=async(p,reg)=>{await p.click("#tabbar [data-v=mine]");await p.click("[data-cs=acc] [data-c=login]");if(reg){await p.click("[data-c=regform]");await p.fill("[data-cf=reg] [name=name]","Юра")}const f=reg?"reg":"login";await p.fill(`[data-cf=${f}] [name=email]`,mail);await p.fill(`[data-cf=${f}] [name=pass]`,"test-pass-1");await p.click(`[data-cf=${f}] .btn`);await p.waitForSelector(".cl-me")};
try{
const A=await dev("A");await tap(A,"f","caesar");await tap(A,"t","burger");await tap(A,"t","shawarma");await st(A,()=>{CH.S.log.unshift({id:"syrnyky",ts:1700000000000});CH.local()});
await login(A,true);await A.waitForTimeout(2500);
const B=await dev("B");await tap(B,"w","tiramisu");await login(B,false);await wait(B,on,mk("caesar","f"));await wait(B,()=>CH.S.log.some(l=>l.id=="syrnyky"));await wait(A,on,mk("tiramisu","w"));ok("без входу → після входу все на обох телефонах");
await tap(A,"f","caesar");await wait(B,off,mk("caesar","f"));ok("знятий лайк знімається всюди");
await A.context().setOffline(true);await B.context().setOffline(true);await tap(A,"f","carbonara");await tap(B,"w","carbonara");await st(A,()=>{CH.S.log=[{id:"caesar",ts:1750000000000},...CH.S.log];CH.local()});await st(B,()=>{CH.S.log=[{id:"burger",ts:1760000000000},...CH.S.log];CH.local()});await B.waitForTimeout(1200);
await A.context().setOffline(false);await B.context().setOffline(false);
for(const p of [A,B]){await wait(p,([a,c])=>CH.S.mk.carbonara?.f>0&&CH.S.mk.carbonara?.w>0,[1,1]);await wait(p,()=>CH.S.log.length==3)}ok("офлайн-зміни однієї страви на двох телефонах зійшлися");
await st(A,()=>{CH.S.log=CH.S.log.filter(l=>l.id!="burger");CH.S.logx=["burger_1760000000000"];CH.local()});await wait(B,()=>!CH.S.log.some(l=>l.id=="burger"));await A.waitForTimeout(1500);assert.ok(await st(A,()=>!CH.S.log.some(l=>l.id=="burger")));ok("видалений запис не повертається");
await A.click("#tabbar [data-v=mine]");await A.click("[data-hcv]");await wait(B,()=>CH.S.hc?.v==1);await wait(B,()=>document.querySelector("[data-hcv]")&&!document.querySelector("[data-hcv]").checked);ok("повзунок однаковий на обох");
const top=await st(A,()=>Object.entries(CH.S.mk).filter(([,m])=>m.t>0).sort((a,b)=>a[1].p-b[1].p).map(x=>x[0]));assert.deepEqual(await st(B,()=>Object.entries(CH.S.mk).filter(([,m])=>m.t>0).sort((a,b)=>a[1].p-b[1].p).map(x=>x[0])),top);assert.deepEqual(top,["burger","shawarma"]);
await A.reload();await wait(A,()=>self.CHT);await A.waitForTimeout(2500);assert.ok(await st(A,()=>CH.S.log.length==2&&CH.S.mk.carbonara.f>0));
const n=await st(A,async()=>{let k=0;const o=CH.local;const s=JSON.stringify(CH.S.mk);await new Promise(r=>setTimeout(r,1500));return s==JSON.stringify(CH.S.mk)});assert.ok(n);ok("перезавантаження нічого не змінює");
await A.click("#tabbar [data-v=mine]");await A.click("[data-c=account]");await A.click("[data-c=logout]");await A.waitForSelector("[data-cs=acc] [data-c=login]");assert.deepEqual(await st(A,()=>[CH.S.mk,CH.S.log,CH.S.hc]),[{},[],null]);await login(A,false);await wait(A,on,mk("carbonara","w"));ok("вихід очищає телефон, вхід повертає");
}catch(e){console.log("✗",e.stack.slice(0,700));process.exitCode=1}
console.log("помилки:",errs);await b.close();process.exit();

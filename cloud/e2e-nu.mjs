// Вимикач калорій однаковий на двох телефонах. Запуск з cloud/: SITE=<тека сайту> PORT=5072 firebase emulators:exec "node ../nutrition/e2e-nu.mjs"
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
const A=await dev("A");await login(A,true);await A.waitForTimeout(2500);const B=await dev("B");await login(B,false);await B.waitForSelector("[data-nuv]:checked");
await A.click("[data-nuv]");await wait(B,()=>CH.S.nu?.v===0&&!document.querySelector("[data-nuv]").checked);ok("вимкнено на обох");
await B.click("[data-nuv]");await wait(A,()=>CH.S.nu?.v===1&&document.querySelector("[data-nuv]").checked);ok("увімкнено на обох");
}catch(e){console.log("✗",e.stack.slice(0,700));process.exitCode=1}
console.log("помилки:",errs);await b.close();process.exit();

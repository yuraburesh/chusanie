// Ціль і меню однакові на двох телефонах. З теки cloud/: SITE=<тека сайту> PORT=5074 firebase emulators:exec --project demo-chush "node ../ration-next/e2e-ration.mjs"
import {createRequire} from "module";import http from "http";import fs from "fs";import path from "path";import assert from "assert";
const {chromium}=createRequire("/")("playwright");
const root=process.env.SITE,port=+process.env.PORT,M={html:"text/html",js:"text/javascript",json:"application/json",webp:"image/webp",png:"image/png"};
http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split("?")[0]).replace(/\/$/,"/index.html"));fs.readFile(f,(e,d)=>{r.writeHead(e?404:200,{"content-type":M[f.split(".").pop()]||"text/plain"});r.end(e?"":d)})}).listen(port);
const b=await chromium.launch(),errs=[],ok=s=>console.log("·",s),mail="m"+Date.now()+"@example.com";
const dev=async n=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:"block",locale:"uk-UA"});await c.addInitScript(()=>{self.CHUSH_TEST={apiKey:"x",authDomain:"localhost",projectId:"demo-chush",appId:"1:1:web:1"}});await c.route(/^https:/,r=>r.abort());const p=await c.newPage();p.on("pageerror",e=>errs.push(n+": "+e.message));p.on("console",m=>{if(m.text().startsWith("cloud"))errs.push(n+" "+m.text())});p.setDefaultTimeout(12000);await p.goto(`http://localhost:${port}/?test`);return p};
const login=async(p,reg)=>{await p.click("#tabbar [data-v=mine]");await p.click("[data-cs=acc] [data-c=login]");if(reg){await p.click("[data-c=regform]");await p.fill("[data-cf=reg] [name=name]","Юра")}const f=reg?"reg":"login";await p.fill(`[data-cf=${f}] [name=email]`,mail);await p.fill(`[data-cf=${f}] [name=pass]`,"test-pass-1");await p.click(`[data-cf=${f}] .btn`);await p.waitForSelector(".cl-me")};
const plan=p=>p.evaluate(()=>JSON.stringify(CH.S.rp?.me?.p||null)),same=(p,x)=>p.waitForFunction(x=>JSON.stringify(CH.S.rp?.me?.p||null)==x,x,{timeout:15000});
try{
const A=await dev("A");await login(A,true);await A.waitForTimeout(2000);const B=await dev("B");await login(B,false);
await A.click("#v-mine [data-rp]");await A.click("[data-rpprof]");await A.click("[data-cg=sx] [data-cv=m]");await A.fill("[data-cn2=y]","30");await A.fill("[data-cn2=h]","180");await A.fill("[data-cn2=w]","90");await A.click("#cOk");
await A.click("#v-ration .hero0 [data-rpset]");await A.fill("#rpW","82");await A.click('[data-rpmo="183"]');await A.click("[data-rpok]");await A.waitForSelector(".rpl .mrow");
const x=await plan(A);assert.ok(x.length>200);await same(B,x);ok("меню зʼявилося на другому телефоні");
await B.click("#v-mine [data-rp]");await B.waitForSelector(".rpl .mrow");await B.click('[data-rpx="0:1"]');await B.click(".rpa .mr >> nth=0");const y=await plan(B);assert.notEqual(x,y);await same(A,y);ok("заміна страви видно на першому");
await A.reload();await A.waitForSelector("#v-home [data-rpo]");await A.waitForTimeout(2500);assert.equal(await plan(A),y);ok("після перезапуску те саме");
}catch(e){console.log("✗",e.stack.slice(0,700));process.exitCode=1}
console.log("помилки:",errs);await b.close();process.exit();

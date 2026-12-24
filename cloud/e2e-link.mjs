// Запуск у теці cloud: SITE=<тека сайту> firebase emulators:exec --project demo-chush "node e2e-link.mjs". CHUSH_TEST обовʼязковий.
import {createRequire} from "module";import http from "http";import fs from "fs";import path from "path";import assert from "assert";
const {chromium}=createRequire("/")("playwright");const root=process.env.SITE,port=5084;
const M={html:"text/html",js:"text/javascript",json:"application/json",webp:"image/webp",png:"image/png"};
http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split("?")[0]).replace(/\/$/,"/index.html"));fs.readFile(f,(e,d)=>{r.writeHead(e?404:200,{"content-type":M[f.split(".").pop()]||"text/plain"});r.end(e?"":d)})}).listen(port);
const b=await chromium.launch(),errs=[],ok=s=>console.log("·",s),mail="k"+Date.now()+"@example.com";
const dev=async n=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:"block",locale:"uk-UA"});await c.addInitScript(()=>{self.CHUSH_TEST={apiKey:"x",authDomain:"localhost",projectId:"demo-chush",appId:"1:1:web:1"}});await c.route(/^https:/,r=>r.abort());const p=await c.newPage();p.on("pageerror",e=>errs.push(n+": "+e.message));p.on("console",m=>{if(m.text().startsWith("cloud"))errs.push(n+" "+m.text())});p.setDefaultTimeout(12000);await p.goto(`http://localhost:${port}/?test`);return p};
const U="http://localhost:8080/v1/projects/demo-chush/databases/(default)/documents/dishes/",docs=async(c="ask-link")=>{const r=await fetch(U+c+"/reviews");assert.equal(r.status,200);return(await r.json()).documents||[]},pub=async c=>(await docs(c)).map(d=>d.fields.t.stringValue);
const until=async f=>{for(let i=0;i<50;i++){if(await f())return;await new Promise(r=>setTimeout(r,300))}throw Error("не дочекались: "+f+" "+JSON.stringify(await pub()))};
const add=async(p,u)=>{if(!await p.locator("#lnU").isVisible())await p.click("#v-home [data-link]");await p.fill("#lnU",u);await p.click("#lnOk")};
const fill=async(p,f)=>{await p.fill(`[data-cf=${f}] [name=email]`,mail);await p.fill(`[data-cf=${f}] [name=pass]`,"test-pass-1");await p.click(`[data-cf=${f}] .btn`)};
const a="https://youtu.be/AAAAAAAAAAA",c="https://vm.tiktok.com/ZNabc12";
try{
 const A=await dev("A");await add(A,a);await A.click("#lnL [data-c=login]");await A.click("[data-c=regform]");await A.fill("[data-cf=reg] [name=name]","Юра");await fill(A,"reg");
 await until(async()=>(await pub())[0]==a);const f=(await docs())[0].fields;assert.ok(!JSON.stringify(f).includes("Юра"));ok("посилання без входу надсилається після входу, без імені");
 const B=await dev("B");await add(B,c);await B.click("#lnL [data-c=login]");await fill(B,"login");
 await until(async()=>{const l=await pub();return l.length==1&&l[0]==a+"\n"+c});for(const p of[A,B])await p.waitForFunction(()=>CH.lnkOpen().length==2);ok("два телефони мають однакові посилання");
 const t0=(await docs())[0].updateTime;await A.waitForTimeout(3000);assert.equal((await docs())[0].updateTime,t0);ok("зайвих записів немає");
 await A.evaluate(()=>goHome());await A.click("#v-home [data-link]");await A.click('#lnL li:has-text("TikTok") [data-lnkx]');await until(async()=>(await pub())[0]==a);await B.waitForFunction(()=>CH.lnkOpen().length==1);ok("прибране зникає всюди");
 await A.click("#lnNo");await A.click("#tabbar [data-v=pantry]");await A.click("[data-ask]");await A.fill("#cName","сирні палички");await A.click("#cOk");await until(async()=>(await pub("ask-product"))[0]=="сирні палички");assert.deepEqual(await pub(),[a]);ok("запити на продукти працюють окремо");
 await B.click("#tabbar [data-v=mine]");await B.click("[data-c=account]");await B.click("[data-c=logout]");await B.waitForSelector("[data-cs=acc] [data-c=login]");assert.deepEqual(await B.evaluate(()=>CH.S.lnk),{});assert.equal((await pub()).length,1);ok("вихід очищає телефон, посилання лишається");
 await A.click("#tabbar [data-v=home]");await A.click("#v-home [data-link]");await A.click("#lnL [data-lnkx]");await until(async()=>(await pub()).length==0);ok("без посилань документ видаляється");
}catch(e){console.log("✗",e.stack.slice(0,900));process.exitCode=1}
console.log("помилки:",errs);await b.close();process.exit();

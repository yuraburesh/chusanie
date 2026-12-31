// УВАГА: без CHUSH_TEST сторінка на localhost ходить у СПРАВЖНЮ базу. Тут емулятор обовʼязковий, а https заблоковано.
// node e2e-own.mjs <тека сайту>; поруч емулятор: firebase emulators:start --project chushanie --only auth,firestore (тека cloud)
import {createRequire} from "module";import http from "http";import fs from "fs";import path from "path";import assert from "assert";
const {chromium}=createRequire("/")("playwright"),root=process.argv[2],M={html:"text/html",js:"text/javascript",json:"application/json",webp:"image/webp",png:"image/png"};
const srv=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split("?")[0]).replace(/\/$/,"/index.html"));fs.readFile(f,(e,d)=>{r.writeHead(e?404:200,{"content-type":M[f.split(".").pop()]||"text/plain"});r.end(e?"":d)})}).listen(5056);
await fetch("http://127.0.0.1:8080/").catch(()=>{console.log("емулятор не запущено");process.exit(1)});
const b=await chromium.launch(),errs=[],mail="own"+Date.now()+"@example.com";
const dev=async n=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:"block"}),p=await c.newPage();await c.addInitScript(()=>{self.CHUSH_TEST={apiKey:"x",projectId:"demo-chush",authDomain:"localhost"}});await c.route(/^https:/,r=>r.abort());p.on("pageerror",e=>errs.push(n+": "+e.message));p.setDefaultTimeout(9000);await p.goto("http://localhost:5056/?test");await p.click("#tabbar [data-v=mine]");await p.click("[data-cs=acc] [data-c=login]");return p};
try{const A=await dev("A");await A.click("[data-c=regform]");await A.fill("[data-cf=reg] [name=name]","Тест");await A.fill("[data-cf=reg] [name=email]",mail);await A.fill("[data-cf=reg] [name=pass]","test-pass-1");await A.click("[data-cf=reg] .btn");await A.waitForSelector(".cl-me");
await A.click("#tabbar [data-v=pantry]");await A.click("[data-own-add]");await A.fill("#ownN","Молоко кокосове");await A.click('[data-own-c=green]');await A.click('[data-own-d="14"]');await A.click("#ownOk");await A.waitForTimeout(1500);
const B=await dev("B");await B.fill("[name=email]",mail);await B.fill("[name=pass]","test-pass-1");await B.click("[data-cf] .btn");await B.waitForSelector(".cl-me");await B.click("#tabbar [data-v=pantry]");
await B.waitForFunction(()=>CH.S.custom[0]?.i=="carton"&&document.querySelector("img[data-own]")?.src.startsWith("blob:"));const c=await B.evaluate(()=>CH.S.custom[0]);console.log(JSON.stringify(c));assert.equal(c.c,"green");assert.equal(c.s,14);
await B.click(`.fi[data-fq="${c.k}"]`);await B.click("#qEd");await B.fill("#ownN","Молоко мигдальне");await B.click("[data-own-c=black]");await B.click("#ownOk");
await A.waitForFunction(()=>CH.S.custom[0].n=="Молоко мигдальне"&&CH.S.custom[0].c=="black");await A.waitForTimeout(400);assert.equal(await A.locator(`.fi[data-fq="${c.k}"] .fn`).textContent(),"Молоко мигдальне");
console.log("OK")}catch(e){console.log("✗",e.stack.slice(0,700))}console.log("помилки:",errs);await b.close();srv.close();process.exit()

// Статистика на двох телефонах. З теки cloud/: SITE=<тека сайту> PORT=5074 firebase emulators:exec "node e2e-stat.mjs"
// CHUSH_TEST обовʼязковий: без нього сторінка на localhost працює зі справжньою базою.
import {createRequire} from "module";import http from "http";import fs from "fs";import path from "path";import assert from "assert";
const {chromium}=createRequire("/")("playwright");
const root=process.env.SITE,port=+process.env.PORT,M={html:"text/html",js:"text/javascript",json:"application/json",webp:"image/webp",png:"image/png"};
http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split("?")[0]).replace(/\/$/,"/index.html"));fs.readFile(f,(e,d)=>{r.writeHead(e?404:200,{"content-type":M[f.split(".").pop()]||"text/plain"});r.end(e?"":/index\.html$/.test(f)?String(d).replace("// ── міст до хмари",()=>"self.EV=x=>eval(x);\n// ── міст до хмари"):d)})}).listen(port);
const b=await chromium.launch(),errs=[];const ok=s=>console.log("·",s);const mail="s"+Date.now()+"@example.com";
const dev=async n=>{const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:"block",locale:"uk-UA"});await c.addInitScript(()=>{self.CHUSH_TEST={apiKey:"x",authDomain:"localhost",projectId:"demo-chush",appId:"1:1:web:1"}});await c.route(/^https:/,r=>r.abort());const p=await c.newPage();p.on("pageerror",e=>errs.push(n+": "+e.message));p.on("console",m=>{if(m.text().startsWith("cloud"))errs.push(n+" "+m.text())});p.setDefaultTimeout(12000);await p.goto(`http://localhost:${port}/?test`);return p};
const ev=(p,f,a)=>p.evaluate(([f,a])=>EV("("+f+")")(a),[String(f),a]),wait=(p,f)=>p.waitForFunction(f=>EV("("+f+")")(),String(f),{timeout:15000});
const login=async(p,reg)=>{await p.click("#tabbar [data-v=mine]");await p.click("[data-cs=acc] [data-c=login]");if(reg){await p.click("[data-c=regform]");await p.fill("[data-cf=reg] [name=name]","Юра")}const f=reg?"reg":"login";await p.fill(`[data-cf=${f}] [name=email]`,mail);await p.fill(`[data-cf=${f}] [name=pass]`,"test-pass-1");await p.click(`[data-cf=${f}] .btn`);await p.waitForSelector(".cl-me")};
const doc=async c=>{const r=await fetch(`http://localhost:8080/v1/projects/demo-chush/databases/(default)/documents/${c}`,{headers:{Authorization:"Bearer owner"}});return JSON.stringify((await r.json()).documents||[])};
try{
const A=await dev("A");
// до входу: профіль, старі й свіжі записи, покупка, доставка
await ev(A,()=>{const f=calF();f.on={v:1,ts:Date.now()};f.m.me={n:"Юра",sx:"m",y:30,yd:dayStr(),h:180,w:85,a:1,o:1,ts:Date.now()};for(const n of[0,40,41])f.e["r"+n]={m:"me",d:dayAdd(dayStr(),-n),id:"",n:"Каша",k:1000+n,p:0,f:0,c:0,q:1,ts:Date.now()};stBuy({id:"b1",k:"milk",name:"Молоко"},true);stS().o.o1=Date.now()+"|kfc|KFC";calSave()});
await login(A,true);await A.waitForTimeout(2500);const B=await dev("B");await login(B,false);
await wait(B,()=>stDays("me").size==3&&stBuys("2000","9").length==1&&stRows(S.st.o,"","9").length==1);ok("старі дні, покупка й доставка на другому телефоні");
// запис, що прийшов старим: згортається в підсумок і зникає з бази
await A.waitForTimeout(1500);let d=await doc("private");assert.match(d,/"1040\|~Каша"/);assert.match(d,/"1041\|~Каша"/);assert.equal((d.match(/"n":\{"stringValue":"Каша"/g)||[]).length,1);ok("у базі лише підсумки старих днів");
await Promise.all([ev(A,()=>{stBuy({id:"b2",k:"eggs",name:"Яйця"},true);stSave()}),ev(B,()=>{dvDel("o1");stS().o.o2=Date.now()+"||Піца Марі";stSave()})]);
for(const p of[A,B])await wait(p,()=>stBuys("2000","9").length==2&&stFrom(stRows(S.st.o,"","9")).map(x=>x.t).join()=="Піца Марі");ok("одночасні зміни складаються, видалене не повертається");
await ev(A,()=>{stBuy({id:"b2"},false);stSave()});await wait(B,()=>stBuys("2000","9").length==1);ok("зняту позначку видно на обох");
await ev(A,()=>{plSave("m","Крамниця");addShop(["butter"]);shMark(S.shop.find(s=>s.k=="butter"),"~Крамниця");S.cst={m:"lidl",d:dayStr()};stBuy({id:"b3",k:"ham",name:"Шинка"},true);stSave()});await wait(B,()=>S.shop.some(s=>s.k=="butter"&&s.m=="~Крамниця")&&plOwn("m")[0]=="Крамниця"&&shTrips("","9")[0]?.m=="lidl"&&shDef("butter").m=="~Крамниця");ok("магазин товару, свій магазин і похід на другому телефоні");
d=await doc("homes");assert.ok(!/Піца Марі|Каша/.test(d));assert.ok(!/Піца Марі|Каша/.test(await doc("feed")));ok("спільний холодильник і друзі цього не бачать");
await ev(A,()=>openCal());await A.click('[data-caled="me"]');await A.click("#cDel");await wait(B,()=>!calM("me")&&!S.fm.t?.me);await A.waitForTimeout(1500);assert.ok(!/Каша/.test(await doc("private")));ok("після видалення людини підсумків у базі немає");
}catch(e){console.log("✗",e.stack.slice(0,900));process.exitCode=1}
console.log("помилки:",errs);await b.close();process.exit();

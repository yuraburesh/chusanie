import test from "node:test";import a from "node:assert/strict";
import {homeOf,readHome,diffHome,mergeMissing,mergeNotes,feedItems,cleanCode,cleanFeed,migrate} from "./sync.mjs";
const S=(o={})=>({shop:[],dl:[],left:null,qty:{},log:[],notes:{},...o});
const E=()=>readHome({});
test("кількість і без кількості",()=>a.deepEqual(homeOf(S({qty:{eggs:{n:6,u:"шт"}}}),new Set(["eggs","milk"])).stock,{eggs:{n:6,u:"шт"},milk:{}}));
test("різниця, а не нове число",()=>a.deepEqual(diffHome({...E(),stock:{eggs:{n:10,u:"шт"}}},{...E(),stock:{eggs:{n:7,u:"шт"}}}),[[["stock","eggs","n"],{inc:-3}]]));
test("зʼявилась/зникла кількість, видалення",()=>{const x={...E(),stock:{a:{},b:{n:2,u:"г"},c:{}}},y={...E(),stock:{a:{n:5,u:"г"},b:{}}};a.deepEqual(diffHome(x,y),[[["stock","a"],{n:5,u:"г"}],[["stock","b"],{}],[["stock","c"],undefined]])});
test("нуль і мінус = закінчилось",()=>a.deepEqual(readHome({stock:{a:{n:0,u:"г"},b:{n:-2,u:"г"},c:{n:1}}}).stock,{}));
test("порядок полів не створює змін",()=>{const s=S({shop:[{id:"1",k:"milk",name:"Молоко",done:false}],dl:[{id:"borsch",n:2,ts:5}],left:{from:"x",keys:["b","a"],ts:1}});const h=homeOf(s,new Set(["b","a"]));const back=readHome(JSON.parse(JSON.stringify({left:{ts:1,keys:["b","a"],from:"x"},dl:h.dl,shop:{1:{id:"1",o:h.shop[1].o,name:"Молоко",k:"milk",done:false}},stock:{b:{},a:{}}})));a.deepEqual(diffHome(h,back),[])});
test("порядок покупок сталий",()=>{const s=S({shop:[{id:"1"},{id:"2"},{id:"3"}]});homeOf(s,new Set);const o=s.shop.map(x=>x.o);a.ok(o[0]<o[1]&&o[1]<o[2]);homeOf(s,new Set);a.deepEqual(s.shop.map(x=>x.o),o)});
test("перше обʼєднання: спільне важливіше, дублів покупок немає",()=>{const r={...E(),stock:{eggs:{n:3,u:"шт"}},shop:{1:{id:"1",k:"milk"}}},l={...E(),stock:{eggs:{n:9,u:"шт"},rice:{}},shop:{2:{id:"2",k:"milk"},3:{id:"3",k:"ham"}}};const m=mergeMissing(r,l);a.deepEqual(m.stock,{eggs:{n:3,u:"шт"},rice:{}});a.deepEqual(Object.keys(m.shop),["1","3"])});
test("новіша нотатка перемагає",()=>{const m=mergeNotes({a:{r:5,n:"нова",ts:9}},{a:{r:1,n:"стара",ts:2},b:{r:4,n:"",ts:3},zz:{r:1}},x=>x!="zz");a.equal(m.notes.a.r,5);a.equal(m.notes.b.r,4);a.ok(!m.notes.zz)});
test("друзям: лише після ввімкнення і без нотаток",()=>{const f=feedItems(S({log:[{id:"a",ts:50},{id:"b",ts:5}],notes:{a:{r:4,n:"секрет",ts:51},c:{r:3,n:"секрет",ts:60},d:{r:2,ts:1}}}),10,()=>true);a.deepEqual(f,[{id:"c",ts:60,r:3},{id:"a",ts:50,r:4}]);a.ok(!JSON.stringify(f).includes("секрет"))});
test("код із посилання й з дефісом",()=>{a.equal(cleanCode("https://x.io/c/?join=abcde-fghjk"),"abcdefghjk");a.equal(cleanCode(" ABCDE-FGHJK "),"abcdefghjk")});

test("невідомий продукт лишається в базі, але не на екрані",()=>{const h=readHome({stock:{eggs:{},newthing:{},my_1:{}},custom:{my_1:{k:"my_1",n:"Кріп",g:"v"}}},{ing:{eggs:[]},groups:{v:1}});a.deepEqual(Object.keys(h.stock),["eggs","my_1"]);a.deepEqual(diffHome(h,{...h,stock:{eggs:{}}}),[[["stock","my_1"],undefined]])});
test("підставлені дані відкидаються",()=>{const h=readHome({stock:{eggs:{n:1,u:"<img>"}},custom:{'my_"><b>':{n:"x",g:"v"},my_2:{n:"x",g:"constructor"}},dl:{q:{id:"a",n:"<b>",ts:1}}},{ing:{eggs:[]},groups:{v:1}});a.deepEqual(h.stock,{});a.deepEqual(h.custom,{});a.deepEqual(h.dl,{});a.deepEqual(cleanFeed([{id:"a",r:"<b>",ts:"<i>"},{id:"z"},null],x=>x=="a"),[{id:"a",ts:0,r:0}])});
test("обʼєднані продукти переїжджають на новий ключ",()=>a.deepEqual(migrate({stock:{sweetsoy:{n:5,u:"мл"},b:{}}},{sweetsoy:"soy"}),[[["stock","soy"],{n:5,u:"мл"}],[["stock","sweetsoy"],undefined]]));

test("назву пишемо лише коли вона змінилась",()=>{const e=readHome({name:"Дім",ic:"🏠"});a.deepEqual(diffHome(e,{...e,name:"Дача"}),[[["name"],"Дача"]]);a.deepEqual(diffHome(readHome({}),{...e}),[[["name"],"Дім"],[["ic"],"🏠"]]);a.deepEqual(diffHome(e,{...e}),[])});

test("терміни: туди й назад, окремі зміни, сміття",()=>{const s=S({qty:{milk:{n:500,u:"мл"}},exp:{milk:{a:"2026-12-20",d:"2026-12-28"},eggs:{a:"2026-12-24"}}}),P=new Set(["milk","eggs"]);const h=homeOf(s,P);a.deepEqual(h.stock,{eggs:{a:"2026-12-24"},milk:{n:500,u:"мл",a:"2026-12-20",d:"2026-12-28"}});a.deepEqual(diffHome(readHome(JSON.parse(JSON.stringify(h))),h),[]);
const y=homeOf({...s,qty:{milk:{n:300,u:"мл"}},exp:{milk:{a:"2026-12-20",o:"2026-12-24"},eggs:{}}},P);a.deepEqual(diffHome(h,y),[[["stock","eggs","a"],undefined],[["stock","milk","n"],{inc:-200}],[["stock","milk","d"],undefined],[["stock","milk","o"],"2026-12-24"]]);
a.deepEqual(readHome({stock:{eggs:{a:"<b>",d:"2026-99-01",w:"q",o:5}},dl:{x:{id:"x_1",nm:{a:1},n:1,ts:1}}}).stock,{eggs:{}})});
test("стара версія бачить лише кількість",()=>{const x={...E(),stock:{a:{n:2,u:"г",d:"2026-12-28"}}},y={...E(),stock:{a:{}}};a.deepEqual(diffHome(x,y),[[["stock","a"],{}]])});
test("свій продукт із картинкою: поля доходять, сміття ні",()=>{const c={k:"my_1",n:"Кокосове",g:"b",i:"tall",c:"green",s:150,w:"r",u:"шт",t:"Кокос",e:"milk"};const h=readHome(homeOf(S({custom:[c]}),new Set(["my_1"])),{ing:{milk:[]},groups:{b:1}});a.deepEqual(h.custom.my_1,c);a.deepEqual(diffHome(h,homeOf(S({custom:[{...c}]}),new Set(["my_1"]))),[]);
 a.deepEqual(readHome({custom:{my_1:{n:"x",g:"b",i:'"><img',c:5,s:1e9,w:"q",u:"<b>",t:"",e:"my_2",z:1}}}).custom.my_1,{g:"b",k:"my_1",n:"x"})});

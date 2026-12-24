// Впізнавання фото просто на пристрої: модель SigLIP 2 (Google, Apache-2.0) у вебворкері.
// Приймає {id,px:[Float32Array 3×224×224]}, повертає {id,i,e:Float32Array} на кожен кадр, далі {id,done}.
import * as ort from "./ort.wasm.min.mjs";
ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=new URL("./",import.meta.url).href;
const PARTS=4,TOTAL=63267466;let ses;
async function load(){const buf=new Uint8Array(TOTAL);let at=0;
 for(let i=0;i<PARTS;i++){const r=await fetch(new URL("./vis-"+i,import.meta.url));if(!r.ok)throw Error("net "+r.status);
  const rd=r.body.getReader();for(;;){const{done,value}=await rd.read();if(done)break;if(at+value.length>TOTAL)throw Error("net size");buf.set(value,at);at+=value.length;postMessage({load:at/TOTAL})}}
 if(at!=TOTAL)throw Error("net size");
 return ort.InferenceSession.create(buf,{executionProviders:["wasm"]})}
onmessage=async({data:{id,px}})=>{try{const s=await(ses||(ses=load()));postMessage({load:1});
 for(let i=0;i<px.length;i++){const o=await s.run({pixel_values:new ort.Tensor("float32",px[i],[1,3,224,224])});const e=o.pooler_output.data;let n=0;for(const v of e)n+=v*v;n=Math.sqrt(n);postMessage({id,i,e:Float32Array.from(e,v=>v/n)})}
 postMessage({id,done:true})}catch(e){ses=null;postMessage({id,err:String(e&&e.message||e)})}};

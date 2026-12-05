// Five single-click trials per route, with native prefetching unchanged.
// Usage: node scripts/tests/study-performance.browser.mjs BASE_URL LABEL OUTPUT_DIRECTORY
import fs from 'node:fs';
import http from 'node:http';
import {gunzipSync} from 'node:zlib';
const [base,label,outputDirectory='/tmp/website-phase2']=process.argv.slice(2);
if(!base||!label)throw new Error('Supply the server URL and measurement label');
fs.mkdirSync(outputDirectory,{recursive:true});
const tabs=await(await fetch('http://127.0.0.1:9223/json/list')).json();
const socket=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
let seq=0;const pending=new Map();
socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(m.error)p.reject(new Error(JSON.stringify(m.error)));else p.resolve(m.result)}};
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))});
const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(expr){const start=Date.now();while(Date.now()-start<45000){if(await evaluate(`Boolean(${expr})`))return;await sleep(25)}throw Error(`timeout ${expr}`)}
async function open(path,ready){await send('Page.navigate',{url:base+path});await until(`location.pathname===${JSON.stringify(path.split('?')[0])} && (${ready})`);await until(`(()=>{const a=document.querySelector('.site-header a');return a&&Object.keys(a).some(k=>k.startsWith('__reactProps')&&typeof a[k]?.onClick==='function')})()`);await sleep(250)}
function response(path,rsc){return new Promise((resolve,reject)=>{const start=performance.now();http.get(base+path+(rsc?(path.includes('?')?'&_rsc':'?_rsc'):''),{headers:{'Accept-Encoding':'gzip',...(rsc?{RSC:'1'}:{})}},r=>{let first=0;const parts=[];r.on('data',c=>{first||=performance.now()-start;parts.push(c)});r.on('end',()=>{const wire=Buffer.concat(parts),decoded=r.headers['content-encoding']==='gzip'?gunzipSync(wire):wire;resolve({status:r.statusCode,type:r.headers['content-type'],encoding:r.headers['content-encoding']??'identity',wireBytes:wire.length,decodedBytes:decoded.length,ttfbMs:first,totalMs:performance.now()-start})})}).on('error',reject)})}
await send('Page.enable');await send('Runtime.enable');await send('Network.enable');await send('Network.setCacheDisabled',{cacheDisabled:true});
await send('Emulation.setDeviceMetricsOverride',{width:1280,height:1000,deviceScaleFactor:1,mobile:false});
await send('Emulation.setEmulatedMedia',{features:[]});
const payload={};for(const path of ['/dashboard','/innovations?program=mixed-farming-systems']){payload[path]={html:await response(path,false),rsc:await response(path,true)}}
const trials={};
for(const network of ['local','constrained']){
 await send('Network.emulateNetworkConditions',{offline:false,latency:network==='local'?0:80,downloadThroughput:network==='local'?-1:200000,uploadThroughput:network==='local'?-1:100000,connectionType:network==='local'?'none':'cellular4g'});
 for(const kind of ['dashboard','innovations']){
  const samples=[];
  for(let i=0;i<5;i++){
   const source=kind==='dashboard'?'/about':'/programs/mixed-farming-systems';
   const ready=kind==='dashboard'?`document.querySelector('h1')?.textContent==='About & methodology'`:`document.querySelector('h1')?.textContent==='Mixed Farming Systems'`;
   await open(source,ready);
   const selector=kind==='dashboard'?'.site-header a[href="/dashboard"]':'.overview-options a[href^="/innovations"]';
   await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({behavior:'instant',block:'center'})`);
   await evaluate(`(()=>{window.__measurement={};let clicked=0;let table=false;let map=false;let feedback=false;document.addEventListener('click',()=>{clicked=performance.now();window.__measurement.click=clicked},{once:true,capture:true});const watch=()=>{if(clicked){const m=window.__measurement;if(!feedback&&document.querySelector('[data-navigation-progress]')){feedback=true;requestAnimationFrame(()=>m.feedback=performance.now()-clicked)}if(!table&&document.querySelector(${JSON.stringify(kind==='dashboard'?'.evidence-records-table':'.selection-table')})){table=true;requestAnimationFrame(()=>m.table=performance.now()-clicked)}if(!map&&document.querySelector('[data-country=Kenya]')){map=true;requestAnimationFrame(()=>m.map=performance.now()-clicked)}}requestAnimationFrame(watch)};watch()})()`);
   const p=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
   await send('Performance.enable');const before=await send('Performance.getMetrics');
   await send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1});
   await until(kind==='dashboard'?'window.__measurement.map>0':'window.__measurement.table>0');
   const after=await send('Performance.getMetrics');const a=Object.fromEntries(after.metrics.map(m=>[m.name,m.value])),b=Object.fromEntries(before.metrics.map(m=>[m.name,m.value]));
   const sample=await evaluate('window.__measurement');sample.scriptMs=(a.ScriptDuration-b.ScriptDuration)*1000;sample.taskMs=(a.TaskDuration-b.TaskDuration)*1000;delete sample.click;samples.push(sample);
  }
  const median=key=>{const values=samples.map(s=>s[key]).filter(v=>v!==undefined).sort((a,b)=>a-b);return values[Math.floor(values.length/2)]};
  trials[`${network}:${kind}`]={samples,median:Object.fromEntries(['feedback','table','map','scriptMs','taskMs'].map(k=>[k,median(k)]).filter(([,v])=>v!==undefined))};
 }
}
await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
await open('/dashboard',"document.querySelector('[data-country=Kenya]') && document.querySelector('.evidence-records-table')");
await sleep(1000);
for(const theme of ['light','dark']){await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`);await sleep(100);const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(`${outputDirectory}/${label}-${theme}.png`,Buffer.from(shot.data,'base64'))}
fs.writeFileSync(`${outputDirectory}/${label}-measurements.json`,JSON.stringify({base,label,payload,trials},null,2));
console.log(JSON.stringify({label,payload,trials:Object.fromEntries(Object.entries(trials).map(([k,v])=>[k,v.median]))},null,2));
socket.close();

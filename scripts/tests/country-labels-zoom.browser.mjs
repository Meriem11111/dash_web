import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { browserClient } from "./browser-client.mjs";
import { createSourceLoader } from "./load-source.mjs";

const load = createSourceLoader();
const { prepareMapFeatures, mapCountryName } = load("lib/mapCountries");
const { countryLabelAnchors } = load("lib/mapLabels");
const readJson = name => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), "utf8"));
const countries = prepareMapFeatures(readJson("world"), readJson("map-morocco"))
  .map(f => ({ name: mapCountryName(f), anchor: countryLabelAnchors(f)[0] }));
// Retry only motion cases after a harness change without repeating the country sweep.
const motionOnly = process.argv.includes("--motion-only");

const client = await browserClient(process.env.TEST_BASE_URL ?? "http://127.0.0.1:3133");
const { open, evaluate } = client;
const errors = [];
client.on("Runtime.exceptionThrown", e => errors.push(e.exceptionDetails.text));
client.on("Runtime.consoleAPICalled", e => {
  const message = e.args[0]?.value;
  if (typeof message === "string" && message.startsWith("Label zoom coverage:")) console.log(message);
});
try {
  await open("/dashboard", "document.querySelector('[data-country=Kenya]')");
  await evaluate(`(()=>{
    const node=document.querySelector('.leaflet-container');node.scrollIntoView({block:'center',behavior:'instant'});
    let fiber=node[Object.keys(node).find(k=>k.startsWith('__reactFiber'))];
    for(;fiber;fiber=fiber.return)for(let hook=fiber.memoizedState;hook&&typeof hook==='object';hook=hook.next){
      for(const v of [hook.memoizedState,hook.memoizedState?.current,hook.memoizedState?.map]){
        const map=v?.map??v;if(map?.getContainer?.()===node&&typeof map.setView==='function'){window.__zoomMap=map;return true}
      }
    }
    throw Error('Map instance not found');
  })()`);
  await evaluate(`document.querySelector('.map-location-toggle input').click()`);
  await evaluate(`void(window.__zoomCountries=${JSON.stringify(motionOnly ? [] : countries)})`);
  const result = await evaluate(`(async()=>{
    const map=window.__zoomMap, shapes=new Map(), failures=[], totals={frames:0,labels:0,transitionLabels:0,offLand:0,displaced:0,overlaps:0,settledFailures:0,countriesChecked:0,regionsChecked:0,settledViews:0};
    map.eachLayer(l=>{const name=l.getElement?.()?.getAttribute('data-country');if(name)shapes.set(name,l)});
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    let action='initial', moving=false, running=true, lastSamples=[];
    function fail(issue){if(failures.length<30)failures.push({action,moving,...issue})}
    map.on('movestart zoomstart',()=>{moving=true});map.on('moveend',()=>{moving=false});
    function sample(){
      totals.frames++;
      const container=map.getContainer().getBoundingClientRect(), labels=[];
      map.eachLayer(l=>{
        const element=l.getElement?.(), text=element?.querySelector('[data-country-label]');
        if(!text||getComputedStyle(element).visibility==='hidden'||getComputedStyle(element).display==='none')return;
        const r=element.getBoundingClientRect(), x=r.x+r.width/2,y=r.y+r.height/2,name=text.dataset.countryLabel;
        if(x<container.left||x>container.right||y<container.top||y>container.bottom)return;
        totals.labels++;if(moving)totals.transitionLabels++;
        const shape=shapes.get(name), path=shape?.getElement(), matrix=path?.getScreenCTM();
        if(!matrix)return;
        // Use the actual browser-rendered polygon transform, including animation.
        const local=new DOMPoint(x,y).matrixTransform(matrix.inverse());
        // The SVG may still use the previous projection during zoom animation.
        // Recover its projection origin from a rendered ring vertex rather than
        // mixing the new map zoom with old path coordinates.
        let firstGeo=shape.getLatLngs();
        while(Array.isArray(firstGeo))firstGeo=firstGeo[0];
        const firstPoint=shape._rings[0][0];
        const projected=map.project(l.getLatLng(),shape._renderer._zoom), vertex=map.project(firstGeo,shape._renderer._zoom);
        const layerPoint={x:firstPoint.x+projected.x-vertex.x,y:firstPoint.y+projected.y-vertex.y};
        const anchor=new DOMPoint(layerPoint.x,layerPoint.y).matrixTransform(matrix);
        const distance=Math.hypot(x-anchor.x,y-anchor.y);
        // Allow one CSS pixel for Leaflet's rounded/simplified SVG vertices.
        // Check nearby rendered pixels, never substitute geographic containment.
        const onLand=path.isPointInFill(local)||path.isPointInStroke(local)||
          Array.from({length:8},(_,i)=>{
            const p=new DOMPoint(x+Math.cos(i*Math.PI/4),y+Math.sin(i*Math.PI/4)).matrixTransform(matrix.inverse());
            return path.isPointInFill(p)||path.isPointInStroke(p);
          }).some(Boolean);
        if(!onLand)totals.offLand++;
        if(distance>2)totals.displaced++;
        if(distance>2||!onLand){
          if(!moving)totals.settledFailures++;
          fail({name,distance,inside:path.isPointInFill(local),zoom:map.getZoom()});
        }
        labels.push({name,r});
      });
      for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){
        const a=labels[i].r,b=labels[j].r;
        if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top){
          totals.overlaps++;if(!moving)totals.settledFailures++;
          fail({overlap:[labels[i].name,labels[j].name],zoom:map.getZoom()});
        }
      }
      lastSamples=labels.map(l=>l.name);
      if(running)requestAnimationFrame(sample);
    }
    async function settled(name){
      // Never let a hidden label layer make this test pass vacuously.
      for(let i=0;i<80;i++){
        await wait(16);
        const pane=document.querySelector('.country-label-pane');
        // A zoomed-in view can legitimately contain no fixed country anchors.
        // Require the layer to be revealed, and require a label in country sweeps.
        if(!moving&&!map._animatingZoom&&!map._panAnim?._inProgress&&pane&&getComputedStyle(pane).visibility!=='hidden'&&(!name||lastSamples.includes(name))){totals.settledViews++;return}
      }
      fail({missingVisibleLabel:name??'any label',zoom:map.getZoom()});
    }
    requestAnimationFrame(sample);
    for(const [lat,lng] of [[50,5],[40,-5],[39,-98],[0,30],[-20,-60],[15,100],[-18,178],[4,-53]]){
      map.setView([lat,lng],5,{animate:false});await settled();
      for(const zoom of [6,7,6,5,4.5,5.5,6.5,5]){
        action='animated zoom '+lat+','+lng+' to '+zoom;
        map.setZoom(zoom,{animate:true});await wait(300);await settled();
      }
      action='animated pan '+lat+','+lng;
      map.panBy([160,-90],{animate:true,duration:0.25});await wait(300);await settled();
    }
    for(const button of document.querySelectorAll('.map-region-tabs button')){
      action='region '+button.textContent;button.click();await wait(950);
      map.setZoom(5,{animate:false});await settled();
      map.setZoom(6,{animate:true});await wait(300);await settled();
      map.panBy([70,-30],{animate:true,duration:0.1});await wait(180);await settled();
      totals.regionsChecked++;
    }
    action='rapid zoom controls';
    map.setView([50,5],5,{animate:false});await settled();
    for(const direction of ['in','in','out','in','out','out']){
      document.querySelector('[aria-label="Zoom '+direction+'"]').click();await wait(80);
    }
    await wait(350);await settled();
    for(const {name,anchor} of window.__zoomCountries){
      action='country cycle '+name;
      map.setView([anchor.lat,anchor.lng],14,{animate:false});await settled(name);
      map.setZoom(15,{animate:true});await wait(300);await settled(name);
      map.setZoom(14,{animate:true});await wait(300);await settled(name);
      map.panBy([35,-20],{animate:true,duration:0.1});await wait(160);await settled(name);
      totals.countriesChecked++;
      if(totals.countriesChecked%60===0)console.info('Label zoom coverage: '+totals.countriesChecked);
    }
    action='selected Kenya';
    document.querySelector('[data-country=Kenya]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    await wait(1100);map.setView([0,37],3,{animate:false});await settled('Kenya');
    map.setZoom(4,{animate:true});await wait(300);await settled('Kenya');
    map.setZoom(3,{animate:true});await wait(300);await settled('Kenya');
    if(document.querySelectorAll('[data-country-label]').length!==1)fail({selectedCount:'expected only Kenya at low zoom'});
    running=false;await wait(50);return{totals,failures};
  })()`);
  console.log(JSON.stringify(result,null,2));
  if(process.env.LABEL_ZOOM_REPORT)writeFileSync(process.env.LABEL_ZOOM_REPORT,JSON.stringify(result,null,2)+"\n");
  assert.deepEqual(result.failures,[],"Rendered labels must stay on their own country polygons during and after zoom/pan");
  assert.equal(result.totals.countriesChecked,motionOnly ? 0 : countries.length);
  assert.equal(result.totals.regionsChecked,5);
  assert.ok(result.totals.labels>0&&result.totals.settledViews>0);
  assert.deepEqual(errors,[]);
} finally { client.close(); }

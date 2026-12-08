import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { browserClient, wait } from "./browser-client.mjs";
import { createSourceLoader } from "./load-source.mjs";

const load = createSourceLoader();
const { prepareMapFeatures, mapCountryName } = load("lib/mapCountries");
const { countryLabelAnchors } = load("lib/mapLabels");
const readJson = name => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), "utf8"));
const features = prepareMapFeatures(readJson("world"), readJson("map-morocco"));
const expected = features.map(f => ({ name: mapCountryName(f), sourceName: f.properties.name,
  anchors: countryLabelAnchors(f) }));

const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3133";
const client = await browserClient(base);
const { open, evaluate, until, key } = client;
const errors = [];
client.on("Runtime.exceptionThrown", event => errors.push(event.exceptionDetails.text));
const boxes = `(()=>[...document.querySelectorAll('[data-country-label]')].map(e=>{const r=e.closest('.country-map-label').getBoundingClientRect();return{name:e.dataset.countryLabel,x:r.x,y:r.y,width:r.width,height:r.height}}))()`;

async function camera(lat, lng, zoom) {
  await evaluate(`void window.__labelTestMap.setView([${lat},${lng}],${zoom},{animate:false})`);
  await wait(150);
  await until("document.querySelector('[data-country-label]')");
}

async function onOwnCountry(name) {
  const value = await evaluate(`(()=>{const e=[...document.querySelectorAll('[data-country-label]')].find(e=>e.dataset.countryLabel===${JSON.stringify(name)});if(!e)return null;const r=e.closest('.country-map-label').getBoundingClientRect();return{country:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.getAttribute('data-country'),x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  assert.ok(value, `${name} label is rendered`);
  assert.equal(value.country, name, `${name} label centre lies over its own SVG territory`);
}

async function noOverlaps() {
  const labels = await evaluate(boxes);
  for (let i=0;i<labels.length;i++) for (let j=i+1;j<labels.length;j++) {
    const a=labels[i],b=labels[j];
    assert.ok(!(a.x<b.x+b.width && a.x+a.width>b.x && a.y<b.y+b.height && a.y+a.height>b.y), `overlap: ${a.name} / ${b.name}`);
  }
  return labels.length;
}

async function validateRenderedLabels() {
  const issues = await evaluate(`(()=>{
    const issues=[], names=new Set();
    window.__labelTestMap.eachLayer(layer=>{
      const e=layer.getElement?.()?.querySelector('[data-country-label]');
      if(!e)return;
      const name=e.dataset.countryLabel, expected=window.__labelExpected.find(v=>v.name===name), p=layer.getLatLng();
      if(names.has(name))issues.push(name+': duplicate label');
      names.add(name);
      if(!expected?.anchors.some(a=>Math.abs(a.lat-p.lat)<1e-9&&Math.abs(a.lng-p.lng)<1e-9))issues.push(name+': foreign anchor');
      const r=e.closest('.country-map-label').getBoundingClientRect(), c=window.__labelTestMap.getContainer().getBoundingClientRect();
      const projected=window.__labelTestMap.latLngToContainerPoint(p);
      if(Math.abs(r.x+r.width/2-c.x-projected.x)>1||Math.abs(r.y+r.height/2-c.y-projected.y)>1)issues.push(name+': displaced text block');
    });
    return issues;
  })()`);
  assert.deepEqual(issues, []);
  await noOverlaps();
}

try {
  await open("/dashboard", "document.querySelector('[data-country=Kenya]')");
  await evaluate("document.querySelector('.leaflet-container').scrollIntoView({block:'center',behavior:'instant'})");
  await evaluate(`(()=>{const node=document.querySelector('.leaflet-container');let fiber=node[Object.keys(node).find(k=>k.startsWith('__reactFiber'))];for(;fiber;fiber=fiber.return){for(let hook=fiber.memoizedState;hook&&typeof hook==='object';hook=hook.next){for(const v of [hook.memoizedState,hook.memoizedState?.current,hook.memoizedState?.map]){const map=v?.map??v;if(map?.getContainer?.()===node&&typeof map.setView==='function'){window.__labelTestMap=map;return true}}}}throw Error('Map instance not found')})()`);
  await evaluate("void (window.__labelCountryNodes=[...document.querySelectorAll('[data-country]')])");
  assert.equal(await evaluate("window.__labelCountryNodes.length"),features.length);
  await evaluate(`void (window.__labelExpected=${JSON.stringify(expected)})`);
  assert.deepEqual(await evaluate(`(()=>{
    const issues=[], names=[];
    window.__labelTestMap.eachLayer(layer=>{
      const name=layer.getElement?.()?.getAttribute('data-country');
      if(!name)return;
      names.push(name);
      const expected=window.__labelExpected.find(v=>v.name===name);
      if(!expected||layer.feature?.properties.name!==expected.sourceName)issues.push(name+': wrong shape identity');
    });
    if(new Set(names).size!==window.__labelExpected.length)issues.push('missing or duplicate country identities');
    return issues;
  })()`),[]);
  // Sweep actual label rendering for every country, using geometry-derived anchors.
  // High zoom separates even tiny territories without hardcoded country coordinates.
  await evaluate("document.querySelector('.map-location-toggle input').click()");
  for (const { name, anchors } of expected) {
    const { lat, lng } = anchors[0];
    await evaluate(`void window.__labelTestMap.setView([${lat},${lng}],14,{animate:false})`);
    await until(`[...document.querySelectorAll('[data-country-label]')].some(e=>e.dataset.countryLabel===${JSON.stringify(name)})`);
    await validateRenderedLabels();
  }
  console.log(`PASS all ${expected.length} countries/territories: actual country-shape identities and rendered label anchors; no displaced, duplicate or overlapping labels`);

  const regions = await evaluate("[...document.querySelectorAll('.map-region-tabs button')].map(b=>b.textContent)");
  for (const region of regions) {
    await evaluate(`document.querySelectorAll('.map-region-tabs button').forEach(b=>{if(b.textContent===${JSON.stringify(region)})b.click()})`);
    await until(`[...document.querySelectorAll('.map-region-tabs button')].some(b=>b.textContent===${JSON.stringify(region)}&&b.getAttribute('aria-pressed')==='true')`);
    await wait(950);
    const centre = await evaluate("(()=>{const p=window.__labelTestMap.getCenter();return{lat:p.lat,lng:p.lng}})()");
    for (const zoom of [4.5,6]) {
      await camera(centre.lat,centre.lng,zoom);
      await validateRenderedLabels();
      await evaluate("void window.__labelTestMap.panBy([70,-30],{animate:false})");
      await wait(100);
      await validateRenderedLabels();
    }
  }
  console.log(`PASS all ${regions.length} region controls, zooming and panning with live anchor and overlap validation`);

  await camera(40,-5,6);
  await onOwnCountry("Portugal"); await onOwnCountry("Spain"); await noOverlaps();
  await camera(52,5,7);
  await onOwnCountry("Netherlands"); const highZoomLabels=await noOverlaps();
  await camera(50,5,5);
  const lowZoomLabels=await noOverlaps();
  assert.ok(highZoomLabels>0&&lowZoomLabels>0);
  await camera(39,-98,4.75);
  await onOwnCountry("United States of America"); await noOverlaps();
  console.log("PASS four reported country labels sit over their own actual territories; Europe labels do not overlap at tested zoom levels");

  await camera(4,-53,6);
  await onOwnCountry("France"); await noOverlaps();
  for (const [lat,lng,zoom] of [[-18,178,6],[15,100,5],[-10,25,5],[28,45,5],[-20,-60,5]]) {
    await camera(lat,lng,zoom); await noOverlaps();
  }
  assert.equal(await evaluate("window.__labelCountryNodes.every(node=>node.isConnected)"),true);
  assert.equal(await evaluate("Number(document.querySelector('.stat strong').textContent)"),351);
  console.log("PASS overseas-territory fallback, cross-region label layout and all 239 retained country shapes; 351 studies unchanged");

  await camera(0,37,5);
  await evaluate("document.querySelector('[data-country=Kenya]').focus({preventScroll:true})"); await key("Enter");
  await until("new URLSearchParams(location.search).get('country')==='Kenya'");
  await wait(1000);
  await camera(0,0,2);
  await until("[...document.querySelectorAll('[data-country-label]')].some(e=>e.dataset.countryLabel==='Kenya')");
  assert.equal(await evaluate("document.querySelectorAll('[data-country-label]').length"),1);
  assert.match(await evaluate("document.querySelector('[data-country-label]').textContent"),/stud/);
  assert.deepEqual(errors,[]);
  console.log("PASS selected-country label priority and count at low zoom, existing country filtering and no browser exceptions");
} finally { client.close(); }

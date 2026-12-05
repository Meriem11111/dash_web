import assert from "node:assert/strict";
import { browserClient, wait } from "./browser-client.mjs";

const base = process.argv[2] ?? "http://127.0.0.1:3101";
const client = await browserClient(base);
const { send, evaluate, until, open, click, key, on } = client;
const errors = [];
on("Runtime.exceptionThrown", event => errors.push(event.exceptionDetails));
const countTooltips = () => evaluate("document.querySelectorAll('.leaflet-tooltip').length");
async function moveToCountry(name) {
  // Use an actual SVG hit point, skipping islands, overlaps and offscreen paths.
  const point = await evaluate(`(()=>{const p=document.querySelector('[data-country='+CSS.escape(${JSON.stringify(name)})+']');if(!p)return null;const r=p.getBoundingClientRect();const m=document.querySelector('.leaflet-container').getBoundingClientRect();for(let y=Math.max(r.top,m.top)+3;y<Math.min(r.bottom,m.bottom);y+=4)for(let x=Math.max(r.left,m.left)+3;x<Math.min(r.right,m.right);x+=4)if(document.elementFromPoint(x,y)===p)return{x,y};return null})()`);
  if (point) await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
  return point;
}
try {
  await open("/dashboard", "document.querySelector('[data-country=Kenya]')");
  await evaluate("document.querySelector('.leaflet-container').scrollIntoView({block:'center',behavior:'instant'})");
  await wait(100);
  await evaluate("window.__originalCountryNodes=[...document.querySelectorAll('[data-country]')]");
  const nodes = await evaluate("window.__originalCountryNodes.length");
  assert.equal(nodes, 239);
  let crossings = 0;
  for (let round = 0; round < 15; round++) for (const name of ["Kenya", "Tanzania", "Uganda", "Ethiopia", "Gabon", "Angola", "Namibia", "Zimbabwe", "South Africa", "Sudan", "Egypt", "Algeria"]) {
    if (!await moveToCountry(name)) continue;
    crossings++;
    assert.ok(await countTooltips() <= 1, "at most one hover tooltip after each rapid crossing");
    const described = await evaluate("document.querySelectorAll('[data-country][aria-describedby]').length");
    assert.ok(described <= 1);
  }
  assert.ok(crossings >= 100);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
  await wait(250);
  assert.equal(await countTooltips(), 0);
  assert.equal(await evaluate("[...document.querySelectorAll('[data-country]')].filter(e=>Number(e.getAttribute('stroke-width'))>0.8).length"), 0);
  console.log(`PASS ${crossings} rapid real mouse crossings, single tooltip ownership and complete hover cleanup`);

  await evaluate("document.querySelector('[data-country=Kenya]').focus({preventScroll:true})");
  await key("Enter");
  await until("new URLSearchParams(location.search).get('country')==='Kenya'");
  await wait(1100);
  assert.equal(Number(await evaluate("document.querySelector('[data-country=Kenya]').getAttribute('stroke-width')")), 2.5);
  await moveToCountry("Kenya");
  if (await countTooltips()) assert.equal(await evaluate("getComputedStyle(document.querySelector('.leaflet-tooltip')).pointerEvents"), "none");
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
  await wait(250);
  assert.equal(await countTooltips(), 0);
  assert.equal(Number(await evaluate("document.querySelector('[data-country=Kenya]').getAttribute('stroke-width')")), 2.5);
  console.log("PASS keyboard country selection and selected styling survive hover cleanup; tooltips do not intercept input");

  await click(".map-controls button[aria-label='Zoom in']");
  await wait(500);
  assert.equal(await countTooltips(), 0);
  await click(".map-controls button[aria-label='Zoom out']");
  await wait(500);
  await evaluate("(()=>{const b=[...document.querySelectorAll('.study-map button')].find(e=>e.textContent.includes('←'));b.click()})()");
  await until("!new URLSearchParams(location.search).has('country')");
  await wait(1000);
  for (const name of ["Asia", "All", "Africa"]) {
    await evaluate(`(()=>{const b=[...document.querySelectorAll('.map-explorer-toolbar button')].find(e=>e.textContent===${JSON.stringify(name)});b.click()})()`);
    await wait(1000);
    assert.equal(await countTooltips(), 0);
  }
  assert.equal(await evaluate("window.__originalCountryNodes.every(node=>node.isConnected)&&document.querySelectorAll('[data-country]').length===window.__originalCountryNodes.length"), true);
  console.log("PASS zoom and region changes retain all 239 SVG country nodes and clear hover state");

  await until("document.querySelector('.study-location-circle')");
  await evaluate("document.querySelector('.study-location-circle').focus({preventScroll:true})");
  await key("Enter");
  await until("document.querySelector('.map-study-card')");
  assert.equal(await evaluate("document.querySelector('.study-location-circle').getAttribute('aria-pressed')"), "true");
  await click(".map-location-toggle input");
  await until("!document.querySelector('.map-study-card') && !document.querySelector('.study-location-circle')");
  await click(".map-location-toggle input");
  await until("document.querySelector('.study-location-circle')");
  await evaluate("document.querySelector('.study-location-circle').focus({preventScroll:true})"); await key("Enter");
  await until("document.querySelector('.map-study-card')");
  await evaluate("document.querySelector('.records-toolbar input').focus()");
  await send("Input.insertText", { text: "no-matching-study-999" });
  await until("document.querySelector('#coverage').hidden && !document.querySelector('.map-study-card')");
  await wait(250);
  assert.equal(await countTooltips(), 0);
  await evaluate("(()=>{const input=document.querySelector('.records-toolbar input');const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await until("!document.querySelector('#coverage').hidden && document.querySelector('.study-location-circle')");
  assert.equal(await evaluate("document.querySelector('.study-location-circle').getAttribute('aria-pressed')"), "false");
  assert.equal(await evaluate("window.__originalCountryNodes.every(node=>node.isConnected)"), true);
  console.log("PASS pin keyboard selection, toggle/filter cleanup and retained map recovery");

  await evaluate("document.querySelector('.records-toolbar input').focus()");
  await send("Input.insertText", { text: "soil" });
  await until("new URLSearchParams(location.search).get('q')==='soil'");
  await evaluate("history.back()");
  await until("!new URLSearchParams(location.search).has('country')");
  assert.deepEqual(errors, []);
  console.log(`PASS map regressions: ${base}`);
} finally { client.close(); }

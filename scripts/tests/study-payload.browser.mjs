// Chrome: --remote-debugging-port=9223. Run against both development and production.
import assert from "node:assert/strict";
import { browserClient, wait } from "./browser-client.mjs";
import { createSourceLoader } from "./load-source.mjs";

const base = process.argv[2] ?? "http://127.0.0.1:3101";
const client = await browserClient(base);
const { send, evaluate, until, open, click, key, on } = client;
const load = createSourceLoader();
const full = await load("lib/getStudies").getStudies();
const errors = [];
const details = [];
let mode = "normal";
const timers = new Set();
on("Runtime.exceptionThrown", event => errors.push(event.exceptionDetails));
on("Fetch.requestPaused", ({ requestId, request }) => {
  const id = JSON.parse(request.postData).id;
  details.push(id);
  const failure = mode === "fail" ? 503 : mode === "changed" ? 409 : 0;
  if (failure) {
    void send("Fetch.fulfillRequest", { requestId, responseCode: failure, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify({ error: failure === 409 ? "The study collection has changed. Reload this page to use the updated records." : "Temporary test failure. Please try again." })).toString("base64") });
  } else if (mode === "delay") {
    const timer = setTimeout(() => { timers.delete(timer); void send("Fetch.continueRequest", { requestId }).catch(() => {}); }, 900);
    timers.add(timer);
  } else void send("Fetch.continueRequest", { requestId }).catch(() => {});
});

const firstRow = ".evidence-records-table tbody tr:first-child .study-title-button";
const loaded = "document.querySelector('dialog[open] .preview-fields')";
async function checkPreview(id) {
  const study = full.find(study => study.id === id);
  assert.ok(study);
  const fields = await evaluate("Object.fromEntries([...document.querySelectorAll('dialog .preview-fields > div')].map(e=>[e.querySelector('dt').textContent,e.querySelector('dd').textContent]))");
  const d = study.Details;
  const expected = {
    Authors: d.authors.join("; "), Affiliations: d.affiliations.join("; "), "Publication date": d.issued || study.Year,
    "Document type": d.documentType, Language: d.language, "Access rights": d.accessRights, License: d.license, Handle: d.handle, Abstract: d.abstract,
    Countries: study.Countries.join(", "), Regions: study.Regions.join(", "), Scale: study.Scale,
    Principles: study.Principles.join(", "), "Impact domains": study.Domains.join(", "), "Technological innovation": study.Innovation,
    "Innovation description": d.innovationName, "Innovation count": d.innovationCount,
    "Extraction date": d.extractedAt, "Extracted by": d.extractedBy, "Rulebook version": d.rulebookVersion, "Schema version": d.schemaVersion,
  };
  for (const [label, value] of Object.entries(expected)) assert.equal(fields[label], value || "Not supplied", label);
  const quotes = await evaluate("[...document.querySelectorAll('dialog blockquote > p')].map(e=>e.textContent)");
  assert.deepEqual(quotes, [...d.classifications.flatMap(item => item.provenance), ...d.locationProvenance].map(source => source.quote));
  assert.equal(await evaluate("document.querySelectorAll('dialog .preview-location').length"), study.Locations.length);
}

try {
  await send("Fetch.enable", { patterns: [{ urlPattern: "*/api/studies/detail", requestStage: "Request" }] });
  await open("/dashboard", "document.querySelector('.evidence-records-table')");
  await wait(300);
  assert.equal(details.length, 0, "initial view must not fetch hidden full records");
  mode = "delay";
  await evaluate(`(()=>{window.__previewClick=0;window.__previewDelay=0;document.addEventListener('click',()=>window.__previewClick=performance.now(),{once:true,capture:true});const o=new MutationObserver(()=>{if(document.querySelector('dialog[open] [aria-busy=true]')){requestAnimationFrame(()=>window.__previewDelay=performance.now()-window.__previewClick);o.disconnect()}});o.observe(document.body,{subtree:true,childList:true,attributes:true})})()`);
  await click(firstRow);
  await until("window.__previewDelay>0");
  assert.ok(await evaluate("window.__previewDelay<200"));
  assert.equal(await evaluate("document.activeElement.getAttribute('aria-label')"), "Close study preview");
  assert.equal(await evaluate("document.body.style.overflow"), "hidden");
  const id = await evaluate("new URLSearchParams(location.search).get('preview')");
  await until(loaded);
  assert.equal(details.length, 1, "one request for a normal preview, including development Strict Mode");
  await checkPreview(id);
  console.log(`PASS immediate preview feedback (${(await evaluate("window.__previewDelay")).toFixed(1)} ms), all displayed fields and complete quotes`);
  await evaluate("history.back()");
  await until("!document.querySelector('dialog[open]')");
  await evaluate("history.forward()");
  await until(loaded);
  await checkPreview(id);
  assert.equal(await evaluate("new URLSearchParams(location.search).get('preview')"), id);
  console.log("PASS browser back/forward closes and restores the same complete preview");
  await key("Escape"); await until("!document.querySelector('dialog[open]')");
  assert.equal(await evaluate("document.body.style.overflow"), "");
  assert.ok(await evaluate("document.activeElement.classList.contains('study-title-button')"));

  await evaluate("history.back()"); await wait(150);
  await evaluate("history.forward()"); await wait(150);
  // The close operation replaces the preview URL, preserving its existing history behavior.
  const seededRequests = details.length;
  await open(`/dashboard?page=2&preview=${encodeURIComponent(id)}`, loaded);
  await checkPreview(id); await wait(200);
  assert.equal(details.length, seededRequests, "direct URLs seed one full record without another request");
  await key("Escape");
  console.log("PASS direct off-page preview URL, Escape, body-scroll and focus cleanup");

  await open("/dashboard", "document.querySelector('.evidence-records-table')");
  mode = "fail"; await click(firstRow);
  await until("document.querySelector('dialog [role=alert]')");
  assert.equal(await evaluate("!!document.querySelector('dialog .preview-fields')"), false);
  mode = "delay";
  await click("dialog [role=alert] button");
  await until("document.querySelector('dialog [aria-busy=true]')");
  assert.equal(await evaluate("document.querySelector('dialog').contains(document.activeElement)"), true, "retry must retain focus inside the modal while its button is replaced");
  await until(loaded); await checkPreview(id);
  await key("Escape");
  console.log("PASS failure stays distinct from missing research fields; retry restores the full record");

  mode = "delay"; await click(firstRow);
  await until("document.querySelector('dialog [aria-busy=true]')");
  await key("Escape");
  await click(".evidence-records-table tbody tr:nth-child(2) .study-title-button");
  const secondId = await evaluate("new URLSearchParams(location.search).get('preview')");
  assert.notEqual(secondId, id);
  await until(loaded); await checkPreview(secondId); await wait(200); await checkPreview(secondId);
  await key("Escape"); await wait(1000);
  assert.equal(await evaluate("!!document.querySelector('dialog[open]')"), false);
  console.log("PASS closing/switching cancels old requests; late responses never reopen or replace a preview");

  mode = "changed"; await click(firstRow);
  await until("document.querySelector('dialog [role=alert] button')?.textContent==='Reload page'");
  mode = "normal";
  await key("Escape");
  await open("/dashboard?preview=unknown-study", "document.querySelector('.evidence-records-table')");
  assert.equal(await evaluate("!!document.querySelector('dialog[open]')"), false);
  await open(`/dashboard?q=no-matching-study-999&preview=${encodeURIComponent(id)}`, "document.querySelector('.evidence-empty') || document.body?.textContent.includes('No studies match.')");
  assert.equal(await evaluate("!!document.querySelector('dialog[open]')"), false);
  console.log("PASS stale revisions, unknown IDs and filtered-out direct previews are handled explicitly");
  assert.deepEqual(errors, []);
  console.log(`PASS study preview browser checks: ${base}`);
} finally {
  mode = "normal";
  await wait(timers.size ? 1000 : 0);
  await send("Fetch.disable");
  client.close();
}

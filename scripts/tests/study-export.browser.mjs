import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { browserClient, wait } from "./browser-client.mjs";
import { createSourceLoader } from "./load-source.mjs";

const base = process.argv[2] ?? "http://127.0.0.1:3101";
const client = await browserClient(base);
const { send, evaluate, until, open, click, on } = client;
const load = createSourceLoader();
const full = await load("lib/getStudies").getStudies();
const { studiesCsv, DEFAULT_VIEW, matchesEvidence, sortEvidence } = load("lib/evidenceView");
const { scopeStudies } = load("lib/studyScope");
const { findProgram } = load("lib/programs");
const revision = createHash("sha256").update(JSON.stringify(full)).digest("hex");
const directory = mkdtempSync(join(tmpdir(), "study-export-browser-"));
const downloads = new Map();
const complete = [];
const requests = [];
const errors = [];
const timers = new Set();
let mode = "normal";
on("Runtime.exceptionThrown", event => errors.push(event.exceptionDetails));
on("Browser.downloadWillBegin", event => downloads.set(event.guid, event));
on("Browser.downloadProgress", event => { if (event.state === "completed") complete.push(event.guid); });
on("Fetch.requestPaused", ({ requestId, request }) => {
  requests.push(JSON.parse(request.postData));
  if (mode === "fail" || mode === "changed") {
    const status = mode === "fail" ? 503 : 409;
    void send("Fetch.fulfillRequest", { requestId, responseCode: status, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify({ error: status === 409 ? "The study collection has changed. Reload this page." : "The export is temporarily unavailable. Please try again." })).toString("base64") });
  } else if (mode === "delay") {
    const timer = setTimeout(() => { timers.delete(timer); void send("Fetch.continueRequest", { requestId }).catch(() => {}); }, 900);
    timers.add(timer);
  } else void send("Fetch.continueRequest", { requestId }).catch(() => {});
});
const button = ".study-export-control > button";
async function downloaded(previous, studies, filename) {
  const started = Date.now();
  while (complete.length === previous && Date.now() - started < 45000) await wait(25);
  assert.equal(complete.length, previous + 1);
  const guid = complete.at(-1);
  assert.equal(downloads.get(guid).suggestedFilename, filename);
  assert.deepEqual(readFileSync(join(directory, guid)), Buffer.from(studiesCsv(studies)), "actual browser download must preserve every CSV byte");
  await until("!document.querySelector('.study-export-control > button').disabled");
}

try {
  await send("Browser.setDownloadBehavior", { behavior: "allowAndName", downloadPath: directory, eventsEnabled: true });
  await send("Fetch.enable", { patterns: [{ urlPattern: "*/api/studies/export", requestStage: "Request" }] });
  assert.equal((await fetch(`${base}/api/studies/detail`)).status, 405);
  assert.equal((await fetch(`${base}/api/studies/export`)).status, 405);
  const invalid = await fetch(`${base}/api/studies/detail`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  assert.equal(invalid.status, 400);
  const response = await fetch(`${base}/api/studies/detail`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ view: "dashboard", query: "", revision, id: full[0].id }) });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { study: full[0] });
  console.log("PASS real route handlers reject unsupported/malformed requests and return complete public details");

  await open("/dashboard", "document.querySelector('.evidence-records-table')");
  assert.equal(requests.length, 0);
  const before = await evaluate(`document.querySelector(${JSON.stringify(button)}).getBoundingClientRect().toJSON()`);
  mode = "delay";
  await evaluate("(()=>{window.__exportDelay=0;let clicked=0;document.addEventListener('click',()=>clicked=performance.now(),{once:true,capture:true});const o=new MutationObserver(()=>{if(clicked&&document.querySelector('.study-export-control > button[aria-busy=true]')){requestAnimationFrame(()=>window.__exportDelay=performance.now()-clicked);o.disconnect()}});o.observe(document.body,{subtree:true,attributes:true,childList:true})})()");
  await click(button); await until("window.__exportDelay>0");
  assert.ok(await evaluate("window.__exportDelay<200"));
  const during = await evaluate(`document.querySelector(${JSON.stringify(button)}).getBoundingClientRect().toJSON()`);
  assert.equal(during.width, before.width); assert.equal(during.height, before.height);
  await click(button); await click(button);
  await evaluate("(()=>{const p=new URLSearchParams(location.search);p.set('page','2');history.pushState(null,'','?'+p);window.dispatchEvent(new Event('evidence-view-change'))})()");
  assert.equal(await evaluate("document.querySelector('.study-export-control > button').getAttribute('aria-busy')"), "true", "pagination must not cancel an export of all matching pages");
  await downloaded(0, sortEvidence(full, "Title", "asc"), "landscape-evidence.csv");
  assert.equal(requests.length, 1);
  console.log(`PASS complete 351-row browser CSV, immediate feedback (${(await evaluate("window.__exportDelay")).toFixed(1)} ms), stable dimensions, duplicate-click guard and pagination independence`);

  mode = "delay"; await click(button);
  await until("document.querySelector('.study-export-control > button').disabled");
  await evaluate("document.querySelector('.records-toolbar input').focus()");
  await send("Input.insertText", { text: "soil" });
  await until("new URLSearchParams(location.search).get('q')==='soil'");
  await until("!document.querySelector('.study-export-control > button').disabled");
  await wait(1000);
  assert.equal(complete.length, 1, "cancelled export must not download a stale file");
  mode = "normal"; await click(button);
  const filtered = full.filter(study => matchesEvidence(study, { ...DEFAULT_VIEW, q: "soil" }));
  await downloaded(1, sortEvidence(filtered, "Title", "asc"), "landscape-evidence.csv");
  console.log("PASS changing filters cancels pending export, clears its busy state and exports the new full result set");

  mode = "fail"; await click(button);
  await until("document.querySelector('.study-export-error[role=alert]')");
  assert.equal(complete.length, 2);
  mode = "normal"; await click(button);
  await downloaded(2, sortEvidence(filtered, "Title", "asc"), "landscape-evidence.csv");
  assert.equal(await evaluate("!!document.querySelector('.study-export-error')"), false);
  mode = "changed"; await click(button);
  await until("document.querySelector('.study-export-error button')?.textContent==='Reload page'");
  assert.equal(complete.length, 3);
  console.log("PASS failed/stale exports never download partial files; retry succeeds and revision changes offer reload");

  const program = findProgram("mixed-farming-systems");
  const programStudies = scopeStudies(full, program);
  mode = "normal";
  await open(`/innovations?program=${program.slug}&study=${encodeURIComponent(programStudies[0].id)}`, "document.querySelector('.selection-table')");
  await click(button);
  await downloaded(3, sortEvidence(programStudies, "Title", "asc"), "technological-innovations.csv");
  assert.equal(requests.at(-1).view, "innovations");
  assert.ok(await evaluate("document.querySelector('.selection-dock strong').textContent.startsWith('1 study')"));
  console.log("PASS picker exports all 100 matching records while retaining its one checked study");

  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  mode = "delay"; await click(button);
  await until("document.querySelector('.study-export-control > button[aria-busy=true]')");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.study-export-control svg')).animationName"), "none");
  await click(".selection-table tbody input[type=checkbox]");
  assert.equal(await evaluate("document.querySelector('.study-export-control > button').getAttribute('aria-busy')"), "true", "changing picker selections must not cancel its all-matching-records export");
  await downloaded(4, sortEvidence(programStudies, "Title", "asc"), "technological-innovations.csv");
  await send("Emulation.setEmulatedMedia", { features: [] });
  assert.deepEqual(errors, []);
  console.log(`PASS accessible export browser checks: ${base}`);
} finally {
  mode = "normal";
  await wait(timers.size ? 1000 : 0);
  await send("Fetch.disable");
  await send("Browser.setDownloadBehavior", { behavior: "default" });
  client.close();
  rmSync(directory, { recursive: true, force: true });
}

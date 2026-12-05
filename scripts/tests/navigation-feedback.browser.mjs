// Run against a dev or production server and an isolated Chrome instance with
// --remote-debugging-port=9223: node scripts/tests/navigation-feedback.browser.mjs http://127.0.0.1:3101
import assert from "node:assert/strict";

const base = process.argv[2] ?? "http://127.0.0.1:3101";
const tabs = await (await fetch("http://127.0.0.1:9223/json/list")).json();
const target = tabs.find(tab => tab.type === "page");
assert.ok(target, "An isolated Chrome page must be available");
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let sequence = 0;
const pending = new Map();
const errors = [];
let delayedPath = "";
let delayPrefetch = false;
let delayedRequests = 0;
const timers = new Set();
socket.onmessage = event => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const task = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) task.reject(new Error(JSON.stringify(message.error)));
    else task.resolve(message.result);
  } else if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails);
  else if (message.method === "Fetch.requestPaused") {
    const { requestId, request } = message.params;
    const headers = Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name.toLowerCase(), value]));
    if (delayedPath && new URL(request.url).pathname === delayedPath && headers.rsc === "1" && (delayPrefetch || !headers["next-router-prefetch"])) {
      delayedRequests++;
      const timer = setTimeout(() => {
        timers.delete(timer);
        send("Fetch.continueRequest", { requestId }).catch(() => {});
      }, 1100);
      timers.add(timer);
    } else send("Fetch.continueRequest", { requestId }).catch(() => {});
  }
};
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(expression, timeout = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(`Boolean(${expression})`)) return;
    await wait(25);
  }
  throw new Error(`Timed out: ${expression}`);
}
async function open(path) {
  await send("Page.navigate", { url: base + path });
  await until("document.querySelector('h1') && !document.querySelector('[data-route-loading]')");
  await until("(()=>{const a=document.querySelector('.site-header a');return a&&Object.keys(a).some(k=>k.startsWith('__reactProps')&&typeof a[k]?.onClick==='function')})()");
  await wait(150);
  await evaluate("document.documentElement.style.scrollBehavior='auto'");
}
async function click(selector, modifiers = 0) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})`);
  await wait(60);
  const point = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  if (modifiers === 2) await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Control", code: "ControlLeft", windowsVirtualKeyCode: 17, modifiers });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1, modifiers });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1, modifiers });
  if (modifiers === 2) await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Control", code: "ControlLeft", windowsVirtualKeyCode: 17 });
}
async function enter(selector) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus({preventScroll:true})`);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
}
async function measureFeedback(action) {
  await evaluate(`(()=>{
    window.__navigationClick=0;window.__navigationFeedback=0;window.__navigationFeedbackStyle=null;
    document.addEventListener('click',()=>{window.__navigationClick=performance.now()},{once:true,capture:true});
    const observer=new MutationObserver(()=>{
      const line=document.querySelector('[data-navigation-progress]');
      if(window.__navigationClick&&line){
        window.__navigationFeedbackStyle={pointerEvents:getComputedStyle(line).pointerEvents,top:line.getBoundingClientRect().top,announced:[...document.querySelectorAll('[role=status]')].some(e=>e.textContent==='Loading page…')};
        requestAnimationFrame(()=>{window.__navigationFeedback=performance.now()-window.__navigationClick});observer.disconnect();
      }
    });observer.observe(document.body,{childList:true,subtree:true});
  })()`);
  await action();
  await until("window.__navigationFeedback>0");
  const delay = await evaluate("window.__navigationFeedback");
  assert.ok(delay < 200, `Feedback must appear promptly: ${delay.toFixed(1)} ms`);
  const style = await evaluate("window.__navigationFeedbackStyle");
  assert.equal(style.pointerEvents, "none");
  assert.equal(style.top, 0);
  assert.equal(style.announced, true);
  console.log(`PASS immediate feedback: ${delay.toFixed(1)} ms`);
}

try {
  await send("Runtime.enable");
  await send("Runtime.discardConsoleEntries");
  errors.length = 0;
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send("Fetch.enable", { patterns: [{ urlPattern: "*", resourceType: "Fetch", requestStage: "Request" }] });

  delayedPath = "/programs/agroecology";
  delayPrefetch = true;
  await open("/");
  await measureFeedback(() => click('a.discovery-program-card[href="/programs/agroecology"]'));
  await until("document.querySelector('h1')?.textContent==='Agroecology'");
  await until("!document.querySelector('[data-navigation-progress]')");
  delayPrefetch = false;
  console.log("PASS transformed program cards show feedback at the viewport edge");

  await open("/programs/agroecology");
  delayedPath = "/innovations";
  delayedRequests = 0;
  await measureFeedback(() => click('.overview-options a[href^="/innovations"]'));
  await until("document.querySelector('[data-route-loading]')");
  assert.equal(await evaluate("document.querySelector('[data-route-loading]').getAttribute('aria-busy')"), "true");
  assert.equal(await evaluate("[...document.querySelectorAll('.site-header .nav-active')].filter(e=>e.getClientRects().length).length"), 0);
  await until("document.querySelector('.selection-table')");
  await until("!document.querySelector('[data-navigation-progress]')");
  assert.equal(delayedRequests, 1);
  console.log("PASS route loading state hands over to destination and clears feedback");

  // Refreshing an already-current dynamic route keeps its link visible, so this
  // exercises duplicate prevention without the loading screen hiding the source.
  delayedRequests = 0;
  const currentLink = '.site-header a[href="/innovations?program=agroecology"]';
  const before = await evaluate(`document.querySelector(${JSON.stringify(currentLink)}).getBoundingClientRect().toJSON()`);
  await measureFeedback(() => enter(currentLink));
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(currentLink)}).getAttribute('aria-busy')`), "true");
  await enter(currentLink);
  await click(currentLink);
  const during = await evaluate(`document.querySelector(${JSON.stringify(currentLink)}).getBoundingClientRect().toJSON()`);
  assert.equal(during.width, before.width);
  assert.equal(during.height, before.height);
  assert.equal(during.x, before.x);
  await until("!document.querySelector('[data-navigation-progress]')");
  assert.equal(delayedRequests, 1, "Repeated mouse and keyboard activation must not request the pending destination again");
  console.log("PASS duplicate navigation blocked; keyboard focus and control dimensions preserved");

  await click('.selection-table tbody input[type="checkbox"]');
  await until("!document.querySelector('.selection-dock button.primary-button').disabled");
  delayedPath = "/dashboard";
  delayedRequests = 0;
  await evaluate(`(()=>{window.__navigationButtonDisabled=false;const b=document.querySelector('.selection-dock button.primary-button');new MutationObserver(()=>{if(b.disabled&&b.getAttribute('aria-busy')==='true')window.__navigationButtonDisabled=true}).observe(b,{attributes:true})})()`);
  await measureFeedback(() => click(".selection-dock button.primary-button"));
  await until("window.__navigationButtonDisabled");
  await until("document.querySelector('h1')?.textContent.startsWith('See the evidence')");
  await until("!document.querySelector('[data-navigation-progress]')");
  assert.equal(delayedRequests, 1);
  assert.equal(await evaluate("new URLSearchParams(location.search).getAll('study').length"), 1);
  await until("document.querySelector('[data-country=Kenya]')");
  console.log("PASS programmatic dashboard navigation keeps study selection and loads the retained map");

  await open("/programs/agroecology");
  delayedPath = "/innovations";
  await measureFeedback(() => click('.overview-options a[href^="/innovations"]'));
  await click('.site-header a[href="/about"]');
  await until("document.querySelector('h1')?.textContent==='About & methodology'");
  await wait(1300);
  assert.equal(await evaluate("location.pathname"), "/about");
  await until("!document.querySelector('[data-navigation-progress]')");
  console.log("PASS choosing another destination interrupts pending navigation without stale feedback");

  delayedPath = "";
  await open("/");
  await click('.browse-programs-button');
  await wait(800);
  assert.equal(await evaluate("location.hash"), "#programs");
  assert.equal(await evaluate("!!document.querySelector('[data-navigation-progress]')"), false);
  console.log("PASS same-page program scrolling keeps its existing behavior");

  const oldTargets = new Set((await send("Target.getTargets")).targetInfos.map(t => t.targetId));
  await click('.site-header a[href="/about"]', 2);
  let newTargets = [];
  for (let attempt = 0; attempt < 60 && !newTargets.length; attempt++) {
    await wait(50);
    newTargets = (await send("Target.getTargets")).targetInfos.filter(t => t.type === "page" && !oldTargets.has(t.targetId));
  }
  assert.equal(newTargets.length, 1);
  assert.equal(await evaluate("location.pathname"), "/");
  assert.equal(await evaluate("!!document.querySelector('[data-navigation-progress]')"), false);
  for (const tab of newTargets) await send("Target.closeTarget", { targetId: tab.targetId });
  console.log("PASS modified clicks retain native new-tab behavior");

  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await open("/programs/agroecology");
  delayedPath = "/innovations";
  await measureFeedback(() => click('.overview-options a[href^="/innovations"]'));
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-navigation-progress]'),'::after').animationName"), "none");
  await until("document.querySelector('.selection-table')");
  await until("!document.querySelector('[data-navigation-progress]')");
  console.log("PASS reduced-motion feedback stays visible without animation");
  assert.deepEqual(errors, []);
  console.log(`PASS navigation feedback regression checks: ${base}`);
} finally {
  delayedPath = "";
  await Promise.all([...timers].map(() => wait(1150)));
  await send("Fetch.disable");
  socket.close();
}

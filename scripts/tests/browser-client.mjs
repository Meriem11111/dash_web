import assert from "node:assert/strict";

export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function browserClient(base) {
  const tabs = await (await fetch("http://127.0.0.1:9223/json/list")).json();
  const target = tabs.find(tab => tab.type === "page");
  assert.ok(target, "Start an isolated Chrome instance on debugging port 9223");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const task = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) task.reject(new Error(JSON.stringify(message.error)));
      else task.resolve(message.result);
    } else for (const listener of listeners.get(message.method) ?? []) listener(message.params);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  async function evaluate(expression) {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async function until(expression, timeout = 45000) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if (await evaluate(`Boolean(${expression})`)) return;
      await wait(25);
    }
    throw new Error(`Timed out: ${expression}`);
  }
  async function open(path, ready = "document.querySelector('h1') && !document.querySelector('[data-route-loading]')") {
    const previousDocument = await evaluate("performance.timeOrigin");
    await send("Page.navigate", { url: base + path });
    await until(`performance.timeOrigin!==${previousDocument} && location.pathname===${JSON.stringify(path.split("?")[0])} && (${ready})`);
    await until("(()=>{const a=document.querySelector('.site-header a');return a&&Object.keys(a).some(k=>k.startsWith('__reactProps')&&typeof a[k]?.onClick==='function')})()");
    await wait(100);
  }
  async function click(selector) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`);
    await wait(40);
    const point = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
  }
  async function key(key, code = key) {
    const windowsVirtualKeyCode = { Escape: 27, Enter: 13, Tab: 9, " ": 32 }[key];
    await send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode });
  }
  const on = (method, listener) => { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(listener); };
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
  return { send, evaluate, until, open, click, key, on, close: () => socket.close() };
}

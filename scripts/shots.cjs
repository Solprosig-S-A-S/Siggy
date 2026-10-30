// Utilidad de verificación visual: recorre todas las pestañas y guarda capturas (CDP + Node)
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const OUT = process.argv[2];
const WIDTH = Number(process.argv[3] || 1440);
const HEIGHT = Number(process.argv[4] || 900);
fs.mkdirSync(OUT, { recursive: true });

const chrome = spawn(
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--remote-debugging-port=9333",
    "--user-data-dir=C:/Users/Administrator/AppData/Local/Temp/siggy-cdp",
    "about:blank",
  ],
  { stdio: "ignore" }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let targets;
  for (let i = 0; i < 30; i++) {
    try {
      targets = await (await fetch("http://127.0.0.1:9333/json")).json();
      if (targets.length) break;
    } catch {}
    await sleep(300);
  }
  const page = targets.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d.result);
      pending.delete(d.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res) => {
      const myId = ++id;
      pending.set(myId, res);
      ws.send(JSON.stringify({ id: myId, method, params }));
    });
  const evalJs = async (expression) =>
    (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.value;

  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: "http://localhost:5173/" });
  await sleep(3500);

  const labels = await evalJs(
    `Array.from(document.querySelectorAll('.macroprocess-nav .nav-tab-btn')).map(b => b.innerText.replace(/\\s+/g,' ').trim())`
  );
  console.log("Pestañas:", JSON.stringify(labels));

  for (let i = 0; i < labels.length; i++) {
    await evalJs(`document.querySelectorAll('.macroprocess-nav .nav-tab-btn')[${i}].click()`);
    await sleep(1200);
    const overflow = await evalJs(`(() => { const n=document.querySelector('.macroprocess-nav'); return n.scrollWidth - n.clientWidth; })()`);
    const hOverflow = await evalJs(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    const file = path.join(OUT, `${String(i).padStart(2, "0")}-${WIDTH}.png`);
    fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
    console.log(`${i}: ${labels[i]} -> navOverflow=${overflow}px pageHOverflow=${hOverflow}px`);
  }
  ws.close();
  chrome.kill();
  process.exit(0);
})().catch((e) => {
  console.error(e);
  chrome.kill();
  process.exit(1);
});


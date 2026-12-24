// node online-test.js <browser.exe> <url> <computer|phone> <label>
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const [, , exe, url, dev, label] = process.argv;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wareef-test-'));
const extra = (process.env.EXTRA || '').split(' ').filter(Boolean);
const child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1536,864', ...extra, 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const out = { label, url, dev };
const began = Date.now(); const say = (m) => console.error(((Date.now() - began) / 1000).toFixed(1) + 's ' + m);
(async () => {
  try {
    const pf = path.join(dir, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(pf); i++) await wait(200);
    await wait(300);
    const port = fs.readFileSync(pf, 'utf8').split('\n')[0];
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const jobs = new Map(); const reqs = new Map(); let t0 = null; const errors = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id) { const j = jobs.get(d.id); jobs.delete(d.id); d.error ? j[1](new Error(d.error.message)) : j[0](d.result); return; }
      const p = d.params;
      if (d.method === 'Network.requestWillBeSent') { if (t0 === null) t0 = p.timestamp; reqs.set(p.requestId, { url: p.request.url, from: p.timestamp - t0 }); }
      if (d.method === 'Network.loadingFinished') { const r = reqs.get(p.requestId); if (r) { r.to = p.timestamp - t0; r.bytes = p.encodedDataLength; } }
      if (d.method === 'Network.responseReceived') { const r = reqs.get(p.requestId); if (r) { r.first = p.timestamp - t0; r.protocol = p.response.protocol; } }
      if (d.method === 'Network.dataReceived') { const r = reqs.get(p.requestId); if (r) r.got = (r.got || 0) + p.dataLength; }
      if (d.method === 'Network.loadingFailed') { const r = reqs.get(p.requestId); if (r) { r.cut = p.timestamp - t0; } }
      if (d.method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception ? String(p.exceptionDetails.exception.description).slice(0, 200) : p.exceptionDetails.text);
    };
    const send = (method, params = {}) => new Promise((r, j) => { id += 1; jobs.set(id, [r, j]); ws.send(JSON.stringify({ id, method, params })); });
    const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(expression.slice(0, 60) + ': ' + (r.exceptionDetails.exception || {}).description); return r.result.value; };
    const until = async (e, s) => { const end = Date.now() + s * 1000; while (Date.now() < end) { if (await run(`!!(${e})`).catch(() => false)) return true; await wait(100); } return false; };
    await send('Network.enable'); await send('Runtime.enable'); await send('Page.enable');
    if (dev === 'phone') { await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true, screenWidth: 390, screenHeight: 844 }); await send('Emulation.setTouchEmulationEnabled', { enabled: true }); }
    // the pick, straight from the running site, each time it changes
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `${process.env.QUALITY ? `localStorage.setItem('site-res','${process.env.QUALITY}');` : ''}window.PICKS=[];addEventListener('DOMContentLoaded',()=>{let was='';setInterval(()=>{if(!window.SiteNet)return;const now=SiteNet.choice+'/'+SiteNet.level;if(now!==was){was=now;PICKS.push({ms:Math.round(performance.now()),choice:SiteNet.choice,level:SiteNet.level,mbps:SiteNet.mbps&&+SiteNet.mbps.toFixed(2)});}},50);});` });
    await send('Page.navigate', { url }); say('opened');
    const pick = () => run(`({choice:SiteNet.choice,level:SiteNet.level,mbpsTheSiteMeasured:SiteNet.mbps&&+SiteNet.mbps.toFixed(2)})`);
    out.startButton = await until(`window.SiteTimes&&SiteTimes.view!==null`, 180);
    out.startReadyMs = await run('SiteTimes.view'); out.pickAtStart = await pick();
    say('start ready ' + JSON.stringify(out.pickAtStart));
    if (process.env.START) {
      out.picks = await run('PICKS');
      out.files = [...reqs.values()].filter((r) => (r.got || r.bytes || 0) > 2e4 || r.cut).map((r) => `asked ${r.from.toFixed(1)} first ${r.first ? r.first.toFixed(1) : '-'} ${r.cut ? 'CUT ' + r.cut.toFixed(1) : 'in ' + (r.to ? r.to.toFixed(1) : '-')} ${((r.got || 0) / 1e6).toFixed(2)}MB ${r.protocol} ${r.url.replace(/^https?:\/\/[^/]+\//, '').split('?')[0]}`);
      await send('Browser.close').catch(() => {}); console.log(JSON.stringify(out, null, 1)); child.kill(); await wait(1500);
      try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch (e) { console.log('left behind: ' + dir); }
      process.exit();
    } await wait(500);
    await run(`window.T0=performance.now();addEventListener('site-orbit-live',()=>{window.HOUSE=Math.round(performance.now()-T0)});document.querySelector('.wx-load-play').click()`);
    await wait(1500); await run(`(document.querySelector('[data-el=introSkip]')||{click(){}}).click()`);
    await until(`!SiteGuideHooks.busy&&SiteGuideHooks.mode==='building'`, 60); await wait(1500);
    say('house view ' + JSON.stringify(await pick()));
    if (process.env.HOUSE) { await until('window.HOUSE', 100); out.houseTurnsMsAfterStart = await run('window.HOUSE||null'); say('house turns ' + out.houseTurnsMsAfterStart); }
    out.planMs = await run(`(async()=>{const t=performance.now();SiteGuideHooks.enterFloor(0);while(!(SiteGuideHooks.mode==='floor'&&!SiteGuideHooks.busy)&&performance.now()-t<90000)await new Promise(r=>setTimeout(r,30));return Math.round(performance.now()-t)})()`);
    say('plan ' + out.planMs); await wait(1000); out.rooms = [];
    for (const k of process.env.HOUSE ? [] : ['majlis', 'dining', 'kitchen']) {
      // what is really handed to the graphics card for the room, by width
      await run(`window.UP=[];window.UT=performance.now();if(!window.UW){UW=1;const p=WebGLRenderingContext.prototype,f=p.texImage2D;p.texImage2D=function(...a){const w=a.length>6?a[3]:(a[5]&&(a[5].naturalWidth||a[5].width));if(w>=1024)UP.push([Math.round(performance.now()-UT),w]);return f.apply(this,a)}}`);
      const before = reqs.size;
      const ms = await run(`(async()=>{const t=performance.now();while(SiteGuideHooks.busy||Walkthrough.busy)await new Promise(r=>setTimeout(r,30));const s=performance.now();if(SiteGuideHooks.mode==='floor')await SiteGuideHooks.enterTour('${k}');else await Walkthrough.enter('${k}');return Math.round(performance.now()-s)})()`);
      say(k + ' ' + ms); await wait(7000);
      out.rooms.push({ room: k, openMs: ms, sitesOwnTimer: await run(`(SiteTimes.rooms.filter(r=>r.room==='${k}').pop()||{}).ms`), pick: await pick(), madeForCard_msAndWidth: await run('UP'), files: [...reqs.values()].slice(0).filter((r) => /shots\//.test(r.url) && r.url.includes('/' + k)).map((r) => [r.url.replace(/.*shots\//, 'shots/'), r.bytes && +(r.bytes / 1e6).toFixed(2), r.to && +(r.to - r.from).toFixed(1) + ' s']) });
    }
    out.picks = await run('PICKS'); out.pickAtEnd = await pick(); out.errors = errors;
    out.gpu = await run(`(()=>{const g=document.createElement('canvas').getContext('webgl');const e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):''})()`);
    out.screen = await run('[innerWidth,innerHeight,devicePixelRatio,navigator.deviceMemory,document.getElementById("tour-view").height]');
    out.biggest = [...reqs.values()].filter((r) => r.bytes > 1e5 && /wareef|127\.0/.test(r.url)).map((r) => `${r.from.toFixed(1)}-${r.to.toFixed(1)}s ${(r.bytes / 1e6).toFixed(2)}MB ${r.url.replace(/^https?:\/\/[^/]+\//, '').split('?')[0]}`);
    out.totalMB = +([...reqs.values()].reduce((s, r) => s + (r.bytes || 0), 0) / 1e6).toFixed(1);
    await send('Browser.close').catch(() => {});
  } catch (e) { out.failed = String(e.stack || e).slice(0, 500); }
  console.log(JSON.stringify(out, null, 1));
  child.kill(); await wait(1500); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch (e) { console.log('left behind: ' + dir); }
  process.exit();
})();

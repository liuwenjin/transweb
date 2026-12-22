// CDP screenshot + assertion runner against an already-running Chrome (--remote-debugging-port).
// usage: node shot.js <url> <out.png> [width] [height] [scale] [mobile 0|1] [evalFile.js] [waitMs]
const WebSocket = require('ws');
const fs = require('fs');
const http = require('http');

const PORT = Number(process.env.CDP_PORT || 9223);

function getJson(route, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: route, method }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(new Error('bad json: ' + d.slice(0, 200))); } });
    });
    req.on('error', reject);
    req.end();
  });
}

(async () => {
  const [url, out, width = '390', height = '844', scale = '2', mobile = '1', evalFile, waitMs = '2500'] = process.argv.slice(2);
  if (!url || !out) throw new Error('usage: node shot.js <url> <out.png> [w] [h] [scale] [mobile] [evalFile] [waitMs]');

  const target = await getJson('/json/new?about:blank', 'PUT');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const events = [];
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails || {};
      events.push('EXCEPTION: ' + (d.exception && d.exception.description || d.text));
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      events.push('CONSOLE.ERROR: ' + msg.params.args.map((a) => a.value || a.description || '').join(' '));
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      events.push('LOG.ERROR: ' + msg.params.entry.text);
    }
  });
  await new Promise((r) => ws.on('open', r));

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: Number(width), height: Number(height), deviceScaleFactor: Number(scale), mobile: mobile === '1'
  });
  await send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, Number(waitMs)));
  await send('Runtime.evaluate', { expression: 'document.fonts && document.fonts.ready', awaitPromise: true }).catch(() => {});

  const state = await send('Runtime.evaluate', {
    expression: 'JSON.stringify({ready: document.readyState, title: document.title, innerWidth: innerWidth, scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight, styles: document.styleSheets.length, styleRules: Array.from(document.styleSheets).reduce((n,s)=>{try{return n+(s.cssRules?s.cssRules.length:0)}catch(e){return n}},0)})',
    returnByValue: true
  });
  console.log('STATE ' + state.result.value);

  if (evalFile && fs.existsSync(evalFile)) {
    const expr = fs.readFileSync(evalFile, 'utf8');
    const r = await send('Runtime.evaluate', { expression: '(async()=>{' + expr + '})()', awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) console.log('EVAL EXCEPTION: ' + JSON.stringify(r.exceptionDetails).slice(0, 500));
    else console.log('EVAL_RESULT ' + JSON.stringify(r.result.value));
  }

  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log('SHOT ' + out + ' bytes=' + fs.statSync(out).size);
  if (events.length) console.log('PAGE_ERRORS\n' + events.join('\n'));
  await send('Target.closeTarget', { targetId: target.id }).catch(() => {});
  ws.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });

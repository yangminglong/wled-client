// Test der Schatten-Engine (src/main/shadow.ts) gegen ein nachgebautes Gerät — keine Lampe, kein Netz.
//   npm run test:shadow
// Bündelt die Engine aus den Quellen und lässt sie in einem unsichtbaren Electron-Fenster die Seiten eines
// kleinen Nachbaus der WLED-Einstellungsseiten bedienen (gleiche Feldnamen und Seitenfunktionen wie die
// Firmware: addLEDs, addBtn, addWiFi, aR, addPanels, gen). Geprüft wird, was das Gerät beim Speichern
// bekommt — vor allem, dass Strukturänderungen (Ausgang an-/abhängen, Panels füllen) genau einmal ankommen,
// egal ob die Engine ihre Seite dafür neu laden musste oder nicht.

import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
/** Kein Schritt darf den Lauf unbegrenzt aufhalten. */
const WATCHDOG_MS = 90_000;

const harnessAt = process.argv.indexOf('--harness');
if (process.versions.electron && harnessAt > 0) {
  // Kein await auf der obersten Ebene: Electron meldet „ready“ erst, wenn das Einstiegsmodul fertig geladen
  // ist — ein top-level await auf app.whenReady() würde sich damit selbst blockieren.
  void harness(process.argv[harnessAt + 1]).catch(async (err) => {
    console.error('Abbruch im Test:', err);
    (await import('electron')).app.exit(1);
  });
} else {
  const work = mkdtempSync(path.join(tmpdir(), 'wled-shadow-test-'));
  await build({
    stdin: {
      contents: "export { ShadowEngine } from './src/main/shadow.ts'; export { recordOp } from './src/shared/settings-shadow.ts';",
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    external: ['electron'],
    outfile: path.join(work, 'engine.mjs'),
    logLevel: 'warning',
  });
  await build({
    entryPoints: [path.join(root, 'src/preload/shadow-preload.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: path.join(work, 'shadow-preload.cjs'),
    logLevel: 'warning',
  });
  const { default: electronPath } = await import('electron');
  const env = { ...process.env };
  // Auch ein leerer Wert macht aus Electron ein bloßes Node — die Variable muss weg.
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electronPath, [fileURLToPath(import.meta.url), '--harness', work], { stdio: ['ignore', 'inherit', 'inherit'], env });
  const watchdog = setTimeout(() => {
    console.log(`Abbruch: Der Test läuft länger als ${WATCHDOG_MS / 1000} s`);
    child.kill();
    process.exitCode = 2;
  }, WATCHDOG_MS);
  const code = await new Promise((resolve) => child.on('exit', (c, signal) => resolve(c ?? (signal ? 1 : 0))));
  clearTimeout(watchdog);
  let results = [];
  try {
    results = JSON.parse(readFileSync(path.join(work, 'result.json'), 'utf8'));
  } catch {
    console.log('Abbruch: Die Engine hat kein Ergebnis geschrieben.');
    process.exitCode = 2;
  }
  rmSync(work, { recursive: true, force: true });
  for (const r of results) console.log(`${r.ok ? '  ok' : 'FEHL'}  ${r.name}${r.ok ? '' : `\n       ${r.detail}`}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} Szenarien bestanden`);
  if (!process.exitCode) process.exitCode = failed ? 1 : 0;
}

// ------------------------------------------------------------------ Nachbau des Geräts

const HEAD = '<!doctype html><html lang="en"><head><meta charset="utf-8">';
/** Antwortseite der Firmware (msg.htm): Überschrift, Erläuterung, Sprung zurück nach einer Sekunde. */
const message = (title) => `${HEAD}<title>WLED Message</title></head><body><h2>${title}</h2>Redirecting...<script>setTimeout(function () { window.location = '/settings'; }, 1000);</script></body></html>`;
/** PIN-Seite der Firmware: HTTP 401, lädt kein Konfigurationsskript. */
const PIN_PAGE = `${HEAD}<title>PIN required</title></head><body><form id="form_s" name="Sf" method="post"><input type="password" name="PIN" maxlength="4"></form></body></html>`;
/** Wie in den Firmware-Seiten: Grundfunktionen und das asynchron geladene Konfigurationsskript (füllt das Formular). */
const HELPERS = `
var d = document;
function gId(i) { return d.getElementById(i); }
function cE(n) { return d.createElement(n); }
function chrID(i) { return String.fromCharCode((i < 10 ? 48 : 55) + i); }
function loadSettings(p) { var s = cE('script'); s.src = '/settings/s.js?p=' + p; document.body.appendChild(s); }
`;

const LED_PAGE = `${HEAD}<title>LED Settings</title></head><body>
<form id="form_s" name="Sf" method="post" action="/settings/leds">
<input type="checkbox" name="AS" onchange="localStorage.setItem('ASc',this.checked);UI()">
<input type="number" name="MA" min="250" max="65000" value="850">
<input type="checkbox" name="ABL" checked>
<input type="number" name="FR" min="1" max="120" value="42">
<input type="checkbox" id="si" onchange="tglSi(this.checked)">
<div id="mLC"></div>
<div id="btns"></div>
<div id="coms"></div>
</form>
<script>
${HELPERS}
var customStarts = false;
if (localStorage.getItem('ASc') === 'true') d.Sf.AS.checked = true;
function UI() {
  d.Sf.FR.disabled = !d.Sf.AS.checked;
  d.Sf.querySelectorAll('#mLC [name^=LD]').forEach(function (el) { el.disabled = !d.Sf.AS.checked; });
}
function addLEDs(n, init) {
  var o = d.querySelectorAll('#mLC .iST'), f = gId('mLC'), i = o.length, s = chrID(i);
  if ((n == 1 && i >= 36) || (n == -1 && i == 0)) return;
  if (n == 1) {
    f.insertAdjacentHTML('beforeend', '<div class="iST">' + (i + 1) + ':'
      + '<select name="LT' + s + '" onchange="UI(true)"><option value="22">WS281x</option><option value="82">On/Off</option><option value="71">DDP (network)</option></select>'
      + '<input type="number" name="LC' + s + '" min="1" max="2048" value="1" oninput="UI()">'
      + '<input type="number" name="LS' + s + '" class="starts" min="0" max="8191" value="0" required oninput="UI()">'
      + '<input type="number" name="LD' + s + '" value="0">'
      + '<input type="number" name="L0' + s + '" required class="s" value="-1" onchange="UI();pinUpd(this)">'
      + '<input type="number" name="L1' + s + '" class="s" value="-1" onchange="UI()">'
      + '</div>');
  }
  if (n == -1) o[--i].remove();
  UI();
}
function pinUpd(e) {}
function tglSi(cs) { customStarts = cs; UI(); }
function addBtn(i, p, t) {
  gId('btns').insertAdjacentHTML('beforeend', '<div>#' + i + ' GPIO: <input type="number" name="BT' + chrID(i) + '" min="-1" max="40" value="' + p + '">'
    + '<select name="BE' + chrID(i) + '"><option value="0"' + (t == 0 ? ' selected' : '') + '>Disabled</option><option value="2"' + (t == 2 ? ' selected' : '') + '>Pushbutton</option></select></div>');
  UI();
}
function remBtn() { var b = gId('btns'); if (b.children.length <= 1) return; b.lastElementChild.remove(); }
function addCOM() {
  var s = chrID(d.querySelectorAll('.com_entry').length);
  gId('coms').insertAdjacentHTML('beforeend', '<div class="com_entry"><input type="number" name="XS' + s + '" value="0"><input type="number" name="XC' + s + '" value="1"></div>');
}
function remCOM() { var e = d.querySelectorAll('.com_entry'); if (e.length < 1) return; e[e.length - 1].remove(); }
// Wie trySubmit() der Firmware: fehlt einem digitalen Ausgang der Daten-Pin, wird ohne Meldung abgelehnt.
function pinsOK() {
  var ok = true;
  d.Sf.querySelectorAll('#mLC input[name^=L0]').forEach(function (el) {
    var n = el.name.substring(2, 3), t = parseInt(d.Sf['LT' + n].value, 10);
    if (t === 71) return;
    if (el.value === '' || el.value === '-1') { el.focus(); ok = false; }
  });
  return ok;
}
function trySubmit(e) {
  e.preventDefault();
  if (!pinsOK()) { e.stopPropagation(); return false; }
  if (d.Sf.checkValidity()) d.Sf.submit();
}
d.Sf.addEventListener('submit', trySubmit);
window.addEventListener('load', function () { loadSettings(2); });
</script></body></html>`;

const WIFI_PAGE = `${HEAD}<title>WiFi Settings</title></head><body>
<form id="form_s" name="Sf" method="post" action="/settings/wifi">
<div id="wifi_entries"></div>
<input type="checkbox" name="RE" onchange="tE()">
<input type="text" name="CM" maxlength="32" value="wled">
<div id="rml"></div>
</form>
<script>
${HELPERS}
var maxNetworks = 4, rC = 0;
function addWiFi(ssid, pass, bssid) {
  ssid = ssid || ''; pass = pass || ''; bssid = bssid || '';
  var i = gId('wifi_entries').childNodes.length;
  if (i >= maxNetworks) return;
  var h = '<div id="net' + i + '"><input type="text" name="CS' + i + '" maxlength="32" value="' + ssid + '"' + (i > 0 ? ' required' : '') + '>'
    + '<input type="password" name="PW' + i + '" maxlength="64" value="' + pass + '">'
    + '<input type="text" name="BS' + i + '" maxlength="12" value="' + bssid + '">';
  for (var k = 0; k < 4; k++) h += '<input name="IP' + i + k + '" type="number" class="s" min="0" max="255" value="0" required>';
  gId('wifi_entries').insertAdjacentHTML('beforeend', h + '</div>');
}
function remWiFi() { var e = gId('wifi_entries').children; if (e.length < 2) return; e[e.length - 1].remove(); }
function tE() {}
function rstR() { gId('rml').innerHTML = ''; }
function aR(id, mac) {
  if (!/^[0-9A-F]{12}$/i.test(mac)) return;
  var inputs = d.querySelectorAll('#rml input');
  for (var k = 0; k < inputs.length; k++) if (inputs[k].value === mac) return;
  var r = cE('div'), i = cE('input');
  i.type = 'text'; i.name = id; i.value = mac;
  r.appendChild(i); gId('rml').appendChild(r); rC++;
}
// Wie die Firmware: das Konfigurationsskript kommt erst nach dem load-Ereignis
window.addEventListener('load', function () { loadSettings(1); });
</script></body></html>`;

const TWO_D_PAGE = `${HEAD}<title>2D Configuration</title></head><body>
<form id="form_s" name="Sf" method="post" action="/settings/2D">
<select id="somp" name="SOMP"><option value="0">1D</option><option value="1">2D</option></select>
<div id="mpdiv">
<input name="MPC" type="number" min="1" max="64" value="1" oninput="addPanels();UI();">
<input name="PW" type="number" min="1" max="128" value="8"> x <input name="PH" type="number" min="1" max="128" value="8">
<input name="MPH" type="number" min="1" max="8" value="1"> <input name="MPV" type="number" min="1" max="8" value="1">
<select name="PB"><option value="0">Top</option><option value="1">Bottom</option></select>
<select name="PR"><option value="0">Left</option><option value="1">Right</option></select>
<select name="PV"><option value="0">Horizontal</option><option value="1">Vertical</option></select>
<input type="checkbox" name="PS">
<div id="panels"></div>
</div>
</form>
<script>
${HELPERS}
var Sf = d.getElementById('form_s'), maxPanels = 64;
function UI() {}
function addPanel(i) {
  i = i || 0;
  var p = gId('panels');
  if (p.children.length >= maxPanels) return;
  var pw = parseInt(Sf.PW.value), ph = parseInt(Sf.PH.value);
  p.insertAdjacentHTML('beforeend', '<div id="pnl' + i + '">'
    + '<select name="P' + i + 'B" oninput="UI()"><option value="0">Top</option><option value="1">Bottom</option></select>'
    + '<select name="P' + i + 'R" oninput="UI()"><option value="0">Left</option><option value="1">Right</option></select>'
    + '<select name="P' + i + 'V" oninput="UI()"><option value="0">Horizontal</option><option value="1">Vertical</option></select>'
    + '<input type="checkbox" name="P' + i + 'S" oninput="UI()">'
    + '<input name="P' + i + 'W" type="number" min="1" max="255" value="' + pw + '" oninput="UI()">'
    + '<input name="P' + i + 'H" type="number" min="1" max="255" value="' + ph + '" oninput="UI()">'
    + '<input name="P' + i + 'X" type="number" min="0" max="255" value="0" oninput="UI()">'
    + '<input name="P' + i + 'Y" type="number" min="0" max="255" value="0" oninput="UI()"></div>');
}
function remPanel() { var p = gId('panels').children, i = p.length; if (i <= 1) return; p[i - 1].remove(); }
function resetPanels() { Sf.MPC.value = 1; var e = gId('panels').children; for (var i = e.length; i > 0; i--) e[i - 1].remove(); }
function addPanels() {
  var c = parseInt(Sf.MPC.value), i = gId('panels').children.length;
  if (i < c) for (var j = i; j < c; j++) addPanel(j);
  if (i > c) for (var k = i; k > c; k--) remPanel();
}
// Wie gen() der Firmware: liest die Generatorfelder aus dem Formular und legt danach die Panels an.
function gen() {
  resetPanels();
  var pansH = parseInt(Sf.MPH.value), pansV = parseInt(Sf.MPV.value), c = pansH * pansV;
  Sf.MPC.value = c;
  var ps = Sf.PS.checked, pv = Sf.PV.value === '1', pb = Sf.PB.value === '1', pr = Sf.PR.value === '1';
  var pw = parseInt(Sf.PW.value), ph = parseInt(Sf.PH.value);
  var h = pv ? pansV : pansH, v = pv ? pansH : pansV;
  for (var j = 0, p = 0; j < v; j++) {
    for (var i = 0; i < h; i++, p++) {
      addPanel(p);
      var y = (pv ? pr : pb) ? v - j - 1 : j, x = (pv ? pb : pr) ? h - i - 1 : i;
      x = ps && j % 2 ? h - x - 1 : x;
      Sf['P' + p + 'X'].value = (pv ? y : x) * pw;
      Sf['P' + p + 'Y'].value = (pv ? x : y) * ph;
      Sf['P' + p + 'W'].value = pw;
      Sf['P' + p + 'H'].value = ph;
    }
  }
  UI();
}
window.addEventListener('load', function () { loadSettings(10); });
</script></body></html>`;

/** Konfigurationsskript je Seite (s.js): füllt das Formular mit dem, was das Gerät gespeichert hat. */
const SETTINGS_JS = {
  2: (cfg) => `(function () {
  var buses = ${JSON.stringify(cfg.leds.buses)}, buttons = ${JSON.stringify(cfg.leds.buttons)};
  buses.forEach(function (b, i) { addLEDs(1, true); var s = chrID(i); d.Sf['LT' + s].value = String(b.type); d.Sf['LC' + s].value = String(b.count); d.Sf['LS' + s].value = String(b.start); d.Sf['L0' + s].value = String(b.pins[0]); });
  buttons.forEach(function (b, i) { addBtn(i, b.pin, b.type); });
  UI();
})();`,
  1: (cfg) => `(function () {
  rstR();
  ${JSON.stringify(cfg.wifi.nets)}.forEach(function (n) { addWiFi(n.ssid, n.pass, ''); });
  rC = ${JSON.stringify(cfg.wifi.remotes.length)};
  ${JSON.stringify(cfg.wifi.remotes)}.forEach(function (mac, i) { aR('RM' + i, mac); });
})();`,
  10: (cfg) => `(function () {
  Sf.SOMP.value = '1';
  Sf.MPC.value = '${cfg.twoD.panels.length}';
  ${JSON.stringify(cfg.twoD.panels)}.forEach(function (p, i) {
    addPanel(i);
    Sf['P' + i + 'B'].value = String(p.b); Sf['P' + i + 'R'].value = String(p.r); Sf['P' + i + 'V'].value = String(p.v); Sf['P' + i + 'S'].checked = !!p.s;
    Sf['P' + i + 'W'].value = String(p.w); Sf['P' + i + 'H'].value = String(p.h); Sf['P' + i + 'X'].value = String(p.x); Sf['P' + i + 'Y'].value = String(p.y);
  });
  UI();
})();`,
};

const bus = (count, pin) => ({ type: 22, count, start: 0, pins: [pin] });
const deviceWith = (buses) => ({
  leds: { buses, buttons: [{ pin: 0, type: 0 }] },
  wifi: { nets: [{ ssid: 'Home', pass: '' }], remotes: [] },
  twoD: { panels: [{ b: 0, r: 0, v: 0, s: 0, w: 8, h: 8, x: 0, y: 0 }] },
});
const ONE_BUS = deviceWith([bus(30, 2)]);
const TWO_BUSES = deviceWith([bus(30, 2), bus(10, 3)]);

/** Der Nachbau: drei Einstellungsseiten, ein Konfigurationsskript je Seite, und ein Zähler für das, was per POST ankommt. */
function startDevice() {
  const state = { cfg: ONE_BUS, posts: [], loads: {}, locked: false };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://device');
    const page = url.pathname.split('/').pop();
    const send = (code, type, body) => {
      res.writeHead(code, { 'content-type': type });
      res.end(body);
    };
    if (req.method === 'POST') {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const title = { leds: 'LED', wifi: 'WiFi', '2D': '2D' }[page];
        if (!title) return send(404, 'text/plain', 'not found');
        state.posts.push({ page, body: Object.fromEntries(new URLSearchParams(raw)) });
        send(200, 'text/html', message(`${title} settings saved.`));
      });
      return;
    }
    if (state.locked && url.pathname.startsWith('/settings/') && !url.pathname.includes('s.js')) return send(401, 'text/html', PIN_PAGE);
    if (url.pathname.startsWith('/settings/s.js')) return send(200, 'application/javascript', SETTINGS_JS[url.searchParams.get('p')](state.cfg));
    const html = { leds: LED_PAGE, wifi: WIFI_PAGE, '2D': TWO_D_PAGE }[page];
    if (!html) return send(404, 'text/plain', 'not found');
    state.loads[page] = (state.loads[page] ?? 0) + 1;
    send(200, 'text/html', html);
  });
  return { server, state };
}

// ------------------------------------------------------------------ Szenarien (laufen in Electron)

async function harness(work) {
  const { app } = await import('electron');
  const { ShadowEngine, recordOp } = await import(pathToFileURL(path.join(work, 'engine.mjs')).href);
  app.setPath('userData', path.join(work, 'user-data'));
  app.disableHardwareAcceleration();
  // Tray-App wie das Original: schließt die Engine ihr Fenster, endet damit nicht der Prozess.
  app.on('window-all-closed', () => {});
  await app.whenReady();
  const { server, state } = startDevice();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const host = `127.0.0.1:${server.address().port}`;
  const preload = path.join(work, 'shadow-preload.cjs');
  const results = [];
  const check = (cond, what) => {
    if (!cond) throw new Error(what);
  };
  const busesOf = (r) => (r.ok ? r.snapshot.rows.bus.length : -1);
  /** Liest Feldwerte aus einem Snapshot so, wie die Oberfläche sie der Engine meldet. */
  const valueIn = (snap) => (name) => (Array.isArray(snap.fields[name]?.v) ? '' : String(snap.fields[name]?.v ?? ''));
  const lastPost = () => state.posts.at(-1)?.body ?? {};
  const ADD = { op: 'rows', list: 'bus', delta: 1 };
  const REMOVE = { op: 'rows', list: 'bus', delta: -1 };
  const NET = { op: 'rows', list: 'net', delta: 1 };
  const outputs = (body) => Object.keys(body).filter((k) => /^LT/.test(k)).join(',');

  /** Eigenes Gerät, eigene Engine und eigene Sitzung je Szenario (die Seiten merken sich „erweiterte Einstellungen“ im Seitenspeicher). */
  const scenario = async (name, cfg, run) => {
    state.cfg = structuredClone(cfg);
    state.posts = [];
    state.loads = {};
    state.locked = false;
    const engine = new ShadowEngine({
      partition: `shadow-test-${results.length}`,
      preload,
      allowed: (target, url) => {
        try {
          return new URL(url).origin === new URL(`http://${target}`).origin;
        } catch {
          return false;
        }
      },
    });
    try {
      await run(engine);
      results.push({ name, ok: true });
    } catch (err) {
      results.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
    } finally {
      engine.destroy();
    }
  };

  await scenario('Ausgang hinzufügen und direkt speichern: kommt genau einmal an, die Seite wird nicht neu geladen', ONE_BUS, async (engine) => {
    check(busesOf(await engine.snapshot(host, 'leds')) === 1, 'ein Ausgang beim Öffnen');
    check(busesOf(await engine.edit(host, 'leds', {}, [ADD])) === 2, 'nach dem Hinzufügen zwei');
    const values = { LC1: '10', L01: '1' };
    const preview = await engine.edit(host, 'leds', values, [ADD]); // Vorschau der Eingaben
    check(busesOf(preview) === 2 && valueIn(preview.snapshot)('LC1') === '10', 'Vorschau: zwei Ausgänge, der neue 10 LEDs lang');
    check(state.loads.leds === 1, `kein Neuladen vor dem Speichern (geladen: ${state.loads.leds} mal)`);
    const saved = await engine.submit(host, 'leds', values, [ADD]);
    check(saved.ok, `Speichern erfolgreich (${JSON.stringify(saved)})`);
    const body = lastPost();
    check(body.LT1 !== undefined && body.LT2 === undefined, `genau zwei Ausgänge gesendet (${outputs(body)})`);
    check(body.LC1 === '10' && body.L01 === '1', 'die Eingaben des neuen Ausgangs sind dabei');
  });

  await scenario('Ausgang hinzufügen, andere Seite öffnen, dann speichern: die Historie läuft auf der neu geladenen Seite genau einmal', ONE_BUS, async (engine) => {
    await engine.snapshot(host, 'leds');
    await engine.edit(host, 'leds', {}, [ADD]);
    await engine.snapshot(host, 'wifi'); // Tab-Wechsel: das gemeinsame Fenster zeigt jetzt WLAN
    const values = { LC1: '10', L01: '1' };
    const saved = await engine.submit(host, 'leds', values, [ADD]);
    check(saved.ok, `Speichern erfolgreich (${JSON.stringify(saved)})`);
    const body = lastPost();
    check(body.LT1 !== undefined && body.LT2 === undefined, `genau zwei Ausgänge gesendet (${outputs(body)})`);
    check(body.LC1 === '10' && body.L01 === '1', 'die Eingaben des neuen Ausgangs sind dabei');
    check(state.loads.leds === 2, `die LED-Seite wurde einmal neu geladen (${state.loads.leds} mal)`);
  });

  await scenario('Ausgang entfernen und speichern: nur dieser eine ist weg', TWO_BUSES, async (engine) => {
    check(busesOf(await engine.snapshot(host, 'leds')) === 2, 'zwei Ausgänge beim Öffnen');
    check(busesOf(await engine.edit(host, 'leds', {}, [REMOVE])) === 1, 'nach dem Entfernen einer');
    const saved = await engine.submit(host, 'leds', {}, [REMOVE]);
    check(saved.ok, `Speichern erfolgreich (${JSON.stringify(saved)})`);
    const body = lastPost();
    check(body.LT0 !== undefined && body.LT1 === undefined, `ein Ausgang gesendet (${outputs(body)})`);
    check(body.LC0 === '30', 'der verbleibende ist der erste');
  });

  await scenario('Vorschau und Speichern nach einem Struktureingriff: dieselbe Historie wird nicht noch einmal ausgeführt', ONE_BUS, async (engine) => {
    await engine.snapshot(host, 'leds');
    check(busesOf(await engine.edit(host, 'leds', {}, [ADD])) === 2, 'ein Ausgang hinzugefügt');
    const values = { LC1: '10', L01: '1' };
    // Jede weitere Anforderung der Oberfläche trägt die ganze Historie — Vorschau und Speichern ebenso
    const preview = await engine.edit(host, 'leds', values, [ADD]);
    check(busesOf(preview) === 2, `weiterhin zwei Ausgänge (${busesOf(preview)})`);
    check(state.loads.leds === 1, `ohne Neuladen (${state.loads.leds} mal)`);
    const saved = await engine.submit(host, 'leds', values, [ADD]);
    check(saved.ok, `Speichern erfolgreich (${JSON.stringify(saved)})`);
    const body = lastPost();
    check(body.LT1 !== undefined && body.LT2 === undefined, `genau zwei Ausgänge gesendet (${outputs(body)})`);
    check(body.LC1 === '10' && body.L01 === '1', 'die Eingaben des neuen Ausgangs sind dabei');
  });

  await scenario('Die geforderte Historie ist kürzer als das, was die Seite hat: neu laden', ONE_BUS, async (engine) => {
    await engine.snapshot(host, 'leds');
    check(busesOf(await engine.edit(host, 'leds', {}, [ADD, ADD])) === 3, 'zwei Ausgänge hinzugefügt');
    const two = await engine.edit(host, 'leds', {}, [ADD]);
    check(busesOf(two) === 2, `die Seite entspricht wieder der Historie (${busesOf(two)})`);
    check(state.loads.leds === 2, `dafür neu geladen (${state.loads.leds} mal)`);
  });

  await scenario('Vom Gerät abgelehnt (der neue Ausgang hat keinen Pin), dann ergänzt: genau zwei Ausgänge', ONE_BUS, async (engine) => {
    await engine.snapshot(host, 'leds');
    await engine.edit(host, 'leds', {}, [ADD]);
    const first = await engine.submit(host, 'leds', {}, [ADD]);
    check(!first.ok && first.result?.failure === 'unknown', `abgelehnt (${JSON.stringify(first)})`);
    check(state.posts.length === 0, 'nichts gesendet');
    await engine.edit(host, 'leds', { L01: '1' }, [ADD]);
    const second = await engine.submit(host, 'leds', { L01: '1' }, [ADD]);
    check(second.ok, `Speichern erfolgreich (${JSON.stringify(second)})`);
    check(lastPost().LT1 !== undefined && lastPost().LT2 === undefined, `genau zwei Ausgänge gesendet (${outputs(lastPost())})`);
    check(state.loads.leds === 1, `die Seite blieb geladen (${state.loads.leds} mal)`);
  });

  await scenario('Erweiterte Einstellungen: das Umschalten überlebt einen Seitenwechsel, das Feld kommt mit', ONE_BUS, async (engine) => {
    await engine.snapshot(host, 'leds');
    const ops = [{ op: 'advanced', on: true }];
    await engine.edit(host, 'leds', {}, ops);
    await engine.edit(host, 'leds', { FR: '60' }, ops);
    await engine.snapshot(host, 'wifi');
    const saved = await engine.submit(host, 'leds', { FR: '60' }, ops);
    check(saved.ok, `Speichern erfolgreich (${JSON.stringify(saved)})`);
    check(lastPost().FR === '60', `FR=60 gesendet (${lastPost().FR})`);
  });

  await scenario('WLAN hinzufügen: ein leeres Pflichtfeld wird abgelehnt und markiert, dann gespeichert', ONE_BUS, async (engine) => {
    const open = await engine.snapshot(host, 'wifi');
    check(open.snapshot.rows.net.length === 1, 'ein Netzwerk beim Öffnen');
    const added = await engine.edit(host, 'wifi', {}, [NET]);
    check(added.snapshot.rows.net.length === 2, 'zwei Netzwerke');
    const first = await engine.submit(host, 'wifi', {}, [NET]);
    check(!first.ok && first.result?.failure === 'invalid', `abgelehnt (${JSON.stringify(first)})`);
    check((first.result.invalid ?? []).some((i) => i.name === 'CS1'), 'der Netzwerkname ist als ungültig gemeldet');
    check(state.posts.length === 0, 'nichts gesendet');
    // Die Oberfläche übernimmt nach einer Ablehnung den Stand der Seite — mit derselben Historie
    const resync = await engine.edit(host, 'wifi', {}, [NET]);
    check(resync.ok && resync.snapshot.rows.net.length === 2 && state.loads.wifi === 1, `Stand übernehmen ohne Neuladen (Laden: ${JSON.stringify(state.loads)})`);
    await engine.edit(host, 'wifi', { CS1: 'Guest' }, [NET]);
    const second = await engine.submit(host, 'wifi', { CS1: 'Guest' }, [NET]);
    check(second.ok && second.result?.effect === 'reconnect', `gespeichert, Neuanmeldung angekündigt (${JSON.stringify(second)})`);
    check(lastPost().CS1 === 'Guest', `CS1=Guest gesendet (${lastPost().CS1})`);
  });

  await scenario('2D füllen nach einem Seitenwechsel: die Generatorparameter kommen mit dem Befehl', ONE_BUS, async (engine) => {
    await engine.snapshot(host, '2D');
    const edited = await engine.edit(host, '2D', { PW: '16', PH: '16', MPH: '2' }, []);
    const fill = recordOp('2D', { op: 'generate' }, valueIn(edited.snapshot));
    const live = await engine.edit(host, '2D', {}, [fill]);
    check(live.snapshot.rows.panel.length === 2 && valueIn(live.snapshot)('P1W') === '16', 'live: zwei Panels, 16 breit');
    await engine.snapshot(host, 'leds');
    const saved = await engine.submit(host, '2D', { PW: '16', PH: '16', MPH: '2' }, [fill]);
    check(saved.ok, `Speichern erfolgreich (${JSON.stringify(saved)})`);
    const body = lastPost();
    check(body.P0W === '16' && body.P1W === '16' && body.P1H === '16' && body.MPC === '2', `Panels wie live erzeugt (${JSON.stringify(body)})`);
  });

  await scenario('2D Panel hinzufügen nach einem Seitenwechsel: Panelzahl und Panelmaße kommen mit', ONE_BUS, async (engine) => {
    await engine.snapshot(host, '2D');
    const edited = await engine.edit(host, '2D', { PW: '16', PH: '16' }, []);
    const add = recordOp('2D', { op: 'rows', list: 'panel', delta: 1 }, valueIn(edited.snapshot));
    const live = await engine.edit(host, '2D', {}, [add]);
    check(live.snapshot.rows.panel.length === 2 && valueIn(live.snapshot)('P1W') === '16', 'live: zwei Panels, das neue 16 breit');
    await engine.snapshot(host, 'wifi');
    const saved = await engine.submit(host, '2D', { PW: '16', PH: '16' }, [add]);
    check(saved.ok, `Speichern erfolgreich (${JSON.stringify(saved)})`);
    const body = lastPost();
    check(body.P0W === '8' && body.P1W === '16' && body.P1H === '16' && body.MPC === '2', `das erste Panel unverändert, das neue wie live (${JSON.stringify(body)})`);
  });

  await scenario('Die Historie passt nicht zu der Seite, die die Engine hat: neu laden und alles ausführen', ONE_BUS, async (engine) => {
    await engine.snapshot(host, 'leds');
    await engine.edit(host, 'leds', {}, [{ op: 'rows', list: 'btn', delta: 1 }]); // eine Taste hinzugefügt
    // Der Aufrufer hat verworfen und macht jetzt etwas anderes: ein Farbordnungs-Override
    const r = await engine.edit(host, 'leds', {}, [{ op: 'rows', list: 'com', delta: 1 }]);
    check(r.ok && r.snapshot.rows.com.length === 1, 'ein Override');
    check(r.snapshot.rows.btn.length === 1, 'die Taste ist weg — die Seite ist frisch vom Gerät');
    check(state.loads.leds === 2, `die Seite wurde neu geladen (${state.loads.leds} mal)`);
  });

  await scenario('Das Gerät verlangt den PIN: die Engine meldet es sofort', ONE_BUS, async (engine) => {
    state.locked = true;
    const started = Date.now();
    const r = await engine.snapshot(host, 'leds');
    check(!r.ok && r.error === 'locked', `locked (${JSON.stringify(r)})`);
    check(Date.now() - started < 3000, `sofort statt nach 8 s (${Date.now() - started} ms)`);
  });

  writeFileSync(path.join(work, 'result.json'), JSON.stringify(results));
  server.close();
  app.exit(results.every((r) => r.ok) ? 0 : 1);
}

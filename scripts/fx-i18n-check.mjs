// Prüft die Übersetzung der vom Gerät gelieferten Texte (Effektnamen, Effekt-Parameter,
// Paletten) gegen die Aufzeichnung in mock/fixtures/desk bzw. gegen ein echtes Gerät.
//   npm run i18n:fx
//   npm run i18n:fx -- --device http://192.168.1.50
// Exit 1, wenn ein sichtbarer Text keine chinesische Fassung hat.

import { readFileSync } from 'node:fs';
import { FX_LABELS_ZH, FX_NAMES_ZH, FX_PALETTES_ZH } from '../src/shared/fx-zh-data.ts';

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};

const DEVICE = arg('--device');
const FIXTURE = 'mock/fixtures/desk';

async function load() {
  if (DEVICE) {
    const json = await (await fetch(`${DEVICE.replace(/\/$/, '')}/json`)).json();
    return { json, fxdata: json.fxdata ?? [] };
  }
  return {
    json: JSON.parse(readFileSync(`${FIXTURE}/json.json`, 'utf8')),
    fxdata: JSON.parse(readFileSync(`${FIXTURE}/fxdata.json`, 'utf8')),
  };
}

// Wie effectList/parseFx: Platzhalter werden nie angezeigt, '!' erbt den App-Text.
const placeholder = (n) => !n || n === '-' || n.includes('RSVD');
const clean = (n) => n.trim();

const { json, fxdata } = await load();
const names = new Set();
const labels = new Set();
const palettes = new Set();

(json.effects ?? []).forEach((name, id) => {
  if (placeholder(name)) return;
  names.add(clean(name));
  const raw = id === 0 ? ';!;' : fxdata[id];
  if (!raw) return;
  const parts = raw.split(';');
  const sl = parts[0] ? parts[0].split(',') : [];
  const co = parts[1] ? parts[1].split(',') : [];
  const pa = parts[2] ? parts[2].split(',') : [];
  sl.forEach((n) => n && n !== '!' && labels.add(clean(n)));
  co.forEach((n) => n && n !== '!' && labels.add(clean(n)));
  const pal = (pa[0] ?? '').split('=')[0];
  if (pal && pal !== '!') labels.add(clean(pal));
});

(json.palettes ?? []).forEach((name) => {
  if (!placeholder(name)) palettes.add(clean(name));
});

const check = (title, required, table) => {
  const missing = [...required].filter((k) => !(k in table));
  const extra = Object.keys(table).filter((k) => !required.has(k));
  const empty = Object.keys(table).filter((k) => !table[k] || table[k].trim() !== table[k]);
  for (const k of missing) console.log(`  fehlt (${title}):  ${JSON.stringify(k)}`);
  for (const k of extra) console.log(`  überzählig (${title}):  ${JSON.stringify(k)}`);
  for (const k of empty) console.log(`  leer/Leerraum (${title}):  ${JSON.stringify(k)}`);
  return missing.length + extra.length + empty.length;
};

console.log(
  `${names.size} Effekt-Namen, ${labels.size} Effekt-Texte, ${palettes.size} Paletten ` +
    `(${DEVICE ?? FIXTURE}); ${Object.keys(FX_NAMES_ZH).length} / ${Object.keys(FX_LABELS_ZH).length} / ${Object.keys(FX_PALETTES_ZH).length} Einträge`,
);
let problems = 0;
problems += check('Effekt-Namen', names, FX_NAMES_ZH);
problems += check('Effekt-Texte', labels, FX_LABELS_ZH);
problems += check('Paletten', palettes, FX_PALETTES_ZH);
if (!problems) console.log('Alles übersetzt.');
process.exit(problems ? 1 : 0);

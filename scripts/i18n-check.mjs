// Prüft, ob jeder übersetzbare Text (t('…') und key('…') im Code) eine englische und eine
// chinesische Fassung hat.
//   npm run i18n            Lücken und verwaiste Einträge anzeigen (Exit 1 bei Lücken)
//   npm run i18n -- --list  alle gefundenen Texte ausgeben

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { EN } from '../src/shared/i18n-en.ts';
import { ZH } from '../src/shared/i18n-zh.ts';

const ROOT = 'src';
const CALL = /\b(?:t|key)\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g;

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    // Tests (*.test.ts) enthalten keine Oberflächentexte.
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name) && !name.startsWith('i18n')) yield p;
  }
}

const found = new Map();
for (const file of files(ROOT)) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(CALL)) {
    const text = m[2].replace(/\\(['"\\])/g, '$1');
    if (!found.has(text)) found.set(text, file);
  }
}

if (process.argv.includes('--list')) {
  for (const text of [...found.keys()].sort()) console.log(text);
  process.exit(0);
}

// Platzhalter müssen in allen Sprachen gleich sein
const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

const tables = [
  { name: 'Englisch', table: EN, extra: false },
  { name: 'Chinesisch', table: ZH, extra: true },
];

let problems = 0;
console.log(
  `${found.size} Texte im Code, ${Object.keys(EN).length} englische, ${Object.keys(ZH).length} chinesische Einträge`,
);
for (const { name, table, extra } of tables) {
  const missing = [...found.keys()].filter((k) => !(k in table));
  const badVars = [...found.keys()].filter((k) => k in table && vars(k) !== vars(table[k]));
  // Einträge ohne Text im Code: nur einmal melden, die Tabellen haben dieselben Schlüssel.
  const unused = extra ? [] : Object.keys(table).filter((k) => !found.has(k));
  const over = extra ? Object.keys(table).filter((k) => !(k in EN)) : [];
  for (const k of missing) console.log(`  fehlt (${name}):  ${JSON.stringify(k)}  (${found.get(k)})`);
  for (const k of unused) console.log(`  unbenutzt:  ${JSON.stringify(k)}`);
  for (const k of over) console.log(`  überzählig (${name}):  ${JSON.stringify(k)}`);
  for (const k of badVars) console.log(`  Platzhalter (${name}): ${JSON.stringify(k)} ≠ ${JSON.stringify(table[k])}`);
  problems += missing.length + badVars.length + over.length;
}
if (!problems) console.log('Alles übersetzt.');
process.exit(problems ? 1 : 0);

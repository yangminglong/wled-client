/**
 * Schattenseiten: LED-, WLAN- und 2D-Einstellungen prüft und speichert die echte Geräteseite.
 * Der Hauptprozess lädt sie unsichtbar (siehe main/shadow.ts), liest das Formular aus und setzt
 * vor dem Abschicken nur die geänderten Felder. Name, Sichtbarkeit, Optionen und Grenzen jedes
 * Feldes kommen aus der Seite selbst; die Oberfläche liefert dazu nur die Übersetzungen.
 * Diese Datei ist reine Logik ohne Electron und bekommt ihre eigenen Tests.
 */

import { key } from './i18n';

export type ShadowPage = 'leds' | 'wifi' | '2D';
export type ShadowList = 'bus' | 'com' | 'btn' | 'net' | 'remote' | 'panel';

/** Zeilen einer Seite (Busse, Taster, Netzwerke …): Selektor des Containers im Formular. */
export const SHADOW_LISTS: Record<ShadowList, { page: ShadowPage; container: string }> = {
  bus: { page: 'leds', container: '#mLC .iST' },
  com: { page: 'leds', container: '.com_entry' },
  btn: { page: 'leds', container: '#btns > div' },
  net: { page: 'wifi', container: '#wifi_entries > div' },
  remote: { page: 'wifi', container: '#rml > div' },
  panel: { page: '2D', container: '#panels > div' },
};

export const SHADOW_PATHS: Record<ShadowPage, string> = { leds: '/settings/leds', wifi: '/settings/wifi', '2D': '/settings/2D' };

export interface ShadowOption {
  v: string;
  t: string;
  disabled?: boolean;
}

export interface ShadowField {
  /** Formularwert; bei Checkboxen '1' oder '0'. Gleichnamige Felder (Arrays) als Liste. */
  v: string | string[];
  tag: 'input' | 'select' | 'textarea';
  type: string;
  /** Weder das Feld noch ein Vorfahre ist per display:none versteckt. */
  vis: boolean;
  dis: boolean;
  req: boolean;
  min?: string;
  max?: string;
  step?: string;
  maxLen?: number;
  pattern?: string;
  opts?: ShadowOption[];
}

export interface ShadowSnapshot {
  page: ShadowPage;
  fields: Record<string, ShadowField>;
  /** Namen in Formular-Reihenfolge. */
  order: string[];
  /** Feldnamen je Zeile, in der Reihenfolge der Liste. */
  rows: Partial<Record<ShadowList, string[][]>>;
  /** Lesewerte der Seite (Speicherbelegung, IP-Adressen, Limits …). */
  meta: Record<string, string | number | boolean>;
  /** Nur LED-Seite: die auf dieser Plattform verfügbaren LED-Typen. */
  ledTypes?: Array<{ i: number; t: string; c: number; n: string }>;
}

/** Feldwerte, die ein Struktureingriff vor seiner Ausführung aus dem Formular liest (der 2D-Generator). */
export type ShadowInputs = Record<string, string>;

/** Felder des 2D-Generators: sie bestimmen, was „Füllen“ und „Panel hinzufügen“ anlegen. */
export const SHADOW_GENERATOR: readonly string[] = ['MPC', 'PW', 'PH', 'MPH', 'MPV', 'PB', 'PR', 'PV', 'PS'];

/** Struktur-Änderungen an der Schattenseite, die keinem Feld entsprechen. */
export type ShadowOp =
  | {
      op: 'rows';
      list: ShadowList;
      delta: number;
      /** 2D: Panelzahl nach dem Eingriff. Steht sie fest, hängt das Ergebnis nicht davon ab, was die Seite gerade zeigt. */
      count?: number;
      /** 2D: Werte, die die Seite zum Anlegen des Panels liest. */
      inputs?: ShadowInputs;
    }
  | { op: 'remote-add'; mac: string }
  | { op: 'remote-remove'; name: string }
  /** LED: Kontrollkästchen „Erweiterte Einstellungen anzeigen“. */
  | { op: 'advanced'; on: boolean }
  /** LED: eigene Startindizes je Bus (schaltet nur die LS…-Felder frei). */
  | { op: 'custom-starts'; on: boolean }
  /** 2D: Panel-Layout aus dem Generator füllen; `inputs` sind die Generatorfelder, die die Seite dabei liest. */
  | { op: 'generate'; inputs?: ShadowInputs };

/** Eine Strukturänderung, die Zeilen, Fernbedienungen oder Panels an- oder abhängt (und deshalb beim Speichern mitzuschicken ist). */
export const isStructuralOp = (op: ShadowOp): boolean => op.op === 'rows' || op.op === 'remote-add' || op.op === 'remote-remove' || op.op === 'generate';

/**
 * Die Strukturänderungen, die eine Seite mit den bereits ausgeführten `done` noch braucht, damit sie
 * der Historie `ops` entspricht: Ist `done` ein Anfang von `ops`, bleibt der Rest. Jeder andere Fall
 * (andere Reihenfolge, oder die Seite hat mehr, als der Aufrufer will — Abhängen lässt sich nicht
 * zurücknehmen) passt nicht: dann `null`, die Seite muss neu geladen und alles ausgeführt werden.
 */
export function pendingOps(done: readonly ShadowOp[], ops: readonly ShadowOp[]): ShadowOp[] | null {
  if (done.length > ops.length) return null;
  for (let i = 0; i < done.length; i++) if (JSON.stringify(done[i]) !== JSON.stringify(ops[i])) return null;
  return ops.slice(done.length);
}

/**
 * Hält an einem Struktureingriff fest, was die Geräteseite beim Ausführen aus ihrem Formular liest: Der
 * 2D-Generator nimmt Panelzahl, Panelmaße und Anordnung von dort, und die Panelzahl wächst relativ. So stellt
 * die Seite denselben Stand auch nach einem Neuladen her, ohne auf die Reihenfolge der Feldänderungen angewiesen zu sein.
 */
export function recordOp(page: ShadowPage, op: ShadowOp, value: (name: string) => string): ShadowOp {
  if (page !== '2D') return op;
  const inputs = Object.fromEntries(SHADOW_GENERATOR.map((name) => [name, value(name)]));
  if (op.op === 'generate') return { ...op, inputs };
  if (op.op === 'rows' && op.list === 'panel') return { ...op, count: Math.max(1, (Number(value('MPC')) || 1) + op.delta), inputs };
  return op;
}

export type ShadowChanges = Record<string, string | boolean>;
export type ShadowDiff = Record<string, string>;

/** Was die Oberfläche anders will als das Gerät: nur diese Felder werden der Seite gesetzt. */
export function shadowDiff(base: ShadowSnapshot | null, view: ShadowSnapshot | null, values: Record<string, string>): ShadowDiff {
  const out: ShadowDiff = {};
  if (!base || !view) return out;
  for (const name of view.order) {
    const ground = base.fields[name];
    const field = view.fields[name];
    if (!field || Array.isArray(field.v)) continue;
    // Neue Zeilen fehlen im Grundsnapshot. Ihr aktueller Seitenwert ist die Vergleichsbasis,
    // sonst würden Eingaben in frisch hinzugefügten Zeilen beim Speichern ausgelassen.
    const groundValue = ground && !Array.isArray(ground.v) ? ground.v : field.v;
    const want = name in values ? values[name] : groundValue;
    if (want !== groundValue) out[name] = want;
  }
  return out;
}

/**
 * Änderungen für die Vorschau: Vergleich mit dem aktuellen Seitenstand, nicht mit dem Grundsnapshot.
 * Nur so wird auch ein Rückgängigmachen zum Ursprungswert an die Geräteseite gesendet und stellt
 * deren abgeleitete Felder (z. B. ABL → MA/PPL) wieder her.
 */
export function shadowEditDiff(view: ShadowSnapshot | null, values: Record<string, string>, includeMissing = false): ShadowDiff {
  const out = shadowDiff(view, view, values);
  // Beim strukturellen Neuladen enthält view noch keine neuen Zeilen. Die Seite wendet ops zuerst
  // an; deshalb müssen auch diese vom Nutzer bereits ausgefüllten Felder mitgesendet werden.
  if (includeMissing && view) {
    for (const [name, value] of Object.entries(values)) if (!view.fields[name]) out[name] = value;
  }
  return out;
}

/** Warum die Schattenseite nicht zur Verfügung stand. */
export type ShadowLoadError = 'load' | 'locked' | 'timeout';

export interface ShadowInvalid {
  name: string;
  msg: string;
  /** validity-Flag des Browsers (valueMissing, rangeUnderflow …), um den Grund zu übersetzen. */
  kind?: string;
}

export type ShadowFailure =
  | 'alerts'
  | 'invalid'
  | 'denied'
  | 'locked'
  | 'ota-locked'
  | 'ota-password'
  | 'timeout'
  | 'load'
  | 'gone'
  | 'unknown';

export interface ShadowResult {
  ok: boolean;
  /** Überschrift der Antwortseite des Geräts (z. B. „LED settings saved.“). */
  title?: string;
  status?: number;
  /** Meldungen der Seite (Englisch, wie das Gerät sie ausgibt). */
  alerts: string[];
  invalid?: ShadowInvalid[];
  failure?: ShadowFailure;
  /** Bei Erfolg die Nebenwirkung, die das Gerät angekündigt hat. */
  effect?: 'reboot' | 'reconnect';
}

const LIST_FIELDS: Record<ShadowList, RegExp> = {
  bus: /^(?:L[0-4]|LT|LC|LD|CO|LS|CV|SL|RF|AW|WO|SP|SF|LA|MA|HS|LAsel|CBen|CBch|CBio|CBb|CBt[01][hl]|CBrst|CB[ci][0-5])[0-9A-Z]$/,
  com: /^X[SCOW][0-9A-Z]$/,
  btn: /^B[TE][0-9A-Z]$/,
  // CS, PW, BS, ET, EA, EI mit dem Index; IP, GW, SN mit Index und Oktett (IP00 … SN23)
  net: /^(?:(?:CS|PW|BS|ET|EA|EI)[0-9A-Z]|(?:IP|GW|SN)[0-9A-Z][0-9])$/,
  remote: /^RM[0-9]$/,
  panel: /^P[0-9]+[BRVSXYWH]$/,
};

const BASES: Record<ShadowPage, readonly string[]> = {
  leds: [
    'AS', 'MS', 'BF', 'ABL', 'MA', 'PPL', 'GC', 'GB', 'GV', 'CCT', 'AW', 'CR', 'IC', 'CB', 'IP', 'TT', 'IR', 'IT', 'MSO', 'RL', 'RM', 'RO',
    'RLD', 'BO', 'CA', 'BP', 'TD', 'TP', 'TH', 'TL', 'TB', 'TW', 'PB', 'FR',
    'LAsel', 'CBen', 'CBch', 'CBio', 'CBb', 'CBt0h', 'CBt0l', 'CBt1h', 'CBt1l', 'CBrst', 'CBc', 'CBi', 'LT', 'LC', 'LD', 'CO', 'LS', 'CV',
    'SL', 'RF', 'AW', 'WO', 'SP', 'SF', 'LA', 'MA', 'HS', 'L0', 'L1', 'L2', 'L3', 'L4', 'XS', 'XC', 'XO', 'XW', 'BT', 'BE',
  ],
  wifi: ['CS', 'PW', 'BS', 'ET', 'EA', 'EI', 'IP', 'GW', 'SN', 'RM', 'ETH', 'D0', 'D1', 'D2', 'D3', 'CM', 'AS', 'AH', 'AP', 'AC', 'AB', 'FG', 'WS', 'BM', 'TX', 'RE'],
  '2D': ['SOMP', 'MPC', 'PW', 'PH', 'MPH', 'MPV', 'PB', 'PR', 'PV', 'PS'],
};

/** Längster Grundname zuerst, damit `LA0` zu LA wird und `L00` zu L0. */
const BY_LENGTH: Record<ShadowPage, readonly string[]> = {
  leds: [...BASES.leds].sort((a, b) => b.length - a.length),
  wifi: [...BASES.wifi].sort((a, b) => b.length - a.length),
  '2D': [...BASES['2D']].sort((a, b) => b.length - a.length),
};

export interface ParsedName {
  base: string;
  /** Index der Zeile bzw. Oktetts; ab dem elften Eintrag ein Buchstabe (A, B …). */
  index?: string;
  sub?: string;
}

/** Zerlegt einen Formularnamen wie `LC0`, `IP03`, `CBc05` oder `P12W` in Grundname und Index. */
export function parseShadowName(page: ShadowPage, name: string): ParsedName {
  if (page === '2D') {
    const m = /^P([0-9]+)([BRVSXYWH])$/.exec(name);
    if (m) return { base: 'P', index: m[1], sub: m[2] };
  }
  // Der Name ist selbst ein Grundname („RLD“ = Relais-Verzögerung, nicht „RL“ + „D“)
  if ((BASES[page] as readonly string[]).includes(name)) return { base: name };
  const base = BY_LENGTH[page].find((b) => name.startsWith(b) && b.length < name.length) ?? name;
  const rest = name.slice(base.length);
  if (!rest) return { base };
  // `CBc`/`CBi`: erst der Kanal (0–5), dann der Bus
  if ((base === 'CBc' || base === 'CBi') && rest.length === 2 && /^[0-5][0-9A-Z]$/.test(rest)) return { base, sub: rest[0], index: rest[1] };
  if (rest.length === 1 && /[0-9A-Z]/.test(rest)) return { base, index: rest };
  if ((base === 'IP' || base === 'GW' || base === 'SN') && /^[0-9A-Z][0-9]$/.test(rest)) return { base, index: rest[0], sub: rest[1] };
  return { base: name };
}

/** Buchstabe einer Zeile im Formularnamen: 0–9, dann A–Z. */
export const chrId = (i: number): string => String.fromCharCode((i < 10 ? 48 : 55) + i);

/** Welcher Liste gehört ein Feldname zu? */
export function listShadowOf(name: string): ShadowList | null {
  for (const [list, re] of Object.entries(LIST_FIELDS) as Array<[ShadowList, RegExp]>) if (re.test(name)) return list;
  return null;
}

// ------------------------------------------------------------------ Meldungen der Geräteseite

export interface AlertInfo {
  /** Deutscher Textschlüssel (leer bei unbekanntem Text). */
  key: string;
  vars: Record<string, string>;
}

/** Übersetzt die englischen alert()-Texte der LED-Seite in einen Textschlüssel mit Platzhaltern. */
export function parseAlert(text: string): AlertInfo {
  const pinList = (m: RegExpExecArray | null): string | null => {
    if (!m) return null;
    try {
      const list: unknown = JSON.parse(m[1]);
      return Array.isArray(list) ? list.join(', ') : '';
    } catch {
      return null;
    }
  };
  let m = /^Sorry, pins (\[.*\]) can't be used\.$/.exec(text);
  let list = pinList(m);
  if (m && list !== null) return { key: key('Diese Pins können nicht verwendet werden: {pins} (reserviert oder von einem anderen Modul belegt).'), vars: { pins: list } };
  m = /^Sorry, pins (\[.*\]) are input only\.$/.exec(text);
  list = pinList(m);
  if (m && list !== null) return { key: key('Diese Pins sind nur Eingänge: {pins}.'), vars: { pins: list } };
  m = /^Pin conflict between (\w+)\/(\w+)!$/.exec(text);
  if (m) return { key: key('Pin-Konflikt zwischen {a} und {b}.'), vars: { a: m[1], b: m[2] } };
  const fixed: Array<[string, string]> = [
    ['Invalid Bus-config', key('Ungültige Bus-Konfiguration: zu viele Ausgänge auf einem Treiber oder unterschiedliche Typen im Parallelbetrieb.')],
    ['HUB75 changes require a reboot', key('HUB75-Änderungen werden erst nach einem Neustart wirksam.')],
    ["Too many LEDs! Can't handle that!", key('Zu viele LEDs! Das Gerät kann sie nicht verarbeiten.')],
    ['Memory usage is high', key('Der LED-Speicher ist stark belegt, ein Neustart wird empfohlen. Übergangszeit 0 spart Speicher.')],
    ['Loading of configuration script failed', key('Das Konfigurationsskript des Geräts konnte nicht geladen werden.')],
  ];
  for (const [en, de] of fixed) {
    if (text === en || text.startsWith(`${en}\n`)) return { key: key(de), vars: {} };
  }
  if (text.startsWith('HUB75 error: panels')) return { key: key('HUB75-Fehler: Anzahl der Panels passt nicht zu Zeilen × Spalten.'), vars: {} };
  if (text.startsWith('HUB75 error: height')) return { key: key('HUB75-Fehler: Ab einer Höhe von 64 ist nur ein einzelnes Panel erlaubt.'), vars: {} };
  if (text === 'PIN incorrect.') return { key: key('PIN falsch'), vars: {} };
  return { key: '', vars: {} };
}

export interface MessageInfo {
  ok: boolean;
  failure?: ShadowFailure;
  /** Bei Erfolg: angekündigte Nebenwirkung. */
  effect?: 'reboot' | 'reconnect';
}

/** Ordnet die Antwortseite ein, die WLED nach dem Abschicken zeigt (HTTP-Status, Überschrift, Untertitel). */
export function classifyMessage(status: number, title: string, sub: string): MessageInfo {
  const head = title.trim();
  const deny: ShadowFailure = sub.includes('PIN code')
    ? 'locked'
    : sub.includes('unlock OTA')
      ? 'ota-locked'
      : sub.includes('Password incorrect')
        ? 'ota-password'
        : 'denied';
  if (head === 'Access Denied' || head === 'Error') return { ok: false, failure: deny };
  if (head === 'PIN rejected' || status === 401) return { ok: false, failure: 'locked' };
  if (head === 'PIN accepted') return { ok: true };
  if (!/settings saved\./.test(head)) return { ok: false, failure: 'unknown' };
  if (head.startsWith('WiFi')) return { ok: true, effect: 'reconnect' };
  if (sub.includes('Rebooting')) return { ok: true, effect: 'reboot' };
  return { ok: true };
}

/** Nach einem abgelehnten Versuch kann die Seite Felder verändert haben (etwa einen Pin freigeräumt): die Oberfläche lädt dann neu. */
export const needsResync = (result: ShadowResult): boolean => !result.ok && (result.failure === 'alerts' || result.failure === 'invalid');

/** MAC-Prüfung wie die WLAN-Seite: zwölf Hex-Ziffern. */
export const isMac12 = (mac: string): boolean => /^[0-9A-Fa-f]{12}$/.test(mac);

export const normalizeMac = (mac: string): string => mac.replace(/[^0-9A-Fa-f]/g, '').toUpperCase().slice(0, 12);

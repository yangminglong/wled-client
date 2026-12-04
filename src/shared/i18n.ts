// Übersetzung nach gettext-Art: Der deutsche Text ist der Schlüssel, `EN` und `ZH` liefern
// die englische bzw. chinesische Fassung. Fehlt ein Eintrag, erscheint der deutsche Text —
// `npm run i18n` listet solche Lücken. Platzhalter: {name}.
//
// Haupt- und Renderer-Prozess haben je eine eigene Instanz dieses Moduls und setzen
// die Sprache jeweils selbst (setLanguage).

import { EN } from './i18n-en';
import { ZH } from './i18n-zh';

export type Lang = 'de' | 'en' | 'zh';
export type LanguageSetting = 'system' | Lang;

// Deutsch ist der Schlüssel selbst, dafür gibt es keine Tabelle.
const TABLES: Record<Lang, Record<string, string> | undefined> = { de: undefined, en: EN, zh: ZH };

let current: Lang = 'de';

export function setLanguage(lang: Lang): void {
  current = lang;
}

export function language(): Lang {
  return current;
}

/** „system“ folgt der Windows-Sprache: Chinesisch bei zh-*, Deutsch bei de-*, sonst Englisch. */
export function resolveLanguage(setting: LanguageSetting | undefined, locale: string): Lang {
  if (setting === 'de' || setting === 'en' || setting === 'zh') return setting;
  const l = locale.toLowerCase();
  if (l.startsWith('zh')) return 'zh';
  return l.startsWith('de') ? 'de' : 'en';
}

export function t(text: string, vars?: Record<string, string | number>): string {
  let s = TABLES[current]?.[text] ?? text;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return s;
}

/** Markiert einen Text als übersetzbar, ohne ihn schon zu übersetzen (für Konstanten). */
export const key = (text: string): string => text;

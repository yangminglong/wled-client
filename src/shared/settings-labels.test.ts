import { describe, expect, it } from 'vitest';
import { EN } from './i18n-en';
import { ZH } from './i18n-zh';
import { parseShadowName, type ShadowPage } from './settings-shadow';
import { PIN_LABELS, SHADOW_TITLES, STATE_LABELS, shadowText } from './settings-labels';

/**
 * Feldnamen je Seite, wie die Geräteseite sie vergibt (Grundname + Zeilenindex; IP, GW, SN mit Netz und
 * Oktett). So wird geprüft, dass jedes Feld, das die Oberfläche anzeigen kann, einen Text bekommt.
 */
const NAMES: Record<ShadowPage, string[]> = {
  leds: [
    'AS', 'MS', 'BF', 'ABL', 'MA', 'PPL', 'GC', 'GB', 'GV', 'CCT', 'CR', 'IC', 'CB', 'IP', 'TT', 'IR', 'IT', 'MSO', 'RL', 'RM', 'RO', 'RLD', 'BO', 'CA', 'BP',
    'TD', 'TP', 'TH', 'TL', 'TB', 'TW', 'PB', 'FR',
    'LAsel0', 'CBen0', 'CBch0', 'CBio0', 'CBb0', 'CBt0h0', 'CBt0l0', 'CBt1h0', 'CBt1l0', 'CBrst0', 'LT0', 'LC0', 'LD0', 'CO0', 'LS0', 'CV0', 'SL0', 'RF0',
    'AW0', 'WO0', 'SP0', 'SF0', 'LA0', 'MA0', 'HS0', 'L00', 'L10', 'L20', 'L30', 'L40', 'CBc00', 'CBi00', 'XS0', 'XC0', 'XO0', 'XW0', 'BT0', 'BE0',
  ],
  wifi: ['CS0', 'PW0', 'BS0', 'ET0', 'EA0', 'EI0', 'IP00', 'GW00', 'SN00', 'RM0', 'ETH', 'D0', 'D1', 'D2', 'D3', 'CM', 'AS', 'AH', 'AP', 'AC', 'AB', 'FG', 'WS', 'BM', 'TX', 'RE'],
  '2D': ['SOMP', 'MPC', 'PW', 'PH', 'MPH', 'MPV', 'PB', 'PR', 'PV', 'PS', 'P0B', 'P0R', 'P0V', 'P0S', 'P0W', 'P0H', 'P0X', 'P0Y'],
};

/** Diese Felder benennt die Seite selbst (Pin-Belegung, Pulszeiten): sie brauchen keinen eigenen Text. */
const RAW = new Set(['L0', 'L1', 'L2', 'L3', 'L4', 'T0H', 'T0L', 'T1H', 'T1L']);

const vars = (s: string): string => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const translated = (key: string): void => {
  expect(EN[key], `englisch: ${key}`).toBeDefined();
  expect(ZH[key], `chinesisch: ${key}`).toBeDefined();
  expect(vars(key)).toBe(vars(EN[key] ?? ''));
  expect(vars(key)).toBe(vars(ZH[key] ?? ''));
};

describe('Texte der Schattenseiten', () => {
  it('jedes Feld hat eine Beschriftung — oder wird absichtlich von der Seite benannt', () => {
    for (const [page, names] of Object.entries(NAMES) as Array<[ShadowPage, string[]]>) {
      for (const name of names) {
        const parsed = parseShadowName(page, name);
        const text = shadowText(page, parsed.base, { sub: parsed.sub });
        if (RAW.has(parsed.base) || RAW.has(text.label)) continue;
        expect(text.label, `${page}: ${name}`).not.toBe(parsed.base);
        translated(text.label);
        if (text.hint) translated(text.hint);
        for (const option of Object.values(text.options ?? {})) translated(option);
      }
    }
  });

  it('Strom pro LED und Netzteilstrom sind je nach Liste verschiedene Felder', () => {
    expect(shadowText('leds', 'MA', { list: null }).label).not.toBe(shadowText('leds', 'MA', { list: 'bus' }).label);
    expect(shadowText('leds', 'AW', { list: null }).label).not.toBe(shadowText('leds', 'AW', { list: 'bus' }).label);
    expect(parseShadowName('leds', 'MA').base).toBe('MA');
    expect(parseShadowName('leds', 'MA0').base).toBe('MA');
  });

  it('LED-Typ-abhängige Beschriftungen, Schalter- und Listentitel sind übersetzt', () => {
    // Die Schlüssel sind die englischen Beschriftungen der Seite, übersetzt sind die Werte.
    for (const key of [...Object.values(PIN_LABELS), ...Object.values(STATE_LABELS), ...Object.values(SHADOW_TITLES)]) {
      if (key === 'Dithering') continue; // Fachbegriff, bleibt in jeder Sprache
      translated(key);
    }
    // nur die Liste der Fernbedienungen hat keine Zeilennummer im Titel
    for (const [list, key] of Object.entries(SHADOW_TITLES)) expect(vars(key), list).toBe(list === 'remote' ? '' : 'n');
  });

  it('unbekannte Felder fallen auf ihren Namen zurück, statt zu crashen', () => {
    expect(shadowText('leds', 'ZZ')).toEqual({ label: 'ZZ' });
    expect(shadowText('wifi', 'ZZ')).toEqual({ label: 'ZZ' });
    expect(shadowText('2D', 'ZZ')).toEqual({ label: 'ZZ' });
    expect(shadowText('2D', 'P', { sub: 'Z' })).toEqual({ label: 'P' });
  });

  it('Optionen bekannter Auswahlwerte: die Seite meldet den Wert, der Client den Text', () => {
    const white = shadowText('leds', 'AW').options!;
    expect(Object.keys(white)).toEqual(['0', '1', '2', '3', '4', '255']);
    expect(Object.keys(shadowText('leds', 'IT').options!)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8']);
    expect(Object.keys(shadowText('leds', 'BE').options!)).toEqual(['0', '2', '3', '4', '5', '6', '7', '8', '9']);
    expect(Object.keys(shadowText('wifi', 'AB').options!)).toEqual(['0', '1', '2', '3', '4']);
    expect(Object.keys(shadowText('2D', 'SOMP').options!)).toEqual(['0', '1']);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { fxLabel, fxName, paletteName } from './fx-zh';
import { setLanguage } from './i18n';
import { FX_LABELS_ZH, FX_NAMES_ZH, FX_PALETTES_ZH } from './fx-zh-data';

// Die Sprache ist Modulzustand — nach jedem Test zurück auf Deutsch (Startwert).
afterEach(() => setLanguage('de'));

describe('fxName', () => {
  it('übersetzt bekannte Effektnamen im chinesischen Modus', () => {
    setLanguage('zh');
    expect(fxName('Solid')).toBe('纯色');
    expect(fxName('Rainbow')).toBe('彩虹');
    expect(fxName('PS Volcano')).toBe('PS 粒子·火山');
    expect(fxName('Washing Machine')).toBe('洗衣机');
  });

  it('lässt unbekannte Namen und Platzhalter unverändert', () => {
    setLanguage('zh');
    expect(fxName('Mein Usermod-Effekt')).toBe('Mein Usermod-Effekt');
    expect(fxName('-')).toBe('-');
    expect(fxName('')).toBe('');
  });

  it('ignoriert Leerraum beim Nachschlagen, gibt aber den Originaltext zurück', () => {
    setLanguage('zh');
    expect(fxName('  Rainbow ')).toBe('彩虹');
    setLanguage('de');
    expect(fxName('  Rainbow ')).toBe('  Rainbow ');
  });

  it('übersetzt außerhalb des chinesischen Modus nicht', () => {
    setLanguage('en');
    expect(fxName('Rainbow')).toBe('Rainbow');
    setLanguage('de');
    expect(fxName('Solid')).toBe('Solid');
  });
});

describe('fxLabel', () => {
  it('übersetzt Parameter- und Farbnamen', () => {
    setLanguage('zh');
    expect(fxLabel('Speed')).toBe('速度');
    expect(fxLabel('Duty cycle')).toBe('占空比');
    expect(fxLabel('Bg')).toBe('背景');
    expect(fxLabel('Face palette')).toBe('面部调色板');
  });

  it('lässt Einzelzeichen und unbekannte Labels stehen', () => {
    setLanguage('zh');
    expect(fxLabel('1')).toBe('1');
    expect(fxLabel('R')).toBe('右');
    expect(fxLabel('Custom Label')).toBe('Custom Label');
  });
});

describe('paletteName', () => {
  it('übersetzt Palettennamen samt Präfix', () => {
    setLanguage('zh');
    expect(paletteName('Default')).toBe('默认（随效果）');
    expect(paletteName('* Random Cycle')).toBe('* 随机循环');
    expect(paletteName('~ Eigene 3 ~')).toBe('~ Eigene 3 ~');
  });
});

describe('Wortlisten', () => {
  it('sind frei von leeren Einträgen und Leerraum an den Rändern', () => {
    for (const table of [FX_NAMES_ZH, FX_LABELS_ZH, FX_PALETTES_ZH]) {
      for (const [k, v] of Object.entries(table)) {
        expect(k.trim(), k).toBe(k);
        expect(v.length, k).toBeGreaterThan(0);
        expect(v.trim(), k).toBe(v);
      }
    }
  });
});

import { describe, expect, it } from 'vitest';
import { hasPalDefault, usesPalette } from './fx-meta';

describe('hasPalDefault', () => {
  it('erkennt pal= im letzten Metadaten-Abschnitt, auch pal=0', () => {
    expect(hasPalDefault('Aurora@!,!;1,2,3;!;;sx=24,pal=50')).toBe(true);
    expect(hasPalDefault('Candle@!,!;!,!;!;01;sx=96,ix=224,pal=0')).toBe(true);
  });

  it('unterscheidet fehlendes pal= von einem anderen Abschnitt', () => {
    expect(hasPalDefault('!;!,!;!;01')).toBe(false);
    expect(hasPalDefault(';!;')).toBe(false);
    expect(hasPalDefault(undefined)).toBe(false);
  });
});

describe('usesPalette', () => {
  it('folgt der Palette-Anzeige der WLED-Weboberfläche', () => {
    expect(usesPalette('Aurora@!,!;1,2,3;!;;sx=24,pal=50')).toBe(true);
    expect(usesPalette('Android@!,Width;!,!;!;;m12=1')).toBe(true);
    expect(usesPalette(';!;')).toBe(false);
    // Ohne Metadaten geht die Weboberfläche von einer Palette aus.
    expect(usesPalette('')).toBe(true);
  });
});

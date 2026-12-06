import { describe, expect, it } from 'vitest';
import type { PalxEntry, WledSegment } from '../../shared/types';
import { paletteGradient } from './wled';

const seg = (rP?: boolean): WledSegment => ({ rP }) as WledSegment;
const stops: PalxEntry = [
  [0, 255, 0, 0],
  [255, 0, 0, 255],
];

describe('paletteGradient', () => {
  it('läuft ohne „rP“ von links nach rechts', () => {
    expect(paletteGradient(stops, seg(false))).toBe('linear-gradient(90deg, rgb(255, 0, 0) 0.0%, rgb(0, 0, 255) 100.0%)');
  });

  it('spiegelt den Verlauf bei umgekehrter Paletten-Reihenfolge („rP“)', () => {
    expect(paletteGradient(stops, seg(true))).toBe('linear-gradient(270deg, rgb(255, 0, 0) 0.0%, rgb(0, 0, 255) 100.0%)');
  });

  it('behandelt fehlendes „rP“ wie aus (Firmware ohne die Option)', () => {
    expect(paletteGradient(stops, seg(undefined))).toBe(paletteGradient(stops, seg(false)));
    expect(paletteGradient(stops)).toBe(paletteGradient(stops, seg(false)));
  });
});

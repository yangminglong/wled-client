import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../../shared/i18n';
import type { DeviceStatic, WledSegment, WledState } from '../../shared/types';
import { currentEffectName, presetDefaultName } from './preset-name';

afterEach(() => setLanguage('de'));

const seg = (id: number, fx: number, sel = false) => ({ id, fx, sel }) as WledSegment;
const state = (segments: WledSegment[], mainseg = 0) => ({ seg: segments, mainseg }) as WledState;
const st = (effects: string[]): DeviceStatic => ({ effects, palettes: [], fxdata: [], presets: {} });

describe('currentEffectName', () => {
  it('nutzt den ausgewählten Segment-Effekt und übersetzt ihn auf Chinesisch', () => {
    setLanguage('zh');
    expect(currentEffectName(state([seg(0, 0), seg(1, 2, true)]), st(['Solid', 'Rainbow', 'Aurora']))).toBe('极光');
  });

  it('fällt ohne Auswahl auf das Hauptsegment zurück', () => {
    setLanguage('en');
    expect(currentEffectName(state([seg(0, 0), seg(1, 2)], 1), st(['Solid', 'Rainbow', 'Aurora']))).toBe('Aurora');
  });

  it('nutzt den Effektnamen als Ersatz, wenn die Liste keinen Eintrag hat', () => {
    setLanguage('zh');
    expect(currentEffectName(state([seg(0, 3)]), st(['Solid']))).toBe('效果 3');
  });

  it('liefert keinen Namen, solange die Gerätedaten fehlen', () => {
    expect(currentEffectName(state([seg(0, 0)]), null)).toBeUndefined();
  });
});

describe('presetDefaultName', () => {
  it('formatiert zweistelligen Preset-ID und Effektname', () => {
    setLanguage('zh');
    expect(presetDefaultName(7, '极光')).toBe('07 · 极光');
    expect(presetDefaultName('3', 'Aurora')).toBe('03 · Aurora');
  });

  it('lässt den Standardnamen ohne Effekt unverändert', () => {
    setLanguage('en');
    expect(presetDefaultName(7)).toBe('Preset 7');
  });
});

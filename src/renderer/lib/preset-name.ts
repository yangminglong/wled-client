import { fxName } from '../../shared/fx-zh';
import { t } from '../../shared/i18n';
import { viewSeg } from '../../shared/segments';
import type { DeviceStatic, WledState } from '../../shared/types';

/** Effektname des angezeigten Segments; ohne Gerätedaten bleibt er unbekannt. */
export function currentEffectName(state: WledState, st: DeviceStatic | null): string | undefined {
  if (!st) return undefined;
  const seg = viewSeg(state);
  if (!seg) return undefined;
  const raw = st.effects[seg.fx];
  return raw ? fxName(raw) : t('Effekt {n}', { n: seg.fx });
}

/** Standardname eines neuen Presets: zweistellige ID und aktueller Effekt. */
export function presetDefaultName(id: string | number, effectName?: string): string {
  const suffix = effectName?.trim();
  if (!suffix) return t('Preset {id}', { id });
  return `${String(id).padStart(2, '0')} · ${suffix}`;
}

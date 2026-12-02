// 设备自带英文文案 → 中文，只用于显示。词表在 fx-zh-data.ts。
//
// 效果名、效果参数标签和调色板名来自固件（/json 的 effects、/json/fxdata、palettes），
// 随固件版本变化；这里查不到就原样显示英文。效果名还参与跨设备匹配（shared/look.ts 按名字查找），
// 所以只能替换显示文本，绝不能写回状态、预设或下发给设备的数据。

import { FX_LABELS_ZH, FX_NAMES_ZH, FX_PALETTES_ZH } from './fx-zh-data';
import { language } from './i18n';

const isZh = (): boolean => language() === 'zh';

function pick(table: Record<string, string>, raw: string): string {
  if (!raw || !isZh()) return raw;
  return table[raw.trim()] ?? raw;
}

/** 效果名的显示文本；非中文界面或未收录时返回英文原文。 */
export const fxName = (raw: string): string => pick(FX_NAMES_ZH, raw);

/** 效果参数标签（含色槽、调色板标签）的显示文本。 */
export const fxLabel = (raw: string): string => pick(FX_LABELS_ZH, raw);

/** 调色板名的显示文本。 */
export const paletteName = (raw: string): string => pick(FX_PALETTES_ZH, raw);

export { FX_LABELS_ZH, FX_NAMES_ZH, FX_PALETTES_ZH };

/** Regression: bedingte Zusatzabschnitte dürfen keine unsichtbaren Halbzeilen-Partner belegen. */

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Cfg } from '../../../shared/settings-cfg';
import type { JsonCtx } from './JsonPage';
import { TimePage } from './TimePage';

vi.mock('../../lib/store', () => ({ wled: {} }));

function context(countdown = false, withAlexa = true, withButtons = false): JsonCtx {
  const draft = {
    if: {
      ntp: { en: false, host: 'pool.ntp.org', ampm: false, tz: 0, offset: 0, lt: 0, ln: 0 },
      ...(withAlexa ? { va: { macros: [0, 0] } } : {}),
    },
    ol: { cntdwn: countdown },
    timers: { cntdwn: { goal: [26, 12, 31, 23, 59, 59], macro: 0 }, ins: [] },
    light: { nl: { macro: 0 } },
    hw: { btn: { ins: withButtons ? [{ type: 0, macros: [0, 0, 0] }] : [] } },
  } as Cfg;
  return {
    id: 'test',
    cfg: structuredClone(draft),
    draft,
    set: () => {},
    hwPins: false,
    onSaved: () => {},
    onDiscard: () => {},
    onLocked: () => {},
    web: () => {},
    onReboot: () => {},
  };
}

function sectionClass(html: string, title: string): string | undefined {
  return html.match(new RegExp(`<section class="([^"]+)"[^>]*><div class="st-sec-head"><h3>${title}</h3>`))?.[1];
}

describe('TimePage section pairing', () => {
  it('pairs Countdown and macro presets when the hidden countdown target is omitted', () => {
    const html = renderToStaticMarkup(<TimePage ctx={context(false)} presets={{}} />);
    expect(html).not.toContain('Countdown-Ziel');
    expect(sectionClass(html, 'Countdown')).toBe('st-sec half');
    expect(sectionClass(html, 'Makro-Presets')).toBe('st-sec half');
  });

  it('keeps the countdown target visible and paired when enabled', () => {
    const html = renderToStaticMarkup(<TimePage ctx={context(true)} presets={{}} />);
    expect(html).toContain('Countdown-Ziel');
    expect(sectionClass(html, 'Countdown')).toBe('st-sec half');
    expect(sectionClass(html, 'Countdown-Ziel')).toBe('st-sec half');
    expect(sectionClass(html, 'Makro-Presets')).toBe('st-sec half');
    expect(sectionClass(html, 'Alexa-Sprachassistent')).toBe('st-sec half');
  });

  it('does not reserve hidden half slots when button macros and Alexa macros are visible', () => {
    const html = renderToStaticMarkup(<TimePage ctx={context(false, true, true)} presets={{}} />);
    expect(html).toContain('Tasten-Makros');
    expect(html).toContain('Alexa-Sprachassistent');
    expect(sectionClass(html, 'Countdown')).toBe('st-sec half');
    expect(sectionClass(html, 'Makro-Presets')).toBe('st-sec half');
    expect(sectionClass(html, 'Alexa-Sprachassistent')).toBe('st-sec');
  });
});

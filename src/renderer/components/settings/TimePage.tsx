/** Zeit und Makros: NTP, Uhr-Overlay, Countdown, Makro-Presets, Tasten und zeitgesteuerte Presets. */

import { useId, useState } from 'react';
import { key, t } from '../../../shared/i18n';
import { getPath, type Cfg } from '../../../shared/settings-cfg';
import { shadowText } from '../../../shared/settings-labels';
import type { SectionSize } from '../../../shared/settings-layout';
import { Field, ItemRow, NumberInput, Row, Section } from './atoms';
import { JsonShell, useJsonSave, type JsonCtx } from './JsonPage';

const WEEKDAYS = [key('Mo'), key('Di'), key('Mi'), key('Do'), key('Fr'), key('Sa'), key('So')];
const MONTHS = [key('Jan'), key('Feb'), key('Mär'), key('Apr'), key('Mai'), key('Jun'), key('Jul'), key('Aug'), key('Sep'), key('Okt'), key('Nov'), key('Dez')];
/** WLED: Stunde 255 = Sonnenaufgang, 254 = Sonnenuntergang (Minute dann der Versatz). */
const SUNRISE = 255;
const SUNSET = 254;
const BUTTON_TYPES = shadowText('leds', 'BE').options ?? {};

interface Timer {
  en: number;
  hour: number;
  min: number;
  macro: number;
  dow: number;
  start: { mon: number; day: number };
  end: { mon: number; day: number };
}

const n = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function timersOf(draft: Cfg): Timer[] {
  const raw = getPath(draft, 'timers.ins');
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const o = (item ?? {}) as Record<string, unknown>;
    const start = (o.start ?? {}) as Record<string, unknown>;
    const end = (o.end ?? {}) as Record<string, unknown>;
    return {
      en: n(o.en),
      hour: n(o.hour),
      min: n(o.min),
      macro: n(o.macro),
      dow: n(o.dow, 127),
      start: { mon: n(start.mon, 1), day: n(start.day, 1) },
      end: { mon: n(end.mon, 12), day: n(end.day, 31) },
    };
  });
}

export function TimePage({ ctx, presets }: { ctx: JsonCtx; presets: Presets }) {
  const save = useJsonSave('time', ctx);
  return (
    <JsonShell
      page="time"
      ctx={ctx}
      save={save}
      after={(id) =>
        id === 'countdown'
          ? getPath(ctx.draft, 'ol.cntdwn') === true
            ? [<CountdownGoal key="goal" ctx={ctx} size="half" />]
            : []
          : id === 'macros'
            ? [
                // Erst sichtbare Abschnitte an FormGrid übergeben; null-Komponenten dürfen keinen Halbzeilen-Partner belegen.
                ...(Array.isArray(getPath(ctx.draft, 'hw.btn.ins')) && (getPath(ctx.draft, 'hw.btn.ins') as unknown[]).length > 0
                  ? [<ButtonMacros key="buttons" ctx={ctx} presets={presets} />]
                  : []),
                ...(Array.isArray(getPath(ctx.draft, 'if.va.macros')) ? [<AlexaMacros key="alexa" ctx={ctx} presets={presets} size="half" />] : []),
                <Timers key="timers" ctx={ctx} presets={presets} />,
              ]
            : null
      }
    />
  );
}

type Presets = Record<string, { n?: string } | null | undefined>;

/** Preset-ID mit Auswahlliste der vorhandenen Presets (0 = Standardaktion). */
function PresetInput({ value, onChange, presets, disabled, invalid }: { value: number; onChange(v: number): void; presets: Presets; disabled?: boolean; invalid?: boolean }) {
  const id = useId();
  const entries = Object.entries(presets ?? {}).filter(([pid]) => pid !== '0');
  const name = value > 0 ? entries.find(([pid]) => Number(pid) === value)?.[1]?.n : undefined;
  return (
    <span className="st-preset">
      <input id={id} list={`${id}-list`} type="number" inputMode="numeric" min={0} max={250} required value={value} disabled={disabled} aria-invalid={invalid || undefined} onChange={(e) => onChange(n(Number(e.target.value)))} />
      <datalist id={`${id}-list`}>
        {entries.map(([pid, p]) => (
          <option key={pid} value={pid}>
            {p?.n ? `${pid}: ${p.n}` : pid}
          </option>
        ))}
      </datalist>
      {name && <span className="st-preset-name muted">{name}</span>}
    </span>
  );
}

function CountdownGoal({ ctx, size }: { ctx: JsonCtx; size?: SectionSize }) {
  if (getPath(ctx.draft, 'ol.cntdwn') !== true) return null;
  const goal = (getPath(ctx.draft, 'timers.cntdwn.goal') as unknown[] | undefined) ?? [];
  const at = (i: number, fallback: number): number => n(goal[i], fallback);
  const set = (i: number, value: number): void => {
    const next = [0, 1, 2, 3, 4, 5].map((k, idx) => (idx === i ? value : at(idx, [0, 1, 1, 0, 0, 0][k])));
    ctx.set('timers.cntdwn.goal', next);
  };
  const cell = (i: number, fallback: number, min: number, max: number) => (
    <NumberInput value={at(i, fallback)} min={min} max={max} required disabled={ctx.hwPins} onChange={(v) => set(i, v ?? min)} />
  );
  return (
    <Section size={size} title={t('Countdown-Ziel')}>
      <div data-path="timers.cntdwn.goal" className="st-cell">
        <Field label={t('Datum')} inline>
          <span className="st-inline">
            <span className="muted">20</span>
            {cell(0, 0, 0, 99)}
            -
            {cell(1, 1, 1, 12)}
            -
            {cell(2, 1, 1, 31)}
          </span>
        </Field>
      </div>
      <div data-path="timers.cntdwn.goal" className="st-cell">
        <Field label={t('Uhrzeit')} inline>
          <span className="st-inline">
            {cell(3, 0, 0, 23)}
            <span className="muted">:</span>
            {cell(4, 0, 0, 59)}
            <span className="muted">:</span>
            {cell(5, 0, 0, 59)}
          </span>
        </Field>
      </div>
    </Section>
  );
}

function ButtonMacros({ ctx, presets }: { ctx: JsonCtx; presets: Presets }) {
  const buttons = getPath(ctx.draft, 'hw.btn.ins');
  if (!Array.isArray(buttons) || buttons.length === 0) return null;
  const update = (i: number, k: number, value: number): void => {
    const next = buttons.map((b, idx) => {
      const o = { ...((b ?? {}) as Record<string, unknown>) };
      if (idx === i) o.macros = [0, 1, 2].map((j) => (j === k ? value : n((o.macros as unknown[] | undefined)?.[j])));
      return o;
    });
    ctx.set('hw.btn.ins', next);
  };
  return (
    <Section
      title={t('Tasten-Makros')}
      intro={t('Welches Preset beim kurzen, langen und doppelten Druck einer Taste ausgeführt wird (0 = Standardaktion).')}
    >
      <div className="st-items">
        {buttons.map((b, i) => {
          const o = (b ?? {}) as Record<string, unknown>;
          const macros = Array.isArray(o.macros) ? o.macros : [];
          const type = BUTTON_TYPES[String(n(o.type))];
          return (
            <ItemRow key={i} title={t('Taste {n}', { n: i + 1 })}>
              <Row>
                {type && <span className="muted">{t(type)}</span>}
                {[t('Kurz'), t('Lang'), t('Doppel')].map((label, k) => (
                  <Field key={label} label={label} inline>
                    <span data-path={`hw.btn.ins.${i}.macros.${k}`}>
                      <PresetInput value={n(macros[k])} onChange={(v) => update(i, k, v)} presets={presets} disabled={ctx.hwPins} />
                    </span>
                  </Field>
                ))}
              </Row>
            </ItemRow>
          );
        })}
      </div>
    </Section>
  );
}

/** Alexa führt beim Ein- und Ausschalten ein Preset aus: das Feld ist ein Array [ein, aus] und wird immer ganz geschrieben. */
function AlexaMacros({ ctx, presets, size }: { ctx: JsonCtx; presets: Presets; size?: SectionSize }) {
  const va = getPath(ctx.draft, 'if.va');
  const macros = typeof va === 'object' && va !== null ? (va as Record<string, unknown>).macros : undefined;
  if (!Array.isArray(macros)) return null;
  const off = ctx.hwPins;
  const set = (k: number, value: number): void => ctx.set('if.va.macros', [0, 1].map((j) => (j === k ? value : n(macros[j]))));
  return (
    <Section size={size} title={t('Alexa-Sprachassistent')}>
      <div data-path="if.va.macros" className="st-cell">
        <Field label={t('Alexa-Ein-Preset')} inline>
          <PresetInput value={n(macros[0])} onChange={(v) => set(0, v)} presets={presets} disabled={off} />
        </Field>
      </div>
      <div data-path="if.va.macros" className="st-cell">
        <Field label={t('Alexa-Aus-Preset')} inline>
          <PresetInput value={n(macros[1])} onChange={(v) => set(1, v)} presets={presets} disabled={off} />
        </Field>
      </div>
    </Section>
  );
}

function Timers({ ctx, presets }: { ctx: JsonCtx; presets: Presets }) {
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const timers = timersOf(ctx.draft);
  const write = (next: Timer[]): void => ctx.set('timers.ins', next);
  const patch = (i: number, change: Partial<Timer>): void => write(timers.map((timer, idx) => (idx === i ? { ...timer, ...change } : timer)));
  const add = (): void => write([...timers, { en: 0, hour: 0, min: 0, macro: 0, dow: 127, start: { mon: 1, day: 1 }, end: { mon: 12, day: 31 } }]);
  const remove = (i: number): void => write(timers.filter((_timer, idx) => idx !== i));
  const off = ctx.hwPins;

  return (
    <Section
      title={t('Zeitgesteuerte Presets')}
      intro={t('Preset zu einer festen Zeit, bei Sonnenauf- oder -untergang (mit Versatz in Minuten) ausführen — wahlweise nur an bestimmten Wochentagen und in einem Datumsbereich.')}
      actions={
        <button type="button" className="btn small" disabled={off || timers.length >= 32} onClick={add}>
          {t('Timer hinzufügen')}
        </button>
      }
    >
      {timers.length === 0 && <p className="muted">{t('Keine Timer.')}</p>}
      {timers.map((timer, i) => {
        const sun = timer.hour === SUNRISE || timer.hour === SUNSET;
        const type = timer.hour === SUNRISE ? 'sunrise' : timer.hour === SUNSET ? 'sunset' : 'regular';
        return (
          <div className={`st-card${timer.en ? '' : ' off'}`} key={i} data-path={`timers.ins.${i}`}>
            <Row>
              <label className="check" title={t('Aktiv')}>
                <input type="checkbox" checked={timer.en === 1} disabled={off} onChange={(e) => patch(i, { en: e.target.checked ? 1 : 0 })} />
                <span className="box" />
              </label>
              <Field label={t('Typ')} inline>
                <select value={type} disabled={off} onChange={(e) => patch(i, { hour: e.target.value === 'sunrise' ? SUNRISE : e.target.value === 'sunset' ? SUNSET : 0, min: e.target.value === 'regular' ? 0 : timer.min })}>
                  <option value="regular">{t('Feste Zeit')}</option>
                  <option value="sunrise">{t('Sonnenaufgang')}</option>
                  <option value="sunset">{t('Sonnenuntergang')}</option>
                </select>
              </Field>
              <Field label={t('Uhrzeit')} inline>
                <span data-path={`timers.ins.${i}.hour`}>
                  <span className="st-inline">
                    <NumberInput value={sun ? undefined : timer.hour} min={0} max={24} required={!sun} disabled={off || sun} onChange={(v) => patch(i, { hour: v ?? 0 })} />
                    <span className="muted">:</span>
                    <NumberInput value={timer.min} min={sun ? -120 : 0} max={sun ? 120 : 59} required disabled={off} onChange={(v) => patch(i, { min: v ?? 0 })} />
                    {sun && <span className="st-unit">{t('Min Versatz')}</span>}
                  </span>
                </span>
              </Field>
              <Field label={t('Preset')} inline>
                <PresetInput value={timer.macro} onChange={(v) => patch(i, { macro: v })} presets={presets} disabled={off} />
              </Field>
              <button type="button" className="icon-btn" title={t('Entfernen')} aria-label={t('Entfernen')} disabled={off} onClick={() => remove(i)}>
                ×
              </button>
            </Row>
            <Row className="st-wrap">
              {WEEKDAYS.map((day, bit) => (
                <label key={day} className={`st-chip${(timer.dow >> bit) & 1 ? ' on' : ''}`} title={t(day)}>
                  <input type="checkbox" checked={((timer.dow >> bit) & 1) === 1} disabled={off} onChange={(e) => patch(i, { dow: e.target.checked ? timer.dow | (1 << bit) : timer.dow & ~(1 << bit) })} />
                  {t(day)}
                </label>
              ))}
              <button type="button" className="btn small ghost" onClick={() => setExpanded((x) => ({ ...x, [i]: !x[i] }))}>
                {expanded[i] ? t('Zeitraum ausblenden') : t('Zeitraum anzeigen')}
              </button>
            </Row>
            {expanded[i] && (
              <Row className="st-wrap">
                <span className="muted">{t('Gültig')}</span>
                <select value={timer.start.mon} disabled={off} onChange={(e) => patch(i, { start: { ...timer.start, mon: Number(e.target.value) } })}>
                  {MONTHS.map((month, k) => (
                    <option key={month} value={k + 1}>
                      {t(month)}
                    </option>
                  ))}
                </select>
                <NumberInput value={timer.start.day} min={1} max={31} required disabled={off} onChange={(v) => patch(i, { start: { ...timer.start, day: v ?? 1 } })} />
                <span className="muted">{t('bis')}</span>
                <select value={timer.end.mon} disabled={off} onChange={(e) => patch(i, { end: { ...timer.end, mon: Number(e.target.value) } })}>
                  {MONTHS.map((month, k) => (
                    <option key={month} value={k + 1}>
                      {t(month)}
                    </option>
                  ))}
                </select>
                <NumberInput value={timer.end.day} min={1} max={31} required disabled={off} onChange={(v) => patch(i, { end: { ...timer.end, day: v ?? 31 } })} />
              </Row>
            )}
          </div>
        );
      })}
    </Section>
  );
}

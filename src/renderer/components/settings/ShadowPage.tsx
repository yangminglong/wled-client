/** Bausteine der Schattenseiten: Zustand (Grundlage, Eingaben, Seitenstand), Vorschau und Speichern. */

import { useCallback, useEffect, useReducer, useRef, type ReactNode } from 'react';
import { t } from '../../../shared/i18n';
import { shadowText } from '../../../shared/settings-labels';
import { needsResync, parseAlert, parseShadowName, listShadowOf, type ShadowField, type ShadowOp, type ShadowPage, type ShadowSnapshot } from '../../../shared/settings-shadow';
import { wled } from '../../lib/store';
import { CheckField, Field, NumberInput, Row, SelectInput, TextInput } from './atoms';

interface ShadowState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error?: 'load' | 'locked' | 'timeout';
  detail?: string;
  /** Frisch vom Gerät geladen: Grundlage des Vergleichs (was ist geändert?). */
  base: ShadowSnapshot | null;
  /** Letzter Stand der Seite nach Struktur- und Typänderungen: Sichtbarkeit, Optionen, Lesewerte. */
  view: ShadowSnapshot | null;
  /** Eingaben der Oberfläche, die vom Grundstand abweichen. */
  values: Record<string, string>;
  /** Seit dem Neuladen wurden Zeilen an- oder abgehängt. */
  structural: boolean;
  busy: boolean;
  /** Feld → Grund, warum die Seite das Speichern abgelehnt hat. */
  invalid: Record<string, string>;
}

type Action =
  | { type: 'start' }
  | { type: 'fresh'; snap: ShadowSnapshot }
  | { type: 'view'; snap: ShadowSnapshot }
  | { type: 'set'; name: string; value: string }
  | { type: 'structural' }
  | { type: 'error'; error: 'load' | 'locked' | 'timeout'; detail?: string }
  | { type: 'busy'; on: boolean }
  | { type: 'invalid'; map: Record<string, string> };

const prune = (values: Record<string, string>, snap: ShadowSnapshot): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) if (snap.fields[k]) out[k] = v;
  return out;
};

function reducer(s: ShadowState, a: Action): ShadowState {
  switch (a.type) {
    case 'start':
      return { ...s, status: 'loading', error: undefined, detail: undefined };
    case 'fresh':
      return { ...s, status: 'ready', base: a.snap, view: a.snap, values: {}, structural: false, invalid: {} };
    case 'view':
      return { ...s, status: 'ready', view: a.snap, values: prune(s.values, a.snap), error: undefined };
    case 'set':
      return { ...s, values: { ...s.values, [a.name]: a.value } };
    case 'structural':
      return { ...s, structural: true };
    case 'error':
      return { ...s, status: 'error', error: a.error, detail: a.detail };
    case 'busy':
      return { ...s, busy: a.on };
    case 'invalid':
      return { ...s, invalid: a.map };
  }
}

type Diff = Record<string, string>;

/** Was die Oberfläche anders will als das Gerät: nur diese Felder werden der Seite gesetzt. */
export function shadowDiff(base: ShadowSnapshot | null, view: ShadowSnapshot | null, values: Record<string, string>): Diff {
  const out: Diff = {};
  if (!base || !view) return out;
  for (const name of view.order) {
    const ground = base.fields[name];
    const field = view.fields[name];
    if (!ground || !field || Array.isArray(ground.v)) continue;
    const want = name in values ? values[name] : (ground.v as string);
    if (want !== ground.v) out[name] = want;
  }
  return out;
}

/** Grund der HTML5-Ablehnung in der Sprache des Clients (die Meldung des Browsers folgt der Systemsprache). */
export function invalidReason(kind: string | undefined, field: ShadowField | undefined, raw: string): string {
  switch (kind) {
    case 'valueMissing':
      return t('Bitte einen Wert eintragen.');
    case 'rangeUnderflow':
      return t('Mindestens {min}.', { min: field?.min ?? '?' });
    case 'rangeOverflow':
      return t('Höchstens {max}.', { max: field?.max ?? '?' });
    case 'stepMismatch':
      return t('Nur Schritte von {step}.', { step: field?.step ?? '?' });
    case 'patternMismatch':
      return t('Das Format passt nicht (erlaubt ist {pattern}).', { pattern: field?.pattern ?? '?' });
    case 'tooLong':
      return t('Zu lang, höchstens {n} Zeichen.', { n: field?.maxLen ?? '?' });
    case 'tooShort':
      return t('Zu kurz.');
    default:
      return raw || t('Ungültiger Wert.');
  }
}

export interface ShadowSaveOutcome {
  ok: boolean;
  effect?: 'reboot' | 'reconnect';
  failure?: string;
  alerts: string[];
}

export interface ShadowPageApi extends ShadowState {
  page: ShadowPage;
  set(name: string, value: string): void;
  op(ops: ShadowOp[]): Promise<void>;
  save(): Promise<ShadowSaveOutcome | null>;
  revert(): Promise<void>;
  /** Angezeigter Wert: eigene Eingabe, sonst der Stand der Seite. */
  value(name: string): string;
  diff: Diff;
  dirty: boolean;
}

/** Vorschau (Speicherbelegung, Sichtbarkeit …) nach einer Eingabe: die Seite rechnet selbst. */
const PREVIEW_MS = 140;

export function useShadowPage(id: string, page: ShadowPage, active: boolean, onLocked: () => void, reloadKey: number): ShadowPageApi {
  const [s, dispatch] = useReducer(reducer, {
    status: 'idle',
    base: null,
    view: null,
    values: {},
    structural: false,
    busy: false,
    invalid: {},
  });
  // Spiegel der Eingaben und des Zustands, damit auch unmittelbar folgende Aufrufe den aktuellen Stand sehen
  const values = useRef<Record<string, string>>({});
  const current = useRef(s);
  current.current = s;
  const locked = useRef(onLocked);
  locked.current = onLocked;

  const reloadKeyRef = useRef(reloadKey);
  reloadKeyRef.current = reloadKey;
  /** reloadKey zum Zeitpunkt des letzten geladenen Stands: danach ausgelöste Neuladungen stehen noch aus. */
  const loadedAt = useRef(0);

  /** Lädt den Stand neu. Eingaben, die während des Ladens fallen, bleiben als Änderungen gegenüber dem neuen Stand bestehen. */
  const fresh = useCallback(async (): Promise<void> => {
    dispatch({ type: 'start' });
    const r = await wled.settingsShadow(id, { action: 'snapshot', page });
    if (!r.ok || !r.snapshot) {
      dispatch({ type: 'error', error: r.error ?? 'load', detail: r.detail });
      if (r.error === 'locked') locked.current();
      return;
    }
    // erst nach der Antwort lesen: was jemand während des Ladens tippt, ist eine neue Änderung (nicht verworfen)
    values.current = prune(values.current, r.snapshot);
    loadedAt.current = reloadKeyRef.current;
    dispatch({ type: 'fresh', snap: r.snapshot });
  }, [id, page]);

  // Aktiv werden, Fokus zurück oder entsperrt (reloadKey): ohne eigene Änderungen den Stand neu lesen.
  // Eine wartende Seite holt das nach, sobald sie aktiv wird.
  useEffect(() => {
    const st = current.current;
    if (!active || st.status === 'loading') return;
    const clean = st.status !== 'ready' || (!st.structural && Object.keys(shadowDiff(st.base, st.view, values.current)).length === 0);
    if (!clean || (st.status === 'ready' && loadedAt.current === reloadKey)) return;
    void fresh();
  }, [reloadKey, active, fresh]);

  const preview = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(preview.current), []);

  const apply = useCallback(
    async (ops: ShadowOp[]): Promise<void> => {
      const st = current.current;
      const r = await wled.settingsShadow(id, { action: 'edit', page, changes: shadowDiff(st.base, st.view, values.current), ops });
      if (!r.ok || !r.snapshot) return;
      values.current = prune(values.current, r.snapshot);
      dispatch({ type: 'view', snap: r.snapshot });
      if (ops.some((o) => o.op === 'rows' || o.op === 'remote-add' || o.op === 'remote-remove' || o.op === 'generate')) dispatch({ type: 'structural' });
    },
    [id, page],
  );

  const op = useCallback(
    async (ops: ShadowOp[]): Promise<void> => {
      window.clearTimeout(preview.current);
      await apply(ops);
    },
    [apply],
  );

  const set = useCallback(
    (name: string, value: string): void => {
      values.current = { ...values.current, [name]: value };
      dispatch({ type: 'set', name, value });
      window.clearTimeout(preview.current);
      preview.current = window.setTimeout(() => {
        void apply([]);
      }, PREVIEW_MS);
    },
    [apply],
  );

  const save = useCallback(async (): Promise<ShadowSaveOutcome | null> => {
    if (current.current.busy) return null;
    window.clearTimeout(preview.current);
    dispatch({ type: 'busy', on: true });
    dispatch({ type: 'invalid', map: {} });
    const st = current.current;
    const r = await wled.settingsShadow(id, { action: 'submit', page, changes: shadowDiff(st.base, st.view, values.current) });
    dispatch({ type: 'busy', on: false });
    if (r.ok) {
      values.current = {}; // gespeichert: der neu gelesene Stand ist die Wahrheit
      await fresh();
      return { ok: true, effect: r.result?.effect, alerts: r.result?.alerts ?? [] };
    }
    if (r.error) {
      if (r.error === 'locked') locked.current();
      else dispatch({ type: 'error', error: r.error, detail: r.detail });
      return null;
    }
    const result = r.result!;
    if (result.failure === 'locked') locked.current();
    // Die Seite kann Felder zurückgesetzt haben (etwa einen belegten Pin freiräumen): Stand übernehmen
    if (needsResync(result)) await apply([]);
    if (result.failure === 'invalid' && result.invalid) {
      const map: Record<string, string> = {};
      for (const i of result.invalid) map[i.name] = invalidReason(i.kind, current.current.view?.fields[i.name], i.msg);
      dispatch({ type: 'invalid', map });
    }
    return { ok: false, failure: result.failure, alerts: result.alerts };
  }, [id, page, fresh, apply]);

  const revert = useCallback(async (): Promise<void> => {
    window.clearTimeout(preview.current);
    values.current = {}; // verwerfen
    await fresh();
  }, [fresh]);

  const value = useCallback((name: string): string => {
    if (name in values.current) return values.current[name];
    const v = current.current.view?.fields[name]?.v;
    return Array.isArray(v) ? '' : ((v as string | undefined) ?? '');
  }, []);

  const diff = shadowDiff(s.base, s.view, values.current);
  return { ...s, page, values: values.current, diff, dirty: s.structural || Object.keys(diff).length > 0, set, op, save, revert, value };
}

/** Meldungen der Geräteseite in der Sprache des Clients; unbekannte Texte bleiben im Original. */
export function localizeAlerts(alerts: string[]): string[] {
  return alerts.map((raw) => {
    const { key, vars } = parseAlert(raw);
    return key ? t(key, vars) : t('Das Gerät meldet: „{text}“', { text: raw });
  });
}

export function effectNote(effect: 'reboot' | 'reconnect' | undefined): string {
  if (effect === 'reconnect') return t('Gespeichert. Das Gerät verbindet sich jetzt mit dem WLAN neu — bei einer neuen Adresse muss es in der App neu hinzugefügt werden.');
  if (effect === 'reboot') return t('Gespeichert. Das Gerät startet jetzt neu.');
  return t('Gespeichert');
}

// ------------------------------------------------------------------ Steuerelemente

/** Optionsbeschriftung: bekannte Werte sind übersetzt, der Rest kommt von der Seite (Pin-Belegung, LED-Typen …). */
export function shadowOption(text: ReturnType<typeof shadowText>, opt: { v: string; t: string; disabled?: boolean }): { v: string; label: string; disabled?: boolean } {
  const known = text.options?.[opt.v];
  return { v: opt.v, label: known ? t(known) : pinOptionLabel(opt.t), disabled: opt.disabled };
}

/** Pin-Auswahl der Seite: „unused“, „3“ oder „3 (Besitzer)“. */
export function pinOptionLabel(raw: string): string {
  const m = /^(-?\d+)(?: \((.*)\))?$/.exec(raw.trim());
  if (!m) return raw.trim() === 'unused' ? t('Nicht verwendet') : raw;
  if (!m[2]) return m[1] === '-1' ? t('Nicht verwendet') : m[1];
  const btn = /^Button <span[^>]*>(.*)<\/span>$/.exec(m[2]);
  const owner = btn ? t('Taste: {type}', { type: t(shadowText('leds', 'BE').options?.[btn[1]] ?? btn[1]) }) : m[2] === 'System' ? t('System') : m[2];
  return `${m[1]} (${owner})`;
}

const num = (v: string | undefined): number | undefined => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

/** Einheiten, die die Seite nur im Beschriftungstext führt. */
const UNIT: Record<string, string> = { BF: '%', LA: 'mA', MA: 'mA', CB: '%', RLD: 'ms', TD: 'ms', TP: 's', TL: 'min', FR: 'FPS' };

/** Ein Formularfeld der Geräteseite, beschriftet mit dem Textschlüssel seines Grundnamens. */
export function ShadowControl({
  page,
  name,
  field,
  value,
  onChange,
  disabled,
  invalid,
  passwordPlaceholder,
  unit,
  width,
  label,
  hint: hintOverride,
  bare,
}: {
  page: ShadowPage;
  name: string;
  field: ShadowField;
  value: string;
  onChange(v: string): void;
  disabled?: boolean;
  invalid?: string;
  passwordPlaceholder?: string;
  unit?: string;
  width?: 's' | 'm' | 'l' | 'xl';
  /** Überschrift, wenn sie von der Seite dynamisch gesetzt wird (Pin-Art je LED-Typ). */
  label?: string;
  hint?: string;
  /** Nur das Steuerelement, ohne Beschriftung — für Listenzeilen mit Spaltenüberschrift (Auswahllisten). */
  bare?: boolean;
}) {
  const list = listShadowOf(name);
  const parsed = parseShadowName(page, name);
  const text = shadowText(page, parsed.base, { list, sub: parsed.sub });
  const off = (disabled || field.dis || Array.isArray(field.v)) || undefined;
  const hint = hintOverride ?? (text.hint ? t(text.hint) : undefined);
  const caption = label ?? t(text.label);
  if (field.tag === 'input' && field.type === 'checkbox') {
    return <CheckField checked={value === '1'} onChange={(v) => onChange(v ? '1' : '0')} label={caption} hint={hint} disabled={off} />;
  }
  if (field.tag === 'select') {
    const input = (
      <SelectInput
        value={value}
        onChange={onChange}
        options={(field.opts ?? []).map((o) => shadowOption(text, o))}
        disabled={off}
        required={field.req}
        width={width}
        label={caption}
      />
    );
    if (bare) return input;
    return (
      <Field label={caption} hint={hint} error={invalid} inline={(field.opts?.length ?? 0) <= 12}>
        {input}
      </Field>
    );
  }
  if (field.tag === 'input' && field.type === 'number') {
    return (
      <Field label={caption} hint={hint} error={invalid} inline>
        <NumberInput
          value={value === '' ? undefined : Number(value)}
          onChange={(n) => onChange(n === undefined ? '' : String(n))}
          min={num(field.min)}
          max={num(field.max)}
          step={num(field.step)}
          required={field.req}
          unit={unit ?? UNIT[parsed.base]}
          disabled={off}
          width={width}
          invalid={!!invalid}
        />
      </Field>
    );
  }
  const isPassword = field.type === 'password';
  return (
    <Field label={caption} hint={hint} error={invalid} inline>
      <TextInput
        value={value}
        onChange={onChange}
        type={isPassword ? 'password' : 'text'}
        maxLength={field.maxLen}
        required={field.req}
        placeholder={isPassword ? passwordPlaceholder : undefined}
        unit={unit ?? UNIT[parsed.base]}
        disabled={off}
        width={width ?? (field.maxLen && field.maxLen > 8 ? 'l' : 'm')}
        invalid={!!invalid}
      />
    </Field>
  );
}


export interface ControlExtra {
  unit?: string;
  width?: 's' | 'm' | 'l' | 'xl';
  passwordPlaceholder?: string;
  disabled?: boolean;
  label?: string;
  hint?: string;
  /** Auch zeigen, wenn die Seite das Feld (noch) einklappt — etwa den Matrixgenerator. */
  force?: boolean;
  /** Nur das Steuerelement ohne Beschriftung (Listenzeilen). */
  bare?: boolean;
}

/**
 * Setzt die Felder einer Seite an ihre Plätze und merkt sie: Was am Ende übrig bleibt, zeigt der
 * Rahmen unter „Weitere Einstellungen“ — so geht auch ein Feld, das eine neuere Firmware ergänzt,
 * nicht verloren.
 */
export function placer(api: ShadowPageApi, placed: Set<string>) {
  const view = api.view!;
  const textOf = (name: string) => {
    const parsed = parseShadowName(api.page, name);
    return shadowText(api.page, parsed.base, { list: listShadowOf(name), sub: parsed.sub });
  };
  const ctl = (name: string, extra: ControlExtra = {}): ReactNode => {
    const field = view.fields[name];
    if (!field) return null;
    placed.add(name);
    if ((!field.vis && !extra.force) || Array.isArray(field.v)) return null;
    return (
      <ShadowControl
        key={name}
        page={api.page}
        name={name}
        field={field}
        value={api.value(name)}
        onChange={(v) => api.set(name, v)}
        disabled={api.busy}
        invalid={api.invalid[name]}
        {...extra}
      />
    );
  };
  const row = (names: string[], extra?: Record<string, ControlExtra>): ReactNode => <Row>{names.map((n) => ctl(n, extra?.[n]))}</Row>;
  /** Feld wird anders dargestellt (etwa als IP-Gruppe): nur als platziert vermerken. */
  const mark = (...names: string[]): void => {
    for (const n of names) if (view.fields[n]) placed.add(n);
  };
  /** Beschriftung eines Feldes in der Sprache des Clients — für Spaltenüberschriften über Listenzeilen. */
  const labelOf = (name: string): string => t(textOf(name).label);
  return { ctl, row, mark, labelOf };
}

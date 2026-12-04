/**
 * Seiten über /json/cfg (Schnittstellen, Zeit, Sicherheit, Oberfläche, Usermods): Felder aus der
 * Tabelle in settings-fields.ts, Speichern nach lesen-ändern-schreiben mit Abgleich gegen die Rückfrage.
 */

import { useRef, useState, type ReactNode } from 'react';
import { t } from '../../../shared/i18n';
import { buildPayload, getPath, PRESERVE_KEYS, readBackMismatches, sectionChanges, type Cfg } from '../../../shared/settings-cfg';
import { findField, foreignSections, JSON_PAGES, type FieldDef, type JsonPage } from '../../../shared/settings-fields';
import type { DevicePage } from '../../../shared/types';
import { wled } from '../../lib/store';
import { BitmaskInput, CheckField, Field, FormGrid, IpInput, LatLonInput, Notice, NumberInput, SaveBar, Section, SelectInput, TextInput } from './atoms';
import { invalidReason } from './ShadowPage';

export interface Saved {
  cfg: Cfg;
  /** Stand beim Abschicken; damit bleiben Eingaben während der Requests erhalten. */
  sent: Cfg;
  sections: readonly string[];
  /** Blätter, die das Gerät nicht übernommen hat: die Oberfläche behält dafür die Eingabe. */
  missed: readonly string[];
  /** Der Gerätestand ließ sich nach dem Speichern zurücklesen; sonst gelten die gesendeten Werte als übernommen. */
  verified: boolean;
}

export interface JsonCtx {
  id: string;
  /** Stand des Geräts (zuletzt gelesen oder nach dem Speichern zurückgelesen). */
  cfg: Cfg;
  /** Bearbeiteter Stand. */
  draft: Cfg;
  set(path: string, value: unknown): void;
  /** I²C-/SPI-Pins für Usermods konfiguriert: JSON-Speichern würde sie löschen. */
  hwPins: boolean;
  onSaved(result: Saved): void;
  onDiscard(sections: readonly string[]): void;
  onLocked(): void;
  web(page: DevicePage): void;
  /** Es ist ein Einstellungs-PIN gesetzt (leer, wenn es das Fenster nicht weiß). */
  pinSet?: boolean;
  onPinChanged?(pinSet: boolean): void;
  /** Das Gerät startet auf Veranlassung der Seite neu: das Fenster liest danach neu. */
  onReboot(): void;
}

/** Beschriftung eines Pfads für Meldungen — auch für Felder außerhalb der Tabelle (Timer, Makros). */
export function pathLabel(page: JsonPage, path: string): string {
  const field = findField(page, path);
  if (field) return t(field.label);
  const known: Array<[string, string]> = [
    ['timers.ins', t('Zeitgesteuerte Presets')],
    ['timers.cntdwn.goal', t('Countdown-Ziel')],
    ['hw.btn.ins', t('Tasten-Makros')],
  ];
  const hit = known.find(([prefix]) => path === prefix || path.startsWith(`${prefix}.`));
  return hit ? hit[1] : path.split('.').pop() ?? path;
}

const passwordsOf = (page: JsonPage): string[] =>
  JSON_PAGES[page].defs.flatMap((s) => s.fields.filter((f) => f.kind === 'password').map((f) => f.path));

/**
 * `validate`: Prüfungen der Seite, die HTML5 nicht ausdrücken kann; liefert den Grund oder null.
 * `explain`: begründet, warum das Gerät Werte nicht übernommen hat (etwa eine falsche OTA-Passphrase).
 */
export function useJsonSave(page: JsonPage, ctx: JsonCtx, validate?: () => string | null, explain?: (missed: string[], changes: string[]) => string | null) {
  const def = JSON_PAGES[page];
  // In den Abschnitten dieser Seite liegende Abschnitte anderer Seiten (if.va.macros in if.va) zählen nicht zu ihr
  const foreign = foreignSections(page);
  const form = useRef<HTMLFormElement>(null);
  const [attempt, setAttempt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<Record<string, string>>({});
  const [error, setError] = useState<ReactNode | null>(null);
  const [note, setNote] = useState<{ kind: 'ok' | 'warn'; text: ReactNode } | null>(null);
  const changes = sectionChanges(ctx.cfg, ctx.draft, def.sections, foreign);
  const dirty = changes.length > 0;
  const list = (paths: readonly string[]): string => [...new Set(paths.map((p) => pathLabel(page, p)))].join(', ');

  async function save(): Promise<void> {
    const el = form.current;
    setNote(null);
    const extraValid = validate?.() ?? null;
    if (!el || !el.checkValidity() || extraValid) {
      setAttempt(true);
      const issues: Record<string, string> = {};
      for (const control of Array.from(el?.querySelectorAll<HTMLElement>(':invalid') ?? [])) {
        const path = control.closest('[data-path]')?.getAttribute('data-path');
        if (!path) continue;
        const v = control as HTMLInputElement;
        const kind = ['valueMissing', 'rangeUnderflow', 'rangeOverflow', 'stepMismatch', 'patternMismatch', 'tooLong', 'tooShort', 'typeMismatch', 'badInput', 'customError'].find(
          (k) => (v.validity as any)[k],
        );
        issues[path] = invalidReason(kind, { min: v.min, max: v.max, step: v.step, maxLen: v.maxLength, pattern: v.pattern } as never, v.validationMessage);
        control.focus();
        break; // das erste ungültige Feld markieren und anspringen; alle ungültigen färben ein
      }
      for (const control of Array.from(el?.querySelectorAll<HTMLElement>(':invalid') ?? [])) {
        const path = control.closest('[data-path]')?.getAttribute('data-path');
        if (path && !issues[path]) issues[path] = t('Bitte prüfen.');
      }
      setBad(issues);
      setError(extraValid ?? (Object.keys(issues).length ? t('Bitte prüfe die markierten Felder: {fields}', { fields: list(Object.keys(issues)) }) : t('Bitte prüfe die markierten Felder.')));
      return;
    }
    setBusy(true);
    setBad({});
    const sent = structuredClone(ctx.draft);
    const payload = buildPayload(ctx.cfg, sent, def.sections, PRESERVE_KEYS, foreign);
    const r = await wled.settingsSave(ctx.id, payload);
    setBusy(false);
    if (r.ok) {
      const secrets = new Set(passwordsOf(page));
      // Passwörter gibt das Gerät nicht heraus; nur ihre Länge (pskl) verrät, ob es eines übernommen hat.
      let missed = r.cfg ? readBackMismatches(r.cfg, sent, changes.filter((p) => !secrets.has(p))) : [];
      if (r.cfg) {
        for (const p of changes.filter((p) => secrets.has(p))) {
          const value = getPath(sent, p);
          const length = getPath(r.cfg, p.replace(/\.psk$/, '.pskl'));
          if (typeof value === 'string' && typeof length === 'number' && value.length !== length) missed.push(p);
        }
      }
      const result: Saved = { cfg: r.cfg ?? ctx.cfg, sent, sections: def.sections, missed, verified: !!r.cfg };
      ctx.onSaved(result);
      if (!r.cfg) setNote({ kind: 'warn', text: t('Gespeichert. Den Gerätestand konnte die App danach nicht zurücklesen.') });
      else if (missed.length) setNote({ kind: 'warn', text: explain?.(missed, changes) ?? t('Gespeichert. Nicht übernommen hat das Gerät: {fields}', { fields: list(missed) }) });
      else setNote({ kind: 'ok', text: t('Gespeichert') });
      return;
    }
    if (r.locked) {
      ctx.onLocked();
      return;
    }
    if (r.denied) {
      setError(t('Das Gerät hat das Speichern abgelehnt: Einstellungen lassen sich nur aus seinem lokalen Netz speichern — wie im Web-Interface.'));
      return;
    }
    setError(r.error ?? t('Speichern fehlgeschlagen'));
  }

  function discard(): void {
    ctx.onDiscard(def.sections);
    setAttempt(false);
    setBad({});
    setError(null);
    setNote(null);
  }

  return { form, attempt, busy, bad, error, note, changes, dirty, save, discard };
}

export interface JsonShellProps {
  page: JsonPage;
  ctx: JsonCtx;
  /** Zusätzliche Abschnitte direkt nach dem Abschnitt mit dieser Kennung. */
  after?: (sectionId: string) => ReactNode;
  save: ReturnType<typeof useJsonSave>;
  children?: ReactNode;
}

/** Gerüst einer statischen Seite: Hinweise, Formular und Speichern-Leiste. */
export function JsonShell({ page, ctx, after, save, children }: JsonShellProps) {
  return (
    <div className={`st-page${save.busy ? ' busy' : ''}`}>
      {save.error && <Notice kind="error">{save.error}</Notice>}
      {save.note && <Notice kind={save.note.kind}>{save.note.text}</Notice>}
      {ctx.hwPins && (
        <Notice kind="warn">
          {t('Dieses Gerät nutzt I²C-/SPI-Pins für Usermods. Die JSON-Schnittstelle der Firmware würde sie beim Speichern löschen — bitte diese Einstellungen im Web-Interface des Geräts speichern.')}{' '}
          {t('Dazu oben rechts auf „{label}“ klicken.', { label: t('Diese Seite im Web öffnen') })}
        </Notice>
      )}
      <form
        ref={save.form}
        className={`st-form${save.attempt ? ' attempted' : ''}`}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save.save();
        }}
      >
        <FormGrid>
          {jsonSections(page, ctx, save.bad, after)}
          {children}
        </FormGrid>
      </form>
      <SaveBar dirty={save.dirty} saving={save.busy} onSave={() => void save.save()} onDiscard={save.discard} />
    </div>
  );
}

/** Die Abschnitte der Feldertabelle als flache Liste — das Formularraster (FormGrid) ordnet sie selber an. */
export function jsonSections(page: JsonPage, ctx: JsonCtx, bad: Record<string, string>, after?: (sectionId: string) => ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  for (const section of JSON_PAGES[page].defs) {
    if (section.showIf && getPath(ctx.draft, section.showIf) === undefined) continue;
    out.push(
      <Section key={section.id} size={section.layout} title={section.title ? t(section.title) : null} intro={section.intro ? t(section.intro) : undefined} warn={section.warn ? t(section.warn) : undefined}>
        {section.fields.map((f) => (
          <FieldControl key={f.path} f={f} ctx={ctx} bad={bad} />
        ))}
      </Section>,
    );
    const extra = after?.(section.id);
    if (Array.isArray(extra)) out.push(...extra);
    else if (extra) out.push(extra);
  }
  return out;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function FieldControl({ f, ctx, bad }: { f: FieldDef; ctx: JsonCtx; bad: Record<string, string> }) {
  if (f.when && !getPath(ctx.draft, f.when)) return null;
  const raw = getPath(ctx.draft, f.path);
  const set = (v: unknown): void => ctx.set(f.path, v);
  const label = t(f.label);
  const hint = f.hint ? t(f.hint) : undefined;
  const error = bad[f.path];
  // ein Feld = eine Zelle des Abschnittsrasters; Zusammengesetztes (DMX-Typ und Port) nimmt die ganze Zeile
  const wrap = (node: ReactNode, path = f.path, wide = false): ReactNode => <div data-path={path} className={wide ? undefined : 'st-cell'}>{node}</div>;
  const scale = f.scale ?? 1;
  const value = num(raw);
  const off = ctx.hwPins;

  switch (f.kind) {
    case 'check': {
      // In der Form schreiben, in der das Gerät den Schalter meldet (etwa 0/1 statt false): Sonst gälte die
      // Rücknahme einer Änderung immer noch als Änderung, und der Abgleich nach dem Speichern schlug fehl.
      const on = raw === true || raw === 1;
      const asDevice = (v: boolean): unknown => (typeof raw === 'number' ? (v ? 1 : 0) : v);
      return wrap(<CheckField checked={f.invert ? !on : on} onChange={(v) => set(asDevice(f.invert ? !v : v))} label={label} hint={hint} disabled={off} />);
    }
    case 'bitmask':
      return wrap(
        <Field label={label} hint={hint} error={error} inline>
          <BitmaskInput value={num(raw) ?? 0} onChange={set} disabled={off} />
        </Field>,
      );
    case 'select':
      return wrap(
        <Field label={label} hint={hint} error={error} inline>
          <SelectInput
            value={String(raw ?? '')}
            onChange={(v) => set(f.options?.some(([n]) => String(n) === v) ? Number(v) : v)}
            options={(f.options ?? []).map(([v, name]) => ({ v: String(v), label: t(name) }))}
            disabled={off}
            required={f.required}
            width="l"
          />
        </Field>,
      );
    case 'ip':
      return wrap(
        <Field label={label} hint={hint} error={error} inline>
          <IpInput
            value={Array.isArray(raw) && raw.length === 4 ? raw.map(Number) : [NaN, NaN, NaN, NaN]}
            onChange={(v) => set(v.map((n) => (Number.isFinite(n) ? n : 0)))}
            disabled={off}
            invalid={!!error}
          />
        </Field>,
      );
    case 'latlon':
      return wrap(
        <Field label={label} hint={hint} error={error} inline>
          <LatLonInput
            value={num(raw)}
            onChange={(v) => set(v ?? 0)}
            positive={f.path.endsWith('.lt') ? 'N' : 'O'}
            negative={f.path.endsWith('.lt') ? 'S' : 'W'}
            max={f.max ?? 180}
            disabled={off}
          />
        </Field>,
      );
    case 'number':
      // Port des Netzwerk-DMX: wie die Geräteseite als Wahl aus E1.31, Art-Net oder eigenem Port
      if (f.path === 'if.live.port') {
        const port = num(raw) ?? 5568;
        const type = port === 5568 ? 'e131' : port === 6454 ? 'artnet' : 'custom';
        return wrap(
          <>
            <Field label={t('Netzwerk-DMX-Typ')} hint={hint} inline>
              <SelectInput
                value={type}
                onChange={(v) => set(v === 'e131' ? 5568 : v === 'artnet' ? 6454 : port === 5568 || port === 6454 ? 4048 : port)}
                options={[
                  { v: 'e131', label: t('E1.31 (sACN)') },
                  { v: 'artnet', label: t('Art-Net') },
                  { v: 'custom', label: t('Eigener Port') },
                ]}
                disabled={off}
                width="m"
              />
            </Field>
            {type === 'custom' && (
              <Field label={label} error={error} inline>
                <NumberInput value={port} min={f.min} max={f.max} required onChange={(n) => set(n ?? 0)} disabled={off} invalid={!!error} />
              </Field>
            )}
          </>,
          f.path,
          true,
        );
      }
      return wrap(
        <Field label={label} hint={hint} error={error} inline>
          <NumberInput
            value={value !== undefined ? value / scale : undefined}
            min={f.min !== undefined ? f.min / scale : undefined}
            max={f.max !== undefined ? f.max / scale : undefined}
            step={f.step ? f.step / scale : undefined}
            required={f.required}
            unit={f.unit}
            onChange={(n) => set(n === undefined ? undefined : Math.round(n * scale * 1e6) / 1e6)}
            disabled={off}
            width="m"
            invalid={!!error}
          />
        </Field>,
      );
    default: {
      const isPassword = f.kind === 'password';
      return wrap(
        <Field label={label} hint={hint} error={error} inline>
          <TextInput
            value={typeof raw === 'string' ? raw : ''}
            // Ein leeres Passwort würde das Gerät als „kein Passwort“ übernehmen: leer heißt hier „nicht ändern“.
            onChange={(v) => set(isPassword && v === '' ? undefined : v)}
            type={isPassword ? 'password' : 'text'}
            maxLength={f.maxLength}
            required={f.required}
            placeholder={isPassword ? t('Gespeichertes Passwort bleibt') : undefined}
            disabled={off}
            width={f.maxLength && f.maxLength > 8 ? 'l' : 'm'}
            invalid={!!error}
          />
        </Field>,
      );
    }
  }
}

/**
 * Usermods: allgemeines Formular aus der Konfiguration selbst. Jedes Usermod bringt eigene
 * Schlüssel mit — sie stehen unübersetzt so da, wie das Gerät sie meldet. Jeder Zweig meldet
 * seinen neuen Wert nach oben, bis ganz oben der Abschnitt `um` gesetzt wird: so stimmen auch
 * Arrays und beliebig verschachtelte Objekte, ohne dass ein Pfad sie adressieren müsste.
 */

import { t } from '../../../shared/i18n';
import { getPath } from '../../../shared/settings-cfg';
import { CheckField, Field, NumberInput, Row, Section, TextInput } from './atoms';
import { JsonShell, useJsonSave, type JsonCtx } from './JsonPage';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

type Kind = 'object' | 'array' | 'bool' | 'number' | 'string';

const kindOf = (v: unknown): Kind => (Array.isArray(v) ? 'array' : isObj(v) ? 'object' : typeof v === 'boolean' ? 'bool' : typeof v === 'number' ? 'number' : 'string');

export function UsermodPage({ ctx }: { ctx: JsonCtx }) {
  const save = useJsonSave('um', ctx);
  const um = getPath(ctx.draft, 'um');
  const mods = isObj(um) ? Object.entries(um) : [];
  return (
    <JsonShell page="um" ctx={ctx} save={save}>
      {mods.length === 0 && <p className="muted">{t('Dieses Gerät hat keine Usermods mit Einstellungen.')}</p>}
      {mods.map(([name, value]) => (
        <Section key={name} title={name}>
          <UmValue label={name} value={value} top off={ctx.hwPins} commit={(v) => ctx.set('um', { ...(um as Record<string, unknown>), [name]: v })} />
        </Section>
      ))}
    </JsonShell>
  );
}

function UmValue({ label, value, commit, off, top = false }: { label: string; value: unknown; commit(v: unknown): void; off: boolean; top?: boolean }) {
  switch (kindOf(value)) {
    case 'object': {
      const obj = value as Record<string, unknown>;
      const entries = Object.entries(obj);
      // einfache Werte nebeneinander (st-grid), verschachtelte und Listen nehmen die ganze Breite
      return (
        <div className="st-group st-grid">
          {!top && <h4>{label}</h4>}
          {entries.length === 0 && <p className="muted">{t('(leer)')}</p>}
          {entries.map(([k, v]) => (
            <UmValue key={k} label={k} value={v} off={off} commit={(nv) => commit({ ...obj, [k]: nv })} />
          ))}
        </div>
      );
    }
    case 'array':
      return <UmArray label={label} value={value as unknown[]} off={off} commit={commit} />;
    case 'bool':
      return <CheckField checked={value === true} onChange={commit} label={label} disabled={off} />;
    case 'number':
      return (
        <Field label={label} inline>
          <NumberInput value={value as number} step="any" onChange={(n) => commit(n ?? 0)} disabled={off} />
        </Field>
      );
    default:
      return (
        <Field label={label} inline>
          <TextInput value={typeof value === 'string' ? value : ''} placeholder={value === null ? 'null' : undefined} onChange={commit} width="l" disabled={off} />
        </Field>
      );
  }
}

/** Liste: gleichartige einfache Werte als bearbeitbare Zeile, sonst jedes Element mit seinem eigenen Feld. */
function UmArray({ label, value, off, commit }: { label: string; value: unknown[]; off: boolean; commit(v: unknown): void }) {
  const first = kindOf(value[0]);
  const flat = (first === 'bool' || first === 'number' || first === 'string') && value.every((v) => kindOf(v) === first);
  const replace = (i: number, v: unknown): void => commit(value.map((x, j) => (j === i ? v : x)));
  const remove = (i: number): void => commit(value.filter((_x, j) => j !== i));
  const add = (): void => commit([...value, first === 'bool' ? false : first === 'number' ? 0 : first === 'object' ? {} : first === 'array' ? [] : '']);
  const addBtn = (
    <Row>
      <button type="button" className="btn small" disabled={off} onClick={add}>
        {t('Hinzufügen')}
      </button>
    </Row>
  );
  const removeBtn = (i: number) => (
    <button type="button" className="icon-btn" title={t('Entfernen')} aria-label={t('Entfernen')} disabled={off} onClick={() => remove(i)}>
      ×
    </button>
  );
  if (!flat) {
    return (
      <div className="st-group">
        <h4>{label}</h4>
        {value.map((v, i) => (
          <div className="st-list-row" key={i}>
            <UmValue label={`${label}[${i}]`} value={v} off={off} commit={(nv) => replace(i, nv)} />
            {removeBtn(i)}
          </div>
        ))}
        {addBtn}
      </div>
    );
  }
  return (
    <Field label={label} inline>
      <div className="st-list">
        {value.map((v, i) => (
          <Row key={i} className="st-list-row">
            {first === 'bool' ? (
              <CheckField checked={v === true} onChange={(b) => replace(i, b)} label={String(i + 1)} disabled={off} />
            ) : first === 'number' ? (
              <NumberInput value={typeof v === 'number' ? v : undefined} step="any" disabled={off} onChange={(n) => replace(i, n ?? 0)} />
            ) : (
              <TextInput value={typeof v === 'string' ? v : ''} width="l" disabled={off} onChange={(s) => replace(i, s)} />
            )}
            {removeBtn(i)}
          </Row>
        ))}
        {addBtn}
      </div>
    </Field>
  );
}

/** Bausteine der Einstellungsformulare: Abschnitte, Felder, Schalter, Listenzeilen und die Speichern-Leiste. */

import { Children, cloneElement, createContext, Fragment, isValidElement, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../../../shared/i18n';
import { pairSizes, type SectionSize } from '../../../shared/settings-layout';
import { Check } from '../controls';

export interface SectionProps {
  id?: string;
  title?: ReactNode;
  intro?: ReactNode;
  warn?: ReactNode;
  actions?: ReactNode;
  /** `half`: teilt sich die Zeile mit dem nächsten kleinen Abschnitt (siehe FormGrid). */
  size?: SectionSize;
  children: ReactNode;
}

export function Section({ id, title, intro, warn, actions, size = 'full', children }: SectionProps) {
  return (
    <section id={id} tabIndex={id ? -1 : undefined} className={`st-sec${size === 'half' ? ' half' : ''}`}>
      {(title || actions) && (
        <div className="st-sec-head">
          {title && <h3>{title}</h3>}
          {actions && <div className="st-sec-actions">{actions}</div>}
        </div>
      )}
      {warn && <p className="st-warn">{warn}</p>}
      {intro && <p className="st-intro">{intro}</p>}
      <div className="st-grid">{children}</div>
    </section>
  );
}

/** Breite eines Formularelements: nur `size="half"` teilt sich eine Zeile — gilt für Abschnitte und für Komponenten, die einen Abschnitt rendern und `size` durchreichen. */
const sizeOf = (el: ReactNode): SectionSize => (isValidElement<{ size?: SectionSize }>(el) && el.props.size === 'half' ? 'half' : 'full');

/** Kinder samt Fragmenten (und Arrays) in eine Liste — die Seiten geben ihre Abschnitte in einem Fragment zurück. */
function flatten(nodes: ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  for (const child of Children.toArray(nodes)) {
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) out.push(...flatten(child.props.children));
    else out.push(child);
  }
  return out;
}

/**
 * Ordnet die Abschnitte eines Formulars in zwei Spalten: Halbbreite liegen nebeneinander, alles andere
 * nimmt die ganze Zeile. Ein halber Abschnitt ohne Nachbarn wird an Ort und Stelle voll — die Reihenfolge
 * bleibt erhalten, und es gibt keine Lücken (pairSizes).
 */
export function FormGrid({ children }: { children: ReactNode }) {
  const items = flatten(children);
  const sizes = pairSizes(items.map(sizeOf));
  return (
    <>
      {items.map((el, i) => (sizeOf(el) === 'half' && sizes[i] === 'full' && isValidElement<{ size?: SectionSize }>(el) ? cloneElement(el, { size: 'full' }) : el))}
    </>
  );
}

/** Beschriftung mit Erklärung über einem Steuerelement; `inline` stellt sie links davon. */
export function Field({
  label,
  hint,
  error,
  inline,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  inline?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`st-field${inline ? ' inline' : ''}${error ? ' has-error' : ''}`}>
      <span className="st-label">{label}</span>
      <div className="st-control">
        {children}
        {error ? <p className="st-error">{error}</p> : hint ? <p className="st-hint">{hint}</p> : null}
      </div>
    </div>
  );
}

type Width = 's' | 'm' | 'l' | 'xl';

export function TextInput({
  value,
  onChange,
  type = 'text',
  maxLength,
  required,
  placeholder,
  disabled,
  unit,
  width = 'm',
  title,
  invalid,
  onKeyDown,
  autoFocus,
}: {
  value: string;
  onChange(v: string): void;
  type?: 'text' | 'password';
  maxLength?: number;
  required?: boolean;
  placeholder?: string;
  disabled?: boolean;
  unit?: string;
  width?: Width;
  title?: string;
  invalid?: boolean;
  onKeyDown?(e: React.KeyboardEvent<HTMLInputElement>): void;
  autoFocus?: boolean;
}) {
  return (
    <span className={`st-input w-${width}`}>
      <input
        type={type}
        value={value}
        maxLength={maxLength}
        required={required}
        placeholder={placeholder}
        disabled={disabled}
        title={title}
        aria-invalid={invalid || undefined}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        autoFocus={autoFocus}
      />
      {unit && <span className="st-unit">{unit}</span>}
    </span>
  );
}

const fmt = (n: number | undefined, digits = 2): string => (n === undefined || !Number.isFinite(n) ? '' : String(Number(n.toFixed(digits))));

/**
 * Zahlenfeld. Während der Eingabe gilt der getippte Text (auch „-“ oder leer), erst ein gültiger
 * Wert wird übernommen; beim Verlassen steht wieder der übernommene Wert im Feld.
 */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  step,
  required,
  disabled,
  unit,
  width = 's',
  invalid,
}: {
  value: number | undefined;
  onChange(v: number | undefined): void;
  min?: number;
  max?: number;
  /** Zahl für feste Schritte, `any` für beliebige Dezimalwerte (Usermod-Einstellungen). */
  step?: number | 'any';
  required?: boolean;
  disabled?: boolean;
  unit?: string;
  width?: Width;
  invalid?: boolean;
}) {
  const [text, setText] = useState(() => fmt(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value]);
  const digits = step === 'any' ? 4 : step && step < 1 ? 3 : 0;
  const update = (raw: string): void => {
    setText(raw);
    const n = Number(raw);
    onChange(raw.trim() === '' || !Number.isFinite(n) ? undefined : n);
  };
  return (
    <span className={`st-input w-${width}`}>
      <input
        type="number"
        inputMode="decimal"
        value={text}
        min={min}
        max={max}
        step={step}
        required={required}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onFocus={() => (focused.current = true)}
        onBlur={() => {
          focused.current = false;
          setText(fmt(value, digits));
        }}
        onChange={(e) => update(e.target.value)}
      />
      {unit && <span className="st-unit">{unit}</span>}
    </span>
  );
}

export interface SelectOption {
  v: string;
  label: string;
  disabled?: boolean;
}

export function SelectInput({
  value,
  onChange,
  options,
  disabled,
  required,
  width = 'm',
  label,
}: {
  value: string;
  onChange(v: string): void;
  options: ReadonlyArray<SelectOption>;
  disabled?: boolean;
  required?: boolean;
  width?: Width;
  /** Barrierefreier Name, wenn das Feld ohne sichtbare Beschriftung steht. */
  label?: string;
}) {
  const known = options.some((o) => o.v === value);
  return (
    <span className={`st-input w-${width}`}>
      <select value={value} disabled={disabled} required={required} aria-label={label} onChange={(e) => onChange(e.target.value)}>
        {!known && <option value={value}>{value}</option>}
        {options.map((o) => (
          <option key={o.v} value={o.v} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}

export function CheckField({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange(v: boolean): void;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className="st-check">
      <Check checked={checked} onChange={onChange} disabled={disabled}>
        {label}
      </Check>
      {hint && <p className="st-hint">{hint}</p>}
    </div>
  );
}

/** Vier Oktett-Felder für eine IP-Adresse; NaN steht für ein leeres Feld. */
export function IpInput({ value, onChange, disabled, invalid }: { value: number[]; onChange(v: number[]): void; disabled?: boolean; invalid?: boolean }) {
  return (
    <span className="st-ip" role="group">
      {[0, 1, 2, 3].map((i) => (
        <Fragment key={i}>
          {i > 0 && '.'}
          <input
            type="number"
            inputMode="numeric"
            className="w-octet"
            min={0}
            max={255}
            required
            disabled={disabled}
            aria-invalid={invalid || undefined}
            value={Number.isFinite(value[i]) ? value[i] : ''}
            onChange={(e) => {
              const n = Number(e.target.value);
              const next = value.slice();
              next[i] = e.target.value === '' || !Number.isFinite(n) ? NaN : n;
              onChange(next);
            }}
          />
        </Fragment>
      ))}
    </span>
  );
}

/** Acht Kontrollkästchen für die Sync-Gruppen (Bit 0 = Gruppe 1 … Bit 7 = Gruppe 8). */
export function BitmaskInput({ value, onChange, disabled }: { value: number; onChange(v: number): void; disabled?: boolean }) {
  return (
    <span className="st-bits" role="group">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((bit) => (
        <label key={bit} className="st-bit" title={t('Gruppe {n}', { n: bit + 1 })}>
          <input
            type="checkbox"
            disabled={disabled}
            checked={((value >> bit) & 1) === 1}
            onChange={(e) => onChange(e.target.checked ? value | (1 << bit) : value & ~(1 << bit))}
          />
          {bit + 1}
        </label>
      ))}
    </span>
  );
}

/** Halbkugel (N/S bzw. O/W) und Betrag — WLED speichert Breiten- und Längengrad vorzeichenbehaftet. */
export function LatLonInput({
  value,
  onChange,
  negative,
  positive,
  max,
  disabled,
}: {
  value: number | undefined;
  onChange(v: number | undefined): void;
  negative: string;
  positive: string;
  max: number;
  disabled?: boolean;
}) {
  const south = (value ?? 0) < 0;
  const magnitude = Math.abs(value ?? 0);
  return (
    <span className="st-inline">
      <select
        aria-label={t('Halbkugel')}
        disabled={disabled}
        value={south ? 'S' : 'N'}
        onChange={(e) => onChange(value === undefined ? undefined : e.target.value === 'S' ? -Math.abs(value) : Math.abs(value))}
      >
        <option value="N">{positive}</option>
        <option value="S">{negative}</option>
      </select>
      <NumberInput
        value={value === undefined ? undefined : magnitude}
        min={0}
        max={max}
        step={0.01}
        disabled={disabled}
        unit="°"
        onChange={(m) => onChange(m === undefined ? undefined : south ? -m : m)}
      />
    </span>
  );
}

export function Notice({ kind = 'info', children, actions }: { kind?: 'info' | 'ok' | 'warn' | 'error'; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className={`st-notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <div className="st-notice-text">{children}</div>
      {actions && <div className="st-notice-actions">{actions}</div>}
    </div>
  );
}

export function Row({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`st-row ${className}`}>{children}</div>;
}

/** Eines der Felder eines zweispaltigen Abschnitts (alles andere nimmt dort die ganze Breite). */
export function Cell({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`st-cell ${className}`}>{children}</div>;
}

/**
 * Zeile einer Liste (Tasten, Panels, Overrides …): Titel links, rechts die Steuerelemente in Zeilen (`Row`).
 * `head` zeichnet die Zeile als Spaltenüberschrift der Zeilen darunter.
 */
export function ItemRow({ title, head = false, children }: { title?: ReactNode; head?: boolean; children: ReactNode }) {
  return (
    <div className={`st-item${head ? ' head' : ''}`}>
      <div className="st-item-title">{title}</div>
      <div className="st-item-body">{children}</div>
    </div>
  );
}

/** Spaltenbreite ohne Steuerelement — für Überschriften über Listenzeilen. */
export function Col({ width = 'm', children }: { width?: Width; children?: ReactNode }) {
  return <span className={`st-col w-${width}`}>{children}</span>;
}

/** Anzahl der übrigen Seiten mit Änderungen; vom Fenster gesetzt, damit alle JSON- und Schattenseiten denselben Hinweis zeigen. */
export const OtherDirtyPagesContext = createContext(0);

/** Leiste am Seitenende; erscheint nur bei ungespeicherten Änderungen. */
export function SaveBar({
  dirty,
  saving,
  disabled,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  disabled?: boolean;
  onSave(): void;
  onDiscard(): void;
}) {
  const otherDirty = useContext(OtherDirtyPagesContext);
  if (!dirty && !saving) return null;
  return (
    <div className="st-savebar">
      <span className="st-savebar-note">
        {t('Ungespeicherte Änderungen')}
        {otherDirty > 0 && <span className="st-savebar-other"> · {t('Weitere Seiten mit ungespeicherten Änderungen: {n}', { n: otherDirty })}</span>}
      </span>
      <button type="button" className="btn ghost" disabled={saving} onClick={onDiscard}>
        {t('Verwerfen')}
      </button>
      <button type="button" className="btn primary" disabled={saving || disabled} onClick={onSave}>
        {saving ? t('Speichert …') : t('Diese Seite speichern')}
      </button>
    </div>
  );
}

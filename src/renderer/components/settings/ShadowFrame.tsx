/** Rahmen einer Schattenseite: Lade- und Fehlerzustand, Hinweise, Speichern-Leiste und die Auffangliste. */

import { useMemo, useState, type ReactNode } from 'react';
import { t } from '../../../shared/i18n';
import type { DevicePage } from '../../../shared/types';
import { Notice, SaveBar, Section } from './atoms';
import { ShadowControl, effectNote, localizeAlerts, type ShadowPageApi, type ShadowSaveOutcome } from './ShadowPage';

export type OpenWeb = (page: DevicePage) => void;

export function failureText(outcome: ShadowSaveOutcome): ReactNode {
  if (outcome.failure === 'denied')
    return t('Das Gerät hat das Speichern abgelehnt: Einstellungen lassen sich nur aus seinem lokalen Netz speichern — wie im Web-Interface.');
  if (outcome.failure === 'ota-locked') return t('Das Gerät hat das Speichern abgelehnt: Hebe zuerst die OTA-Sperre in den Sicherheitseinstellungen auf.');
  if (outcome.failure === 'timeout') return t('Das Gerät hat nicht geantwortet.');
  const lines = localizeAlerts(outcome.alerts);
  if (lines.length) return lines.map((line, i) => <p key={i}>{line}</p>);
  return outcome.failure === 'invalid'
    ? t('Die Einstellungen wurden nicht übernommen: Bitte prüfe die markierten Felder.')
    : t('Das Gerät hat die Einstellungen nicht übernommen.');
}

function loadError(api: ShadowPageApi): string {
  if (api.error === 'timeout') return t('Das Gerät hat die Seite nicht rechtzeitig geladen.');
  return t('Die Einstellungsseite des Geräts konnte nicht geladen werden.');
}

/**
 * Auffangliste: alles Sichtbare, was die Seite nicht an seinen Platz gesetzt hat — so geht auch ein Feld,
 * das eine neuere Firmware ergänzt, nicht verloren. Gehört ans Ende jeder Seite: Erst nach dem Rendern der
 * Seite steht fest, welche Felder platziert sind.
 */
export function ShadowRest({ api, placed }: { api: ShadowPageApi; placed: Set<string> }) {
  const view = api.view!;
  const rest = view.order.filter((n) => {
    const f = view.fields[n];
    return f && f.vis && !Array.isArray(f.v) && !placed.has(n);
  });
  if (rest.length === 0) return null;
  return (
    <Section title={t('Weitere Einstellungen')}>
      {rest.map((name) => (
        <ShadowControl
          key={name}
          page={api.page}
          name={name}
          field={view.fields[name]}
          value={api.value(name)}
          onChange={(v) => api.set(name, v)}
          disabled={api.busy}
          invalid={api.invalid[name]}
        />
      ))}
    </Section>
  );
}

/** Rahmen mit Zuständen; `children` rendert das Formular selbst — als FormGrid der Abschnitte, endend mit ShadowRest. */
export function ShadowFrame({ api, web, children }: { api: ShadowPageApi; web: OpenWeb; children: (placed: Set<string>) => ReactNode }) {
  const [outcome, setOutcome] = useState<ShadowSaveOutcome | null>(null);
  const view = api.view;
  const placed = useMemo(() => new Set<string>(), [view]);

  if (!view) {
    if (api.status === 'loading' || api.status === 'idle') return <p className="muted st-loading">{t('Lädt …')}</p>;
    return (
      <Notice
        kind="error"
        actions={
          <>
            <button type="button" className="btn" onClick={() => void api.revert()}>
              {t('Erneut versuchen')}
            </button>
            <button type="button" className="btn ghost" onClick={() => web(api.page)}>
              {t('Diese Seite im Web öffnen')}
            </button>
          </>
        }
      >
        {loadError(api)}
      </Notice>
    );
  }

  async function save(): Promise<void> {
    const result = await api.save();
    if (result) setOutcome(result);
  }

  return (
    <div className={`st-page${api.busy ? ' busy' : ''}`}>
      {api.status === 'error' && api.error !== 'locked' && <Notice kind="warn">{loadError(api)}</Notice>}
      {outcome?.ok && (
        <Notice kind="ok">
          {effectNote(outcome.effect)}
          {localizeAlerts(outcome.alerts).map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </Notice>
      )}
      {outcome && !outcome.ok && <Notice kind="error">{failureText(outcome)}</Notice>}
      <form
        className="st-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {children(placed)}
      </form>
      <SaveBar dirty={api.dirty} saving={api.busy} disabled={api.status === 'loading'} onSave={() => void save()} onDiscard={() => void api.revert()} />
    </div>
  );
}

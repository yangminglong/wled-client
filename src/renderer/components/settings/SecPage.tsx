/** Sicherheit: OTA-Sperre, Update-Regeln, Einstellungs-PIN, Sicherung, Firmware-Update und Neustart. */

import { useState } from 'react';
import { t } from '../../../shared/i18n';
import { getPath } from '../../../shared/settings-cfg';
import type { SectionSize } from '../../../shared/settings-layout';
import { wled } from '../../lib/store';
import { Field, Notice, Row, Section, TextInput } from './atoms';
import { JsonShell, useJsonSave, type JsonCtx } from './JsonPage';

export function SecPage({ ctx }: { ctx: JsonCtx }) {
  const save = useJsonSave(
    'sec',
    ctx,
    () => {
      // Eine Sperre ohne Passwort schützte nichts: sie ließe sich jederzeit ohne Eingabe wieder aufheben.
      if (getPath(ctx.draft, 'ota.lock') === true && !getPath(ctx.draft, 'ota.psk') && !getPath(ctx.cfg, 'ota.pskl')) return t('Für die OTA-Sperre ist eine Passphrase nötig.');
      return null;
    },
    (_missed, changes) =>
      // Bei gesperrtem OTA ignoriert das Gerät alle Änderungen, wenn die mitgeschickte Passphrase falsch ist.
      changes.includes('ota.psk') && getPath(ctx.cfg, 'ota.lock') === true ? t('OTA-Passphrase falsch: Das Gerät hat die Änderungen nicht übernommen.') : null,
  );
  return (
    <JsonShell
      page="sec"
      ctx={ctx}
      save={save}
      after={(id) =>
        id === 'update'
          ? [
              <PinSection key="pin" ctx={ctx} />,
              <BackupSection key="backup" ctx={ctx} />,
              <Section key="firmware" size="half" title={t('Firmware-Update')} intro={t('Eine neue Firmware spielst du über die Update-Seite des Geräts ein — sie öffnet in einem eigenen Fenster.')}>
                <Row>
                  <button type="button" className="btn" onClick={() => ctx.web('update')}>
                    {t('Update-Seite des Geräts öffnen')}
                  </button>
                </Row>
              </Section>,
              <Section key="reboot" size="half" title={t('Neustart')}>
                <Row>
                  <button type="button" className="btn" onClick={() => void wled.command(ctx.id, { rb: true }).then(() => ctx.onReboot())}>
                    {t('Gerät neu starten')}
                  </button>
                </Row>
              </Section>,
            ]
          : null
      }
    />
  );
}

/** PIN setzen, ändern oder entfernen — über den Formularweg der Geräteseite (main/settings.ts). */
function PinSection({ ctx, size }: { ctx: JsonCtx; size?: SectionSize }) {
  const [pin, setPin] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const otaLocked = getPath(ctx.draft, 'ota.lock') === true;
  const pinSet = ctx.pinSet !== false;
  const valid = /^\d{4}$/.test(pin) && pin !== '0000';

  async function apply(next: string | null): Promise<void> {
    setBusy(true);
    setError(null);
    setNote(null);
    const r = await wled.settingsSetPin(ctx.id, next, otaLocked ? pass || undefined : undefined);
    setBusy(false);
    if (r.ok) {
      setNote(next ? t('PIN geändert') : t('PIN entfernt'));
      setPin('');
      setPass('');
      setConfirmRemove(false);
      ctx.onPinChanged?.(!!next);
      return;
    }
    if (r.locked) {
      ctx.onLocked();
      return;
    }
    if (r.password) setError(t('OTA-Passphrase falsch.'));
    else if (r.denied) setError(t('Das Gerät hat das Speichern abgelehnt: Einstellungen lassen sich nur aus seinem lokalen Netz speichern — wie im Web-Interface.'));
    else setError(r.error ?? t('PIN ändern fehlgeschlagen'));
  }

  // Enter im PIN-Feld soll den PIN senden, nicht die OTA-Einstellungen der Seite speichern
  const enter = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (valid && !busy) void apply(pin);
  };

  return (
    <Section
      size={size}
      title={t('Einstellungs-PIN')}
      intro={pinSet ? t('Das Gerät verlangt den PIN, bevor jemand seine Einstellungen öffnet oder ändert.') : t('Ohne PIN kann jeder im Netzwerk des Geräts seine Einstellungen ändern.')}
    >
      <Row className="st-wrap">
        <Field label={pinSet ? t('Neuer PIN') : t('PIN')} hint={t('Vier Ziffern, nicht 0000.')} inline>
          <TextInput
            value={pin}
            onChange={(v) => {
              setPin(v.replace(/\D/g, '').slice(0, 4));
              setConfirmRemove(false);
            }}
            onKeyDown={enter}
            maxLength={4}
            width="s"
            disabled={busy}
            invalid={pin.length === 4 && !valid}
          />
        </Field>
        <button type="button" className="btn primary" disabled={busy || !valid} onClick={() => void apply(pin)}>
          {pinSet ? t('PIN ändern') : t('PIN setzen')}
        </button>
        {pinSet &&
          (confirmRemove ? (
            <>
              <span className="muted">{t('PIN wirklich entfernen?')}</span>
              <button type="button" className="btn danger" disabled={busy} onClick={() => void apply(null)}>
                {t('Entfernen')}
              </button>
              <button type="button" className="btn ghost" onClick={() => setConfirmRemove(false)}>
                {t('Abbrechen')}
              </button>
            </>
          ) : (
            <button type="button" className="btn" disabled={busy || pin.length > 0} onClick={() => setConfirmRemove(true)}>
              {t('PIN entfernen')}
            </button>
          ))}
      </Row>
      {otaLocked && (
        <Row>
          <Field label={t('OTA-Passphrase')} hint={t('OTA ist gesperrt: Das Gerät verlangt die gespeicherte Passphrase für jede Änderung auf dieser Seite.')} inline>
            <TextInput value={pass} onChange={setPass} type="password" maxLength={32} width="l" disabled={busy} onKeyDown={enter} />
          </Field>
        </Row>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {note && <Notice kind="ok">{note}</Notice>}
    </Section>
  );
}

type What = 'presets' | 'cfg';

/** Presets oder Konfiguration als Datei sichern und wieder einspielen — wie die Schaltflächen der Sicherheitsseite. */
function BackupSection({ ctx, size }: { ctx: JsonCtx; size?: SectionSize }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<What | null>(null);

  async function run(what: What, action: 'backup' | 'restore'): Promise<void> {
    setBusy(true);
    setError(null);
    setNote(null);
    setConfirm(null);
    const r = action === 'backup' ? await wled.settingsBackup(ctx.id, what) : await wled.settingsRestore(ctx.id, what);
    setBusy(false);
    if (!r.ok && r.locked) {
      ctx.onLocked();
      return;
    }
    if (!r.ok) {
      setError(r.error ?? t('Fehlgeschlagen'));
      return;
    }
    if (r.canceled) return;
    if (action === 'backup') setNote(what === 'cfg' ? t('Konfiguration gesichert.') : t('Presets gesichert.'));
    else if (what === 'cfg') ctx.onReboot();
    else {
      setNote(t('Presets wiederhergestellt.'));
      void wled.refresh(ctx.id);
    }
  }

  return (
    <Section
      size={size}
      title={t('Sicherung und Wiederherstellung')}
      intro={t(
        'Sichere die Presets oder die ganze Konfiguration als Datei und spiele sie später — auch auf einem anderen Gerät — wieder ein. Eine wiederhergestellte Konfiguration enthält Netzwerk- und Sicherheitseinstellungen mit; das Gerät startet danach neu.',
      )}
    >
      <Row className="st-wrap">
        <button type="button" className="btn" disabled={busy} onClick={() => void run('presets', 'backup')}>
          {t('Presets sichern')}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void run('cfg', 'backup')}>
          {t('Konfiguration sichern')}
        </button>
      </Row>
      <Row className="st-wrap">
        {confirm ? (
          <>
            <span>{confirm === 'cfg' ? t('Die aktuelle Konfiguration wird ersetzt und das Gerät startet neu. Fortfahren?') : t('Die aktuellen Presets werden ersetzt. Fortfahren?')}</span>
            <button type="button" className="btn danger" disabled={busy} onClick={() => void run(confirm, 'restore')}>
              {t('Wiederherstellen')}
            </button>
            <button type="button" className="btn ghost" onClick={() => setConfirm(null)}>
              {t('Abbrechen')}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn" disabled={busy} onClick={() => setConfirm('presets')}>
              {t('Presets wiederherstellen')} …
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setConfirm('cfg')}>
              {t('Konfiguration wiederherstellen')} …
            </button>
          </>
        )}
      </Row>
      {error && <Notice kind="error">{error}</Notice>}
      {note && <Notice kind="ok">{note}</Notice>}
    </Section>
  );
}

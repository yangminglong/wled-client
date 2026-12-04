/** WLAN und Netzwerk: Verbindungen, DNS/mDNS, Access Point, Leistung, ESP-NOW — gespeichert von der Geräteseite. */

import { useState } from 'react';
import { t } from '../../../shared/i18n';
import { SHADOW_TITLES } from '../../../shared/settings-labels';
import { isMac12, normalizeMac } from '../../../shared/settings-shadow';
import type { SettingsNetwork } from '../../../shared/types';
import { Icon } from '../Icon';
import { wled } from '../../lib/store';
import { Field, FormGrid, Notice, NumberInput, Row, Section, TextInput } from './atoms';
import { ShadowFrame, ShadowRest, type OpenWeb } from './ShadowFrame';
import { placer, type ShadowPageApi } from './ShadowPage';

type Scan = { status: 'idle' | 'running' | 'done'; networks: SettingsNetwork[]; error?: string };

export function WifiPage({ id, api, web }: { id: string; api: ShadowPageApi; web: OpenWeb }) {
  return (
    <ShadowFrame api={api} web={web}>
      {(placed) => <WifiForm id={id} api={api} placed={placed} />}
    </ShadowFrame>
  );
}

function WifiForm({ id, api, placed }: { id: string; api: ShadowPageApi; placed: Set<string> }) {
  const { ctl, row, mark } = placer(api, placed);
  const view = api.view!;
  const meta = view.meta as Record<string, any>;
  const nets = view.rows.net ?? [];
  const remotes = view.rows.remote ?? [];
  const [scan, setScan] = useState<Scan>({ status: 'idle', networks: [] });
  const [target, setTarget] = useState(0);
  const [mac, setMac] = useState('');

  async function runScan(): Promise<void> {
    setScan({ status: 'running', networks: [] });
    const r = await wled.settingsScan(id);
    setScan({ status: 'done', networks: r.ok ? (r.networks ?? []) : [], error: r.ok ? undefined : r.error });
  }

  /** Vier Oktett-Felder (IP, Gateway, Maske) als ein Steuerelement. */
  const octets = (base: string, i: number, label: string, hint?: string) => {
    const names = [0, 1, 2, 3].map((k) => `${base}${i}${k}`);
    if (!view.fields[names[0]]) return null;
    mark(...names);
    if (!view.fields[names[0]].vis) return null;
    return (
      <Field label={label} hint={hint} inline>
        <span className="st-ip">
          {names.map((n, k) => (
            <span key={n} className="st-octet">
              {k > 0 && '.'}
              <NumberInput
                value={api.value(n) === '' ? undefined : Number(api.value(n))}
                min={0}
                max={255}
                required
                width="s"
                disabled={api.busy}
                invalid={!!api.invalid[n]}
                onChange={(v) => api.set(n, v === undefined ? '' : String(v))}
              />
            </span>
          ))}
        </span>
      </Field>
    );
  };

  const maxNets = typeof meta.maxNetworks === 'number' ? meta.maxNetworks : 3;
  const espNowOn = api.value('RE') === '1';
  mark('D0', 'D1', 'D2', 'D3', 'CM');

  return (
    <FormGrid>
      <Section
        title={t('Drahtlosnetzwerk')}
        intro={t('Client-IP: {ip}', { ip: meta.clientIp ?? t('Nicht verbunden') })}
        actions={
          <button type="button" className="btn small" disabled={scan.status === 'running'} onClick={() => void runScan()}>
            <Icon name="search" size={14} />
            {scan.status === 'running' ? t('Suche …') : t('Netzwerke suchen')}
          </button>
        }
      >
        {scan.status === 'running' && <p className="muted">{t('Das Gerät sucht jetzt nach Netzwerken — das dauert einige Sekunden.')}</p>}
        {scan.status === 'done' && scan.error && <Notice kind="error">{scan.error}</Notice>}
        {scan.status === 'done' && !scan.error && scan.networks.length === 0 && <p className="muted">{t('Keine Netzwerke gefunden.')}</p>}
        {scan.networks.length > 0 && (
          <div className="st-scan" role="list">
            <p className="muted">{t('Ein Netz anklicken, um es in das markierte WLAN zu übernehmen.')}</p>
            {scan.networks.map((n) => (
              <button
                type="button"
                key={`${n.ssid}:${n.bssid}`}
                role="listitem"
                className="st-scan-item"
                disabled={api.busy}
                title={`${n.bssid || ''}`}
                onClick={() => {
                  api.set(`CS${target}`, n.ssid);
                  if (n.bssid) api.set(`BS${target}`, n.bssid.replace(/:/g, '').toUpperCase());
                }}
              >
                <Icon name="wifi" size={14} />
                <span className="st-scan-ssid">{n.ssid || t('(verstecktes Netz)')}</span>
                <span className="muted">
                  {n.rssi} dBm · {t('Kanal {n}', { n: n.channel })}
                  {n.enc === 0 ? ` · ${t('offen')}` : ''}
                </span>
              </button>
            ))}
          </div>
        )}

        {nets.length > 1 && (
          <div className="st-list-head">
            {nets.map((_names, i) => (
              <label key={i} className="st-pick">
                <input type="radio" name="st-wifi-target" checked={target === i} onChange={() => setTarget(i)} />
                {t('Übernehmen in WLAN {n}', { n: i + 1 })}
              </label>
            ))}
          </div>
        )}
        {nets.map((names, i) => (
          <div className={`st-card${target === i ? ' active' : ''}`} key={`${i}:${names.join()}`} onClick={() => setTarget(i)}>
            <div className="st-card-head">
              <h4>{t(SHADOW_TITLES.net, { n: i + 1 })}</h4>
              {nets.length > 1 && i === nets.length - 1 && (
                <button type="button" className="btn small ghost" disabled={api.busy} onClick={() => void api.op([{ op: 'rows', list: 'net', delta: -1 }])}>
                  {t('Entfernen')}
                </button>
              )}
            </div>
            <div className="st-grid">
              {ctl(`CS${i}`, { label: t('Netzwerkname (SSID)'), width: 'l' })}
              {ctl(`PW${i}`)}
              {octets('IP', i, t('Statische IP-Adresse'), i === 0 ? t('0.0.0.0 = DHCP. Wird auch für Ethernet verwendet.') : t('0.0.0.0 = DHCP'))}
              {octets('GW', i, t('Statisches Gateway'))}
              {octets('SN', i, t('Statische Subnetzmaske'))}
              {ctl(`BS${i}`, { width: 'm' })}
              {view.fields[`ET${i}`]?.vis && ctl(`ET${i}`, { width: 'l' })}
              {view.fields[`EA${i}`]?.vis && ctl(`EA${i}`, { width: 'l' })}
              {view.fields[`EI${i}`]?.vis && ctl(`EI${i}`, { width: 'l' })}
              {names.filter((n) => !placed.has(n) && view.fields[n]?.vis).map((n) => ctl(n))}
            </div>
          </div>
        ))}
        <Row>
          <button type="button" className="btn small" disabled={api.busy || nets.length >= maxNets} onClick={() => void api.op([{ op: 'rows', list: 'net', delta: 1 }])}>
            {t('WLAN hinzufügen')}
          </button>
          <button type="button" className="btn small" disabled={api.busy || nets.length <= 1} onClick={() => void api.op([{ op: 'rows', list: 'net', delta: -1 }])}>
            {t('WLAN entfernen')}
          </button>
        </Row>
      </Section>

      {view.fields.ETH?.vis && <Section size="half" title={t('Ethernet-Typ')}>{ctl('ETH')}</Section>}

      <Section size="half" title={t('DNS und mDNS')}>
        <Field label={t('DNS-Serveradresse')} inline>
          <span className="st-ip">
            {['D0', 'D1', 'D2', 'D3'].map((n, k) => (
              <span key={n} className="st-octet">
                {k > 0 && '.'}
                <NumberInput value={api.value(n) === '' ? undefined : Number(api.value(n))} min={0} max={255} required width="s" disabled={api.busy} onChange={(v) => api.set(n, v === undefined ? '' : String(v))} />
              </span>
            ))}
          </span>
        </Field>
        <Field label={t('mDNS-Adresse')} hint={t('Leer lassen für kein mDNS. Erreichbar unter http://<Name>.local')} inline>
          <span className="st-inline">
            <span className="muted">http://</span>
            <TextInput value={api.value('CM')} onChange={(v) => api.set('CM', v)} maxLength={view.fields.CM?.maxLen} disabled={api.busy} width="m" />
            <span className="muted">.local</span>
          </span>
        </Field>
      </Section>

      <Section size="half" title={t('Access Point')} intro={t('AP-IP: {ip}', { ip: meta.apIp || t('Nicht aktiv') })}>
        {ctl('AS', { label: t('AP-SSID'), hint: t('Leer lassen für keinen Access Point.'), width: 'l' })}
        {ctl('AH')}
        {ctl('AP', { label: t('AP-Passwort'), hint: t('Leer lassen für ein offenes Netz, sonst 8 bis 63 Zeichen.') })}
        {row(['AC', 'AB'])}
      </Section>

      <Section size="half" title={t('WLAN-Leistung')}>
        {row(['FG', 'WS'])}
        {row(['BM', 'TX'])}
      </Section>

      {meta.espNow && (
        <Section size="half" title={t('ESP-NOW-Funk')}>
          {ctl('RE')}
          {espNowOn && (
            <>
              <p className="muted">{t('Zuletzt gesehenes Gerät: {mac}', { mac: meta.lastSeen || t('Nichts') })}</p>
              <div className="st-remotes">
                {remotes.map((names) => {
                  const name = names[0];
                  if (!name) return null;
                  return (
                    <span key={name} className="st-remote">
                      <code>{api.value(name)}</code>
                      <button type="button" className="icon-btn" title={t('Entfernen')} aria-label={t('Entfernen')} disabled={api.busy} onClick={() => void api.op([{ op: 'remote-remove', name }])}>
                        <Icon name="x" size={14} />
                      </button>
                    </span>
                  );
                })}
                {remotes.length === 0 && <span className="muted">{t('Keine Fernbedienungen gekoppelt.')}</span>}
              </div>
              <Row>
                <Field label={t('Fernbedienung koppeln')} hint={t('Die ESP-NOW-MAC der Fernbedienung, zwölf Hex-Ziffern.')} inline>
                  <TextInput value={mac} onChange={setMac} placeholder="AABBCCDDEEFF" width="m" disabled={api.busy} />
                </Field>
                <button
                  type="button"
                  className="btn"
                  disabled={api.busy || !isMac12(normalizeMac(mac)) || remotes.length >= 10}
                  onClick={() => {
                    void api.op([{ op: 'remote-add', mac: normalizeMac(mac) }]);
                    setMac('');
                  }}
                >
                  {t('Hinzufügen')}
                </button>
              </Row>
            </>
          )}
        </Section>
      )}
      <ShadowRest api={api} placed={placed} />
    </FormGrid>
  );
}

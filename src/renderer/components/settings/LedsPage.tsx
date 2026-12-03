/** LED-Einstellungen: Ausgänge, Farbordnung, Hardware und Grundwerte — geprüft und gespeichert von der Geräteseite. */

import { t } from '../../../shared/i18n';
import { PIN_LABELS, SHADOW_TITLES, STATE_LABELS } from '../../../shared/settings-labels';
import { chrId } from '../../../shared/settings-shadow';
import { Col, FormGrid, ItemRow, Row, Section } from './atoms';
import { ShadowFrame, ShadowRest, type OpenWeb } from './ShadowFrame';
import { placer, type ShadowPageApi } from './ShadowPage';

const say = (map: Record<string, string>, raw: string | undefined): string | undefined => (raw === undefined ? undefined : map[raw] ? t(map[raw]) : raw);

/** Name der Paralleltreiber je Plattform, wie die Geräteseite ihn ausschreibt. */
const parallelName = (chip: unknown): string => (chip === 2 ? 'SPI' : chip === 4 ? 'LCD' : typeof chip === 'number' && chip >= 5 ? 'PARLIO' : 'I2S');
const ampOf = (text: unknown): string | null => String(text ?? '').match(/([\d.]+)\s*A/)?.[1]?.replace(/\s*A$/, '') ?? null;

export function LedsPage({ api, web }: { api: ShadowPageApi; web: OpenWeb }) {
  return <ShadowFrame api={api} web={web}>{(placed) => <LedsForm api={api} placed={placed} />}</ShadowFrame>;
}

function LedsForm({ api, placed }: { api: ShadowPageApi; placed: Set<string> }) {
  const { ctl, row, labelOf } = placer(api, placed);
  const view = api.view!;
  const meta = view.meta as Record<string, any>;
  const buses = view.rows.bus ?? [];
  const overrides = view.rows.com ?? [];
  const buttons = view.rows.btn ?? [];
  const locked = new Set<string>(Array.isArray(meta.locked) ? meta.locked : []);

  /** Feld einer Zeile: Grundname + Index-Buchstabe; die Beschriftung der Pins und Schalter hängt vom LED-Typ ab. */
  const busCtl = (i: number, base: string, extra: Record<string, string | boolean> = {}) => {
    const name = `${base}${chrId(i)}`;
    const label = /^L[0-4]$/.test(base)
      ? say(PIN_LABELS, meta.pinLabels?.[i]?.[Number(base[1])] as string)
      : base === 'CV'
        ? say(STATE_LABELS, meta.revLabels?.[i] as string)
        : base === 'RF'
          ? say(STATE_LABELS, meta.offLabels?.[i] as string)
          : undefined;
    // Pflicht-Refresh (TM1814/15): die Seite lässt das Häkchen nicht wegnehmen
    return ctl(name, { ...(label ? { label } : {}), ...extra, ...(locked.has(name) ? { disabled: true } : {}) });
  };

  const bquot = typeof meta.bquot === 'number' ? meta.bquot : 0;
  const usage = meta.usage as { rmt?: number; par?: number; bb?: number } | undefined;
  const physMatch = /(\d+) physical/.exec(String(meta.phys ?? ''));
  const totalA = ampOf(meta.psu);
  const someA = ampOf(meta.psu2);
  const chans = meta.chan && usage
    ? [
        t('RMT {used}/{max}', { used: usage.rmt ?? 0, max: meta.maxRMT ?? 0 }),
        t('{name} {used}/{max}', { name: parallelName(meta.chipID), used: usage.par ?? 0, max: meta.maxPARHW ?? 0 }),
        ...(usage.bb ? [t('BitBang {used}/{max}', { used: usage.bb, max: meta.maxBB ?? 0 })] : []),
      ].join(', ')
    : '';

  return (
    <FormGrid>
      <section className="st-led-summary">
        <div className="st-stat">
          <span className="st-stat-label">{t('LEDs gesamt')}</span>
          <span className="st-stat-value">
            {String(meta.total ?? '?')}
            {physMatch ? <small> {t('({n} physisch)', { n: physMatch[1] })}</small> : null}
          </span>
        </div>
        <div className="st-stat">
          <span className="st-stat-label">{t('LED-Speicher')}</span>
          <span className="st-stat-value">
            {String(meta.memu ?? '?')} / {String(meta.maxM ?? '?')} B
          </span>
          <span className="st-bar" aria-hidden="true">
            <span className={`st-bar-fill${bquot > 100 ? ' over' : bquot > 80 ? ' high' : ''}`} style={{ width: `${Math.min(100, bquot)}%` }} />
          </span>
        </div>
        {totalA && (
          <div className="st-stat">
            <span className="st-stat-label">{t('Empfohlenes Netzteil')}</span>
            <span className="st-stat-value">{t('{a} A', { a: totalA })}</span>
            {someA && <span className="st-stat-sub">{t('(für die meisten Effekte reichen {a} A)', { a: someA })}</span>}
          </div>
        )}
        {chans && (
          <div className="st-stat">
            <span className="st-stat-label">{t('Hardware-Kanäle')}</span>
            <span className="st-stat-value">{chans}</span>
          </div>
        )}
      </section>
      {meta.warnLed && <p className="st-warn">{t('Das kann zu Instabilität oder Verzögerung führen. Für das beste Ergebnis weniger als 800 LEDs pro Ausgang verwenden.')}</p>}
      {meta.warnAmp && <p className="st-warn">{t('Dein Netzteil liefert viel Strom. Für mehr Sicherheit: dicke Kabel, mehrere Einspeisepunkte und eine Sicherung!')}</p>}
      {meta.fpsNone && <p className="st-warn">{t('Unbegrenzter FPS-Modus ist experimentell.')}</p>}
      {meta.fpsHigh && <p className="st-warn">{t('Hoher FPS-Modus ist experimentell.')}</p>}
      {meta.fpsWarn && <p className="st-warn">{t('Sichere zuerst die Konfiguration und die Presets von WLED!')}</p>}

      <Section title={t('Helligkeit und Strom')}>
        {ctl('BF')}
        {ctl('ABL')}
        {ctl('MA')}
        {ctl('PPL')}
      </Section>

      <Section
        title={t('LED-Ausgänge')}
        actions={
          <>
            <button type="button" className="btn small" disabled={api.busy || buses.length >= 35} onClick={() => void api.op([{ op: 'rows', list: 'bus', delta: 1 }])}>
              {t('Ausgang hinzufügen')}
            </button>
            <button type="button" className="btn small" disabled={api.busy || buses.length <= 1} title={t('Entfernt den letzten Ausgang')} onClick={() => void api.op([{ op: 'rows', list: 'bus', delta: -1 }])}>
              {t('Ausgang entfernen')}
            </button>
          </>
        }
      >
        <Row className="st-list-head">
          <Toggle api={api} name="MS" placed={placed} label={t('Für jeden Ausgang ein eigenes Segment anlegen')} />
          <Toggle api={api} name="AS" placed={placed} label={t('Erweiterte Einstellungen anzeigen')} onToggle={(on) => void api.op([{ op: 'advanced', on }])} />
          <label className="check">
            <input type="checkbox" checked={!!meta.customStarts} disabled={api.busy} onChange={(e) => void api.op([{ op: 'custom-starts', on: e.target.checked }])} />
            <span className="box" />
            <span>{t('Eigene Startindizes')}</span>
          </label>
        </Row>
        {buses.map((names, i) => (
          <div className="st-card" key={`${i}:${names.join()}`}>
            <div className="st-card-head">
              <h4>{t(SHADOW_TITLES.bus, { n: i + 1 })}</h4>
              {buses.length > 1 && i === buses.length - 1 && (
                <button type="button" className="btn small ghost" disabled={api.busy} onClick={() => void api.op([{ op: 'rows', list: 'bus', delta: -1 }])}>
                  {t('Entfernen')}
                </button>
              )}
            </div>
            <Row>
              {busCtl(i, 'LT', { width: 'l' })}
              {busCtl(i, 'LAsel', { width: 'l' })}
              {busCtl(i, 'LA')}
            </Row>
            <Row>
              {busCtl(i, 'MA')}
              {busCtl(i, 'LC', { unit: 'LEDs', width: 'm' })}
              {busCtl(i, 'LS', { unit: 'LEDs' })}
              {busCtl(i, 'CO')}
            </Row>
            <Row>{[0, 1, 2, 3, 4].map((p) => busCtl(i, `L${p}`))}</Row>
            <Row>
              {busCtl(i, 'WO')}
              {busCtl(i, 'SP')}
              {busCtl(i, 'CV')}
              {busCtl(i, 'SL')}
              {busCtl(i, 'RF')}
              {busCtl(i, 'AW', { width: 's' })}
            </Row>
            <Row>
              {busCtl(i, 'LD')}
              {busCtl(i, 'SF')}
              {busCtl(i, 'HS')}
            </Row>
            {view.fields[`CBen${chrId(i)}`]?.vis && (
              <div className="st-sub">
                <Row>{busCtl(i, 'CBen')}</Row>
                {view.fields[`CBch${chrId(i)}`]?.vis && (
                  <>
                    <Row>
                      {busCtl(i, 'CBch')}
                      {busCtl(i, 'CBb')}
                      {busCtl(i, 'CBio')}
                    </Row>
                    <Row>
                      {busCtl(i, 'CBt0h')}
                      {busCtl(i, 'CBt0l')}
                      {busCtl(i, 'CBt1h')}
                      {busCtl(i, 'CBt1l')}
                      {busCtl(i, 'CBrst', { unit: 'µs' })}
                    </Row>
                    <table className="st-table">
                      <thead>
                        <tr>
                          <th />
                          <th>{t('Farbe')}</th>
                          <th>{t('Invertieren')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[0, 1, 2, 3, 4, 5].map((c) => {
                          const color = `CBc${c}${chrId(i)}`;
                          if (!view.fields[color]?.vis) return null;
                          return (
                            <tr key={c}>
                              <td>{t('Kanal {n}', { n: c + 1 })}</td>
                              <td>{ctl(color, { label: t('Farbe') })}</td>
                              <td>{ctl(`CBi${c}${chrId(i)}`, { label: t('Invertieren') })}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </>
                )}
              </div>
            )}
            {/* Alles Weitere dieser Zeile, was eine neuere Firmware hier zeigt */}
            {names.filter((n) => !placed.has(n) && view.fields[n]?.vis).map((n) => (
              <Row key={n}>{ctl(n)}</Row>
            ))}
          </div>
        ))}
      </Section>

      {view.fields.XS0 && (
        <Section
          title={t('Farbordnungs-Overrides')}
          intro={t('Überschreibt die Farbordnung für einen LED-Bereich, ohne den Ausgang zu ändern.')}
          actions={
            <>
              <button type="button" className="btn small" disabled={api.busy} onClick={() => void api.op([{ op: 'rows', list: 'com', delta: 1 }])}>
                {t('Override hinzufügen')}
              </button>
              <button type="button" className="btn small" disabled={api.busy || overrides.length === 0} onClick={() => void api.op([{ op: 'rows', list: 'com', delta: -1 }])}>
                {t('Override entfernen')}
              </button>
            </>
          }
        >
          {overrides.length === 0 && <p className="muted">{t('Keine Overrides.')}</p>}
          {overrides.length > 0 && (
            <div className="st-items">
              {overrides.map((names, i) => {
                const s = chrId(i);
                return (
                  <ItemRow key={`${i}:${names.join()}`} title={t(SHADOW_TITLES.com, { n: i + 1 })}>
                    <Row>
                      {ctl(`XS${s}`, { unit: 'LEDs' })}
                      {ctl(`XC${s}`, { unit: 'LEDs' })}
                      {ctl(`XO${s}`)}
                      {ctl(`XW${s}`)}
                      {names.filter((n) => !placed.has(n) && view.fields[n]?.vis).map((n) => ctl(n))}
                    </Row>
                  </ItemRow>
                );
              })}
            </div>
          )}
        </Section>
      )}

      <Section title={t('Farbe und Weiß')}>
        {ctl('GC')}
        {ctl('GB')}
        {ctl('GV')}
        {ctl('CCT')}
        {row(['AW', 'CR', 'IC', 'CB'])}
      </Section>

      <Section
        title={t('Taster')}
        actions={
          <>
            <button type="button" className="btn small" disabled={api.busy || buttons.length >= Number(meta.maxBT ?? 32)} onClick={() => void api.op([{ op: 'rows', list: 'btn', delta: 1 }])}>
              {t('Taste hinzufügen')}
            </button>
            <button type="button" className="btn small" disabled={api.busy || buttons.length <= 1} onClick={() => void api.op([{ op: 'rows', list: 'btn', delta: -1 }])}>
              {t('Taste entfernen')}
            </button>
          </>
        }
      >
        <div className="st-items">
          <ItemRow head>
            <Row>
              <Col width="m">{labelOf('BT0')}</Col>
              <Col width="l">{labelOf('BE0')}</Col>
            </Row>
          </ItemRow>
          {buttons.map((_names, i) => {
            const s = chrId(i);
            return (
              <ItemRow key={s} title={t(SHADOW_TITLES.btn, { n: i + 1 })}>
                <Row>
                  {ctl(`BT${s}`, { bare: true, width: 'm' })}
                  {ctl(`BE${s}`, { bare: true, width: 'l' })}
                </Row>
              </ItemRow>
            );
          })}
        </div>
        {ctl('IP')}
        {ctl('TT')}
      </Section>

      <Section size="half" title={t('IR-Fernbedienung')}>
        {ctl('IR')}
        {ctl('IT')}
        {ctl('MSO')}
      </Section>
      <Section size="half" title={t('Relais')}>
        {ctl('RL')}
        {row(['RM', 'RO'])}
        {ctl('RLD')}
      </Section>
      <Section size="half" title={t('Beim Einschalten')}>
        {ctl('BO')}
        {ctl('CA')}
        {ctl('BP')}
      </Section>
      <Section size="half" title={t('Übergänge')}>
        {ctl('TD')}
      </Section>
      <Section size="half" title={t('Zufällige Paletten')}>
        {ctl('TH')}
        {ctl('TP')}
      </Section>
      <Section size="half" title={t('Zeitlicht')}>
        {ctl('TL')}
        {ctl('TB')}
        {ctl('TW')}
      </Section>
      <Section size="half" title={t('Erweitert')}>
        {ctl('PB')}
        {ctl('FR')}
      </Section>
      <ShadowRest api={api} placed={placed} />
    </FormGrid>
  );
}

/** Kontrollkästchen neben den Ausgängen: entweder ein Formularfeld oder ein Seiten-Schalter. */
function Toggle({ api, name, placed, label, onToggle }: { api: ShadowPageApi; name: string; placed: Set<string>; label: string; onToggle?: (on: boolean) => void }) {
  const field = api.view?.fields[name];
  if (!field || !field.vis) return null;
  placed.add(name);
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={api.value(name) === '1'}
        disabled={api.busy || field.dis}
        onChange={(e) => (onToggle ? onToggle(e.target.checked) : api.set(name, e.target.checked ? '1' : '0'))}
      />
      <span className="box" />
      <span>{label}</span>
    </label>
  );
}

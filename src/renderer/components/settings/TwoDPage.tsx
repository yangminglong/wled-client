/** 2D-Konfiguration: Streifen oder Matrix, Generator und Panels — gespeichert von der Geräteseite. */

import { t } from '../../../shared/i18n';
import { SHADOW_TITLES } from '../../../shared/settings-labels';
import { Cell, FormGrid, ItemRow, Row, Section } from './atoms';
import { ShadowFrame, ShadowRest, type OpenWeb } from './ShadowFrame';
import { placer, type ControlExtra, type ShadowPageApi } from './ShadowPage';

export function TwoDPage({ api, web }: { api: ShadowPageApi; web: OpenWeb }) {
  return (
    <ShadowFrame api={api} web={web}>
      {(placed) => <TwoDForm api={api} placed={placed} />}
    </ShadowFrame>
  );
}

function TwoDForm({ api, placed }: { api: ShadowPageApi; placed: Set<string> }) {
  const { ctl } = placer(api, placed);
  const view = api.view!;
  const meta = view.meta as Record<string, any>;
  const panels = view.rows.panel ?? [];
  const matrix = api.value('SOMP') === '1';
  const dims = /(\d+)\s*x\s*(\d+)\s*=\s*(\d+)/.exec(String(meta.dims ?? ''));
  const leds = { unit: 'LEDs' };

  /** Felder des Generator: die Seite klappt ihn ein, die Oberfläche zeigt ihn immer. */
  const gen = (names: string[], extra: Record<string, ControlExtra> = {}) => (
    <Cell>
      <Row>{names.map((n) => ctl(n, { force: true, ...extra[n] }))}</Row>
    </Cell>
  );
  const panel = (i: number, sub: string, extra: ControlExtra = {}) => ctl(`P${i}${sub}`, extra);

  return (
    <FormGrid>
      <Section>{ctl('SOMP', { width: 'm' })}</Section>
      {matrix && (
        <>
          <Section
            title={t('Matrixgenerator')}
            intro={t('„Füllen“ legt das Panel-Layout mit diesen Werten an. Sie ändern das gespeicherte Layout nicht — prüfe danach die Parameter jedes Panels.')}
            actions={
              <button type="button" className="btn small" disabled={api.busy} onClick={() => void api.op([{ op: 'generate' }])}>
                {t('Füllen')}
              </button>
            }
          >
            {gen(['PW', 'PH'], { PW: leds, PH: leds })}
            {gen(['MPH', 'MPV'])}
            {gen(['PB', 'PR', 'PV'])}
            {gen(['PS'])}
          </Section>
          <Section
            title={t('Panels')}
            intro={t('Eine Matrix besteht aus einem oder mehreren physischen LED-Panels. Jedes Panel kann andere Größe, Ausrichtung, Startpunkt oder Layout haben.')}
            actions={
              <>
                <button type="button" className="btn small" disabled={api.busy || panels.length >= Number(meta.maxPanels ?? 64)} onClick={() => void api.op([{ op: 'rows', list: 'panel', delta: 1 }])}>
                  {t('Panel hinzufügen')}
                </button>
                <button type="button" className="btn small" disabled={api.busy || panels.length <= 1} onClick={() => void api.op([{ op: 'rows', list: 'panel', delta: -1 }])}>
                  {t('Panel entfernen')}
                </button>
              </>
            }
          >
            {ctl('MPC', { width: 's' })}
            {panels.length > 0 && (
              <div className="st-items">
                {panels.map((names, i) => (
                  <ItemRow key={`${i}:${names.join()}`} title={t(SHADOW_TITLES.panel, { n: i + 1 })}>
                    <Row>
                      {panel(i, 'B')}
                      {panel(i, 'R')}
                      {panel(i, 'V')}
                      {panel(i, 'S')}
                    </Row>
                    <Row>
                      {panel(i, 'W', leds)}
                      <span className="st-times">×</span>
                      {panel(i, 'H', leds)}
                      {panel(i, 'X', leds)}
                      {panel(i, 'Y', { ...leds, hint: t('Versatz von der linken oberen Ecke, in LEDs') })}
                    </Row>
                    {names.filter((n) => !placed.has(n) && view.fields[n]?.vis).map((n) => (
                      <Row key={n}>{ctl(n)}</Row>
                    ))}
                  </ItemRow>
                ))}
              </div>
            )}
          </Section>
          {dims && <p className="muted">{t('Matrixmaße (B × H = LEDs): {w} × {h} = {n}', { w: dims[1], h: dims[2], n: dims[3] })}</p>}
        </>
      )}
      <ShadowRest api={api} placed={placed} />
    </FormGrid>
  );
}

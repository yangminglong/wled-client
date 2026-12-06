import { useEffect, useMemo, useRef, useState } from 'react';
import { key, t } from '../../../shared/i18n';
import { fxLabel, fxName, paletteName } from '../../../shared/fx-zh';
import type { DeviceSnapshot, DeviceStatic, WledState } from '../../../shared/types';
import { send, usePalx, useSettings } from '../../lib/store';
import { effectList, paletteGradient, paletteList, parseFx, segPatch, viewSeg } from '../../lib/wled';
import { SearchInput, Slider, Toggle } from '../controls';
import { Icon } from '../Icon';

const FILTERS = [
  { id: 'pal', label: key('Mit Palette') },
  { id: '1', label: '1D' },
  { id: '2', label: '2D' },
  { id: 'v', label: key('♪ Lautstärke') },
  { id: 'f', label: key('♫ Frequenz') },
];

function ListSkeleton() {
  return (
    <div className="skeleton-list">
      {Array.from({ length: 8 }, (_, i) => (
        <span key={i} className="skeleton" />
      ))}
    </div>
  );
}

export function EffectsTab({ device, state, st }: { device: DeviceSnapshot; state: WledState; st: DeviceStatic | null }) {
  const seg = viewSeg(state);
  const meta = parseFx(seg.fx, st?.fxdata ?? []);
  const [q, setQ] = useState('');
  const [pq, setPq] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const activeFx = useRef<HTMLButtonElement>(null);
  const activePal = useRef<HTMLButtonElement>(null);

  const effects = useMemo(() => (st ? effectList(st.effects, st.fxdata) : []), [st]);
  const palettes = useMemo(() => (st ? paletteList(st.palettes, device.info) : []), [st, device.info]);
  const palx = usePalx(device, true);
  const { noPalUsesDefault } = useSettings();

  const shownFx = effects.filter((e) => {
    if (q) {
      const lower = q.toLowerCase();
      // 中文界面同时接受中文译名和英文原名。
      if (!e.name.toLowerCase().includes(lower) && !fxName(e.name).toLowerCase().includes(lower)) return false;
    }
    if (!filter) return true;
    if (filter === 'pal') return e.palette;
    return e.flags.includes(filter);
  });
  const shownPal = palettes.filter((p) => {
    if (!pq) return true;
    const lower = pq.toLowerCase();
    return p.name.toLowerCase().includes(lower) || paletteName(p.name).toLowerCase().includes(lower);
  });

  useEffect(() => {
    activeFx.current?.scrollIntoView({ block: 'nearest' });
  }, [seg.fx, st]);
  useEffect(() => {
    activePal.current?.scrollIntoView({ block: 'nearest' });
  }, [seg.pal, st]);

  const sendSeg = (fields: Record<string, unknown>, key?: string) => send(device.id, segPatch(state, fields), key);
  const fxRaw = st?.effects[seg.fx] ?? '';
  const fxTitle = fxRaw ? fxName(fxRaw) : t('Effekt {n}', { n: seg.fx });

  return (
    <div className="fx-layout">
      <section className="panel list-panel">
        <div className="panel-head">
          <h3>{t('Effekt')}</h3>
          <span className="muted small">{effects.length ? t('{n} von {total}', { n: shownFx.length, total: effects.length }) : ''}</span>
        </div>
        <SearchInput value={q} onChange={setQ} placeholder={t('Effekt suchen')} />
        <div className="filter-chips">
          {FILTERS.map((f) => (
            <button key={f.id} className={`fchip${filter === f.id ? ' on' : ''}`} onClick={() => setFilter(filter === f.id ? null : f.id)}>
              {t(f.label)}
            </button>
          ))}
        </div>
        <div className="list">
          {!st && <ListSkeleton />}
          {shownFx.map((e) => {
            const label = fxName(e.name);
            return (
              <button
                key={e.id}
                ref={e.id === seg.fx ? activeFx : undefined}
                className={`list-item${e.id === seg.fx ? ' active' : ''}`}
                title={label === e.name ? undefined : e.name}
                onClick={() => {
                  const fields: Record<string, unknown> = { fx: e.id, fxdef: true };
                  if (noPalUsesDefault && seg.fx !== e.id && !e.hasPalDefault) fields.pal = 0;
                  sendSeg(fields);
                }}
              >
                <span className="li-name">{label}</span>
                <span className="li-flags">
                  {e.palette && <Icon name="palette" size={13} />}
                  {e.flags.includes('2') && <span className="badge">2D</span>}
                  {e.flags.includes('v') && <span className="badge">♪</span>}
                  {e.flags.includes('f') && <span className="badge">♫</span>}
                </span>
              </button>
            );
          })}
          {st && shownFx.length === 0 && <p className="muted small pad">{t('Kein Effekt passt zur Suche.')}</p>}
        </div>
      </section>

      <div className="fx-side">
        <section className="panel">
          <div className="panel-head">
            <h3>{fxTitle}</h3>
          </div>
          {meta.sliders.length === 0 && meta.options.length === 0 && (
            <p className="muted small">{t('Dieser Effekt hat keine eigenen Einstellungen.')}</p>
          )}
          {meta.sliders.map((sl) => {
            const max = sl.key === 'c3' ? 31 : 255;
            const value = Number(seg[sl.key] ?? 0);
            return (
              <div className="field" key={sl.key}>
                <span>
                  {fxLabel(t(sl.label))} <span className="val">{value}</span>
                </span>
                <Slider value={value} max={max} label={fxLabel(t(sl.label))} onChange={(v) => sendSeg({ [sl.key]: v }, `seg-${sl.key}`)} />
              </div>
            );
          })}
          {meta.options.map((o) => (
            <div className="pop-row" key={o.key}>
              <span>{fxLabel(t(o.label))}</span>
              <Toggle checked={!!seg[o.key]} label={fxLabel(t(o.label))} onChange={(v) => sendSeg({ [o.key]: v })} />
            </div>
          ))}
        </section>

        <section className={`panel list-panel${meta.usesPalette ? '' : ' dimmed'}`}>
          <div className="panel-head">
            <h3>{fxLabel(meta.usesPalette ? t(meta.paletteLabel) : t('Palette'))}</h3>
            {!meta.usesPalette && <span className="muted small">{t('vom aktuellen Effekt nicht genutzt')}</span>}
            {/* rP 只有支持该选项的固件才上报；原版固件不显示开关。 */}
            {typeof seg.rP === 'boolean' && (
              <span className="head-toggle">
                <span className="muted small">{t('Palette umkehren')}</span>
                <Toggle checked={seg.rP} disabled={!meta.usesPalette} label={t('Palette umkehren')} onChange={(v) => sendSeg({ rP: v })} />
              </span>
            )}
          </div>
          <SearchInput value={pq} onChange={setPq} placeholder={t('Palette suchen')} />
          <div className="list palettes">
            {!st && <ListSkeleton />}
            {shownPal.map((p) => {
              const label = paletteName(p.name);
              return (
                <button
                  key={p.id}
                  ref={p.id === seg.pal ? activePal : undefined}
                  className={`pal-item${p.id === seg.pal ? ' active' : ''}`}
                  title={label === p.name ? undefined : p.name}
                  onClick={() => sendSeg({ pal: p.id })}
                >
                  <span className="pal-name">{label}</span>
                  <span className="pal-bar" style={{ background: paletteGradient(palx?.[String(p.id)], seg) }} />
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

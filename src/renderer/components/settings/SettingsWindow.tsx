/** Fenster "Einstellungen": Tabs, Ladezustand, PIN-Sperre und der gemeinsame Stand der JSON-Seiten. */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { key, t } from '../../../shared/i18n';
import { getPath, mergeSavedConfig, sectionChanges, setPath, type Cfg } from '../../../shared/settings-cfg';
import type { ShadowPage } from '../../../shared/settings-shadow';
import { ALL_JSON_SECTIONS, foreignSections, JSON_PAGES, type JsonPage } from '../../../shared/settings-fields';
import type { DevicePage, Presets } from '../../../shared/types';
import { Icon } from '../Icon';
import { Notice, OtherDirtyPagesContext, Row, TextInput } from './atoms';
import { type JsonCtx, type Saved } from './JsonPage';
import { LedsPage } from './LedsPage';
import { SecPage } from './SecPage';
import { SyncPage, UiPage } from './SimplePages';
import { useShadowPage } from './ShadowPage';
import { TimePage } from './TimePage';
import { TwoDPage } from './TwoDPage';
import { UsermodPage } from './UsermodPage';
import { WifiPage } from './WifiPage';

type Tab = ShadowPage | JsonPage;

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'leds', label: key('LED-Einstellungen') },
  { id: 'wifi', label: key('WLAN') },
  { id: '2D', label: key('2D-Konfiguration') },
  { id: 'ui-settings', label: key('Oberfläche') },
  { id: 'sync', label: key('Sync-Schnittstellen') },
  { id: 'time', label: key('Zeit & Makros') },
  { id: 'um', label: key('Usermods') },
  { id: 'sec', label: key('Sicherheit & Updates') },
];

const isJson = (tab: Tab): tab is JsonPage => tab in JSON_PAGES;

/** Nach einem Neustart: pollen, bis das Gerät wieder antwortet (ESP32 braucht etwa 5 s). */
const REBOOT_POLLS = 15;
const REBOOT_POLL_MS = 3000;

export function SettingsWindow({ id }: { id: string }) {
  const [info, setInfo] = useState<{ host: string; name: string } | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [draft, setDraft] = useState<Cfg | null>(null);
  const [locked, setLocked] = useState(false);
  const [pinSet, setPinSet] = useState<boolean | undefined>(undefined);
  const [hwPins, setHwPins] = useState(false);
  const [tab, setTab] = useState<Tab>('leds');
  const [reloadKey, setReloadKey] = useState(0);
  const [presets, setPresets] = useState<Presets>({});
  const [rebooting, setRebooting] = useState(false);
  const [pin, setPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const tabsRef = useRef<HTMLElement | null>(null);
  const [tabsOverflow, setTabsOverflow] = useState({ left: false, right: false });

  // Spiegel für Callbacks, die nicht von jedem Tastendruck abhängen sollen
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const syncTabsOverflow = useCallback(() => {
    const el = tabsRef.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setTabsOverflow((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  const revealActiveTab = useCallback(
    (smooth = false) => {
      const el = tabsRef.current;
      el?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'nearest', inline: 'nearest' });
      window.requestAnimationFrame(syncTabsOverflow);
    },
    [syncTabsOverflow],
  );

  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    syncTabsOverflow();
    const observer = new ResizeObserver(() => revealActiveTab(false));
    observer.observe(el);
    return () => observer.disconnect();
  }, [revealActiveTab, syncTabsOverflow]);

  useEffect(() => revealActiveTab(true), [tab, revealActiveTab]);

  const scrollTabs = (direction: -1 | 1): void => {
    const el = tabsRef.current;
    el?.scrollBy({ left: direction * Math.max(180, el.clientWidth * 0.6), behavior: 'smooth' });
  };

  /** Liest den Gerätestand. `silent`: die Anzeige bleibt stehen, bis der neue Stand da ist. Liefert, ob es geklappt hat. */
  const load = useCallback(
    async (silent: boolean): Promise<boolean> => {
      if (!silent) setStatus('loading');
      const r = await window.wled.settingsCfg(id);
      // Während des stillen Neulesens wurde etwas geändert: Die Eingabe hat Vorrang vor dem gelesenen Stand.
      if (silent && dirtyRef.current && r.ok && !r.locked) return true;
      if (!r.ok) {
        if (r.locked) {
          setLocked(true);
          if (!silent) setStatus('ready');
        } else if (!silent) {
          setStatus('error');
          setError(r.error ?? t('Gerät antwortet nicht'));
        }
        return false;
      }
      setCfg(r.cfg as Cfg);
      setDraft(structuredClone(r.cfg as Cfg));
      setLocked(!!r.locked);
      if (r.pinSet !== undefined) setPinSet(!!r.pinSet);
      setHwPins(!!r.hwPins);
      setStatus('ready');
      return true;
    },
    [id],
  );

  useEffect(() => {
    void window.wled.settingsInfo(id).then(setInfo);
    void window.wled.getStatic(id).then((s) => setPresets(s?.presets ?? {}));
    void load(false);
  }, [id, load]);

  // ------------------------------------------------------------------ Schattenseiten (eigener Stand je Seite)

  const onLocked = useCallback(() => setLocked(true), []);
  const show = (page: ShadowPage): boolean => tab === page && !locked && !rebooting;

  /**
   * Eine Schattenseite (LED, WLAN, 2D) hat gespeichert: Die JSON-Seiten vergleichen gegen ihren Stand vom
   * letzten Lesen — ohne Nachlesen nähmen sie die Änderung nicht wahr und schickten beim nächsten Speichern
   * etwa die Tasten (hw.btn.ins) in ihrer alten Gestalt zurück.
   */
  const afterDeviceSave = useCallback(() => {
    void (async () => {
      const r = await window.wled.settingsCfg(id);
      const base = cfgRef.current;
      const own = draftRef.current;
      if (!r.ok || r.locked || !base || !own) return;
      // Offene Eingaben der JSON-Seiten bleiben; alles andere ist der neue Gerätestand.
      const next = mergeSavedConfig(base, own, { cfg: r.cfg as Cfg, sent: own, sections: [], missed: [], verified: true }, ALL_JSON_SECTIONS);
      setCfg(next.cfg);
      setDraft(next.draft);
    })();
  }, [id]);
  const led = useShadowPage(id, 'leds', show('leds'), onLocked, reloadKey, afterDeviceSave);
  const wifi = useShadowPage(id, 'wifi', show('wifi'), onLocked, reloadKey, afterDeviceSave);
  const twoD = useShadowPage(id, '2D', show('2D'), onLocked, reloadKey, afterDeviceSave);

  // ------------------------------------------------------------------ JSON-Seiten

  const jsonDirty = useMemo(() => {
    const out = {} as Record<JsonPage, boolean>;
    for (const [p, def] of Object.entries(JSON_PAGES) as Array<[JsonPage, typeof JSON_PAGES[JsonPage]]>) {
      // Abschnitte anderer Seiten innerhalb dieser (if.va.macros in if.va) machen diese Seite nicht geändert
      out[p] = !!cfg && !!draft && sectionChanges(cfg, draft, def.sections, foreignSections(p)).length > 0;
    }
    return out;
  }, [cfg, draft]);

  const anyDirty = led.dirty || wifi.dirty || twoD.dirty || Object.values(jsonDirty).some(Boolean);
  const dirtyRef = useRef(anyDirty);
  dirtyRef.current = anyDirty;
  useEffect(() => {
    window.wled.settingsDirty(id, anyDirty);
  }, [id, anyDirty]);

  // Das Fenster hat den Fokus zurück (etwa nach einem Besuch der Original-Webseite): ohne eigene Änderungen neu lesen
  useEffect(
    () =>
      window.wled.onSettingsFocus(() => {
        if (dirtyRef.current || rebooting) return;
        setReloadKey((k) => k + 1);
        void load(true);
      }),
    [load, rebooting],
  );

  const set = useCallback((path: string, value: unknown) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      setPath(next, path, value);
      return next;
    });
  }, []);

  const saved = useCallback(
    (r: Saved) => {
      const base = cfgRef.current;
      const own = draftRef.current;
      if (!base || !own) return;
      const next = mergeSavedConfig(base, own, r, ALL_JSON_SECTIONS);
      setCfg(next.cfg);
      setDraft(next.draft);
      // Gerätezustand der App (Name, Presets) auffrischen
      if (r.sections.includes('id')) void window.wled.refresh(id);
    },
    [id],
  );

  const discard = useCallback((sections: readonly string[]) => {
    const base = cfgRef.current;
    setDraft((prev) => {
      if (!prev || !base) return prev;
      const next = structuredClone(prev);
      for (const s of sections) {
        const v = getPath(base, s);
        setPath(next, s, v === undefined ? undefined : structuredClone(v));
      }
      return next;
    });
  }, []);

  const onReboot = useCallback(async (): Promise<void> => {
    setRebooting(true);
    for (let i = 0; i < REBOOT_POLLS; i++) {
      await new Promise((r) => window.setTimeout(r, REBOOT_POLL_MS));
      if (await load(true)) break;
    }
    setRebooting(false);
    setReloadKey((k) => k + 1);
  }, [load]);

  const openWeb = useCallback((page: DevicePage) => window.wled.openDevicePage(id, page), [id]);

  const ctx = useMemo<JsonCtx | null>(
    () =>
      cfg && draft
        ? {
            id,
            cfg,
            draft,
            set,
            hwPins,
            onSaved: saved,
            onDiscard: discard,
            onLocked,
            web: openWeb,
            pinSet,
            onPinChanged: setPinSet,
            onReboot,
          }
        : null,
    [id, cfg, draft, set, hwPins, saved, discard, onLocked, openWeb, pinSet, onReboot],
  );

  // ------------------------------------------------------------------ PIN

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function unlock(): Promise<void> {
    if (!/^\d{4}$/.test(pin) || pinBusy) return;
    setPinBusy(true);
    setPinError(null);
    const r = await window.wled.settingsUnlock(id, pin);
    setPinBusy(false);
    setPin('');
    if (r.ok) {
      setLocked(false);
      setReloadKey((k) => k + 1);
      await load(true);
      return;
    }
    if (r.denied) setPinError(t('Das Gerät hat den PIN nicht angenommen: Einstellungen lassen sich nur aus seinem lokalen Netz entsperren — wie im Web-Interface.'));
    else if (r.locked) {
      // PIN_RETRY_COOLDOWN der Firmware: auch die richtige PIN wird so lange abgelehnt
      setPinError(t('PIN falsch'));
      setCooldown(Math.ceil((r.retryAfterMs ?? 3000) / 1000));
    } else setPinError(r.error ?? t('PIN falsch'));
  }

  // ------------------------------------------------------------------ Aufbau

  const dirtyOf = (x: Tab): boolean => (isJson(x) ? jsonDirty[x] : x === 'leds' ? led.dirty : x === 'wifi' ? wifi.dirty : twoD.dirty);
  const otherDirtyPages = TABS.reduce((count, x) => count + (x.id !== tab && dirtyOf(x.id) ? 1 : 0), 0);

  // Diese Firmware speichert die Seite nicht über ihre JSON-Schnittstelle: die Seite besteht dann nur aus dem Hinweis
  const unsupported = !!ctx && isJson(tab) && JSON_PAGES[tab].require.some((p) => getPath(ctx.draft, p) === undefined && !(tab === 'um' && p === 'um'));
  const shadow = tab === 'leds' ? led : tab === 'wifi' ? wifi : tab === '2D' ? twoD : null;
  // Konnte die Seite nicht geladen werden, steht der Aufruf der Weboseite im Hinweis auf der Seite selbst —
  // nicht zusätzlich oben (ein Eintrag je Ansicht).
  const failed = unsupported || (shadow?.status === 'error' && shadow.error !== 'locked');

  function jsonTab(page: JsonPage): ReactNode {
    if (!ctx) return null;
    if (unsupported) {
      return (
        <Notice
          kind="warn"
          actions={
            <button type="button" className="btn" onClick={() => openWeb(page)}>
              {t('Diese Seite im Web öffnen')}
            </button>
          }
        >
          {t('Diese Firmware speichert die Einstellungen dieser Seite nicht über ihre JSON-Schnittstelle. Bitte nimm sie im Web-Interface des Geräts vor.')}
        </Notice>
      );
    }
    switch (page) {
      case 'ui-settings':
        return <UiPage ctx={ctx} />;
      case 'sync':
        return <SyncPage ctx={ctx} />;
      case 'time':
        return <TimePage ctx={ctx} presets={presets} />;
      case 'um':
        return <UsermodPage ctx={ctx} />;
      case 'sec':
        return <SecPage ctx={ctx} />;
    }
  }

  const pane = (page: Tab, children: ReactNode) => (
    <div className="st-tabpane" hidden={locked || rebooting || tab !== page}>
      {children}
    </div>
  );

  return (
    <OtherDirtyPagesContext.Provider value={otherDirtyPages}>
        <div className="settings-shell">
        <header className="settings-head">
          <div>
            <h1>{t('Einstellungen')}</h1>
            {info && (
              <p className="muted">
                {info.name} · {info.host}
              </p>
            )}
          </div>
          {/* Der einzige Weg zur Weboberfläche des Geräts: die Firmwareseite des aktuellen Tabs, für Notfälle und Neuerungen */}
          {!failed && (
            <button type="button" className="btn ghost" title={t('Öffnet die Einstellungsseiten der Firmware selbst — unübersetzt und ohne die Prüfungen dieser App.')} onClick={() => openWeb(tab)}>
              <Icon name="globe" size={16} />
              {t('Diese Seite im Web öffnen')}
            </button>
          )}
        </header>

          <div className={`settings-tabs-shell${tabsOverflow.left ? ' can-scroll-left' : ''}${tabsOverflow.right ? ' can-scroll-right' : ''}`}>
            <button type="button" className="settings-tabs-scroll left" hidden={!tabsOverflow.left} aria-label={t('Tabs nach links scrollen')} title={t('Tabs nach links scrollen')} onClick={() => scrollTabs(-1)}>
              <Icon name="chevronRight" size={14} />
            </button>
            <nav className="settings-tabs" role="tablist" ref={tabsRef} onScroll={syncTabsOverflow}>
              {TABS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === x.id}
                  className={`settings-tab${tab === x.id ? ' active' : ''}`}
                  onClick={() => setTab(x.id)}
                >
                  {t(x.label)}
                  {dirtyOf(x.id) && (
                    <span className="st-dirty" title={t('Ungespeicherte Änderungen')} aria-label={t('Ungespeicherte Änderungen')}>
                      ●
                    </span>
                  )}
                </button>
              ))}
            </nav>
            <button type="button" className="settings-tabs-scroll right" hidden={!tabsOverflow.right} aria-label={t('Tabs nach rechts scrollen')} title={t('Tabs nach rechts scrollen')} onClick={() => scrollTabs(1)}>
              <Icon name="chevronRight" size={14} />
            </button>
          </div>

        <main className="settings-body">
          {status === 'loading' && !cfg && <p className="muted">{t('Lädt …')}</p>}
          {status === 'error' && !cfg && (
            <Notice
              kind="error"
              actions={
                <button type="button" className="btn" onClick={() => void load(false)}>
                  {t('Erneut versuchen')}
                </button>
              }
            >
              {error}
            </Notice>
          )}
          {rebooting && <Notice kind="info">{t('Das Gerät startet neu. Die Einstellungen erscheinen, sobald es wieder antwortet …')}</Notice>}
          {locked && (
            <div className="st-lock">
              <h3>{t('Einstellungs-PIN')}</h3>
              <p className="muted">{t('Das Gerät verlangt den Einstellungs-PIN.')}</p>
              <form
                className="st-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void unlock();
                }}
              >
                <Row>
                  <TextInput value={pin} onChange={(v) => setPin(v.replace(/\D/g, '').slice(0, 4))} maxLength={4} width="s" placeholder="0000" autoFocus disabled={pinBusy} />
                  <button type="submit" className="btn primary" disabled={pinBusy || !/^\d{4}$/.test(pin) || cooldown > 0}>
                    {cooldown > 0 ? t('PIN entsperren in {n} s', { n: cooldown }) : t('PIN entsperren')}
                  </button>
                </Row>
                {pinError && <Notice kind="error">{pinError}</Notice>}
              </form>
            </div>
          )}
          {pane('leds', <LedsPage api={led} web={openWeb} />)}
          {pane('wifi', <WifiPage id={id} api={wifi} web={openWeb} />)}
          {pane('2D', <TwoDPage api={twoD} web={openWeb} />)}
          {!locked && !rebooting && isJson(tab) && jsonTab(tab)}
        </main>
        </div>
    </OtherDirtyPagesContext.Provider>
  );
}

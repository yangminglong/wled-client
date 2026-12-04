/** Fenster, HTTP-Zugriffe und Schattenseiten der nativen Einstellungs-Oberfläche. */

import { BrowserWindow, dialog, nativeImage, nativeTheme } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { t } from '../shared/i18n';
import { hasHwBusPins, type Cfg } from '../shared/settings-cfg';
import { classifyMessage, type ShadowChanges, type ShadowLoadError, type ShadowOp, type ShadowPage, type ShadowResult, type ShadowSnapshot } from '../shared/settings-shadow';
import type {
  DevicePage,
  SettingsBackupResult,
  SettingsLoadResult,
  SettingsNetwork,
  SettingsPinResult,
  SettingsSaveResult,
  SettingsUnlockResult,
} from '../shared/types';
import { HttpError, requestJson } from './device';
import { ShadowEngine, type ShadowEdit, type ShadowSubmit } from './shadow';

const TIMEOUT_MS = 8000;
/** PIN_RETRY_COOLDOWN der Firmware: Nach einem falschen Versuch wird auch die richtige PIN so lange abgelehnt. */
const PIN_COOLDOWN_MS = 3000;
/** Wie die WLAN-Seite der Firmware: bis zu zehnmal im Sekundenabstand fragen, das Gerät scannt nebenbei. */
const SCAN_ROUNDS = 10;
const MAX_BACKUP_BYTES = 4 << 20;

export interface SettingsDeps {
  rendererDir: string;
  preload: string;
  /** Preload der Schattenfenster (ohne Brücke zur App). */
  shadowPreload: string;
  devUrl?: string;
  iconPath: string;
  partition: string;
  /** Anzeigename des Geräts. */
  name(id: string): string;
  /** Aktuelle Adresse des Geräts. */
  host(id: string): string | undefined;
  /** Bestehende Geräteseite öffnen (Ausweichweg zur englischen Original-Seite). */
  openWebPage(id: string, page: DevicePage): void;
  /** Nach dem Schließen statische Gerätedaten neu laden. */
  refresh(id: string): void;
  /** Fenster absichern (Navigation, neue Fenster). */
  secure(win: BrowserWindow): void;
  /** Die App ist beim Beenden: Einstellungsfenster schließen dann ohne eigene Rückfrage (siehe confirmQuit). */
  isQuitting(): boolean;
}

export interface ShadowRequest {
  action: 'snapshot' | 'edit' | 'submit';
  page: ShadowPage;
  changes?: ShadowChanges;
  ops?: ShadowOp[];
}

export interface ShadowAnswer {
  ok: boolean;
  error?: ShadowLoadError;
  detail?: string;
  snapshot?: ShadowSnapshot;
  errors?: Array<{ name?: string; op?: string; message: string }>;
  result?: ShadowResult;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const reason = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const NOT_FOUND = (): SettingsLoadResult => ({ ok: false, error: t('Gerät nicht gefunden') });

/** Antwortseite der Firmware (msg.htm): Überschrift und Erläuterung ohne HTML. */
function readMessage(html: string): { title: string; sub: string } {
  const title = /<h2>([^<]*)<\/h2>/.exec(html)?.[1]?.trim() ?? '';
  const sub = html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { title, sub: title && sub.startsWith(title) ? sub.slice(title.length).trim() : sub };
}

async function readCapped(res: Response): Promise<string> {
  if (Number(res.headers.get('content-length')) > MAX_BACKUP_BYTES) throw new Error(t('Antwort zu groß'));
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BACKUP_BYTES) throw new Error(t('Antwort zu groß'));
  return buf.toString('utf8');
}

export class SettingsWindows {
  private wins = new Map<string, BrowserWindow>();
  private dirty = new Set<string>();
  private closing = new Set<string>();
  /** Läuft gerade die Rückfrage vor dem Beenden der App (siehe confirmQuit). */
  private quitDialog: Promise<boolean> | null = null;
  private engine: ShadowEngine | null = null;

  constructor(private deps: SettingsDeps) {}

  // ------------------------------------------------------------------ Fenster

  open(id: string): void {
    const existing = this.wins.get(id);
    if (existing && !existing.isDestroyed()) {
      existing.show();
      existing.focus();
      return;
    }
    const dark = nativeTheme.shouldUseDarkColors;
    const win = new BrowserWindow({
      width: 1000,
      height: 780,
      minWidth: 880,
      minHeight: 580,
      title: `${this.deps.name(id)} — ${t('Einstellungen')}`,
      icon: nativeImage.createFromPath(this.deps.iconPath),
      autoHideMenuBar: true,
      backgroundColor: dark ? '#0f1115' : '#f4f5f7',
      webPreferences: { preload: this.deps.preload, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
    });
    win.setMenuBarVisibility(false);
    // Eigener Fenstertitel (Gerätename + „Einstellungen“) statt des HTML-Titels.
    win.on('page-title-updated', (event) => event.preventDefault());
    this.deps.secure(win);
    // Nach einem Besuch der Original-Webseite können die Daten veraltet sein: Beim Zurückkommen neu lesen.
    // (Erst nach einem echten Verlust des Fokus — das erste Fokussieren beim Öffnen zählt nicht.)
    let blurred = false;
    win.on('blur', () => {
      blurred = true;
    });
    win.on('focus', () => {
      if (!blurred || win.isDestroyed()) return;
      blurred = false;
      win.webContents.send('settings-focus', id);
    });
    win.on('close', (e) => {
      // Beim Beenden der App hat schon die gemeinsame Rückfrage stattgefunden (confirmQuit) — hier nicht noch einmal.
      if (this.deps.isQuitting() || this.closing.has(id) || !this.dirty.has(id)) return;
      e.preventDefault();
      void dialog
        .showMessageBox(win, {
          type: 'warning',
          buttons: [t('Änderungen verwerfen'), t('Abbrechen')],
          defaultId: 1,
          cancelId: 1,
          message: t('Ungespeicherte Änderungen'),
          detail: t('In den Einstellungen von {name} gibt es noch nicht gespeicherte Änderungen. Beim Schließen gehen sie verloren.', {
            name: this.deps.name(id),
          }),
        })
        .then(({ response }) => {
          if (response !== 0 || win.isDestroyed()) return;
          this.closing.add(id);
          win.close();
        });
    });
    win.on('closed', () => {
      this.wins.delete(id);
      this.dirty.delete(id);
      this.closing.delete(id);
      this.deps.refresh(id);
      if (this.wins.size === 0 && this.engine) {
        this.engine.destroy();
        this.engine = null;
      }
    });
    this.wins.set(id, win);
    if (this.deps.devUrl) void win.loadURL(`${this.deps.devUrl}/settings.html?id=${encodeURIComponent(id)}`);
    else void win.loadFile(path.join(this.deps.rendererDir, 'settings.html'), { query: { id } });
  }

  setDirty(id: string, dirty: boolean): void {
    if (dirty) this.dirty.add(id);
    else this.dirty.delete(id);
  }

  /**
   * Rückfrage vor dem Beenden der App, einmal für alle Geräte: Sie kommt vor jedem Aufräumen, sonst bliebe
   * die App bei einem Abbruch ohne Geräteverbindungen zurück. Löst mit true auf, wenn beendet werden darf
   * (auch wenn es nichts zu fragen gab), mit false, wenn der Nutzer bleibt.
   */
  confirmQuit(): Promise<boolean> {
    const ids = [...this.dirty].filter((id) => {
      const win = this.wins.get(id);
      return !!win && !win.isDestroyed();
    });
    if (ids.length === 0) return Promise.resolve(true);
    if (!this.quitDialog) {
      const names = ids.map((id) => this.deps.name(id)).join(', ');
      this.quitDialog = dialog
        .showMessageBox(this.wins.get(ids[0])!, {
          type: 'warning',
          buttons: [t('Trotzdem beenden'), t('Abbrechen')],
          defaultId: 1,
          cancelId: 1,
          message: t('Ungespeicherte Änderungen'),
          detail: t('In den Einstellungen von {names} gibt es noch nicht gespeicherte Änderungen. Beim Beenden der App gehen sie verloren.', { names }),
        })
        .then(({ response }) => response === 0, () => false)
        .finally(() => {
          this.quitDialog = null;
        });
    }
    return this.quitDialog;
  }

  info(id: string): { host: string; name: string } | null {
    const host = this.deps.host(id);
    return host ? { host, name: this.deps.name(id) } : null;
  }

  openWeb(id: string, page: DevicePage): void {
    this.deps.openWebPage(id, page);
  }

  // ------------------------------------------------------------------ Konfiguration (/json/cfg)

  /** Konfiguration, PIN-Zustand und Hinweise, die den Speicherweg bestimmen. */
  async load(id: string): Promise<SettingsLoadResult> {
    const host = this.deps.host(id);
    if (!host) return NOT_FOUND();
    try {
      const cfg = await requestJson<Cfg>(host, '/json/cfg', { timeout: TIMEOUT_MS });
      // /json/cfg ist nicht PIN-geschützt; die Einstellungsseiten sind es — ihr Skript verrät den Zustand.
      const js = await fetch(`http://${host}/settings/s.js?p=6`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const locked = js.status === 401;
      const text = locked ? '' : await js.text();
      return { ok: true, cfg, locked, pinSet: locked || /PIN\.value="0+"/.test(text), hwPins: hasHwBusPins(cfg) };
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) return { ok: false, locked: true };
      return { ok: false, error: reason(err) };
    }
  }

  /** Abschnitte per lesen-ändern-schreiben senden (siehe buildPayload) und den Stand zurücklesen. */
  async save(id: string, payload: Cfg): Promise<SettingsSaveResult> {
    const host = this.deps.host(id);
    if (!host) return { ok: false, error: t('Gerät nicht gefunden') };
    try {
      await requestJson(host, '/json/cfg', { method: 'POST', body: payload, timeout: TIMEOUT_MS });
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) return { ok: false, locked: true };
      if (err instanceof HttpError && err.status === 403) return { ok: false, denied: true };
      return { ok: false, error: reason(err) };
    }
    // WLED meldet immer „success“ — ob die Werte angekommen sind, zeigt erst die Rückfrage.
    const cfg = await requestJson<Cfg>(host, '/json/cfg', { timeout: TIMEOUT_MS }).catch(() => undefined);
    return { ok: true, cfg };
  }

  // ------------------------------------------------------------------ PIN

  /**
   * PIN eingeben wie die PIN-Seite der Firmware: POST /settings/<seite> mit PIN. (Ein POST auf
   * /json/cfg mit „pin“ liefe durch deserializeConfig() und würde Farbordnungs-Overrides und
   * gekoppelte Fernbedienungen löschen.)
   */
  async unlock(id: string, pin: string): Promise<SettingsUnlockResult> {
    const host = this.deps.host(id);
    if (!host) return { ok: false, error: t('Gerät nicht gefunden') };
    try {
      const res = await fetch(`http://${host}/settings/ui`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ PIN: pin }).toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await readCapped(res).catch(() => '');
      if (res.ok) return { ok: true };
      // Der Grund steht in der Überschrift der Antwortseite, nicht im Status (alle Fälle sind 401): „PIN rejected“
      // heißt falsche PIN, „Access Denied“ heißt Sperrzeit nach einem Fehlversuch („unlock OTA“) oder ein
      // Zugriff aus einem fremden Netz („Redirecting“).
      const { title, sub } = readMessage(text);
      if (classifyMessage(res.status, title, sub).failure === 'denied') return { ok: false, denied: true };
      return { ok: false, locked: true, retryAfterMs: PIN_COOLDOWN_MS };
    } catch (err) {
      return { ok: false, error: reason(err) };
    }
  }

  /**
   * PIN setzen oder entfernen. Nur der Formularweg kennt das Feld — und er behandelt fehlende
   * Kontrollkästchen als „aus“. Deshalb werden die OTA-Schalter mit ihrem aktuellen Stand
   * mitgeschickt, sonst würde ein PIN-Wechsel die OTA-Sperre aufheben. Die OTA-Passphrase braucht es
   * dazu nicht (der PIN steht vor der Passwortprüfung), und ungesperrt würde „OP“ eine neue setzen.
   */
  async setPin(id: string, pin: string | null): Promise<SettingsPinResult> {
    const host = this.deps.host(id);
    if (!host) return { ok: false, error: t('Gerät nicht gefunden') };
    if (pin !== null && !/^\d{4}$/.test(pin)) return { ok: false, error: t('PIN muss aus 4 Ziffern bestehen') };
    let cfg: Cfg;
    try {
      cfg = await requestJson<Cfg>(host, '/json/cfg', { timeout: TIMEOUT_MS });
    } catch {
      // Ohne den aktuellen Stand wären alle OTA-Kontrollkästchen unbekannt; das Formular würde sie löschen.
      return { ok: false, error: t('Die aktuellen Einstellungen konnten nicht gelesen werden. Der PIN wurde nicht geändert.') };
    }
    const ota = (cfg.ota ?? {}) as Record<string, unknown>;
    const fields: Record<string, string> = { PIN: pin ?? '' };
    for (const [name, flag] of [['NO', 'lock'], ['OW', 'lock-wifi'], ['AO', 'aota'], ['SU', 'same-subnet']] as const) {
      if (ota[flag] === true) fields[name] = 'on';
    }
    try {
      const res = await fetch(`http://${host}/settings/sec`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return { ok: true };
      const { title, sub } = readMessage(await res.text().catch(() => ''));
      const failure = classifyMessage(res.status, title, sub).failure;
      if (failure === 'ota-password') return { ok: false, password: true };
      if (failure === 'denied') return { ok: false, denied: true };
      // falsche PIN (das Gerät ist gesperrt), Sperrzeit oder unbekannte Antwort mit 401
      return { ok: false, locked: true };
    } catch (err) {
      return { ok: false, error: reason(err) };
    }
  }

  // ------------------------------------------------------------------ WLAN-Suche

  async scan(id: string): Promise<{ ok: boolean; networks?: SettingsNetwork[]; error?: string }> {
    const host = this.deps.host(id);
    if (!host) return { ok: false, error: t('Gerät nicht gefunden') };
    for (let round = 0; round < SCAN_ROUNDS; round++) {
      try {
        const r = await requestJson<{ networks?: SettingsNetwork[] }>(host, '/json/net', { timeout: 5000 });
        if (Array.isArray(r.networks) && r.networks.length > 0) {
          // wie die Geräteseite: stärkstes Signal zuerst, gleiche Namen nur einmal
          const seen = new Set<string>();
          const networks = [...r.networks]
            .sort((a, b) => b.rssi - a.rssi)
            .filter((n) => !seen.has(n.ssid) && seen.add(n.ssid))
            .map((n) => ({ ssid: String(n.ssid ?? ''), rssi: Number(n.rssi ?? 0), channel: Number(n.channel ?? 0), enc: Number(n.enc ?? 0), bssid: String(n.bssid ?? '') }));
          return { ok: true, networks };
        }
      } catch {
        /* nächster Versuch */
      }
      if (round < SCAN_ROUNDS - 1) await sleep(1000);
    }
    return { ok: true, networks: [] };
  }

  // ------------------------------------------------------------------ Schattenseiten

  shadow(id: string, req: ShadowRequest): Promise<ShadowAnswer> {
    const host = this.deps.host(id);
    if (!host) return Promise.resolve({ ok: false, error: 'load', detail: t('Gerät nicht gefunden') });
    if (!this.engine) {
      const allowed = (target: string, url: string): boolean => {
        try {
          return new URL(url).origin === new URL(`http://${target}`).origin;
        } catch {
          return false;
        }
      };
      this.engine = new ShadowEngine({ partition: this.deps.partition, preload: this.deps.shadowPreload, allowed });
    }
    const engine = this.engine;
    const changes = req.changes ?? {};
    const ops = req.ops ?? [];
    if (req.action === 'snapshot') return engine.snapshot(host, req.page).then(toAnswer);
    if (req.action === 'submit') return engine.submit(host, req.page, changes, ops).then((r: ShadowSubmit): ShadowAnswer => ({ ...r }));
    return engine.edit(host, req.page, changes, ops).then(toAnswer);
  }

  // ------------------------------------------------------------------ Sicherung und Wiederherstellung

  async backup(id: string, what: 'presets' | 'cfg'): Promise<SettingsBackupResult> {
    const host = this.deps.host(id);
    if (!host) return { ok: false, error: t('Gerät nicht gefunden') };
    const win = this.wins.get(id);
    try {
      const res = await fetch(`http://${host}/${what === 'cfg' ? 'cfg.json' : 'presets.json'}`, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new HttpError(res.status);
      const text = await readCapped(res);
      const day = new Date().toISOString().slice(0, 10);
      const options = {
        defaultPath: `${this.safeName(id)}-${what === 'cfg' ? 'config' : 'presets'}-${day}.json`,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      } satisfies Electron.SaveDialogOptions;
      const target = await (win ? dialog.showSaveDialog(win, options) : dialog.showSaveDialog(options));
      if (target.canceled || !target.filePath) return { ok: true, canceled: true };
      await fs.writeFile(target.filePath, text, 'utf8');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: reason(err) };
    }
  }

  /** Datei wie die Sicherheitsseite hochladen (POST /upload, Feld „data“, Dateiname = Ziel). */
  async restore(id: string, what: 'presets' | 'cfg'): Promise<SettingsBackupResult> {
    const host = this.deps.host(id);
    if (!host) return { ok: false, error: t('Gerät nicht gefunden') };
    const win = this.wins.get(id);
    const options = { properties: ['openFile' as const], filters: [{ name: 'JSON', extensions: ['json'] }] } satisfies Electron.OpenDialogOptions;
    const picked = await (win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options));
    if (picked.canceled || !picked.filePaths[0]) return { ok: true, canceled: true };
    try {
      const raw = await fs.readFile(picked.filePaths[0], 'utf8');
      // wie die Geräteseite: gültiges JSON verdichten; ungültiges unverändert schicken, das Gerät entscheidet
      let body = raw;
      try {
        body = JSON.stringify(JSON.parse(raw));
      } catch {
        /* kein JSON: unverändert übertragen */
      }
      const form = new FormData();
      form.append('data', new Blob([body], { type: 'application/json' }), what === 'cfg' ? 'cfg.json' : 'presets.json');
      const res = await fetch(`http://${host}/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(60000) });
      const text = (await res.text().catch(() => '')).trim();
      // Die Firmware antwortet mit 401, solange der Einstellungs-PIN nicht eingegeben ist
      if (res.status === 401) return { ok: false, locked: true };
      return res.ok ? { ok: true, reboot: what === 'cfg' } : { ok: false, error: text || `HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, error: reason(err) };
    }
  }

  private safeName(id: string): string {
    return this.deps.name(id).replace(/[^\w\- ]+/g, '').trim() || 'wled';
  }
}

const toAnswer = (r: ShadowEdit): ShadowAnswer => ({ ...r });

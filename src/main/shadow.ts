/**
 * Schattenfenster für LED-, WLAN- und 2D-Einstellungen.
 *
 * Die Regeln dieser Seiten (Pin-Konflikte, Treiber-Budgets, LED-Speicher, Belegung der Pins durch
 * Usermods) kennt nur das Gerät selbst — sie stehen in JavaScript, das die Firmware zur Laufzeit
 * erzeugt. Die Engine lädt die echte Geräteseite deshalb unsichtbar in einem eigenen Fenster und
 * benutzt sie als Prüfungs- und Speicherweg: Sie liest das Formular aus (die Oberfläche zeigt
 * dieselben Felder in der Sprache des Clients), setzt vor dem Speichern nur die geänderten Felder
 * und ruft die Speichern-Routine der Seite auf. Den Erfolg zeigt die Antwortseite des Geräts,
 * einen Fehler die abgefangenen alert()-Meldungen oder die HTML5-Validierung.
 *
 * Das Fenster läuft in derselben beschränkten Sitzung wie die sichtbaren Geräteseiten, ohne
 * Node-Zugriff und ohne Brücke zur App; sein Preload stellt der Seite nichts bereit.
 */

import { BrowserWindow, type WebContents } from 'electron';
import { pageScriptSource } from './shadow-page';
import {
  classifyMessage,
  pendingOps,
  SHADOW_PATHS,
  type ShadowChanges,
  type ShadowLoadError,
  type ShadowOp,
  type ShadowPage,
  type ShadowResult,
  type ShadowSnapshot,
} from '../shared/settings-shadow';

const READY_TIMEOUT_MS = 8000;
/** Ein nicht reagierendes Gerät darf den gemeinsamen Shadow-Queue nicht blockieren. */
const LOAD_TIMEOUT_MS = 12000;
const POLL_MS = 60;
/** Wie lange die Seite nach dem Aufruf von „Save“ Zeit hat, die Navigation zu beginnen. */
const SUBMIT_START_MS = 1500;
const SUBMIT_TIMEOUT_MS = 25000;
/** Antwortseite lesen: ihr dom-ready nach der Navigation (sie wartet sonst auf style.css, das beim WLAN-Wechsel ausbleiben kann). */
const MESSAGE_TIMEOUT_MS = 3000;
/** Meldungen der Seite überleben die Navigation zur Antwortseite nur im Seitenspeicher. */
const ALERT_STASH = '__wledShadowAlerts';

export interface ShadowDeps {
  partition: string;
  preload: string;
  /** Darf das Fenster diese Adresse zeigen? (Adresse des Geräts, dessen Einstellungen offen sind.) */
  allowed: (host: string, url: string) => boolean;
}

export type ShadowEdit =
  | { ok: true; snapshot: ShadowSnapshot; errors: Array<{ name?: string; op?: string; message: string }> }
  | { ok: false; error: ShadowLoadError; detail?: string };

export interface ShadowSubmit {
  ok: boolean;
  /** Fehler der Engine (Seite nicht erreichbar, PIN verlangt …) — dann ist die Seite nicht abgeschickt worden. */
  error?: ShadowLoadError;
  detail?: string;
  /** Antwort der Geräteseite. */
  result?: ShadowResult;
}

interface Nav {
  started: Promise<boolean>;
  done: Promise<{ code: number } | { failed: true }>;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export class ShadowEngine {
  private win: BrowserWindow | null = null;
  /** Host, dessen Navigationen das wiederverwendete Fenster aktuell akzeptieren darf. */
  private activeHost = '';
  /** Was das Fenster gerade zeigt; null, wenn die Seite erst geladen werden muss. */
  private current: { host: string; page: ShadowPage } | null = null;
  /**
   * Strukturänderungen, die die geladene Seite bereits erhalten hat — in der Reihenfolge, in der sie
   * der Aufrufer geschickt hat. Sie werden nur einmal ausgeführt: Bei jedem weiteren Antrag rechnet die
   * Engine aus, was die Seite noch braucht (pendingOps), statt die ganze Historie zu wiederholen.
   */
  private applied: ShadowOp[] = [];
  private domReadyAt = 0;
  private didNavigateAt = 0;
  private tail: Promise<unknown> = Promise.resolve();
  private lastError: ShadowLoadError = 'load';
  private lastDetail: string | undefined;

  constructor(private deps: ShadowDeps) {}

  /** Frische Momentaufnahme direkt vom Gerät: Die Seite wird immer neu geladen, damit sie den aktuellen Stand hat. */
  snapshot(host: string, page: ShadowPage): Promise<ShadowEdit> {
    return this.serialized(async () => {
      const wc = await this.load(host, page);
      if (!wc) return this.failure();
      const snapshot = await this.run(wc, `window.__wledShadow.snapshot(${JSON.stringify(page)})`);
      return { ok: true, snapshot: snapshot as ShadowSnapshot, errors: [] };
    });
  }

  /** Struktur ändern (Zeile an-/abhängen, erweiterte Felder einblenden) und/oder Werte setzen — ohne zu speichern. Liefert den neuen Stand. */
  edit(host: string, page: ShadowPage, changes: ShadowChanges, ops: ShadowOp[]): Promise<ShadowEdit> {
    return this.serialized(async () => {
      const staged = await this.stage(host, page, changes, ops);
      if (!staged) return this.failure();
      const snapshot = await this.run(staged.wc, `window.__wledShadow.snapshot(${JSON.stringify(page)})`);
      return { ok: true, snapshot: snapshot as ShadowSnapshot, errors: staged.errors };
    });
  }

  /** Werte setzen und das Formular der Seite abschicken. */
  submit(host: string, page: ShadowPage, changes: ShadowChanges, ops: ShadowOp[]): Promise<ShadowSubmit> {
    return this.serialized(async () => {
      const staged = await this.stage(host, page, changes, ops);
      if (!staged) return { ok: false, error: this.lastError, detail: this.lastDetail };
      const wc = staged.wc;
      const missing = staged.errors.filter((e) => e.name);
      if (missing.length) return { ok: false, result: { ok: false, failure: 'unknown', alerts: [], invalid: missing.map((e) => ({ name: e.name!, msg: e.message })) } };

      const nav = this.watch(wc);
      const state = (await this.run(wc, `window.__wledShadow.submit(${JSON.stringify(page)})`)) as { state: string; invalid?: Array<{ name: string; msg: string }> };
      if (state.state === 'noform') {
        this.current = null;
        this.applied = [];
        return { ok: false, error: 'load', detail: 'noform' };
      }
      if (state.state === 'invalid') return { ok: false, result: { ok: false, failure: 'invalid', alerts: await this.alerts(wc), invalid: state.invalid } };

      if (!(await nav.started)) {
        // Die Seite hat das Speichern verhindert: alert() oder HTML5-Validierung
        void nav.done.catch(() => {});
        const alerts = await this.alerts(wc);
        const invalid = (await this.run(wc, `window.__wledShadow.invalid()`)) as Array<{ name: string; msg: string }>;
        return { ok: false, result: { ok: false, failure: alerts.length ? 'alerts' : invalid.length ? 'invalid' : 'unknown', alerts, invalid } };
      }
      this.current = null;
      this.applied = [];
      const done = await nav.done;
      if ('failed' in done) return { ok: false, error: 'load', detail: 'navigation' };
      const until = Date.now() + MESSAGE_TIMEOUT_MS;
      while (this.domReadyAt < this.didNavigateAt && Date.now() < until) await sleep(30);
      const text = await this.run(
        wc,
        `(() => { const h = document.querySelector('h2'); const title = h ? h.textContent.trim() : ''; return { title, sub: title ? document.body.innerText.replace(title, '').trim() : '' }; })()`,
      ).catch(() => undefined);
      const alerts = await this.alerts(wc);
      const info = classifyMessage(done.code, text?.title ?? '', text?.sub ?? '');
      return {
        ok: info.ok,
        result: { ok: info.ok, title: text?.title, status: done.code, alerts, failure: info.failure, effect: info.effect },
      };
    });
  }

  destroy(): void {
    this.current = null;
    this.applied = [];
    this.activeHost = '';
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
  }

  // ------------------------------------------------------------------ Interna

  private serialized<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.tail.then(fn, fn);
    this.tail = run.catch(() => {});
    return run.catch(() => ({ ok: false, error: 'load' }) as T);
  }

  private failure(): ShadowEdit {
    return { ok: false, error: this.lastError, detail: this.lastDetail };
  }

  private async alerts(wc: WebContents): Promise<string[]> {
    const list = await this.run(wc, `(() => { try { const raw = localStorage.getItem(${JSON.stringify(ALERT_STASH)}); if (raw !== null) localStorage.removeItem(${JSON.stringify(ALERT_STASH)}); return JSON.parse(raw ?? '[]'); } catch { return []; } })()`).catch(() => []);
    return Array.isArray(list) ? list.map(String) : [];
  }

  private async run(wc: WebContents, code: string): Promise<any> {
    if (!this.win || this.win.isDestroyed() || wc.isDestroyed()) throw new Error('Fenster geschlossen');
    return wc.executeJavaScript(code, false);
  }

  /**
   * Bringt die Seite in den Stand, den der Aufrufer meint: Strukturänderungen, die sie schon hat, werden
   * nicht wiederholt — sonst hinge eine hinzugefügte Zeile nach dem Speichern doppelt, und eine entfernte
   * wäre zweimal weg. Ist die angeforderte Historie keine Fortsetzung dessen, was die Seite hat (andere
   * Seite im Fenster, oder der Aufrufer hat verworfen und neu begonnen), lädt die Engine sie neu und führt
   * alles aus.
   */
  private async stage(host: string, page: ShadowPage, changes: ShadowChanges, ops: ShadowOp[]): Promise<{ wc: WebContents; errors: Array<{ name?: string; op?: string; message: string }> } | null> {
    let wc = await this.ensure(host, page);
    let rest: ShadowOp[] | null = wc ? pendingOps(this.applied, ops) : null;
    if (!wc || rest === null) {
      wc = await this.load(host, page);
      if (!wc) return null;
      rest = ops;
    }
    const errors = (await this.run(wc, `window.__wledShadow.apply(${JSON.stringify(page)}, ${JSON.stringify(changes)}, ${JSON.stringify(rest)})`)) as Array<{
      name?: string;
      op?: string;
      message: string;
    }>;
    if (errors?.some((e) => e.op)) {
      // Ein Struktureingriff ist gescheitert: Der Stand der Seite ist nicht mehr bekannt — das nächste Mal neu laden.
      this.current = null;
      this.applied = [];
    } else {
      this.applied = [...this.applied, ...rest];
    }
    return { wc, errors: errors ?? [] };
  }

  /** Seite bereits im Fenster und einsatzbereit? Sonst neu laden. */
  private async ensure(host: string, page: ShadowPage): Promise<WebContents | null> {
    if (this.current?.host === host && this.current.page === page && this.win && !this.win.isDestroyed()) {
      const wc = this.win.webContents;
      const state = await this.run(wc, `window.__wledShadow ? window.__wledShadow.state() : 'loading'`).catch(() => 'loading');
      if (state === 'ready') return wc;
    }
    return this.load(host, page);
  }

  private window(host: string): BrowserWindow {
    this.activeHost = host;
    if (this.win && !this.win.isDestroyed()) return this.win;
    const win = new BrowserWindow({
      show: false,
      width: 1000,
      height: 800,
      webPreferences: {
        preload: this.deps.preload,
        partition: this.deps.partition,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
        // Ohne das werden Timer unsichtbarer Fenster gedrosselt und das asynchrone Nachladen der Seite stockt.
        backgroundThrottling: false,
        images: false,
        webgl: false,
      },
    });
    const wc = win.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    const sameDevice = (url: string): boolean => url === 'about:blank' || this.deps.allowed(this.activeHost, url);
    wc.on('will-frame-navigate', (e) => {
      if (!e.isMainFrame || sameDevice(e.url)) return;
      e.preventDefault();
    });
    wc.on('will-redirect', (e) => {
      if (!sameDevice(e.url)) e.preventDefault();
    });
    wc.on('dom-ready', () => {
      this.domReadyAt = Date.now();
      // Skript und alert()-Ersatz gehören in jedes Dokument; dom-ready liegt immer vor dem load-Ereignis, ab dem die Seite s.js lädt.
      void wc.executeJavaScript(pageScriptSource(), false).catch(() => {});
    });
    wc.on('did-navigate', () => {
      this.didNavigateAt = Date.now();
    });
    wc.on('render-process-gone', () => {
      this.current = null;
      this.applied = [];
      if (this.win === win) this.win = null;
      if (!win.isDestroyed()) win.destroy();
    });
    win.on('closed', () => {
      if (this.win === win) this.win = null;
      this.current = null;
      this.applied = [];
    });
    this.win = win;
    return win;
  }

  private async load(host: string, page: ShadowPage): Promise<WebContents | null> {
    this.lastError = 'load';
    this.lastDetail = undefined;
    const win = this.window(host);
    const wc = win.webContents;
    this.current = null;
    this.applied = [];
    try {
      const loaded = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          cleanup();
          reject(new Error('load timeout'));
        }, LOAD_TIMEOUT_MS);
        const onFail = (_e: unknown, code: number, description: string, _url: string, isMainFrame: boolean): void => {
          if (!isMainFrame || code === -3) return;
          cleanup();
          reject(new Error(description || `load ${code}`));
        };
        const cleanup = (): void => {
          clearTimeout(timer);
          wc.removeListener('did-fail-load', onFail);
          wc.removeListener('dom-ready', onReady);
        };
        const onReady = (): void => {
          cleanup();
          resolve();
        };
        wc.on('did-fail-load', onFail);
        wc.once('dom-ready', onReady);
      });
      if (wc.isLoading()) wc.stop();
      void wc.loadURL(`http://${host}${SHADOW_PATHS[page]}`).catch(() => {});
      await loaded;
      const until = Date.now() + READY_TIMEOUT_MS;
      let state = 'loading';
      while (Date.now() < until) {
        state = await this.run(wc, `window.__wledShadow ? window.__wledShadow.state() : 'loading'`).catch(() => 'loading');
        if (state !== 'loading') break;
        await sleep(POLL_MS);
      }
      if (state === 'ready') {
        this.current = { host, page };
        this.applied = []; // frisch vom Gerät: keine Strukturänderung ausgeführt
        return wc;
      }
      if (state === 'locked') this.lastError = 'locked';
      else if (state === 'error') this.lastDetail = 'config script';
      else {
        this.lastError = 'timeout';
        this.lastDetail = 'ready';
      }
    } catch (err) {
      this.lastDetail = err instanceof Error ? err.message : String(err);
    }
    // Ein offener nativer Dialog oder eine halb geladene Seite darf nicht hängen bleiben.
    if (!win.isDestroyed()) {
      if (this.win === win) this.destroy();
      else win.destroy();
    }
    return null;
  }

  /** Beobachtet die Navigation, die das Abschicken auslöst. */
  private watch(wc: WebContents): Nav {
    let startTimer: NodeJS.Timeout | undefined;
    let doneTimer: NodeJS.Timeout | undefined;
    let resolveStarted!: (v: boolean) => void;
    let resolveDone!: (v: { code: number } | { failed: true }) => void;
    const started = new Promise<boolean>((r) => (resolveStarted = r));
    const done = new Promise<{ code: number } | { failed: true }>((r) => (resolveDone = r));
    const clean = (): void => {
      clearTimeout(startTimer);
      clearTimeout(doneTimer);
      wc.removeListener('did-start-navigation', onStart);
      wc.removeListener('did-navigate', onNavigate);
      wc.removeListener('did-fail-load', onFail);
    };
    const onStart = (e: { isMainFrame: boolean; isSameDocument: boolean }): void => {
      if (!e.isMainFrame || e.isSameDocument) return;
      clearTimeout(startTimer);
      resolveStarted(true);
    };
    const onNavigate = (_e: unknown, _url: string, code: number): void => {
      clean();
      resolveDone({ code });
    };
    const onFail = (_e: unknown, code: number, _desc: string, _url: string, isMainFrame: boolean): void => {
      if (!isMainFrame || code === -3) return;
      clean();
      resolveDone({ failed: true });
    };
    wc.on('did-start-navigation', onStart);
    wc.on('did-navigate', onNavigate);
    wc.on('did-fail-load', onFail);
    startTimer = setTimeout(() => resolveStarted(false), SUBMIT_START_MS);
    doneTimer = setTimeout(() => {
      clean();
      resolveDone({ failed: true });
    }, SUBMIT_TIMEOUT_MS);
    return { started, done };
  }
}

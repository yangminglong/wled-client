// Gemeinsame Typen für Hauptprozess, Preload und Oberfläche.
// Die WLED-Felder folgen der JSON-API (https://kno.wled.ge/interfaces/json-api/).

import type { CopyResult, GroupAction, Look } from './look';
import type { ShadowChanges, ShadowLoadError, ShadowOp, ShadowPage, ShadowResult, ShadowSnapshot } from './settings-shadow';

export type Color = number[]; // [r, g, b] oder [r, g, b, w]

export interface WledSegment {
  id: number;
  start: number;
  stop: number;
  len?: number;
  startY?: number;
  stopY?: number;
  grp: number;
  spc: number;
  of: number;
  on: boolean;
  frz: boolean;
  bri: number;
  cct: number;
  n?: string;
  col: Color[];
  fx: number;
  sx: number;
  ix: number;
  pal: number;
  c1: number;
  c2: number;
  c3: number;
  sel: boolean;
  rev: boolean;
  mi: boolean;
  o1: boolean;
  o2: boolean;
  o3: boolean;
  lc?: number;
  [key: string]: unknown;
}

export interface WledNightlight {
  on: boolean;
  dur: number;
  mode: number;
  tbri: number;
  rem: number;
}

export interface WledUdpn {
  send: boolean;
  recv: boolean;
  sgrp?: number;
  rgrp?: number;
}

export interface WledState {
  on: boolean;
  bri: number;
  transition: number;
  ps: number;
  pl: number;
  nl: WledNightlight;
  udpn: WledUdpn;
  lor?: number;
  mainseg: number;
  seg: WledSegment[];
  [key: string]: unknown;
}

export interface WledInfo {
  ver: string;
  vid: number;
  name: string;
  brand?: string;
  product?: string;
  release?: string;
  arch?: string;
  core?: string;
  mac: string;
  ip: string;
  uptime: number;
  freeheap?: number;
  fxcount: number;
  palcount: number;
  cpalcount?: number;
  live?: boolean;
  lm?: string;
  lip?: string;
  ws?: number;
  udpport?: number;
  leds: {
    count: number;
    pwr?: number;
    fps?: number;
    maxpwr?: number;
    maxseg: number;
    bootps?: number;
    lc?: number;
    seglc?: number[];
    rgbw?: boolean;
    cct?: number | boolean;
    matrix?: { w: number; h: number };
  };
  wifi?: { rssi?: number; signal?: number; channel?: number; ap?: boolean };
  fs?: { u: number; t: number; pmt: number };
  u?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface WledPlaylist {
  ps: number[];
  dur: number[] | number;
  transition: number[] | number;
  repeat?: number;
  end?: number;
  r?: boolean | number;
}

export interface WledPreset {
  n?: string;
  ql?: string;
  playlist?: WledPlaylist;
  on?: boolean;
  bri?: number;
  win?: string;
  [key: string]: unknown;
}

export type Presets = Record<string, WledPreset>;

/** Eintrag aus /json/palx: Stützstellen [pos, r, g, b] oder Platzhalter wie "r", "c1". */
export type PalxEntry = Array<number[] | string>;

export interface DeviceConfig {
  id: string;
  host: string;
  mac?: string;
  alias?: string;
  lastName?: string;
}

/** Frei zusammengestellte Gruppe; ein Gerät kann in mehreren Gruppen stecken. */
export interface DeviceGroup {
  id: string;
  name: string;
  /** Geräte-IDs, ohne Doppelte. */
  members: string[];
}

/** Punkt im Raumplan, in Rastereinheiten. */
export type PlanPoint = [number, number];

export interface PlanRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Raum im Raumplan: beschriftetes Rechteck, nur zur Orientierung. */
export interface PlanRoom extends PlanRect {
  id: string;
  name: string;
}

/** Platz eines Geräts: Linie mit Knickpunkten (LED 1 am ersten Punkt, `reversed`: am letzten), Punkt oder Fläche. */
export type PlanItem =
  | { deviceId: string; shape: 'line'; points: PlanPoint[]; reversed: boolean }
  | { deviceId: string; shape: 'point'; at: PlanPoint }
  | { deviceId: string; shape: 'area'; rect: PlanRect };

export type PlanShape = PlanItem['shape'];

/** Inhalt von plan.json. */
export interface RoomPlan {
  version: 1;
  rooms: PlanRoom[];
  items: PlanItem[];
}

export type DeviceStatus = 'connecting' | 'online' | 'offline';

export interface DeviceSnapshot {
  id: string;
  host: string;
  alias?: string;
  name: string;
  status: DeviceStatus;
  state?: WledState;
  info?: WledInfo;
  error?: string;
  /** Wird hochgezählt, sobald Effekte, Paletten, Metadaten oder Presets neu geladen wurden. */
  staticRev: number;
}

export interface DeviceStatic {
  effects: string[];
  palettes: string[];
  fxdata: string[];
  presets: Presets;
}

export type ThemeMode = 'system' | 'dark' | 'light';
export type { LanguageSetting } from './i18n';
import type { LanguageSetting } from './i18n';

export interface AppSettings {
  closeToTray: boolean;
  startWithWindows: boolean;
  liveView: boolean;
  theme: ThemeMode;
  language: LanguageSetting;
  /** Bei Effekten ohne `pal=` die Palette 0 (Default) setzen; aus = aktuelle Palette behalten. */
  noPalUsesDefault: boolean;
  autoUpdate: boolean;
  /** Links wled-client://… von anderen Programmen ausführen (Stream Deck, Automationen). */
  allowLinks: boolean;
  selectedId?: string;
  /** Gewählte Gruppe; leer oder fehlend = ein Gerät ist gewählt (selectedId). */
  selectedGroupId?: string;
  /** Raumplan ist gewählt (statt Gerät oder Gruppe). */
  planOpen: boolean;
  trayHintShown?: boolean;
}

export interface ScanResult {
  host: string;
  name: string;
  mac: string;
  ver: string;
  leds: number;
  knownId?: string;
}

export interface ScanProgress {
  running: boolean;
  /** discover: Geräte, die sich melden (mDNS, Knotenliste) · sweep: Adressbereich abfragen */
  mode: 'discover' | 'sweep';
  done: number;
  total: number;
  found: ScanResult[];
}

export type DevicePage =
  | 'ui'
  | 'settings'
  | 'wifi'
  | 'leds'
  | '2D'
  | 'ui-settings'
  | 'sync'
  | 'time'
  | 'sec'
  | 'um'
  | 'cpal'
  | 'edit'
  | 'update';

export interface CommandResult {
  ok: boolean;
  error?: string;
}

export type UpdateStatus = 'unsupported' | 'idle' | 'checking' | 'latest' | 'downloading' | 'ready' | 'error';

export interface UpdateState {
  status: UpdateStatus;
  current: string;
  version?: string;
  progress?: number;
  error?: string;
}

export interface Snapshot {
  devices: DeviceSnapshot[];
  groups: DeviceGroup[];
  plan: RoomPlan;
  settings: AppSettings;
  version: string;
  update: UpdateState;
}

/** Ergebnis des Einstellungsfensters: Konfiguration geladen (siehe main/settings.ts). */
export interface SettingsLoadResult {
  ok: boolean;
  cfg?: Record<string, unknown>;
  /** Gerät verlangt den Einstellungs-PIN. */
  locked?: boolean;
  /** Es ist ein Einstellungs-PIN gesetzt (leer nur bei sehr alter Firmware). */
  pinSet?: boolean;
  /** I²C-/SPI-Pins für Usermods sind konfiguriert — eine JSON-Speicherung würde sie löschen. */
  hwPins?: boolean;
  error?: string;
}

export interface SettingsSaveResult {
  ok: boolean;
  /** Konfiguration nach dem Speichern (vom Gerät neu gelesen). */
  cfg?: Record<string, unknown>;
  locked?: boolean;
  /** Gerät hat den Schreibzugriff abgelehnt (kein lokales Netz). */
  denied?: boolean;
  error?: string;
}

export interface SettingsUnlockResult {
  ok: boolean;
  /** PIN falsch; `retryAfterMs` ist die Sperrzeit der Firmware nach einem Fehlversuch. */
  locked?: boolean;
  retryAfterMs?: number;
  denied?: boolean;
  error?: string;
}

export interface SettingsPinResult {
  ok: boolean;
  locked?: boolean;
  denied?: boolean;
  /** OTA gesperrt und die OTA-Passphrase fehlt oder ist falsch. */
  password?: boolean;
  error?: string;
}

export interface SettingsNetwork {
  ssid: string;
  rssi: number;
  channel: number;
  enc: number;
  bssid: string;
}

export interface SettingsBackupResult {
  ok: boolean;
  canceled?: boolean;
  /** cfg.json wiederhergestellt: das Gerät startet neu. */
  reboot?: boolean;
  /** Beim Wiederherstellen: das Gerät verlangt erst den Einstellungs-PIN. */
  locked?: boolean;
  error?: string;
}

export interface WledBridge {
  getSnapshot(): Promise<Snapshot>;
  onDevices(cb: (devices: DeviceSnapshot[]) => void): () => void;
  onDevice(cb: (device: DeviceSnapshot) => void): () => void;
  onToast(cb: (message: string) => void): () => void;
  getStatic(id: string): Promise<DeviceStatic | null>;
  loadPalettes(id: string): Promise<Record<string, PalxEntry> | null>;
  send(id: string, patch: Record<string, unknown>, key?: string): void;
  sendAll(patch: Record<string, unknown>): void;
  command(id: string, patch: Record<string, unknown>): Promise<CommandResult>;
  refresh(id: string): Promise<void>;
  addDevice(host: string): Promise<CommandResult & { id?: string }>;
  removeDevice(id: string): Promise<void>;
  updateDevice(id: string, changes: { alias?: string; host?: string }): Promise<CommandResult>;
  reorderDevices(ids: string[]): Promise<void>;
  onGroups(cb: (groups: DeviceGroup[]) => void): () => void;
  createGroup(group: { name: string; members: string[] }): Promise<CommandResult & { id?: string }>;
  updateGroup(id: string, group: { name: string; members: string[] }): Promise<CommandResult>;
  removeGroup(id: string): Promise<void>;
  /** Raumplan speichern; Antwort: der geprüft gespeicherte Plan. */
  setPlan(plan: RoomPlan): Promise<RoomPlan>;
  onPlan(cb: (plan: RoomPlan) => void): () => void;
  /** Raumplan sichtbar: alle platzierten Geräte schicken Live-Bilder. */
  setPlanLive(on: boolean): void;
  /** Look auf Geräte übertragen; Ergebnis je Gerät. */
  copyLook(look: Look, ids: string[]): Promise<CopyResult[]>;
  /** Schnellfarbe, Effekt oder Palette „für alle“; Ergebnis je Gerät. */
  applyAll(action: GroupAction, ids: string[]): Promise<CopyResult[]>;
  localSubnets(): Promise<string[]>;
  /** Sucht Geräte, die sich im Netzwerk melden (mDNS, WLED-Knotenliste). */
  discover(): Promise<void>;
  /** Fragt jede Adresse der angegebenen Netze ab. */
  scan(targets: string[]): Promise<void>;
  cancelScan(): void;
  onScan(cb: (progress: ScanProgress) => void): () => void;
  setLiveView(id: string | null): void;
  onLive(cb: (id: string, frame: Uint8Array) => void): () => void;
  openDevicePage(id: string, page: DevicePage): void;
  /** Native (übersetzte) Einstellungen öffnen. */
  openSettings(id: string): void;
  settingsInfo(id: string): Promise<{ host: string; name: string } | null>;
  settingsCfg(id: string): Promise<SettingsLoadResult>;
  settingsSave(id: string, payload: Record<string, unknown>): Promise<SettingsSaveResult>;
  settingsUnlock(id: string, pin: string): Promise<SettingsUnlockResult>;
  /** PIN setzen (`pin`) oder entfernen (`null`); bei gesperrtem OTA mit Passphrase. */
  settingsSetPin(id: string, pin: string | null, otaPass?: string): Promise<SettingsPinResult>;
  settingsScan(id: string): Promise<{ ok: boolean; networks?: SettingsNetwork[]; error?: string }>;
  /** LED-, WLAN- und 2D-Seite: Momentaufnahme, Änderungen vorgeben oder Speichern der Geräteseite. */
  settingsShadow(
    id: string,
    req: { action: 'snapshot' | 'edit' | 'submit'; page: ShadowPage; changes?: ShadowChanges; ops?: ShadowOp[] },
  ): Promise<{ ok: boolean; error?: ShadowLoadError; detail?: string; snapshot?: ShadowSnapshot; errors?: Array<{ name?: string; op?: string; message: string }>; result?: ShadowResult }>;
  settingsBackup(id: string, what: 'presets' | 'cfg'): Promise<SettingsBackupResult>;
  settingsRestore(id: string, what: 'presets' | 'cfg'): Promise<SettingsBackupResult>;
  /** Meldet ungespeicherte Änderungen, damit das Fenster vor dem Schließen nachfragt. */
  settingsDirty(id: string, dirty: boolean): void;
  /** Das Einstellungsfenster hat den Fokus zurückerhalten: Gerätestand neu lesen. */
  onSettingsFocus(cb: () => void): () => void;
  getSettings(): Promise<AppSettings>;
  setSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  onSettings(cb: (settings: AppSettings) => void): () => void;
  onUpdate(cb: (state: UpdateState) => void): () => void;
  checkForUpdates(): void;
  installUpdate(): void;
  showMain(deviceId?: string): void;
  onSelect(cb: (id: string) => void): () => void;
  resizeFlyout(height: number): void;
  hideFlyout(): void;
  quit(): void;
}

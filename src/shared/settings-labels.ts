/**
 * Deutsche Textschlüssel für die Felder der Schattenseiten, geordnet nach dem Grundnamen des
 * Formularfelds (parseShadowName). Englisch ist der Wortlaut der Geräteseite, Chinesisch folgt
 * der bestehenden Terminologie. Was die Seite dynamisch benennt (Pins, LED-Typen, Sendeleistung),
 * bleibt wie das Gerät es ausgibt.
 */

import { key } from './i18n';
import type { ShadowList, ShadowPage } from './settings-shadow';

export interface FieldText {
  label: string;
  hint?: string;
  /** Optionswert → Textschlüssel; Optionen ohne Eintrag behalten den Text der Seite. */
  options?: Record<string, string>;
}

const WHITE_CALC = { 0: key('Keine'), 1: key('Heller'), 2: key('Genau'), 3: key('Dual'), 4: key('Maximal') };
const SWAP = { 1: key('W und B'), 2: key('W und G'), 3: key('W und R'), 4: key('WW und CW') };

const LED: Record<string, FieldText> = {
  AS: { label: key('Erweiterte Einstellungen anzeigen') },
  MS: { label: key('Für jeden Ausgang ein eigenes Segment anlegen') },
  BF: { label: key('Globaler Helligkeitsfaktor') },
  ABL: {
    label: key('Automatischen Helligkeitsbegrenzer aktivieren'),
    hint: key(
      'Begrenzt die Helligkeit automatisch, um nahe am Limit zu bleiben. Unter 1 A lassen, wenn die LEDs direkt am 5-V-Pin des ESP hängen. Bei mehreren Ausgängen ist der Begrenzer pro Ausgang zu empfehlen. Analoge (PWM) und virtuelle LEDs können ihn nicht nutzen.',
    ),
  },
  MA: { label: key('Maximaler Strom des Netzteils') },
  PPL: {
    label: key('Begrenzer pro Ausgang verwenden'),
    hint: key('Trage für jeden LED-Ausgang den richtigen Wert ein. Bei mehreren Ausgängen an nur einem Netzteil die Leistung anteilig aufteilen.'),
  },
  GC: { label: key('Gammakorrektur für Farbe'), hint: key('(dringend empfohlen)') },
  GB: { label: key('Gammakorrektur für Helligkeit'), hint: key('(nicht empfohlen)') },
  GV: { label: key('Gamma-Wert') },
  CCT: { label: key('Weißabgleich korrigieren') },
  AW: { label: key('Globale Einstellung für automatisch berechnetes Weiß'), options: { ...WHITE_CALC, 255: key('Deaktiviert') } },
  CR: { label: key('CCT aus RGB berechnen') },
  IC: { label: key('CCT-IC verwendet (Athom 15 W)') },
  CB: {
    label: key('CCT-Überblendung (±100 %)'),
    hint: key('Positiv: additive Überblendung, negativ: exklusive Überblendung. Bei 2-Draht-CCT-Streifen (verpolte CCT) auf 0 setzen.'),
  },
  IP: { label: key('Interne Pull-up-/Pull-down-Widerstände deaktivieren') },
  TT: { label: key('Touch-Schwellwert') },
  IR: { label: key('IR-GPIO') },
  IT: {
    label: key('IR-Fernbedienung'),
    options: {
      0: key('Fernbedienung deaktiviert'), 1: key('24-Tasten-RGB'), 2: key('24 Tasten mit CT'), 3: key('40-Tasten blau'), 4: key('44-Tasten-RGB'),
      5: key('21-Tasten-RGB'), 6: key('6-Tasten schwarz'), 7: key('9-Tasten rot'), 8: key('JSON-Fernbedienung'),
    },
  },
  MSO: { label: key('IR-Befehle nur auf das Hauptsegment anwenden') },
  RL: { label: key('Relais-GPIO') },
  RM: { label: key('Invertiert') },
  RO: { label: key('Open Drain') },
  RLD: { label: key('Schaltverzögerung') },
  BO: { label: key('LEDs nach dem Einschalten einschalten') },
  CA: { label: key('Helligkeit beim Start (1–255)') },
  BP: { label: key('Preset beim Start anwenden (0 = keins)') },
  TD: { label: key('Standard-Übergangszeit') },
  TP: { label: key('Zykluszeit für zufällige Paletten') },
  TH: { label: key('Harmonische Farben in zufälligen Paletten') },
  TL: { label: key('Standarddauer') },
  TB: { label: key('Standard-Zielhelligkeit') },
  TW: {
    label: key('Modus'),
    options: { 0: key('Warten und einstellen'), 1: key('Überblenden'), 2: key('Farbe überblenden'), 3: key('Sonnenaufgang') },
  },
  PB: {
    label: key('Paletten-Umbruch'),
    options: {
      0: key('Linear (Umbruch bei Bewegung)'), 1: key('Linear (immer Umbruch)'), 2: key('Linear (nie Umbruch)'), 3: key('Keiner (nicht empfohlen)'),
    },
  },
  FR: { label: key('Zielbildrate') },
  LT: { label: key('LED-Typ') },
  LAsel: {
    label: key('Strom pro LED'),
    options: {
      55: key('55 mA (typ. 5-V-WS281x)'), 35: key('35 mA (Öko-WS2812)'), 30: key('30 mA (typ. 12 V)'), 255: key('12 mA (WS2815)'),
      15: key('15 mA (Seed-/Fairy-Pixel)'), 0: key('Benutzerdefiniert'),
    },
  },
  LA: { label: key('Max. mA pro LED') },
  MA_BUS: { label: key('Netzteil') },
  CO: { label: key('Farbreihenfolge') },
  WO: { label: key('Tauschen'), options: { 0: key('Keiner'), ...SWAP } },
  SP: { label: key('Takt'), options: { 0: key('Am langsamsten'), 1: key('Langsam'), 2: key('Normal'), 3: key('Schnell'), 4: key('Am schnellsten') } },
  LS: { label: key('Start') },
  LC: { label: key('Länge') },
  LD: { label: key('Treiber') },
  SF: {
    label: key('LED-Timing'),
    options: {
      70: key('Am schnellsten (−30 %)'), 80: key('Schneller (−20 %)'), 90: key('Schnell (−10 %)'), 100: key('Standard'), 110: key('Langsam (+10 %)'),
      120: key('Langsamer (+20 %)'), 130: key('Am langsamsten (+30 %)'),
    },
  },
  HS: { label: key('Host') },
  CV: { label: key('Umgekehrt') },
  SL: { label: key('Erste LEDs überspringen') },
  RF: { label: key('Off-Refresh') },
  AW_BUS: { label: key('W-Kanal aus RGB berechnen'), options: WHITE_CALC },
  CBen: { label: key('Bus anpassen') },
  CBch: { label: key('Kanäle') },
  CBb: { label: key('16 Bit') },
  CBio: { label: key('Ausgang invertieren') },
  CBt0h: { label: 'T0H' },
  CBt0l: { label: 'T0L' },
  CBt1h: { label: 'T1H' },
  CBt1l: { label: 'T1L' },
  CBrst: { label: key('Reset (µs)') },
  CBc: { label: key('Kanal'), options: { 0: key('Unbenutzt') } },
  CBi: { label: key('Invertieren') },
  XS: { label: key('Start') },
  XC: { label: key('Länge') },
  XO: { label: key('Farbreihenfolge') },
  XW: { label: key('Tauschen'), options: { 0: key('Wie global'), ...SWAP } },
  BT: { label: key('GPIO') },
  BE: {
    label: key('Typ'),
    options: {
      0: key('Deaktiviert'), 2: key('Taster'), 3: key('Taster (invertiert)'), 4: key('Schalter'), 5: key('PIR-Sensor'), 6: key('Touch'),
      7: key('Analog'), 8: key('Analog (invertiert)'), 9: key('Touch (Schalter)'),
    },
  },
};

const WIFI: Record<string, FieldText> = {
  CS: { label: key('Netzwerkname (SSID)') },
  ET: { label: key('WLAN-Verschlüsselung'), options: { 0: key('Keine/WPA/WPA2'), 1: key('WPA/WPA2-Enterprise') } },
  EA: { label: key('Anonyme Identität') },
  EI: { label: key('Identität') },
  PW: { label: key('Netzwerkpasswort') },
  BS: { label: key('BSSID (optional)') },
  IP: { label: key('Statische IP-Adresse') },
  GW: { label: key('Statisches Gateway') },
  SN: { label: key('Statische Subnetzmaske') },
  RM: { label: key('Gekoppelte MAC-Adressen (max. 10)') },
  ETH: { label: key('Ethernet-Typ'), options: { 0: key('Keine') } },
  D0: { label: key('DNS-Serveradresse') },
  D1: { label: key('DNS-Serveradresse') },
  D2: { label: key('DNS-Serveradresse') },
  D3: { label: key('DNS-Serveradresse') },
  CM: { label: key('mDNS-Adresse') },
  AS: { label: key('AP-SSID') },
  AH: { label: key('AP-Name verstecken') },
  AP: { label: key('AP-Passwort') },
  AC: { label: key('WLAN-Kanal des Access Points') },
  AB: {
    label: key('Access Point öffnet'),
    options: {
      0: key('Bei fehlender Verbindung nach dem Start'), 1: key('Bei Verbindungstrennung'), 2: key('Immer'),
      3: key('Nie (nicht empfohlen)'), 4: key('Zeitweise (keine Verbindung nach dem Start)'),
    },
  },
  FG: { label: key('802.11g-Modus erzwingen (nur ESP8266)') },
  WS: {
    label: key('WLAN-Schlaf deaktivieren'),
    hint: key('Erhöht den Stromverbrauch, kann aber Verbindungsprobleme und die Synchronisation verbessern.'),
  },
  BM: { label: key('WLAN-Band'), options: { 1: key('Nur 2,4 GHz'), 2: key('Nur 5 GHz'), 3: key('Automatisch (beide)') } },
  TX: { label: key('Maximale Sendeleistung'), hint: key('Achtung: Eine Änderung der Sendeleistung kann das Gerät unerreichbar machen.') },
  RE: {
    label: key('ESP-NOW aktivieren'),
    hint: key('Auf Ereignisse über ESP-NOW hören. Deaktiviert lassen, wenn du keine Fernbedienung oder ESP-NOW-Synchronisation nutzt — es erhöht den Stromverbrauch.'),
  },
};

const TWO_D: Record<string, FieldText> = {
  SOMP: { label: key('Streifen oder Panel'), options: { 0: key('1D-Streifen'), 1: key('2D-Matrix') } },
  MPC: {
    label: key('Anzahl der Panels'),
    hint: key('Eine Matrix besteht aus einem oder mehreren physischen LED-Panels. Jedes Panel kann andere Größe, Ausrichtung, Startpunkt oder Layout haben.'),
  },
  PW: { label: key('Panelbreite') },
  PH: { label: key('Panelhöhe') },
  MPH: { label: key('Panels horizontal') },
  MPV: { label: key('Panels vertikal') },
  PB: { label: key('Erstes Panel'), options: { 0: key('Oben'), 1: key('Unten') } },
  PR: { label: key('Erste LED, Seite'), options: { 0: key('Links'), 1: key('Rechts') } },
  PV: { label: key('Ausrichtung'), options: { 0: key('Horizontal'), 1: key('Vertikal') } },
  PS: { label: key('Serpentinen') },
  B: { label: key('Erste LED'), options: { 0: key('Oben'), 1: key('Unten') } },
  R: { label: key('Seite'), options: { 0: key('Links'), 1: key('Rechts') } },
  V: { label: key('Ausrichtung'), options: { 0: key('Horizontal'), 1: key('Vertikal') } },
  S: { label: key('Serpentinen') },
  W: { label: key('Breite') },
  H: { label: key('Höhe') },
  X: { label: key('Versatz X') },
  Y: { label: key('Versatz Y') },
};

export function shadowText(page: ShadowPage, base: string, ctx: { list?: ShadowList | null; sub?: string } = {}): FieldText {
  if (page === 'leds') {
    // `MA` und `AW` gibt es global und je Bus — gleicher Name, andere Bedeutung
    if (ctx.list === 'bus') {
      if (base === 'MA') return LED.MA_BUS;
      if (base === 'AW') return LED.AW_BUS;
    }
    return LED[base] ?? { label: base };
  }
  if (page === 'wifi') return WIFI[base] ?? { label: base };
  // 2D: `P` + Buchstabe (erste LED oben/unten, Seite, Ausrichtung …), sonst Generatorfeld
  if (base === 'P') return TWO_D[ctx.sub ?? ''] ?? { label: base };
  return TWO_D[base] ?? { label: base };
}

/** Beschriftung der Pin-Felder der LED-Seite hängt vom LED-Typ ab — die Seite schreibt sie selbst. */
export const PIN_LABELS: Record<string, string> = {
  'GPIO:': key('GPIO'),
  'Data GPIO:': key('Daten-GPIO'),
  'Clock GPIO:': key('Takt-GPIO'),
  'GPIOs:': key('GPIOs'),
  'IP address:': key('IP-Adresse'),
  'Config:': key('Konfiguration'),
  'Panel (width x height):': key('Panel (Breite × Höhe)'),
  'No. of Panels:': key('Anzahl der Panels'),
  'rows x cols:': key('Zeilen × Spalten'),
};

/** Beschriftung der Kontrollkästchen, die die Seite beim Wechsel des LED-Typs umschreibt. */
export const STATE_LABELS: Record<string, string> = {
  Reversed: key('Umgekehrt'),
  'Inverted output': key('Ausgang invertiert'),
  'Off Refresh': key('Off-Refresh'),
  Dithering: 'Dithering',
};

/** Abschnitts- und Listen-Titel der Schattenseiten. */
export const SHADOW_TITLES = {
  bus: key('LED-Ausgang {n}'),
  com: key('Farbordnungs-Override {n}'),
  btn: key('Taste {n}'),
  net: key('WLAN {n}'),
  remote: key('Gekoppelte Fernbedienungen'),
  panel: key('Panel {n}'),
};

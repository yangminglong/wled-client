/**
 * Felder der Seiten, die über /json/cfg gespeichert werden (Schnittstellen, Zeit, Sicherheit,
 * Oberfläche): Pfad in der Konfiguration, Beschriftung (deutscher Textschlüssel) und die
 * HTML5-Grenzen der Geräteseite. Usermods werden frei aus dem JSON gerendert, LED, WLAN und 2D
 * laufen über die Schattenseite — siehe settings-shadow.ts.
 */

import { key } from './i18n';
import type { SectionSize } from './settings-layout';

export type JsonPage = 'ui-settings' | 'sync' | 'time' | 'sec' | 'um';

export type FieldKind = 'text' | 'password' | 'number' | 'check' | 'select' | 'bitmask' | 'latlon' | 'ip';

export interface FieldDef {
  path: string;
  label: string;
  kind: FieldKind;
  min?: number;
  max?: number;
  step?: number;
  maxLength?: number;
  required?: boolean;
  /** Kontrollkästchen mit umgekehrter Bedeutung (24-h-Format = kein ampm). */
  invert?: boolean;
  options?: ReadonlyArray<readonly [number, string]>;
  hint?: string;
  /** Nur zeigen, wenn das Feld an diesem Pfad wahr ist. */
  when?: string;
  /** Anzeige-Einheit ist das Vielfache des JSON-Werts (Millisekunden statt 100-ms-Einheiten). */
  scale?: number;
  unit?: string;
}

export interface SectionDef {
  id: string;
  title: string | null;
  intro?: string;
  warn?: string;
  /** Nur zeigen, wenn dieser Pfad in der Konfiguration vorhanden ist (nicht jede Firmware hat MQTT, Hue …). */
  showIf?: string;
  /** Nimmt mit dem folgenden kleinen Abschnitt eine Zeile im zweispaltigen Formular (settings-layout.ts). */
  layout?: SectionSize;
  fields: FieldDef[];
}

export interface JsonPageDef {
  /** Abschnitte, die die Seite als Ganzes speichert (lesen-ändern-schreiben). */
  sections: readonly string[];
  /** Pfade, die die Firmware kennen muss, sonst gilt die Seite als nicht unterstützt. */
  require: readonly string[];
  defs: SectionDef[];
}

const TIMEZONES: ReadonlyArray<readonly [number, string]> = [
  [0, key('GMT (UTC)')], [1, key('GMT/BST')], [2, key('CET/CEST')], [3, key('EET/EEST')], [4, key('US-EST/EDT')], [5, key('US-CST/CDT')],
  [6, key('US-MST/MDT')], [7, key('US-AZ')], [8, key('US-PST/PDT')], [9, key('CST (AWST, PHST)')], [10, key('JST (KST)')], [11, key('AEST/AEDT')],
  [12, key('NZST/NZDT')], [13, key('Nordkorea')], [14, key('IST (Indien)')], [15, key('CA-Saskatchewan')], [16, key('ACST')], [17, key('ACST/ACDT')],
  [18, key('HST (Hawaii)')], [19, key('NOVT (Nowosibirsk)')], [20, key('AKST/AKDT (Anchorage)')], [21, key('MX-CST')], [22, key('PKT (Pakistan)')],
  [23, key('BRT (Brasília)')], [24, key('AWST (Perth)')],
];

const DMX_MODES: ReadonlyArray<readonly [number, string]> = [
  [0, key('Deaktiviert')], [1, key('Einzelnes RGB')], [2, key('Einzelnes DRGB')], [3, key('Effekt')], [7, key('Effekt + Weiß')],
  [8, key('Effekt-Segment')], [9, key('Effekt-Segment + Weiß')], [4, key('Mehrere RGB')], [5, key('Dimmer + mehrere RGB')], [6, key('Mehrere RGBW')],
  [10, key('Preset')],
];

const BAUD: ReadonlyArray<readonly [number, string]> = [
  [1152, '115200'], [2304, '230400'], [4608, '460800'], [5000, '500000'], [5760, '576000'], [9216, '921600'], [10000, '1000000'], [15000, '1500000'],
];

export const JSON_PAGES: Record<JsonPage, JsonPageDef> = {
  'ui-settings': {
    sections: ['id'],
    require: ['id.name'],
    defs: [
      {
        id: 'device',
        title: null,
        intro: key('Die Oberfläche des Geräts selbst passt du in seinem Web-Interface an (Design, Farbwähler …).'),
        fields: [
          { path: 'id.name', label: key('Gerätename'), kind: 'text', maxLength: 32, required: true },
          { path: 'id.sui', label: key('Vereinfachte Oberfläche'), kind: 'check' },
        ],
      },
    ],
  },

  sync: {
    // `id.inv` (Alexa-Aufrufname) und `hw.btn.mqtt` (Tastendruck veröffentlichen) liegen außerhalb der übrigen Abschnitte
    sections: ['if.sync', 'if.nodes', 'if.live', 'if.va', 'if.mqtt', 'if.hue', 'hw.baud', 'id.inv', 'hw.btn.mqtt'],
    require: ['if.sync.port0'],
    defs: [
      {
        id: 'broadcast',
        layout: 'half',
        title: key('WLED-Broadcast'),
        fields: [
          { path: 'if.sync.port0', label: key('UDP-Port'), kind: 'number', min: 1, max: 65535, required: true },
          { path: 'if.sync.port1', label: key('Zweiter Port'), kind: 'number', min: 1, max: 65535, required: true },
        ],
      },
      {
        id: 'espnow',
        layout: 'half',
        title: key('ESP-NOW'),
        showIf: 'if.sync.espnow',
        fields: [{ path: 'if.sync.espnow', label: key('ESP-NOW-Synchronisation verwenden'), kind: 'check', hint: key('(im AP-Modus oder ohne WLAN)') }],
      },
      {
        id: 'groups',
        layout: 'half',
        title: key('Sync-Gruppen'),
        fields: [
          { path: 'if.sync.send.grp', label: key('Senden'), kind: 'bitmask' },
          { path: 'if.sync.recv.grp', label: key('Empfangen'), kind: 'bitmask' },
        ],
      },
      // neben den Sync-Gruppen (beides kurze Abschnitte): so paaren im zweispaltigen Formular die langen Abschnitte Empfangen/Senden miteinander
      {
        id: 'nodes',
        layout: 'half',
        title: key('Instanzliste'),
        fields: [
          { path: 'if.nodes.list', label: key('Instanzliste aktivieren'), kind: 'check' },
          { path: 'if.nodes.bcast', label: key('Diese Instanz auffindbar machen'), kind: 'check' },
        ],
      },
      {
        id: 'recv',
        layout: 'half',
        title: key('Empfangen'),
        fields: [
          { path: 'if.sync.recv.bri', label: key('Helligkeit'), kind: 'check' },
          { path: 'if.sync.recv.col', label: key('Farbe'), kind: 'check' },
          { path: 'if.sync.recv.fx', label: key('Effekte'), kind: 'check' },
          { path: 'if.sync.recv.pal', label: key('Palette'), kind: 'check' },
          { path: 'if.sync.recv.seg', label: key('Segment-Optionen'), kind: 'check' },
          { path: 'if.sync.recv.sb', label: key('Segmentgrenzen'), kind: 'check' },
        ],
      },
      {
        id: 'send',
        layout: 'half',
        title: key('Senden'),
        fields: [
          { path: 'if.sync.send.en', label: key('Synchronisation beim Start aktivieren'), kind: 'check' },
          { path: 'if.sync.send.dir', label: key('Bei direkter Änderung benachrichtigen'), kind: 'check' },
          { path: 'if.sync.send.btn', label: key('Bei Tastendruck oder IR benachrichtigen'), kind: 'check' },
          { path: 'if.sync.send.va', label: key('Alexa-Benachrichtigungen senden'), kind: 'check' },
          { path: 'if.sync.send.hue', label: key('Philips-Hue-Änderungen senden'), kind: 'check' },
          { path: 'if.sync.send.ret', label: key('UDP-Wiederholungen'), kind: 'number', min: 0, max: 30, required: true, hint: key('Neustart erforderlich, um die Änderungen zu übernehmen.') },
        ],
      },
      {
        id: 'live',
        title: key('Echtzeit'),
        fields: [
          { path: 'if.live.en', label: key('UDP-Echtzeitdaten empfangen'), kind: 'check' },
          { path: 'if.live.mso', label: key('Nur Hauptsegment verwenden'), kind: 'check' },
          { path: 'if.live.rlm', label: key('LED-Karten berücksichtigen'), kind: 'check' },
          { path: 'if.live.port', label: key('Port'), kind: 'number', min: 1, max: 65535, required: true },
          { path: 'if.live.mc', label: key('Multicast'), kind: 'check' },
          { path: 'if.live.dmx.uni', label: key('Start-Universum'), kind: 'number', min: 0, max: 63999, required: true, hint: key('Neustart erforderlich.') },
          { path: 'if.live.dmx.seqskip', label: key('Pakete außerhalb der Reihenfolge überspringen'), kind: 'check' },
          { path: 'if.live.dmx.addr', label: key('DMX-Startadresse'), kind: 'number', min: 1, max: 510, required: true },
          { path: 'if.live.dmx.dss', label: key('DMX-Segmentabstand'), kind: 'number', min: 0, max: 150, required: true },
          { path: 'if.live.dmx.e131prio', label: key('E1.31-Priorität'), kind: 'number', min: 0, max: 200, required: true },
          { path: 'if.live.dmx.mode', label: key('DMX-Modus'), kind: 'select', options: DMX_MODES },
          { path: 'if.live.dmx.inputRxPin', label: key('DMX-RX-Pin (RO)'), kind: 'number', min: -1, max: 99 },
          { path: 'if.live.dmx.inputTxPin', label: key('DMX-TX-Pin (DI)'), kind: 'number', min: -1, max: 99 },
          { path: 'if.live.dmx.inputEnablePin', label: key('DMX-Enable-Pin (RE+DE)'), kind: 'number', min: -1, max: 99 },
          { path: 'if.live.dmx.dmxInputPort', label: key('DMX-Port'), kind: 'number', min: 1, max: 2 },
          { path: 'if.live.timeout', label: key('Timeout'), kind: 'number', min: 100, max: 65000, step: 100, scale: 100, unit: 'ms', required: true },
          { path: 'if.live.maxbri', label: key('Maximale Helligkeit erzwingen'), kind: 'check' },
          { path: 'if.live.no-gc', label: key('Gammakorrektur für Echtzeit deaktivieren'), kind: 'check' },
          { path: 'if.live.offset', label: key('Echtzeit-LED-Versatz'), kind: 'number', min: -255, max: 255, required: true },
        ],
      },
      {
        id: 'alexa',
        layout: 'half',
        title: key('Alexa-Sprachassistent'),
        showIf: 'if.va',
        fields: [
          { path: 'if.va.alexa', label: key('Alexa-Gerät emulieren'), kind: 'check' },
          { path: 'id.inv', label: key('Alexa-Aufrufname'), kind: 'text', maxLength: 32 },
          { path: 'if.va.p', label: key('Zusätzlich Geräte für die ersten … Presets emulieren'), kind: 'number', min: 0, max: 9 },
        ],
      },
      {
        id: 'mqtt',
        title: key('MQTT'),
        showIf: 'if.mqtt',
        warn: key('Die MQTT-Zugangsdaten werden unverschlüsselt gesendet. Nutze das MQTT-Passwort für keinen anderen Dienst!'),
        intro: key('MQTT und Hue-Sync verbinden sich mit externen Hosts — das kann die Reaktionszeit von WLED beeinträchtigen. Nutze am besten nur einen der beiden Dienste gleichzeitig.'),
        fields: [
          { path: 'if.mqtt.en', label: key('MQTT aktivieren'), kind: 'check', hint: key('Neustart erforderlich, um die Änderungen zu übernehmen.') },
          { path: 'if.mqtt.broker', label: key('Broker'), kind: 'text', maxLength: 32 },
          { path: 'if.mqtt.port', label: key('Port'), kind: 'number', min: 1, max: 65535 },
          { path: 'if.mqtt.user', label: key('Benutzername'), kind: 'text', maxLength: 40 },
          { path: 'if.mqtt.psk', label: key('Passwort'), kind: 'password', maxLength: 64 },
          { path: 'if.mqtt.cid', label: key('Client-ID'), kind: 'text', maxLength: 40 },
          { path: 'if.mqtt.topics.device', label: key('Geräte-Topic'), kind: 'text', maxLength: 32 },
          { path: 'if.mqtt.topics.group', label: key('Gruppen-Topic'), kind: 'text', maxLength: 32 },
          { path: 'hw.btn.mqtt', label: key('Bei Tastendruck veröffentlichen'), kind: 'check' },
          { path: 'if.mqtt.rtn', label: key('Helligkeits- und Farbmeldungen behalten (retain)'), kind: 'check' },
        ],
      },
      {
        id: 'hue',
        title: key('Philips Hue'),
        showIf: 'if.hue',
        intro: key('Bridge-IP und Lichtnummer findest du im „Info“-Bereich der Hue-App.'),
        fields: [
          { path: 'if.hue.id', label: key('Hue-Licht abfragen'), kind: 'number', min: 1, max: 99 },
          { path: 'if.hue.iv', label: key('Abfrageintervall'), kind: 'number', min: 100, max: 65000, step: 100, scale: 100, unit: 'ms' },
          { path: 'if.hue.en', label: key('Abrufen aktivieren'), kind: 'check', hint: key('Drücke beim ersten Verbinden nach dem Speichern die Verbindungstaste an der Bridge.') },
          { path: 'if.hue.recv.on', label: key('Ein/Aus'), kind: 'check' },
          { path: 'if.hue.recv.bri', label: key('Helligkeit'), kind: 'check' },
          { path: 'if.hue.recv.col', label: key('Farbe'), kind: 'check' },
          { path: 'if.hue.ip', label: key('Hue-Bridge-IP'), kind: 'ip' },
        ],
      },
      {
        id: 'serial',
        layout: 'half',
        title: key('Seriell'),
        fields: [
          { path: 'hw.baud', label: key('Baudrate'), kind: 'select', options: BAUD, hint: key('Für Improv bei 115200 lassen. Manche Boards unterstützen keine hohen Raten.') },
        ],
      },
    ],
  },

  time: {
    sections: ['if.ntp', 'ol', 'timers', 'light.nl', 'if.va.macros', 'hw.btn.ins'],
    require: ['if.ntp.host', 'ol', 'timers'],
    defs: [
      {
        id: 'time',
        title: key('Zeit'),
        fields: [
          { path: 'if.ntp.en', label: key('Zeit von NTP-Server holen'), kind: 'check' },
          { path: 'if.ntp.host', label: key('NTP-Server'), kind: 'text', maxLength: 32, when: 'if.ntp.en' },
          { path: 'if.ntp.ampm', label: key('24-Stunden-Format'), kind: 'check', invert: true },
          { path: 'if.ntp.tz', label: key('Zeitzone'), kind: 'select', options: TIMEZONES },
          { path: 'if.ntp.offset', label: key('UTC-Offset'), kind: 'number', min: -65500, max: 65500, required: true, unit: 's', hint: key('(höchstens 18 Stunden)') },
          { path: 'if.ntp.lt', label: key('Breitengrad'), kind: 'latlon', min: 0, max: 66.6, step: 0.01 },
          { path: 'if.ntp.ln', label: key('Längengrad'), kind: 'latlon', min: 0, max: 180, step: 0.01 },
        ],
      },
      {
        id: 'clock',
        title: key('Uhr'),
        fields: [
          { path: 'ol.clock', label: key('Analoge Uhr einblenden'), kind: 'check' },
          { path: 'ol.min', label: key('Erste LED'), kind: 'number', min: 0, max: 1024, required: true, when: 'ol.clock' },
          { path: 'ol.max', label: key('Letzte LED'), kind: 'number', min: 0, max: 1024, required: true, when: 'ol.clock' },
          { path: 'ol.o12pix', label: key('12-h-LED'), kind: 'number', min: 0, max: 1024, required: true, when: 'ol.clock' },
          { path: 'ol.o5m', label: key('5-Minuten-Markierungen zeigen'), kind: 'check', when: 'ol.clock' },
          { path: 'ol.osec', label: key('Sekunden (als Spur)'), kind: 'check', when: 'ol.clock' },
          { path: 'ol.osb', label: key('Uhr nur zeigen, wenn alle LEDs einfarbig schwarz'), kind: 'check', when: 'ol.clock' },
        ],
      },
      {
        id: 'countdown',
        layout: 'half',
        title: key('Countdown'),
        fields: [{ path: 'ol.cntdwn', label: key('Countdown-Modus'), kind: 'check' }],
      },
      {
        id: 'macros',
        layout: 'half',
        title: key('Makro-Presets'),
        intro: key('Presets können als Makros für JSON- und HTTP-API-Befehle dienen. Trage unten die Preset-ID ein; 0 steht für die Standardaktion statt eines Presets.'),
        fields: [
          { path: 'timers.cntdwn.macro', label: key('Preset bei Countdown-Ende'), kind: 'number', min: 0, max: 250, required: true },
          { path: 'light.nl.macro', label: key('Preset nach Ablauf des Zeitlichts'), kind: 'number', min: 0, max: 250, required: true },
          // die Alexa-Presets stehen im Array if.va.macros und haben deshalb ein eigenes Formular (TimePage.tsx)
        ],
      },
    ],
  },

  sec: {
    sections: ['ota'],
    require: ['ota.lock'],
    defs: [
      {
        id: 'ota',
        layout: 'half',
        title: key('OTA-Sperre'),
        intro: key('Bei aktiver OTA-Sperre lassen sich die Einstellungen auf dieser Seite nur mit der Passphrase ändern.'),
        warn: key('Deaktiviere OTA, wenn du es nicht brauchst — sonst kann ein Angreifer die Gerätesoftware neu flashen. Ändere das Passwort, wenn OTA aktiviert ist.'),
        fields: [
          { path: 'ota.lock', label: key('Drahtlose (OTA) Software-Updates sperren'), kind: 'check' },
          { path: 'ota.psk', label: key('OTA-Passphrase'), kind: 'password', maxLength: 32, hint: key('Zum Aktivieren von OTA musst du aus Sicherheitsgründen das richtige Passwort eingeben. Leer lassen, um das gespeicherte nicht zu ändern.') },
          { path: 'ota.lock-wifi', label: key('Zugriff auf WLAN-Einstellungen bei Sperrung verweigern'), kind: 'check' },
        ],
      },
      {
        id: 'update',
        layout: 'half',
        title: key('Software-Update'),
        fields: [
          { path: 'ota.aota', label: key('ArduinoOTA aktivieren'), kind: 'check' },
          {
            path: 'ota.same-subnet',
            label: key('Update nur aus demselben Netz/WLAN zulassen'),
            kind: 'check',
            hint: key('Bei mehreren VLANs (IoT- oder Gastnetz) entweder PIN setzen oder diese Option deaktivieren — das Gerät ist dann aber weniger sicher.'),
          },
        ],
      },
    ],
  },

  // Usermods: keine Tabelle — das Formular entsteht frei aus dem JSON (UsermodPage.tsx)
  um: { sections: ['um'], require: ['um'], defs: [] },
};

/** Alle Abschnitte aller JSON-Seiten: nach dem Speichern bleibt der Eingabestand der übrigen erhalten. */
export const ALL_JSON_SECTIONS: readonly string[] = [...new Set(Object.values(JSON_PAGES).flatMap((p) => [...p.sections]))];

/**
 * Abschnitte anderer JSON-Seiten, die innerhalb eines Abschnitts dieser Seite liegen („if.va“ enthält
 * „if.va.macros“, „id“ enthält „id.inv“). Sie gehören der anderen Seite: Diese Seite schickt sie mit dem
 * Gerätestand und zählt sie nicht zu ihren Änderungen.
 */
export function foreignSections(page: JsonPage): string[] {
  const own = JSON_PAGES[page].sections;
  return ALL_JSON_SECTIONS.filter((s) => !own.includes(s) && own.some((o) => s.startsWith(`${o}.`)));
}

/** Felddefinition an einem JSON-Pfad (für Fehlermeldungen und Abgleich). */
export function findField(page: JsonPage, path: string): FieldDef | undefined {
  for (const s of JSON_PAGES[page].defs) for (const f of s.fields) if (f.path === path) return f;
  return undefined;
}

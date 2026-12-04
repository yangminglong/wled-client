import { describe, expect, it } from 'vitest';
import { EN } from './i18n-en';
import { ZH } from './i18n-zh';
import { getPath, type Cfg } from './settings-cfg';
import { ALL_JSON_SECTIONS, foreignSections, JSON_PAGES, type FieldDef, type JsonPage } from './settings-fields';

/**
 * /json/cfg eines echten Geräts (ESP32-C3, WLED 17.x, ein LED-Ausgang, drei Tasten, AudioReactive),
 * anonymisiert. Sie zeigt, welche Werte die Firmware wirklich meldet — und in welchem Typ.
 */
const SAMPLE = {
    "rev": [ 1, 0 ],
    "vid": 2607201,
    "id": {
      "mdns": "wled-aabbcc",
      "name": "WLED",
      "inv": "Light",
      "sui": false
    },
    "nw": {
      "espnow": false,
      "linked_remote": [],
      "ins": [
        {
          "ssid": "Netzwerk",
          "pskl": 13,
          "bssid": "",
          "ip": [ 0, 0, 0, 0 ],
          "gw": [ 0, 0, 0, 0 ],
          "sn": [ 255, 255, 255, 0 ]
        }
      ],
      "dns": [ 8, 8, 8, 8 ]
    },
    "ap": {
      "ssid": "WLED-AP",
      "pskl": 8,
      "chan": 6,
      "hide": 0,
      "behav": 0,
      "ip": [ 4, 3, 2, 1 ]
    },
    "wifi": {
      "sleep": false,
      "phy": false,
      "txpwr": 78
    },
    "hw": {
      "led": {
        "total": 30,
        "maxpwr": 850,
        "cct": false,
        "cr": false,
        "ic": false,
        "cb": 0,
        "fps": 42,
        "rgbwm": 255,
        "ins": [
          {
            "start": 0,
            "len": 30,
            "pin": [ 2 ],
            "order": 0,
            "rev": false,
            "skip": 0,
            "type": 22,
            "ref": false,
            "rgbwm": 0,
            "freq": 0,
            "maxpwr": 0,
            "ledma": 55,
            "drv": 0,
            "text": "",
            "bsf": 100
          }
        ]
      },
      "com": [],
      "btn": {
        "max": 32,
        "pull": true,
        "ins": [
          {
            "type": 2,
            "pin": [ 0 ],
            "macros": [ 0, 0, 0 ]
          },
          {
            "type": 2,
            "pin": [ 3 ],
            "macros": [ 0, 0, 0 ]
          },
          {
            "type": 2,
            "pin": [ 4 ],
            "macros": [ 0, 0, 0 ]
          }
        ],
        "tt": 32,
        "mqtt": false
      },
      "ir": {
        "pin": -1,
        "type": 0,
        "sel": true
      },
      "relay": {
        "pin": -1,
        "rev": false,
        "odrain": false,
        "del": 50
      },
      "baud": 1152,
      "if": {
        "i2c-pin": [ -1, -1 ],
        "spi-pin": [ -1, -1, -1 ]
      }
    },
    "light": {
      "scale-bri": 100,
      "pal-mode": 0,
      "aseg": false,
      "gc": {
        "bri": 1,
        "col": 2.2,
        "val": 2.2
      },
      "tr": {
        "dur": 7,
        "rpc": 5,
        "hrp": true
      },
      "nl": {
        "mode": 1,
        "dur": 60,
        "tbri": 0,
        "macro": 0
      }
    },
    "def": {
      "ps": 0,
      "on": true,
      "bri": 128
    },
    "if": {
      "sync": {
        "port0": 21324,
        "port1": 65506,
        "espnow": false,
        "recv": {
          "bri": true,
          "col": true,
          "fx": true,
          "pal": true,
          "grp": 1,
          "seg": false,
          "sb": false
        },
        "send": {
          "en": false,
          "dir": true,
          "btn": true,
          "va": false,
          "hue": false,
          "grp": 1,
          "ret": 0
        }
      },
      "nodes": {
        "list": true,
        "bcast": true
      },
      "live": {
        "en": true,
        "mso": false,
        "rlm": true,
        "port": 5568,
        "mc": false,
        "dmx": {
          "uni": 1,
          "seqskip": false,
          "e131prio": 0,
          "addr": 1,
          "dss": 0,
          "mode": 4,
          "inputRxPin": -1,
          "inputTxPin": -1,
          "inputEnablePin": -1,
          "dmxInputPort": 1
        },
        "timeout": 25,
        "maxbri": false,
        "no-gc": true,
        "offset": 0
      },
      "va": {
        "alexa": false,
        "macros": [ 0, 0 ],
        "p": 0
      },
      "mqtt": {
        "en": false,
        "broker": "",
        "port": 1883,
        "user": "",
        "pskl": 0,
        "cid": "WLED-aabbcc",
        "rtn": false,
        "topics": {
          "device": "wled/aabbcc",
          "group": "wled/all"
        }
      },
      "hue": {
        "en": false,
        "id": 1,
        "iv": 25,
        "recv": {
          "on": true,
          "bri": true,
          "col": true
        },
        "ip": [ 0, 0, 0, 0 ]
      },
      "ntp": {
        "en": false,
        "host": "0.wled.pool.ntp.org",
        "tz": 0,
        "offset": 0,
        "ampm": false,
        "ln": 0,
        "lt": 0
      }
    },
    "ol": {
      "clock": 0,
      "cntdwn": false,
      "min": 0,
      "max": 29,
      "o12pix": 0,
      "o5m": false,
      "osec": false,
      "osb": false
    },
    "timers": {
      "cntdwn": {
        "goal": [ 20, 1, 1, 0, 0, 0 ],
        "macro": 0
      },
      "ins": []
    },
    "ota": {
      "lock": false,
      "lock-wifi": false,
      "pskl": 7,
      "aota": false,
      "same-subnet": true
    },
    "um": {
      "AudioReactive": {
        "enabled": false,
        "add-palettes": true,
        "analogmic": {
          "pin": -1
        },
        "digitalmic": {
          "type": 1,
          "pin": [ 5, 6, 7, 8 ]
        },
        "config": {
          "squelch": 10,
          "gain": 60,
          "AGC": 0
        },
        "frequency": {
          "scale": 3
        },
        "dynamics": {
          "limiter": true,
          "rise": 80,
          "fall": 1400
        },
        "sync": {
          "port": 11988,
          "mode": 0
        }
      }
    }
  } as Cfg;

const vars = (s: string): string => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const pages = Object.keys(JSON_PAGES) as JsonPage[];
const fieldsOf = (page: JsonPage): FieldDef[] => JSON_PAGES[page].defs.flatMap((s) => s.fields);
const translated = (key: string): void => {
  expect(EN[key], `englisch: ${key}`).toBeDefined();
  expect(ZH[key], `chinesisch: ${key}`).toBeDefined();
  expect(vars(key)).toBe(vars(ZH[key] ?? ''));
  expect(vars(key)).toBe(vars(EN[key] ?? ''));
};

describe('Feldtabelle: Aufbau', () => {
  it('jede Seite speichert mindestens einen Abschnitt und verlangt Pfade zur Selbstprüfung', () => {
    for (const page of pages) {
      expect(JSON_PAGES[page].sections.length).toBeGreaterThan(0);
      expect(JSON_PAGES[page].require.length).toBeGreaterThan(0);
      for (const p of JSON_PAGES[page].require) expect(JSON_PAGES[page].sections.some((s) => p === s || p.startsWith(s + '.'))).toBe(true);
    }
  });

  it('kein Pfad kommt doppelt vor, jeder gehört zu einem Abschnitt der Seite', () => {
    for (const page of pages) {
      const seen = new Set<string>();
      for (const f of fieldsOf(page)) {
        expect(seen.has(f.path), `doppelt: ${f.path}`).toBe(false);
        seen.add(f.path);
        expect(JSON_PAGES[page].sections.some((s) => f.path === s || f.path.startsWith(s + '.')), `außerhalb der Abschnitte: ${f.path}`).toBe(true);
        expect(f.path).toMatch(/^[a-z][\w.-]*(\.[\w-]+)+$/);
      }
    }
  });

  it('alle Texte sind übersetzt: Beschriftung, Erklärung, Optionen, Abschnitte', () => {
    for (const page of pages) {
      for (const s of JSON_PAGES[page].defs) {
        for (const key of [s.title, s.intro, s.warn]) if (key) translated(key);
        for (const f of s.fields) {
          translated(f.label);
          if (f.hint) translated(f.hint);
          // Baudraten stehen in jeder Sprache gleich da
          for (const [, name] of f.options ?? []) if (!/^[0-9]+$/.test(name)) translated(name);
        }
      }
    }
  });

  it('Zahlenbereiche sind sinnvoll, Auswahlen eindeutig, Umschalter nur bei Kontrollkästchen', () => {
    for (const page of pages) {
      for (const f of fieldsOf(page)) {
        if (f.kind === 'number') {
          if (f.min !== undefined && f.max !== undefined) expect(f.min, f.path).toBeLessThanOrEqual(f.max);
          expect(f.scale === undefined || (Number.isInteger(f.scale) && f.scale > 0), f.path).toBe(true);
        }
        if (f.kind === 'select') {
          const values = (f.options ?? []).map(([v]) => v);
          expect(values.length, f.path).toBeGreaterThan(0);
          expect(new Set(values).size, f.path).toBe(values.length);
        }
        if (f.invert) expect(f.kind, f.path).toBe('check');
        if (f.required) expect(['number', 'text', 'select'].includes(f.kind), f.path).toBe(true);
      }
    }
  });
});

describe('Feldtabelle gegen die Konfiguration eines echten Geräts', () => {
  it('die Pfade zur Selbstprüfung kennt die Firmware', () => {
    for (const page of pages) for (const p of JSON_PAGES[page].require) expect(getPath(SAMPLE, p), `${page}: ${p}`).not.toBeUndefined();
  });

  it('kein Pfad führt durch ein Array — dort käme getPath nicht an und setPath würde es ersetzen', () => {
    for (const page of pages) {
      for (const f of fieldsOf(page)) {
        const parts = f.path.split('.');
        for (let i = 1; i < parts.length; i++) expect(Array.isArray(getPath(SAMPLE, parts.slice(0, i).join('.'))), `${f.path} (bis ${parts.slice(0, i).join('.')})`).toBe(false);
      }
    }
  });

  it('meldet die Firmware einen Wert, passt sein Typ zur Feldart und liegt er in den Grenzen', () => {
    for (const page of pages) {
      for (const f of fieldsOf(page)) {
        const v = getPath(SAMPLE, f.path);
        if (v === undefined) continue; // optionale Felder (Passwörter, DMX-Pins je nach Build) darf die Firmware weglassen
        const where = `${f.path} = ${JSON.stringify(v)}`;
        switch (f.kind) {
          case 'number':
          case 'bitmask':
          case 'latlon':
          case 'select':
            expect(typeof v, where).toBe('number');
            break;
          case 'check':
            // die Firmware meldet manche Schalter als 0/1 statt false/true (overlayClock)
            expect(typeof v === 'boolean' || v === 0 || v === 1, where).toBe(true);
            break;
          case 'ip':
            expect(Array.isArray(v) && v.length === 4, where).toBe(true);
            break;
          default:
            expect(typeof v, where).toBe('string');
        }
        if (typeof v === 'number' && f.kind !== 'select') {
          const scale = f.scale ?? 1;
          if (f.min !== undefined) expect(v, where).toBeGreaterThanOrEqual(f.min / scale - 1e-9);
          if (f.max !== undefined) expect(v, where).toBeLessThanOrEqual(f.max / scale + 1e-9);
        }
        if (f.kind === 'select' && typeof v === 'number') expect((f.options ?? []).some(([o]) => o === v), where).toBe(true);
      }
    }
  });

  it('Bedingungsfelder verweisen auf vorhandene Schalter', () => {
    for (const page of pages) {
      for (const f of fieldsOf(page)) if (f.when) expect([true, false, 0, 1], f.path).toContain(getPath(SAMPLE, f.when));
    }
  });

  it('Passwörter hat drei Stellen: OTA, MQTT und das WLAN — nur als Länge (pskl)', () => {
    for (const page of pages) for (const f of fieldsOf(page)) if (f.kind === 'password') expect(getPath(SAMPLE, f.path.replace(/\.psk$/, '.pskl')), f.path).toBeTypeOf('number');
  });

  it('die Einheiten der Firmware in Anzeige-Einheiten: Timeout 25 → 2500 ms', () => {
    const f = fieldsOf('sync').find((x) => x.path === 'if.live.timeout')!;
    expect((getPath(SAMPLE, f.path) as number) * f.scale!).toBe(2500);
  });

  it('Sync und Time teilen sich keine übergeordneten if.va-Abschnitte', () => {
    expect(JSON_PAGES.sync.sections).toContain('if.va');
    expect(JSON_PAGES.time.sections).toContain('if.va.macros');
    expect(JSON_PAGES.time.sections).not.toContain('if.va');
  });
});
describe('foreignSections', () => {
  it('findet Abschnitte anderer Seiten, die innerhalb der Abschnitte dieser Seite liegen', () => {
    expect(foreignSections('sync')).toEqual(['if.va.macros']);
    expect(foreignSections('ui-settings')).toEqual(['id.inv']);
    expect(foreignSections('time')).toEqual([]);
    expect(foreignSections('sec')).toEqual([]);
    expect(foreignSections('um')).toEqual([]);
  });

  it('jeder Abschnitt kommt in der Gesamtliste genau einmal vor', () => {
    expect(new Set(ALL_JSON_SECTIONS).size).toBe(ALL_JSON_SECTIONS.length);
    for (const def of Object.values(JSON_PAGES)) for (const s of def.sections) expect(ALL_JSON_SECTIONS).toContain(s);
  });
});

import { describe, expect, it } from 'vitest';
import { classifyMessage, chrId, isMac12, listShadowOf, needsResync, normalizeMac, parseAlert, parseShadowName, pendingOps, recordOp, SHADOW_LISTS, SHADOW_PATHS, shadowDiff, shadowEditDiff, type ShadowField, type ShadowOp, type ShadowResult, type ShadowSnapshot } from './settings-shadow';

describe('parseShadowName', () => {
  it('zerlegt Feldnamen in Grundname und Zeilenindex', () => {
    expect(parseShadowName('leds', 'LC0')).toEqual({ base: 'LC', index: '0' });
    expect(parseShadowName('leds', 'LTB')).toEqual({ base: 'LT', index: 'B' });
    expect(parseShadowName('leds', 'LAselA')).toEqual({ base: 'LAsel', index: 'A' });
  });

  it('bevorzugt den längeren Grundnamen: LA0 ist Strom pro LED, nicht L + A0', () => {
    expect(parseShadowName('leds', 'LA0')).toEqual({ base: 'LA', index: '0' });
    expect(parseShadowName('leds', 'L00')).toEqual({ base: 'L0', index: '0' });
    expect(parseShadowName('leds', 'L1A')).toEqual({ base: 'L1', index: 'A' });
    expect(parseShadowName('leds', 'L4')).toEqual({ base: 'L4' });
  });

  it('kennt Namen, die selbst ein Grundname sind', () => {
    // RLD = Relais-Verzögerung — nicht „RL“ (Relais-GPIO) mit Index „D“
    expect(parseShadowName('leds', 'RLD')).toEqual({ base: 'RLD' });
    expect(parseShadowName('leds', 'RL')).toEqual({ base: 'RL' });
    expect(parseShadowName('leds', 'MA')).toEqual({ base: 'MA' });
    expect(parseShadowName('leds', 'MA3')).toEqual({ base: 'MA', index: '3' });
    expect(parseShadowName('leds', 'CO')).toEqual({ base: 'CO' });
    expect(parseShadowName('leds', 'IP')).toEqual({ base: 'IP' });
  });

  it('zerlegt Kanal und Bus der Farbumkehr-Tabelle (CBc05: Kanal 0, Bus 5)', () => {
    expect(parseShadowName('leds', 'CBc05')).toEqual({ base: 'CBc', sub: '0', index: '5' });
    expect(parseShadowName('leds', 'CBi3B')).toEqual({ base: 'CBi', sub: '3', index: 'B' });
    expect(parseShadowName('leds', 'CBt0h2')).toEqual({ base: 'CBt0h', index: '2' });
    expect(parseShadowName('leds', 'CBt1l0')).toEqual({ base: 'CBt1l', index: '0' });
    expect(parseShadowName('leds', 'CBch1')).toEqual({ base: 'CBch', index: '1' });
  });

  it('zerlegt Oktett-Felder der WLAN-Seite (IP03: Netzwerk 0, Oktett 3)', () => {
    expect(parseShadowName('wifi', 'IP03')).toEqual({ base: 'IP', index: '0', sub: '3' });
    expect(parseShadowName('wifi', 'GW12')).toEqual({ base: 'GW', index: '1', sub: '2' });
    expect(parseShadowName('wifi', 'SNB4')).toEqual({ base: 'SN', index: 'B', sub: '4' });
    expect(parseShadowName('wifi', 'CSB')).toEqual({ base: 'CS', index: 'B' });
    expect(parseShadowName('wifi', 'D2')).toEqual({ base: 'D2' });
    expect(parseShadowName('wifi', 'ETH')).toEqual({ base: 'ETH' });
    expect(parseShadowName('wifi', 'AP')).toEqual({ base: 'AP' });
  });

  it('zerlegt Panels der 2D-Seite (P12W: Panel 12, Breite)', () => {
    expect(parseShadowName('2D', 'P12W')).toEqual({ base: 'P', index: '12', sub: 'W' });
    expect(parseShadowName('2D', 'P0S')).toEqual({ base: 'P', index: '0', sub: 'S' });
    expect(parseShadowName('2D', 'SOMP')).toEqual({ base: 'SOMP' });
    expect(parseShadowName('2D', 'MPC')).toEqual({ base: 'MPC' });
  });

  it('lässt unbekannte Namen unzerlegt', () => {
    expect(parseShadowName('leds', 'ZZ9')).toEqual({ base: 'ZZ9' });
    expect(parseShadowName('wifi', 'XX')).toEqual({ base: 'XX' });
  });
});

describe('chrId und listShadowOf', () => {
  it('nummeriert Zeilen mit Ziffern, dann Buchstaben (wie die Geräteseite)', () => {
    expect([0, 1, 9, 10, 11, 35].map(chrId)).toEqual(['0', '1', '9', 'A', 'B', 'Z']);
  });

  it('ordnet Felder ihrer Liste zu', () => {
    expect(listShadowOf('LC0')).toBe('bus');
    expect(listShadowOf('LAsel1')).toBe('bus');
    expect(listShadowOf('CBc05')).toBe('bus');
    expect(listShadowOf('XSC')).toBe('com');
    expect(listShadowOf('BT0')).toBe('btn');
    expect(listShadowOf('BEA')).toBe('btn');
    expect(listShadowOf('CS0')).toBe('net');
    expect(listShadowOf('PW1')).toBe('net');
    expect(listShadowOf('IP03')).toBe('net');
    expect(listShadowOf('RM3')).toBe('remote');
    expect(listShadowOf('P12W')).toBe('panel');
    expect(listShadowOf('MA')).toBeNull();
    expect(listShadowOf('BF')).toBeNull();
    expect(listShadowOf('RLD')).toBeNull();
    expect(listShadowOf('CS')).toBeNull();
  });

  it('führt jede Liste zu einer Seite mit Container und Pfad', () => {
    for (const [list, { page, container }] of Object.entries(SHADOW_LISTS)) {
      expect(SHADOW_PATHS[page]).toMatch(/^\/settings\//);
      expect(container).toMatch(/^[#.]/);
      expect(page === 'leds' ? ['bus', 'com', 'btn'] : page === 'wifi' ? ['net', 'remote'] : ['panel']).toContain(list);
    }
  });
});

describe('parseAlert', () => {
  it('übersetzt die Pin-Meldungen der LED-Seite', () => {
    expect(parseAlert("Sorry, pins [2,3] can't be used.")).toEqual({ key: 'Diese Pins können nicht verwendet werden: {pins} (reserviert oder von einem anderen Modul belegt).', vars: { pins: '2, 3' } });
    expect(parseAlert('Sorry, pins [5] are input only.')).toEqual({ key: 'Diese Pins sind nur Eingänge: {pins}.', vars: { pins: '5' } });
    expect(parseAlert('Pin conflict between Data1/Button!')).toEqual({ key: 'Pin-Konflikt zwischen {a} und {b}.', vars: { a: 'Data1', b: 'Button' } });
  });

  it('erkennt feste Meldungen, auch mit angehängter Erläuterung', () => {
    expect(parseAlert('Too many LEDs! Can\'t handle that!').key).toBe('Zu viele LEDs! Das Gerät kann sie nicht verarbeiten.');
    expect(parseAlert('Too many LEDs! Can\'t handle that!\nConsider raising maximum power.').key).toBe(
      'Zu viele LEDs! Das Gerät kann sie nicht verarbeiten.',
    );
    expect(parseAlert('Memory usage is high').vars).toEqual({});
    expect(parseAlert('HUB75 changes require a reboot').key).toBe('HUB75-Änderungen werden erst nach einem Neustart wirksam.');
  });

  it('erkennt HUB75- und PIN-Meldungen', () => {
    expect(parseAlert('HUB75 error: panels').key).toBe('HUB75-Fehler: Anzahl der Panels passt nicht zu Zeilen × Spalten.');
    expect(parseAlert('HUB75 error: height').key).toBe('HUB75-Fehler: Ab einer Höhe von 64 ist nur ein einzelnes Panel erlaubt.');
    expect(parseAlert('PIN incorrect.').key).toBe('PIN falsch');
  });

  it('meldet unbekannte und kaputte Texte ohne Schlüssel', () => {
    expect(parseAlert('Something new in a future firmware')).toEqual({ key: '', vars: {} });
    // keine gültige Pin-Liste: lieber Originaltext zeigen
    expect(parseAlert("Sorry, pins [2, can't be used.").key).toBe('');
  });
});

describe('classifyMessage', () => {
  it('erkennt gespeicherte Seiten und ihre Nebenwirkung', () => {
    expect(classifyMessage(200, 'LED settings saved.', '')).toEqual({ ok: true });
    expect(classifyMessage(200, 'LED settings saved.', 'Rebooting now...')).toEqual({ ok: true, effect: 'reboot' });
    expect(classifyMessage(200, 'WiFi settings saved.', 'Reconnecting...')).toEqual({ ok: true, effect: 'reconnect' });
    expect(classifyMessage(200, '2D settings saved.', '')).toEqual({ ok: true });
    expect(classifyMessage(200, 'PIN accepted', '')).toEqual({ ok: true });
  });

  it('unterscheidet PIN-, OTA- und Netz-Ablehnung', () => {
    expect(classifyMessage(200, 'PIN rejected', '')).toEqual({ ok: false, failure: 'locked' });
    expect(classifyMessage(401, 'Access Denied', 'PIN code required')).toEqual({ ok: false, failure: 'locked' });
    expect(classifyMessage(401, 'Error', 'Password incorrect')).toEqual({ ok: false, failure: 'ota-password' });
    expect(classifyMessage(403, 'Access Denied', 'Please unlock OTA first')).toEqual({ ok: false, failure: 'ota-locked' });
    expect(classifyMessage(403, 'Access Denied', 'Redirecting in 5 seconds')).toEqual({ ok: false, failure: 'denied' });
    expect(classifyMessage(403, 'Error', 'Something else')).toEqual({ ok: false, failure: 'denied' });
  });

  it('unterscheidet die drei Antworten mit Status 401 auf einen PIN-Versuch nach ihrer Überschrift', () => {
    // falsche PIN; danach lehnt das Gerät auch die richtige für PIN_RETRY_COOLDOWN ab
    expect(classifyMessage(401, 'PIN rejected', 'Redirecting...')).toEqual({ ok: false, failure: 'locked' });
    // Versuch innerhalb der Sperrzeit
    expect(classifyMessage(401, 'Access Denied', 'Please unlock OTA in security settings!')).toEqual({ ok: false, failure: 'ota-locked' });
    // nicht aus dem lokalen Netz des Geräts
    expect(classifyMessage(401, 'Access Denied', 'Redirecting...')).toEqual({ ok: false, failure: 'denied' });
    // ohne lesbare Antwortseite gilt 401 als gesperrt
    expect(classifyMessage(401, '', '')).toEqual({ ok: false, failure: 'locked' });
  });

  it('ordnet unbekannte Antworten als unbekannt ein, statt Erfolg zu melden', () => {
    expect(classifyMessage(200, 'Welcome', '')).toEqual({ ok: false, failure: 'unknown' });
    expect(classifyMessage(500, 'Internal Server Error', '')).toEqual({ ok: false, failure: 'unknown' });
  });
});

describe('needsResync, MAC-Prüfung', () => {
  const result = (r: Partial<ShadowResult>): ShadowResult => ({ ok: true, alerts: [], ...r });

  it('nach abgelehnten Werten kann die Seite Felder verändert haben', () => {
    expect(needsResync(result({ ok: false, failure: 'alerts', alerts: ['Sorry, pins [2] can\'t be used.'] }))).toBe(true);
    expect(needsResync(result({ ok: false, failure: 'invalid', invalid: [{ name: 'LC0', msg: '' }] }))).toBe(true);
    expect(needsResync(result({ ok: false, failure: 'denied' }))).toBe(false);
    expect(needsResync(result({ ok: false, failure: 'timeout' }))).toBe(false);
    expect(needsResync(result({}))).toBe(false);
  });

  it('prüft ESP-NOW-Adressen wie die WLAN-Seite: zwölf Hex-Ziffern', () => {
    expect(isMac12('001122334455')).toBe(true);
    expect(isMac12('00:11:22:33:44:55')).toBe(false);
    expect(isMac12('00112233445')).toBe(false);
    expect(isMac12('00112233445G')).toBe(false);
    expect(normalizeMac('00-11-22 33:44:55')).toBe('001122334455');
    expect(normalizeMac('00:11:22-33:44:55 ff ee')).toBe('001122334455'); // mehr als zwölf Ziffern: abschneiden
    expect(normalizeMac('aabbccddeeff0011')).toBe('AABBCCDDEEFF');
  });
});

describe('shadowDiff', () => {
  const field = (v: string): ShadowField => ({ v, tag: 'input', type: 'text', vis: true, dis: false, req: false });
  const snap = (fields: Record<string, ShadowField>, order: string[]): ShadowSnapshot => ({ page: 'leds', fields, order, rows: {}, meta: {} });

  it('übernimmt Änderungen in neu hinzugefügten Zeilen', () => {
    const base = snap({ LC0: field('30') }, ['LC0']);
    const view = snap({ LC0: field('30'), LC1: field('30') }, ['LC0', 'LC1']);
    expect(shadowDiff(base, view, { LC1: '60' })).toEqual({ LC1: '60' });
  });

  it('sendet unveränderte Defaultwerte neuer Zeilen nicht', () => {
    const base = snap({ LC0: field('30') }, ['LC0']);
    const view = snap({ LC0: field('30'), LC1: field('30') }, ['LC0', 'LC1']);
    expect(shadowDiff(base, view, {})).toEqual({});
  });

  it('vergleicht bestehende Felder weiterhin mit dem Grundsnapshot', () => {
    const base = snap({ LC0: field('30') }, ['LC0']);
    const view = snap({ LC0: field('30') }, ['LC0']);
    expect(shadowDiff(base, view, { LC0: '60' })).toEqual({ LC0: '60' });
  });

  it('sendet beim Rückgängigmachen zum Grundwert auch den aktuellen Seitenstand zurück', () => {
    const base = snap({ ABL: field('1'), RM: field('1') }, ['ABL', 'RM']);
    const view = snap({ ABL: field('0'), RM: field('0') }, ['ABL', 'RM']);
    expect(shadowDiff(base, view, { ABL: '1', RM: '1' })).toEqual({});
    expect(shadowEditDiff(view, { ABL: '1', RM: '1' })).toEqual({ ABL: '1', RM: '1' });
  });

  it('replayed vorhandene Änderungen gegen den frischen Snapshot nach strukturellem Neuladen', () => {
    const base = snap({ ABL: field('1') }, ['ABL']);
    expect(shadowEditDiff(base, { ABL: '0' }, true)).toEqual({ ABL: '0' });
  });

  it('behält Eingaben in neuen Zeilen beim strukturellen Neuladen', () => {
    const base = snap({ LC0: field('30') }, ['LC0']);
    expect(shadowEditDiff(base, { LC1: '60' }, true)).toEqual({ LC1: '60' });
  });
});

describe('pendingOps', () => {
  const add: ShadowOp = { op: 'rows', list: 'bus', delta: 1 };
  const remove: ShadowOp = { op: 'rows', list: 'bus', delta: -1 };

  it('führt nur den Teil aus, den die Seite noch nicht hat', () => {
    expect(pendingOps([], [add])).toEqual([add]);
    expect(pendingOps([add], [add])).toEqual([]);
    expect(pendingOps([add], [add, remove, add])).toEqual([remove, add]);
  });

  it('verlangt ein Neuladen, wenn die Seite eine andere oder längere Historie hat', () => {
    expect(pendingOps([remove], [add])).toBeNull();
    expect(pendingOps([add, add], [add])).toBeNull();
    expect(pendingOps([add], [])).toBeNull();
  });

  it('unterscheidet Struktureingriffe danach, was die Seite bei ihnen liest', () => {
    const two: ShadowOp = { op: 'rows', list: 'panel', delta: 1, count: 3, inputs: { PW: '8' } };
    const three: ShadowOp = { op: 'rows', list: 'panel', delta: 1, count: 4, inputs: { PW: '16' } };
    expect(pendingOps([two], [two, three])).toEqual([three]);
    expect(pendingOps([two], [three])).toBeNull();
  });
});

describe('recordOp', () => {
  const device: Record<string, string> = { MPC: '2', PW: '8', PH: '8', MPH: '1', MPV: '1', PB: '0', PR: '0', PV: '0', PS: '0' };
  const value = (name: string): string => device[name] ?? '';

  it('hält für die 2D-Seite fest, was der Generator und das Anlegen eines Panels aus dem Formular lesen', () => {
    expect(recordOp('2D', { op: 'generate' }, value)).toEqual({ op: 'generate', inputs: device });
    expect(recordOp('2D', { op: 'rows', list: 'panel', delta: 1 }, value)).toEqual({ op: 'rows', list: 'panel', delta: 1, count: 3, inputs: device });
    expect(recordOp('2D', { op: 'rows', list: 'panel', delta: -1 }, value)).toEqual({ op: 'rows', list: 'panel', delta: -1, count: 1, inputs: device });
  });

  it('lässt Eingriffe anderer Seiten unverändert', () => {
    const bus: ShadowOp = { op: 'rows', list: 'bus', delta: 1 };
    expect(recordOp('leds', bus, value)).toBe(bus);
    const advanced: ShadowOp = { op: 'advanced', on: true };
    expect(recordOp('leds', advanced, value)).toBe(advanced);
  });
});

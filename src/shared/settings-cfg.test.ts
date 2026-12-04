import { describe, expect, it } from 'vitest';
import { accepted, applyPatch, buildPayload, buildPatch, changedLeaves, getPath, hasHwBusPins, inSections, mergeSavedConfig, pickPaths, PRESERVE_KEYS, readBackMismatches, sectionChanges, setPath, type Cfg } from './settings-cfg';

/** Wie /json/cfg: „if.va“ gehört der Sync-Seite, „if.va.macros“ der Zeit-Seite; „id“ der Oberflächen-Seite, „id.inv“ der Sync-Seite. */
const pages = (): Cfg => ({ id: { name: 'WLED', inv: 'Light' }, if: { sync: { send: false }, va: { ledcount: 30, macros: [{ macro: '' }, { macro: '' }] } } });

const base = (): Cfg => ({
  id: { name: 'WLED', sui: false },
  ota: { lock: false, 'same-subnet': true },
  hw: { led: { total: 30, ins: [{ start: 0, len: 30, pin: [2] }] } },
});

describe('buildPatch', () => {
  it('liefert einen leeren Patch, wenn nichts geändert wurde', () => {
    expect(buildPatch(base(), base())).toEqual({});
  });

  it('enthält nur das geänderte Blatt', () => {
    const draft = base();
    (draft.id as Cfg).name = 'Neu';
    expect(buildPatch(base(), draft)).toEqual({ id: { name: 'Neu' } });
  });

  it('ersetzt Arrays vollständig', () => {
    const draft = base();
    ((draft.hw as Cfg).led as Cfg).ins = [{ start: 0, len: 10, pin: [2] }];
    expect(buildPatch(base(), draft)).toEqual({ hw: { led: { ins: [{ start: 0, len: 10, pin: [2] }] } } });
  });

  it('nimmt neue Schlüssel mit', () => {
    const draft = base();
    (draft.ota as Cfg).aota = true;
    expect(buildPatch(base(), draft)).toEqual({ ota: { aota: true } });
  });
});

describe('applyPatch', () => {
  it('führt Teilstände zusammen', () => {
    const merged = applyPatch(base(), { ota: { lock: true }, id: { sui: true } });
    expect((merged.ota as Cfg).lock).toBe(true);
    expect((merged.ota as Cfg)['same-subnet']).toBe(true);
    expect((merged.id as Cfg).name).toBe('WLED');
    expect((merged.id as Cfg).sui).toBe(true);
  });

  it('verändert die Ausgangslage nicht', () => {
    const original = base();
    applyPatch(original, { id: { name: 'X' } });
    expect((original.id as Cfg).name).toBe('WLED');
  });
});

describe('Pfade', () => {
  it('liest und schreibt verschachtelt', () => {
    const doc: Cfg = {};
    setPath(doc, 'hw.led.total', 42);
    expect(getPath(doc, 'hw.led.total')).toBe(42);
    expect(getPath(doc, 'hw.led.fehlend')).toBeUndefined();
  });

  it('kopiert nur gewünschte Pfade', () => {
    expect(pickPaths(base(), ['id.name', 'ota.lock'])).toEqual({ id: { name: 'WLED' }, ota: { lock: false } });
  });
});

describe('changedLeaves und sectionChanges', () => {
  it('nennt geänderte Blätter mit Pfad, Arrays als Ganzes', () => {
    const base = { a: { b: 1, c: [1, 2] }, d: 2 };
    expect(changedLeaves(base, { a: { b: 2, c: [1, 2] }, d: 2 })).toEqual(['a.b']);
    expect(changedLeaves(base, { a: { b: 1, c: [1, 3] }, d: 2 })).toEqual(['a.c']);
    expect(changedLeaves(base, { a: { b: 1, c: [1, 2] }, d: 3 })).toEqual(['d']);
    expect(changedLeaves(base, base)).toEqual([]);
  });

  it('trennt Abschnitte am Punkt-Rand: if.live meint nicht if.live-x', () => {
    expect(inSections(['if.live'], 'if.live.en')).toBe(true);
    expect(inSections(['if.live'], 'if.live.en.port')).toBe(true);
    expect(inSections(['if.live'], 'if.live-x.en')).toBe(false);
    const base = { if: { live: { en: true }, 'live-x': { en: true } }, ota: { lock: false } };
    const draft = { if: { live: { en: false }, 'live-x': { en: false } }, ota: { lock: true } };
    expect(sectionChanges(base, draft, ['if.live'])).toEqual(['if.live.en']);
    expect(sectionChanges(base, draft, ['if.live', 'ota'])).toEqual(['if.live.en', 'ota.lock']);
    expect(sectionChanges(base, draft, ['um'])).toEqual([]);
  });

  it('ignorierte Schlüssel in der Richtungs Basis → Entwurf zählen nicht', () => {
    // ein im Entwurf fehlender Schlüssel ist keine Änderung (WLED kann nichts löschen)
    expect(changedLeaves({ a: { b: 1, c: 2 } }, { a: { b: 1 } })).toEqual([]);
  });
});

describe('buildPayload', () => {
  it('setzt die Erhaltungs-Schlüssel dorthin, wo die Firmware sie liest', () => {
    // wie in /json/cfg: hw → com (Overrides) und nw → linked_remote (Fernbedienungen)
    const base: Cfg = { hw: { led: {}, com: [{ start: 0, len: 5, order: 1 }] }, nw: { ins: [], linked_remote: ['001122334455'] } };
    expect(buildPayload(base, base, ['ota'])).toEqual({ hw: { com: [{ start: 0, len: 5, order: 1 }] }, nw: { linked_remote: ['001122334455'] } });
  });

  const device = (): Cfg => ({
    id: { name: 'WLED', inv: 'Light' },
    ota: { lock: false, 'lock-wifi': false, aota: false, 'same-subnet': true },
    if: { sync: { port0: 21324, port1: 65506 } },
    hw: { com: [{ start: 0, len: 10, order: 0 }] },
    nw: { linked_remote: ['AABBCCDDEEFF'], ins: [] },
  });

  it('schickt nur geänderte Abschnitte — und diese als Ganzes', () => {
    const draft = device();
    (draft.ota as Cfg).lock = true;
    expect(buildPayload(device(), draft, ['ota', 'if.sync'])).toEqual({
      hw: { com: [{ start: 0, len: 10, order: 0 }] },
      nw: { linked_remote: ['AABBCCDDEEFF'] },
      ota: { lock: true, 'lock-wifi': false, aota: false, 'same-subnet': true },
    });
  });

  it('schickt die Erhaltungs-Schlüssel mit, ohne dass sich ein Abschnitt ändert', () => {
    // deserializeConfig() leert sie bei jedem Aufruf: ein Payload ohne sie würde sie löschen
    expect(buildPayload(device(), device(), ['ota'])).toEqual({ hw: { com: [{ start: 0, len: 10, order: 0 }] }, nw: { linked_remote: ['AABBCCDDEEFF'] } });
    expect(PRESERVE_KEYS).toEqual(['hw.com', 'nw.linked_remote']);
  });

  it('lässt leere Erhaltungs-Schlüssel und ein leeres Passwort weg', () => {
    const device2: Cfg = { ...device(), hw: { com: [] }, nw: { linked_remote: [] } };
    const draft: Cfg = { ...device2, ota: { ...(device2.ota as Cfg), psk: undefined } };
    expect(buildPayload(device2 as Cfg, draft as Cfg, ['ota'])).toEqual({});
  });

  it('verändert Vorlage und Entwurf nicht', () => {
    const base = device();
    const draft = device();
    (draft.if as Cfg).sync = { port0: 21325, port1: 65506 };
    const before = JSON.stringify([base, draft]);
    const payload = buildPayload(base, draft, ['if.sync']);
    (payload.if as Cfg).sync = { port0: 1, port1: 2 };
    expect(JSON.stringify([base, draft])).toBe(before);
  });
});

describe('hasHwBusPins', () => {
  it('erkennt zugewiesene I²C- und SPI-Pins', () => {
    expect(hasHwBusPins({ hw: { if: { 'i2c-pin': [5, 6], 'spi-pin': [-1, -1, -1] } } })).toBe(true);
    expect(hasHwBusPins({ hw: { if: { 'i2c-pin': [-1, -1], 'spi-pin': [-1, 23, -1] } } })).toBe(true);
    expect(hasHwBusPins({ hw: { if: { 'i2c-pin': [-1, -1], 'spi-pin': [-1, -1, -1] } } })).toBe(false);
    expect(hasHwBusPins({ hw: { if: {} } })).toBe(false);
    expect(hasHwBusPins({})).toBe(false);
  });
});

describe('accepted und readBackMismatches', () => {
  it('nimmt Rundungen und nur bei ganzen Feldern abgeschnittene Nachkommastellen', () => {
    expect(accepted(25, 25)).toBe(true);
    expect(accepted(25.00001, 25)).toBe(true);
    expect(accepted(2.2, Math.fround(2.2))).toBe(true); // float32
    expect(accepted(25.5, 25, 'if.sync.port0')).toBe(true); // ganzzahliges Feld schneidet ab
    expect(accepted(48.15, Math.fround(48.15))).toBe(true);
    expect(accepted(48.15, 48.14)).toBe(false); // Fließkommawerte nicht auf den ganzzahligen Teil kürzen
    expect(accepted(48.15, 48.14, 'if.ntp.lt')).toBe(false);
    expect(accepted(21325, 21324, 'if.sync.port0')).toBe(false); // ein Port daneben ist nicht übernommen
    expect(accepted(25.9, 25, 'if.sync.port0')).toBe(true);
    expect(accepted(26, 25, 'if.sync.port0')).toBe(false);
    expect(accepted(true, true)).toBe(true);
    expect(accepted(true, false)).toBe(false);
    expect(accepted('abc', 'abc')).toBe(true);
  });

  it('vergleicht Arrays und Objekte Element für Element', () => {
    expect(accepted([192, 168, 4, 1], [192, 168, 4, 1])).toBe(true);
    expect(accepted([192, 168, 4], [192, 168, 4, 1])).toBe(false); // zu kurz bedeutet nicht übernommen
    expect(accepted([192, 168, 4, 1], [192, 168, 4])).toBe(false);
    expect(accepted({ a: 1, b: 'x' }, { a: 1 })).toBe(true); // was das Gerät nicht meldet, bleibt offen
    expect(accepted({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('listet nur die Blätter, die das Gerät nicht übernommen hat', () => {
    const now = { if: { sync: { port0: 21324, port1: 65506 }, ntp: { tz: 2, offset: 0 } } };
    const draft = { if: { sync: { port0: 21325, port1: 65506 }, ntp: { tz: 2, offset: 3600 } } };
    const changes = sectionChanges(now, draft, ['if.sync', 'if.ntp']);
    expect(changes).toEqual(['if.sync.port0', 'if.ntp.offset']);
    expect(readBackMismatches(now, draft, changes)).toEqual(['if.sync.port0', 'if.ntp.offset']);
    expect(readBackMismatches(draft, draft, changes)).toEqual([]);
  });
});

describe('mergeSavedConfig', () => {
  it('behält Eingaben, die während einer erfolgreich zurückgelesenen Speicherung entstehen', () => {
    const cfg: Cfg = { id: { name: 'A' } };
    const sent: Cfg = { id: { name: 'B' } };
    const draft: Cfg = { id: { name: 'C' } };
    const out = mergeSavedConfig(cfg, draft, { cfg: sent, sent, sections: ['id'], missed: [], verified: true }, ['id']);
    expect(out.cfg).toEqual(sent);
    expect(out.draft).toEqual(draft);
    expect(sectionChanges(out.cfg, out.draft, ['id'])).toEqual(['id.name']);
  });

  it('markiert ohne Rückfrage nur gesendete Werte als gespeichert', () => {
    const cfg: Cfg = { id: { name: 'A' } };
    const sent: Cfg = { id: { name: 'B' } };
    const draft: Cfg = { id: { name: 'C' } };
    const out = mergeSavedConfig(cfg, draft, { cfg, sent, sections: ['id'], missed: [], verified: false }, ['id']);
    expect(out.cfg).toEqual(sent);
    expect(out.draft).toEqual(draft);
    expect(sectionChanges(out.cfg, out.draft, ['id'])).toEqual(['id.name']);
  });

  it('erhält ungespeicherte Änderungen anderer Abschnitte', () => {
    const cfg: Cfg = { id: { name: 'A' }, ota: { lock: false } };
    const sent: Cfg = { id: { name: 'B' }, ota: { lock: false } };
    const draft: Cfg = { id: { name: 'B' }, ota: { lock: true } };
    const out = mergeSavedConfig(cfg, draft, { cfg: sent, sent, sections: ['id'], missed: [], verified: true }, ['id', 'ota']);
    expect(out.cfg).toEqual(sent);
    expect(out.draft).toEqual(draft);
  });
});
describe('buildPayload mit fremden Abschnitten', () => {
  it('schickt den Abschnitt einer anderen Seite mit dem Gerätestand, nicht mit deren offener Eingabe', () => {
    const draft = pages();
    (draft.if as Cfg).sync = { send: true }; // Änderung der Sync-Seite
    (draft.if as Cfg).va = { ledcount: 30, macros: [{ macro: 'A' }, { macro: '' }] }; // ungespeicherte Änderung der Zeit-Seite
    expect(buildPayload(pages(), draft, ['if.sync', 'if.va'], [], ['if.va.macros'])).toEqual({
      if: { sync: { send: true }, va: { ledcount: 30, macros: [{ macro: '' }, { macro: '' }] } },
    });
  });

  it('lässt einen fremden Abschnitt weg, den das Gerät nicht kennt', () => {
    const cfg: Cfg = { if: { sync: { send: false }, va: { ledcount: 30 } } };
    const draft: Cfg = { if: { sync: { send: true }, va: { ledcount: 30, macros: [{ macro: 'x' }] } } };
    expect(buildPayload(cfg, draft, ['if.sync', 'if.va'], [], ['if.va.macros'])).toEqual({ if: { sync: { send: true }, va: { ledcount: 30 } } });
  });

  it('ohne fremde Abschnitte bleibt es beim bisherigen Payload', () => {
    const draft = pages();
    (draft.id as Cfg).name = 'Neu';
    expect(buildPayload(pages(), draft, ['id'])).toEqual({ id: { name: 'Neu', inv: 'Light' } });
  });
});

describe('sectionChanges mit Ausschluss', () => {
  it('zählt Abschnitte anderer Seiten nicht zu den Änderungen dieser Seite', () => {
    const draft = pages();
    (draft.if as Cfg).va = { ledcount: 30, macros: [{ macro: 'A' }, { macro: '' }] };
    expect(sectionChanges(pages(), draft, ['if.sync', 'if.va'])).toEqual(['if.va.macros']);
    expect(sectionChanges(pages(), draft, ['if.sync', 'if.va'], ['if.va.macros'])).toEqual([]);
  });
});

describe('accepted: Schalter', () => {
  it('gleicht true/false mit 0/1 ab — manche Felder meldet das Gerät als Zahl, die Oberfläche schreibt einen Wahrheitswert', () => {
    expect(accepted(true, 1)).toBe(true);
    expect(accepted(false, 0)).toBe(true);
    expect(accepted(1, true)).toBe(true);
    expect(accepted(true, 0)).toBe(false);
    expect(accepted(false, 1)).toBe(false);
    expect(accepted(true, 2)).toBe(false);
  });

  it('listet „ol.clock“ nach dem Speichern nicht als nicht übernommen', () => {
    const draft: Cfg = { ol: { clock: true } };
    expect(readBackMismatches({ ol: { clock: 1 } }, draft, ['ol.clock'])).toEqual([]);
    expect(readBackMismatches({ ol: { clock: 0 } }, draft, ['ol.clock'])).toEqual(['ol.clock']);
  });
});

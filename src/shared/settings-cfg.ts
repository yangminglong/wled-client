/** Änderungen an einer WLED-Konfiguration (/json/cfg) berechnen, zusammenführen und prüfen. */

export type Cfg = Record<string, unknown>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Teilbaum-Diff: liefert nur geänderte Blätter. Arrays werden als Ganzes ersetzt
 * (WLED schreibt `hw.led.ins` und `panels` immer komplett), entfernte Schlüssel
 * werden ignoriert — WLED kennt kein Löschen von Einstellungen.
 */
function diff(base: unknown, draft: unknown): unknown {
  if (same(base, draft)) return undefined;
  if (isObj(base) && isObj(draft)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(draft)) {
      const sub = diff(base[k], draft[k]);
      if (sub !== undefined) out[k] = sub;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return draft;
}

/** Diff als Patch (nur geänderte Blätter); `{}` heißt „nichts geändert“. Nur für Vorschauen — zum Senden buildPayload nehmen. */
export function buildPatch(base: Cfg, draft: Cfg): Cfg {
  const patch = diff(base, draft);
  return isObj(patch) ? patch : {};
}

/** Pfade aller Blätter, an denen sich `draft` von `base` unterscheidet (Arrays zählen als Blatt). */
export function changedLeaves(base: unknown, draft: unknown, prefix = ''): string[] {
  if (same(base, draft)) return [];
  if (isObj(base) && isObj(draft)) {
    const out: string[] = [];
    for (const k of Object.keys(draft)) out.push(...changedLeaves(base[k], draft[k], prefix ? `${prefix}.${k}` : k));
    return out;
  }
  return [prefix];
}

/**
 * deserializeConfig() (cfg.cpp) leert diese beiden Sammlungen bei JEDEM Aufruf vor dem Einlesen
 * und füllt sie nur wieder auf, wenn sie im Request stehen. Ein Patch ohne sie würde die
 * ESP-NOW-Fernbedienungen bzw. die Farbordnungs-Overrides des Geräts löschen (und wird gespeichert).
 * Sie werden deshalb bei jeder JSON-Speicherung mit dem gelesenen Stand mitgeschickt.
 */
export const PRESERVE_KEYS: readonly string[] = ['hw.com', 'nw.linked_remote'];

/**
 * Payload für POST /json/cfg nach dem Muster lesen-ändern-schreiben: Die Abschnitte der Seite
 * werden als Ganzes geschickt (nur wenn sie sich geändert haben), damit WLED nichts davon
 * zurücksetzt; dazu kommen die Erhaltungs-Schlüssel mit ihrem alten Stand.
 */
export function buildPayload(base: Cfg, draft: Cfg, sections: readonly string[], preserve: readonly string[] = PRESERVE_KEYS): Cfg {
  const out: Cfg = {};
  for (const p of preserve) {
    const v = getPath(base, p);
    if (Array.isArray(v) && v.length > 0) setPath(out, p, structuredClone(v));
  }
  for (const s of sections) {
    const d = getPath(draft, s);
    if (d === undefined || same(getPath(base, s), d)) continue;
    setPath(out, s, structuredClone(d));
  }
  return out;
}

/** Gehört der Pfad zu einem der Abschnitte (am Punkt-Rand, damit `if.live` nicht `if.live.dmx.x` meint)? */
export function inSections(sections: readonly string[], path: string): boolean {
  return sections.some((s) => path === s || path.startsWith(`${s}.`));
}

/** Geänderte Blattpfade, die zu den Abschnitten gehören — die Grundlage für die Speichern-Freigabe und den Abgleich danach. */
export function sectionChanges(base: Cfg, draft: Cfg, sections: readonly string[]): string[] {
  return changedLeaves(base, draft).filter((p) => inSections(sections, p));
}

/**
 * Gerät hat I²C-/SPI-Pins für Usermods zugewiesen. Jeder POST auf /json/cfg läuft durch
 * deserializeConfig(), das auf ESP32 `Wire.setPins()` bei bereits laufendem Bus ablehnt und die
 * Pins dann auf -1 setzt — sie gingen beim nächsten Speichern verloren. Für solche Geräte wird
 * die JSON-Speicherung gesperrt (Formularweg über die Geräteseite bleibt).
 */
export function hasHwBusPins(cfg: unknown): boolean {
  const pins = (key: string): unknown[] => {
    const v = getPath(cfg, `hw.if.${key}`);
    return Array.isArray(v) ? v : [];
  };
  return [...pins('i2c-pin'), ...pins('spi-pin')].some((p) => typeof p === 'number' && p >= 0);
}

/** Patch auf eine Kopie anwenden (Vorschau/Tests, ohne das Gerät zu berühren). */
export function applyPatch(base: Cfg, patch: Cfg): Cfg {
  const out: Cfg = structuredClone(base);
  for (const [k, v] of Object.entries(patch)) {
    if (isObj(out[k]) && isObj(v)) out[k] = applyPatch(out[k] as Cfg, v);
    else out[k] = structuredClone(v);
  }
  return out;
}

/** Wert über einen Pfad wie `ota.lock` lesen. */
export function getPath(root: unknown, path: string): unknown {
  let cur: unknown = root;
  for (const part of path.split('.')) {
    if (!isObj(cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

/** Wert über einen Pfad setzen; fehlende Objekte werden angelegt. */
export function setPath(root: Cfg, path: string, value: unknown): void {
  const parts = path.split('.');
  let cur: Cfg = root;
  for (const part of parts.slice(0, -1)) {
    if (!isObj(cur[part])) cur[part] = {};
    cur = cur[part] as Cfg;
  }
  cur[parts[parts.length - 1]] = value;
}

/** Nur die genannten Pfade aus einem Dokument übernehmen (z. B. für Seiten-Patches). */
export function pickPaths(root: Cfg, paths: string[]): Cfg {
  const out: Cfg = {};
  for (const p of paths) {
    const v = getPath(root, p);
    if (v !== undefined) setPath(out, p, structuredClone(v));
  }
  return out;
}

const near = (a: number, b: number): boolean => {
  if (a === b) return true;
  // ganzzahlige Felder schneiden Nachkommastellen ab (25,5 gesendet, 25 gemeldet)
  if (Math.trunc(a) === Math.trunc(b)) return true;
  // float32 macht aus 2,2 die 2,2000000477 — weiter darf ein übernommener Wert nicht abweichen
  // (bei 1e-4 gälte ein Port 21325 neben 21324 als übernommen)
  return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
};

/** Stimmen zwei Werte so weit überein, wie WLED sie nach dem Speichern zurückmeldet? */
export function accepted(sent: unknown, now: unknown): boolean {
  if (typeof sent === 'number' && typeof now === 'number') return near(sent, now);
  if (Array.isArray(sent) && Array.isArray(now)) return sent.length <= now.length && sent.every((v, i) => accepted(v, now[i]));
  if (isObj(sent) && isObj(now)) return Object.keys(sent).every((k) => !(k in now) || accepted(sent[k], now[k]));
  return same(sent, now);
}

/**
 * Nach dem Speichern prüfen, ob das Gerät die geänderten Blätter wirklich übernommen hat.
 * WLED meldet bei /json/cfg immer „success“, begrenzt oder ignoriert aber manche Werte.
 */
export function readBackMismatches(now: Cfg, draft: Cfg, paths: readonly string[]): string[] {
  return paths.filter((p) => !accepted(getPath(draft, p), getPath(now, p)));
}

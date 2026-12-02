// Kleine Auswertung der WLED-Effektmetadaten, die Haupt- und Renderer-Prozess gemeinsam brauchen.
// Die Metadaten stehen in /json/fxdata; der letzte Abschnitt enthält u. a. `pal=`.

/** Der Effekt hat eine eingebaute Default-Palette (`pal=`), z. B. Aurora mit `pal=50`. */
export function hasPalDefault(raw: string | undefined): boolean {
  if (!raw) return false;
  const tail = raw.slice(raw.lastIndexOf(';') + 1);
  return /(?:^|,)pal=\d+/.test(tail);
}

/** Der Effekt zeigt/verwendet die Palette (wie die WLED-Weboberfläche in setEffectParameters). */
export function usesPalette(raw: string | undefined): boolean {
  if (!raw) return true;
  const palettePart = raw.split(';')[2] ?? '';
  const first = palettePart.split(',')[0] ?? '';
  const label = first.split('=')[0];
  return label !== '' && Number.isNaN(Number(label));
}

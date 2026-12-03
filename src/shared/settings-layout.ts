/** Breite eines Abschnitts im zweispaltigen Formular der Einstellungsseiten. */
export type SectionSize = 'half' | 'full';

/**
 * Teilt die gewünschten Breiten auf Zeilen auf: Halbbreite Abschnitte liegen nebeneinander. Ein halber
 * Abschnitt, dem vor dem nächsten vollen Abschnitt (oder am Seitenende) kein Partner folgt, nimmt die ganze
 * Zeile — so bleibt die Reihenfolge erhalten und es entstehen keine Lücken.
 */
export function pairSizes(want: readonly SectionSize[]): SectionSize[] {
  const out = [...want];
  let open = -1;
  for (let i = 0; i < want.length; i++) {
    if (want[i] === 'half') {
      open = open < 0 ? i : -1;
    } else {
      if (open >= 0) out[open] = 'full';
      open = -1;
    }
  }
  if (open >= 0) out[open] = 'full';
  return out;
}

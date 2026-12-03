// Preload der Schattenfenster (siehe main/shadow.ts). Es läuft isoliert (contextIsolation) und
// stellt der Seite nichts bereit: Er beobachtet nur, wann die Geräteseite ihr Konfigurationsskript
// (/settings/s.js) lädt, und vermerkt das am DOM — dort kann es der Hauptprozess lesen. So weiß
// die Engine, ohne feste Wartezeiten, dass GetV() die Formularwerte gesetzt hat.
// Der Beobachter muss vor dem load-Ereignis der Seite stehen; DOMContentLoaded ist immer vorher.

document.addEventListener('DOMContentLoaded', () => {
  const mark = (value: string): void => {
    document.documentElement.dataset.wledShadowLoaded = value;
  };
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        const script = node as HTMLScriptElement;
        if (script.tagName !== 'SCRIPT' || !/\/settings\/s\.js/.test(script.src ?? '')) continue;
        observer.disconnect();
        script.addEventListener('load', () => mark('1'));
        script.addEventListener('error', () => mark('error'));
        return;
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
});

/**
 * Läuft im Kontext der Geräteseite (per executeJavaScript gesetzt). Das Skript ist eine normale
 * Funktion und wird mit toString() übertragen: Der Code bleibt typprüfbar und muss nicht maskiert
 * werden. Darum keine freien Variablen — alles kommt über die Parameter herein.
 *
 * Die Seite ist nicht vertrauenswürdig: Hier wird nur gelesen und es werden Formularwerte gesetzt;
 * die Ergebnisse sind einfache Werte.
 */

import { SHADOW_LISTS, type ShadowPage } from '../shared/settings-shadow';

const containers = Object.fromEntries(Object.entries(SHADOW_LISTS).map(([k, v]) => [k, v.container]));

export function pageScript(w: any, listContainers: Record<string, string>): any {
  const doc: Document = w.document;
  const gId = (id: string): HTMLElement | null => doc.getElementById(id);
  const form = (): HTMLFormElement | null => gId('form_s') as HTMLFormElement | null;

  /** Weder das Element noch ein Vorfahre ist per display:none oder [hidden] unsichtbar. */
  const visible = (el: Element | null): boolean => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      if ((e as HTMLElement).hidden) return false;
      if (w.getComputedStyle(e).display === 'none') return false;
    }
    return true;
  };
  const text = (id: string): string => (gId(id)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const num = (id: string): number | undefined => {
    const n = parseFloat(text(id));
    return Number.isFinite(n) ? n : undefined;
  };
  const flag = (id: string): boolean => !!gId(id) && visible(gId(id));

  const skip = (el: any): boolean =>
    !el?.name ||
    el.tagName === 'BUTTON' ||
    (el.tagName === 'INPUT' && ['hidden', 'file', 'button', 'submit', 'reset'].includes(el.type));
  const valueOf = (el: any): string => (el.type === 'checkbox' ? (el.checked ? '1' : '0') : String(el.value ?? ''));

  const fieldOf = (el: any): any => {
    const f: any = { v: valueOf(el), tag: el.tagName.toLowerCase(), type: String(el.type ?? ''), vis: visible(el), dis: !!el.disabled, req: !!el.required };
    if (el.tagName === 'SELECT') {
      f.opts = Array.from(el.options).map((o: any) => ({ v: String(o.value), t: String(o.text), disabled: !!o.disabled }));
    } else if (el.tagName === 'INPUT') {
      for (const a of ['min', 'max', 'step', 'pattern']) if (el.getAttribute(a) !== null) f[a] = String(el.getAttribute(a));
      if (el.maxLength > 0 && el.maxLength < 100000) f.maxLen = el.maxLen;
    }
    return f;
  };

  /** Lesewerte, die kein Formularfeld sind. */
  const meta = (page: ShadowPage): Record<string, any> => {
    const m: Record<string, any> = {};
    if (page === 'leds') {
      m.bquot = typeof w.bquot === 'number' ? w.bquot : undefined;
      m.maxM = num('m1');
      m.memu = num('m0');
      m.total = num('lc');
      m.phys = text('pc');
      m.psu = text('psu');
      m.psu2 = text('psu2');
      m.warnLed = flag('ledwarning');
      m.warnAmp = flag('ampwarning');
      m.chan = flag('chanuse');
      m.chanText = text('chanusemsg');
      m.fpsNone = flag('fpsNone');
      m.fpsHigh = flag('fpsHigh');
      m.fpsWarn = flag('fpsWarn');
      m.advanced = !!form()?.AS?.checked;
      m.customStarts = !!(gId('si') as any)?.checked;
      for (const k of ['maxPB', 'maxCO', 'maxBT', 'maxRMT', 'maxPARHW', 'maxBB', 'maxL', 'chipID']) if (typeof w[k] === 'number') m[k] = w[k];
      try {
        const u = w.getDuse();
        if (u && typeof u === 'object') m.usage = { rmt: u.rmtUsed, par: u.parHwUsed, bb: u.bbUsed };
      } catch {
        /* ältere Firmware ohne getDuse() */
      }
      m.pinLabels = [];
      m.revLabels = [];
      m.offLabels = [];
      m.locked = [];
      doc.querySelectorAll('#mLC .iST').forEach((_row, i) => {
        const s = String.fromCharCode((i < 10 ? 48 : 55) + i);
        m.pinLabels.push([0, 1, 2, 3, 4].map((p) => text(`p${p}d${s}`)));
        m.revLabels.push(text(`rev${s}`));
        m.offLabels.push(text(`off${s}`));
      });
      // Pflicht-Refresh (TM1814/15): die Seite verweigert das Kontrollkästchen per onclick
      doc.querySelectorAll<HTMLInputElement>('#mLC input[id^="rf"]').forEach((e) => {
        let blocked = false;
        try {
          blocked = typeof e.onclick === 'function' && e.onclick(new w.Event('click')) === false;
        } catch {
          blocked = false;
        }
        if (blocked) m.locked.push(e.name);
      });
    } else if (page === 'wifi') {
      const ips = doc.querySelectorAll('.sip');
      m.clientIp = ips[0] ? (ips[0].textContent ?? '').trim() : '';
      m.apIp = ips[1] ? (ips[1].textContent ?? '').trim() : '';
      m.lastSeen = text('ld');
      m.maxNetworks = typeof w.maxNetworks === 'number' ? w.maxNetworks : undefined;
      m.espNow = visible(gId('ESPNOW'));
    } else if (page === '2D') {
      m.dims = text('MD');
      m.maxPanels = typeof w.maxPanels === 'number' ? w.maxPanels : undefined;
    }
    return m;
  };

  const api: any = {
    alerts: [] as string[],
    /** alert() der Seite abfangen: Ein echter Dialog würde das unsichtbare Fenster blockieren. */
    install(): void {
      const stash = (): void => {
        try {
          w.localStorage.setItem('__wledShadowAlerts', JSON.stringify(api.alerts));
        } catch {
          /* ohne Seitenspeicher gelten die Meldungen nur bis zur Navigation */
        }
      };
      w.alert = (msg: any) => {
        api.alerts.push(String(msg));
        stash();
      };
      w.confirm = () => false;
      w.prompt = () => null;
    },
    /** Lädt die Seite noch, oder hat das Konfigurationsskript des Geräts seine Arbeit beendet? */
    state(): string {
      // Die PIN-Seite der Firmware lädt kein Konfigurationsskript: Sie ist sofort vollständig beurteilt.
      if (doc.title === 'PIN required') return 'locked';
      const mark = doc.documentElement.dataset.wledShadowLoaded;
      if (mark === 'error') return 'error';
      if (mark !== '1') return 'loading';
      if (!form()) return 'error';
      // Die Pin-Belegung (/json/pins) kommt asynchron nach GetV()
      const d = w.d;
      if (Array.isArray(d?.ledTypes) && d.pinsData === undefined) return 'loading';
      return 'ready';
    },
    snapshot(page: ShadowPage): any {
      const fields: Record<string, any> = {};
      const order: string[] = [];
      for (const el of Array.from(form()?.elements ?? []) as any[]) {
        if (skip(el)) continue;
        const known = fields[el.name];
        if (known) {
          // gleichnamige Felder (Wertelisten) führen ihre Werte zusammen
          const list: string[] = Array.isArray(known.v) ? known.v : [known.v];
          known.v = [...list, valueOf(el)];
        } else {
          fields[el.name] = fieldOf(el);
          order.push(el.name);
        }
      }
      const rows: Record<string, string[][]> = {};
      for (const [list, container] of Object.entries(listContainers)) {
        rows[list] = Array.from(doc.querySelectorAll(container)).map((row) =>
          Array.from(row.querySelectorAll('[name]'))
            .filter((el: any) => !skip(el))
            .map((el: any) => el.name),
        );
      }
      const d = w.d;
      return { page, fields, order, rows, meta: meta(page), ledTypes: page === 'leds' && Array.isArray(d?.ledTypes) ? d.ledTypes : undefined };
    },
    /** Lesewerte der Seite (Speicher, IP-Adressen …) nach den letzten Änderungen. */
    metaOf(page: ShadowPage): Record<string, any> {
      return meta(page);
    },
    /**
     * Formularwerte, die ein Struktureingriff braucht, bevor er läuft: Der 2D-Generator liest sie aus
     * dem Formular, und nach einem Neuladen stünden dort die Standardwerte statt der vom Nutzer eingetragenen.
     */
    inputs(f: HTMLFormElement, inputs: Record<string, string> | undefined): void {
      for (const [name, value] of Object.entries(inputs ?? {})) {
        const el = (f.elements as any)[name];
        if (!el) continue;
        if (el.type === 'checkbox') el.checked = value === '1';
        else el.value = value;
      }
    },
    /** Reihenfolge beim Setzen: erst Typen und Schalter, dann alles, was davon abhängt. */
    rank(name: string): number {
      if (/^(LT|BE)[0-9A-Z]$/.test(name) || name === 'SOMP') return 0;
      if (/^CBen[0-9A-Z]$/.test(name)) return 1;
      if (/^LAsel[0-9A-Z]$/.test(name)) return 2;
      return 3;
    },
    op(o: any): void {
      const f = form();
      if (!f) throw new Error('no form');
      if (o.op === 'rows') {
        if (o.list === 'bus') w.addLEDs(o.delta, false);
        else if (o.list === 'com') {
          if (o.delta > 0) w.addCOM();
          else w.remCOM();
        } else if (o.list === 'btn') {
          if (o.delta > 0) w.addBtn(gId('btns')?.children.length ?? 0, -1, 0);
          else w.remBtn();
        } else if (o.list === 'net') {
          if (o.delta > 0) w.addWiFi();
          else w.remWiFi();
        } else if (o.list === 'panel') {
          api.inputs(f, o.inputs);
          // Steht die Zahl schon fest (der Aufrufer hat sie mitgegeben), hängt das Ergebnis nicht davon ab, was die Seite gerade zeigt
          const c = o.count ?? (Math.max(1, (parseInt(String(f.MPC?.value ?? '1'), 10) || 1) + o.delta));
          if (f.MPC) f.MPC.value = String(c);
          w.addPanels();
          w.UI();
        }
      } else if (o.op === 'remote-add') {
        w.aR(`RM${w.rC}`, o.mac);
      } else if (o.op === 'remote-remove') {
        const el = doc.querySelector(`#rml input[name="${o.name}"]`);
        el?.parentElement?.remove();
        const plus = gId('+');
        if (plus) plus.style.display = (gId('rml')?.childElementCount ?? 0) < 10 ? 'inline' : 'none';
      } else if (o.op === 'advanced') {
        if (f.AS) f.AS.checked = !!o.on;
        try {
          w.localStorage.setItem('ASc', String(!!o.on));
        } catch {
          /* ohne Speicher gilt es nur für diese Seite */
        }
        if (typeof w.UI === 'function') w.UI();
      } else if (o.op === 'custom-starts') {
        const si = gId('si') as any;
        if (si) si.checked = !!o.on;
        if (typeof w.tglSi === 'function') w.tglSi(!!o.on);
      } else if (o.op === 'generate') {
        api.inputs(f, o.inputs);
        w.gen();
      }
    },
    /** Setzt nur die geänderten Felder und lässt die eigenen Behandler der Seite laufen. */
    apply(page: ShadowPage, changes: Record<string, string | boolean>, ops: any[]): any[] {
      const errors: any[] = [];
      for (const o of ops ?? []) {
        try {
          api.op(o);
        } catch (err) {
          errors.push({ op: o.op, message: String(err) });
        }
      }
      const names = Object.keys(changes ?? {}).sort((a, b) => api.rank(a) - api.rank(b));
      for (const name of names) {
        const el = doc.getElementsByName(name)[0] as any;
        if (!el) {
          errors.push({ name, message: 'missing' });
          continue;
        }
        const want = changes[name];
        if (el.type === 'checkbox') el.checked = want === true || want === '1';
        else {
          const value = String(want);
          if (el.tagName === 'SELECT' && !Array.from(el.options).some((o: any) => String(o.value) === value)) {
            errors.push({ name, message: 'option' });
            continue;
          }
          el.value = value;
        }
        // Die Seite hört teils auf input, teils auf change (UI(), pinUpd …) — beides wie bei einer echten Eingabe
        el.dispatchEvent(new w.Event('input', { bubbles: true }));
        el.dispatchEvent(new w.Event('change', { bubbles: true }));
      }
      if (page === 'leds' && typeof w.UI === 'function') w.UI();
      return errors;
    },
    /** Felder, die die HTML5-Validierung der Seite bemängelt; `kind` ist das validity-Flag, damit die Oberfläche den Grund übersetzen kann. */
    invalid(): any[] {
      const flags = ['valueMissing', 'rangeUnderflow', 'rangeOverflow', 'stepMismatch', 'patternMismatch', 'tooLong', 'tooShort', 'typeMismatch', 'badInput', 'customError'];
      return Array.from(form()?.querySelectorAll(':invalid') ?? []).map((el: any) => {
        const kind = el.validity ? flags.find((k) => el.validity[k]) : undefined;
        return { name: el.name || el.id, msg: el.validationMessage, kind };
      });
    },
    /** Schickt das Formular ab wie ein Klick auf „Save“. Ob es wirklich abgeschickt wurde, zeigt erst die Navigation. */
    submit(page: ShadowPage): any {
      api.alerts.length = 0;
      try {
        w.localStorage.removeItem('__wledShadowAlerts');
      } catch {
        /* egal */
      }
      const f = form();
      if (!f) return { state: 'noform' };
      if (page === 'leds' && typeof w.trySubmit === 'function') {
        w.trySubmit(new w.Event('submit', { cancelable: true }));
        return { state: 'called' };
      }
      if (!f.checkValidity()) return { state: 'invalid', invalid: api.invalid() };
      f.submit();
      return { state: 'called' };
    },
  };
  return api;
}

/** Quelltext, der das Skript in der Seite als `window.__wledShadow` einrichtet und alert() abfängt. */
export function pageScriptSource(): string {
  return `window.__wledShadow = (${pageScript.toString()})(window, ${JSON.stringify(containers)}); window.__wledShadow.install(); 'ok'`;
}

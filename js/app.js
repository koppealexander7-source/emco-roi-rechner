/*
 * Oberfläche des EMCO ROI- & Stückkostenrechners.
 * Alle Rechenformeln liegen in calc.js – hier wird nur ein-/ausgegeben.
 */
(function () {
  'use strict';
  const C = window.EmcoCalc, F = window.Fmt, S = window.Store;
  const $ = (sel, r = document) => r.querySelector(sel);
  const FARBE_NEU = '#257de0', FARBE_HEUTE = '#f47230';

  /* ---------------- Zustand ---------------- */
  let zustand = { id: null, daten: EmcoDefaults.defaultSzenario() };
  let chartModus = 'kosten';
  let ergebnis = null;

  const hol = (obj, pfad) => pfad.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  const setz = (obj, pfad, wert) => {
    const t = pfad.split('.'); const last = t.pop();
    t.reduce((o, k) => (o[k] ??= {}), obj)[last] = wert;
  };
  /** Ältere gespeicherte Szenarien um neue Felder ergänzen */
  function ergaenze(daten) {
    const basis = EmcoDefaults.defaultSzenario();
    const merge = (b, d) => {
      for (const k in b) {
        if (d[k] === undefined) d[k] = b[k];
        else if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) merge(b[k], d[k]);
      }
      return d;
    };
    return merge(basis, daten || {});
  }
  const szenarioName = (d) => [d.meta.kunde || 'Ohne Kunde', d.meta.teilName || 'Teil', d.meta.variante].filter(Boolean).join(' – ');

  /* ---------------- Formular-Definition ---------------- */
  const nf = (p, l, u, d = 2, extra = {}) => ({ typ: 'num', p, l, u, d, ...extra });
  const istLeasing = (s) => s.leasing.aktiv;
  const heuteMasch = (s) => s.heute.modus === 'maschine';
  const heuteDetail = (s) => heuteMasch(s) && s.heute.satzModus === 'detail';

  /** Maschinen-Eingaben; mit Präfix 'heute.' auch für die Altmaschine */
  function maschinenFelder(pre, show) {
    const sh = show ? { show } : {};
    return [
      nf(pre + 'inv.kaufpreis', 'Kaufpreis netto', '€', 0, sh),
      ...(pre ? [] : [nf('inv.zubehoer', 'Zubehör / Automation', '€', 0, { hint: 'z. B. Stangenlader, Roboter' }),
        nf('inv.installation', 'Installation / Schulung', '€', 0)]),
      nf(pre + 'inv.jahre', 'Abschreibungsdauer', 'Jahre', 0, sh),
      nf(pre + 'inv.zinsProzent', 'Kalk. Zins', '%', 2, sh),
      nf(pre + 'inv.restwert', 'Restwert', '€', 0, sh),
    ];
  }
  function betriebFelder(pre, show) {
    const sh = show ? { show } : {};
    return [
      nf(pre + 'betrieb.flaecheM2', 'Stellfläche', 'm²', 1, sh),
      nf(pre + 'betrieb.kostenM2Jahr', 'Raumkosten', '€/m²·J.', 2, sh),
      nf(pre + 'betrieb.anschlussKW', 'Anschlussleistung', 'kW', 1, sh),
      nf(pre + 'betrieb.auslastungProzent', 'Ø Leistungsauslastung', '%', 0, sh),
      nf(pre + 'betrieb.strompreisKWh', 'Strompreis', '€/kWh', 3, sh),
      nf(pre + 'betrieb.wartungProzent', 'Instandhaltung', '% KP/J.', 1, { ...sh, hint: 'in % vom Kaufpreis pro Jahr' }),
      nf(pre + 'betrieb.werkzeugKssH', 'Werkzeug + KSS', '€/h', 2, sh),
      nf(pre + 'betrieb.lohnH', 'Lohnkosten Bediener', '€/h', 2, sh),
      nf(pre + 'betrieb.maschinenJeBediener', 'Maschinen je Bediener', 'Masch.', 1, { ...sh, hint: '2 = ein Bediener für zwei Maschinen' }),
    ];
  }
  function einsatzFelder(pre, show, mitGeist = true) {
    const sh = show ? { show } : {};
    return [
      { typ: 'seg', p: pre + 'einsatz.schichten', l: 'Schichtmodell', opts: [[1, '1 Schicht'], [2, '2 Schichten'], [3, '3 Schichten']], zahl: true, ...sh },
      nf(pre + 'einsatz.stundenProSchicht', 'Stunden pro Schicht', 'h', 1, sh),
      nf(pre + 'einsatz.tage', 'Arbeitstage pro Jahr', 'Tage', 0, sh),
      ...(mitGeist ? [nf(pre + 'einsatz.mannlosStundenTag', 'Mannlose Stunden (Geisterschicht)', 'h/Tag', 1, { ...sh, hint: 'nur mit Automation sinnvoll' })] : []),
      nf(pre + 'einsatz.oeeProzent', 'Verfügbarkeit / OEE', '%', 0, sh),
    ];
  }

  const ABSCHNITTE = [
    { titel: 'Maschine & Investition', offen: true, felder: [
      { typ: 'text', p: 'meta.maschine', l: 'Maschinenbezeichnung', breit: true },
      ...maschinenFelder(''),
      { typ: 'check', p: 'leasing.aktiv', l: 'Leasing zusätzlich berechnen' },
      { typ: 'seg', p: 'leasing.modus', l: 'Leasingrate über', opts: [['faktor', 'Leasingfaktor'], ['rate', 'Monatsrate']], show: istLeasing },
      nf('leasing.laufzeitMonate', 'Laufzeit', 'Monate', 0, { show: istLeasing }),
      nf('leasing.faktorProzent', 'Leasingfaktor', '%/Mon.', 2, { show: (s) => istLeasing(s) && s.leasing.modus === 'faktor' }),
      nf('leasing.rateMonat', 'Monatsrate', '€', 2, { show: (s) => istLeasing(s) && s.leasing.modus === 'rate' }),
      { typ: 'info', text: (s, r) => `Investition gesamt: <b>${F.eur(r.I, 0)}</b>` },
    ] },
    { titel: 'Betriebskosten', felder: betriebFelder('') },
    { titel: 'Einsatz', felder: [
      ...einsatzFelder(''),
      { typ: 'info', text: (s, r) => `Nutzungszeit: <b>${F.zahl(r.T)} h/Jahr</b>` + (r.neu.zeit.mannlos ? ` (davon ${F.zahl(r.neu.zeit.mannlos)} h mannlos)` : '') },
    ] },
    { titel: 'Werkstück', offen: true, felder: [
      { typ: 'text', p: 'meta.teilName', l: 'Bezeichnung', breit: true },
      { typ: 'takt', p: 'teil.taktSek', l: 'Taktzeit', u: 'min:sek' },
      nf('teil.ruestMin', 'Rüstzeit', 'min', 0),
      nf('teil.los', 'Losgröße', 'Stk', 0),
      nf('teil.stueckJahr', 'Jahresstückzahl', 'Stk/J.', 0),
      nf('teil.materialTeil', 'Material pro Teil', '€', 2, { hint: 'optional' }),
      { typ: 'text', p: 'meta.notiz', l: 'Notiz fürs Kundenblatt', breit: true, ph: 'optional' },
    ] },
    { titel: 'Vergleich „Heute“', offen: true, felder: [
      { typ: 'seg', p: 'heute.modus', l: 'Heute wird das Teil …', opts: [['maschine', 'auf bestehender Maschine gefertigt'], ['fremd', 'fremd vergeben']], breit: true },
      nf('heute.preisFremd', 'Einkaufspreis pro Teil', '€', 2, { show: (s) => !heuteMasch(s), hint: 'inkl. Material' }),
      { typ: 'takt', p: 'heute.taktSek', l: 'Taktzeit heute', u: 'min:sek', show: heuteMasch },
      nf('heute.ruestMin', 'Rüstzeit heute', 'min', 0, { show: heuteMasch }),
      { typ: 'seg', p: 'heute.satzModus', l: 'Stundensatz heute', opts: [['direkt', 'direkt eingeben'], ['detail', 'aus Eingaben berechnen']], show: heuteMasch, breit: true },
      nf('heute.satzH', 'Stundensatz heute (inkl. Lohn)', '€/h', 2, { show: (s) => heuteMasch(s) && s.heute.satzModus === 'direkt' }),
      nf('heute.oeeProzent', 'OEE heute', '%', 0, { show: (s) => heuteMasch(s) && s.heute.satzModus === 'direkt', hint: 'für den Kapazitätsvergleich' }),
      { typ: 'zwischen', text: 'Bestehende Maschine', show: heuteDetail, hint: 'Abgeschrieben? Kaufpreis 0 eintragen.' },
      ...maschinenFelder('heute.', heuteDetail),
      ...betriebFelder('heute.', heuteDetail),
      ...einsatzFelder('heute.', heuteDetail),
      { typ: 'info', show: heuteMasch, text: (s, r) => `Stundensatz heute: <b>${F.eur(r.satzHeute)}/h</b>` },
    ] },
  ];

  /* ---------------- Formular aufbauen ---------------- */
  const feldElemente = [];   // { def, wrap, input }
  const infoElemente = [];   // { def, node }

  function baueFormular() {
    const host = $('#formNeu');
    ABSCHNITTE.forEach((a) => {
      const det = document.createElement('details');
      det.className = 'card abschnitt';
      det.open = !!a.offen;
      det.innerHTML = `<summary>${a.titel}</summary>`;
      const grid = document.createElement('div');
      grid.className = 'felder';
      a.felder.forEach((f) => grid.append(baueFeld(f)));
      det.append(grid);
      host.append(det);
    });
    // Kunde + Variante oben
    const kc = $('.kunde-card');
    kc.innerHTML = '';
    kc.classList.add('felder');
    kc.append(baueFeld({ typ: 'text', p: 'meta.kunde', l: 'Kunde' }), baueFeld({ typ: 'text', p: 'meta.variante', l: 'Variante', ph: 'z. B. mit Automation' }));
  }

  function baueFeld(f) {
    const wrap = document.createElement(f.typ === 'seg' || f.typ === 'info' || f.typ === 'zwischen' ? 'div' : 'label');
    wrap.className = 'field' + (f.breit || f.typ === 'seg' || f.typ === 'info' || f.typ === 'zwischen' || f.typ === 'check' ? ' breit' : '');
    if (f.typ === 'info') {
      wrap.className += ' info';
      infoElemente.push({ def: f, node: wrap });
      return wrap;
    }
    if (f.typ === 'zwischen') {
      wrap.className += ' zwischen';
      wrap.innerHTML = `<h3>${f.text}</h3>${f.hint ? `<small>${f.hint}</small>` : ''}`;
      feldElemente.push({ def: f, wrap });
      return wrap;
    }
    if (f.typ === 'check') {
      wrap.className += ' check';
      wrap.innerHTML = `<input type="checkbox"><span>${f.l}</span>`;
      const inp = wrap.querySelector('input');
      inp.addEventListener('change', () => { setz(zustand.daten, f.p, inp.checked); geaendert(true); });
      feldElemente.push({ def: f, wrap, input: inp });
      return wrap;
    }
    if (f.typ === 'seg') {
      wrap.innerHTML = `<span>${f.l}</span><div class="seg" role="group" aria-label="${f.l}">${f.opts.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div>`;
      wrap.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        setz(zustand.daten, f.p, f.zahl ? Number(b.dataset.v) : b.dataset.v);
        geaendert(true);
      }));
      feldElemente.push({ def: f, wrap });
      return wrap;
    }
    const inputmode = f.typ === 'text' ? 'text' : (f.typ === 'takt' ? 'decimal' : 'decimal');
    wrap.innerHTML = `<span>${f.l}</span><div class="inp"><input type="text" inputmode="${inputmode}" ${f.ph ? `placeholder="${f.ph}"` : ''} autocomplete="off">${f.u ? `<em>${f.u}</em>` : ''}</div>${f.hint ? `<small>${f.hint}</small>` : ''}`;
    const inp = wrap.querySelector('input');
    if (f.typ === 'text') {
      inp.addEventListener('input', () => { setz(zustand.daten, f.p, inp.value); geaendert(false); });
    } else {
      inp.addEventListener('input', () => {
        const v = f.typ === 'takt' ? C.parseTaktzeit(inp.value) : F.parse(inp.value);
        const gueltig = Number.isFinite(v) && v >= 0;
        wrap.classList.toggle('fehler', !gueltig && inp.value.trim() !== '');
        if (gueltig) { setz(zustand.daten, f.p, v); geaendert(false); }
      });
      inp.addEventListener('change', () => { wrap.classList.remove('fehler'); zeigeWert(f, inp); });
      inp.addEventListener('focus', () => inp.select());
    }
    feldElemente.push({ def: f, wrap, input: inp });
    return wrap;
  }

  function zeigeWert(f, inp) {
    const v = hol(zustand.daten, f.p);
    if (f.typ === 'text') inp.value = v ?? '';
    else if (f.typ === 'takt') inp.value = C.formatTaktzeit(v);
    else inp.value = F.zahl(v, f.d);
  }

  /** Alle Felder aus dem Zustand befüllen und Sichtbarkeit setzen */
  function fuelleFormular() {
    feldElemente.forEach(({ def, input }) => {
      if (def.typ === 'check') input.checked = !!hol(zustand.daten, def.p);
      else if (input && document.activeElement !== input) zeigeWert(def, input);
    });
    aktualisiereSichtbarkeit();
  }

  function aktualisiereSichtbarkeit() {
    const s = zustand.daten;
    feldElemente.forEach(({ def, wrap }) => {
      wrap.hidden = def.show ? !def.show(s) : false;
      if (def.typ === 'seg') {
        const akt = String(hol(s, def.p));
        wrap.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === akt)));
      }
    });
    infoElemente.forEach(({ def, node }) => { node.hidden = def.show ? !def.show(s) : false; });
  }

  /* ---------------- Rechnen & Ausgeben ---------------- */
  let speicherTimer;
  function geaendert(strukturell) {
    if (strukturell) aktualisiereSichtbarkeit();
    rechne();
    clearTimeout(speicherTimer);
    speicherTimer = setTimeout(() => S.setzeAktuell(zustand.id, zustand.daten), 300);
  }

  function rechne() {
    const s = zustand.daten;
    ergebnis = C.berechne(s);
    const r = ergebnis;
    infoElemente.forEach(({ def, node }) => { node.innerHTML = def.text(s, r); });
    $('#szenarioTitel').textContent = szenarioName(s) + (zustand.id ? '' : ' (nicht gespeichert)');
    $('#praesKunde').textContent = s.meta.kunde;
    $('#praesTeil').textContent = [s.meta.teilName, s.meta.maschine].filter(Boolean).join(' · ');
    $('#kpis').innerHTML = kpiHtml(r, s);
    $('#hinweise').innerHTML = hinweisHtml(r);
    zeichneChart();
    $('#nebenKpis').innerHTML = nebenHtml(r, s);
    const lb = $('#leasingBox');
    lb.hidden = !r.leasing;
    if (r.leasing) lb.innerHTML = leasingHtml(r);
    $('#detailTabellen').innerHTML = detailHtml(r, s);
    $('#mobilbar').innerHTML =
      `<div><span>Teil neu</span><b>${F.eur(r.kNeu)}</b></div>` +
      `<div><span>Einsparung/J.</span><b>${F.eur(r.einsparungJahr, 0)}</b></div>` +
      `<div><span>Amortisation</span><b>${amortText(r)}</b></div>`;
  }

  const amortText = (r) => (Number.isFinite(r.amortisationMonate) ? F.zahl(r.amortisationMonate, 1) + ' Mon.' : '–');

  function kpiHtml(r, s) {
    const heuteLabel = s.heute.modus === 'fremd' ? 'Zukauf' : 'heute';
    const diff = r.kHeute > 0 ? (r.kNeu - r.kHeute) / r.kHeute : NaN;
    const amort = Number.isFinite(r.amortisationMonate)
      ? `${F.zahl(r.amortisationMonate, 1)}<small> Monate</small>` : '<small>keine</small>';
    return `
      <div class="kpi kpi-teil">
        <div class="kpi-label">Kosten pro Teil</div>
        <div class="kpi-wert">${F.eur(r.kNeu)}</div>
        <div class="kpi-sub">${heuteLabel} ${F.eur(r.kHeute)}${Number.isFinite(diff) ? ` · <b>${diff <= 0 ? '−' : '+'}${F.pct(Math.abs(diff))}</b>` : ''}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Einsparung pro Jahr</div>
        <div class="kpi-wert ${r.einsparungJahr < 0 ? 'neg' : ''}">${F.eur(r.einsparungJahr, 0)}</div>
        <div class="kpi-sub">${F.zahl(r.N)} Teile × ${F.eur(r.deltaTeil)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Amortisation</div>
        <div class="kpi-wert">${amort}</div>
        <div class="kpi-sub">${Number.isFinite(r.amortisationMonate) ? '≈ ' + F.zahl(r.amortisationMonate / 12, 1) + ' Jahre' : 'kein positiver Rückfluss'}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">ROI</div>
        <div class="kpi-wert ${r.roiProzent < 0 ? 'neg' : ''}">${F.zahl(r.roiProzent, 0)}<small> %</small></div>
        <div class="kpi-sub">über ${F.zahl(r.jahre)} Jahre · ${F.zahl(r.roiProJahrProzent, 0)} % p. a.</div>
      </div>`;
  }

  function hinweisHtml(r) {
    const h = r.hinweise.map((t) => `<p class="warn"><span aria-hidden="true">⚠</span> ${t}</p>`);
    if (r.auslastungNeu > 0 && r.auslastungNeu < 0.85) {
      h.push(`<p class="info-hinweis">Dieses Teil lastet die neue Maschine zu <b>${F.pct(r.auslastungNeu)}</b> aus – ` +
        `<b>${F.zahl(r.freieStundenNeu)} h/Jahr</b> bleiben frei für weitere Aufträge. Amortisation und ROI rechnen nur mit diesem Teil.</p>`);
    }
    return h.join('');
  }

  function nebenHtml(r, s) {
    const st = (label, wert, sub = '') => `<div class="stat"><span>${label}</span><b>${wert}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    const masch = s.heute.modus === 'maschine';
    return [
      st('Break-even nach', Number.isFinite(r.breakEvenTeile) ? F.zahl(r.breakEvenTeile) + ' Teilen' : '–'),
      st('Mindeststückzahl', Number.isFinite(r.mindestStueckJahr) ? F.zahl(r.mindestStueckJahr) + ' Stk/Jahr' : '–', `für Amortisation in ${F.zahl(r.jahre)} Jahren`),
      st('Stundensatz neu', F.eur(r.neu.gesamtH) + '/h', masch ? `heute ${F.eur(r.satzHeute)}/h` : 'inkl. Lohnanteil'),
      masch ? st('Frei gewordene Stunden', F.zahl(r.gesparteStunden) + ' h/Jahr', `Maschinenzeit ${F.zahl(r.stundenNeu)} h statt ${F.zahl(r.stundenHeute)} h`)
        : st('Maschinenzeit neu', F.zahl(r.stundenNeu) + ' h/Jahr', `Auslastung ${F.pct(r.auslastungNeu)}`),
      masch ? st('Kapazität', F.zahl(r.maxTeileNeu) + ' Teile/Jahr', `${r.kapazitaetsgewinnTeile >= 0 ? '+' : ''}${F.zahl(r.kapazitaetsgewinnTeile)} gegenüber heute`)
        : st('Kapazität', F.zahl(r.maxTeileNeu) + ' Teile/Jahr', 'bei Vollauslastung'),
      st('Auslastung durch dieses Teil', F.pct(r.auslastungNeu), `von ${F.zahl(r.T)} h Nutzungszeit`),
    ].join('');
  }

  function leasingHtml(r) {
    const L = r.leasing;
    return `<h2>Leasing</h2><div class="nebenkpis-innen">
      <div class="stat"><span>Leasingrate</span><b>${F.eur(L.rateMonat)}/Monat</b><small>${F.zahl(L.laufzeitMonate)} Monate · Summe ${F.eur(L.summeRaten, 0)}</small></div>
      <div class="stat"><span>Stundensatz bei Leasing</span><b>${F.eur(L.gesamtH)}/h</b><small>Rate statt Abschreibung + Zinsen</small></div>
      <div class="stat"><span>Kosten pro Teil bei Leasing</span><b>${F.eur(L.kostenTeil)}</b></div>
      <div class="stat"><span>Monatlicher Vorteil</span><b class="${L.ueberschussMonat < 0 ? 'neg' : ''}">${F.eur(L.ueberschussMonat, 0)}</b><small>Einsparung/Monat, Rate anteilig bereits abgezogen</small></div>
    </div>`;
  }

  function detailHtml(r, s) {
    const n = r.neu, inv = n.investition, b = s.betrieb;
    const hd = r.heuteDetail;
    const hCol = (wert) => (hd ? `<td>${wert}</td>` : '');
    const kopfH = hd ? '<th>Heute €/h</th>' : '';
    const zeile = (l, g, jahr, h, hh = '', cls = '') => `<tr class="${cls}"><td>${l}</td><td class="grundlage">${g}</td><td>${jahr}</td><td>${h}</td>${hCol(hh)}</tr>`;
    const tab1 = `<h3>Maschinenstundensatz (in Anlehnung an VDI 3258)</h3>
      <div class="tabwrap"><table class="tab">
      <thead><tr><th>Posten</th><th class="grundlage">Grundlage</th><th>€/Jahr</th><th>Neu €/h</th>${kopfH}</tr></thead><tbody>
      ${zeile('Kalk. Abschreibung', `(${F.eur(inv.summe, 0)} − ${F.eur(inv.restwert, 0)}) / ${F.zahl(inv.jahre)} J.`, F.eur(inv.afaJahr, 0), F.fix(n.afaH), hd && F.fix(hd.afaH))}
      ${zeile('Kalk. Zinsen', `(${F.eur(inv.summe, 0)} + ${F.eur(inv.restwert, 0)}) / 2 × ${F.zahl(s.inv.zinsProzent, 2)} %`, F.eur(inv.zinsenJahr, 0), F.fix(n.zinsH), hd && F.fix(hd.zinsH))}
      ${zeile('Raumkosten', `${F.zahl(b.flaecheM2, 1)} m² × ${F.eur(b.kostenM2Jahr)}`, F.eur(n.raumJahr, 0), F.fix(n.raumH), hd && F.fix(hd.raumH))}
      ${zeile('Instandhaltung', `${F.eur(inv.kaufpreis, 0)} × ${F.zahl(b.wartungProzent, 1)} %`, F.eur(n.instandJahr, 0), F.fix(n.instandH), hd && F.fix(hd.instandH))}
      ${zeile('Fixkosten', `÷ ${F.zahl(r.T)} h Nutzungszeit`, F.eur(n.fixJahr, 0), F.fix(n.afaH + n.zinsH + n.raumH + n.instandH), hd && F.fix(hd.afaH + hd.zinsH + hd.raumH + hd.instandH), 'summe')}
      ${zeile('Energie', `${F.zahl(b.anschlussKW, 1)} kW × ${F.zahl(b.auslastungProzent)} % × ${F.zahl(b.strompreisKWh, 3)} €/kWh`, '', F.fix(n.energieH), hd && F.fix(hd.energieH))}
      ${zeile('Werkzeug + KSS', 'Eingabe', '', F.fix(n.werkzeugH), hd && F.fix(hd.werkzeugH))}
      ${zeile('Maschinenstundensatz ohne Lohn', '', '', F.fix(n.maschineH), hd && F.fix(hd.maschineH), 'summe')}
      ${zeile('Lohnanteil', `${F.eur(b.lohnH)} / ${F.zahl(b.maschinenJeBediener, 1)} Masch. × ${F.pct(r.T ? n.zeit.bemannt / r.T : 0)} bemannt`, '', F.fix(n.lohnH), hd && F.fix(hd.lohnH))}
      ${zeile('Stundensatz gesamt', '', '', F.fix(n.gesamtH), hd && F.fix(hd.gesamtH), 'total')}
      </tbody></table></div>
      <p class="klein">Nutzungszeit neu: ${F.zahl(s.einsatz.tage)} Tage × ${s.einsatz.schichten} Schicht(en) × ${F.zahl(s.einsatz.stundenProSchicht, 1)} h` +
      (s.einsatz.mannlosStundenTag ? ` + ${F.zahl(s.einsatz.tage)} × ${F.zahl(s.einsatz.mannlosStundenTag, 1)} h mannlos` : '') +
      ` × ${F.zahl(s.einsatz.oeeProzent)} % OEE = ${F.zahl(r.T)} h/Jahr.</p>`;

    const masch = s.heute.modus === 'maschine';
    const min = (h) => F.fix(h * 60, 2) + ' min';
    const z2 = (l, a, bb, cls = '') => `<tr class="${cls}"><td>${l}</td><td>${a}</td><td>${bb}</td></tr>`;
    const tab2 = `<h3>Kosten pro Teil</h3><div class="tabwrap"><table class="tab">
      <thead><tr><th></th><th>Neu</th><th>${masch ? 'Heute' : 'Zukauf'}</th></tr></thead><tbody>
      ${z2('Taktzeit', C.formatTaktzeit(s.teil.taktSek) + ' min', masch ? C.formatTaktzeit(s.heute.taktSek) + ' min' : '–')}
      ${z2('Rüstanteil pro Teil', `${F.zahl(s.teil.ruestMin)} min / ${F.zahl(s.teil.los)} = ${F.fix(s.teil.ruestMin / Math.max(s.teil.los, 1), 3)} min`, masch ? `${F.zahl(s.heute.ruestMin)} min / ${F.zahl(s.teil.los)} = ${F.fix(s.heute.ruestMin / Math.max(s.teil.los, 1), 3)} min` : '–')}
      ${z2('Zeit pro Teil', min(r.tNeu), masch ? min(r.tHeute) : '–')}
      ${z2('× Stundensatz', F.eur(n.gesamtH) + '/h', masch ? F.eur(r.satzHeute) + '/h' : '–')}
      ${z2('= Fertigungskosten', F.eur(r.tNeu * n.gesamtH, 3), masch ? F.eur(r.tHeute * r.satzHeute, 3) : '–')}
      ${z2('+ Material', F.eur(s.teil.materialTeil), masch ? F.eur(s.teil.materialTeil) : 'im Preis')}
      ${z2('Kosten pro Teil', F.eur(r.kNeu, 3), F.eur(r.kHeute, 3), 'total')}
      ${z2('Kosten pro Jahr', F.eur(r.kNeu * r.N, 0), F.eur(r.kHeute * r.N, 0))}
      </tbody></table></div>`;

    const z1 = (l, g, w, cls = '') => `<tr class="${cls}"><td>${l}</td><td class="grundlage">${g}</td><td>${w}</td></tr>`;
    const tab3 = `<h3>Wirtschaftlichkeit</h3><div class="tabwrap"><table class="tab">
      <tbody>
      ${z1('Einsparung pro Teil', 'k heute − k neu', F.eur(r.deltaTeil, 3))}
      ${z1('Einsparung pro Jahr', `${F.zahl(r.N)} Stk × Einsparung/Teil`, F.eur(r.einsparungJahr, 0), 'summe')}
      ${z1('+ Abschreibungsanteil', `${F.zahl(r.N)} × ${min(r.tNeu)} × ${F.fix(n.afaH)} €/h (nicht zahlungswirksam)`, F.eur(r.N * r.afaAnteilTeil, 0))}
      ${z1('Rückfluss pro Jahr', '', F.eur(r.rueckflussJahr, 0), 'summe')}
      ${z1('Amortisation', `${F.eur(r.I, 0)} / Rückfluss × 12`, amortText(r))}
      ${z1('Ergebnis über Nutzungsdauer', `Rückfluss × ${F.zahl(r.jahre)} J. + Restwert − Investition`, F.eur(r.gewinnNutzungsdauer, 0))}
      ${z1('ROI', 'Ergebnis / Investition', F.zahl(r.roiProzent, 1) + ' %', 'total')}
      ${z1('Break-even', 'Investition / Rückfluss pro Teil', Number.isFinite(r.breakEvenTeile) ? F.zahl(r.breakEvenTeile) + ' Teile' : '–')}
      </tbody></table></div>`;

    const z = C.zeitreihe(r);
    const zeilen = [];
    for (let j = 0; j <= z.jahre; j++) {
      const p = z.punkte[j * 12];
      zeilen.push(`<tr><td>${j === 0 ? 'Start' : 'Jahr ' + j}</td><td>${F.eur(p.kumHeute, 0)}</td><td>${F.eur(p.kumNeu, 0)}</td><td class="${p.cashflow < 0 ? 'neg' : ''}">${F.eur(p.cashflow, 0)}</td></tr>`);
    }
    const tab4 = `<h3>Werte zum Diagramm</h3><div class="tabwrap"><table class="tab">
      <thead><tr><th></th><th>Kum. Kosten heute</th><th>Kum. Kosten neu</th><th>Kum. Cashflow</th></tr></thead>
      <tbody>${zeilen.join('')}</tbody></table></div>
      <p class="klein">Kosten neu = Investition + laufende Kosten (ohne Abschreibung). Der Restwert ist im ROI enthalten, nicht in der Kurve.</p>`;
    return tab1 + tab2 + tab3 + tab4;
  }

  /* ---------------- Diagramm ---------------- */
  function chartOptionen(r, s) {
    const z = C.zeitreihe(r);
    const marker = z.breakEvenMonat != null
      ? { monat: z.breakEvenMonat, text: `Break-even nach ${F.zahl(z.breakEvenMonat, 1)} Monaten` } : null;
    if (chartModus === 'cashflow') {
      return { jahre: z.jahre, titel: 'Kumulierter Cashflow', marker,
        lines: [{ label: 'Kum. Cashflow', color: FARBE_NEU, values: z.punkte.map((p) => p.cashflow) }] };
    }
    return { jahre: z.jahre, titel: 'Kumulierte Kosten', marker,
      lines: [
        { label: s.heute.modus === 'fremd' ? 'Heute (Zukauf)' : 'Heute', color: FARBE_HEUTE, values: z.punkte.map((p) => p.kumHeute) },
        { label: 'Neu (EMCO)', color: FARBE_NEU, values: z.punkte.map((p) => p.kumNeu) },
      ] };
  }
  function zeichneChart() {
    if (!ergebnis) return;
    $('#chartTitel').textContent = chartModus === 'cashflow' ? 'Kumulierter Cashflow' : 'Kumulierte Kosten';
    EmcoChart.render($('#chart'), chartOptionen(ergebnis, zustand.daten));
  }
  document.querySelectorAll('[data-chart]').forEach((b) => b.addEventListener('click', () => {
    chartModus = b.dataset.chart;
    document.querySelectorAll('[data-chart]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    zeichneChart();
  }));

  /* ---------------- Szenarien ---------------- */
  function toast(text) {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = text; t.classList.add('zeigen');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('zeigen'), 1800);
  }
  function lade(id, daten) {
    zustand = { id, daten: ergaenze(S.kopie(daten)) };
    fuelleFormular();
    geaendert(true);
  }
  function speichern() {
    const e = S.speichere(zustand.id, szenarioName(zustand.daten), zustand.daten);
    zustand.id = e.id;
    S.setzeAktuell(zustand.id, zustand.daten);
    rechne();
    toast('Gespeichert: ' + e.name);
  }
  $('#btnSpeichern').addEventListener('click', speichern);

  const dlgSz = $('#dlgSzenarien');
  function zeigeListe() {
    const ul = $('#szenarioListe');
    const alle = S.alle();
    if (!alle.length) { ul.innerHTML = '<li class="leer">Noch keine Szenarien gespeichert.</li>'; return; }
    ul.innerHTML = alle.map((e) => `
      <li class="${e.id === zustand.id ? 'aktiv' : ''}">
        <div><b>${esc(e.name)}</b><small>${new Date(e.gespeichert).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</small></div>
        <div class="liste-btns">
          <button type="button" class="btn" data-a="laden" data-id="${e.id}">Laden</button>
          <button type="button" class="btn" data-a="dup" data-id="${e.id}">Duplizieren</button>
          <button type="button" class="btn btn-weg" data-a="weg" data-id="${e.id}" aria-label="Löschen">Löschen</button>
        </div>
      </li>`).join('');
  }
  $('#szenarioListe').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-a]');
    if (!b) return;
    const e = S.hole(b.dataset.id);
    if (!e) return;
    if (b.dataset.a === 'laden') { lade(e.id, e.daten); dlgSz.close(); toast('Geladen: ' + e.name); }
    if (b.dataset.a === 'dup') { dupliziere(e.daten); zeigeListe(); }
    if (b.dataset.a === 'weg' && confirm(`„${e.name}“ löschen?`)) {
      S.loesche(e.id);
      if (zustand.id === e.id) { zustand.id = null; rechne(); }
      zeigeListe();
    }
  });
  function dupliziere(daten) {
    const d = S.kopie(daten);
    d.meta.variante = (d.meta.variante ? d.meta.variante + ' ' : '') + '(Kopie)';
    const e = S.speichere(null, szenarioName(d), d);
    lade(e.id, e.daten);
    toast('Kopie angelegt – Variante umbenennen nicht vergessen');
  }
  $('#btnSzenarien').addEventListener('click', () => { zeigeListe(); dlgSz.showModal(); });
  $('#btnNeu').addEventListener('click', () => { lade(null, EmcoDefaults.defaultSzenario()); dlgSz.close(); toast('Neues Szenario mit Standardwerten'); });
  $('#btnDuplizieren').addEventListener('click', () => { dupliziere(zustand.daten); zeigeListe(); });

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------- Vergleich ---------------- */
  function vergleichQuellen() {
    return [{ id: '__aktuell', name: 'Aktuelle Eingaben: ' + szenarioName(zustand.daten), daten: zustand.daten }, ...S.alle()];
  }
  function oeffneVergleich() {
    const q = vergleichQuellen();
    const opts = q.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('');
    const a = $('#vglA'), b = $('#vglB');
    const altA = a.value, altB = b.value;
    a.innerHTML = opts; b.innerHTML = opts;
    a.value = q.some((e) => e.id === altA) ? altA : q[0].id;
    b.value = q.some((e) => e.id === altB) ? altB : (q[1] || q[0]).id;
    $('#viewRechner').hidden = true; $('#viewVergleich').hidden = false;
    document.body.classList.add('im-vergleich');
    zeichneVergleich();
  }
  function schliesseVergleich() {
    $('#viewRechner').hidden = false; $('#viewVergleich').hidden = true;
    document.body.classList.remove('im-vergleich');
    zeichneChart();
  }
  function zeichneVergleich() {
    const q = vergleichQuellen();
    const A = q.find((e) => e.id === $('#vglA').value), B = q.find((e) => e.id === $('#vglB').value);
    if (!A || !B) return;
    const sa = ergaenze(S.kopie(A.daten)), sb = ergaenze(S.kopie(B.daten));
    const ra = C.berechne(sa), rb = C.berechne(sb);
    const zeile = (l, fa, fb, fmt, besser) => {
      const d = fb - fa;
      let cls = '';
      if (besser && Number.isFinite(d) && Math.abs(d) > 1e-9) cls = (besser === 'hoch' ? d > 0 : d < 0) ? 'gut' : 'schlecht';
      return `<tr><td>${l}</td><td>${fmt(fa)}</td><td>${fmt(fb)}</td><td class="${cls}">${Number.isFinite(d) ? (d > 0 ? '+' : '') + fmt(d) : '–'}</td></tr>`;
    };
    const txt = (l, a, b) => `<tr><td>${l}</td><td>${esc(a)}</td><td>${esc(b)}</td><td></td></tr>`;
    const eur0 = (v) => F.eur(v, 0), eur2 = (v) => F.eur(v), mon = (v) => (Number.isFinite(v) ? F.zahl(v, 1) + ' Mon.' : '–');
    const pct = (v) => F.zahl(v, 0) + ' %', std = (v) => F.zahl(v) + ' h', stk = (v) => F.zahl(v);
    $('#vglTabelle').innerHTML = `<div class="tabwrap"><table class="tab vgl">
      <thead><tr><th></th><th><i class="dot" style="background:${FARBE_NEU}"></i>A</th><th><i class="dot" style="background:${FARBE_HEUTE}"></i>B</th><th>B − A</th></tr></thead><tbody>
      ${txt('Szenario', szenarioName(sa), szenarioName(sb))}
      ${txt('Maschine', sa.meta.maschine, sb.meta.maschine)}
      ${zeile('Investition', ra.I, rb.I, eur0, 'tief')}
      ${zeile('Nutzungszeit', ra.T, rb.T, std, 'hoch')}
      ${zeile('Stundensatz neu', ra.neu.gesamtH, rb.neu.gesamtH, eur2, 'tief')}
      ${zeile('Kosten pro Teil neu', ra.kNeu, rb.kNeu, eur2, 'tief')}
      ${zeile('Kosten pro Teil heute', ra.kHeute, rb.kHeute, eur2)}
      ${zeile('Einsparung pro Jahr', ra.einsparungJahr, rb.einsparungJahr, eur0, 'hoch')}
      ${zeile('Rückfluss pro Jahr', ra.rueckflussJahr, rb.rueckflussJahr, eur0, 'hoch')}
      ${zeile('Amortisation', ra.amortisationMonate, rb.amortisationMonate, mon, 'tief')}
      ${zeile('ROI', ra.roiProzent, rb.roiProzent, pct, 'hoch')}
      ${zeile('Break-even (Teile)', ra.breakEvenTeile, rb.breakEvenTeile, stk, 'tief')}
      ${zeile('Kapazität (Teile/Jahr)', ra.maxTeileNeu, rb.maxTeileNeu, stk, 'hoch')}
      </tbody></table></div>`;
    // Kumulierter Cashflow beider Szenarien über denselben Zeitraum
    const za = C.zeitreihe(ra), zb = C.zeitreihe(rb);
    const jahre = Math.max(za.jahre, zb.jahre);
    const reihe = (r) => Array.from({ length: jahre * 12 + 1 }, (_, m) => -r.I + r.rueckflussJahr * m / 12);
    EmcoChart.render($('#vglChart'), { jahre, titel: 'Kumulierter Cashflow A und B', lines: [
      { label: 'A', color: FARBE_NEU, values: reihe(ra) },
      { label: 'B', color: FARBE_HEUTE, values: reihe(rb) },
    ] });
  }
  $('#btnVergleich').addEventListener('click', oeffneVergleich);
  $('#btnVergleichZu').addEventListener('click', schliesseVergleich);
  $('#vglA').addEventListener('change', zeichneVergleich);
  $('#vglB').addEventListener('change', zeichneVergleich);

  /* ---------------- Präsentationsmodus ---------------- */
  function praesentation(an) {
    if (an && !$('#viewVergleich').hidden) schliesseVergleich();
    document.body.classList.toggle('praes', an);
    if (an) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    window.scrollTo(0, 0);
    requestAnimationFrame(zeichneChart);
  }
  $('#btnPraes').addEventListener('click', () => praesentation(true));
  $('#btnPraesEnde').addEventListener('click', () => praesentation(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('praes')) praesentation(false); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('praes')) praesentation(false); });

  /* ---------------- Einstellungen / Logo ---------------- */
  const dlgE = $('#dlgEinst');
  function zeigeProfil() {
    const p = S.profil();
    $('#profName').value = p.name || '';
    $('#profKontakt').value = p.kontakt || '';
    const img = $('#profLogoVorschau');
    img.hidden = !p.logo; if (p.logo) img.src = p.logo;
  }
  $('#btnEinst').addEventListener('click', () => { zeigeProfil(); dlgE.showModal(); });
  $('#profName').addEventListener('input', (e) => S.setzeProfil({ ...S.profil(), name: e.target.value }));
  $('#profKontakt').addEventListener('input', (e) => S.setzeProfil({ ...S.profil(), kontakt: e.target.value }));
  $('#profLogoWeg').addEventListener('click', () => { S.setzeProfil({ ...S.profil(), logo: '' }); $('#profLogo').value = ''; zeigeProfil(); });
  $('#profLogo').addEventListener('change', (e) => {
    const datei = e.target.files[0];
    if (!datei) return;
    const leser = new FileReader();
    leser.onload = () => {
      const img = new Image();
      img.onload = () => {
        // auf max. 600 × 200 px verkleinern, damit der Browserspeicher reicht
        const f = Math.min(1, 600 / img.width, 200 / img.height);
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * f); cv.height = Math.round(img.height * f);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        S.setzeProfil({ ...S.profil(), logo: cv.toDataURL('image/png') });
        zeigeProfil();
      };
      img.src = leser.result;
    };
    leser.readAsDataURL(datei);
  });

  /* ---------------- PDF-Kundenblatt ---------------- */
  function baueKundenblatt() {
    const s = zustand.daten, r = C.berechne(s), p = S.profil();
    const kb = $('#kundenblatt');
    const masch = s.heute.modus === 'maschine';
    const e = (l, w) => `<tr><td>${l}</td><td>${w}</td></tr>`;
    const heuteZeilen = masch
      ? e('Taktzeit / Rüstzeit heute', `${C.formatTaktzeit(s.heute.taktSek)} min / ${F.zahl(s.heute.ruestMin)} min`) + e('Stundensatz heute', F.eur(r.satzHeute) + '/h')
      : e('Einkaufspreis heute', F.eur(s.heute.preisFremd) + ' pro Teil');
    kb.innerHTML = `
      <header class="kb-kopf">
        <div class="kb-logo">${p.logo ? `<img src="${p.logo}" alt="Logo">` : ''}</div>
        <div class="kb-titel">
          <h1>Wirtschaftlichkeitsbetrachtung</h1>
          <div class="kb-meta">
            <div><span>Kunde</span><b>${esc(s.meta.kunde)}</b></div>
            <div><span>Werkstück</span><b>${esc(s.meta.teilName)}${s.meta.variante ? ' · ' + esc(s.meta.variante) : ''}</b></div>
            <div><span>Maschine</span><b>${esc(s.meta.maschine)}</b></div>
            <div><span>Datum</span><b>${new Date().toLocaleDateString('de-DE')}</b></div>
            ${p.name ? `<div><span>Ansprechpartner</span><b>${esc(p.name)}${p.kontakt ? ' · ' + esc(p.kontakt) : ''}</b></div>` : ''}
          </div>
        </div>
      </header>
      <div class="kpis kb-kpis">${kpiHtml(r, s)}</div>
      <div class="kb-chart"><h2>Kumulierte Kosten: heute gegenüber neu</h2><div id="kbChart"></div></div>
      <div class="kb-spalten">
        <div><h2>Annahmen</h2><table class="kb-tab">
          ${e('Investition (Maschine, Zubehör, Installation)', F.eur(r.I, 0))}
          ${e('Abschreibung / Zins / Restwert', `${F.zahl(s.inv.jahre)} Jahre / ${F.zahl(s.inv.zinsProzent, 2)} % / ${F.eur(s.inv.restwert, 0)}`)}
          ${e('Schichtmodell', `${s.einsatz.schichten} × ${F.zahl(s.einsatz.stundenProSchicht, 1)} h, ${F.zahl(s.einsatz.tage)} Tage` + (s.einsatz.mannlosStundenTag ? `, +${F.zahl(s.einsatz.mannlosStundenTag, 1)} h mannlos/Tag` : ''))}
          ${e('OEE / Nutzungszeit', `${F.zahl(s.einsatz.oeeProzent)} % / ${F.zahl(r.T)} h/Jahr`)}
          ${e('Lohn / Mehrmaschinenbedienung', `${F.eur(s.betrieb.lohnH)}/h / ${F.zahl(s.betrieb.maschinenJeBediener, 1)} Masch.`)}
          ${e('Energie / Werkzeug + KSS', `${F.zahl(s.betrieb.anschlussKW, 1)} kW × ${F.zahl(s.betrieb.auslastungProzent)} % × ${F.zahl(s.betrieb.strompreisKWh, 3)} €/kWh / ${F.eur(s.betrieb.werkzeugKssH)}/h`)}
          ${e('Taktzeit / Rüstzeit / Los', `${C.formatTaktzeit(s.teil.taktSek)} min / ${F.zahl(s.teil.ruestMin)} min / ${F.zahl(s.teil.los)} Stk`)}
          ${e('Jahresstückzahl / Material', `${F.zahl(s.teil.stueckJahr)} Stk / ${F.eur(s.teil.materialTeil)}`)}
          ${heuteZeilen}
        </table></div>
        <div><h2>Ergebnisse</h2><table class="kb-tab">
          ${e('Maschinenstundensatz neu', F.eur(r.neu.gesamtH) + '/h')}
          ${e('Rückfluss pro Jahr', F.eur(r.rueckflussJahr, 0))}
          ${e('Break-even', Number.isFinite(r.breakEvenTeile) ? 'nach ' + F.zahl(r.breakEvenTeile) + ' Teilen' : '–')}
          ${e('Ergebnis über Nutzungsdauer', F.eur(r.gewinnNutzungsdauer, 0))}
          ${masch ? e('Frei gewordene Maschinenstunden', F.zahl(r.gesparteStunden) + ' h/Jahr') : e('Maschinenstunden neu', F.zahl(r.stundenNeu) + ' h/Jahr')}
          ${e('Kapazität neu', F.zahl(r.maxTeileNeu) + ' Teile/Jahr' + (masch ? ` (heute ${F.zahl(r.maxTeileHeute)})` : ''))}
          ${e('Auslastung durch dieses Teil', F.pct(r.auslastungNeu))}
          ${r.leasing ? e('Leasing', `${F.eur(r.leasing.rateMonat)}/Monat, ${F.zahl(r.leasing.laufzeitMonate)} Mon. → ${F.eur(r.leasing.kostenTeil)}/Teil`) : ''}
        </table></div>
      </div>
      ${s.meta.notiz ? `<p class="kb-notiz">${esc(s.meta.notiz)}</p>` : ''}
      <footer class="kb-fuss"><b>Unverbindliche Beispielrechnung.</b> Alle Beträge netto. Grundlage sind die oben genannten Annahmen und Angaben des Kunden; Maschinenstundensatz in Anlehnung an VDI 3258. Keine Zusicherung von Eigenschaften, Leistungen oder Einsparungen.</footer>`;
    const kopie = { ...chartOptionen(r, s) };
    if (chartModus === 'cashflow') { chartModus = 'kosten'; Object.assign(kopie, chartOptionen(r, s)); chartModus = 'cashflow'; }
    EmcoChart.render($('#kbChart'), { ...kopie, width: 700, height: 230, interactive: false });
  }
  window.addEventListener('beforeprint', baueKundenblatt);
  $('#btnPdf').addEventListener('click', () => { baueKundenblatt(); window.print(); });

  /* ---------------- Start ---------------- */
  baueFormular();
  const gespeichert = S.aktuell();
  if (gespeichert && gespeichert.daten) zustand = { id: gespeichert.id, daten: ergaenze(gespeichert.daten) };
  fuelleFormular();
  rechne();

  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => (document.body.classList.contains('im-vergleich') ? zeichneVergleich() : zeichneChart()), 150); });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();

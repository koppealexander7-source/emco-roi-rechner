/*
 * EMCO ROI- & Stückkostenrechner – Rechenkern
 * ===========================================
 *
 * Diese Datei enthält ALLE Formeln der App und sonst nichts (keine Oberfläche).
 * Sie läuft im Browser (als window.EmcoCalc) und in Node (für die Unit-Tests).
 *
 * Einheiten-Konventionen
 *   - Geld in Euro (netto), Zeiten intern in STUNDEN, außer wo der Name es sagt
 *     (…Sek = Sekunden, …Min = Minuten).
 *   - Prozentwerte werden als Prozentzahl eingegeben (5 = 5 %) und hier
 *     durch 100 geteilt.
 *
 * Grundidee (in Anlehnung an VDI 3258)
 *   1. Maschinenstundensatz = Fixkosten pro Jahr / Nutzungsstunden pro Jahr
 *                             + laufende Kosten pro Stunde (Energie, Werkzeug, Lohn)
 *   2. Kosten pro Teil      = Zeit pro Teil × Stundensatz + Material
 *   3. Wirtschaftlichkeit   = Vergleich mit "Heute" (alte Maschine oder Zukauf)
 *
 * Wichtige Annahme: Die Fixkosten werden auf die GEPLANTE Nutzungszeit verteilt
 * (Schichtmodell × OEE). Nicht für dieses Teil benötigte Maschinenzeit gilt als
 * frei für andere Aufträge. Amortisation und ROI berücksichtigen nur die
 * Einsparung bei diesem einen Teil – bei geringer Auslastung also vorsichtig.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EmcoCalc = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Zahl absichern: alles Ungültige wird 0. */
  const num = (v) => (Number.isFinite(+v) ? +v : 0);

  /** Division, die bei Nenner 0 "Unendlich" bzw. 0 liefert statt NaN. */
  const div = (a, b) => (b === 0 ? (a === 0 ? 0 : Infinity) : a / b);

  /* ------------------------------------------------------------------ */
  /* 1. Investition & kalkulatorische Kapitalkosten                      */
  /* ------------------------------------------------------------------ */

  /**
   * @param inv { kaufpreis, zubehoer, installation, jahre, zinsProzent, restwert }
   */
  function investition(inv) {
    const kaufpreis = num(inv.kaufpreis);
    // Investitionssumme I = Kaufpreis + Zubehör/Automation + Installation/Schulung
    const summe = kaufpreis + num(inv.zubehoer) + num(inv.installation);
    const jahre = Math.max(num(inv.jahre), 0);
    const restwert = num(inv.restwert);
    const zins = num(inv.zinsProzent) / 100;

    // Kalkulatorische Abschreibung (linear): A = (I − Restwert) / Nutzungsjahre
    const afaJahr = jahre > 0 ? (summe - restwert) / jahre : 0;

    // Kalkulatorische Zinsen auf das durchschnittlich gebundene Kapital:
    // Z = (I + Restwert) / 2 × Zinssatz
    const zinsenJahr = ((summe + restwert) / 2) * zins;

    return { kaufpreis, summe, jahre, restwert, afaJahr, zinsenJahr };
  }

  /* ------------------------------------------------------------------ */
  /* 2. Nutzungszeit aus dem Schichtmodell                               */
  /* ------------------------------------------------------------------ */

  /**
   * @param e { schichten, stundenProSchicht, tage, mannlosStundenTag, oeeProzent }
   * Rückgabe in Stunden pro Jahr (produktiv, also schon mit OEE bewertet).
   */
  function nutzungszeit(e) {
    const oee = num(e.oeeProzent) / 100;
    // Bemannte Laufzeit:  T_b = Arbeitstage × Schichten × h/Schicht × OEE
    const bemannt = num(e.tage) * num(e.schichten) * num(e.stundenProSchicht) * oee;
    // Mannlose Laufzeit (Geisterschicht): T_m = Arbeitstage × mannlose h/Tag × OEE
    const mannlos = num(e.tage) * num(e.mannlosStundenTag) * oee;
    // Gesamte Nutzungszeit T = T_b + T_m
    return { bemannt, mannlos, gesamt: bemannt + mannlos };
  }

  /* ------------------------------------------------------------------ */
  /* 3. Maschinenstundensatz (VDI 3258) inkl. Lohnanteil                 */
  /* ------------------------------------------------------------------ */

  /**
   * @param m { inv, betrieb, einsatz, leasing? }
   *   betrieb: { flaecheM2, kostenM2Jahr, anschlussKW, auslastungProzent,
   *              strompreisKWh, wartungProzent, werkzeugKssH, lohnH,
   *              maschinenJeBediener }
   *   leasing: { aktiv, modus: 'rate'|'faktor', rateMonat, faktorProzent, laufzeitMonate }
   */
  function stundensatz(m) {
    const inv = investition(m.inv);
    const t = nutzungszeit(m.einsatz);
    const b = m.betrieb;

    // Raumkosten/Jahr = Fläche × Kosten pro m² und Jahr
    const raumJahr = num(b.flaecheM2) * num(b.kostenM2Jahr);
    // Instandhaltung/Jahr = Kaufpreis × Wartungssatz
    const instandJahr = inv.kaufpreis * (num(b.wartungProzent) / 100);

    // Fixkosten pro Jahr (fallen an, egal wie viel die Maschine läuft)
    const fixJahr = inv.afaJahr + inv.zinsenJahr + raumJahr + instandJahr;

    // Umrechnung auf eine Nutzungsstunde
    const T = t.gesamt;
    const afaH = div(inv.afaJahr, T);
    const zinsH = div(inv.zinsenJahr, T);
    const raumH = div(raumJahr, T);
    const instandH = div(instandJahr, T);

    // Energie/h = Anschlussleistung × mittlere Auslastung × Strompreis
    const energieH = num(b.anschlussKW) * (num(b.auslastungProzent) / 100) * num(b.strompreisKWh);
    // Werkzeug & Kühlschmierstoff direkt als €/h
    const werkzeugH = num(b.werkzeugKssH);

    // Lohnanteil/h = Lohnsatz / Maschinen je Bediener × Anteil bemannter Zeit
    // (in mannlosen Stunden fällt kein Lohn an → Automation senkt den Satz)
    const mjb = Math.max(num(b.maschinenJeBediener), 1);
    const lohnH = T > 0 ? (num(b.lohnH) / mjb) * (t.bemannt / T) : 0;

    // Maschinenstundensatz ohne Lohn (klassisch VDI 3258) und mit Lohn
    const maschineH = afaH + zinsH + raumH + instandH + energieH + werkzeugH;
    const gesamtH = maschineH + lohnH;

    // Optional: Leasing ersetzt Abschreibung + Zinsen durch die Leasingrate
    let leasing = null;
    if (m.leasing && m.leasing.aktiv) {
      const L = m.leasing;
      // Monatsrate direkt oder über Leasingfaktor: Rate = I × Faktor %
      const rateMonat = L.modus === 'faktor' ? inv.summe * (num(L.faktorProzent) / 100) : num(L.rateMonat);
      const rateH = div(rateMonat * 12, T);
      leasing = {
        rateMonat,
        laufzeitMonate: num(L.laufzeitMonate),
        summeRaten: rateMonat * num(L.laufzeitMonate),
        rateH,
        gesamtH: gesamtH - afaH - zinsH + rateH,
      };
    }

    return {
      investition: inv,
      zeit: t,
      raumJahr,
      instandJahr,
      fixJahr,
      afaH, zinsH, raumH, instandH, energieH, werkzeugH, lohnH,
      maschineH,
      gesamtH,
      leasing,
    };
  }

  /* ------------------------------------------------------------------ */
  /* 4. Zeit und Kosten pro Teil                                         */
  /* ------------------------------------------------------------------ */

  /**
   * Zeit pro Teil in Stunden = (Taktzeit + Rüstzeit / Losgröße) / 60 min
   * @param taktSek Taktzeit in Sekunden, ruestMin Rüstzeit in Minuten, los Stück
   */
  function zeitProTeilH(taktSek, ruestMin, los) {
    const l = Math.max(num(los), 1);
    return (num(taktSek) / 60 + num(ruestMin) / l) / 60;
  }

  /** Kosten pro Teil = Zeit pro Teil × Stundensatz + Material */
  function kostenProTeil(zeitH, satzH, material) {
    return zeitH * satzH + num(material);
  }

  /** "3:05" → 185 Sekunden; "2,5" (ohne Doppelpunkt) → Minuten → 150 s. */
  function parseTaktzeit(text) {
    const s = String(text == null ? '' : text).trim().replace(',', '.');
    if (s === '') return 0;
    if (s.includes(':')) {
      const [m, sec] = s.split(':');
      return num(m) * 60 + num(sec);
    }
    return num(s) * 60;
  }

  /** 185 → "3:05" */
  function formatTaktzeit(sek) {
    const s = Math.round(num(sek));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  /* ------------------------------------------------------------------ */
  /* 5. Gesamtrechnung: neue Maschine gegen "Heute"                      */
  /* ------------------------------------------------------------------ */

  /**
   * @param s komplettes Szenario (siehe app.js → defaultSzenario)
   * @returns Objekt mit allen Ergebnissen; siehe Kommentare unten.
   */
  function berechne(s) {
    const neu = stundensatz({ inv: s.inv, betrieb: s.betrieb, einsatz: s.einsatz, leasing: s.leasing });
    const I = neu.investition.summe;
    const jahre = neu.investition.jahre;
    const N = Math.max(num(s.teil.stueckJahr), 0);
    const material = num(s.teil.materialTeil);

    // --- Neue Maschine -------------------------------------------------
    const tNeu = zeitProTeilH(s.teil.taktSek, s.teil.ruestMin, s.teil.los);
    const kNeu = kostenProTeil(tNeu, neu.gesamtH, material);
    const kNeuLeasing = neu.leasing ? kostenProTeil(tNeu, neu.leasing.gesamtH, material) : null;
    const T = neu.zeit.gesamt;

    // --- Heute ---------------------------------------------------------
    const h = s.heute;
    let kHeute, tHeute = null, satzHeute = null, THeute = null, heuteDetail = null;
    if (h.modus === 'fremd') {
      // Fremdvergabe: Einkaufspreis pro Teil (Material darin enthalten)
      kHeute = num(h.preisFremd);
    } else {
      tHeute = zeitProTeilH(h.taktSek, h.ruestMin, s.teil.los);
      if (h.satzModus === 'detail') {
        // Alte Maschine mit denselben Eingaben wie oben berechnen
        heuteDetail = stundensatz({ inv: h.inv, betrieb: h.betrieb, einsatz: h.einsatz });
        satzHeute = heuteDetail.gesamtH;
        THeute = heuteDetail.zeit.gesamt;
      } else {
        // Stundensatz direkt; Nutzungszeit = gleiches Schichtmodell, ohne
        // Geisterschicht, mit eigener OEE der alten Maschine
        satzHeute = num(h.satzH);
        THeute = nutzungszeit({ ...s.einsatz, mannlosStundenTag: 0, oeeProzent: h.oeeProzent }).gesamt;
      }
      kHeute = kostenProTeil(tHeute, satzHeute, material);
    }

    // --- Wirtschaftlichkeit -------------------------------------------
    // Differenz pro Teil (Vollkosten, inkl. kalk. Abschreibung und Zinsen)
    const deltaTeil = kHeute - kNeu;
    // Jährliche Einsparung E = Stückzahl × (k_heute − k_neu)
    const einsparungJahr = N * deltaTeil;

    // Rückfluss: Die Abschreibung ist kein Geldabfluss. Der im Teilepreis
    // enthaltene Abschreibungsanteil (Zeit/Teil × A/T) wird wieder addiert.
    const afaAnteilTeil = tNeu * neu.afaH;
    const rueckflussTeil = deltaTeil + afaAnteilTeil;
    const rueckflussJahr = N * rueckflussTeil;

    // Statische Amortisation in Monaten = I / Rückfluss pro Jahr × 12
    const amortisationMonate = rueckflussJahr > 0 ? (I / rueckflussJahr) * 12 : Infinity;

    // ROI über die Nutzungsdauer = (Rückfluss × Jahre + Restwert − I) / I
    const gewinnNutzungsdauer = rueckflussJahr * jahre + neu.investition.restwert - I;
    const roiProzent = I > 0 ? (gewinnNutzungsdauer / I) * 100 : 0;
    const roiProJahrProzent = jahre > 0 ? roiProzent / jahre : 0;

    // Break-even: nach wie vielen Teilen ist die Investition zurückverdient?
    const breakEvenTeile = rueckflussTeil > 0 ? I / rueckflussTeil : Infinity;
    // Mindeststückzahl pro Jahr, damit sich die Maschine innerhalb der
    // Nutzungsdauer rechnet (ROI ≥ 0): N_min = (I − Restwert) / (Jahre × Rückfluss/Teil)
    const mindestStueckJahr = rueckflussTeil > 0 && jahre > 0
      ? (I - neu.investition.restwert) / (jahre * rueckflussTeil)
      : Infinity;

    // --- Kapazität ----------------------------------------------------
    const stundenNeu = N * tNeu;                    // benötigte Maschinenstunden neu
    const stundenHeute = tHeute != null ? N * tHeute : null;
    const auslastungNeu = div(stundenNeu, T);       // Anteil dieses Teils an T
    const auslastungHeute = stundenHeute != null ? div(stundenHeute, THeute) : null;
    const freieStundenNeu = T - stundenNeu;         // Restkapazität neue Maschine
    const gesparteStunden = stundenHeute != null ? stundenHeute - stundenNeu : null;
    const maxTeileNeu = tNeu > 0 ? T / tNeu : 0;    // Teile/Jahr bei Vollauslastung
    const maxTeileHeute = tHeute ? THeute / tHeute : null;
    const kapazitaetsgewinnTeile = maxTeileHeute != null ? maxTeileNeu - maxTeileHeute : null;

    // --- Leasing ------------------------------------------------------
    let leasing = null;
    if (neu.leasing) {
      const einsparungLeasingJahr = N * (kHeute - kNeuLeasing);
      leasing = {
        ...neu.leasing,
        kostenTeil: kNeuLeasing,
        einsparungJahr: einsparungLeasingJahr,
        // Monatlicher Überschuss: Einsparung pro Monat, die Rate ist bereits
        // anteilig im Stundensatz (und damit im Teilepreis) enthalten
        ueberschussMonat: einsparungLeasingJahr / 12,
      };
    }

    // --- Warnungen ----------------------------------------------------
    const hinweise = [];
    if (T <= 0) hinweise.push('Keine Nutzungszeit: Schichtmodell oder OEE prüfen.');
    if (auslastungNeu > 1) hinweise.push('Die Jahresstückzahl übersteigt die Kapazität der neuen Maschine.');
    if (auslastungHeute != null && auslastungHeute > 1) hinweise.push('Die Jahresstückzahl übersteigt die heutige Kapazität.');
    if (deltaTeil < 0) hinweise.push('Die neue Maschine ist pro Teil teurer als heute.');

    return {
      neu, I, jahre, N,
      tNeu, kNeu, tHeute, satzHeute, kHeute, heuteDetail, THeute, T,
      deltaTeil, einsparungJahr,
      afaAnteilTeil, rueckflussTeil, rueckflussJahr,
      amortisationMonate, gewinnNutzungsdauer, roiProzent, roiProJahrProzent,
      breakEvenTeile, mindestStueckJahr,
      stundenNeu, stundenHeute, auslastungNeu, auslastungHeute,
      freieStundenNeu, gesparteStunden, maxTeileNeu, maxTeileHeute, kapazitaetsgewinnTeile,
      leasing, hinweise,
    };
  }

  /* ------------------------------------------------------------------ */
  /* 6. Zeitreihe für das Diagramm (monatlich)                           */
  /* ------------------------------------------------------------------ */

  /**
   * Liefert für Monat 0 … horizont:
   *   kumHeute : kumulierte Kosten heute           = N × k_heute × m/12
   *   kumNeu   : Investition + laufende Kosten neu = I + N × (k_neu − AfA-Anteil) × m/12
   *   cashflow : kumulierter Rückfluss             = −I + Rückfluss/Jahr × m/12
   * kumHeute und kumNeu schneiden sich genau bei der Amortisation.
   * Der Restwert ist im ROI enthalten, nicht in der Kurve.
   */
  function zeitreihe(r, maxJahre = 15) {
    let jahre = Math.max(r.jahre, 1);
    if (Number.isFinite(r.amortisationMonate)) {
      jahre = Math.max(jahre, Math.ceil(r.amortisationMonate / 12) + 1);
    }
    jahre = Math.min(jahre, maxJahre);
    const laufendNeuJahr = r.N * (r.kNeu - r.afaAnteilTeil);
    const heuteJahr = r.N * r.kHeute;
    const punkte = [];
    for (let m = 0; m <= jahre * 12; m++) {
      const j = m / 12;
      punkte.push({
        monat: m,
        kumHeute: heuteJahr * j,
        kumNeu: r.I + laufendNeuJahr * j,
        cashflow: -r.I + r.rueckflussJahr * j,
      });
    }
    return { jahre, punkte, breakEvenMonat: r.amortisationMonate <= jahre * 12 ? r.amortisationMonate : null };
  }

  return {
    investition, nutzungszeit, stundensatz,
    zeitProTeilH, kostenProTeil, parseTaktzeit, formatTaktzeit,
    berechne, zeitreihe,
  };
});

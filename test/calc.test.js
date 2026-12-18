/*
 * Unit-Tests für js/calc.js – starten mit:  node --test   (oder npm test)
 *
 * DURCHGERECHNETES BEISPIEL (= Standardwerte der App, zum Nachrechnen von Hand)
 * ---------------------------------------------------------------------------
 * Investition I   = 250.000 + 50.000 + 10.000                 = 310.000,00 €
 * Abschreibung A  = (310.000 − 30.000) / 8 Jahre               =  35.000,00 €/Jahr
 * Zinsen Z        = (310.000 + 30.000) / 2 × 5 %               =   8.500,00 €/Jahr
 * Raum            = 20 m² × 125 €/m²                           =   2.500,00 €/Jahr
 * Instandhaltung  = 250.000 × 4 %                              =  10.000,00 €/Jahr
 * Fixkosten                                                    =  56.000,00 €/Jahr
 * Nutzungszeit T  = 250 Tage × 2 Schichten × 8 h × 80 % OEE    =   3.200 h/Jahr
 *
 * Stundensatz:  Fixkosten 56.000 / 3.200 h                     =  17,50 €/h
 *             + Energie 20 kW × 50 % × 0,25 €/kWh              =   2,50 €/h
 *             + Werkzeug/KSS                                   =   4,00 €/h
 *             + Lohn 48 €/h / 2 Maschinen                      =  24,00 €/h
 *             = Stundensatz S                                  =  48,00 €/h
 *
 * Teil neu:   Takt 3:00 min + Rüsten 60 min / 500 Stk = 3,12 min = 0,052 h
 *             k_neu  = 0,052 h × 48 €/h + 5,00 € Material      =   7,496 €
 * Heute:      Takt 4:30 min + 120 min / 500 Stk = 4,74 min    = 0,079 h
 *             k_heute = 0,079 h × 60 €/h + 5,00 €              =   9,74 €
 *
 * Einsparung/Teil  = 9,74 − 7,496                              =   2,244 €
 * Einsparung/Jahr  = 40.000 × 2,244                            =  89.760,00 €
 * AfA-Anteil/Teil  = 0,052 h × (35.000 / 3.200) €/h            =   0,56875 €
 * Rückfluss/Teil   = 2,244 + 0,56875                           =   2,81275 €
 * Rückfluss/Jahr   = 40.000 × 2,81275                          = 112.510,00 €
 * Amortisation     = 310.000 / 112.510 × 12                    =  33,06 Monate
 * ROI (8 Jahre)    = (112.510 × 8 + 30.000 − 310.000) / 310.000 = 200,03 %
 * Break-even       = 310.000 / 2,81275                          = 110.212 Teile
 * Mindeststückzahl = (310.000 − 30.000) / (8 × 2,81275)        =  12.443 Stk/Jahr
 * Stunden neu      = 40.000 × 0,052                            =   2.080 h (65 %)
 * Stunden heute    = 40.000 × 0,079                            =   3.160 h
 * Gesparte Stunden                                             =   1.080 h
 * Max. Teile/Jahr  neu 3.200 / 0,052 = 61.538 ; heute 3.200 / 0,079 = 40.506
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/calc.js');
const { defaultSzenario } = require('../js/defaults.js');

/** Vergleich mit Toleranz (Gleitkomma) */
function nah(ist, soll, tol = 1e-6, text = '') {
  assert.ok(Math.abs(ist - soll) <= tol, `${text} erwartet ${soll}, erhalten ${ist}`);
}

test('Investition, Abschreibung und Zinsen', () => {
  const inv = C.investition(defaultSzenario().inv);
  assert.equal(inv.summe, 310000);
  assert.equal(inv.afaJahr, 35000);
  assert.equal(inv.zinsenJahr, 8500);
});

test('Nutzungszeit aus dem Schichtmodell', () => {
  const t = C.nutzungszeit(defaultSzenario().einsatz);
  nah(t.bemannt, 3200);
  nah(t.mannlos, 0);
  nah(t.gesamt, 3200);
});

test('Maschinenstundensatz – Aufbau nach VDI 3258', () => {
  const s = defaultSzenario();
  const st = C.stundensatz({ inv: s.inv, betrieb: s.betrieb, einsatz: s.einsatz });
  nah(st.fixJahr, 56000);
  nah(st.afaH, 10.9375);
  nah(st.zinsH, 2.65625);
  nah(st.raumH, 0.78125);
  nah(st.instandH, 3.125);
  nah(st.energieH, 2.5);
  nah(st.werkzeugH, 4);
  nah(st.lohnH, 24);
  nah(st.maschineH, 24);   // ohne Lohn
  nah(st.gesamtH, 48);     // mit Lohn
});

test('Zeit und Kosten pro Teil', () => {
  nah(C.zeitProTeilH(180, 60, 500), 0.052);
  nah(C.kostenProTeil(0.052, 48, 5), 7.496);
});

test('Gesamtrechnung – durchgerechnetes Beispiel', () => {
  const r = C.berechne(defaultSzenario());
  nah(r.kNeu, 7.496, 1e-9, 'Kosten/Teil neu');
  nah(r.kHeute, 9.74, 1e-9, 'Kosten/Teil heute');
  nah(r.deltaTeil, 2.244, 1e-9);
  nah(r.einsparungJahr, 89760, 1e-6, 'Einsparung/Jahr');
  nah(r.afaAnteilTeil, 0.56875, 1e-9);
  nah(r.rueckflussJahr, 112510, 1e-6, 'Rückfluss/Jahr');
  nah(r.amortisationMonate, 310000 / 112510 * 12, 1e-9);
  nah(r.amortisationMonate, 33.06, 0.01, 'Amortisation');
  nah(r.roiProzent, 200.03, 0.01, 'ROI');
  nah(r.breakEvenTeile, 110212.4, 0.1, 'Break-even');
  nah(r.mindestStueckJahr, 12443.3, 0.1, 'Mindeststückzahl');
  nah(r.stundenNeu, 2080, 1e-6);
  nah(r.stundenHeute, 3160, 1e-6);
  nah(r.gesparteStunden, 1080, 1e-6);
  nah(r.auslastungNeu, 0.65, 1e-9);
  nah(r.maxTeileNeu, 61538.46, 0.01);
  nah(r.maxTeileHeute, 40506.33, 0.01);
  assert.deepEqual(r.hinweise, []);
});

test('Geisterschicht senkt den Stundensatz (Fix- und Lohnanteil)', () => {
  const s = defaultSzenario();
  s.einsatz.mannlosStundenTag = 4;           // +250 × 4 × 80 % = 800 h mannlos
  const st = C.stundensatz({ inv: s.inv, betrieb: s.betrieb, einsatz: s.einsatz });
  nah(st.zeit.gesamt, 4000);
  nah(st.lohnH, 24 * 3200 / 4000);           // 19,20 €/h
  nah(st.afaH + st.zinsH + st.raumH + st.instandH, 56000 / 4000); // 14,00 €/h
  nah(st.gesamtH, 14 + 2.5 + 4 + 19.2);      // 39,70 €/h
});

test('Leasing über Leasingfaktor', () => {
  const s = defaultSzenario();
  s.leasing = { aktiv: true, modus: 'faktor', faktorProzent: 2, laufzeitMonate: 60 };
  const r = C.berechne(s);
  nah(r.leasing.rateMonat, 6200);                         // 310.000 × 2 %
  nah(r.leasing.rateH, 6200 * 12 / 3200);                 // 23,25 €/h
  nah(r.leasing.gesamtH, 48 - 10.9375 - 2.65625 + 23.25); // 57,65625 €/h
  nah(r.leasing.kostenTeil, 0.052 * 57.65625 + 5);
  nah(r.leasing.summeRaten, 372000);
});

test('Vergleich mit Fremdvergabe', () => {
  const s = defaultSzenario();
  s.heute.modus = 'fremd';
  s.heute.preisFremd = 9;
  const r = C.berechne(s);
  nah(r.kHeute, 9);
  nah(r.einsparungJahr, 40000 * (9 - 7.496));
  assert.equal(r.stundenHeute, null);
  assert.equal(r.kapazitaetsgewinnTeile, null);
});

test('Heute im Detailmodus (abgeschriebene Altmaschine)', () => {
  const s = defaultSzenario();
  s.heute.satzModus = 'detail';
  const r = C.berechne(s);
  // 250 × 2 × 8 × 65 % = 2.600 h; Raum 25 × 125 = 3.125 €/Jahr
  nah(r.THeute, 2600);
  // 3.125/2.600 + 25×0,5×0,25 + 5 + 48 = 1,2019… + 3,125 + 5 + 48
  nah(r.satzHeute, 3125 / 2600 + 3.125 + 5 + 48);
});

test('Keine Einsparung → keine Amortisation, Hinweis erscheint', () => {
  const s = defaultSzenario();
  s.heute.modus = 'fremd';
  s.heute.preisFremd = 5;
  const r = C.berechne(s);
  assert.equal(r.amortisationMonate, Infinity);
  assert.equal(r.breakEvenTeile, Infinity);
  assert.ok(r.hinweise.some((h) => h.includes('teurer')));
});

test('Zeitreihe: Kostenkurven schneiden sich bei der Amortisation', () => {
  const r = C.berechne(defaultSzenario());
  const z = C.zeitreihe(r);
  assert.equal(z.jahre, 8);
  const m = r.amortisationMonate / 12;
  const heute = r.N * r.kHeute * m;
  const neu = r.I + r.N * (r.kNeu - r.afaAnteilTeil) * m;
  nah(heute, neu, 1e-6);
  nah(z.punkte[0].cashflow, -310000);
  nah(z.punkte[12].cashflow, -310000 + 112510, 1e-6);
});

test('Taktzeit-Eingabe min:sek', () => {
  assert.equal(C.parseTaktzeit('3:05'), 185);
  assert.equal(C.parseTaktzeit('2,5'), 150);
  assert.equal(C.parseTaktzeit('0:45'), 45);
  assert.equal(C.formatTaktzeit(185), '3:05');
});

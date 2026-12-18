/*
 * Standardwerte für ein neues Szenario.
 * Sie entsprechen bewusst dem durchgerechneten Beispiel in test/calc.test.js
 * und in der README – so lässt sich die App beim ersten Öffnen von Hand prüfen.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EmcoDefaults = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function defaultSzenario() {
    return {
      meta: { kunde: 'Musterkunde GmbH', teilName: 'Flansch DN50', maschine: 'EMCO Drehzentrum mit Stangenlader', notiz: '' },
      inv: { kaufpreis: 250000, zubehoer: 50000, installation: 10000, jahre: 8, zinsProzent: 5, restwert: 30000 },
      leasing: { aktiv: false, modus: 'faktor', laufzeitMonate: 60, rateMonat: 5500, faktorProzent: 1.8 },
      betrieb: {
        flaecheM2: 20, kostenM2Jahr: 125,
        anschlussKW: 20, auslastungProzent: 50, strompreisKWh: 0.25,
        wartungProzent: 4, werkzeugKssH: 4,
        lohnH: 48, maschinenJeBediener: 2,
      },
      einsatz: { schichten: 2, stundenProSchicht: 8, tage: 250, mannlosStundenTag: 0, oeeProzent: 80 },
      teil: { taktSek: 180, ruestMin: 60, los: 500, stueckJahr: 40000, materialTeil: 5 },
      heute: {
        modus: 'maschine',      // 'maschine' | 'fremd'
        satzModus: 'direkt',    // 'direkt' | 'detail'
        taktSek: 270, ruestMin: 120, satzH: 60, oeeProzent: 80,
        preisFremd: 9.5,
        // nur für satzModus 'detail': alte Maschine, abgeschrieben
        inv: { kaufpreis: 0, zubehoer: 0, installation: 0, jahre: 1, zinsProzent: 0, restwert: 0 },
        betrieb: {
          flaecheM2: 25, kostenM2Jahr: 125,
          anschlussKW: 25, auslastungProzent: 50, strompreisKWh: 0.25,
          wartungProzent: 0, werkzeugKssH: 5,
          lohnH: 48, maschinenJeBediener: 1,
        },
        einsatz: { schichten: 2, stundenProSchicht: 8, tage: 250, mannlosStundenTag: 0, oeeProzent: 65 },
      },
    };
  }

  return { defaultSzenario };
});

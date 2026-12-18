/* Deutsche Zahlenformate und robustes Einlesen von Eingaben. */
(function (root) {
  'use strict';
  const cache = {};
  const nf = (min, max) => (cache[min + '_' + max] ||= new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: min, maximumFractionDigits: max,
  }));

  const ok = (v) => Number.isFinite(v);

  const F = {
    /** 1234.5 → "1.234,50 €" */
    eur: (v, d = 2) => (ok(v) ? nf(d, d).format(v) + ' €' : '–'),
    /** 1234.5 → "1.234,5" (max. d Nachkommastellen) */
    zahl: (v, d = 0) => (ok(v) ? nf(0, d).format(v) : '–'),
    /** feste Nachkommastellen */
    fix: (v, d = 2) => (ok(v) ? nf(d, d).format(v) : '–'),
    /** 0.65 → "65 %" */
    pct: (anteil, d = 0) => (ok(anteil) ? nf(0, d).format(anteil * 100) + ' %' : '–'),
    /** Achsenbeschriftung: 310000 → "310 T€", 1200000 → "1,2 Mio. €" */
    eurKurz(v) {
      if (!ok(v)) return '–';
      const a = Math.abs(v);
      if (a >= 1e6) return nf(0, 1).format(v / 1e6) + ' Mio. €';
      if (a >= 1e3) return nf(0, 0).format(v / 1e3) + ' T€';
      return nf(0, 0).format(v) + ' €';
    },
    /** Eingabe lesen: "1.234,5" / "1234,5" / "1234.5" / "250.000" → Zahl */
    parse(text) {
      let s = String(text == null ? '' : text).replace(/[\s€%]/g, '').replace(/\u00a0/g, '');
      if (s === '' || s === '-') return NaN;
      if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
      else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
      return Number(s);
    },
  };
  root.Fmt = F;
  if (typeof module === 'object' && module.exports) module.exports = F;
})(typeof self !== 'undefined' ? self : this);

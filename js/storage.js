/* Szenarien und Profil lokal im Browser (localStorage). Kein Server. */
(function (root) {
  'use strict';
  const K_LISTE = 'emcoRoi.szenarien';
  const K_AKTUELL = 'emcoRoi.aktuell';
  const K_PROFIL = 'emcoRoi.profil';

  function lies(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  }
  function schreib(key, wert) {
    try { localStorage.setItem(key, JSON.stringify(wert)); return true; }
    catch (e) { alert('Speichern nicht möglich (Speicher voll oder gesperrt).'); return false; }
  }
  const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const kopie = (o) => JSON.parse(JSON.stringify(o));

  const Store = {
    alle: () => lies(K_LISTE, []).sort((a, b) => b.gespeichert - a.gespeichert),
    hole: (id) => lies(K_LISTE, []).find((s) => s.id === id) || null,
    /** speichert (überschreibt bei gleicher id) und gibt den Eintrag zurück */
    speichere(id, name, daten) {
      const liste = lies(K_LISTE, []);
      const eintrag = { id: id || neueId(), name, gespeichert: Date.now(), daten: kopie(daten) };
      const i = liste.findIndex((s) => s.id === eintrag.id);
      if (i >= 0) liste[i] = eintrag; else liste.push(eintrag);
      schreib(K_LISTE, liste);
      return eintrag;
    },
    loesche(id) { schreib(K_LISTE, lies(K_LISTE, []).filter((s) => s.id !== id)); },
    aktuell: () => lies(K_AKTUELL, null),
    setzeAktuell: (id, daten) => schreib(K_AKTUELL, { id, daten }),
    profil: () => lies(K_PROFIL, { name: '', kontakt: '', logo: '' }),
    setzeProfil: (p) => schreib(K_PROFIL, p),
    kopie,
  };
  root.Store = Store;
})(self);

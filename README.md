# EMCO ROI- & Stückkostenrechner

Web-App für Vertriebsgespräche: Sie zeigt in wenigen Minuten, was ein Teil auf der neuen
Maschine kostet, wie viel der Kunde gegenüber heute spart und wann sich die Maschine
bezahlt gemacht hat. Die App läuft offline, braucht keinen Server und kein Konto.
Alle Daten bleiben im Browser des Geräts.

## Starten

**Am Rechner, schnell:** `index.html` doppelklicken. Das funktioniert vollständig,
nur der Offline-Cache ist dann aus. Er ist aber auch nicht nötig, weil die Dateien ja lokal liegen.

**Als lokaler Server** (nötig für den Offline-Cache, Node.js erforderlich):

```bash
npm start            # → http://localhost:8080
```

**Auf dem Handy:** Die App muss über https erreichbar sein, z. B. über GitHub Pages
(kostenlos). Repository anlegen, Dateien hochladen, unter *Settings → Pages* den Branch
`main` wählen, dann die angezeigte Adresse auf dem Handy öffnen.
- iPhone: Teilen → „Zum Home-Bildschirm“
- Android: Menü → „App installieren“

Danach startet die App wie eine normale App, auch ohne Netz.

**Tests:** `npm test` (oder `node --test`) – Node.js ab Version 18, keine Pakete nötig.

## Bedienung

- **Eingaben** links (am Handy unter den Ergebnissen). Alles rechnet sofort live.
  Zahlen im deutschen Format, z. B. `250.000` oder `0,25`. Taktzeit als `min:sek`, z. B. `2:45`.
- **Speichern**: Speichert das Szenario unter „Kunde – Teil – Variante“.
  Unter **Szenarien** kannst du laden, duplizieren und löschen.
- **Vergleich**: Zwei Szenarien nebeneinander, z. B. Variante „ohne Automation“ gegen
  „mit Automation“ (Szenario duplizieren, Variante umbenennen, Werte ändern).
- **Präsentation**: Vollbild nur mit Kennzahlen und Diagramm. Beenden mit Esc oder
  über den Knopf unten rechts.
- **PDF**: Öffnet den Druckdialog mit einem einseitigen Kundenblatt. Dort „Als PDF speichern“
  wählen. Deinen Namen und das Firmenlogo trägst du einmalig unter **⚙** ein.

## Dateien

| Datei | Inhalt |
|---|---|
| `js/calc.js` | **Alle Formeln**, kommentiert, ohne Oberfläche |
| `js/defaults.js` | Standardwerte (= Rechenbeispiel unten) |
| `test/calc.test.js` | Unit-Tests mit dem durchgerechneten Beispiel |
| `js/app.js` | Oberfläche, Szenarien, Vergleich, Präsentation, PDF |
| `js/chart.js` | Diagramm (SVG, ohne Bibliothek) |
| `js/format.js`, `js/storage.js` | Zahlenformat, lokales Speichern |
| `sw.js`, `manifest.webmanifest` | Offline-Betrieb / Installation |

## Formeln (in Anlehnung an VDI 3258)

| Größe | Formel |
|---|---|
| Investition I | Kaufpreis + Zubehör/Automation + Installation/Schulung |
| Kalk. Abschreibung A | (I − Restwert) / Nutzungsjahre |
| Kalk. Zinsen Z | (I + Restwert) / 2 × Zinssatz |
| Raumkosten | m² × €/m² und Jahr |
| Instandhaltung | Kaufpreis × % pro Jahr |
| Nutzungszeit T | Tage × (Schichten × h/Schicht + mannlose h/Tag) × OEE |
| Stundensatz S | (A + Z + Raum + Instandhaltung) / T + Energie (kW × Auslastung × €/kWh) + Werkzeug/KSS + Lohn / Maschinen je Bediener × bemannter Anteil von T |
| Zeit pro Teil t | Taktzeit + Rüstzeit / Losgröße |
| Kosten pro Teil | t × S + Material (Fremdvergabe: Einkaufspreis) |
| Einsparung/Jahr E | Stückzahl × (k heute − k neu) |
| Rückfluss/Jahr | E + Stückzahl × t × A / T (Abschreibung ist kein Geldabfluss) |
| Amortisation | I / Rückfluss × 12 Monate |
| ROI | (Rückfluss × Nutzungsjahre + Restwert − I) / I |
| Break-even | I / Rückfluss pro Teil (Anzahl Teile) |
| Mindeststückzahl | (I − Restwert) / (Jahre × Rückfluss pro Teil) |
| Leasing | Rate (direkt oder I × Leasingfaktor) ersetzt im Stundensatz A + Z |

**Annahme:** Die Fixkosten werden auf die geplante Nutzungszeit verteilt.
Freie Maschinenzeit steht für andere Aufträge zur Verfügung. Amortisation und ROI
zählen nur die Einsparung bei diesem Teil. Bei geringer Auslastung sind sie also
vorsichtig gerechnet. Die App weist dann auf die freie Kapazität hin.

## Rechenbeispiel zum Nachprüfen (= Standardwerte)

| | |
|---|---|
| Investition | 250.000 + 50.000 + 10.000 = **310.000 €** |
| Abschreibung | (310.000 − 30.000) / 8 = 35.000 €/Jahr |
| Zinsen | (310.000 + 30.000) / 2 × 5 % = 8.500 €/Jahr |
| Raum + Instandhaltung | 20 × 125 = 2.500 € + 250.000 × 4 % = 10.000 € |
| Fixkosten / Nutzungszeit | 56.000 € / (250 × 2 × 8 h × 80 %) = 56.000 / 3.200 h = 17,50 €/h |
| Stundensatz | 17,50 + Energie 2,50 + Werkzeug 4,00 + Lohn 48 / 2 = **48,00 €/h** |
| Kosten/Teil neu | (3:00 + 60 / 500 min) = 3,12 min = 0,052 h × 48 + 5 = **7,496 €** |
| Kosten/Teil heute | (4:30 + 120 / 500) = 4,74 min = 0,079 h × 60 + 5 = **9,74 €** |
| Einsparung/Jahr | 40.000 × 2,244 = **89.760 €** |
| Rückfluss/Jahr | 89.760 + 40.000 × 0,052 × 35.000 / 3.200 = 112.510 € |
| Amortisation | 310.000 / 112.510 × 12 = **33,1 Monate** |
| ROI | (112.510 × 8 + 30.000 − 310.000) / 310.000 = **200 %** |
| Break-even | 310.000 / 2,81275 = 110.212 Teile |
| Gesparte Maschinenzeit | 40.000 × (0,079 − 0,052) = 1.080 h/Jahr |

*Alle Ergebnisse sind unverbindliche Beispielrechnungen.*

/*
 * Schlankes Liniendiagramm als SVG (keine Bibliothek, offline).
 * EmcoChart.render(element, {
 *   jahre, lines: [{ label, color, values: [Wert je Monat 0…jahre*12] }],
 *   marker: { monat, text } | null, height?, width?, interactive? (Standard true)
 * })
 */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, text) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  };

  /** "schöne" Achsenschritte (1, 2, 2,5, 5 × 10^n) */
  function niceTicks(min, max, ziel = 5) {
    if (min === max) { max = min + 1; }
    const roh = (max - min) / ziel;
    const p = Math.pow(10, Math.floor(Math.log10(roh)));
    const schritt = [1, 2, 2.5, 5, 10].map((f) => f * p).find((s) => s >= roh) || 10 * p;
    const start = Math.floor(min / schritt) * schritt;
    const ende = Math.ceil(max / schritt) * schritt;
    const ticks = [];
    for (let v = start; v <= ende + schritt / 2; v += schritt) ticks.push(Math.round(v * 1e6) / 1e6);
    return ticks;
  }

  function render(host, o) {
    host.innerHTML = '';
    host.style.position = 'relative';
    const W = o.width || host.clientWidth || 640;
    const H = o.height || Math.round(Math.min(Math.max(W * 0.48, 220), 380));
    const schmal = W < 520;
    const lines = o.lines;
    const nMon = o.jahre * 12;

    // Legende (HTML) – bei ≥ 2 Reihen immer, damit Farbe nie allein trägt
    if (lines.length > 1) {
      const lg = document.createElement('div');
      lg.className = 'legende';
      lines.forEach((l) => {
        const s = document.createElement('span');
        s.innerHTML = `<i style="background:${l.color}"></i>`;
        s.append(l.label);
        lg.append(s);
      });
      host.append(lg);
    }

    const m = { l: schmal ? 52 : 66, r: schmal ? 12 : 120, t: 14, b: 30 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    let ymin = 0, ymax = 0;
    lines.forEach((l) => l.values.forEach((v) => { ymin = Math.min(ymin, v); ymax = Math.max(ymax, v); }));
    const ticks = niceTicks(ymin, ymax);
    ymin = ticks[0]; ymax = ticks[ticks.length - 1];
    const x = (mon) => m.l + (mon / nMon) * pw;
    const y = (v) => m.t + (1 - (v - ymin) / (ymax - ymin)) * ph;

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', class: 'chart-svg' });
    svg.append(el('title', {}, o.titel || 'Diagramm'));

    // Gitter + y-Achse
    ticks.forEach((t) => {
      svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: t === 0 ? 'achse-null' : 'gitter' }));
      svg.append(el('text', { x: m.l - 8, y: y(t) + 4, 'text-anchor': 'end', class: 'achse-text' }, Fmt.eurKurz(t)));
    });
    // x-Achse: Jahre
    const jSchritt = o.jahre > 10 ? 2 : 1;
    for (let j = 0; j <= o.jahre; j += jSchritt) {
      svg.append(el('text', { x: x(j * 12), y: H - 8, 'text-anchor': 'middle', class: 'achse-text' }, j === 0 ? 'Start' : `${j} J.`));
    }

    // Linien
    lines.forEach((l) => {
      const d = l.values.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('');
      svg.append(el('path', { d, fill: 'none', stroke: l.color, 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    });

    // Break-even-Markierung
    if (o.marker && o.marker.monat != null) {
      const mx = x(o.marker.monat);
      const ref = lines[0].values;
      const i0 = Math.floor(o.marker.monat), f = o.marker.monat - i0;
      const vy = ref[i0] + ((ref[Math.min(i0 + 1, ref.length - 1)] - ref[i0]) * f);
      svg.append(el('line', { x1: mx, x2: mx, y1: m.t, y2: m.t + ph, class: 'marker-linie' }));
      svg.append(el('circle', { cx: mx, cy: y(vy), r: 6, class: 'marker-punkt' }));
      const rechts = mx < m.l + pw * 0.6;
      svg.append(el('text', { x: mx + (rechts ? 8 : -8), y: m.t + 14, 'text-anchor': rechts ? 'start' : 'end', class: 'marker-text' }, o.marker.text));
    }

    // Direkte Beschriftung am Linienende (nur wenn Platz ist)
    if (!schmal) {
      const enden = lines.map((l) => ({ l, yy: y(l.values[l.values.length - 1]) })).sort((a, b) => a.yy - b.yy);
      for (let i = 1; i < enden.length; i++) if (enden[i].yy - enden[i - 1].yy < 16) enden[i].yy = enden[i - 1].yy + 16;
      enden.forEach(({ l, yy }) => {
        svg.append(el('text', { x: W - m.r + 8, y: yy + 4, class: 'end-label' }, l.label));
      });
    }
    host.append(svg);

    if (o.interactive === false) return;

    // Hover / Touch: Fadenkreuz + Tooltip
    const fk = el('line', { y1: m.t, y2: m.t + ph, class: 'fadenkreuz', visibility: 'hidden' });
    const punkte = lines.map((l) => el('circle', { r: 5, fill: l.color, stroke: '#fff', 'stroke-width': 2, visibility: 'hidden' }));
    svg.append(fk, ...punkte);
    const tip = document.createElement('div');
    tip.className = 'tooltip';
    tip.hidden = true;
    host.append(tip);
    const flaeche = el('rect', { x: m.l, y: m.t, width: pw, height: ph, fill: 'transparent' });
    svg.append(flaeche);

    const zeige = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * W;
      const mon = Math.max(0, Math.min(nMon, Math.round(((px - m.l) / pw) * nMon)));
      const xx = x(mon);
      fk.setAttribute('x1', xx); fk.setAttribute('x2', xx); fk.setAttribute('visibility', 'visible');
      punkte.forEach((p, i) => { p.setAttribute('cx', xx); p.setAttribute('cy', y(lines[i].values[mon])); p.setAttribute('visibility', 'visible'); });
      const j = Math.floor(mon / 12), mm = mon % 12;
      tip.innerHTML = `<div class="tt-kopf">${mon === 0 ? 'Start' : (j ? j + ' J. ' : '') + (mm ? mm + ' Mon.' : '')}</div>` +
        lines.map((l) => `<div><i style="background:${l.color}"></i>${l.label}: <b>${Fmt.eur(l.values[mon], 0)}</b></div>`).join('');
      tip.hidden = false;
      const links = (xx / W) * r.width;
      tip.style.left = Math.min(Math.max(links - tip.offsetWidth / 2, 0), r.width - tip.offsetWidth) + 'px';
      tip.style.top = (lines.length > 1 ? 30 : 0) + 'px';
    };
    const weg = () => { fk.setAttribute('visibility', 'hidden'); punkte.forEach((p) => p.setAttribute('visibility', 'hidden')); tip.hidden = true; };
    flaeche.addEventListener('pointermove', zeige);
    flaeche.addEventListener('pointerdown', zeige);
    flaeche.addEventListener('pointerleave', weg);
  }

  root.EmcoChart = { render, niceTicks };
})(self);

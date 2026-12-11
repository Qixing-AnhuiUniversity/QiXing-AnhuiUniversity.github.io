/* 3-Unit Cooling Plant SCADA Schematic SVG (NDA-Anonymized) */
(function (global) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const UX = [20, 405, 790];
  const TANK_X = [40, 130, 220, 330, 420, 510];
  const GROUP_X = [300, 598];

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function txt(parent, x, y, s, cls, anchor) {
    const t = el('text', { x, y, class: cls || 'lbl', 'text-anchor': anchor || 'start' }, parent);
    t.textContent = s; return t;
  }
  const STOPS = [[8, [37, 99, 235]], [14, [59, 130, 246]], [17, [14, 165, 233]], [20, [20, 184, 166]], [23, [132, 204, 22]],
    [26, [234, 179, 8]], [29, [249, 115, 22]], [33, [239, 68, 68]], [40, [185, 28, 28]]];
  function tempColor(T) {
    if (T == null || isNaN(T)) return '#475569';
    if (T <= STOPS[0][0]) return rgb(STOPS[0][1]);
    for (let i = 1; i < STOPS.length; i++) {
      if (T <= STOPS[i][0]) {
        const [t0, c0] = STOPS[i - 1], [t1, c1] = STOPS[i]; const a = (T - t0) / (t1 - t0);
        return rgb([0, 1, 2].map((k) => Math.round(c0[k] + a * (c1[k] - c0[k]))));
      }
    }
    return rgb(STOPS[STOPS.length - 1][1]);
  }
  function rgb(c) { return `rgb(${c[0]},${c[1]},${c[2]})`; }
  const fmt = (v, d) => (v == null || isNaN(v) ? '—' : Number(v).toFixed(d == null ? 1 : d));

  class Diagram {
    constructor(svg, handlers) {
      this.svg = svg; this.h = handlers || {};
      this.pipes = []; this.rot = []; this.drops = []; this.plumes = [];
      this.view = null; this.t = 0;
      this.build();
    }

    build() {
      const s = this.svg; s.innerHTML = '';
      const defs = el('defs', null, s);
      const glow = el('filter', { id: 'glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
      el('feGaussianBlur', { stdDeviation: 3, result: 'b' }, glow);
      const mg = el('feMerge', null, glow); el('feMergeNode', { in: 'b' }, mg); el('feMergeNode', { in: 'SourceGraphic' }, mg);
      const lg = el('linearGradient', { id: 'legend-grad', x1: 0, x2: 1, y1: 0, y2: 0 }, defs);
      [10, 14, 17, 20, 23, 26, 29, 33, 36].forEach((T, i, a) => el('stop', { offset: (i / (a.length - 1) * 100) + '%', 'stop-color': tempColor(T) }, lg));
      const pat = el('pattern', { id: 'fill-pat', width: 6, height: 6, patternUnits: 'userSpaceOnUse' }, defs);
      el('path', { d: 'M0,6 L6,0', stroke: '#334155', 'stroke-width': 1 }, pat);

      this.gBg = el('g', null, s); this.gPipe = el('g', null, s); this.gEq = el('g', null, s); this.gLbl = el('g', null, s);
      el('rect', { x: 8, y: 6, width: 1170, height: 494, rx: 10, class: 'zone' }, this.gBg);
      el('rect', { x: 1240, y: 6, width: 354, height: 820, rx: 10, class: 'zone' }, this.gBg);
      el('rect', { x: 8, y: 586, width: 640, height: 306, rx: 10, class: 'zone' }, this.gBg);
      el('rect', { x: 660, y: 586, width: 570, height: 306, rx: 10, class: 'zone' }, this.gBg);
      txt(this.gBg, 22, 606, 'Thermal Energy Storage Tanks (Emergency Backup)', 'zone-title');
      txt(this.gBg, 674, 606, 'Plant Performance', 'zone-title');
      txt(this.gBg, 1254, 26, 'Server Zones (Z1–Z8)', 'zone-title');
      const gt = el('g', { class: 'hot' }, this.gLbl);
      gt.addEventListener('click', () => this.h.goTerm && this.h.goTerm());
      el('rect', { x: 1438, y: 11, width: 150, height: 23, rx: 6, class: 'goterm' }, gt);
      txt(gt, 1513, 27, 'Open 7-Hall View ▶', 'goterm-t', 'middle');
      this.lblWeather = txt(this.gBg, 1254, 46, '', 'lbl-sm');

      this.units = UX.map((gx, u) => this.buildUnit(u, gx));
      this.buildHeaders();
      this.buildFloors();
      this.buildTanks();
      this.buildGauges();
      this.buildLegend();
    }

    addPipe(pts, opt) {
      const d = 'M' + pts.map((p) => p.join(',')).join(' L');
      const w = (opt && opt.w) || 8;
      const casing = el('path', { d, class: 'pipe-casing', 'stroke-width': w + 4 }, this.gPipe);
      const base = el('path', { d, class: 'pipe-base', 'stroke-width': w }, this.gPipe);
      const flow = el('path', { d, class: 'pipe-flow', 'stroke-width': Math.max(2, w - 5) }, this.gPipe);
      const p = { casing, base, flow, off: 0, v: 0, dir: 1, active: false };
      this.pipes.push(p); return p;
    }
    setPipe(p, T, F, active) {
      p.active = !!active && Math.abs(F || 0) > 0.5;
      p.base.setAttribute('stroke', active ? tempColor(T) : '#334155');
      p.flow.style.display = p.active ? '' : 'none';
      p.v = p.active ? 2.2 * Math.sqrt(Math.abs(F)) : 0;
      p.dir = F < 0 ? -1 : 1;
    }
    hot(g, id) {
      g.classList.add('hot'); g.dataset.id = id;
      g.addEventListener('mousemove', (e) => this.h.hover && this.h.hover(id, e));
      g.addEventListener('mouseleave', () => this.h.hover && this.h.hover(null));
      g.addEventListener('click', () => this.h.select && this.h.select(id));
    }
    fan(parent, cx, cy, r) {
      const g = el('g', null, parent);
      el('circle', { cx, cy, r: r + 2, class: 'fan-ring' }, g);
      const rotor = el('g', null, g);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        el('ellipse', { cx: cx + Math.cos(a) * r * 0.52, cy: cy + Math.sin(a) * r * 0.52, rx: r * 0.5, ry: r * 0.17,
          transform: `rotate(${k * 90} ${cx + Math.cos(a) * r * 0.52} ${cy + Math.sin(a) * r * 0.52})`, class: 'fan-blade' }, rotor);
      }
      el('circle', { cx, cy, r: 3, class: 'fan-hub' }, rotor);
      const o = { rotor, cx, cy, ang: Math.random() * 90, speed: 0 };
      this.rot.push(o); return o;
    }
    pump(parent, cx, cy, id, label) {
      const g = el('g', null, parent); this.hot(g, id);
      el('circle', { cx, cy, r: 14, class: 'pump-body' }, g);
      const imp = el('g', null, g);
      for (let k = 0; k < 3; k++) el('path', { d: `M${cx},${cy} q6,-3 9,-10`, transform: `rotate(${k * 120} ${cx} ${cy})`, class: 'pump-imp' }, imp);
      el('circle', { cx, cy, r: 2.5, class: 'fan-hub' }, g);
      const o = { rotor: imp, cx, cy, ang: 0, speed: 0 }; this.rot.push(o);
      const lab = txt(g, cx + 18, cy - 3, label, 'lbl-xs');
      const val = txt(g, cx + 18, cy + 10, '', 'val-sm');
      return { g, rot: o, val, lab };
    }
    valve(parent, cx, cy, vertical) {
      const g = el('g', null, parent);
      const d = vertical ? `M${cx - 7},${cy - 8} L${cx + 7},${cy - 8} L${cx - 7},${cy + 8} L${cx + 7},${cy + 8} Z`
        : `M${cx - 8},${cy - 7} L${cx - 8},${cy + 7} L${cx + 8},${cy - 7} L${cx + 8},${cy + 7} Z`;
      const body = el('path', { d, class: 'valve' }, g);
      return { g, body };
    }
    badge(parent, cx, cy, w, lines) {
      const h = lines === 2 ? 34 : 20;
      const g = el('g', { class: 'tbadge' }, parent);
      const r = el('rect', { x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 6 }, g);
      const t1 = txt(g, cx, lines === 2 ? cy - 3 : cy + 4, '', 'tb-t', 'middle');
      const t2 = lines === 2 ? txt(g, cx, cy + 12, '', 'tb-s', 'middle') : null;
      return { g, r, t1, t2 };
    }
    setBadge(B, T, s1, s2) {
      const show = T != null && !isNaN(T);
      B.g.style.display = show ? '' : 'none';
      if (!show) return;
      B.r.setAttribute('stroke', tempColor(T)); B.t1.textContent = s1;
      if (B.t2) B.t2.textContent = s2 || '';
    }

    buildUnit(u, gx) {
      const U = { u, gx, towers: [] };
      const g = el('g', { class: 'unit' }, this.gEq); U.g = g;
      const pipesStart = this.pipes.length;
      U.pHotRiser = this.addPipe([[gx + 290, 300], [gx + 364, 300], [gx + 364, 22], [gx + 20, 22]], { w: 8 });
      U.pDrops = []; U.pOut = [];
      for (let i = 0; i < 4; i++) {
        const tx = gx + 14 + i * 86;
        U.pDrops.push(this.addPipe([[tx + 62, 22], [tx + 62, 76]], { w: 5 }));
        U.pOut.push(this.addPipe([[tx + 12, 176], [tx + 12, 208]], { w: 5 }));
      }
      U.pCold = this.addPipe([[gx + 320, 208], [gx + 22, 208], [gx + 22, 300], [gx + 95, 300]], { w: 8 });
      U.pChwRet = this.addPipe([[gx + 62, 560], [gx + 62, 392], [gx + 95, 392]], { w: 8 });
      U.pChwSup = this.addPipe([[gx + 290, 392], [gx + 334, 392], [gx + 334, 520]], { w: 8 });
      U.pipes = this.pipes.slice(pipesStart);
      for (let i = 0; i < 4; i++) {
        const tx = gx + 14 + i * 86, ty = 68;
        const tg = el('g', null, g); this.hot(tg, `tower-${u}-${i}`);
        el('path', { d: `M${tx + 4},${ty + 2} L${tx + 66},${ty + 2} L${tx + 72},${ty + 94} L${tx - 2},${ty + 94} Z`, class: 'tower-body' }, tg);
        el('rect', { x: tx + 8, y: ty + 20, width: 54, height: 34, fill: 'url(#fill-pat)', opacity: 0.9 }, tg);
        const drops = [];
        for (let k = 0; k < 3; k++) drops.push(el('line', { x1: tx + 20 + k * 15, y1: ty + 56, x2: tx + 20 + k * 15, y2: ty + 90, class: 'drop' }, tg));
        const basin = el('rect', { x: tx - 4, y: ty + 94, width: 78, height: 14, rx: 3, class: 'basin' }, tg);
        el('rect', { x: tx + 14, y: ty - 8, width: 42, height: 10, rx: 2, class: 'fan-deck' }, tg);
        const fan = this.fan(tg, tx + 35, ty - 20, 15);
        const plume = [0, 1, 2].map(() => el('circle', { cx: tx + 35, cy: ty - 36, r: 4, class: 'plume' }, tg));
        const fLbl = txt(tg, tx + 35, ty + 76, '', 'val-in', 'middle');
        const pLbl = txt(tg, tx + 22, 194, '', 'val-xs', 'start');
        const led = el('circle', { cx: tx + 66, cy: ty + 88, r: 3, class: 'led' }, tg);
        const T = { g: tg, fan, drops, basin, plume, fLbl, pLbl, led, phase: Math.random() * 30 };
        this.drops.push(T); U.towers.push(T);
      }
      U.title = txt(g, gx + 192, 236, `Unit ${u + 1}`, 'unit-title', 'middle');
      U.cp = this.pump(g, gx + 22, 256, `cp-${u}`, 'CW Pump');
      const cg = el('g', null, g); this.hot(cg, `chiller-${u}`); U.cg = cg;
      U.cond = el('rect', { x: gx + 95, y: 284, width: 195, height: 32, rx: 16, class: 'shell' }, cg);
      U.evap = el('rect', { x: gx + 95, y: 376, width: 195, height: 32, rx: 16, class: 'shell' }, cg);
      el('line', { x1: gx + 192, y1: 316, x2: gx + 192, y2: 331, class: 'refrig' }, cg);
      el('line', { x1: gx + 192, y1: 361, x2: gx + 192, y2: 376, class: 'refrig' }, cg);
      el('line', { x1: gx + 118, y1: 316, x2: gx + 118, y2: 376, class: 'refrig' }, cg);
      el('path', { d: `M${gx + 112},${340} L${gx + 124},${340} L${gx + 112},${352} L${gx + 124},${352} Z`, class: 'exv' }, cg);
      U.compGlow = el('circle', { cx: gx + 192, cy: 346, r: 19, class: 'comp-glow' }, cg);
      el('circle', { cx: gx + 192, cy: 346, r: 15, class: 'comp' }, cg);
      const crot = el('g', null, cg);
      for (let k = 0; k < 3; k++) el('ellipse', { cx: gx + 192, cy: 340, rx: 3.5, ry: 6, transform: `rotate(${k * 120} ${gx + 192} 346)`, class: 'comp-lobe' }, crot);
      U.comp = { rotor: crot, cx: gx + 192, cy: 346, ang: 0, speed: 0 }; this.rot.push(U.comp);
      U.condT = txt(cg, gx + 192, 304, '', 'val-in', 'middle');
      U.evapT = txt(cg, gx + 192, 396, '', 'val-in', 'middle');
      U.head = txt(cg, gx + 192, 276, '', 'chiller-head', 'middle');
      U.loadT = txt(cg, gx + 170, 350, '', 'val-xs', 'end');
      U.state = txt(cg, gx + 214, 350, '', 'state', 'start');
      const hg = el('g', null, g); this.hot(hg, `hx-${u}`); U.hg = hg;
      U.hx = el('rect', { x: gx + 140, y: 432, width: 104, height: 34, rx: 4, class: 'hx' }, hg);
      let zz = `M${gx + 148},${440}`; for (let k = 0; k < 11; k++) zz += ` L${gx + 152 + k * 8},${k % 2 ? 440 : 458}`;
      el('path', { d: zz, class: 'hx-plates' }, hg);
      U.hxT = txt(hg, gx + 192, 480, 'Plate HX (Idle)', 'val-xs', 'middle');
      U.chwp = this.pump(g, gx + 62, 486, `chwp-${u}`, 'CHW Pump');
      U.bSup = this.badge(g, gx + 334, 455, 78, 2);
      U.bRet = this.badge(g, gx + 62, 432, 74, 1);
      U.bCold = this.badge(g, gx + 58, 300, 74, 2);
      U.bHot = this.badge(g, gx + 327, 300, 68, 1);
      return U;
    }

    buildHeaders() {
      this.pSupHdr = this.addPipe([[22, 520], [1262, 520]], { w: 10 });
      this.pRetHdr = this.addPipe([[1282, 560], [22, 560]], { w: 10 });
      this.pSupRiser = this.addPipe([[1262, 520], [1262, 96]], { w: 9 });
      this.pRetRiser = this.addPipe([[1282, 140], [1282, 560]], { w: 9 });
      const g = el('g', null, this.gLbl); this.hot(g, 'hdr');
      el('rect', { x: 650, y: 526, width: 470, height: 28, fill: 'transparent' }, g);
      this.lblSup = txt(g, 660, 514, '', 'hdr-lbl');
      this.lblRet = txt(g, 660, 578, '', 'hdr-lbl');
    }

    buildFloors() {
      this.floors = [];
      const names = ['Z8', 'Z7', 'Z6', 'Z5', 'Z4', 'Z3', 'Z2', 'Z1'];
      names.forEach((nm, j) => {
        const y0 = 62 + j * 95;
        const g = el('g', null, this.gEq); const k = 7 - j;
        this.hot(g, `floor-${k}`);
        el('rect', { x: 1296, y: y0, width: 292, height: 88, rx: 6, class: 'floor-box' }, g);
        const pS = this.addPipe([[1262, y0 + 34], [1330, y0 + 34]], { w: 5 });
        const pR = this.addPipe([[1338, y0 + 70], [1338, y0 + 78], [1282, y0 + 78]], { w: 5 });
        const v = this.valve(g, 1306, y0 + 34, false);
        el('rect', { x: 1298, y: y0 + 46, width: 16, height: 4, class: 'vbar-bg' }, g);
        const vFill = el('rect', { x: 1298, y: y0 + 46, width: 0, height: 4, class: 'vbar' }, g);
        const coil = el('rect', { x: 1326, y: y0 + 26, width: 24, height: 44, rx: 3, class: 'coil' }, g);
        let zz = `M${1330},${y0 + 32}`; for (let q = 0; q < 6; q++) zz += ` L${q % 2 ? 1330 : 1346},${y0 + 38 + q * 5.5}`;
        el('path', { d: zz, class: 'coil-zz' }, g);
        const racks = [];
        for (let r = 0; r < 7; r++) {
          const rk = el('rect', { x: 1362 + r * 31, y: y0 + 30, width: 25, height: 50, rx: 2, class: 'rack' }, g);
          for (let q = 0; q < 4; q++) el('line', { x1: 1366 + r * 31, x2: 1383 + r * 31, y1: y0 + 38 + q * 10, y2: y0 + 38 + q * 10, class: 'rack-ln' }, g);
          racks.push(rk);
        }
        txt(g, 1302, y0 + 17, nm, 'floor-name');
        const info = txt(g, 1328, y0 + 17, '', 'val-xs');
        this.floors[k] = { g, pS, pR, v, vFill, coil, racks, info, y0 };
      });
    }

    buildTanks() {
      this.tanks = [];
      TANK_X.forEach((x, i) => {
        const g = el('g', null, this.gEq); this.hot(g, `tank-${i}`);
        const top = 640, h = 196;
        el('rect', { x, y: top, width: 64, height: h, rx: 14, class: 'tank-shell' }, g);
        const clip = el('clipPath', { id: `tclip${i}` }, g);
        el('rect', { x: x + 2, y: top + 2, width: 60, height: h - 4, rx: 12 }, clip);
        const warm = el('rect', { x: x + 2, y: top + 2, width: 60, height: h - 4, 'clip-path': `url(#tclip${i})` }, g);
        const cold = el('rect', { x: x + 2, y: top + 2, width: 60, height: 0, 'clip-path': `url(#tclip${i})` }, g);
        const line = el('line', { x1: x + 4, x2: x + 60, y1: top, y2: top, class: 'thermocline' }, g);
        txt(g, x + 32, top + 20, `T${i + 1}`, 'tank-name', 'middle');
        const tLbl = txt(g, x + 32, top + 38, '', 'val-in', 'middle');
        const sLbl = txt(g, x + 32, top + h - 10, '', 'val-in', 'middle');
        this.tanks.push({ g, warm, cold, line, tLbl, sLbl, x, top, h });
      });
      this.tankPipes = [0, 1].map((gi) => {
        const xs = TANK_X.slice(gi * 3, gi * 3 + 3), xg = GROUP_X[gi];
        const stubsC = xs.map((x) => this.addPipe([[x + 32, 836], [x + 32, 870]], { w: 4 }));
        const manC = this.addPipe([[xs[0] + 32, 870], [xg, 870]], { w: 6 });
        const riseC = this.addPipe([[xg, 870], [xg, 522]], { w: 6 });
        const riseW = this.addPipe([[xg + 16, 562], [xg + 16, 618]], { w: 6 });
        const manW = this.addPipe([[xg + 16, 618], [xs[0] + 32, 618]], { w: 6 });
        const stubsW = xs.map((x) => this.addPipe([[x + 32, 618], [x + 32, 640]], { w: 4 }));
        const vg = el('g', null, this.gEq); this.hot(vg, `tv-${gi}`);
        const v = this.valve(vg, xg, 740, true);
        const lbl = txt(this.gEq, gi === 0 ? 22 : 322, 888, '', 'val-xs', 'start');
        return { stubsC, manC, riseC, riseW, manW, stubsW, v, lbl };
      });
    }

    buildGauges() {
      this.gauges = [
        { cx: 770, cy: 700, max: 1200, title: 'Total Plant Power', unit: 'kW', id: 'g-power', d: 0 },
        { cx: 945, cy: 700, max: 25, title: 'Chiller COP', unit: '', id: 'g-cop', d: 1 },
        { cx: 1120, cy: 700, max: 20, title: 'System EER (Q/P)', unit: '', id: 'g-eer', d: 1 },
      ].map((G) => {
        const g = el('g', null, this.gEq); this.hot(g, G.id);
        const r = 62, a0 = -210, a1 = 30;
        const arc = (a, b) => { const p = (t) => [G.cx + r * Math.cos(t * Math.PI / 180), G.cy + r * Math.sin(t * Math.PI / 180)];
          const [x0, y0] = p(a), [x1, y1] = p(b); return `M${x0},${y0} A${r},${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x1},${y1}`; };
        el('path', { d: arc(a0, a1), class: 'gauge-bg' }, g);
        const val = el('path', { d: arc(a0, a0 + 0.1), class: 'gauge-val' }, g);
        const num = txt(g, G.cx, G.cy + 8, '—', 'gauge-num', 'middle');
        txt(g, G.cx, G.cy + 28, G.unit, 'lbl-xs', 'middle');
        txt(g, G.cx, G.cy + 86, G.title, 'gauge-title', 'middle');
        return Object.assign(G, { g, val, num, arc, a0, a1 });
      });
      this.bar = { x: 680, y: 818, w: 530, segs: [] };
      const cols = ['#38bdf8', '#a78bfa', '#f472b6', '#fbbf24'], names = ['Chiller', 'CHWP', 'CWP', 'Tower'];
      names.forEach((n, i) => {
        const r = el('rect', { x: 680, y: 818, width: 0, height: 16, fill: cols[i] }, this.gEq);
        const t = txt(this.gEq, 680, 858, '', 'lbl-xs');
        this.bar.segs.push({ r, t, n, c: cols[i] });
      });
      txt(this.gEq, 680, 810, 'Power Composition', 'lbl-xs');
    }

    buildLegend() {
      el('rect', { x: 1300, y: 846, width: 280, height: 10, rx: 3, fill: 'url(#legend-grad)' }, this.gBg);
      txt(this.gBg, 1300, 840, 'Water Temp Scale', 'lbl-xs');
      [10, 15, 20, 25, 30, 35].forEach((T) => txt(this.gBg, 1300 + (T - 10) / 26 * 280, 872, T + '°C', 'lbl-xs', 'middle'));
    }

    update(v) {
      this.view = v;
      const env = v.env || {};
      this.lblWeather.textContent = `Ambient: WB ${fmt(env.WB)}°C · DB ${fmt(env.Tdb)}°C · RH ${fmt(env.RH, 0)}%`;
      v.units.forEach((d, u) => this.updateUnit(this.units[u], d));
      const h = v.hdr;
      this.setPipe(this.pSupHdr, h.Ts, h.F, h.F > 0); this.setPipe(this.pRetHdr, h.Tr, h.F, h.F > 0);
      this.setPipe(this.pSupRiser, h.Ts, h.Fterm, h.Fterm > 0); this.setPipe(this.pRetRiser, h.Tr, h.Fterm, h.Fterm > 0);
      this.lblSup.textContent = `CHW Supply Header ${fmt(h.Ts, 2)}°C · ${fmt(h.F, 0)} m³/h${h.Fbyp != null ? ` (bypass ${fmt(h.Fbyp, 0)})` : ''} · dP ${fmt(h.dP, 2)} bar`;
      this.lblRet.textContent = `CHW Return Header ${fmt(h.Tr, 2)}°C`;
      (v.floors || []).forEach((f, k) => this.updateFloor(this.floors[k], f));
      this.updateTanks(v);
      this.updateGauges(v.tot || {});
    }

    updateUnit(U, d) {
      const on = !!d.on;
      U.g.classList.toggle('idle', !on);
      const modeTxt = d.mode === 3 ? 'Free Cooling' : d.mode === 2 ? 'Partial Free' : 'Mechanical';
      U.title.textContent = `Unit ${U.u + 1} · ${on ? modeTxt : 'Standby'}`;
      this.setPipe(U.pHotRiser, d.Tti, d.Fcw, on); this.setPipe(U.pCold, d.Tto, d.Fcw, on);
      U.pDrops.forEach((p) => this.setPipe(p, d.Tti, (d.Fcw || 0) / 4, on));
      U.pOut.forEach((p) => this.setPipe(p, d.Tto, (d.Fcw || 0) / 4, on));
      this.setPipe(U.pChwRet, d.Tr, d.Fchw, on && d.Fchw > 0); this.setPipe(U.pChwSup, d.Tout, d.Fchw, on && d.Fchw > 0);
      U.towers.forEach((T, i) => {
        const tw = (d.fans && d.fans[i]) || {};
        const run = on && tw.run;
        T.fan.speed = run ? (tw.f || 0) * 14 : 0;
        T.run = run; T.plumeRate = run ? (tw.f || 0) / 50 : 0; T.waterRate = on ? (d.Fcw || 0) / 980 : 0;
        T.basin.setAttribute('fill', on ? tempColor(d.Tto) : '#334155');
        T.fLbl.textContent = run ? fmt(tw.f) + 'Hz' : (on ? 'OFF' : '');
        T.pLbl.textContent = run && tw.P != null ? fmt(tw.P) + 'kW' : '';
        T.led.setAttribute('class', 'led ' + (run ? 'led-on' : ''));
      });
      U.cp.rot.speed = on ? (d.cpF || 0) * 18 : 0;
      U.cp.val.textContent = on ? `${fmt(d.cpF)}Hz ${fmt(d.Pcp, 0)}kW` : '';
      U.chwp.rot.speed = on && d.Fchw > 0 ? (d.chwpF || 0) * 18 : 0;
      U.chwp.val.textContent = on ? `${fmt(d.chwpF)}Hz ${fmt(d.Pchwp, 0)}kW` : '';
      const chOn = on && d.chillerOn && d.P > 1;
      U.cond.setAttribute('fill', on ? tempColor(d.Tco) : '#1e293b');
      U.evap.setAttribute('fill', on ? tempColor(d.Tout) : '#1e293b');
      U.condT.textContent = on && d.Tcs != null ? `Cond ${fmt(d.Tcs)}°C` : (on ? `CW ${fmt(d.Tci)}->${fmt(d.Tco)}°C` : '');
      U.evapT.textContent = on && d.Tes != null ? `Evap ${fmt(d.Tes)}°C` : (on ? `CHW ${fmt(d.Tr)}->${fmt(d.Tout)}°C` : '');
      U.head.textContent = on ? (chOn ? `Chiller ${U.u + 1}: ${fmt(d.P, 0)}kW · COP ${fmt(d.COP)}` : `Chiller ${U.u + 1} Comp OFF`) : `Chiller ${U.u + 1}`;
      U.loadT.textContent = chOn ? `Load ${fmt(d.load, 0)}%` : '';
      U.state.textContent = !on ? 'OFF' : d.tripped ? 'TRIP!' : chOn ? 'RUN' : (d.mode === 3 ? 'HX ONLY' : 'IDLE');
      U.state.setAttribute('class', 'state ' + (d.tripped ? 'state-trip' : chOn ? 'state-run' : ''));
      U.comp.speed = chOn ? 120 + (d.load || 0) * 8 : 0;
      U.compLevel = chOn ? Math.min(1, (d.load || 0) / 80) : 0; U.tripped = on && d.tripped;
      U.hg.classList.toggle('hx-on', on && d.hxActive);
      U.hxT.textContent = on && d.hxActive ? `Plate HX ${fmt(d.Qhx, 0)} kW` : 'Plate HX (Idle)';
      const T = (x) => (on && x != null && !isNaN(x) ? x : null);
      this.setBadge(U.bSup, T(d.Tout), `Out ${fmt(d.Tout)}°C`, d.set != null ? `Set ${fmt(d.set)}°C` : '');
      this.setBadge(U.bRet, T(d.Tr), `Ret ${fmt(d.Tr)}°C`);
      this.setBadge(U.bCold, T(d.Tto), `TwO ${fmt(d.Tto)}°C`, d.approach != null ? `App ${fmt(d.approach)}°C` : '');
      this.setBadge(U.bHot, T(d.Tti), `TwI ${fmt(d.Tti)}°C`);
    }

    updateFloor(F, f) {
      if (!F) return;
      const has = f && f.F != null;
      this.setPipe(F.pS, f ? f.Twi : null, has ? f.F : 60, !!f);
      this.setPipe(F.pR, f ? f.Two : null, has ? f.F : 60, !!f);
      const open = f && f.open != null ? f.open : null;
      F.vFill.setAttribute('width', open == null ? 0 : 16 * Math.min(1, open / 100));
      F.vFill.setAttribute('class', 'vbar' + (open != null && open >= 99 ? ' vbar-full' : open != null && open >= 90 ? ' vbar-high' : ''));
      F.coil.setAttribute('fill', f ? tempColor(((f.Twi || 0) + (f.Two || 0)) / 2) : '#334155');
      const rk = f && f.rack != null ? f.rack : null;
      F.racks.forEach((r, i) => r.setAttribute('fill', rk == null ? '#1e293b' : rackColor(rk + (i % 3 - 1) * 0.15)));
      F.g.classList.toggle('alarm', rk != null && rk >= 27);
      if (!f) { F.info.textContent = ''; return; }
      F.info.textContent = `S ${fmt(f.Twi)} R ${fmt(f.Two)}°C  V ${open == null ? '—' : fmt(open, 0) + '%'}  Rk ${rk == null ? '—' : fmt(rk) + '°C'}`;
    }

    updateTanks(v) {
      (v.tanks || []).forEach((tk, i) => {
        const T = this.tanks[i]; if (!T) return;
        const s = tk.s == null ? null : Math.max(0, Math.min(1, tk.s));
        const hIn = T.h - 4;
        const hc = hIn * (s || 0);
        T.warm.setAttribute('fill', tempColor(tk.Tw)); T.cold.setAttribute('fill', tempColor(tk.Tc));
        T.cold.setAttribute('y', T.top + 2 + hIn - hc); T.cold.setAttribute('height', hc);
        T.line.style.display = s > 0.01 && s < 0.99 ? '' : 'none';
        T.line.setAttribute('y1', T.top + 2 + hIn - hc); T.line.setAttribute('y2', T.top + 2 + hIn - hc);
        T.sLbl.textContent = `SOC ${fmt((s || 0) * 100, 0)}%`;
        T.tLbl.textContent = `${fmt(tk.T)}°C`;
      });
      const tv = v.tv || {};
      this.tankPipes.forEach((P, g) => {
        const F = tv.F ? tv.F[g] : 0;
        const act = Math.abs(F || 0) > 0.5;
        const Tc = tv.Tc ? tv.Tc[g] : null, Tw = v.hdr ? v.hdr.Tr : null;
        P.stubsC.forEach((p) => this.setPipe(p, Tc, (F || 0) / 3, act)); this.setPipe(P.manC, Tc, F || 0, act); this.setPipe(P.riseC, Tc, F || 0, act);
        this.setPipe(P.riseW, Tw, F || 0, act); this.setPipe(P.manW, Tw, F || 0, act); P.stubsW.forEach((p) => this.setPipe(p, Tw, (F || 0) / 3, act));
        const dis = tv.dis ? tv.dis[g] : null, ch = tv.ch ? tv.ch[g] : null;
        P.v.body.setAttribute('class', 'valve ' + ((dis || 0) > 1 ? 'valve-dis' : (ch || 0) > 0.5 ? 'valve-ch' : ''));
        P.lbl.textContent = `T${g === 0 ? '1–3' : '4–6'} Valves: Disch ${fmt(dis, 0)}% · Chg ${fmt(ch, 1)}%`;
      });
    }

    updateGauges(t) {
      const vals = [t.Ptot, t.COPch, t.EER];
      this.gauges.forEach((G, i) => {
        const v = vals[i];
        const frac = v == null || isNaN(v) ? 0 : Math.max(0, Math.min(1, v / G.max));
        G.val.setAttribute('d', G.arc(G.a0, G.a0 + Math.max(0.1, frac * (G.a1 - G.a0))));
        G.num.textContent = v == null || isNaN(v) ? '—' : Number(v).toFixed(G.d);
      });
      const parts = [t.Pch, t.Pchwp, t.Pcp, t.Pfans].map((x) => (x == null || isNaN(x) ? 0 : x));
      const sum = parts.reduce((a, b) => a + b, 0) || 1; let x = this.bar.x;
      this.bar.segs.forEach((sg, i) => {
        const w = this.bar.w * parts[i] / sum; sg.r.setAttribute('x', x); sg.r.setAttribute('width', w);
        sg.t.setAttribute('x', x + 2); sg.t.textContent = w > 48 ? `${sg.n} ${Math.round(parts[i] / sum * 100)}%` : '';
        x += w;
      });
    }

    animate(dt) {
      this.t += dt;
      for (const p of this.pipes) {
        if (!p.active) continue;
        p.off = (p.off - p.dir * p.v * dt) % 1000;
        p.flow.setAttribute('stroke-dashoffset', p.off.toFixed(1));
      }
      for (const r of this.rot) {
        if (!r.speed) continue;
        r.ang = (r.ang + r.speed * dt) % 360;
        r.rotor.setAttribute('transform', `rotate(${r.ang.toFixed(1)} ${r.cx} ${r.cy})`);
      }
      for (const T of this.drops) {
        const off = -((this.t * 40 * (T.waterRate || 0)) % 16);
        T.drops.forEach((d) => { d.style.display = T.waterRate > 0 ? '' : 'none'; d.setAttribute('stroke-dashoffset', off.toFixed(1)); });
        T.plume.forEach((c, k) => {
          if (!T.run) { c.style.display = 'none'; return; }
          c.style.display = '';
          const ph = ((this.t * (8 + 22 * T.plumeRate) + k * 10 + T.phase) % 30) / 30;
          c.setAttribute('cy', 32 - ph * 26); c.setAttribute('r', 3 + ph * 5); c.setAttribute('opacity', (0.35 * (1 - ph) * (0.4 + T.plumeRate)).toFixed(2));
        });
      }
      for (const U of this.units) {
        if (U.tripped) U.compGlow.setAttribute('opacity', (0.5 + 0.5 * Math.sin(this.t * 10)).toFixed(2));
        else U.compGlow.setAttribute('opacity', ((U.compLevel || 0) * (0.55 + 0.25 * Math.sin(this.t * 4))).toFixed(2));
        U.compGlow.setAttribute('class', 'comp-glow' + (U.tripped ? ' comp-trip' : ''));
      }
    }
  }
  function rackColor(T) {
    if (T >= 27) return '#ef4444';
    if (T >= 25.5) return '#f59e0b';
    return tempColor(4 + T * 0.62);
  }

  global.Diagram = Diagram; global.tempColor = tempColor;
  global.SvgKit = { el, txt, tempColor, fmt };
})(window);

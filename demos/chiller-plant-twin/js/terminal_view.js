/* Multi-Hall Server Terminal SVG View: Main Header -> 8 Hydraulic Branches -> 7 Monitored Halls (NDA-Anonymized) */
(function (global) {
  'use strict';
  const { el, txt, tempColor, fmt } = global.SvgKit;
  const IDS = ['B1', 'B2', 'B3', 'B4', 'B5', 'BP1', 'BP2', 'BP3'];
  const ORDER = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7'];
  const BX = (i) => 250 + i * 165;
  const CARD = (k) => ({ x: 16 + (k % 4) * 394, y: 356 + Math.floor(k / 4) * 268, w: 386, h: 260 });
  const hotCls = (T, warn, bad) => (T == null ? '' : T >= bad ? 'tv-bad' : T > warn ? 'tv-warn' : '');

  class TerminalView {
    constructor(svg, handlers) {
      this.svg = svg; this.h = handlers || {};
      this.pipes = []; this.fans = []; this.airs = []; this.t = 0;
      this.build();
    }
    hot(g, id) {
      g.classList.add('hot');
      g.addEventListener('mousemove', (e) => this.h.hover && this.h.hover(id, e));
      g.addEventListener('mouseleave', () => this.h.hover && this.h.hover(null));
      g.addEventListener('click', () => this.h.select && this.h.select(id));
    }
    pipe(pts, w, parent) {
      const d = 'M' + pts.map((p) => p.join(',')).join(' L'), g = parent || this.gPipe;
      el('path', { d, class: 'pipe-casing', 'stroke-width': w + 4 }, g);
      const base = el('path', { d, class: 'pipe-base', 'stroke-width': w }, g);
      const flow = el('path', { d, class: 'pipe-flow', 'stroke-width': Math.max(2, w - 5) }, g);
      const p = { base, flow, off: Math.random() * 30, v: 0 }; this.pipes.push(p); return p;
    }
    setPipe(p, T, F) {
      const on = F != null && F > 0.5;
      p.base.setAttribute('stroke', T == null ? '#334155' : tempColor(T));
      p.flow.style.display = on ? '' : 'none'; p.v = on ? 2.2 * Math.sqrt(F) : 0;
    }
    air(parent, d, cls) { const e = el('path', { d, class: 'air ' + cls }, parent); const a = { e, v: 22 }; this.airs.push(a); return a; }
    fan(parent, cx, cy, r) {
      el('circle', { cx, cy, r: r + 2, class: 'fan-ring' }, parent);
      const rotor = el('g', null, parent);
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2, bx = cx + Math.cos(a) * r * 0.52, by = cy + Math.sin(a) * r * 0.52;
        el('ellipse', { cx: bx, cy: by, rx: r * 0.5, ry: r * 0.17, transform: `rotate(${k * 90} ${bx} ${by})`, class: 'fan-blade' }, rotor);
      }
      el('circle', { cx, cy, r: 2.5, class: 'fan-hub' }, rotor);
      const f = { rotor, cx, cy, ang: Math.random() * 90, speed: 0 }; this.fans.push(f); return f;
    }
    badge(parent, cx, cy, w) {
      const g = el('g', { class: 'tbadge' }, parent);
      const r = el('rect', { x: cx - w / 2, y: cy - 10, width: w, height: 20, rx: 6 }, g);
      const t = txt(g, cx, cy + 4, '', 'tb-t', 'middle');
      return { g, r, t };
    }
    setBadge(B, T, s) { B.r.setAttribute('stroke', T == null ? '#475569' : tempColor(T)); B.t.textContent = s; }

    build() {
      const s = this.svg; s.innerHTML = '';
      this.gBg = el('g', null, s); this.gPipe = el('g', null, s); this.gEq = el('g', null, s);
      el('rect', { x: 8, y: 6, width: 1584, height: 318, rx: 10, class: 'zone' }, this.gBg);
      this.lblHdr = txt(this.gBg, 22, 26, '', 'zone-title');
      this.lblNote = txt(this.gBg, 1578, 26, '', 'lbl-xs', 'end');
      const pg = el('g', { class: 'hot' }, this.gEq);
      pg.addEventListener('click', () => this.h.goPlant && this.h.goPlant());
      el('rect', { x: 22, y: 40, width: 150, height: 80, rx: 8, class: 'tcard' }, pg);
      txt(pg, 97, 70, 'Cooling Plant', 'tv-big', 'middle'); txt(pg, 97, 90, 'Chillers · CHW Pumps', 'lbl-xs', 'middle'); txt(pg, 97, 110, 'Back to Plant View →', 'tv-link', 'middle');
      this.pSup = this.pipe([[172, 58], [1575, 58]], 12);
      this.pRet = this.pipe([[1575, 104], [172, 104]], 12);
      txt(this.gBg, 186, 48, 'CHW Supply (Cold)', 'lbl-xs'); txt(this.gBg, 186, 124, 'CHW Return (Warm)', 'lbl-xs');
      this.br = IDS.map((id, i) => {
        const x = BX(i), ps = this.pipe([[x - 12, 58], [x - 12, 300]], 7), pr = this.pipe([[x + 12, 300], [x + 12, 104]], 7);
        el('circle', { cx: x + 12, cy: 126, r: 7, class: 'fmeter' }, this.gEq); txt(this.gEq, x + 12, 129.5, 'F', 'fmeter-t', 'middle');
        const g = el('g', null, this.gEq); this.hot(g, 'branch-' + id);
        const card = el('rect', { x: x + 24, y: 134, width: 118, height: 132, rx: 7, class: 'tcard' }, g);
        txt(g, x + 34, 154, `Branch ${id}`, 'tv-title');
        const L = [172, 190, 208, 226].map((y) => txt(g, x + 34, y, '', 'val-xs'));
        const flag = txt(g, x + 34, 250, '', 'tv-flag');
        return { id, ps, pr, card, L, flag };
      });
      el('rect', { x: 222, y: 294, width: 1350, height: 22, rx: 6, class: 'tv-unknown' }, this.gBg);
      txt(this.gBg, 897, 309, 'Shared distribution manifold: B1–B5 serve active server halls; BP1–BP3 represent discovered ~330 m³/h idle bypass loops', 'lbl-xs', 'middle');
      el('rect', { x: 8, y: 330, width: 1584, height: 564, rx: 10, class: 'zone' }, this.gBg);
      txt(this.gBg, 22, 348, '7 Monitored Server Halls (231 Chilled-Water In-Row ACs · 756 Rack Sensors · NDA-Anonymized)', 'zone-title');
      this.lblRoomNote = txt(this.gBg, 1578, 348, '', 'lbl-xs', 'end');
      this.rooms = ORDER.map((id, k) => this.buildRoom(id, CARD(k)));
      this.others = this.buildOthers(CARD(7));
    }

    buildRoom(id, c) {
      const g = el('g', null, this.gEq); this.hot(g, 'room-' + id);
      const R = { id, c, g };
      R.card = el('rect', { x: c.x, y: c.y, width: c.w, height: c.h, rx: 9, class: 'tcard' }, g);
      R.title = txt(g, c.x + 12, c.y + 22, `Hall ${id}`, 'tv-title');
      R.sub = txt(g, c.x + c.w - 12, c.y + 22, '', 'lbl-xs', 'end');
      const X = c.x + 12, Y = c.y + 34;
      R.cold = el('rect', { x: X, y: Y + 30, width: 212, height: 24, rx: 4, class: 'aisle' }, g);
      R.hotA = el('rect', { x: X, y: Y + 128, width: 212, height: 24, rx: 4, class: 'aisle' }, g);
      this.air(g, `M${X + 104},${Y + 42} L${X + 6},${Y + 42}`, 'air-cold'); this.air(g, `M${X + 106},${Y + 42} L${X + 206},${Y + 42}`, 'air-cold');
      this.air(g, `M${X + 6},${Y + 140} L${X + 102},${Y + 140}`, 'air-hot'); this.air(g, `M${X + 206},${Y + 140} L${X + 108},${Y + 140}`, 'air-hot');
      R.racks = [4, 42, 136, 174].map((dx) => {
        const r = el('rect', { x: X + dx, y: Y + 58, width: 34, height: 66, rx: 3, class: 'rack' }, g);
        for (let q = 0; q < 4; q++) el('line', { x1: X + dx + 5, x2: X + dx + 29, y1: Y + 66 + q * 14, y2: Y + 66 + q * 14, class: 'rack-ln' }, g);
        this.air(g, `M${X + dx + 17},${Y + 58} L${X + dx + 17},${Y + 124}`, 'air-rack');
        return r;
      });
      R.rackT = [txt(g, X + 21, Y + 96, '', 'val-in', 'middle'), txt(g, X + 191, Y + 96, '', 'val-in', 'middle')];
      el('rect', { x: X + 80, y: Y + 58, width: 50, height: 66, rx: 4, class: 'iru' }, g);
      this.air(g, `M${X + 105},${Y + 124} L${X + 105},${Y + 58}`, 'air-iru');
      R.fan = this.fan(g, X + 105, Y + 100, 12);
      txt(g, X + 105, Y + 72, 'In-Row', 'lbl-xs', 'middle');
      R.pIn = this.pipe([[X + 94, Y - 10], [X + 94, Y + 58]], 5, g);
      R.pOut = this.pipe([[X + 118, Y + 58], [X + 118, Y - 10]], 5, g);
      el('path', { d: `M${X + 88},${Y + 16} L${X + 100},${Y + 16} L${X + 88},${Y + 26} L${X + 100},${Y + 26} Z`, class: 'valve' }, g);
      R.bIn = this.badge(g, X + 50, Y + 12, 82); R.bOut = this.badge(g, X + 164, Y + 12, 82);
      R.tCold = txt(g, X + 8, Y + 46, '', 'val-in'); R.tHot = txt(g, X + 8, Y + 144, '', 'val-in');
      txt(g, X + 206, Y + 46, 'Cold Aisle', 'lbl-xs', 'end'); txt(g, X + 206, Y + 144, 'Hot Aisle', 'lbl-xs', 'end');
      const IX = c.x + 238;
      txt(g, IX, c.y + 50, 'CHW Valve Opening', 'lbl-xs');
      R.vTxt = txt(g, IX, c.y + 66, '', 'val-sm');
      el('rect', { x: IX, y: c.y + 72, width: 132, height: 6, rx: 3, class: 'vbar-bg' }, g);
      R.vBar = el('rect', { x: IX, y: c.y + 72, width: 0, height: 6, rx: 3, class: 'vbar' }, g);
      R.vMax = el('rect', { x: IX, y: c.y + 69, width: 2.5, height: 12, class: 'vmax' }, g);
      txt(g, IX, c.y + 100, 'Rack Inlet Temp', 'lbl-xs');
      R.rTxt = [118, 134, 150].map((dy) => txt(g, IX, c.y + dy, '', 'val-sm'));
      txt(g, IX, c.y + 176, 'In-Row AC Fans', 'lbl-xs');
      R.pTxt = txt(g, IX, c.y + 192, '', 'val-sm');
      R.wTxt = txt(g, IX, c.y + 212, '', 'val-xs');
      R.note = txt(g, c.x + 12, c.y + c.h - 12, '', 'tv-note');
      return R;
    }

    buildOthers(c) {
      const g = el('g', null, this.gEq);
      el('rect', { x: c.x, y: c.y, width: c.w, height: c.h, rx: 9, class: 'tcard tcard-dim' }, g);
      txt(g, c.x + 12, c.y + 22, 'Additional Zones (Plant-Side Only)', 'tv-title');
      txt(g, c.x + 12, c.y + 42, 'Supply/return header temps monitored per zone;', 'lbl-xs');
      txt(g, c.x + 12, c.y + 58, 'unit-level AC valve telemetry pending rollout.', 'lbl-xs');
      const rows = [1, 4, 5, 6, 7].map((idx, i) => ({ idx, nm: `Zone ${idx + 1}`, t: txt(g, c.x + 24, c.y + 90 + i * 24, '', 'val-sm') }));
      txt(g, c.x + 12, c.y + c.h - 12, 'Shared chilled water — worst hall sets plant boundary', 'tv-note');
      return { rows };
    }

    update(v) {
      const h = v.hdr || {};
      this.lblHdr.textContent = `Main CHW Header: Supply ${fmt(h.Ts, 2)}°C · Return ${fmt(h.Tr, 2)}°C · ${fmt(h.F, 0)} m³/h (Bypass ${fmt(h.Fbyp, 0)}) · dP ${fmt(h.dP, 2)} bar`;
      this.lblNote.textContent = 'Calibrated hydraulic split across 8 branches';
      this.setPipe(this.pSup, h.Ts, h.F); this.setPipe(this.pRet, h.Tr, h.F);
      const B = v.branches || [];
      this.br.forEach((b) => {
        const d = B.find((x) => x.id === b.id) || {};
        const idle = d.F > 30 && d.dT != null && d.dT < 1.8;
        b.L[0].textContent = `Flow ${d.meter0 ? '~' : ''}${fmt(d.F, 0)} m³/h`;
        b.L[1].textContent = `Ret ${fmt(d.Tr, 1)}°C`;
        b.L[2].textContent = `dT ${fmt(d.dT, 1)}°C`;
        b.L[3].textContent = `Load ${d.Q == null ? '—' : fmt(d.Q, 0) + ' kW'}`;
        b.flag.textContent = idle ? 'Idle Bypass (Waste)' : d.F < 1 ? 'Bypass Shut' : 'Active Cooling';
        b.flag.setAttribute('class', 'tv-flag ' + (idle ? 'tv-warn' : 'tv-dimtxt'));
        b.card.setAttribute('class', 'tcard' + (idle ? ' tcard-warn' : d.F < 1 ? ' tcard-dim' : ''));
        this.setPipe(b.ps, d.Ts, d.F); this.setPipe(b.pr, d.Tr, d.F);
      });
      const RM = v.rooms;
      this.lblRoomNote.textContent = 'Coupled grey-box model + per-hall empirical offset';
      this.rooms.forEach((R) => this.updateRoom(R, RM ? RM.find((x) => x.id === R.id) : null));
      const F = v.floors || [];
      this.others.rows.forEach((r) => { const f = F[r.idx] || {}; r.t.textContent = `${r.nm}   Supply ${fmt(f.Twi, 1)}°C   Return ${fmt(f.Two, 1)}°C`; });
    }

    updateRoom(R, d) {
      const c = R.c;
      if (!d) return;
      R.title.textContent = `Hall ${d.id} · ${d.zone}`;
      R.sub.textContent = `${d.type} In-Row ACs (${d.units} units)`;
      this.setBadge(R.bIn, d.ti, `In ${fmt(d.ti, 1)}°C`); this.setBadge(R.bOut, d.to, `Out ${fmt(d.to, 1)}°C`);
      const flow = d.vm != null ? 20 + d.vm : 60;
      this.setPipe(R.pIn, d.ti, flow); this.setPipe(R.pOut, d.to, flow);
      const sa = d.sa != null ? d.sa : d.ct;
      R.cold.setAttribute('fill', sa == null ? '#1e293b' : tempColor(sa));
      R.hotA.setAttribute('fill', d.ra == null ? '#7f1d1d' : tempColor(d.ra));
      R.tCold.textContent = d.sa != null ? `Sup ${fmt(d.sa, 1)}°C` : `Ctrl ${fmt(d.ct, 1)}°C`;
      R.tHot.textContent = d.ra != null ? `Ret ${fmt(d.ra, 1)}°C` : 'Return N/A (Type-B)';
      const rc = (T) => (T == null ? '#1e293b' : T >= 32 ? '#ef4444' : T > 27 ? '#f59e0b' : tempColor(4 + T * 0.62));
      R.racks.forEach((r, i) => r.setAttribute('fill', rc(i < 3 ? d.rm : d.rx)));
      R.rackT[0].textContent = d.rm != null ? fmt(d.rm, 1) : ''; R.rackT[1].textContent = d.rx != null ? fmt(d.rx, 1) : '';
      if (d.vm != null) {
        R.vTxt.textContent = `Med ${fmt(d.vm, 0)}% · Max ${fmt(d.vx, 0)}%`;
        R.vBar.setAttribute('width', 1.32 * Math.min(100, d.vm)); R.vBar.setAttribute('class', 'vbar' + (d.vx >= 90 ? ' vbar-full' : d.vx >= 80 ? ' vbar-high' : ''));
        R.vMax.style.display = ''; R.vMax.setAttribute('x', c.x + 238 + 1.32 * Math.min(100, d.vx || 0) - 1);
      } else { R.vTxt.textContent = 'N/A (Type-B telemetry)'; R.vBar.setAttribute('width', 0); R.vMax.style.display = 'none'; }
      if (d.rm != null) {
        [[`Med ${fmt(d.rm, 1)}°C`, d.rm], [`P90 ${fmt(d.r9, 1)}°C`, d.r9], [`Peak ${fmt(d.rx, 1)}°C`, d.rx]].forEach(([s, T], i) => {
          R.rTxt[i].textContent = s; R.rTxt[i].setAttribute('class', 'val-sm ' + hotCls(T, 27, 32));
        });
      } else { R.rTxt[0].textContent = 'No rack sensor array'; R.rTxt[1].textContent = ''; R.rTxt[2].textContent = ''; }
      R.pTxt.textContent = `~${fmt(d.pw, 1)} kW`;
      R.wTxt.textContent = `Water dT ${fmt(d.to != null && d.ti != null ? d.to - d.ti : null, 1)}°C`;
      R.fan.speed = 160 + 60 * Math.pow(Math.max(0.1, (d.pw || 5) / 6), 1 / 2.8);
      const bad = d.rx != null && d.rx >= 32, warn = (d.r9 != null && d.r9 > 27) || (d.vx != null && d.vx >= 90);
      R.card.setAttribute('class', 'tcard' + (bad ? ' tcard-bad' : warn ? ' tcard-warn' : ''));
      R.note.textContent = bad ? `Local hot-spot ${fmt(d.rx, 1)}°C (> 32°C ASHRAE A1)` : d.vx != null && d.vx >= 90 ? 'Valve approaching 90% ceiling' : d.vm == null ? 'Valve % unmonitored on Type-B units' : d.racks === 0 ? 'No rack inlet telemetry in hall' : '';
      R.note.setAttribute('class', 'tv-note ' + (bad ? 'tv-bad' : ''));
    }

    animate(dt) {
      this.t += dt;
      for (const p of this.pipes) { if (!p.v) continue; p.off = (p.off - p.v * dt) % 1000; p.flow.setAttribute('stroke-dashoffset', p.off.toFixed(1)); }
      const o = (-this.t * 22).toFixed(1);
      for (const a of this.airs) a.e.setAttribute('stroke-dashoffset', o);
      for (const f of this.fans) { if (!f.speed) continue; f.ang = (f.ang + f.speed * dt) % 360; f.rotor.setAttribute('transform', `rotate(${f.ang.toFixed(1)} ${f.cx} ${f.cy})`); }
    }
  }
  global.TerminalView = TerminalView;
})(window);

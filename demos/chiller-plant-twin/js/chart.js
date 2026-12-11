/* Lightweight Dual-Axis Canvas Trend Chart (Left: Power kW, Right: Temp degC) */
(function (global) {
  'use strict';
  function niceStep(range, n) {
    const raw = range / (n || 4); const p = Math.pow(10, Math.floor(Math.log10(raw))); const f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  const pad2 = (n) => String(n).padStart(2, '0');

  class TrendChart {
    constructor(canvas) {
      this.cv = canvas; this.ctx = canvas.getContext('2d');
      this.series = []; this.t = []; this.s = {}; this.cursor = null; this.hoverX = null;
      const ro = new ResizeObserver(() => {
        if (this._raf) return;
        this._raf = requestAnimationFrame(() => { this._raf = 0; if (this.resize()) this.draw(); });
      });
      ro.observe(canvas.parentElement);
      canvas.addEventListener('mousemove', (e) => { const r = canvas.getBoundingClientRect(); this.hoverX = e.clientX - r.left; this.draw(); });
      canvas.addEventListener('mouseleave', () => { this.hoverX = null; this.draw(); });
      this.resize();
    }
    resize() {
      const r = this.cv.parentElement.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
      const w = Math.max(200, Math.floor(r.width)), h = Math.max(100, Math.floor(r.height));
      if (w === this.w && h === this.h && dpr === this.dpr) return false;
      this.w = w; this.h = h; this.dpr = dpr;
      this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
      this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return true;
    }
    setSeries(defs) { this.series = defs; }
    setData(t, s, cursor) { this.t = t; this.s = s; this.cursor = cursor == null ? null : cursor; }

    axisRange(axis) {
      let lo = Infinity, hi = -Infinity;
      this.series.forEach((d) => {
        if (!d.visible || d.axis !== axis) return;
        (this.s[d.key] || []).forEach((v) => { if (v != null && isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } });
      });
      if (!isFinite(lo)) return null;
      if (axis === 'L') { lo = lo >= 0 && lo < hi * 0.6 ? 0 : lo * 0.95; hi = hi * 1.06 + 1; }
      else { lo = Math.floor(lo - 0.6); hi = Math.ceil(hi + 0.6); }
      const st = niceStep(hi - lo, 4); lo = Math.floor(lo / st) * st; hi = Math.ceil(hi / st) * st;
      return { lo, hi, st };
    }

    draw() {
      const c = this.ctx, W = this.w, H = this.h; c.clearRect(0, 0, W, H);
      const L = 52, R = 46, T = 10, B = 22, pw = W - L - R, ph = H - T - B;
      c.font = '11px Inter, sans-serif';
      if (!this.t || this.t.length < 2) { c.fillStyle = '#64748b'; c.fillText('Warming up simulation...', L + 10, T + 20); return; }
      const t0 = this.t[0], t1 = this.t[this.t.length - 1], span = Math.max(1, t1 - t0);
      const X = (t) => L + (t - t0) / span * pw;
      const ax = { L: this.axisRange('L'), R: this.axisRange('R') };
      const Y = (v, a) => T + ph - (v - a.lo) / (a.hi - a.lo) * ph;
      c.strokeStyle = '#1e2b47'; c.lineWidth = 1; c.fillStyle = '#94a3b8';
      const gridAx = ax.L || ax.R;
      if (gridAx) {
        for (let v = gridAx.lo; v <= gridAx.hi + 1e-9; v += gridAx.st) {
          const y = Math.round(Y(v, gridAx)) + 0.5; c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke();
        }
      }
      if (ax.L) { c.textAlign = 'right'; for (let v = ax.L.lo; v <= ax.L.hi + 1e-9; v += ax.L.st) c.fillText(Math.round(v), L - 6, Y(v, ax.L) + 4); c.save(); c.translate(12, T + ph / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.fillText('kW', 0, 0); c.restore(); }
      if (ax.R) { c.textAlign = 'left'; for (let v = ax.R.lo; v <= ax.R.hi + 1e-9; v += ax.R.st) c.fillText(Number(v.toFixed(1)) + '', L + pw + 6, Y(v, ax.R) + 4); c.fillText('°C', L + pw + 30, T + 10); }
      const steps = [600e3, 1800e3, 3600e3, 2 * 3600e3, 3 * 3600e3, 6 * 3600e3, 12 * 3600e3, 86400e3];
      const stp = steps.find((s) => span / s <= 7) || steps[steps.length - 1];
      const tz = new Date(t0).getTimezoneOffset() * 60e3;
      c.textAlign = 'center'; c.fillStyle = '#94a3b8';
      for (let tt = Math.ceil((t0 - tz) / stp) * stp + tz; tt <= t1; tt += stp) {
        const x = X(tt), d = new Date(tt);
        c.strokeStyle = '#16213a'; c.beginPath(); c.moveTo(x + 0.5, T); c.lineTo(x + 0.5, T + ph); c.stroke();
        const lab = stp >= 86400e3 ? `Day ${d.getDate()}` : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
        c.fillText(lab, x, H - 6);
      }
      this.series.forEach((d) => {
        if (!d.visible) return; const a = ax[d.axis]; if (!a) return; const arr = this.s[d.key] || [];
        c.strokeStyle = d.color; c.lineWidth = d.width || 1.6; c.setLineDash(d.dash || []); c.beginPath();
        let pen = false;
        for (let i = 0; i < arr.length; i++) {
          const v = arr[i]; if (v == null || !isFinite(v)) { pen = false; continue; }
          const x = X(this.t[i]), y = Y(v, a); if (pen) c.lineTo(x, y); else { c.moveTo(x, y); pen = true; }
        }
        c.stroke(); c.setLineDash([]);
      });
      if (this.cursor != null && this.cursor >= t0 && this.cursor <= t1) {
        const x = X(this.cursor); c.strokeStyle = '#38bdf8'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, T); c.lineTo(x, T + ph); c.stroke();
      }
      if (this.hoverX != null && this.hoverX >= L && this.hoverX <= L + pw) {
        const tt = t0 + (this.hoverX - L) / pw * span; let bi = 0, bd = Infinity;
        for (let i = 0; i < this.t.length; i++) { const dd = Math.abs(this.t[i] - tt); if (dd < bd) { bd = dd; bi = i; } }
        const x = X(this.t[bi]); c.strokeStyle = '#e2e8f0'; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x, T); c.lineTo(x, T + ph); c.stroke(); c.setLineDash([]);
        const d0 = new Date(this.t[bi]);
        const lines = [`Sim ${pad2(d0.getHours())}:${pad2(d0.getMinutes())}`];
        const cols = ['#e2e8f0'];
        this.series.forEach((d) => { if (!d.visible) return; const v = (this.s[d.key] || [])[bi]; if (v == null) return; lines.push(`${d.label}: ${d.axis === 'L' ? Math.round(v) + ' kW' : v.toFixed(2) + ' °C'}`); cols.push(d.color); });
        const bw = 180, bh = 8 + lines.length * 15; let bx = x + 10; if (bx + bw > W - 4) bx = x - bw - 10;
        c.fillStyle = 'rgba(15,23,42,.94)'; c.strokeStyle = '#334155'; c.fillRect(bx, T + 4, bw, bh); c.strokeRect(bx + 0.5, T + 4.5, bw, bh);
        c.textAlign = 'left'; lines.forEach((ln, i) => { c.fillStyle = cols[i]; c.fillText(ln, bx + 8, T + 18 + i * 15); });
      }
    }
  }
  global.TrendChart = TrendChart;
})(window);

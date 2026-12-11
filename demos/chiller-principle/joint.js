/* Source + Terminal Coupled Hydraulic & Thermal Model (NDA-Anonymized)
 * Calibrated from multi-month anonymized 5 MW data-center cooling plant telemetry
 * and chilled-water supply step-response tests.
 */
(function (global) {
  'use strict';
  const KW = 1.163; // 1 m3/h water heated by 1 degC absorbs 1.163 kW

  const P = {
    Q0: 4980, F0: 1029, Tsup0: 17.43, dP0: 0.8,
    dDist: 0.08,
    Fbyp0: 330, TbypRise: 0.5,
    Tsa0: 23.0,
    k: 0.65,
    xMed0: 43, xMax0: 68, dPterm0: 0.70,
    rack: { med: 1.6, p90: 3.9, p95: 5.6, max: 13.6 },
    rackLimit: 27, valveLimit: 90, towerLimit: 32, liftMin: 8,
    Pfan0: 41,
    pump: { A: 457, B: 6.12e-5, eta: 0.70, kPlant: 1.161e-4, fmin: 30 },
    Fmin: 600,
  };
  const Fterm0 = P.F0 - P.Fbyp0;
  const Qt0 = P.Q0 - KW * P.Fbyp0 * P.TbypRise;
  const A0 = P.Tsa0 - (P.Tsup0 + P.dDist);
  const rDist = (P.dP0 - P.dPterm0) / (P.F0 * P.F0);

  function terminal(Q, Tsup, Tsa, dP, bypass) {
    const Twi = Tsup + P.dDist;
    const dPh = Math.max(dP, 0.02);
    const Fbyp = bypass ? P.Fbyp0 * Math.sqrt(dPh / P.dP0) : 0;
    const Qbyp = KW * Fbyp * P.TbypRise;
    const Qt = Math.max(Q - Qbyp, 1), qr = Qt / Qt0;
    const A = Tsa - Twi;
    let need = A > 0.3 ? Fterm0 * qr * Math.pow(A0 / A, P.k) : Fterm0 * qr * 20;
    let dPterm = P.dPterm0;
    for (let i = 0; i < 4; i++) { const Ft = need + Fbyp; dPterm = Math.max(dPh - rDist * Ft * Ft, 0.02); }
    const op = (x0, F) => x0 * Math.sqrt(F / Fterm0) * Math.pow(P.dPterm0 / dPterm, 0.25);
    const xMed = op(P.xMed0, need), xMax = op(P.xMax0, need);
    let TsaWorst = Tsa, sat = xMax > 100;
    if (sat) {
      const Aach = A0 * Math.pow(qr * Math.pow(P.xMax0 / 100, 2) * Math.sqrt(P.dPterm0 / dPterm), 1 / P.k);
      TsaWorst = Math.max(Tsa, Twi + Aach);
    }
    let Fterm = need, short = 0;
    if (xMed > 100) {
      Fterm = need * Math.pow(100 / xMed, 2);
      short = Qt * (1 - Math.pow(Fterm / need, 1 / (1 + P.k)));
    }
    const Tout = Twi + (Qt - short) / (KW * Fterm);
    const Ftot = Fterm + Fbyp;
    const Tret = (Fterm * Tout + Fbyp * (Twi + P.TbypRise)) / Ftot;
    const rackBase = Tsa + (short > 0 ? short / (KW * 60) : 0);
    return {
      Twi, Fbyp, Fterm, Ftot, Tout, Tret, dPterm, xMed: Math.min(100, xMed), xMax: Math.min(100, xMax), xMaxRaw: xMax,
      sat, TsaWorst, short, Qbyp,
      rack: { med: rackBase + P.rack.med, p90: rackBase + P.rack.p90, p95: rackBase + P.rack.p95, max: Math.max(rackBase, TsaWorst) + P.rack.max },
      Ptfan: P.Pfan0 * Math.pow(Math.max(Q, 1) / P.Q0, 2.8),
    };
  }

  function pump(F, dP) {
    const U = P.pump;
    let H = dP * 100 + U.kPlant * F * F;
    let f = 50 * Math.sqrt((H + U.B * F * F) / U.A), atMin = false, dPact = dP;
    if (f < U.fmin) { f = U.fmin; H = U.A * (f / 50) ** 2 - U.B * F * F; dPact = (H - U.kPlant * F * F) / 100; atMin = true; }
    if (f > 50) { f = 50; H = U.A - U.B * F * F; dPact = (H - U.kPlant * F * F) / 100; }
    return { f, H, P: F > 1 ? Math.max(0, F * H / (3600 * U.eta)) : 0, atMin, dPact };
  }

  function violations(r) {
    const v = [];
    if (r.xMax > P.valveLimit) v.push(`Worst AC valve ${r.xMax.toFixed(0)}% exceeds ${P.valveLimit}% limit`);
    if (r.rackP90 > P.rackLimit + 0.05) v.push(`Rack P90 inlet ${r.rackP90.toFixed(1)}°C exceeds ${P.rackLimit}°C cap`);
    if (r.Tto > P.towerLimit) v.push(`Tower outlet ${r.Tto.toFixed(1)}°C exceeds ${P.towerLimit}°C limit`);
    if (r.lift < P.liftMin) v.push(`Chiller lift ${r.lift.toFixed(1)}°C below ${P.liftMin}°C stability floor`);
    if (r.F < P.Fmin) v.push(`Chiller flow ${r.F.toFixed(0)} m³/h below ${P.Fmin} m³/h floor`);
    if (r.short > 1) v.push('Terminal cooling capacity deficit');
    return v;
  }

  function optimize(evalFn, space, base) {
    const grid = (vars, fine, center) => {
      const axes = vars.map((v) => {
        const st = fine ? v.step : v.step * 2, lo = fine ? Math.max(v.lo, center[v.k] - 2 * v.step) : v.lo, hi = fine ? Math.min(v.hi, center[v.k] + 2 * v.step) : v.hi;
        const a = []; for (let x = lo; x <= hi + 1e-9; x += st) a.push(Math.round(x * 1000) / 1000); return a;
      });
      const out = [];
      const rec = (i, cur) => {
        if (i === vars.length) { out.push(Object.assign({}, cur)); return; }
        axes[i].forEach((x) => { cur[vars[i].k] = x; rec(i + 1, cur); });
      };
      rec(0, {}); return out;
    };
    let best = null, n = 0;
    const dist = (S) => space.reduce((a, v) => a + Math.abs(S[v.k] - base[v.k]) / v.step, 0);
    const tryAll = (cands) => cands.forEach((c) => {
      const S = Object.assign({}, base, c), r = evalFn(S); n++;
      if (!r || violations(r).length) return;
      if (!best || r.obj < best.r.obj - 0.05 || (r.obj <= best.r.obj + 0.05 && dist(S) < dist(best.S))) best = { S, r };
    });
    tryAll([{}]);
    tryAll(grid(space, false));
    if (best) { const c = {}; space.forEach((v) => { c[v.k] = best.S[v.k]; }); tryAll(grid(space, true, c)); }
    return { best, n };
  }

  global.Joint = { P, KW, terminal, pump, violations, optimize };
})(window);

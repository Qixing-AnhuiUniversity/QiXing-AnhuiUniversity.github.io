/* Source + Terminal Coupled Hydraulic & Multi-Hall Model (NDA-Anonymized)
 * Calibrated from multi-month anonymized 5 MW data-center plant & terminal telemetry
 * plus chilled-water supply step-response testing.
 */
(function (global) {
  'use strict';
  const KW = 1.163;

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
    return { f, H, P: F > 1 ? F * H / (3600 * U.eta) : 0, atMin, dPact };
  }

  function violations(r) {
    const v = [];
    if (r.xMax > P.valveLimit) v.push(`Max valve ${r.xMax.toFixed(0)}% > ${P.valveLimit}%`);
    if (r.rackP90 > P.rackLimit + 0.05) v.push(`Rack P90 ${r.rackP90.toFixed(1)}°C > ${P.rackLimit}°C`);
    if (r.Tto > P.towerLimit) v.push(`Tower outlet ${r.Tto.toFixed(1)}°C > ${P.towerLimit}°C`);
    if (r.lift < P.liftMin) v.push(`Chiller lift ${r.lift.toFixed(1)}°C < ${P.liftMin}°C`);
    if (r.F < P.Fmin) v.push(`Chiller flow ${r.F.toFixed(0)} < ${P.Fmin} m³/h`);
    if (r.short > 1) v.push('Terminal cooling deficit');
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

  // 7 Anonymized Monitored Server Halls (231 in-row precision ACs total)
  const ROOMS = [
    { id: 'H1', zone: 'Zone 1', type: 'Type-A', sp: 23, units: 34, racks: 146, vm: 40.5, vx: 67.8, ti: 18.0, to: 24.9, ra: 28.8, rm: 24.5, r9: 26.5, rx: 29.2, pw: 8.9 },
    { id: 'H2', zone: 'Zone 1', type: 'Type-A', sp: 23, units: 25, racks: 106, vm: 44.5, vx: 68.4, ti: 18.0, to: 25.1, ra: 29.3, rm: 24.5, r9: 25.3, rx: 27.7, pw: 6.1 },
    { id: 'H3', zone: 'Zone 1', type: 'Type-B', sp: 23, units: 44, racks: 200, ti: 17.7, to: 23.9, rm: 24.2, r9: 25.7, rx: 31.6, pw: 6.4 },
    { id: 'H4', zone: 'Zone 1', type: 'Type-B', sp: 23, units: 34, racks: 148, ti: 17.7, to: 23.9, rm: 24.6, r9: 26.2, rx: 32.2, pw: 6.0 },
    { id: 'H5', zone: 'Zone 1', type: 'Type-A', sp: 23, units: 16, racks: 0, vm: 37.6, vx: 64.3, ti: 18.05, to: 24.65, ra: 27.8, pw: 4.3 },
    { id: 'H6', zone: 'Zone 3', type: 'Type-A', sp: 24, units: 50, racks: 5, vm: 28.2, vx: 52.8, ti: 18.4, to: 26.5, ra: 28.4, rm: 25.8, r9: 26.6, rx: 26.6, pw: 6.7 },
    { id: 'H7', zone: 'Zone 4', type: 'Type-B', sp: 24, units: 28, racks: 151, ti: 17.7, to: 25.45, rm: 26.5, r9: 30.2, rx: 36.8, pw: 3.2 },
  ];
  // 8 Anonymized Hydraulic Branches (5 Active + 3 Idle Bypass Loops)
  const BRANCHES = [
    { id: 'B1',  F: 84.7,  dT: 6.10, work: true },
    { id: 'B2',  F: 78.6,  dT: 5.17, work: true },
    { id: 'B3',  F: 172.0, dT: 7.17, work: true, est: true },
    { id: 'B4',  F: 173.9, dT: 6.82, work: true },
    { id: 'B5',  F: 143.1, dT: 5.61, work: true },
    { id: 'BP1', F: 214.8, dT: 0.52, work: false },
    { id: 'BP2', F: 60.0,  dT: 1.72, work: false, est: true },
    { id: 'BP3', F: 55.0,  dT: 0.00, work: false, est: true },
  ];
  const J0 = terminal(P.Q0, P.Tsup0, P.Tsa0, P.dP0, true);
  const dTw0 = BRANCHES.filter((b) => b.work).reduce((a, b) => a + b.F * b.dT, 0) / BRANCHES.filter((b) => b.work).reduce((a, b) => a + b.F, 0);

  function rooms(J, Tsa, Q) {
    const k = (J.Tout - J.Twi) / (J0.Tout - J0.Twi), ds = Tsa - P.Tsa0, qf = Math.pow(Math.max(Q, 1) / P.Q0, 2.8);
    const up = J.rack.med - (Tsa + P.rack.med);
    return ROOMS.map((R) => {
      const sa = R.sp + ds, ti = J.Twi + (R.ti - J0.Twi);
      return {
        id: R.id, zone: R.zone, type: R.type, units: R.units, racks: R.racks, run: R.units, sp: sa,
        ti, to: ti + (R.to - R.ti) * k, sa: R.type === 'Type-A' ? sa : null, ct: R.type === 'Type-B' ? sa : null,
        ra: R.ra != null ? sa + (R.ra - R.sp) * Math.pow(Math.max(Q, 300) / P.Q0, 0.2) : null,
        vm: R.vm != null ? Math.min(100, J.xMed * R.vm / J0.xMed) : null, vx: R.vx != null ? Math.min(100, J.xMaxRaw * R.vx / J0.xMaxRaw) : null,
        rm: R.rm != null ? R.rm + ds + up : null, r9: R.r9 != null ? R.r9 + ds + up : null, rx: R.rx != null ? R.rx + ds + up : null,
        pw: R.pw * qf,
      };
    });
  }
  function branches(J) {
    const W = BRANCHES.filter((b) => b.work), N = BRANCHES.filter((b) => !b.work);
    const sw = W.reduce((a, b) => a + b.F, 0), sn = N.reduce((a, b) => a + b.F, 0), k = (J.Tout - J.Twi) / dTw0;
    return BRANCHES.map((b) => {
      const F = b.work ? J.Fterm * b.F / sw : J.Fbyp * b.F / sn, dT = b.work ? b.dT * k : b.dT;
      return { id: b.id, F, Ts: J.Twi, Tr: J.Twi + dT, dT, Q: KW * F * dT, work: b.work, meter0: !!b.est };
    });
  }

  global.Joint = { P, KW, terminal, pump, violations, optimize, ROOMS, BRANCHES, rooms, branches };
})(window);

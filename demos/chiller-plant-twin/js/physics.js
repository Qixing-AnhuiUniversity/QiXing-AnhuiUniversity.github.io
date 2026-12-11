/* 5 MW Water-Cooled Chiller Plant Grey-Box Physics Engine (NDA-Anonymized)
 * Calibrated from multi-month anonymized 5 MW data-center telemetry + step-response tests.
 */
(function (global) {
  'use strict';

  const CPW = 4.186;
  const RHO = 995;
  const KW = 1.163;

  const PARAMS = {
    eta: 0.688,
    liftMin: 8,
    Qrated: 10500,
    MA50: 270,
    FcwPerHz: 28.82,
    hxEps: 0.75,
    kPlant: 1.161e-4,
    dDist: 0.08,
    units: [
      { name: 'Unit 1', tw: { c: 1.479, n: 1.059, a0: 0.30 }, ke: 0.000207, kc: 0.000152, pumpA: 457, pumpB: 6.12e-5, pumpEta: 0.70, cpP34: 67.1 },
      { name: 'Unit 2', tw: { c: 1.250, n: 1.120, a0: 0.25 }, ke: 0.000237, kc: 0.000260, pumpA: 477, pumpB: 6.12e-5, pumpEta: 0.75, cpP34: 66.0 },
      { name: 'Unit 3', tw: { c: 1.031, n: 1.184, a0: 0.20 }, ke: 0.000267, kc: 0.000370, pumpA: 497, pumpB: 6.12e-5, pumpEta: 0.80, cpP34: 65.1 },
    ],
    floors: {
      names: ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7', 'Z8'],
      share: [0.12, 0.13, 0.13, 0.12, 0.13, 0.13, 0.12, 0.12],
      openFac: [1.0, 1.0, 0.68, 1.0, 1.0, 1.0, 1.0, 1.0],
      rackAdj: [-0.1, 0, 1.2, 1.9, 0, 0, 0, 0],
      Fnom: 1029, rackLimit: 27,
    },
    tank: { V: 1500, disMax: 125, chPerPct: 1.5 },
  };

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function psat(T) { return 0.61094 * Math.exp(17.625 * T / (T + 243.04)); }
  function hsat(T) { const p = psat(T); const W = 0.622 * p / (101.325 - p); return 1.006 * T + W * (2501 + 1.86 * T); }
  function bisect(f, lo, hi, it) {
    let flo = f(lo), fhi = f(hi);
    if (flo * fhi > 0) return Math.abs(flo) < Math.abs(fhi) ? lo : hi;
    for (let i = 0; i < (it || 30); i++) {
      const mid = 0.5 * (lo + hi), fm = f(mid);
      if (fm * flo <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
    }
    return 0.5 * (lo + hi);
  }
  function fanPower(f) { return f > 0 ? 0.9 + 28.6 * Math.pow(f / 50, 2.8) : 0; }
  function partLoad(PLR) {
    let f = 1;
    if (PLR < 0.40) f -= 2.5 * (0.40 - PLR) * (0.40 - PLR);
    if (PLR > 0.85) f -= 0.8 * (PLR - 0.85) * (PLR - 0.85);
    return Math.max(0.6, f);
  }
  function wetBulbToRH(Tdb, WB) {
    const h = hsat(WB); const Ws = 0.622 * psat(Tdb) / (101.325 - psat(Tdb));
    const W = Math.max(0, (h - 1.006 * Tdb) / (2501 + 1.86 * Tdb));
    return clamp(100 * W / Ws, 1, 100);
  }

  function towerQ(tw, f, nRun, Fcw, Tti, Tto, WB) {
    const mw = Fcw * RHO / 3600;
    const ma = PARAMS.MA50 / 4 * (nRun * (tw.a0 + (1 - tw.a0) * f / 50) + (4 - nRun) * tw.a0);
    const dT = Tti - Tto;
    const cs = dT > 0.02 ? (hsat(Tti) - hsat(Tto)) / dT : (hsat(Tto + 0.05) - hsat(Tto - 0.05)) / 0.1;
    const ms = mw * CPW / (ma * cs);
    const NTU = tw.c * Math.pow(mw / ma, 1 + tw.n);
    let eps;
    if (Math.abs(1 - ms) < 1e-6) eps = NTU / (1 + NTU);
    else { const e = Math.exp(-NTU * (1 - ms)); eps = (1 - e) / (1 - ms * e); }
    return eps * ma * (hsat(Tti) - hsat(WB));
  }
  function solveTto(tw, f, nRun, Fcw, WB, heat) {
    const Ccw = KW * Fcw;
    const g = (Tto) => { const h = heat(Tto); const Tti = Tto + h.Qtw / Ccw; return towerQ(tw, f, nRun, Fcw, Tti, Tto, WB) - h.Qtw; };
    return bisect(g, WB + 0.02, WB + 45, 28);
  }

  function chiller(U, Qe, Tout, Tci, Fcw) {
    if (Qe <= 1) return { P: 0, Qc: 0, Tco: Tci, Tcs: Tci, Tes: Tout, lift: 0, liftRaw: 0, COP: 0 };
    const Ccw = KW * Fcw;
    let P = Qe / 12, Qc = Qe, Tco = Tci, Tcs = Tci, Tes = Tout, liftRaw = 0;
    for (let i = 0; i < 6; i++) {
      Qc = Qe + P; Tco = Tci + Qc / Ccw; Tcs = Tco + U.kc * Qc; Tes = Tout - U.ke * Qe;
      liftRaw = Tcs - Tes;
      const lift = Math.max(PARAMS.liftMin, liftRaw);
      P = Qe * lift / (PARAMS.eta * partLoad(Qe / PARAMS.Qrated) * (Tes + 273.15));
    }
    Qc = Qe + P; Tco = Tci + Qc / Ccw;
    return { P, Qc, Tco, Tcs, Tes, lift: liftRaw, liftRaw, COP: Qe / P };
  }

  function idleUnit(ui) {
    return { ui, name: PARAMS.units[ui].name, on: false, chillerOn: false, tripped: false, mode: 1, Qe: 0, P: 0, load: 0, COP: 0,
      Tes: null, Tcs: null, lift: null, Tr: null, Tmid: null, Tout: null, Tci: null, Tco: null, Tto: null, Tti: null, approach: null,
      fan: 0, nTowers: 0, Pfans: 0, cpF: 0, Pcp: 0, Fcw: 0, chwpF: 0, Pchwp: 0, Fchw: 0, dPact: null, Qhx: 0, hxActive: false, Qtw: 0,
      atFanMax: false, atFanMin: false, cpAtMin: false, chwpAtMin: false };
  }

  function solveUnit(ui, S, E, Tr, Fchw, prev) {
    const U = PARAMS.units[ui];
    if (!S.unitsOn[ui]) return idleUnit(ui);
    const mode = S.mode;
    const tripped = (E.trips && E.trips[ui] > 0);
    const capFactor = tripped ? 0 : (E.restart ? E.restart[ui] : 1);
    const chillerAvail = mode !== 3 && !tripped;
    const Fu = Math.max(Fchw, 1);
    const Cchw = KW * Fu;
    let fcp = (prev && prev.cpF) ? prev.cpF : Math.max(S.cpFmin, 34);
    let best = null;
    for (let it = 0; it < 4; it++) {
      const Fcw = PARAMS.FcwPerHz * fcp, Ccw = KW * Fcw;
      const heat = (Tto) => {
        let Qhx = 0, Tmid = Tr, Tcw1 = Tto;
        if ((mode === 2 || mode === 3) && Tr > Tto) {
          const Cmin = Math.min(Cchw, Ccw);
          Qhx = PARAMS.hxEps * Cmin * (Tr - Tto); Tmid = Tr - Qhx / Cchw; Tcw1 = Tto + Qhx / Ccw;
        }
        let Qe = 0, Tout = Tmid, ch = null;
        if (chillerAvail) {
          Qe = Math.min(Cchw * Math.max(0, Tmid - S.Tset), PARAMS.Qrated * capFactor);
          Tout = Tmid - Qe / Cchw;
          ch = chiller(U, Qe, Tout, Tcw1, Fcw);
        }
        return { Qtw: Qhx + (ch ? ch.Qc : 0), Qhx, Qe, Tmid, Tout, Tcw1, ch };
      };
      const at = (f) => solveTto(U.tw, f, S.nTowers, Fcw, E.WB, heat);
      let f;
      if (S.fanMode === 'fixed') f = S.fanFixed;
      else if (mode === 2 || mode === 3) {
        const tmid = (ff) => heat(at(ff)).Tmid - S.Tset;
        if (tmid(50) > 0) f = 50;
        else if (tmid(15) < 0) f = 15;
        else f = bisect(tmid, 15, 50, 14);
      } else {
        const target = Math.max(E.WB + S.approach, S.lowLimit);
        const t50 = at(50), t15 = at(15);
        if (t50 >= target) f = 50;
        else if (t15 <= target) f = 15;
        else f = bisect((ff) => at(ff) - target, 15, 50, 14);
      }
      const Tto = at(f), h = heat(Tto);
      best = { f, Tto, h, fcp, Fcw };
      const Freq = h.Qtw / (KW * S.cdT);
      const fnew = clamp(Freq / PARAMS.FcwPerHz, S.cpFmin, 50);
      if (Math.abs(fnew - fcp) < 0.05) break;
      fcp = it < 2 ? fnew : 0.5 * (fcp + fnew);
    }
    const { f, Tto, h, Fcw } = best; fcp = best.fcp;
    const ch = h.ch || { P: 0, Qc: 0, Tco: h.Tcw1, Tcs: null, Tes: null, lift: null, COP: 0 };
    const Tti = Tto + h.Qtw / (KW * Fcw);
    const H0 = S.dP * 100 + PARAMS.kPlant * Fu * Fu;
    let chwpF = 50 * Math.sqrt((H0 + U.pumpB * Fu * Fu) / U.pumpA), H = H0, dPact = S.dP, chwpAtMin = false;
    if (chwpF < S.chwFmin) { chwpF = S.chwFmin; H = U.pumpA * (chwpF / 50) ** 2 - U.pumpB * Fu * Fu; dPact = (H - PARAMS.kPlant * Fu * Fu) / 100; chwpAtMin = true; }
    if (chwpF > 50) { chwpF = 50; H = U.pumpA - U.pumpB * Fu * Fu; dPact = (H - PARAMS.kPlant * Fu * Fu) / 100; }
    const Pchwp = Fchw > 1 ? Fchw * H / (3600 * U.pumpEta) : 0;
    const Pcp = U.cpP34 * Math.pow(fcp / 34, 2.8);
    const Pfans = S.nTowers * fanPower(f);
    return {
      ui, name: U.name, on: true, mode, tripped, chillerOn: chillerAvail, capFactor,
      Qe: h.Qe, P: ch.P, load: h.Qe / PARAMS.Qrated * 100, COP: ch.P > 0 ? h.Qe / ch.P : 0,
      Tes: ch.Tes, Tcs: ch.Tcs, lift: ch.P > 0 ? ch.liftRaw : null,
      Tr, Tmid: h.Tmid, Tout: h.Tout, Tci: h.Tcw1, Tco: Tti, Tto, Tti, approach: Tto - E.WB,
      fan: f, nTowers: S.nTowers, Pfans, cpF: fcp, Pcp, Fcw, chwpF, Pchwp, Fchw, dPact, head: H,
      Qhx: h.Qhx, hxActive: h.Qhx > 1, Qtw: h.Qtw,
      atFanMax: f >= 49.9, atFanMin: f <= 15.1, cpAtMin: fcp <= S.cpFmin + 0.01, chwpAtMin,
    };
  }

  function terminals(Ts, Qit, dP, S) {
    const J = global.Joint.terminal(Qit, Ts, S.Tsa, dP, S.bypass);
    const FL = PARAMS.floors;
    const floors = FL.names.map((nm, i) => {
      const Qi = Qit * FL.share[i], sh = J.short * FL.share[i];
      return { name: nm, Q: Qi, Qdel: Qi - sh, short: sh, F: J.Fterm * FL.share[i], open: Math.min(100, J.xMed * FL.openFac[i]),
        Twi: J.Twi, Two: J.Tout, dP: J.dPterm, rack: J.rack.med + FL.rackAdj[i], dT: J.Tout - J.Twi };
    });
    return { floors, F: J.Ftot, Fterm: J.Fterm, Fbyp: J.Fbyp, Tret: J.Tret, Qdel: Qit - J.short, short: J.short, J };
  }

  function tankFlows(S, tanks, override) {
    const T = PARAMS.tank; const groups = [];
    for (let g = 0; g < 2; g++) {
      const idx = [g * 3, g * 3 + 1, g * 3 + 2];
      const dis = override ? 100 : S.dis[g];
      const Fdis = T.disMax * dis / 100, Fch = T.chPerPct * S.ch[g];
      let wsum = 0, Tdis = 0;
      idx.forEach((i) => { const w = tanks[i].s > 0.005 ? tanks[i].s : 0.001; wsum += w; Tdis += w * (tanks[i].s > 0.005 ? tanks[i].Tc : tanks[i].Tw); });
      Tdis = wsum > 0 ? Tdis / wsum : 20;
      let wsum2 = 0, Tout = 0;
      idx.forEach((i) => { const w = 1.001 - tanks[i].s; wsum2 += w; Tout += w * (tanks[i].s < 0.995 ? tanks[i].Tw : tanks[i].Tc); });
      Tout = wsum2 > 0 ? Tout / wsum2 : 20;
      groups.push({ dis, ch: S.ch[g], Fdis, Fch, Tdis, Tout, idx });
    }
    return groups;
  }

  function solvePlant(S, E, tanks, st, steady, releaseOverride) {
    let Ts = st.Ts, dPring = clamp(Math.max(S.dP, st.dPact || S.dP), 0.05, 1.5);
    const unitsOn = S.unitsOn.map(Boolean); const nOn = unitsOn.filter(Boolean).length;
    let snap = null;
    const passes = steady ? (steady === true ? 5 : steady) : 1;
    for (let pass = 0; pass < passes; pass++) {
      const term = terminals(Ts, E.Qit, dPring, S);
      const tg = tankFlows(S, tanks, releaseOverride);
      const Fdis = tg[0].Fdis + tg[1].Fdis, Fch = tg[0].Fch + tg[1].Fch;
      const Tdis = Fdis > 0 ? (tg[0].Fdis * tg[0].Tdis + tg[1].Fdis * tg[1].Tdis) / Fdis : Ts;
      const Tchout = Fch > 0 ? (tg[0].Fch * tg[0].Tout + tg[1].Fch * tg[1].Tout) / Fch : term.Tret;
      const Fc = nOn > 0 ? Math.max(0, term.F + Fch - Fdis) : 0;
      const Trc = (term.F + Fch) > 0 ? (term.F * term.Tret + Fch * Tchout) / (term.F + Fch) : term.Tret;
      const Fu = nOn > 0 ? Fc / nOn : 0;
      const units = [0, 1, 2].map((ui) => solveUnit(ui, S, E, Trc, Fu, st.units ? st.units[ui] : null));
      const on = units.filter((u) => u.on);
      const Tcmix = on.length ? on.reduce((a, u) => a + u.Tout, 0) / on.length : Trc;
      const TsNew = (Fc + Fdis) > 0 ? (Fc * Tcmix + Fdis * Tdis) / (Fc + Fdis) : Trc;
      const dPacts = on.map((u) => u.dPact).filter((v) => v != null);
      const dPact = dPacts.length ? Math.max(...dPacts) : S.dP;
      const sum = (k) => units.reduce((a, u) => a + (u[k] || 0), 0);
      const Pch = sum('P'), Pchwp = sum('Pchwp'), Pcp = sum('Pcp'), Pfans = sum('Pfans');
      const Ptot = Pch + Pchwp + Pcp + Pfans;
      const Qtank = KW * Fdis * Math.max(0, Trc - Tdis);
      snap = {
        units, term, tank: { groups: tg, Fdis, Fch, Tdis, Tchout }, TsNew, Trc, Fc, dPact,
        Pch, Pchwp, Pcp, Pfans, Ptot, Qe: sum('Qe'), Qhx: sum('Qhx'), Qtank, Ptfan: term.J.Ptfan, PtotAll: Ptot + term.J.Ptfan,
        Qdel: term.Qdel, Qit: E.Qit, EER: Ptot > 1 ? term.Qdel / Ptot : null, COPch: Pch > 5 ? sum('Qe') / Pch : null,
      };
      if (steady) { Ts = TsNew; dPring = clamp(Math.max(S.dP, dPact), 0.05, 1.5); st = Object.assign({}, st, { units }); }
    }
    return snap;
  }

  function stepTanks(tanks, groups, Ts, Tret, dt) {
    const V = PARAMS.tank.V, h = dt / 3600;
    groups.forEach((g) => {
      const n = g.idx.length;
      g.idx.forEach((i) => {
        const tk = tanks[i];
        const Fd = g.Fdis / n;
        const Fc = g.Fch * (1.001 - tk.s) / g.idx.reduce((a, j) => a + (1.001 - tanks[j].s), 0);
        const ds = (Fc - Fd) * h / V;
        if (Fd > 0) tk.Tw += (Tret - tk.Tw) * clamp(Fd * h / Math.max((1 - tk.s) * V, 30), 0, 1);
        if (Fc > 0) tk.Tc += (Ts - tk.Tc) * clamp(Fc * h / Math.max(tk.s * V, 30), 0, 1);
        tk.s = clamp(tk.s + ds, 0, 1);
        tk.Tw += (26 - tk.Tw) * clamp(h / (24 * 40), 0, 1);
        tk.Tc += (26 - tk.Tc) * clamp(h / (24 * 400), 0, 1);
      });
    });
  }

  function defaultSettings() {
    return {
      unitsOn: [true, false, false], mode: 1, Tset: 17.5, dP: 0.8, chwFmin: 30,
      cdT: 5.0, cpFmin: 34, fanMode: 'approach', approach: 3, lowLimit: 26.0, fanFixed: 35, nTowers: 4,
      dis: [0, 0], ch: [0, 7.5], autoRelease: true, Tsa: 23, bypass: true,
    };
  }
  function baselineOf(S) {
    const B = defaultSettings();
    B.unitsOn = S.unitsOn.slice(); B.dis = [0, 0]; B.ch = S.ch.slice();
    return B;
  }
  function initialTanks() {
    return [
      { s: 1, Tc: 17.0, Tw: 21.5 }, { s: 1, Tc: 16.8, Tw: 21.5 }, { s: 1, Tc: 17.0, Tw: 21.5 },
      { s: 1, Tc: 17.3, Tw: 21.5 }, { s: 0, Tc: 17.5, Tw: 24.0 }, { s: 0, Tc: 17.5, Tw: 22.3 },
    ];
  }

  global.Physics = { PARAMS, KW, hsat, psat, wetBulbToRH, fanPower, towerQ, chiller, solveUnit, terminals, solvePlant, stepTanks,
    defaultSettings, baselineOf, initialTanks, clamp };
})(window);

/* 5 MW Chiller Plant SCADA Digital Twin Controller (Live Dynamic Simulation — NDA-Anonymized) */
(function () {
  'use strict';
  const P = window.Physics;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const fmt = (v, d) => (v == null || isNaN(v) ? '—' : Number(v).toFixed(d == null ? 1 : d));
  const pad2 = (n) => String(n).padStart(2, '0');
  const fmtDT = (ms) => { const d = new Date(ms); return `Day ${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };

  const app = {
    running: true, simSpeed: 60,
    S: P.defaultSettings(),
    env: { wbMean: 21, dep: 3, autoDay: true, qMean: 4900, autoLoad: true },
    simTime: new Date(2026, 0, 1, 8, 0, 0).getTime(),
    dyn: null, snap: null, base: null, baseSt: null, disp: null, E: null,
    trend: [], lastTrend: -1, selected: 'chiller-0', view: 'plant',
  };
  function resetDyn() {
    app.dyn = { Ts: app.S.Tset, dPact: app.S.dP, Ft: 1000, units: null, tanks: P.initialTanks(), trips: [0, 0, 0], restart: [1, 1, 1], release: false, relT: 0, recT: 0 };
    app.disp = null; app.trend = []; app.lastTrend = -1; app.baseSt = null;
  }
  resetDyn();

  function envAt(ms) {
    const d = new Date(ms); const h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    const E = app.env, day = Math.sin(2 * Math.PI * (h - 9) / 24);
    const WB = E.autoDay ? E.wbMean + 1.2 * day : E.wbMean;
    const dep = E.autoDay ? Math.max(0, E.dep + 1.5 * day) : E.dep;
    const Tdb = WB + dep;
    const Qit = E.autoLoad ? E.qMean * (1 + 0.015 * Math.sin(2 * Math.PI * (h - 10) / 24)) : E.qMean;
    return { WB, Tdb, RH: P.wetBulbToRH(Tdb, WB), Qit, trips: app.dyn.trips, restart: app.dyn.restart };
  }
  function simStep(dt) {
    const D = app.dyn, S = app.S;
    app.simTime += dt * 1000;
    for (let u = 0; u < 3; u++) {
      if (D.trips[u] > 0) { D.trips[u] -= dt; if (D.trips[u] <= 0) { D.trips[u] = 0; D.restart[u] = 0; } }
      else if (D.restart[u] < 1) D.restart[u] = Math.min(1, D.restart[u] + dt / 120);
    }
    const E = envAt(app.simTime); app.E = E;
    const snap = P.solvePlant(S, E, D.tanks, D, false, D.release);
    D.Ts += (snap.TsNew - D.Ts) * (1 - Math.exp(-dt / 90));
    D.dPact = snap.dPact; D.Ft = snap.term.F; D.units = snap.units;
    P.stepTanks(D.tanks, snap.tank.groups, D.Ts, snap.Trc, dt);
    if (S.autoRelease) {
      D.relT = D.Ts > S.Tset + 1.5 ? D.relT + dt : 0;
      if (D.relT > 30) D.release = true;
      const busy = D.trips.some((x) => x > 0) || D.restart.some((x) => x < 1);
      if (D.release) { D.recT = (!busy && D.Ts < S.Tset + 0.4) ? D.recT + dt : 0; if (D.recT > 60) { D.release = false; D.recT = 0; } }
    } else D.release = false;
    app.snap = snap;
  }
  function simView() {
    const s = app.snap, E = app.E, D = app.dyn;
    const units = s.units.map((u) => ({
      on: u.on, mode: u.mode, tripped: u.tripped, chillerOn: u.chillerOn && u.P > 1, P: u.P, Qe: u.Qe, load: u.load, COP: u.COP,
      Tes: u.Tes, Tcs: u.Tcs, lift: u.lift, Tr: u.Tr, Tmid: u.Tmid, Tout: u.Tout, Tci: u.Tci, Tco: u.Tco, Tto: u.Tto, Tti: u.Tti, approach: u.approach,
      fans: [0, 1, 2, 3].map((i) => { const r = u.on && i < u.nTowers; return { run: r, f: r ? u.fan : 0, P: r ? P.fanPower(u.fan) : 0 }; }),
      Pfans: u.Pfans, cpF: u.cpF, Pcp: u.Pcp, Fcw: u.Fcw, chwpF: u.chwpF, Pchwp: u.Pchwp, Fchw: u.Fchw, dPact: u.dPact, head: u.head,
      Qhx: u.Qhx, hxActive: u.hxActive, set: app.S.Tset, atFanMax: u.atFanMax, atFanMin: u.atFanMin, cpAtMin: u.cpAtMin, chwpAtMin: u.chwpAtMin,
    }));
    const g = s.tank.groups;
    return {
      src: 'sim', env: { WB: E.WB, Tdb: E.Tdb, RH: E.RH },
      hdr: { Ts: D.Ts, Tr: s.Trc, F: s.Fc + s.tank.Fdis, Fterm: s.term.F, dP: s.dPact, dPset: app.S.dP, Fbyp: s.term.Fbyp },
      units, term: s.term.J,
      rooms: window.Joint.rooms(s.term.J, app.S.Tsa, E.Qit), branches: window.Joint.branches(s.term.J),
      floors: s.term.floors.map((f) => ({ name: f.name, Q: f.Q, Qdel: f.Qdel, short: f.short, F: f.F, Twi: f.Twi, Two: f.Two, open: f.open, rack: f.rack, dP: f.dP })),
      tanks: D.tanks.map((t) => ({ s: t.s, Tc: t.Tc, Tw: t.Tw, T: t.s * t.Tc + (1 - t.s) * t.Tw })),
      tv: { dis: g.map((x) => x.dis), ch: g.map((x) => x.ch), F: g.map((x) => x.Fdis - x.Fch), Tc: g.map((x) => (x.Fdis >= x.Fch ? x.Tdis : D.Ts)) },
      tot: { Ptot: s.Ptot, Pch: s.Pch, Pchwp: s.Pchwp, Pcp: s.Pcp, Pfans: s.Pfans, Qit: s.Qit, Qdel: s.Qdel, Qe: s.Qe, Qhx: s.Qhx, Qtank: s.Qtank, COPch: s.COPch, EER: s.EER, Ptfan: s.Ptfan, PtotAll: s.PtotAll },
      release: D.release, trips: D.trips.slice(),
    };
  }
  const TAU = { f: 60, cpF: 25, chwpF: 20, P: 40, Pfans: 60, Pcp: 25, Pchwp: 20, Ptot: 40, Pch: 40, Tto: 120, Tti: 120, Tco: 90, Tci: 90, Tcs: 90, Tes: 60,
    Tout: 60, Tr: 120, Two: 120, Twi: 90, rack: 180, open: 30, F: 20, Fcw: 25, Fchw: 20, Fterm: 20, Qe: 60, load: 60, COP: 60, lift: 90, approach: 120, EER: 40, COPch: 40 };
  function smooth(cur, tgt, dt) {
    if (cur == null || tgt == null || typeof tgt !== 'object') return tgt;
    if (Array.isArray(tgt)) return tgt.map((t, i) => smooth(cur[i], t, dt));
    const out = {};
    for (const k in tgt) {
      const t = tgt[k], c = cur[k];
      if (typeof t === 'number' && typeof c === 'number' && isFinite(t) && isFinite(c)) out[k] = c + (t - c) * (1 - Math.exp(-dt / (TAU[k] || 30)));
      else if (t && typeof t === 'object') out[k] = smooth(c, t, dt);
      else out[k] = t;
    }
    return out;
  }
  function tickSim(simDt) {
    const n = Math.max(1, Math.ceil(simDt / 60)), h = simDt / n;
    for (let i = 0; i < n; i++) {
      simStep(h);
      const tgt = simView();
      app.disp = app.disp ? smooth(app.disp, tgt, h) : tgt;
      app.disp.units.forEach((u) => { if (u.tripped || !u.chillerOn) { u.P = 0; u.Qe = 0; u.load = 0; u.COP = null; } });
      if (app.lastTrend < 0 || app.simTime - app.lastTrend >= 60000) { pushTrend(); app.lastTrend = app.simTime; }
    }
    computeBaseline();
  }
  function computeBaseline() {
    const Eb = Object.assign({}, app.E, { trips: [0, 0, 0], restart: [1, 1, 1] });
    app.base = P.solvePlant(P.baselineOf(app.S), Eb, app.dyn.tanks, app.baseSt || { Ts: 17.5, dPact: 0.8, Ft: 1000, units: null }, true, false);
    app.baseSt = { Ts: app.base.TsNew, dPact: app.base.dPact, Ft: app.base.term.F, units: app.base.units };
  }
  function refreshNow() { simStep(0); app.disp = simView(); computeBaseline(); refreshUI(); }
  function pushTrend() {
    const v = app.disp; if (!v) return;
    const on = v.units.filter((u) => u.on && u.Tto != null);
    app.trend.push({ t: app.simTime, Ptot: v.tot.Ptot, Pbase: app.base ? app.base.Ptot : null, Pch: v.tot.Pch, Pchwp: v.tot.Pchwp, Pcp: v.tot.Pcp, Pfans: v.tot.Pfans,
      Ts: v.hdr.Ts, Tto: on.length ? on.reduce((a, u) => a + u.Tto, 0) / on.length : null, WB: v.env.WB });
    if (app.trend.length > 1440) app.trend.shift();
  }

  /* ---------- Controls ---------- */
  const PRESETS = {
    'Mild Baseline (21°C WB)': { env: { wbMean: 21, dep: 3, autoDay: true, qMean: 4900, autoLoad: true }, S: {} },
    'Summer Heatwave (26°C WB)': { env: { wbMean: 26, dep: 5, autoDay: true, qMean: 5000, autoLoad: true }, S: { unitsOn: [false, false, true], Tset: 17, approach: 2, lowLimit: 22.5 } },
    'Cool Transition (Partial Free)': { env: { wbMean: 12, dep: 4, autoDay: true, qMean: 4900, autoLoad: true }, S: { mode: 2, lowLimit: 12 } },
    'Winter (Full Free Cooling)': { env: { wbMean: 4, dep: 3, autoDay: true, qMean: 4900, autoLoad: true }, S: { mode: 3, lowLimit: 10 } },
  };
  const CONTROLS = [
    { title: 'Ambient & IT Load', items: [
      { k: 'env.wbMean', label: 'Mean Wet-Bulb Temp', min: 0, max: 30, step: 0.1, unit: '°C', d: 1, hint: 'Mild ~21°C, peak summer ~26°C' },
      { k: 'env.dep', label: 'Dry-Bulb Depression (DB - WB)', min: 0, max: 12, step: 0.5, unit: '°C', d: 1 },
      { k: 'env.autoDay', type: 'check', label: 'Diurnal weather cycle (afternoon peak)' },
      { k: 'env.qMean', label: 'Data-Center IT Heat Load', min: 1500, max: 12000, step: 50, unit: 'kW', d: 0, hint: 'Baseline ~4,900 kW' },
      { k: 'env.autoLoad', type: 'check', label: 'Small diurnal IT load variation' },
    ] },
    { title: 'Chillers & Mode', items: [
      { k: 'S.unitsOn', type: 'units', label: 'Active Cooling Units' },
      { k: 'S.mode', type: 'radio', label: 'Cooling Mode', options: [[1, 'Mechanical'], [2, 'Partial Free'], [3, 'Full Free']] },
      { k: 'S.Tset', label: 'CHW Supply Temp Setpoint', min: 14, max: 22, step: 0.25, unit: '°C', d: 2, hint: 'High-temp DC chilled water (baseline 17.5°C)' },
      { type: 'button', label: '⚡ Simulate Chiller Trip (3-min Outage)', action: 'trip', cls: 'danger' },
    ] },
    { title: 'Chilled-Water Loop', items: [
      { k: 'S.dP', label: 'CHW Header dP Setpoint', min: 0.3, max: 1.4, step: 0.05, unit: 'bar', d: 2, hint: 'Baseline 0.80 bar (median valve 43%, max 68%)' },
      { k: 'S.chwFmin', label: 'CHW Pump Min Frequency', min: 20, max: 40, step: 1, unit: 'Hz', d: 0 },
      { k: 'S.bypass', type: 'check', label: 'Idle bypass loop open (~330 m³/h zero-cooling waste)' },
    ] },
    { title: 'Server Hall Terminals', items: [
      { k: 'S.Tsa', label: 'In-Row AC Supply Air Setpoint', min: 20, max: 26, step: 0.5, unit: '°C', d: 1, hint: 'Baseline 23°C (keeps rack P90 <= 27°C)' },
    ] },
    { title: 'Condenser-Water Loop', items: [
      { k: 'S.cdT', label: 'Condenser Delta-T Setpoint', min: 2, max: 7, step: 0.5, unit: '°C', d: 1, hint: 'Baseline 5°C' },
      { k: 'S.cpFmin', label: 'CW Pump Min Frequency', min: 25, max: 45, step: 1, unit: 'Hz', d: 0, hint: 'Baseline 34 Hz' },
    ] },
    { title: 'Cooling Towers', items: [
      { k: 'S.fanMode', type: 'radio', label: 'Tower Fan Control', options: [['approach', 'Approach Target'], ['fixed', 'Fixed Hz']] },
      { k: 'S.approach', label: 'Approach Setpoint (TwO - WB)', min: 1, max: 8, step: 0.5, unit: '°C', d: 1, hint: 'Baseline 3.0°C' },
      { k: 'S.lowLimit', label: 'Tower Outlet Lower Limit', min: 10, max: 30, step: 0.5, unit: '°C', d: 1, hint: 'Baseline 26°C floor (lower to 24°C for mild savings)' },
      { k: 'S.fanFixed', label: 'Fixed Fan Speed', min: 15, max: 50, step: 0.5, unit: 'Hz', d: 1 },
      { k: 'S.nTowers', label: 'Active Towers per Unit', min: 1, max: 4, step: 1, unit: 'towers', d: 0 },
    ] },
    { title: 'Thermal Storage Tanks (TES)', items: [
      { k: 'S.dis.0', label: 'Tanks 1–3 Discharge Valve', min: 0, max: 100, step: 5, unit: '%', d: 0 },
      { k: 'S.dis.1', label: 'Tanks 4–6 Discharge Valve', min: 0, max: 100, step: 5, unit: '%', d: 0 },
      { k: 'S.ch.0', label: 'Tanks 1–3 Charge Valve', min: 0, max: 30, step: 0.5, unit: '%', d: 1 },
      { k: 'S.ch.1', label: 'Tanks 4–6 Charge Valve', min: 0, max: 30, step: 0.5, unit: '%', d: 1 },
      { k: 'S.autoRelease', type: 'check', label: 'Auto-discharge TES on chiller trip' },
    ] },
  ];
  function pathGet(k) { const [root, ...rest] = k.split('.'); let o = root === 'env' ? app.env : app.S; for (const r of rest) o = o[r]; return o; }
  function pathSet(k, v) { const [root, ...rest] = k.split('.'); let o = root === 'env' ? app.env : app.S; for (let i = 0; i < rest.length - 1; i++) o = o[rest[i]]; o[rest[rest.length - 1]] = v; }
  function buildControls() {
    const box = $('#left-sim'); box.innerHTML = '';
    const pr = document.createElement('div');
    pr.innerHTML = '<h2 class="sec">Quick Scenarios</h2><div class="presets"></div>';
    Object.keys(PRESETS).forEach((name) => {
      const b = document.createElement('button'); b.className = 'btn'; b.textContent = name;
      b.addEventListener('click', () => applyPreset(name)); pr.querySelector('.presets').appendChild(b);
    });
    box.appendChild(pr);
    CONTROLS.forEach((grp) => {
      const h = document.createElement('h2'); h.className = 'sec'; h.textContent = grp.title; box.appendChild(h);
      grp.items.forEach((it) => box.appendChild(buildControl(it)));
    });
    const rs = document.createElement('div'); rs.className = 'ctl-foot';
    rs.innerHTML = '<button class="btn" id="btn-reset">↺ Reset to Baseline</button>';
    rs.querySelector('button').addEventListener('click', () => applyPreset('Mild Baseline (21°C WB)'));
    box.appendChild(rs);
    syncControls();
  }
  function buildControl(it) {
    const d = document.createElement('div'); d.className = 'ctl';
    if (it.type === 'check') {
      d.innerHTML = `<label class="chk"><input type="checkbox" data-k="${it.k}"> ${it.label}</label>`;
      d.querySelector('input').addEventListener('change', (e) => { pathSet(it.k, e.target.checked); onChange(); });
    } else if (it.type === 'radio') {
      d.innerHTML = `<div class="ctl-top"><span>${it.label}</span></div><div class="seg" data-k="${it.k}"></div>`;
      it.options.forEach(([val, lab]) => {
        const b = document.createElement('button'); b.textContent = lab; b.dataset.v = val;
        b.addEventListener('click', () => { pathSet(it.k, typeof val === 'number' ? +val : val); if (it.k === 'S.mode' && val === 3 && app.S.lowLimit > 15) app.S.lowLimit = 10; onChange(); });
        d.querySelector('.seg').appendChild(b);
      });
    } else if (it.type === 'units') {
      d.innerHTML = `<div class="ctl-top"><span>${it.label}</span><span class="hint">Multi-select</span></div><div class="seg" data-k="units"></div>`;
      [0, 1, 2].forEach((u) => {
        const b = document.createElement('button'); b.textContent = `Unit ${u + 1}`; b.dataset.u = u;
        b.addEventListener('click', () => { app.S.unitsOn[u] = !app.S.unitsOn[u]; onChange(); });
        d.querySelector('.seg').appendChild(b);
      });
    } else if (it.type === 'button') {
      d.className = 'ctl ctl-btn'; d.innerHTML = `<button class="btn ${it.cls || ''}">${it.label}</button>`;
      d.querySelector('button').addEventListener('click', () => action(it.action));
    } else {
      d.innerHTML = `<div class="ctl-top"><span>${it.label}</span><b data-v="${it.k}">—</b></div>
        <input type="range" min="${it.min}" max="${it.max}" step="${it.step}" data-k="${it.k}">${it.hint ? `<div class="hint">${it.hint}</div>` : ''}`;
      const inp = d.querySelector('input');
      inp.addEventListener('input', () => { pathSet(it.k, +inp.value); d.querySelector('b').textContent = fmt(+inp.value, it.d) + ' ' + it.unit; onChange(); });
      d.dataset.fmt = JSON.stringify({ d: it.d, unit: it.unit });
    }
    return d;
  }
  function syncControls() {
    $$('#left-sim input[type=range]').forEach((inp) => {
      const k = inp.dataset.k, v = pathGet(k); inp.value = v;
      const f = JSON.parse(inp.closest('.ctl').dataset.fmt); inp.closest('.ctl').querySelector('b').textContent = fmt(v, f.d) + ' ' + f.unit;
    });
    $$('#left-sim input[type=checkbox]').forEach((c) => { c.checked = !!pathGet(c.dataset.k); });
    $$('#left-sim .seg[data-k]').forEach((seg) => {
      if (seg.dataset.k === 'units') $$('button', seg).forEach((b) => b.classList.toggle('on', !!app.S.unitsOn[+b.dataset.u]));
      else { const v = pathGet(seg.dataset.k); $$('button', seg).forEach((b) => b.classList.toggle('on', String(v) === b.dataset.v)); }
    });
    const fixed = app.S.fanMode === 'fixed';
    $$('#left-sim input[data-k="S.fanFixed"]').forEach((i) => i.closest('.ctl').classList.toggle('dim', !fixed));
    $$('#left-sim input[data-k="S.approach"], #left-sim input[data-k="S.lowLimit"]').forEach((i) => i.closest('.ctl').classList.toggle('dim', fixed));
  }
  function onChange() { syncControls(); if (!app.running) refreshNow(); }
  function warmUp(hours) {
    app.simTime -= hours * 3600e3;
    simStep(0); app.disp = simView(); computeBaseline(); pushTrend(); app.lastTrend = app.simTime;
    const n = Math.round(hours * 60);
    for (let i = 0; i < n; i++) { simStep(60); app.disp = smooth(app.disp, simView(), 60); if (i % 5 === 4) computeBaseline(); pushTrend(); app.lastTrend = app.simTime; }
    computeBaseline();
  }
  function applyPreset(name) {
    const p = PRESETS[name]; const S = P.defaultSettings();
    Object.assign(S, JSON.parse(JSON.stringify(p.S))); app.S = S; app.env = Object.assign({}, p.env);
    resetDyn(); warmUp(6);
    syncControls(); toast(`Loaded scenario: ${name}`); refreshUI();
  }
  function action(a) {
    if (a === 'trip') {
      const u = app.S.unitsOn.findIndex(Boolean);
      if (u < 0 || app.S.mode === 3) { toast('No mechanical chiller currently running'); return; }
      app.dyn.trips[u] = 180; app.dyn.restart[u] = 0;
      if (app.simSpeed > 10) { app.simSpeed = 10; buildSpeedOptions(); }
      if (!app.running) setRunning(true);
      toast(`Unit ${u + 1} Chiller TRIP (3 min) — watch TES tanks auto-discharge!`);
    }
  }

  const SIM_SPEEDS = [[1, 'Real-Time 1×'], [10, '10×'], [60, '1 s = 1 min'], [600, '1 s = 10 min'], [3600, '1 s = 1 hr']];
  function buildSpeedOptions() {
    const sel = $('#sel-speed');
    sel.innerHTML = SIM_SPEEDS.map(([v, l]) => `<option value="${v}" ${v === app.simSpeed ? 'selected' : ''}>${l}</option>`).join('');
  }
  function setRunning(r) { app.running = r; $('#btn-run').textContent = r ? '⏸ Pause' : '▶ Resume'; }

  const SERIES = [
    { key: 'Ptot', label: 'Plant Total', color: '#f8fafc', axis: 'L', on: true },
    { key: 'Pbase', label: 'Baseline Total', color: '#94a3b8', axis: 'L', dash: [6, 4], on: true },
    { key: 'Pch', label: 'Chillers', color: '#38bdf8', axis: 'L', on: true },
    { key: 'Pchwp', label: 'CHW Pumps', color: '#a78bfa', axis: 'L', on: false },
    { key: 'Pcp', label: 'CW Pumps', color: '#e879f9', axis: 'L', on: false },
    { key: 'Pfans', label: 'Towers', color: '#fbbf24', axis: 'L', on: true },
    { key: 'Ts', label: 'CHW Supply', color: '#22d3ee', axis: 'R', on: true },
    { key: 'Tto', label: 'Tower Out', color: '#fb923c', axis: 'R', on: true },
    { key: 'WB', label: 'Wet-Bulb', color: '#4ade80', axis: 'R', on: true },
  ];
  function buildChips() {
    const box = $('#chips'); box.innerHTML = '';
    SERIES.forEach((d) => {
      const b = document.createElement('button'); b.className = 'chip' + (d.on ? ' on' : ''); b.innerHTML = `<i style="background:${d.color}"></i>${d.label}`;
      b.addEventListener('click', () => { d.on = !d.on; b.classList.toggle('on', d.on); updateChart(); });
      box.appendChild(b);
    });
    $('#trend-note').textContent = 'Rolling 24h simulation window';
  }
  let chart = null;
  function updateChart() {
    const defs = SERIES.map((d) => Object.assign({}, d, { visible: d.on }));
    const t = [], s = {}; defs.forEach((d) => (s[d.key] = []));
    app.trend.forEach((r) => { t.push(r.t); defs.forEach((d) => s[d.key].push(r[d.key] == null ? null : r[d.key])); });
    chart.setSeries(defs); chart.setData(t, s, null); chart.draw();
  }

  function currentView() { return app.disp; }
  function updateKPI(v) {
    const t = v.tot;
    $('#k-ptot').textContent = fmt(t.Ptot, 0); $('#k-pch').textContent = fmt(t.Pch, 0); $('#k-pchwp').textContent = fmt(t.Pchwp, 0);
    $('#k-pcp').textContent = fmt(t.Pcp, 0); $('#k-pfan').textContent = fmt(t.Pfans, 0);
    $('#k-q').textContent = fmt(t.Qit, 0) + ' kW'; $('#k-cop').textContent = fmt(t.COPch, 1); $('#k-eer').textContent = fmt(t.EER, 1);
    $('#k-term').textContent = `Plus ~${fmt(t.Ptfan, 0)} kW in-row AC fans (7 halls) -> Source + Terminal Total: ${fmt(t.PtotAll, 0)} kW`;
  }
  function updateCompare(v) {
    if (!app.base) return;
    const cur = v.tot.Ptot, b = app.base.Ptot, d = cur - b;
    $('#c-base').textContent = fmt(b, 0); $('#c-cur').textContent = fmt(cur, 0);
    const el = $('#c-diff');
    const bad = v.units.some((u) => u.on && u.tripped) || v.hdr.Ts > app.S.Tset + 0.8 || (v.floors || []).some((f) => f.short > 5 || f.rack >= 27) || (v.term && v.term.sat);
    if (bad) { el.className = 'cmp-diff'; el.textContent = 'Cooling constraint breached — savings invalid'; $('#c-note').textContent = 'Chiller trip, high supply temp, or rack > 27°C invalidates energy comparison.'; return; }
    if (d < -0.5) { el.className = 'cmp-diff good'; el.textContent = `Saves ${fmt(-d, 1)} kW (${fmt(-d / b * 100, 1)}%) vs baseline`; }
    else if (d > 0.5) { el.className = 'cmp-diff bad'; el.textContent = `Uses +${fmt(d, 1)} kW (+${fmt(d / b * 100, 1)}%) vs baseline`; }
    else { el.className = 'cmp-diff'; el.textContent = 'Matches baseline power'; }
    $('#c-note').textContent = '';
  }
  function alertsFor(v) {
    const A = []; const add = (lv, s) => A.push([lv, s]);
    const on = v.units.filter((u) => u.on);
    if (!on.length) add('bad', 'No cooling unit running — chilled-water loop uncooled');
    v.units.forEach((u, i) => { if (u.on && u.tripped) add('bad', `Unit ${i + 1} Chiller TRIPPED — CHW temp rising`); });
    if (v.release) add('warn', 'TES tanks auto-discharging to ride through chiller outage');
    const S = app.S;
    if (v.hdr.Ts > S.Tset + 1) add('warn', `CHW supply ${fmt(v.hdr.Ts, 1)}°C > setpoint ${fmt(S.Tset, 1)}°C`);
    v.floors.forEach((f) => { if (f.rack >= 27) add('bad', `${f.name} rack inlet ${fmt(f.rack, 1)}°C >= 27°C`); else if (f.open >= 99) add('warn', `${f.name} valve saturated (100%)`); });
    const J = v.term;
    if (J) {
      if (J.sat) add('bad', `Worst AC valve saturated — supply drifting to ${fmt(J.TsaWorst, 1)}°C`);
      else if (J.xMax > 90) add('warn', `Worst AC valve ${fmt(J.xMax, 0)}% (> 90% cap)`);
      if (J.rack.p90 > 27.05) add('warn', `Facility rack P90 ${fmt(J.rack.p90, 1)}°C > 27°C cap`);
    }
    on.forEach((u) => {
      const n = v.units.indexOf(u) + 1;
      if (u.Tto > 32) add('bad', `Unit ${n} tower outlet ${fmt(u.Tto, 1)}°C > 32°C limit`);
      if (u.chillerOn && u.lift != null && u.lift < 8) add('warn', `Unit ${n} chiller lift ${fmt(u.lift, 1)}°C < 8°C surge floor`);
      if (u.chillerOn && u.load > 90) add('warn', `Unit ${n} load ${fmt(u.load, 0)}% — stage a second unit`);
      if (u.chwpAtMin) add('info', `Unit ${n} CHW pump at min Hz (actual dP ${fmt(u.dPact, 2)} bar)`);
      if (u.cpAtMin) add('info', `Unit ${n} CW pump at min Hz floor`);
    });
    if (S.mode === 3 && v.hdr.Ts > S.Tset + 0.5) add('warn', 'Full free cooling insufficient — switch to Partial Free mode');
    if (S.mode === 1 && on.length && v.env.WB < 14 && on[0].Tto < on[0].Tr - 2) add('tip', `Low wet-bulb (${fmt(v.env.WB, 1)}°C): switch to Partial Free mode to engage Plate HX!`);
    if (!A.length) add('ok', 'All plant & terminal guardrails nominal');
    return A;
  }
  function updateAlerts(v) { $('#alerts').innerHTML = alertsFor(v).map(([lv, s]) => `<li class="al al-${lv}">${s}</li>`).join(''); }

  function describe(id, v) {
    if (!v || !id) return null;
    const [kind, a, b] = id.split('-'); const rows = []; const row = (k, val) => rows.push([k, val]);
    const S = app.S; const unitRef = (i) => v.units[+i] || {};
    if (kind === 'tower') {
      const U = unitRef(a), T = (U.fans || [])[+b] || {};
      row('Status', !U.on ? 'Unit Standby' : T.run ? 'Running' : 'OFF');
      row('Fan Speed', fmt(T.f) + ' Hz'); row('Tower Fan Power', fmt(T.P) + ' kW');
      row('4-Tower Group Power', fmt(U.Pfans) + ' kW');
      row('Tower In / Out', `${fmt(U.Tti, 2)} -> ${fmt(U.Tto, 2)} °C`);
      row('Wet-Bulb / Approach', `${fmt(v.env.WB, 2)} °C / ${fmt(U.approach, 2)} °C`);
      return { title: `Unit ${+a + 1} · Tower #${+b + 1}`, rows };
    }
    if (kind === 'cp') {
      const U = unitRef(a);
      row('Status', U.on ? 'Running' : 'Standby'); row('Speed / Power', `${fmt(U.cpF)} Hz / ${fmt(U.Pcp)} kW`);
      row('CW Flow', fmt(U.Fcw, 0) + ' m³/h'); row('CW Delta-T', fmt(U.Tco != null && U.Tci != null ? U.Tco - U.Tci : null, 2) + ' °C');
      return { title: `Unit ${+a + 1} CW Pump`, rows };
    }
    if (kind === 'chwp') {
      const U = unitRef(a);
      row('Status', U.on ? 'Running' : 'Standby'); row('Speed / Power', `${fmt(U.chwpF)} Hz / ${fmt(U.Pchwp)} kW`);
      row('CHW Flow / Head', `${fmt(U.Fchw, 0)} m³/h / ${fmt(U.head, 0)} kPa`);
      row('Actual / Set dP', `${fmt(U.dPact, 2)} / ${fmt(S.dP, 2)} bar`);
      return { title: `Unit ${+a + 1} CHW Pump`, rows };
    }
    if (kind === 'chiller') {
      const U = unitRef(a);
      row('Status', !U.on ? 'Standby' : U.tripped ? 'TRIPPED' : U.chillerOn ? 'Running' : 'Comp OFF');
      row('Power / Cooling', `${fmt(U.P, 1)} kW / ${fmt(U.Qe, 0)} kW`);
      row('Load / COP', `${fmt(U.load, 1)}% / ${fmt(U.COP, 2)}`);
      row('CHW Ret -> Out', `${fmt(U.Tr, 2)} -> ${fmt(U.Tout, 2)} °C (Set ${fmt(S.Tset, 1)}°C)`);
      row('CW In -> Out', `${fmt(U.Tci, 2)} -> ${fmt(U.Tco, 2)} °C`);
      row('Evap / Cond / Lift', `${fmt(U.Tes, 2)} / ${fmt(U.Tcs, 2)} / ${fmt(U.lift, 2)} °C`);
      return { title: `Centrifugal Chiller ${+a + 1}`, rows };
    }
    if (kind === 'hx') {
      const U = unitRef(a);
      row('Status', U.on && U.hxActive ? 'Active' : 'Idle'); row('Heat Exchange', fmt(U.Qhx, 0) + ' kW');
      if (U.on) row('CHW Pre-Cooling', `${fmt(U.Tr, 2)} -> ${fmt(U.Tmid, 2)} °C (Tower ${fmt(U.Tto, 2)}°C)`);
      return { title: `Unit ${+a + 1} Plate Heat Exchanger`, rows };
    }
    if (kind === 'hdr') {
      row('Supply / Return', `${fmt(v.hdr.Ts, 2)} / ${fmt(v.hdr.Tr, 2)} °C`);
      row('Total / Bypass Flow', `${fmt(v.hdr.F, 0)} / ${fmt(v.hdr.Fbyp, 0)} m³/h`);
      row('Actual / Set dP', `${fmt(v.hdr.dP, 2)} / ${fmt(v.hdr.dPset, 2)} bar`);
      return { title: 'Main CHW Header', rows };
    }
    if (kind === 'floor') {
      const f = (v.floors || [])[+a] || {};
      row('Cooling Load', fmt(f.Q, 0) + ' kW'); row('Supply / Return', `${fmt(f.Twi, 2)} / ${fmt(f.Two, 2)} °C`);
      row('Flow / Valve', `${fmt(f.F, 0)} m³/h / ${fmt(f.open, 0)}%`);
      row('Avail dP / Rack Inlet', `${fmt(f.dP, 2)} bar / ${fmt(f.rack, 1)} °C`);
      return { title: `Server ${f.name || ''}`, rows };
    }
    if (kind === 'branch') {
      const d = (v.branches || []).find((x) => x.id === a) || {};
      row('Flow', fmt(d.F, 0) + ' m³/h'); row('Supply -> Return', `${fmt(d.Ts, 2)} -> ${fmt(d.Tr, 2)} °C (dT ${fmt(d.dT, 2)}°C)`);
      row('Thermal Load', fmt(d.Q, 0) + ' kW');
      if (d.F > 30 && d.dT < 1.8) row('Diagnostic', 'High flow with near-zero dT (idle bypass waste)');
      return { title: `Hydraulic Branch ${a}`, rows };
    }
    if (kind === 'room') {
      const d = (v.rooms || []).find((x) => x.id === a);
      if (!d) return { title: `Hall ${a}`, rows };
      row('Zone / Equipment', `${d.zone} · ${d.type} (${d.units} units)`);
      row('Water In -> Out', `${fmt(d.ti, 2)} -> ${fmt(d.to, 2)} °C`);
      row('Air Setpoint', fmt(d.sa != null ? d.sa : d.ct, 1) + ' °C');
      row('Valve Opening', d.vm != null ? `Med ${fmt(d.vm, 0)}%, Max ${fmt(d.vx, 0)}%` : 'Unmonitored (Type-B)');
      row('Rack Inlet', d.rm != null ? `Med ${fmt(d.rm, 1)} · P90 ${fmt(d.r9, 1)} · Peak ${fmt(d.rx, 1)} °C` : 'No rack sensors');
      row('In-Row Fan Power', fmt(d.pw, 1) + ' kW');
      return { title: `Server Hall ${a} (${d.zone})`, rows };
    }
    if (kind === 'tank') {
      const t = (v.tanks || [])[+a] || {};
      row('Mean Temp / SOC', `${fmt(t.T, 2)} °C / ${fmt((t.s || 0) * 100, 0)}%`);
      row('Cold / Warm Layers', `${fmt(t.Tc, 2)} / ${fmt(t.Tw, 2)} °C`);
      row('Role', 'Emergency stratified TES ride-through on chiller trip');
      return { title: `TES Tank #${+a + 1}`, rows };
    }
    if (kind === 'tv') {
      const g = +a;
      row('Discharge / Charge Valve', `${fmt(v.tv.dis[g], 0)}% / ${fmt(v.tv.ch[g], 1)}%`);
      row('Net Flow (+Disch)', fmt(v.tv.F[g], 0) + ' m³/h');
      return { title: g === 0 ? 'TES Bank 1–3 Valves' : 'TES Bank 4–6 Valves', rows };
    }
    if (kind === 'g') {
      const t = v.tot;
      if (a === 'power') { row('Plant Total', fmt(t.Ptot, 1) + ' kW'); row('Chillers / CHWP', `${fmt(t.Pch, 1)} / ${fmt(t.Pchwp, 1)} kW`); row('CWP / Towers', `${fmt(t.Pcp, 1)} / ${fmt(t.Pfans, 1)} kW`); return { title: 'Total Plant Power', rows }; }
      if (a === 'cop') { row('Chiller COP', fmt(t.COPch, 2)); return { title: 'Chiller COP', rows }; }
      row('Plant EER (Q/P)', fmt(t.EER, 2)); return { title: 'System Efficiency', rows };
    }
    return null;
  }
  function renderRows(d) { return d ? d.rows.map(([k, val]) => `<tr><th>${k}</th><td>${val}</td></tr>`).join('') : ''; }
  function updateDetail(v) {
    const d = describe(app.selected, v);
    $('#detail-title').textContent = d ? d.title : 'Equipment Inspector';
    $('#detail').innerHTML = d ? renderRows(d) : '<tr><td>Click any component in the diagram</td></tr>';
  }
  function updateClock() {
    $('#clock-main').textContent = fmtDT(app.simTime);
    $('#clock-sub').textContent = `Live Physics Sim · ${app.running ? 'Running' : 'Paused'}`;
  }
  function refreshUI() {
    const v = currentView(); if (!v) return;
    if (app.view === 'term') tview.update(v); else diagram.update(v);
    updateClock(); updateKPI(v); updateCompare(v); updateAlerts(v); updateDetail(v); updateChart();
    if (tipId) showTip(tipId, tipEvt);
  }

  let tipId = null, tipEvt = null;
  function showTip(id, e) {
    const tip = $('#tooltip');
    if (!id) { tip.classList.add('hidden'); tipId = null; return; }
    tipId = id; tipEvt = e;
    const d = describe(id, currentView()); if (!d) { tip.classList.add('hidden'); return; }
    tip.innerHTML = `<div class="tip-t">${d.title}</div><table>${renderRows(d)}</table>`;
    tip.classList.remove('hidden');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + 16, y = e.clientY + 16;
    if (x + w > window.innerWidth - 8) x = e.clientX - w - 16; if (y + h > window.innerHeight - 8) y = window.innerHeight - h - 8;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }

  /* ---------- Joint Optimizer ---------- */
  function evalPlant(S2) {
    const Eb = Object.assign({}, app.E, { trips: [0, 0, 0], restart: [1, 1, 1] });
    const snap = P.solvePlant(S2, Eb, app.dyn.tanks, app.baseSt || { Ts: S2.Tset, dPact: S2.dP, Ft: 1000, units: null }, 3, false);
    const on = snap.units.filter((u) => u.on), ch = on.filter((u) => u.chillerOn && u.P > 1), J = snap.term.J;
    if (!on.length) return null;
    return { obj: snap.PtotAll, xMax: J.xMax, rackP90: J.rack.p90, Tto: Math.max(...on.map((u) => u.Tto)),
      lift: ch.length ? Math.min(...ch.map((u) => (u.lift == null ? 99 : u.lift))) : 99, F: snap.Fc / on.length, short: snap.term.short, snap };
  }
  function bindingOf(r, x) {
    const L = window.Joint.P, out = [];
    if (r.xMax >= L.valveLimit - 3) out.push(`Max valve ${fmt(r.xMax, 0)}% (90% cap)`);
    if (r.Tto >= L.towerLimit - 0.5) out.push(`Tower outlet ${fmt(r.Tto, 1)}°C (32°C cap)`);
    if (r.F <= L.Fmin * 1.03) out.push(`Chiller flow ${fmt(r.F, 0)} m³/h (600 floor)`);
    if (r.lift <= L.liftMin + 0.3) out.push(`Lift ${fmt(r.lift, 1)}°C (8°C floor)`);
    if (r.snap.units.some((u) => u.on && u.chwpAtMin)) out.push('CHW pump min Hz floor');
    if (x.dP <= 0.3 + 1e-6) out.push('dP 0.30 bar lower bound');
    return out.length ? out.join('; ') : 'Interior chiller-pump-tower optimum';
  }
  let optBest = null;
  function runOptimizer() {
    const box = $('#opt-res'); box.innerHTML = '<span class="muted">Running coupled grid search...</span>'; $('#btn-opt-apply').disabled = true;
    setTimeout(() => {
      const t0 = performance.now(), S0 = JSON.parse(JSON.stringify(app.S));
      const fanVar = S0.fanMode === 'fixed' ? { k: 'fanFixed', lo: 15, hi: 50, step: 2.5 } : { k: 'approach', lo: 1.5, hi: 7, step: 0.5 };
      const space = [{ k: 'Tset', lo: 15.5, hi: 21, step: 0.25 }, { k: 'dP', lo: 0.3, hi: 1.2, step: 0.05 }, fanVar];
      const now = evalPlant(S0), o1 = window.Joint.optimize(evalPlant, space, S0);
      const o2 = S0.bypass ? window.Joint.optimize(evalPlant, space, Object.assign({}, S0, { bypass: false })) : null;
      if (!now || !o1.best) { box.innerHTML = '<span class="muted">No feasible combination under active constraints.</span>'; return; }
      optBest = o1.best.S; $('#btn-opt-apply').disabled = false;
      const b = o1.best.r, x = o1.best.S, sv = now.obj - b.obj;
      const dv = (k) => { const v = b.snap[k] - now.snap[k]; return Math.abs(v) < 0.5 ? '0' : (v > 0 ? '+' : '-') + fmt(Math.abs(v), 0); };
      const fanTxt = (y) => (y.fanMode === 'fixed' ? `Fan ${fmt(y.fanFixed, 1)} Hz` : `Approach ${fmt(y.approach, 1)}°C`);
      let h = `<div><b>Optimal</b>: CHW <b>${fmt(x.Tset, 2)}°C</b> &middot; dP <b>${fmt(x.dP, 2)} bar</b> &middot; <b>${fanTxt(x)}</b></div>`
        + `<div><b>Total Power</b>: ${fmt(now.obj, 0)} &rarr; ${fmt(b.obj, 0)} kW (${sv > 0.5 ? `<b class="good">-${fmt(sv, 0)} kW / ${fmt(sv / now.obj * 100, 1)}%</b>` : 'near-optimal'})</div>`
        + `<div class="muted">Chiller ${dv('Pch')} &middot; CHWP ${dv('Pchwp')} &middot; CWP ${dv('Pcp')} &middot; Tower ${dv('Pfans')} kW</div>`
        + `<div><b>Binding</b>: ${bindingOf(b, x)}</div>`;
      if (o2 && o2.best) {
        const c = o2.best.r, y = o2.best.S;
        h += `<div class="opt-alt"><b>+ Shut Idle Bypass</b>: CHW ${fmt(y.Tset, 2)}°C, dP ${fmt(y.dP, 2)} bar &rArr; ${fmt(c.obj, 0)} kW (<b class="good">-${fmt(now.obj - c.obj, 0)} kW</b>).</div>`;
      }
      h += `<div class="muted small">Evaluated ${o1.n + (o2 ? o2.n : 0)} candidates in ${fmt((performance.now() - t0) / 1000, 2)} s.</div>`;
      box.innerHTML = h;
    }, 30);
  }

  /* ---------- Modals ---------- */
  function openModal(html) { $('#modal-body').innerHTML = html; $('#modal').classList.remove('hidden'); }
  function tableAll(v) {
    const T = (head, rows) => `<table class="tbl"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const u = v.units; const ur = (lab, f) => [lab, ...u.map((x) => (x.on ? f(x) : 'Standby'))]; const t = v.tot;
    let h = `<h2>Live Plant Telemetry (${fmtDT(app.simTime)})</h2>`;
    h += '<h3>Ambient &amp; Load</h3>' + T(['Metric', 'Value'], [['Wet-Bulb', fmt(v.env.WB, 2) + ' °C'], ['Dry-Bulb', fmt(v.env.Tdb, 2) + ' °C'], ['Rel. Humidity', fmt(v.env.RH, 0) + '%'], ['IT Heat Load', fmt(t.Qit, 0) + ' kW'], ['Delivered Cooling', fmt(t.Qdel, 0) + ' kW']]);
    h += '<h3>Cooling Units</h3>' + T(['Metric', 'Unit 1', 'Unit 2', 'Unit 3'], [
      ur('Chiller Power (kW)', (x) => fmt(x.P, 1)), ur('Cooling (kW)', (x) => fmt(x.Qe, 0)), ur('Load (%)', (x) => fmt(x.load, 1)), ur('COP', (x) => fmt(x.COP, 2)),
      ur('CHW Ret / Out (°C)', (x) => `${fmt(x.Tr, 2)} / ${fmt(x.Tout, 2)}`), ur('CW In / Out (°C)', (x) => `${fmt(x.Tci, 2)} / ${fmt(x.Tco, 2)}`),
      ur('Evap / Cond / Lift (°C)', (x) => `${fmt(x.Tes, 2)} / ${fmt(x.Tcs, 2)} / ${fmt(x.lift, 2)}`),
      ur('Tower In / Out (°C)', (x) => `${fmt(x.Tti, 2)} / ${fmt(x.Tto, 2)}`), ur('Tower Power (kW)', (x) => fmt(x.Pfans, 1)),
      ur('CHW Pump Hz / kW', (x) => `${fmt(x.chwpF, 1)} / ${fmt(x.Pchwp, 1)}`), ur('Plate HX (kW)', (x) => fmt(x.Qhx, 0))]);
    h += '<h3>Server Zones</h3>' + T(['Zone', 'Load kW', 'Supply °C', 'Return °C', 'Flow m³/h', 'Valve %', 'Rack Inlet °C'], (v.floors || []).map((f) => [f.name, fmt(f.Q, 0), fmt(f.Twi, 2), fmt(f.Two, 2), fmt(f.F, 0), fmt(f.open, 0), fmt(f.rack, 1)]));
    h += '<h3>Summary</h3>' + T(['Plant kW', 'Chiller', 'CHWP', 'CWP', 'Towers', 'COP', 'EER'], [[fmt(t.Ptot, 1), fmt(t.Pch, 1), fmt(t.Pchwp, 1), fmt(t.Pcp, 1), fmt(t.Pfans, 1), fmt(t.COPch, 2), fmt(t.EER, 2)]]);
    return h;
  }
  const HELP = `<h2>Interactive Guide</h2>
    <ul><li><b>Cooling Plant SCADA vs 7-Hall Terminals:</b> Switch views at the top of the diagram to inspect the 3-unit chiller plant (12 cooling towers, Plate HX, 6 TES tanks) or the 8-branch hydraulic manifold serving 7 server halls (231 in-row ACs).</li>
    <li><b>Simulate Chiller Trip (3 min):</b> Click the red trip button on the left to watch the compressor flash red, CHW temperature rise, and all 6 stratified TES tanks automatically discharge cold water to ride through the outage.</li>
    <li><b>Free Cooling Modes:</b> Select <i>Cool Transition</i> or <i>Winter</i> presets to engage the Plate Heat Exchanger (Partial Free / Full Free Cooling).</li>
    <li><b>Joint Optimizer:</b> Click <i>Run Optimizer</i> on the right to solve constrained minimum power across CHW temp, header dP, and tower approach — with and without shutting the 330 m³/h idle bypass loop.</li></ul>`;
  function modelHtml() {
    const U = P.PARAMS.units;
    return `<h2>Field-Calibrated Grey-Box Physics Spec (NDA-Anonymized)</h2>
    <p>Calibrated across 4,990 anonymized 15-min field windows and chilled-water step-response tests from a 5 MW high-temperature data-center cooling plant.</p>
    <table class="tbl"><thead><tr><th>Subsystem</th><th>Physical Model</th><th>Validation Accuracy</th></tr></thead><tbody>
    <tr><td>Centrifugal Chiller</td><td>Reverse-Carnot 2nd-Law: P = Q<sub>e</sub>&middot;&Delta;T<sub>lift</sub> / [0.688&middot;&phi;(PLR)&middot;(T<sub>es</sub>+273.15)]</td><td>5.5&ndash;12 kW (1.5&ndash;3%) vs 137 kW freq-only black-box</td></tr>
    <tr><td>Cooling Tower</td><td>Braun enthalpy-difference (&epsilon;-NTU) with natural draft + empirical f<sup>2.8</sup> fan power</td><td>0.34&ndash;0.42&deg;C outlet error vs 4.14&deg;C black-box</td></tr>
    <tr><td>CHW Pump &amp; Loop</td><td>H = 100&Delta;P + k<sub>plant</sub>F<sup>2</sup>, affinity curve + parabolic valve law + ~330 m&sup3;/h idle bypass</td><td>Step test +0.52&deg;C: flow +40 m&sup3;/h, pump +6.5 kW (model +39 / +6.9)</td></tr>
    <tr><td>TES Tanks</td><td>6 stratified emergency tanks (1,500 m&sup3; each), auto-discharge on chiller trip</td><td>Dynamic thermocline tracking</td></tr>
    </tbody></table>
    <h3>Unit Calibration Parameters</h3><table class="tbl"><thead><tr><th>Unit</th><th>Tower c / n / a<sub>0</sub></th><th>k<sub>e</sub></th><th>k<sub>c</sub></th><th>Pump &eta;</th></tr></thead><tbody>
    ${U.map((x) => `<tr><td>${x.name}</td><td>${x.tw.c} / ${x.tw.n} / ${x.tw.a0}</td><td>${x.ke}</td><td>${x.kc}</td><td>${x.pumpEta}</td></tr>`).join('')}</tbody></table>`;
  }
  let toastT = null;
  function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); }

  const diagram = new window.Diagram($('#diagram'), {
    hover: (id, e) => showTip(id, e),
    select: (id) => { app.selected = id; refreshUI(); },
    goTerm: () => setView('term'),
  });
  const tview = new window.TerminalView($('#tview'), {
    hover: (id, e) => showTip(id, e),
    select: (id) => { app.selected = id; refreshUI(); },
    goPlant: () => setView('plant'),
  });
  function setView(vw) {
    app.view = vw === 'term' ? 'term' : 'plant';
    $('#diagram').classList.toggle('hidden', app.view !== 'plant'); $('#tview').classList.toggle('hidden', app.view !== 'term');
    $$('.vtab').forEach((b) => b.classList.toggle('active', b.dataset.view === app.view));
    refreshUI();
  }
  $$('.vtab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  chart = new window.TrendChart($('#trend'));
  buildControls(); buildSpeedOptions(); buildChips();
  warmUp(6);
  $('#btn-run').addEventListener('click', () => setRunning(!app.running));
  $('#sel-speed').addEventListener('change', (e) => { app.simSpeed = +e.target.value; });
  $('#btn-help').addEventListener('click', () => openModal(HELP));
  $('#btn-model').addEventListener('click', () => openModal(modelHtml()));
  $('#btn-table').addEventListener('click', () => { const v = currentView(); if (v) openModal(tableAll(v)); });
  $('#btn-opt').addEventListener('click', runOptimizer);
  $('#btn-opt-apply').addEventListener('click', () => { if (!optBest) return; ['Tset', 'dP', 'approach', 'fanFixed'].forEach((k) => { app.S[k] = optBest[k]; }); onChange(); toast('Applied joint optimal setpoint'); });
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.classList.contains('modal-x')) $('#modal').classList.add('hidden'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#modal').classList.add('hidden'); if (e.key === ' ' && e.target.tagName !== 'INPUT') { e.preventDefault(); setRunning(!app.running); } });
  refreshUI();

  (function applyHash() {
    const q = new URLSearchParams(location.hash.slice(1)); if (![...q.keys()].length) return;
    if (q.has('scene')) { const n = Object.keys(PRESETS)[+q.get('scene')]; if (n) applyPreset(n); }
    if (q.has('mode')) app.S.mode = +q.get('mode');
    if (q.has('tset')) app.S.Tset = +q.get('tset');
    if (q.has('opt')) setTimeout(runOptimizer, 100);
    if (q.has('dp')) app.S.dP = +q.get('dp');
    syncControls(); simStep(0); app.disp = simView(); computeBaseline();
    if (q.has('trip')) action('trip');
    if (q.has('view')) setView(q.get('view'));
    refreshUI();
  })();

  let last = performance.now(), acc = 0, uiAcc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (app.running) { acc += dt; while (acc >= 0.1) { acc -= 0.1; tickSim(0.1 * app.simSpeed); } }
    uiAcc += dt; if (uiAcc >= 0.2) { uiAcc = 0; refreshUI(); }
    if (app.view === 'term') tview.animate(dt); else diagram.animate(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__app = app;
})();

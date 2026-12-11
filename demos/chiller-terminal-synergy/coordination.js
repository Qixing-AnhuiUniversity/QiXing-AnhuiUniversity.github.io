/* Source-Terminal Closed-Loop Coordination Overlay (3 Modes + Auto-Follow) */
(function () {
  'use strict';
  const api = window.CoolingDemo, $ = id => document.getElementById(id), f = (v, n = 1) => Number(v).toFixed(n);
  let followTimer = null, following = false, lastState = api.state, lastResult = api.result, priorResult = lastResult;
  let lastSafe = { ...api.state }, offset = 0, lastTick = performance.now();
  const NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; }
  function txt(parent, x, y, value, cls = 'coord-lbl') { const e = el('text', { x, y, class: cls, 'text-anchor': 'middle' }, parent); e.textContent = value; return e; }
  const group = el('g', { id: 'coord-overlay', class: 'grp' }, api.svg); api.groups.coord = group;
  const defs = api.svg.querySelector('defs');
  for (const [id, color] of [['coord-green', '#34d399'], ['coord-purple', '#c4b5fd']]) {
    const marker = el('marker', { id, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto' }, defs);
    el('path', { d: 'M0 0L10 5L0 10Z', fill: color }, marker);
  }
  const feedback = el('path', { d: 'M452 200H482', class: 'coord-path', stroke: '#34d399', 'marker-end': 'url(#coord-green)' }, group);
  const terminalCommand = el('path', { d: 'M484 262H454V304', class: 'coord-path', stroke: '#c4b5fd', 'marker-end': 'url(#coord-purple)' }, group);
  const sourceCommand = el('path', { d: 'M556 296H608V504', class: 'coord-path', stroke: '#c4b5fd', 'marker-end': 'url(#coord-purple)' }, group);
  el('rect', { x: 484, y: 164, width: 148, height: 132, rx: 10, class: 'coord-box' }, group);
  txt(group, 558, 186, 'Coord. Controller', 'lbl-b');
  const air = txt(group, 558, 208, ''), water = txt(group, 558, 229, ''), pressure = txt(group, 558, 250, ''), note = txt(group, 558, 277, '');
  const feedbackLabel = txt(group, 558, 153, 'Terminal -> Source'); feedbackLabel.setAttribute('fill', '#34d399');
  // Animated valve handle between coil and fan
  const valve = el('g', { transform: 'translate(385 514)' }, api.groups.room);
  el('circle', { r: 9, fill: '#10273c', stroke: '#7dd3fc', 'stroke-width': 1.2 }, valve);
  const handle = el('path', { d: 'M-6 0H6', stroke: '#7dd3fc', 'stroke-width': 2.5 }, valve);

  const descriptions = {
    1: 'Adjusts chiller supply temp & dP only (terminal stays at 23°C). Valves react locally, but no feedback reaches the chiller plant.',
    2: 'Terminal stays at 23°C while streaming worst valve % and peak rack temp to the plant optimizer to search optimal (T_chws, dP).',
    3: 'Adjust terminal air setpoint manually, observe valve margin opening up, then re-optimize the plant manually or via Auto-Follow.'
  };
  function safe(s, r) { return !Joint.violations({ xMax: r.xMaxRaw, rackMax: r.rackMax, Tto: r.Tto, lift: r.lift, F: r.Fchw, short: r.short, full: s.allRooms, balanced: r.balanced }).length; }
  function status(message) { $('coord-status').textContent = message; }
  function caption(message) { api.caption(message); }
  function stopPending() { clearTimeout(followTimer); followTimer = null; }
  function render() {
    const s = api.state, r = api.result;
    priorResult = lastResult; lastState = s; lastResult = r;
    $('control-mode').value = String(s.mode); $('coord-fixed').checked = s.hotspotFixed; $('coord-full').checked = s.allRooms;
    $('mode-note').textContent = descriptions[s.mode];
    $('coord-follow').disabled = s.mode !== 3 || !s.allRooms;
    if ($('coord-follow').disabled) { $('coord-follow').checked = false; stopPending(); }
    const ref = api.model({ ...s, Tsa: 23, Tset: 17.5, dP: 0.8 }), saving = ref.PtotAll - r.PtotAll;
    $('coord-metrics').innerHTML = `Total Power <b>${f(r.PtotAll)} kW</b> &middot; ${saving >= 0 ? 'Saved' : 'Added'} <b>${f(Math.abs(saving))} kW</b> vs baseline<br>dP: Set <b>${f(s.dP, 2)}</b> / Actual <b>${f(r.dPact, 2)} bar</b>` + (s.mode === 1 ? '<br>Valve / Rack Feedback: Disconnected' : `<br>Max Valve <b>${f(r.xMax)}%</b> &middot; Peak Rack <b>${f(r.rackMax)}°C</b>`);
    if (safe(s, r)) lastSafe = { ...s };
    feedback.style.opacity = s.mode === 1 ? '.15' : '1'; terminalCommand.style.opacity = s.mode === 3 ? '1' : '.15';
    feedbackLabel.textContent = s.mode === 1 ? 'No Feedback' : 'Terminal -> Source';
    sourceCommand.style.opacity = s.mode === 1 ? '.35' : '1';
    note.textContent = s.mode === 1 ? 'Manual Source Only' : $('coord-follow').checked ? 'Auto-Follow Active' : 'Margin Read · Manual';
    draw({ model: r, animOn: api.animOn });
  }
  function draw({ model: r, animOn }) {
    const now = performance.now(); if (animOn) offset -= Math.min(0.2, (now - lastTick) / 1000) * 32; lastTick = now;
    [feedback, sourceCommand, terminalCommand].forEach(p => p.setAttribute('stroke-dashoffset', offset.toFixed(1)));
    air.textContent = `Air Set ${f(r.Tsaset)}°C`;
    water.textContent = `CHW Out ${f(r.Tsup, 2)}°C`;
    pressure.textContent = `Act dP ${f(r.dPact, 2)} bar`;
    handle.setAttribute('transform', `rotate(${90 * (1 - Math.min(100, r.xMax) / 100)})`);
  }
  function follow() {
    stopPending(); if (following || !$('coord-follow').checked || api.state.mode !== 3) return;
    following = true;
    try {
      const before = api.result, result = api.optimize(api.state.bypass);
      if (!result.best) {
        $('coord-follow').checked = false;
        api.apply({ Tsa: lastSafe.Tsa, Tset: lastSafe.Tset, dP: lastSafe.dP });
        status('No feasible point under current constraints: Auto-Follow halted and reverted to last safe setpoint.');
        caption('<b>Auto-Follow Halted</b>: No feasible setpoint satisfies all facility thermal and hydraulic constraints.'); return;
      }
      api.apply(result.best.S);
      const after = api.result, s = api.state;
      api.explain('opt', before, after);
      $('opt-out').innerHTML = `<div>Auto-Follow Result: CHW Out <b>${f(s.Tset, 2)}°C</b>, dP Set <b>${f(s.dP, 2)} bar</b> (Actual <b>${f(after.dPact, 2)} bar</b>).</div><div class="hint">${api.binding(after, s)}</div>` + api.pressureTable(result);
      status('Source plant followed terminal change cleanly (re-optimized T_chws & dP for min total kW).');
      caption(`<b>Source Plant Follows</b>: Holding terminal at ${f(s.Tsa)}°C, CHW Out ${f(before.Tsup, 2)} &rarr; <b>${f(s.Tset, 2)}°C</b>, dP ${f(before.dP, 2)} &rarr; <b>${f(s.dP, 2)} bar</b>. Max valve ${f(after.xMax)}%, Total Power ${f(before.PtotAll)} &rarr; <b>${f(after.PtotAll)} kW</b>.`);
      api.focus(['room', 'chw', 'comp', 'coord']);
    } finally { following = false; }
  }
  window.addEventListener('cooling:update', render);
  window.addEventListener('cooling:frame', e => draw(e.detail));
  window.addEventListener('cooling:manual', e => {
    const key = e.detail.key, a = priorResult, b = api.result, s = api.state;
    stopPending(); api.stopTour();
    if (key === 'Tset' || key === 'dP' || key === 'fanHz') { $('coord-follow').checked = false; status('Source plant manually overridden via slider.'); }
    if (key === 'Tsa') {
      caption(`<b>Terminal Setpoint Changed</b>: Supply air set to <b>${f(s.Tsa)}°C</b> while plant holds steady. Valve ${f(a.xMax)} &rarr; <b>${f(b.xMax)}%</b>, flow ${f(a.Fchw, 0)} &rarr; ${f(b.Fchw, 0)} m³/h, peak rack ${f(b.rackMax)}°C. ${$('coord-follow').checked ? 'Plant will auto-follow in 1.5s.' : 'Now raise CHW temp or lower dP to harvest the freed valve margin.'}`);
      api.focus(['room', 'coord']);
    } else if (key === 'dP') {
      caption(`<b>Header dP Changed</b>: Set <b>${f(s.dP, 2)} bar</b>, actual <b>${f(b.dPact, 2)} bar</b>. Pump ${f(b.pumpHz)} Hz / ${f(b.Pchwp)} kW. ${s.mode === 1 ? 'Terminal feedback disconnected.' : `Max valve ${f(b.xMax)}%.`}${b.pumpAtMin ? ' Pump hit 30 Hz VFD floor.' : ''}`);
      api.focus(['chw', 'room', 'coord']);
    } else if (key === 'Tset') {
      caption(`<b>Chiller Supply Temp Changed</b>: CHW Out <b>${f(s.Tset, 2)}°C</b> (terminal ${f(s.Tsa)}°C). Chiller ${f(b.P)} kW, CHW Pump ${f(b.Pchwp)} kW. ${s.mode === 1 ? 'Plant cannot see terminal valve margin.' : `Max valve ${f(b.xMax)}%, peak rack ${f(b.rackMax)}°C.`}`);
      api.focus(['room', 'chw', 'comp', 'coord']);
    }
    if ($('coord-follow').checked && s.mode === 3) { status('Observing terminal valve response; source plant auto-follows in 1.5 s...'); followTimer = setTimeout(follow, 1500); }
  });
  $('control-mode').onchange = () => {
    stopPending(); $('coord-follow').checked = false; api.stopTour();
    const mode = +$('control-mode').value; api.apply({ ...api.defaults, mode });
    caption(`<b>${$('control-mode').selectedOptions[0].textContent}</b>: ${descriptions[mode]}`); status('Reset to common baseline setpoint for fair comparison.'); api.focus(null);
    $('opt-out').innerHTML = '';
  };
  $('coord-follow').onchange = () => { api.stopTour(); stopPending(); if ($('coord-follow').checked) follow(); else { status('Auto-Follow disabled; use sliders for manual tuning.'); render(); } };
  $('coord-fixed').onchange = () => {
    stopPending(); api.stopTour(); const enabled = $('coord-fixed').checked;
    api.apply({ hotspotFixed: enabled });
    status(enabled ? 'Post-remediation assumption: Peak rack = Supply Air + 1.4°C (plus overload delta).' : 'Restored un-remediated hot-spot profile; check peak rack margin first.');
    caption(enabled ? '<b>Hot-Spots Remediated (Demo Mode)</b>: Terminal supply air can safely rise while keeping >= 0.5°C margin below 27°C.' : '<b>Hot-Spot Constraint Active</b>: With raw hot-spots unaddressed, peak rack may already breach 26.5°C even if valves have spare capacity.');
    if ($('coord-follow').checked) follow();
  };
  $('coord-full').onchange = () => {
    stopPending(); api.stopTour(); $('coord-follow').checked = false;
    api.apply({ allRooms: $('coord-full').checked });
    status(api.state.allRooms ? 'Full facility telemetry available — optimization enabled.' : 'Unmonitored halls present: auto-optimization locked to protect unseen rooms.');
    caption('<b>Worst-Case Hall Governs the Plant</b>: Shared chilled water means any unmonitored hall could constrain supply temp and pressure.');
  };
  $('b-coord-tour').onclick = () => { stopPending(); $('coord-follow').checked = false; api.startJointTour(); };
  $('b-coord-controls').onclick = () => $('ctls').parentElement.scrollIntoView({ block: 'start', behavior: 'smooth' });
  $('b-reset').addEventListener('click', () => { stopPending(); $('coord-follow').checked = false; api.stopTour(); api.focus(null); caption('Reset to baseline operating point. Select any control mode on the left or drag sliders to inspect live physics.'); status('Reset to baseline.'); render(); });
  $('b-opt').addEventListener('click', () => { stopPending(); $('coord-follow').checked = false; api.stopTour(); status('Searching optimal (T_chws, dP) at current terminal setpoint...'); render(); });
  $('b-apply').addEventListener('click', () => { const r = api.result; caption(`<b>Applied Joint Optimum</b>: Terminal ${f(api.state.Tsa)}°C, CHW Out ${f(r.Tsup, 2)}°C, dP Set ${f(r.dP, 2)} / Act ${f(r.dPact, 2)} bar, Total Power ${f(r.PtotAll)} kW.`); });
  $('opt-tower').onchange = () => { stopPending(); $('coord-follow').checked = false; $('b-apply').disabled = true; status('Search space changed — click Optimize again.'); };
  ['byp-off', 'scenes'].forEach(id => $(id).addEventListener(id === 'scenes' ? 'click' : 'change', () => { stopPending(); $('coord-follow').checked = false; api.stopTour(); status('Operating point changed — click Optimize to recompute.'); }));
  window.addEventListener('pagehide', stopPending);
  render(); status('Animated chiller & piping twin active. Adjust terminal/source sliders on the left.');
  caption('Closed-Loop Chain: <b>Adjust Terminal Air</b> &rarr; In-Row Valve Opens/Closes &rarr; <b>Feedback Margin</b> &rarr; Chiller &amp; Pump Re-Optimize. Click <b>Coordinated Tour</b> to watch all 6 coordination steps.');
})();

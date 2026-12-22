// Standalone synthetic demonstration. No network, manuscript data or learned weights.
(() => {
  'use strict';
  const get = id => document.getElementById('mdl-' + id);
  const buttons = [...get('systems').querySelectorAll('button')];
  const cyan = '#38bdf8', teal = '#2dd4bf', purple = '#a78bfa', amber = '#fbbf24';
  const modes = [
    ['Pendulum', 'θ', 'p', 'Unit pendulum with θ′ = p and p′ = −sin θ. Six linear sensors observe angle and momentum across three energy levels.'],
    ['Six phases', 'α', 'β', 'Phases spaced by 60° measure a forward wave plus a 27% counter-rotating wave. The first two columns give the power-invariant Clarke pair.'],
    ['Two rotors', 'q₊', 'p₊', 'Identical grounded rotors with unit inertia and stiffness, coupled by a torsional spring of stiffness 1.5. Sum and difference modes have frequencies 1 and 2 rad/s.']
  ];
  const tau = 2 * Math.PI;
  // Real Fourier basis on six channels. Its transpose is its inverse.
  const Q = Array.from({length:6}, (_, j) => {
    const a = j * tau / 6;
    return [Math.cos(a), Math.sin(a), Math.cos(2*a), Math.sin(2*a),
      1/Math.SQRT2, (-1)**j/Math.SQRT2].map(x => x / Math.sqrt(3));
  });
  const dot = (a,b) => a.reduce((s,x,i) => s + x*b[i], 0);
  function mulberry32(seed) {
    return () => {
      let t = seed = (seed + 0x6D2B79F5) | 0;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function samples(system, sigma) {
    const rng = mulberry32(8100 + system);
    const normal = () => Math.sqrt(-2*Math.log(1-rng())) * Math.cos(tau*rng());
    let q, p;
    return Array.from({length:600}, (_, n) => {
      const i = n % 200, run = Math.floor(n / 200), gain = 0.62 + run*0.28;
      const a = i * tau / 200;
      if (!i) { q = 1.5*gain; p = 0; }
      let state;
      if (system === 0) {
        state = [q, p, 0, 0];
        // Symplectic kick-drift-kick integrator.
        const dt = 0.042;
        p -= Math.sin(q)*dt/2;
        q += dt*p;
        p -= Math.sin(q)*dt/2;
      } else if (system === 1) {
        state = [1.27*gain*Math.cos(a), 0.73*gain*Math.sin(a), 0, 0];
      } else {
        const b = 2*a + run*0.85;
        state = [gain*Math.cos(a), -gain*Math.sin(a), 0.5*Math.cos(b), -Math.sin(b)];
      }
      const x = Q.map(row => dot(state,row) + sigma*normal());
      const z = Q.map((_, k) => x.reduce((s,v,j) => s + v*Q[j][k], 0));
      return {x,z};
    });
  }
  function evaluate(data, lambda) {
    return Array.from({length:7}, (_, k) => {
      let sum = 0;
      for (const {x,z} of data) {
        const code = z.slice(0,k);
        x.forEach((v,j) => { sum += (v-dot(code,Q[j]))**2; });
      }
      const rms = Math.sqrt(sum/(6*data.length));
      const residual = 0.5*Math.log2(1+(rms/0.02)**2);
      return {k, rms, residual, total:residual + lambda*k};
    });
  }
  function surface(id) {
    const canvas = get(id);
    const {width:w,height:h} = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(2,window.devicePixelRatio||1);
    canvas.width = Math.round(w*dpr);
    canvas.height = Math.round(h*dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr,dpr);
    ctx.font = '11px Consolas, monospace';
    function label(str,x,y,align='center',color='#a6b7cd') {
      ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(str,x,y);
    }
    function path(points,color,width=1,dash=[]) {
      ctx.strokeStyle=color; ctx.lineWidth=width; ctx.setLineDash(dash);
      ctx.beginPath();
      points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.stroke(); ctx.setLineDash([]);
    }
    function dotAt(x,y,r,color) {
      ctx.fillStyle=color; ctx.beginPath(); ctx.arc(x,y,r,0,tau); ctx.fill();
    }
    return {w,h,label,path,dotAt};
  }
  function chart(rows, best, d) {
    const {w,h,label,path,dotAt} = surface('curve');
    const max = Math.ceil(Math.max(...rows.map(r=>r.total))*1.12);
    const X = k => 36+(w-56)*k/6, Y = v => h-45-(h-84)*v/max;
    label('bits / sample',10,16,'left');
    for (let i=0;i<=4;i++) {
      const value = max*i/4, y=Y(value);
      path([[36,y],[w-20,y]],'#26384d');
      label(String(+value.toFixed(2)),30,y+4,'right');
    }
    rows.forEach(r => label(r.k,X(r.k),h-26));
    label('Retained modes  k',w/2,h-6);
    path([[X(d),30],[X(d),Y(0)]],teal,1.4,[3,4]);
    label('d = '+d,X(d),26,'center',teal);
    path(rows.map(r=>[X(r.k),Y(r.residual)]),purple,1.7,[5,4]);
    path(rows.map(r=>[X(r.k),Y(r.total)]),cyan,2.4);
    rows.forEach(r=>dotAt(X(r.k),Y(r.total),3.5,cyan));
    const x=X(best.k), y=Y(best.total);
    dotAt(x,y,7,amber); dotAt(x,y,3,'#101828');
    label('k* = '+best.k, Math.min(w-29, Math.max(32,x)),y-14,'center',amber);
  }
  function phase(data, k, model) {
    const {w,h,label,path,dotAt}=surface('phase');
    const warped = [], physical = [];
    for (const {z} of data) {
      const u = z[0]+0.48*z[1]**2;
      warped.push([u,z[1]+0.55*Math.sin(2*u)]);
      physical.push([k>=1?z[0]:0,k>=2?z[1]:0]);
    }
    const size = Math.min(w-42,h-48);
    const range = Math.max(1.6,...warped.flat().map(Math.abs),...physical.flat().map(Math.abs))*1.08;
    const X = x=>w/2+size*x/(2*range), Y = y=>h/2-size*y/(2*range);
    for(let i=-Math.floor(range);i<=range;i++) {
      const color = i ? '#1f3045' : '#59718c';
      path([[X(i),Y(-range)],[X(i),Y(range)]],color);
      path([[X(-range),Y(i)],[X(range),Y(i)]],color);
      if (i) {label(i,X(i),Y(0)+14);label(i,X(0)-6,Y(i)+4,'right');}
    }
    label(model[2]+' / v',w/2,15);label(model[1]+' / u',w-5,h-7,'right');
    for (const [series,c] of [[warped,purple],[physical,teal]]) {
      for (let j=0;j<600;j+=200) {
        const pts=series.slice(j,j+200).map(([x,y])=>[X(x),Y(y)]);
        path(pts,c+'55',1);
        pts.forEach(([x,y])=>dotAt(x,y,1.45,c+'b0'));
        dotAt(...pts[0],3,c);
      }
    }
  }
  let system=0;
  function render() {
    const lambda=+get('cost').value, sigma=+get('noise').value, d=system===2?4:2;
    const data=samples(system,sigma), rows=evaluate(data,lambda);
    const best=rows.reduce((a,b)=>a.total<=b.total?a:b);
    const model=modes[system];
    const fields={l:lambda.toFixed(2),s:sigma.toFixed(3),model:model[3],d,k:best.k,
      score:best.total.toFixed(3),rms:best.rms.toFixed(4)};
    for(const [key,value] of Object.entries(fields)) get(key).textContent=value;
    const note=best.k===d?'The minimum matches the physical state dimension.':
      best.k<d?'The penalty discards physical coordinates. Reduce λ to retain them.':
      'Additional modes encode noise. Increase λ to suppress them.';
    get('readout').textContent=model[0]+' · '+note+' At k = '+d+', residual RMS is '+rows[d].rms.toFixed(4)+'.';
    chart(rows,best,d);
    phase(data,best.k,model);
  }
  buttons.forEach((btn,i)=>btn.addEventListener('click',()=>{
    system=i;
    buttons.forEach((b,j)=>{b.classList.toggle('active',i===j); b.setAttribute('aria-pressed',String(i===j));});
    render();
  }));
  for (const id of ['cost','noise']) get(id).addEventListener('input',render);
  get('reset').addEventListener('click',()=>{
    for (const id of ['cost','noise']) get(id).value=get(id).defaultValue;
    render();
  });
  new ResizeObserver(render).observe(get('curve').parentElement);
  render();
})();

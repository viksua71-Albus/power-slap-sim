/* Power Slap Sim — interfaz (todo en español de España). Simulación ficticia; no es consejo médico. */
(function () {
  'use strict';
  const SIM = window.PSim;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const fmt = SIM.fmt;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ao = (f) => (f.sex === 'F' ? 'a' : 'o');

  /* ---------- Datos: campos y ejemplos ---------- */
  const FIELDS = [
    { k: 'name', label: 'Nombre', type: 'text', wide: true },
    { k: 'sex', label: 'Sexo', type: 'select', opts: [['M', 'Masculino'], ['F', 'Femenino']] },
    { k: 'age', label: 'Edad (años)', type: 'number', step: 1 },
    { k: 'height', label: 'Altura (cm)', type: 'number', step: 1 },
    { k: 'weight', label: 'Peso (kg)', type: 'number', step: 0.5 },
    { k: 'bodyFat', label: 'Grasa corporal (%)', type: 'number', step: 0.5 },
    { k: 'neck', label: 'Perímetro de cuello (cm)', type: 'number', step: 0.5 },
    { k: 'reach', label: 'Longitud de brazo / alcance (cm)', type: 'number', step: 0.5 },
    { k: 'handLen', label: 'Tamaño de mano: largo (cm)', type: 'number', step: 0.5 },
    { k: 'dom', label: 'Mano dominante', type: 'select', opts: [['D', 'Derecha'], ['I', 'Izquierda']] },
    { k: 'exp', label: 'Nivel de experiencia', type: 'select', opts: [[1, '1 · Novato'], [2, '2 · Amateur'], [3, '3 · Semiprofesional'], [4, '4 · Profesional'], [5, '5 · Élite']] },
    { k: 'hand', label: 'Fuerza de mano / agarre', type: 'range', min: 1, max: 10, wide: true, text: (v) => v + ' / 10' },
    { k: 'chin', label: 'Mandíbula / resistencia al golpe', type: 'range', min: 1, max: 10, wide: true, text: (v) => v + ' / 10' }
  ];
  const PRESETS = [
    { id: 'bruno', name: 'Bruno «El Muro» Valdés', sex: 'M', age: 31, height: 190, weight: 128, bodyFat: 24, neck: 47, reach: 82, handLen: 21, hand: 9, exp: 5, chin: 8, dom: 'D' },
    { id: 'tiago', name: 'Tiago «Trueno» Ferraz', sex: 'M', age: 27, height: 182, weight: 98, bodyFat: 14, neck: 42, reach: 78, handLen: 20, hand: 8, exp: 4, chin: 7, dom: 'D' },
    { id: 'dani', name: 'Dani «Flash» Ortuño', sex: 'M', age: 23, height: 175, weight: 75, bodyFat: 11, neck: 37, reach: 73, handLen: 19, hand: 6, exp: 2, chin: 5, dom: 'I' },
    { id: 'olek', name: 'Olek «Titán» Marchenko', sex: 'M', age: 38, height: 205, weight: 148, bodyFat: 27, neck: 50, reach: 88, handLen: 22.5, hand: 8, exp: 4, chin: 9, dom: 'D' },
    { id: 'lucia', name: 'Lucía «Tormenta» Marín', sex: 'F', age: 29, height: 172, weight: 68, bodyFat: 20, neck: 33, reach: 70, handLen: 18, hand: 7, exp: 4, chin: 7, dom: 'D' },
    { id: 'valeria', name: 'Valeria «Roca» Cortés', sex: 'F', age: 33, height: 178, weight: 84, bodyFat: 22, neck: 36, reach: 74, handLen: 19, hand: 8, exp: 4, chin: 8, dom: 'D' },
    { id: 'irene', name: 'Irene «Rayo» Solano', sex: 'F', age: 24, height: 165, weight: 58, bodyFat: 18, neck: 31, reach: 67, handLen: 17, hand: 5, exp: 2, chin: 5, dom: 'I' },
    { id: 'marga', name: 'Marga «La Veterana» Ibarra', sex: 'F', age: 44, height: 168, weight: 72, bodyFat: 25, neck: 34, reach: 69, handLen: 17.5, hand: 6, exp: 5, chin: 7, dom: 'D' }
  ];
  const NAMES = {
    M: ['Marco', 'Hugo', 'Iván', 'Nikolai', 'Tomás', 'Rafa', 'Dylan', 'Óscar', 'Gonzalo', 'Mateo'],
    F: ['Carla', 'Noa', 'Elena', 'Sofía', 'Ingrid', 'Alba', 'Paula', 'Mireia', 'Vera', 'Nerea']
  };
  const NICKS = ['El Muro', 'Trueno', 'Látigo', 'Titán', 'Rayo', 'Cobra', 'Halcón', 'Martillo', 'Tormenta', 'Diamante'];
  const SURN = ['Reyes', 'Navarro', 'Castell', 'Lombardi', 'Vidal', 'Ferrer', 'Quintana', 'Moreno', 'Duarte', 'Salvatierra'];

  const norm = (o) => SIM.normalize(o);
  function randomFighter() {
    const R = Math.random, N = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
    const sex = R() < 0.5 ? 'M' : 'F';
    const height = clamp(Math.round((sex === 'M' ? 178 : 166) + 7 * N()), 150, 205);
    const bmi = clamp((sex === 'M' ? 25.5 : 23.5) + 2.8 * N(), 19, 36);
    const weight = Math.round(bmi * Math.pow(height / 100, 2) * 2) / 2;
    const bodyFat = clamp(Math.round(((sex === 'M' ? 17 : 24) + 5.5 * N()) * 2) / 2, 7, 42);
    const neck = Math.round((sex === 'M' ? 22 + 0.18 * weight : 21.5 + 0.15 * weight + 1.2 * N()) * 2 + (sex === 'M' ? 2.6 * N() : 0)) / 2;
    return norm({
      name: `${NAMES[sex][Math.floor(R() * 10)]} «${NICKS[Math.floor(R() * 10)]}» ${SURN[Math.floor(R() * 10)]}`,
      sex, age: clamp(Math.round(28 + 6 * N()), 18, 52), height, weight, bodyFat, neck,
      reach: Math.round((0.42 * height + 2 * N()) * 2) / 2, handLen: Math.round((height * (sex === 'M' ? 0.108 : 0.103) + 0.5 * N()) * 2) / 2,
      hand: clamp(Math.round(5.5 + 2 * N()), 1, 10), exp: clamp(Math.round(3 + 1.2 * N()), 1, 5),
      chin: clamp(Math.round(5.5 + 2 * N()), 1, 10), dom: R() < 0.12 ? 'I' : 'D'
    });
  }

  /* ---------- Estado ---------- */
  const KEY = 'psim.fighters.v1';
  let fighters = [norm(PRESETS[1]), norm(PRESETS[4])];
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.length === 2) fighters = [norm(s[0]), norm(s[1])]; } catch (e) { /* ignorar */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(fighters)); } catch (e) { /* ignorar */ } };

  let sim = null, idx = 0, busy = false, autoOn = false, skipping = false, speed = 1, finished = false, runId = 0;
  const reports = []; // por cachetada

  /* ---------- Navegación ---------- */
  function show(view) {
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === view));
    window.scrollTo({ top: 0 });
  }
  $$('.tab').forEach((t) => t.addEventListener('click', () => show(t.dataset.view)));

  /* ---------- Formularios ---------- */
  function renderForms() {
    const host = $('#fighters'); host.innerHTML = '';
    fighters.forEach((f, i) => {
      const card = document.createElement('div');
      card.className = 'fcard ' + (i ? 'b' : 'a');
      card.innerHTML = `<h2>${i ? '🔵 Esquina azul' : '🔴 Esquina roja'}</h2>
        <div class="ftools">
          <select data-act="preset" aria-label="Ejemplo ficticio"><option value="">Ejemplo ficticio…</option>${PRESETS.map((p) => `<option value="${p.id}">${esc(p.name)} (${p.sex === 'F' ? 'F' : 'M'}, ${p.weight} kg)</option>`).join('')}</select>
          <button class="btn small" type="button" data-act="random">🎲 Aleatorio</button>
        </div><div class="fgrid"></div>`;
      const grid = $('.fgrid', card);
      FIELDS.forEach((fd) => {
        const id = `f${i}-${fd.k}`;
        const lab = document.createElement('label');
        lab.className = 'field' + (fd.wide ? ' wide' : '');
        let ctl;
        if (fd.type === 'select') ctl = `<select id="${id}" data-k="${fd.k}">${fd.opts.map((o) => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select>`;
        else if (fd.type === 'range') ctl = `<div class="rng"><input id="${id}" data-k="${fd.k}" type="range" min="${fd.min}" max="${fd.max}" step="1"><output id="${id}-o"></output></div>`;
        else if (fd.type === 'text') ctl = `<input id="${id}" data-k="${fd.k}" type="text" maxlength="32" autocomplete="off">`;
        else ctl = `<input id="${id}" data-k="${fd.k}" type="number" inputmode="decimal" step="${fd.step}" min="${SIM.LIMITS[fd.k][0]}" max="${SIM.LIMITS[fd.k][1]}">`;
        lab.innerHTML = `<span>${fd.label}</span>${ctl}`;
        grid.appendChild(lab);
      });
      host.appendChild(card);
      fillForm(i);
      card.addEventListener('input', (e) => onField(i, e, false));
      card.addEventListener('change', (e) => onField(i, e, true));
      $('[data-act=random]', card).addEventListener('click', () => { fighters[i] = randomFighter(); fillForm(i); changed(); });
      $('[data-act=preset]', card).addEventListener('change', (e) => {
        const p = PRESETS.find((x) => x.id === e.target.value);
        if (p) { fighters[i] = norm(p); fillForm(i); changed(); }
        e.target.value = '';
      });
    });
  }
  function fillForm(i) {
    const f = fighters[i];
    FIELDS.forEach((fd) => {
      const el = $(`#f${i}-${fd.k}`); if (!el) return;
      el.value = f[fd.k];
      if (fd.type === 'range') $(`#f${i}-${fd.k}-o`).textContent = fd.text(f[fd.k]);
    });
  }
  function onField(i, e, commit) {
    const k = e.target.dataset && e.target.dataset.k; if (!k) return;
    const fd = FIELDS.find((x) => x.k === k);
    const raw = Object.assign({}, fighters[i]);
    raw[k] = fd.type === 'text' || fd.type === 'select' && (k === 'sex' || k === 'dom') ? e.target.value : e.target.value === '' ? NaN : parseFloat(e.target.value);
    if (fd.type === 'range') $(`#f${i}-${k}-o`).textContent = fd.text(raw[k]);
    if (commit || fd.type !== 'number') {
      fighters[i] = norm(raw);
      if (commit && fd.type === 'number') e.target.value = fighters[i][k];
      if (commit && k === 'name') e.target.value = fighters[i].name;
    } else {
      const n = norm(raw); fighters[i] = Object.assign({}, fighters[i], { [k]: n[k] }); // vista previa en vivo sin tocar el campo
    }
    changed();
  }
  function changed() { save(); renderCompare(); }

  /* ---------- Comparativa ---------- */
  function renderCompare() {
    const A = SIM.newState(fighters[0]), B = SIM.newState(fighters[1]);
    const rows = [
      ['Velocidad de la mano (m/s)', A.d.baseSpeed, B.d.baseSpeed, 1],
      ['Masa efectiva del golpe (kg)', A.d.mEff, B.d.mEff, 1],
      ['Masa magra (kg)', A.d.lean, B.d.lean, 1],
      ['Rigidez del cuello (índice)', A.d.neckStr, B.d.neckStr, 2],
      ['Umbral de conmoción (índice)', A.d.thr, B.d.thr, 2]
    ];
    let h = rows.map(([l, a, b, d]) => {
      const m = Math.max(a, b);
      return `<div class="cmp-row"><div class="cmp-bar l"><i style="width:${(a / m * 100).toFixed(0)}%"></i><span>${fmt(a, d)}</span></div><div class="lbl">${l}</div><div class="cmp-bar r"><i style="width:${(b / m * 100).toFixed(0)}%"></i><span>${fmt(b, d)}</span></div></div>`;
    }).join('');
    const ab = SIM.nominalSlap(fighters[0], fighters[1]), ba = SIM.nominalSlap(fighters[1], fighters[0]);
    const nom = (S, R, x) => `<div class="nom"><b>${esc(S.name)} → ${esc(R.name)}</b><br>${fmt(x.force)} N · ${fmt(x.aLin)} g · ${fmt(x.alpha)} rad/s²<br>Riesgo de conmoción por golpe medio: <b>${fmt(x.concRisk)} %</b></div>`;
    h += `<div class="nominal">${nom(fighters[0], fighters[1], ab)}${nom(fighters[1], fighters[0], ba)}</div>`;
    $('#compare').innerHTML = h;
  }

  /* ---------- Escenario SVG ---------- */
  const SVGNS = 'http://www.w3.org/2000/svg';
  const XS = [225, 375], GY = 270, VB = { x: 100, w: 400, h: 300 };
  const COL = [{ trunk: '#d11a2a', glove: '#ff5a5a' }, { trunk: '#2a6fe0', glove: '#6aa6ff' }];
  const SKIN = ['#e8b48a', '#c98f66', '#f1c9a5', '#a8704a', '#d9a077'];
  function fighterSVG(f, i) {
    const h = f.height, sy = 0.82 * h, hipY = -0.5 * h, neckY = -(h - 28);
    const bmi = f.weight / Math.pow(h / 100, 2), ww = clamp(1 + (bmi - 23) * 0.03, 0.85, 1.35);
    const tw = 34 * ww, skin = SKIN[(f.name.length + f.age) % SKIN.length], hair = ['#2b1d14', '#5a3a22', '#d8b25a', '#1a1a1a'][(f.name.length * 3 + f.height) % 4];
    const female = f.sex === 'F';
    const tr = COL[i].trunk;
    return `<g class="fgt" id="fg${i}" transform="translate(${XS[i]} ${GY}) scale(${i ? -1 : 1} 1)">
      <ellipse cx="0" cy="2" rx="${tw * 0.9}" ry="5" fill="#000" opacity=".35"/>
      <g class="body" id="body${i}">
        <line x1="-6" y1="${hipY}" x2="-9" y2="-6" stroke="${skin}" stroke-width="${12 * Math.min(ww, 1.15)}" stroke-linecap="round"/>
        <line x1="6" y1="${hipY}" x2="11" y2="-6" stroke="${skin}" stroke-width="${12 * Math.min(ww, 1.15)}" stroke-linecap="round"/>
        <rect x="-14" y="-8" width="${30}" height="8" rx="4" fill="#111"/>
        <rect x="${-tw / 2}" y="${-sy - 4}" width="${tw}" height="${sy + hipY + 6}" rx="${tw * 0.35}" fill="${skin}"/>
        <rect x="${-tw / 2 - 1}" y="${hipY - 2}" width="${tw + 2}" height="30" rx="8" fill="${tr}"/>
        <rect x="${-tw / 2 - 1}" y="${hipY + 6}" width="${tw + 2}" height="4" fill="#fff" opacity=".85"/>
        <g transform="translate(0 ${-sy})"><g class="arm" id="arm${i}">
          <line x1="0" y1="0" x2="${f.reach}" y2="0" stroke="${skin}" stroke-width="${9 * Math.min(ww, 1.15) + 1}" stroke-linecap="round"/>
          <ellipse cx="${f.reach + 5}" cy="0" rx="${f.handLen * 0.42}" ry="${f.handLen * 0.27}" fill="${skin}" stroke="#00000033"/>
        </g></g>
        <rect x="-4" y="${neckY - 2}" width="9" height="${-neckY - sy + 2}" fill="${skin}"/>
        <g class="headg" id="head${i}" transform-origin="0 0" style="transform-origin:0px ${neckY}px" >
          <g transform="translate(0 ${neckY})">
            ${female ? `<path d="M-9 -26 C-30 -22 -26 6 -16 10 C-14 -2 -12 -12 -9 -20Z" fill="${hair}"/>` : ''}
            <circle cx="0" cy="-15" r="13" fill="${skin}"/>
            <path d="M-13 -17 C-14 -33 12 -34 13 -19 C6 -24 -4 -26 -13 -17Z" fill="${hair}"/>
            <circle cx="-4" cy="-14" r="2.6" fill="${skin}" stroke="#00000044"/>
            <circle cx="6.5" cy="-11" r="6.5" fill="#d33" opacity="0" id="swell${i}"/>
            <circle cx="6.5" cy="-11" r="6" fill="#6b2a7a" opacity="0" id="bruise${i}"/>
            <g id="eyes${i}"><circle cx="6" cy="-18" r="1.8" fill="#111"/></g>
            <g id="eyesx${i}" class="hide" stroke="#111" stroke-width="1.6"><path d="M3.5 -20.5l5 5M8.5 -20.5l-5 5"/></g>
            <path d="M5 -7 q4 3 8 0" stroke="#7a2a2a" stroke-width="1.6" fill="none" stroke-linecap="round" id="mouth${i}"/>
            <path d="M9 -6 q1 5 0 7" stroke="#c1121f" stroke-width="2" fill="none" stroke-linecap="round" class="hide" id="blood${i}"/>
            <g id="dizzy${i}" class="hide"><g class="dizzy"><text x="-14" y="-38" font-size="11" fill="#ffd166">✦</text><text x="4" y="-40" font-size="9" fill="#fff">✦</text><text x="-4" y="-33" font-size="8" fill="#ffd166">✦</text></g></g>
          </g>
        </g>
      </g></g>`;
  }
  function buildStage() {
    const st = $('#stage');
    const [fa, fb] = sim.fighters;
    st.innerHTML = `<defs><radialGradient id="spot" cx=".5" cy="0" r=".9"><stop offset="0" stop-color="#4a6fb0" stop-opacity=".55"/><stop offset="1" stop-color="#4a6fb0" stop-opacity="0"/></radialGradient>
      <linearGradient id="mat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3350"/><stop offset="1" stop-color="#151a2a"/></linearGradient></defs>
      <rect x="0" y="0" width="600" height="300" fill="#0d111a"/>
      <polygon points="150,0 450,0 520,270 80,270" fill="url(#spot)"/>
      <g opacity=".6">${[0, 1, 2].map((k) => `<line x1="0" x2="600" y1="${150 + k * 28}" y2="${150 + k * 28}" stroke="${['#d11a2a', '#e8e8e8', '#2a6fe0'][k]}" stroke-width="3"/>`).join('')}</g>
      <rect x="0" y="${GY}" width="600" height="40" fill="url(#mat)"/><line x1="0" x2="600" y1="${GY}" y2="${GY}" stroke="#3a4670" stroke-width="2"/>
      <text x="300" y="150" text-anchor="middle" font-size="26" font-weight="900" fill="#fff" opacity=".05" letter-spacing="6">POWER SLAP SIM</text>
      ${fighterSVG(fa, 0)}${fighterSVG(fb, 1)}
      <g id="flash" class="flash"><polygon points="0,-22 6,-8 22,-10 10,0 20,12 4,8 0,22 -5,8 -22,12 -10,0 -20,-10 -5,-8" fill="#fff6b0" stroke="#ff9a1f" stroke-width="2"/></g>
      <g id="coin" class="hide"><circle cx="300" cy="120" r="16" fill="#ffd166" stroke="#b8860b" stroke-width="3"/><text id="coin-t" x="300" y="126" text-anchor="middle" font-size="16" font-weight="900" fill="#7a5a00">C</text></g>`;
    $('#banner').classList.add('hidden');
    $('#pops').innerHTML = '';
  }
  const g = (id) => document.getElementById(id);
  function resetFighterVisual(i, keepDown) {
    const body = g('body' + i), arm = g('arm' + i), head = g('head' + i);
    arm.classList.remove('wind', 'swing'); arm.style.transform = '';
    head.classList.add('back'); head.style.transform = '';
    g('fg' + i).classList.remove('stagger'); g('dizzy' + i).classList.add('hide');
    if (!keepDown) { body.style.transition = ''; body.style.transform = ''; g('eyes' + i).classList.remove('hide'); g('eyesx' + i).classList.add('hide'); }
  }
  function wait(ms) { return new Promise((r) => { if (skipping || ms <= 0) return r(); const id = runId; setTimeout(() => r(), ms / speed); }); }

  /* ---------- HUD y marcador ---------- */
  function renderHuds() {
    $('#huds').innerHTML = sim.fighters.map((f, i) => `<div class="hud ${i ? 'b' : 'a'}" id="hud${i}">
      <div class="nm">${esc(f.name)}</div><div class="sub">${f.sex === 'F' ? 'F' : 'M'} · ${f.age} años · ${fmt(f.height)} cm · ${fmt(f.weight, f.weight % 1 ? 1 : 0)} kg</div>
      <div class="blabel"><span>Vitalidad</span><b id="vit${i}">100 %</b></div><div class="bar"><i id="vitb${i}" style="background:#2ecc71"></i></div>
      <div class="blabel"><span>Riesgo de conmoción acumulado</span><b id="bur${i}">0 %</b></div><div class="bar"><i id="burb${i}" style="width:0;background:#f1c40f"></i></div>
      <div class="blabel"><span id="inf${i}">Golpes recibidos: 0</span><span id="fo${i}"></span></div></div>`).join('');
  }
  const colFor = (p) => (p < 20 ? '#2ecc71' : p < 45 ? '#f1c40f' : p < 70 ? '#ff8a1f' : '#ff3b4a');
  function updateHud(state, received) {
    [0, 1].forEach((i) => {
      const vit = clamp(100 - state.dmg[i], 0, 100), bur = clamp(state.burden[i], 0, 100);
      g('vit' + i).textContent = fmt(vit) + ' %'; g('vitb' + i).style.width = vit + '%'; g('vitb' + i).style.background = colFor(100 - vit);
      g('bur' + i).textContent = fmt(bur) + ' %'; g('burb' + i).style.width = bur + '%'; g('burb' + i).style.background = colFor(bur);
      if (received) g('inf' + i).textContent = 'Golpes recibidos: ' + received[i];
      const sw = g('swell' + i), br = g('bruise' + i);
      if (sw) { sw.setAttribute('opacity', clamp(state.dmg[i] / 60, 0, 0.55)); br.setAttribute('opacity', clamp((state.dmg[i] - 15) / 90, 0, 0.5)); }
    });
  }
  const roundsDone = [];
  function renderScorebar(extra) {
    const tot = [0, 0]; roundsDone.forEach((r) => r.cards.forEach((c) => { tot[0] += c[0]; tot[1] += c[1]; }));
    const rc = roundsDone.map((r) => `<span class="chip">R${r.round}: ${r.cards.map((c) => c.join('-')).join(' · ')}</span>`).join('');
    $('#scorebar').innerHTML = `<div><b>${extra || 'Sorteo'}</b> <span class="muted">· ${sim.rounds === 5 ? 'Título (5 rondas)' : '3 rondas'} · semilla ${sim.seed}</span></div>
      <div class="cards">${rc || '<span class="muted">Tarjetas de jueces tras cada ronda</span>'}${roundsDone.length ? `<span class="chip"><b>Total ${tot[0]}-${tot[1]}</b> (suma 3 jueces)</span>` : ''}</div>`;
  }
  function narr(t) { $('#narr').innerHTML = t; }
  function pop(worldX, worldY, text, color) {
    const d = document.createElement('div'); d.className = 'pop'; d.textContent = text; d.style.color = color || '#fff';
    d.style.left = ((worldX - VB.x) / VB.w * 100) + '%'; d.style.top = (worldY / VB.h * 100) + '%';
    $('#pops').appendChild(d); setTimeout(() => d.remove(), 1700);
  }
  function addLog(html, cls, ev) {
    const li = document.createElement('li'); li.className = cls; li.innerHTML = html;
    if (ev) { li.addEventListener('click', () => showReport(ev)); li.title = 'Ver informe médico'; }
    const log = $('#log'); log.appendChild(li); log.scrollTop = log.scrollHeight;
  }

  /* ---------- Informe médico ---------- */
  const lvl = (v, th) => (v >= th[2] ? 3 : v >= th[1] ? 2 : v >= th[0] ? 1 : 0);
  function timeTxt(days) {
    const hrs = days * 24;
    if (hrs < 1) return '< 1 hora';
    if (days < 1) return '≈ ' + fmt(hrs) + ' h';
    return '≈ ' + fmt(days) + (Math.round(days) === 1 ? ' día' : ' días');
  }
  function showReport(ev) {
    const r = ev.report, S = sim.fighters[ev.striker], R = sim.fighters[ev.receiver], s = r.symptoms;
    const sym = (on, txt, mid) => `<span class="sym ${on ? 'on' : ''} ${on && mid ? 'mid' : ''}">${on ? '⚠ ' : '✓ '}${txt}</span>`;
    const riskPos = clamp(r.concRisk, 0, 100);
    $('#report').innerHTML = `<h2>🩺 Informe médico <span>· cachetada ${ev.n}/${ev.totalSlaps}</span></h2>
      <div class="rhead"><div class="t">Receptor: ${esc(R.name)}</div><div class="s">Golpeó ${esc(S.name)} · ronda ${ev.round} · ${ev.loc} (${ev.side})</div></div>
      <div class="sec" style="margin-top:4px"><div class="blabel"><span>Riesgo de conmoción</span><b class="lv${lvl(r.concRisk, [20, 45, 70])}">${fmt(r.concRisk)} %</b></div>
        <div class="gauge"><i style="left:calc(${riskPos}% - 2px)"></i></div></div>
      <div class="mets">
        <div class="met"><b>${fmt(r.force)} N</b><small>Fuerza de impacto (pico)</small></div>
        <div class="met"><b>${fmt(r.aLin, 1)} g</b><small>Aceleración lineal de la cabeza</small></div>
        <div class="met"><b>${fmt(r.alpha)} rad/s²</b><small>Aceleración angular</small></div>
        <div class="met"><b>${fmt(r.pressure)} kPa</b><small>Presión sobre el tejido</small></div>
        <div class="met"><b>${fmt(r.handSpeed, 1)} m/s</b><small>Velocidad de la mano</small></div>
        <div class="met"><b>${fmt(r.locRisk, r.locRisk < 10 ? 1 : 0)} %</b><small>Prob. pérdida de conciencia</small></div>
      </div>
      <div class="sec"><h3>Síntomas neurológicos</h3><div class="chips">
        ${sym(s.disorient, 'Desorientación', true)}${sym(s.balance, 'Pérdida de equilibrio', true)}${sym(s.fencing, 'Respuesta de esgrima')}${sym(s.loc, 'Pérdida de conciencia')}</div></div>
      <div class="sec"><h3>Tejidos blandos y oído</h3><div class="kv">
        <div>Hematoma</div><div class="lv${r.bruise}">${r.bruiseTxt}</div>
        <div>Inflamación</div><div class="lv${r.swell}">${r.swellTxt}</div>
        <div>Laceración labio/mejilla</div><div class="lv${r.lac}">${r.lacTxt}</div>
        <div>Oído · riesgo de perforación</div><div class="lv${r.eardrum ? 3 : 0}">${fmt(r.earRisk, 1)} % ${r.eardrum ? '· ⚠ sospecha de perforación timpánica' : '· sin lesión'}</div>
        <div>Zumbido (acúfenos)</div><div class="lv${r.tinnitus ? 1 : 0}">${r.tinnitus ? 'Transitorio' : 'No'}</div></div></div>
      <div class="sec"><h3>Mandíbula / ATM y dientes</h3><div class="kv">
        <div>Riesgo de lesión de ATM</div><div class="lv${lvl(r.tmjRisk, [20, 45, 70])}">${fmt(r.tmjRisk)} %</div>
        <div>Mandíbula</div><div class="lv${r.tmj}">${['Sin afectación', 'Sobrecarga leve', 'Subluxación / dolor', 'Sospecha de fractura (' + fmt(r.fractRisk, 1) + ' %)'][r.tmj]}</div>
        <div>Riesgo dental</div><div class="lv${lvl(r.dentalRisk, [15, 35, 60])}">${fmt(r.dentalRisk)} %</div>
        <div>Dientes</div><div class="lv${r.dental ? 2 : 0}">${['Sin daño', 'Posible astillado', 'Posible luxación / pérdida'][r.dental]}</div></div></div>
      <div class="sec"><h3>Columna cervical</h3><div class="kv"><div>Estrés cervical</div><div class="lv${r.cerv}">${r.cervTxt}</div></div></div>
      <div class="sec"><h3>Daño acumulado y recuperación</h3>
        <div class="blabel"><span>Daño de este golpe: +${fmt(r.dmgInc, 1)}</span><b>${fmt(r.dmg)} / 100</b></div>
        <div class="mini"><i style="width:${clamp(r.dmg, 0, 100)}%;background:${colFor(r.dmg)}"></i></div>
        <div class="kv"><div>Recuperación en el ring</div><div class="lv${r.ringRec > 30 ? 3 : r.ringRec > 15 ? 2 : r.ringRec > 6 ? 1 : 0}">${s.loc ? 'No se recupera (inconsciente)' : '≈ ' + r.ringRec + ' s'}</div>
        <div>Resolución clínica estimada</div><div>${timeTxt(r.clinDays)}</div></div></div>
      ${ev.outcome.kind !== 'continue' ? `<div class="sec"><h3>Desenlace</h3><p style="margin:6px 0 0"><b>${esc(ev.outcome.text)}</b></p></div>` : ''}
      <p class="tiny">Estimación aproximada de una simulación. No es consejo médico.</p>`;
  }

  /* ---------- Reproducción del combate ---------- */
  function startFight() {
    runId++;
    const rounds = parseInt($('#opt-rounds').value, 10) === 5 ? 5 : 3;
    const seedV = $('#opt-seed').value.trim();
    sim = SIM.simulateFight(fighters[0], fighters[1], { rounds, seed: seedV === '' ? undefined : (isNaN(+seedV) ? seedV : +seedV) });
    reports.length = 0; roundsDone.length = 0;
    idx = 0; busy = false; autoOn = false; skipping = false; finished = false;
    $('#log').innerHTML = ''; $('#report').innerHTML = '<h2>🩺 Informe médico</h2><p class="muted">Tras cada cachetada aparecerá aquí el parte médico del receptor.</p>';
    $('#summary').innerHTML = '<div class="panel"><p class="muted">El resumen médico aparecerá cuando termine el combate.</p></div>';
    buildStage(); renderHuds(); updateHud({ dmg: [0, 0], burden: [0, 0] }, [0, 0]); renderScorebar('Sorteo');
    narr('Pulsa «Siguiente cachetada» o «Auto» para empezar.');
    $('#btn-summary').classList.add('hidden'); $('#btn-rematch').classList.add('hidden');
    $('#btn-auto').textContent = '▶ Auto'; setButtons();
    show('fight');
  }
  function setButtons() {
    $('#btn-next').disabled = busy || finished || autoOn;
    $('#btn-skip').disabled = finished;
    $('#btn-auto').disabled = finished;
    $('#btn-auto').textContent = autoOn && !skipping ? '⏸ Pausa' : '▶ Auto';
  }
  const received = [0, 0];
  async function playEvent(ev) {
    if (ev.type === 'toss') {
      received[0] = received[1] = 0;
      narr(`🪙 ${esc(ev.text)}`);
      const c = g('coin'); c.classList.remove('hide'); g('coin-t').textContent = ev.heads ? 'C' : '✕';
      c.firstElementChild.style.transformOrigin = '300px 120px';
      if (!skipping) { c.classList.remove('coin'); void c.getBoundingClientRect(); c.classList.add('coin'); }
      await wait(1100); c.classList.add('hide');
      addLog(`🪙 ${esc(ev.text)}`, 'sys');
      renderScorebar('Ronda 1');
    } else if (ev.type === 'slap') {
      await playSlap(ev);
    } else if (ev.type === 'round') {
      roundsDone.push(ev); renderScorebar(`Fin de la ronda ${ev.round}`);
      addLog(`📝 ${esc(ev.text)}`, 'sys');
      narr(`📝 ${esc(ev.text)}`);
      await wait(900);
    } else if (ev.type === 'end') {
      finished = true;
      const r = ev.result, w = r.winner;
      updateHud(ev.state);
      const title = w === -1 || w == null ? 'Empate' : `Gana ${esc(sim.fighters[w].name)}`;
      $('#banner').innerHTML = `<div>${title}<br><span class="meth" style="font-size:1.1rem;color:var(--accent)">${esc(r.method)}</span><small>${esc(r.text)}</small></div>`;
      $('#banner').classList.remove('hidden');
      addLog(`🏆 ${esc(r.text)}`, 'end');
      narr(`🏆 ${esc(r.text)}`);
      renderSummary(ev);
      $('#btn-summary').classList.remove('hidden'); $('#btn-rematch').classList.remove('hidden');
      renderScorebar('Combate terminado');
    }
  }
  async function playSlap(ev) {
    const si = ev.striker, ri = ev.receiver, S = sim.fighters[si], R = sim.fighters[ri], r = ev.report;
    [0, 1].forEach((i) => { resetFighterVisual(i, false); });
    g('hud' + si).classList.add('active'); g('hud' + ri).classList.remove('active');
    renderScorebar(`Ronda ${ev.round}/${sim.rounds} · cachetada ${ev.n}/${ev.totalSlaps}`);
    narr(`<b>${esc(R.name)}</b> se coloca con las manos a la espalda. <b>${esc(S.name)}</b> mide la distancia…`);
    await wait(700);
    const arm = g('arm' + si); arm.classList.add('wind'); narr(`<b>${esc(S.name)}</b> arma el brazo: ${ev.windTxt}.`);
    await wait(900);
    // geometría del golpe
    const dirS = si ? -1 : 1, dirR = ri ? -1 : 1;
    const faceX = XS[ri] + dirR * 11, shoulderX = XS[si], shoulderY = -0.82 * S.height;
    const headC = -(R.height - 13) + 5;
    const ds = Math.abs(faceX - shoulderX), dy = headC - shoulderY;
    let lunge = ds - Math.sqrt(Math.max(S.reach * S.reach - dy * dy, 1)); lunge = clamp(lunge, -25, 90);
    const ang = Math.atan2(dy, Math.max(ds - lunge, 1)) * 180 / Math.PI;
    // faltas antes del golpe
    for (const f of ev.fouls) { narr(`🚩 ${esc(f.text)}`); addLog(`🚩 ${esc(f.text)}`, 'foul'); await wait(800); }
    // golpe
    arm.classList.add('swing'); arm.style.transform = `rotate(${ang}deg)`;
    g('body' + si).style.transform = `translateX(${lunge}px)`;
    await wait(150);
    // impacto
    const hx = XS[ri] + dirR * 12, hy = GY + headC;
    const fl = g('flash'); fl.setAttribute('transform', `translate(${hx} ${hy}) scale(${clamp(0.6 + r.force / 6000, 0.7, 1.6)})`);
    fl.classList.remove('on'); void fl.getBoundingClientRect(); fl.classList.add('on');
    const amp = clamp(r.alpha / 130, 8, 42);
    const head = g('head' + ri); head.classList.remove('back'); head.style.transform = `rotate(${-amp}deg)`;
    g('body' + ri).style.transform = `translateX(${-clamp(r.force / 700, 2, 10)}px)`;
    pop(hx, hy - 30, `${fmt(r.force)} N`, colFor(r.concRisk));
    pop(hx, hy - 8, `${fmt(r.aLin)} g`, '#fff');
    if (r.lac) g('blood' + ri).classList.remove('hide');
    updateHud(ev.state, (received[ri]++, received.slice()));
    showReport(ev);
    reports.push(ev);
    const c = ev.fouls.some((f) => f.kind === 'clubbing') ? ' 🚩' : '';
    addLog(`<b>R${ev.round} · #${ev.n}</b> ${esc(ev.text)}${c}<small>${esc(ev.headline)} · daño +${fmt(r.dmgInc, 1)}${r.lac ? ' · laceración' : ''}${r.eardrum ? ' · tímpano' : ''}${r.fracture ? ' · posible fractura' : ''}</small>`, 'slap ' + (si ? 'b' : 'a'), ev);
    narr(`💥 ${esc(ev.text)}<br><span class="muted">${esc(ev.headline)}</span>`);
    await wait(650);
    // reacción
    const s = r.symptoms, rb = g('body' + ri);
    head.classList.add('back'); head.style.transform = '';
    arm.classList.remove('swing', 'wind'); arm.style.transform = ''; g('body' + si).style.transform = '';
    rb.style.transform = '';
    if (s.loc) {
      g('eyes' + ri).classList.add('hide'); g('eyesx' + ri).classList.remove('hide');
      rb.style.transition = 'transform .8s cubic-bezier(.5,0,.9,.6)'; rb.style.transform = 'translateX(-28px) rotate(-86deg)';
      await wait(900);
    } else if (s.balance || s.disorient) {
      if (s.balance) g('fg' + ri).classList.add('stagger');
      g('dizzy' + ri).classList.remove('hide');
      narr(`${esc(R.name)} ${s.balance ? 'se tambalea' : 'queda aturdid' + ao(R)}… el árbitro lo vigila (≈ ${r.ringRec} s).`);
      await wait(Math.min(r.ringRec, 30) * 120);
    }
    if (ev.outcome.kind !== 'continue') {
      narr(`🛑 ${esc(ev.outcome.text)}`); addLog(`🛑 ${esc(ev.outcome.text)}`, 'sys');
      if (!s.loc) resetFighterVisual(ri, false);
      await wait(900);
    } else {
      resetFighterVisual(ri, false); resetFighterVisual(si, false);
      if (s.balance || s.disorient) narr(`✅ ${esc(R.name)} se recupera y vuelve a su posición.`);
      await wait(500);
    }
    g('hud' + si).classList.remove('active');
  }

  async function stepOnce() {
    if (busy || finished || !sim) return;
    busy = true; setButtons();
    const my = runId;
    try {
      let ev = sim.events[idx++]; await playEvent(ev);
      while (my === runId && idx < sim.events.length && (sim.events[idx].type === 'round' || sim.events[idx].type === 'end')) { ev = sim.events[idx++]; await playEvent(ev); }
    } catch (e) { console.error(e); }
    if (my === runId) { busy = false; setButtons(); }
  }
  async function autoLoop() {
    const my = runId;
    while (my === runId && autoOn && !finished) {
      await stepOnce();
      if (my !== runId) return;
      await wait(500);
    }
    if (my === runId) { skipping = false; autoOn = false; setButtons(); }
  }
  $('#btn-start').addEventListener('click', startFight);
  $('#btn-next').addEventListener('click', stepOnce);
  $('#btn-auto').addEventListener('click', () => {
    if (finished) return;
    autoOn = !autoOn; setButtons();
    if (autoOn && !busy) autoLoop();
    else if (autoOn) { (async () => { const my = runId; while (busy && my === runId) await new Promise((r) => setTimeout(r, 50)); if (autoOn && my === runId) autoLoop(); })(); }
  });
  $('#btn-skip').addEventListener('click', () => {
    if (finished) return;
    skipping = true; autoOn = true; setButtons();
    if (!busy) autoLoop();
  });
  $('#speed').addEventListener('input', (e) => { speed = parseFloat(e.target.value); $('#speed-out').textContent = speed + '×'; });
  $('#btn-new').addEventListener('click', () => { runId++; busy = false; autoOn = false; skipping = false; show('setup'); });
  $('#btn-summary').addEventListener('click', () => show('summary'));
  $('#btn-rematch').addEventListener('click', () => { $('#opt-seed').value = ''; startFight(); });
  $('#speed-out').textContent = '1×';

  /* ---------- Resumen final ---------- */
  function renderSummary(endEv) {
    const r = endEv.result, w = r.winner;
    const cardsRows = r.cardsAll && roundsDone.length ? '' : '';
    const cardTab = roundsDone.length ? `<div class="panel"><h2>Tarjetas de los jueces</h2><table class="cardtab"><tr><th>Ronda</th>${[1, 2, 3].map((j) => `<th>Juez ${j}</th>`).join('')}</tr>
      ${roundsDone.map((rd) => `<tr><td>${rd.round}</td>${rd.cards.map((c) => `<td>${c[0]}-${c[1]}</td>`).join('')}</tr>`).join('')}
      <tr><th>Total</th>${r.cardsAll.map((c) => `<th>${c[0]}-${c[1]}</th>`).join('')}</tr></table>
      <p class="muted" style="margin:8px 0 0;font-size:.8rem">${esc(sim.fighters[0].name)} – ${esc(sim.fighters[1].name)}</p></div>` : '';
    const card = (s, i) => {
      const f = sim.fighters[i], I = s.inj;
      const lvlc = s.suspensionLevel === 'Muy alta' ? 3 : s.suspensionLevel === 'Alta' ? 2 : s.suspensionLevel === 'Media' ? 1 : 0;
      return `<div class="sumcard ${i ? 'b' : 'a'}"><h2>${i ? '🔵' : '🔴'} ${esc(f.name)}${w === i ? ' 🏆' : ''}</h2>
        <div class="susp"><div class="big">${s.suspensionDays}</div><div><b>días de suspensión médica recomendada</b><div class="lvl">Carga lesional: <span class="lv${lvlc}">${s.suspensionLevel}</span></div></div></div>
        <div class="blabel"><span>Daño acumulado</span><b>${fmt(s.damage)} / 100</b></div><div class="mini"><i style="width:${s.damage}%;background:${colFor(s.damage)}"></i></div>
        <div class="blabel" style="margin-top:6px"><span>Riesgo de conmoción acumulado</span><b>${fmt(s.burden)} %</b></div><div class="mini"><i style="width:${s.burden}%;background:${colFor(s.burden)}"></i></div>
        <div class="sec"><h3>Golpes</h3><div class="kv">
          <div>Cachetadas recibidas / dadas</div><div>${s.slapsTaken} / ${s.slapsThrown}</div>
          <div>Fuerza máx. dada (media)</div><div>${fmt(s.maxForce)} N (${fmt(s.avgForce)} N)</div>
          <div>Aceleración lineal máx. dada</div><div>${fmt(s.maxG, 1)} g</div>
          <div>Aceleración angular máx. dada</div><div>${fmt(s.maxAlpha)} rad/s²</div>
          <div>Riesgo de conmoción máx. recibido</div><div>${fmt(s.maxRisk)} %</div>
          <div>Faltas cometidas</div><div>${s.fouls}</div></div></div>
        <div class="sec"><h3>Resumen médico</h3><div class="kv">
          <div>Desorientación / pérdida de equilibrio</div><div>${I.disorient} / ${I.balance} golpes</div>
          <div>Pérdida de conciencia</div><div class="lv${I.loc ? 3 : 0}">${I.loc ? 'Sí' + (I.fencing ? ' (con esgrima)' : '') : 'No'}</div>
          <div>Hematoma</div><div>${s.bruise}</div><div>Inflamación</div><div>${s.swell}</div>
          <div>Laceración</div><div>${s.lac}</div>
          <div>Oído</div><div class="lv${s.eardrum ? 3 : 0}">${s.eardrum ? 'Sospecha de perforación timpánica' : s.tinnitus ? 'Zumbido transitorio' : 'Sin hallazgos'}</div>
          <div>Mandíbula / ATM</div><div>${s.tmj}</div><div>Dientes</div><div>${s.dental}</div>
          <div>Cervicales</div><div>${s.cerv}</div></div></div>
        ${s.notes.length ? `<ul class="notes">${s.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p class="muted" style="font-size:.85rem">Sin hallazgos que requieran seguimiento específico; revisión médica de rutina antes de volver a competir.</p>'}
      </div>`;
    };
    $('#summary').innerHTML = `<div class="panel sum-head"><div class="muted">Resultado final</div><h1>${w === -1 || w == null ? 'Empate' : '🏆 ' + esc(sim.fighters[w].name)}</h1>
      <span class="meth">${esc(r.method)}</span><p style="margin:10px 0 0">${esc(r.text)}</p>
      <div class="controls" style="justify-content:center;margin-top:12px"><button class="btn primary" id="s-new" type="button">✏️ Nuevo combate</button><button class="btn" id="s-copy" type="button">📋 Copiar informe</button><button class="btn ghost" id="s-fight" type="button">↩ Volver al combate</button></div></div>
      ${cardTab}<div class="sum-grid">${endEv.summary.map(card).join('')}</div>
      <div class="disclaimer"><b>Aviso importante:</b> esto es una simulación deportiva ficticia con un modelo aproximado. Las cifras, riesgos y días de suspensión
      son estimaciones orientativas, <b>no son consejo médico</b> ni sustituyen la valoración de un profesional sanitario. Una persona real con síntomas tras un golpe en la cabeza debe ser atendida por un médico.</div>`;
    $('#s-new').addEventListener('click', () => show('setup'));
    $('#s-fight').addEventListener('click', () => show('fight'));
    $('#s-copy').addEventListener('click', () => {
      const t = [`POWER SLAP SIM — ${r.text}`, ...endEv.summary.map((s) => `\n${s.name}: suspensión recomendada ${s.suspensionDays} días (${s.suspensionLevel}); daño ${fmt(s.damage)}/100; conmoción acumulada ${fmt(s.burden)} %; ${s.lac}; ${s.tmj}; ${s.cerv}.`),
        '\nSimulación ficticia aproximada. No es consejo médico.'].join('\n');
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { $('#s-copy').textContent = '✓ Copiado'; }, () => { $('#s-copy').textContent = 'No se pudo copiar'; });
    });
  }

  /* ---------- Instalación PWA y service worker ---------- */
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#btn-install').classList.remove('hidden'); });
  $('#btn-install').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch (e) { /* ignorar */ } deferred = null; $('#btn-install').classList.add('hidden'); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { /* sin offline */ }));
  }

  /* ---------- Inicio ---------- */
  renderForms(); renderCompare();
  window.__psim = { startFight, stepOnce, get sim() { return sim; } }; // utilidad para pruebas
})();

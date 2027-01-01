/* Power Slap Sim v3 — interfaz (español de España). Simulación ficticia; no es consejo médico. */
(function () {
  'use strict';
  const SIM = window.PSim, FACES = window.PFaces, AUD = window.PAudio, CAR = window.PCareer, DB = window.PDB, VIS = window.PVisuals, HOFM = window.PHof, CDMOD = window.PCountdown, BC = window.PBroadcast, ELOM = window.PElo, PROF = window.PProfile, TRN = window.PTourney, CMP = window.PSCompare;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const fmt = SIM.fmt;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ao = (f) => (f.sex === 'F' ? 'a' : 'o');
  const g = (id) => document.getElementById(id);

  /* ---------- Datos: campos del formulario ---------- */
  const FIELDS = [
    { k: 'name', label: 'Nombre', type: 'text', wide: true },
    { k: 'sex', label: 'Sexo', type: 'select', opts: [['', 'Elegir…'], ['M', 'Masculino'], ['F', 'Femenino']] },
    { k: 'skin', label: 'Tono de piel', type: 'select', opts: FACES.SKINS.map((s, i) => [i, s[0]]) },
    { k: 'age', label: 'Edad (años)', type: 'number', step: 1 },
    { k: 'height', label: 'Altura (cm)', type: 'number', step: 1 },
    { k: 'weight', label: 'Peso (kg)', type: 'number', step: 0.5 },
    { k: 'bodyFat', label: 'Grasa corporal (%)', type: 'number', step: 0.5 },
    { k: 'neck', label: 'Perímetro de cuello (cm)', type: 'calc' },
    { k: 'reach', label: 'Longitud de brazo / alcance (cm)', type: 'calc' },
    { k: 'handLen', label: 'Tamaño de mano: largo (cm)', type: 'calc' },
    { k: 'dom', label: 'Mano dominante', type: 'select', opts: [['D', 'Derecha'], ['I', 'Izquierda']] },
    { k: 'mouthguard', label: '🦷 Protector bucal', type: 'select', opts: [['custom', 'A medida'], ['standard', 'Estándar']] },
    { k: 'exp', label: 'Nivel de experiencia', type: 'select', opts: [[1, '1 · Novato'], [2, '2 · Amateur'], [3, '3 · Semiprofesional'], [4, '4 · Profesional'], [5, '5 · Élite']] },
    { k: 'hand', label: 'Fuerza de mano / agarre', type: 'range', min: 1, max: 10, wide: true, text: (v) => v + ' / 10' },
    { k: 'chin', label: 'Mandíbula / resistencia al golpe', type: 'range', min: 1, max: 10, wide: true, text: (v) => v + ' / 10' }
  ];
  const norm = (o) => SIM.normalize(o);
  /* ---------- Estado ---------- */
  const CORNER_KEYS = ['name', 'sex', 'skin', 'age', 'height', 'weight', 'bodyFat', 'dom', 'mouthguard', 'exp', 'hand', 'chin'];
  const DEFAULTS = { skin: 2, age: 28, bodyFat: 18, dom: 'D', mouthguard: 'standard', exp: 3, hand: 5, chin: 5 };
  const emptyDraft = () => ({ name: '', sex: '', skin: 2, age: '', height: '', weight: '', bodyFat: '', dom: 'D', mouthguard: 'standard', exp: 3, hand: 5, chin: 5, neck: '', reach: '', handLen: '', _r: { hand: false, chin: false } });
  const isEmptyVal = (v) => v === '' || v == null || (typeof v === 'number' && !isFinite(v));
  const numOk = (v, k) => { const n = parseFloat(v); return !isEmptyVal(v) && isFinite(n) && n >= SIM.LIMITS[k][0] && n <= SIM.LIMITS[k][1]; };
  // Borrador → datos normalizados para el motor (los campos manuales vacíos usan valores por defecto)
  function draftToData(d) {
    const o = {};
    CORNER_KEYS.forEach((k) => { if (!isEmptyVal(d[k])) o[k] = d[k]; });
    if (d._r) { if (!d._r.hand) delete o.hand; if (!d._r.chin) delete o.chin; }
    return norm(o);
  }
  // Perfil guardado → borrador de esquina (campos derivados recalculados)
  function dataToDraft(data) {
    const n = norm(data); const d = emptyDraft();
    CORNER_KEYS.forEach((k) => { d[k] = n[k]; });
    d._r = { hand: true, chin: true };
    applyDerived(d);
    return d;
  }
  function applyDerived(d) {
    const an = (d.sex === 'M' || d.sex === 'F') ? SIM.anthro(d.sex, d.height, d.weight) : null;
    d.neck = an ? an.neck : ''; d.reach = an ? an.reach : ''; d.handLen = an ? an.handLen : '';
    d._bmi = an ? an.bmi : null;
    return an;
  }
  function missingFields(d) {
    const m = [];
    if (!String(d.name || '').trim()) m.push('nombre');
    if (d.sex !== 'M' && d.sex !== 'F') m.push('sexo');
    if (!numOk(d.height, 'height')) m.push(`altura (${SIM.LIMITS.height[0]}–${SIM.LIMITS.height[1]} cm)`);
    if (!numOk(d.weight, 'weight')) m.push(`peso (${SIM.LIMITS.weight[0]}–${SIM.LIMITS.weight[1]} kg)`);
    return m;
  }
  const cornerName = (i) => (i ? '🔵 esquina azul' : '🔴 esquina roja');

  let fighters = [emptyDraft(), emptyDraft()];
  let links = [null, null]; // id de perfil vinculado a cada esquina
  let cornersDirty = false; // true si el usuario ya interactuó antes de terminar la carga de IndexedDB
  let booted = false;
  const save = () => {
    if (!booted) { cornersDirty = true; return; } // no sobrescribir lo guardado antes de cargarlo
    const snap = { f: fighters.map((f) => { const o = {}; CORNER_KEYS.concat(['neck', 'reach', 'handLen']).forEach((k) => { o[k] = f[k]; }); o._r = f._r; return o; }), l: links.slice() };
    DB.setMeta('corners', snap).catch(() => { /* sin persistencia */ });
  };

  let sim = null, idx = 0, busy = false, autoOn = false, paused = false, skipping = false, speed = 1, finished = false, runId = 0;
  let fightCtx = { mode: 'single' }, usedSkip = false;
  const timings = []; // para pruebas: medición del tiempo real

  /* ---------- Navegación ---------- */
  function show(view) {
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === view));
    if (view === 'career') renderCareer();
    if (view === 'tourney') renderTourney();
    if (view === 'hof') renderHof();
    window.scrollTo({ top: 0 });
  }
  $$('.tab').forEach((t) => t.addEventListener('click', () => show(t.dataset.view)));

  /* ---------- Sonido ---------- */
  function syncSound() { const b = $('#btn-sound'); b.textContent = AUD.on ? '🔊' : '🔇'; b.setAttribute('aria-pressed', AUD.on); b.title = AUD.on ? 'Sonido y vibración: activados' : 'Sonido y vibración: desactivados'; }
  function syncAnnouncer() { const b = $('#btn-announcer'); if (!b) return; const on = !!AUD.announcer; b.textContent = on ? '🎙 Locutor: ON' : '🎙 Locutor'; b.setAttribute('aria-pressed', on); b.classList.toggle('ann-on', on); }
  $('#btn-sound').addEventListener('click', () => { AUD.set(!AUD.on); syncSound(); if (AUD.on) AUD.beep(880, 0.08); });
  const annBtn = $('#btn-announcer');
  if (annBtn) annBtn.addEventListener('click', () => { AUD.unlock(); AUD.setAnnouncer(!AUD.announcer); syncAnnouncer(); if (AUD.announcer) AUD.speak('Locutor en directo activado.', 'high'); });
  syncSound(); syncAnnouncer();

  /* ---------- Formularios ---------- */
  function libOptions(i) {
    const list = CAR.list();
    return `<option value="">${list.length ? 'Elegir perfil guardado…' : 'No hay perfiles guardados'}</option>` +
      list.map((c) => `<option value="${c.id}" ${links[i] === c.id ? 'selected' : ''}>${esc(c.data.name)} (${c.w}-${c.l}-${c.d})${CAR.suspendedDays(c) ? ' ⛔' : ''}</option>`).join('');
  }
  function renderForms() {
    const host = $('#fighters'); host.innerHTML = '';
    fighters.forEach((f, i) => {
      const card = document.createElement('div');
      card.className = 'fcard ' + (i ? 'b' : 'a');
      card.innerHTML = `<h2>${i ? '🔵 Esquina azul' : '🔴 Esquina roja'}</h2>
        <div class="ftools">
          <select data-act="load" aria-label="Cargar perfil guardado en esta esquina">${libOptions(i)}</select>
          <button class="btn small" type="button" data-act="clear" title="Vaciar esta esquina para escribir un perfil nuevo">✖ Vaciar</button>
        </div><div class="link-slot"></div><div class="fgrid"></div>`;
      const grid = $('.fgrid', card);
      FIELDS.forEach((fd) => {
        const id = `f${i}-${fd.k}`;
        const lab = document.createElement('label');
        lab.className = 'field' + (fd.wide ? ' wide' : '') + (fd.type === 'calc' ? ' calc' : '');
        let ctl;
        if (fd.type === 'select') ctl = `<select id="${id}" data-k="${fd.k}">${fd.opts.map((o) => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select>`;
        else if (fd.type === 'range') ctl = `<div class="rng"><input id="${id}" data-k="${fd.k}" type="range" min="${fd.min}" max="${fd.max}" step="1"><output id="${id}-o"></output></div>`;
        else if (fd.type === 'text') ctl = `<input id="${id}" data-k="${fd.k}" type="text" maxlength="200" autocomplete="off" placeholder="Escribe el nombre">`;
        else if (fd.type === 'calc') ctl = `<output class="calc-out" id="${id}" data-k="${fd.k}" aria-live="polite">—</output>`;
        else ctl = `<input id="${id}" data-k="${fd.k}" type="number" inputmode="decimal" step="${fd.step}" min="${SIM.LIMITS[fd.k][0]}" max="${SIM.LIMITS[fd.k][1]}" placeholder="${fd.k === 'height' ? 'p. ej. 180' : fd.k === 'weight' ? 'p. ej. 70' : ''}">`;
        lab.innerHTML = `<span>${fd.label}${fd.type === 'calc' ? ' <em class="calc-tag">calculado</em>' : ''}</span>${ctl}`;
        grid.appendChild(lab);
      });
      const note = document.createElement('p');
      note.className = 'calc-note muted'; note.id = `f${i}-calcnote`;
      grid.appendChild(note);
      host.appendChild(card);
      fillForm(i);
      card.addEventListener('input', (e) => onField(i, e, false));
      card.addEventListener('change', (e) => onField(i, e, true));
      $('[data-act=clear]', card).addEventListener('click', () => { fighters[i] = emptyDraft(); links[i] = null; fillForm(i); changed(); refreshLibSelects(); });
      $('[data-act=load]', card).addEventListener('change', (e) => {
        const c = CAR.get(e.target.value);
        if (c) loadProfileToCorner(c.id, i);
      });
    });
  }
  function refreshLibSelects() {
    $$('.fcard').forEach((card, i) => { const sel = $('[data-act=load]', card); if (sel) sel.innerHTML = libOptions(i); });
  }
  function loadProfileToCorner(id, i) {
    const c = CAR.get(id); if (!c) return;
    fighters[i] = dataToDraft(c.data); links[i] = id; save(); renderForms(); renderCompare();
  }
  function linkBadge(i) {
    const slot = $$('.fcard')[i] && $('.link-slot', $$('.fcard')[i]); if (!slot) return;
    const c = links[i] && CAR.get(links[i]);
    if (!c) {
      slot.innerHTML = missingFields(fighters[i]).length ? '' : `<div class="link-slot-msg muted">Perfil nuevo: todavía no está en tu biblioteca. <button class="btn small save-prof" type="button" data-act="saveprof">💾 Guardar perfil</button> <small>(también se guarda solo al empezar el combate)</small></div>`;
      return;
    }
    const sd = CAR.suspendedDays(c);
    slot.innerHTML = `<div class="link-badge">💾 <b>Perfil guardado</b> · ${c.w}-${c.l}-${c.d} (${c.koW} KO) · daño residual ${fmt(c.damage)} % · 🧠 carga carrera ${CAR.concussionLoad ? CAR.concussionLoad(c) : 0} % · riesgo cerebral ${fmt(CAR.brainRisk(c))} % ·
      ${sd ? `<span class="sus" title="Baja médica en tiempo real hasta ${CAR.fmtDate(CAR.suspendedUntilTs(c))}">⛔ Baja médica: ${sd} d (hasta ${CAR.fmtDate(CAR.suspendedUntilTs(c))})</span>` : '<span class="ok">✅ Apt' + ao(c.data) + '</span>'}<br><small class="muted">Los cambios en la ficha actualizan este perfil automáticamente.</small></div>`;
  }
  // v6.1.1: delegado (el aviso se redibuja al salir de un campo, así que el clic se escucha en el documento)
  document.addEventListener('mousedown', (e) => {
    const b = e.target && e.target.closest && e.target.closest('[data-act=saveprof]');
    if (!b) return;
    e.preventDefault();
    const card = b.closest('.fcard');
    const idx = $$('.fcard').indexOf ? $$('.fcard').indexOf(card) : Array.prototype.indexOf.call($$('.fcard'), card);
    if (idx >= 0) saveCornerProfile(idx);
  });
  // v6.1.1: guardar el perfil de una esquina en la biblioteca sin tener que pelear
  function saveCornerProfile(i) {
    if (missingFields(fighters[i]).length) { flashMsg('⛔ Completa los datos obligatorios antes de guardar el perfil.', true); return; }
    const data = draftToData(fighters[i]);
    const nm = String(data.name || '').trim().toLowerCase();
    if (!nm) { flashMsg('⛔ El perfil necesita un nombre.', true); return; }
    const same = CAR.list().find((c) => c && c.data && String(c.data.name || '').trim().toLowerCase() === nm);
    const c = CAR.upsert(data, same ? same.id : null);
    links[i] = c.id;
    save(); renderForms(); renderLibrary(); refreshLibSelects();
    flashMsg(`💾 ${data.name} guardado en tu biblioteca. Ya puedes inscribirlo desde Torneo con «➕ Inscribir competidor».`, false);
  }
  function fillForm(i) {
    const f = fighters[i];
    applyDerived(f);
    FIELDS.forEach((fd) => {
      const el = $(`#f${i}-${fd.k}`); if (!el) return;
      if (fd.type === 'calc') { el.textContent = isEmptyVal(f[fd.k]) ? '—' : fmt(f[fd.k], 1); return; }
      el.value = isEmptyVal(f[fd.k]) ? '' : f[fd.k];
      if (fd.type === 'range') $(`#f${i}-${fd.k}-o`).textContent = f._r && f._r[fd.k] ? fd.text(f[fd.k]) : fd.text(f[fd.k]);
    });
    calcNote(i);
    linkBadge(i);
  }
  function calcNote(i) {
    const f = fighters[i], el = $(`#f${i}-calcnote`); if (!el) return;
    const an = applyDerived(f);
    el.innerHTML = an
      ? `Se calculan a partir de sexo, altura y peso (IMC ${fmt(an.bmi, 1)}). Brazo = hombro → punta del dedo medio.`
      : 'Se calcularán automáticamente al indicar sexo, altura y peso.';
  }
  function onField(i, e, commit) {
    const k = e.target.dataset && e.target.dataset.k; if (!k) return;
    const fd = FIELDS.find((x) => x.k === k); if (!fd || fd.type === 'calc') return;
    const d = fighters[i];
    const v = e.target.value;
    if (fd.type === 'text' || fd.type === 'select') d[k] = v;
    else if (fd.type === 'range') { d[k] = parseInt(v, 10); d._r[k] = true; $(`#f${i}-${k}-o`).textContent = fd.text(d[k]); }
    else d[k] = v === '' ? '' : v.replace(',', '.');
    if (commit) {
      if (fd.type === 'number' && d[k] !== '') {
        let n = parseFloat(d[k]);
        if (isFinite(n)) { n = clamp(n, SIM.LIMITS[k][0], SIM.LIMITS[k][1]); d[k] = n; e.target.value = n; }
      }
      if (k === 'name') d.name = String(d.name).trim().slice(0, 200);
    }
    // Si la esquina no está vinculada pero el nombre coincide con un perfil guardado, se vincula (evita duplicados)
    if (k === 'name' && !links[i]) {
      const nm = String(d.name).trim().toLowerCase();
      const same = nm && CAR.list().find((c) => c.data.name.trim().toLowerCase() === nm);
      if (same) links[i] = same.id;
    }
    if (links[i]) syncLinkedProfile(i);
    fillDerivedOnly(i);
    linkBadge(i);
    changed();
  }
  function fillDerivedOnly(i) {
    const f = fighters[i]; applyDerived(f);
    SIM.DERIVED.forEach((k) => { const el = $(`#f${i}-${k}`); if (el) el.textContent = isEmptyVal(f[k]) ? '—' : fmt(f[k], 1); });
    calcNote(i);
  }
  // Actualiza el perfil vinculado con los datos de la esquina (solo si la ficha está completa)
  function syncLinkedProfile(i) {
    const c = links[i] && CAR.get(links[i]); if (!c) return;
    if (missingFields(fighters[i]).length) return;
    c.data = draftToData(fighters[i]);
    CAR.touch();
  }
  function changed() { save(); renderCompare(); }
  function flashMsg(t, err) {
    const m = $('#start-msg'); m.textContent = t; m.classList.remove('hidden');
    m.style.background = err ? '' : '#123a22'; m.style.borderColor = err ? '' : '#2e7d4f'; m.style.color = err ? '' : '#9dffc4';
    clearTimeout(flashMsg.t); flashMsg.t = setTimeout(() => m.classList.add('hidden'), 6000);
  }

  /* ---------- Comparativa ---------- */
  function renderCompare() {
    const miss = [0, 1].map((i) => missingFields(fighters[i]));
    if (miss[0].length || miss[1].length) {
      $('#compare').innerHTML = `<p class="muted" style="margin:0">La comparativa aparecerá cuando completes las dos fichas: ${[0, 1].filter((i) => miss[i].length).map((i) => `${cornerName(i)} (falta ${miss[i].join(', ')})`).join('; ')}.</p>`;
      return;
    }
    const [f0, f1] = fighters.map(draftToData);
    const A = SIM.newState(f0), B = SIM.newState(f1);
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
    const ab = SIM.nominalSlap(f0, f1), ba = SIM.nominalSlap(f1, f0);
    const nom = (S, R, x) => `<div class="nom"><b>${esc(S.name)} → ${esc(R.name)}</b><br>${fmt(x.force)} N · ${fmt(x.aLin)} g · ${fmt(x.alpha)} rad/s²<br>Riesgo de conmoción por golpe medio: <b>${fmt(x.concRisk)} %</b></div>`;
    h += `<div class="nominal">${nom(fighters[0], fighters[1], ab)}${nom(fighters[1], fighters[0], ba)}</div>`;
    $('#compare').innerHTML = h;
  }

  /* ---------- Escenario SVG ---------- */
  const XS = [225, 375], GY = 270, VB = { x: 100, w: 400, h: 300 };
  const COL = [{ trunk: '#d11a2a' }, { trunk: '#2a6fe0' }];
  function fighterSVG(f, i) {
    const h = f.height, sy = 0.82 * h, hipY = -0.5 * h, neckY = -(h - 28);
    const bmi = f.weight / Math.pow(h / 100, 2), ww = clamp(1 + (bmi - 23) * 0.03, 0.85, 1.35);
    const tw = 34 * ww, skin = FACES.SKINS[f.skin][1], hair = ['#2b1d14', '#5a3a22', '#c99a4b', '#1a1a1a'][(f.name.length * 3 + f.height) % 4];
    const female = f.sex === 'F', tr = COL[i].trunk, lw = 12 * Math.min(ww, 1.15);
    return `<g class="fgt" id="fg${i}" transform="translate(${XS[i]} ${GY}) scale(${i ? -1 : 1} 1)">
      <ellipse cx="0" cy="2" rx="${tw * 0.9}" ry="5" fill="#000" opacity=".35"/>
      <g class="body" id="body${i}">
        <line x1="-6" y1="${hipY}" x2="-9" y2="-6" stroke="${skin}" stroke-width="${lw}" stroke-linecap="round"/>
        <line x1="6" y1="${hipY}" x2="11" y2="-6" stroke="${skin}" stroke-width="${lw}" stroke-linecap="round"/>
        <rect x="-15" y="-8" width="32" height="8" rx="4" fill="#111"/>
        <rect x="${-tw / 2}" y="${-sy - 4}" width="${tw}" height="${sy + hipY + 6}" rx="${tw * 0.35}" fill="${skin}"/>
        <rect x="${-tw / 2 - 1}" y="${hipY - 2}" width="${tw + 2}" height="30" rx="8" fill="${tr}"/>
        <rect x="${-tw / 2 - 1}" y="${hipY + 6}" width="${tw + 2}" height="4" fill="#fff" opacity=".85"/>
        <g transform="translate(0 ${-sy})"><g class="arm" id="arm${i}">
          <line x1="0" y1="0" x2="${f.reach}" y2="0" stroke="${skin}" stroke-width="${9 * Math.min(ww, 1.15) + 1}" stroke-linecap="round"/>
          <ellipse cx="${f.reach + 5}" cy="0" rx="${f.handLen * 0.42}" ry="${f.handLen * 0.27}" fill="${skin}" stroke="#00000033"/>
        </g></g>
        <rect x="-4" y="${neckY - 2}" width="9" height="${-neckY - sy + 2}" fill="${skin}"/>
        <g class="headg" id="head${i}" style="transform-origin:0px ${neckY}px">
          <g transform="translate(0 ${neckY})">
            ${female ? `<path d="M-9 -26 C-30 -22 -26 6 -16 10 C-14 -2 -12 -12 -9 -20Z" fill="${hair}"/>` : ''}
            <circle cx="0" cy="-15" r="13" fill="${skin}"/>
            <path d="M-13 -17 C-14 -33 12 -34 13 -19 C6 -24 -4 -26 -13 -17Z" fill="${hair}"/>
            <circle cx="-4" cy="-14" r="2.6" fill="${skin}" stroke="#00000044"/>
            <circle cx="6.5" cy="-11" r="6.5" fill="#d33" opacity="0" id="swell${i}"/>
            <circle cx="6.5" cy="-11" r="6" fill="#6b2a7a" opacity="0" id="bruise${i}"/>
            <g id="eyes${i}"><circle cx="6" cy="-18" r="1.8" fill="#111"/></g>
            <g id="eyesx${i}" class="hide" stroke="#111" stroke-width="1.6"><path d="M3.5 -20.5l5 5M8.5 -20.5l-5 5"/></g>
            <path d="M5 -7 q4 3 8 0" stroke="#7a2a2a" stroke-width="1.6" fill="none" stroke-linecap="round"/>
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
      <g id="mat-wet">
        <ellipse id="mat-sw-l" cx="215" cy="${GY + 14}" rx="56" ry="9" fill="#58b4ff" opacity="0"/>
        <ellipse id="mat-sw-r" cx="385" cy="${GY + 14}" rx="56" ry="9" fill="#58b4ff" opacity="0"/>
        <ellipse id="mat-bl-l" cx="225" cy="${GY + 17}" rx="34" ry="6" fill="#c1121f" opacity="0"/>
        <ellipse id="mat-bl-r" cx="375" cy="${GY + 17}" rx="34" ry="6" fill="#c1121f" opacity="0"/>
      </g>
      <text x="300" y="150" text-anchor="middle" font-size="26" font-weight="900" fill="#fff" opacity=".05" letter-spacing="6">POWER SLAP SIM</text>
      ${fighterSVG(fa, 0)}${fighterSVG(fb, 1)}
      <path id="slap-trail" class="slap-trail hide" d="" fill="none" stroke-linecap="round"/><circle id="shockwave" class="shockwave hide" cx="0" cy="0" r="8" fill="none"/><g id="flash" class="flash"><polygon points="0,-22 6,-8 22,-10 10,0 20,12 4,8 0,22 -5,8 -22,12 -10,0 -20,-10 -5,-8" fill="#fff6b0" stroke="#ff9a1f" stroke-width="2"/></g>
      <g id="coin" class="hide"><circle cx="300" cy="120" r="16" fill="#ffd166" stroke="#b8860b" stroke-width="3"/><text id="coin-t" x="300" y="126" text-anchor="middle" font-size="16" font-weight="900" fill="#7a5a00">C</text></g>`;
    $('#banner').classList.add('hidden'); $('#pops').innerHTML = ''; hideTimer(); hideDoc();
  }
  function updateMatVisual(mat) {
    if (!mat) return;
    const sl = g('mat-sw-l'), sr = g('mat-sw-r'), bl = g('mat-bl-l'), br = g('mat-bl-r');
    if (sl) sl.setAttribute('opacity', clamp((mat.L || 0) / 140, 0, 0.58).toFixed(2));
    if (sr) sr.setAttribute('opacity', clamp((mat.R || 0) / 140, 0, 0.58).toFixed(2));
    if (bl) bl.setAttribute('opacity', clamp((mat.bloodL || 0) / 110, 0, 0.72).toFixed(2));
    if (br) br.setAttribute('opacity', clamp((mat.bloodR || 0) / 110, 0, 0.72).toFixed(2));
  }
  function resetFighterVisual(i, keepDown) {
    const body = g('body' + i), arm = g('arm' + i), head = g('head' + i); if (!body) return;
    arm.classList.remove('wind', 'swing', 'measure'); arm.style.transform = '';
    head.classList.add('back'); head.style.transform = '';
    g('fg' + i).classList.remove('stagger'); g('dizzy' + i).classList.add('hide');
    if (!keepDown) { body.style.transition = ''; body.style.transform = ''; g('eyes' + i).classList.remove('hide'); g('eyesx' + i).classList.add('hide'); }
  }
  function slapGeo(si, ri) {
    const S = sim.fighters[si], R = sim.fighters[ri];
    const dirR = ri ? -1 : 1;
    const faceX = XS[ri] + dirR * 11, shoulderY = -0.82 * S.height, headC = -(R.height - 13) + 5;
    const ds = Math.abs(faceX - XS[si]), dy = headC - shoulderY;
    const lunge = clamp(ds - Math.sqrt(Math.max(S.reach * S.reach - dy * dy, 1)), -25, 90);
    return { lunge, ang: Math.atan2(dy, Math.max(ds - lunge, 1)) * 180 / Math.PI, hx: XS[ri] + dirR * 12, hy: GY + headC };
  }

  /* ---------- Reloj en tiempo real ---------- */
  // Espera «sec» segundos de juego. A 1× es tiempo real; respeta pausa, velocidad y «Ir al final».
  function gameWait(sec, onTick) {
    return new Promise((res) => {
      if (skipping || sec <= 0) { if (onTick) onTick(Math.max(sec, 0)); return res(); }
      let el = 0, last = performance.now(); const my = runId;
      const tick = () => {
        if (my !== runId) return res();
        if (skipping) { if (onTick) onTick(sec); return res(); }
        const now = performance.now(); if (!paused) el += (now - last) / 1000 * speed; last = now;
        if (el >= sec) { if (onTick) onTick(sec); return res(); }
        if (onTick) onTick(el);
        setTimeout(tick, 50);
      };
      tick();
    });
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const mmss = (s) => { s = Math.max(0, Math.ceil(s - 1e-6)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  let timerWin = 30;
  function showTimer(kind, label, win) { timerWin = win || (kind === 'rec' ? 60 : 30); const t = $('#timer'); t.className = 'timer ' + kind; $('#t-lbl').textContent = label; setTimer(timerWin); }
  function setTimer(rem) { $('#t-num').textContent = mmss(rem); $('#t-bar').style.width = clamp(rem / timerWin * 100, 0, 100) + '%'; $('#timer').classList.toggle('warn', rem <= 8 && !$('#timer').classList.contains('done') && $('#timer').classList.contains('rec')); }
  function doneTimer(txt) { const t = $('#timer'); t.classList.add('done'); t.classList.remove('warn'); $('#t-num').textContent = txt; }
  function hideTimer() { $('#timer').className = 'timer hidden'; }
  function showDoc(R, check) { const d = $('#doc'); d.classList.remove('hidden'); const lbl0 = (check && check.items && check.items[0] && check.items[0].label) ? check.items[0].label : 'Seguimiento ocular'; const lbl2 = (check && check.items && check.items[2] && check.items[2].label) ? check.items[2].label : 'Preguntas de orientación'; d.innerHTML = `<div class="doc-h">🩺 Médico de ring · evaluando a ${esc(R.name)}</div><ul id="doc-ul"><li class="pend">⏳ ${esc(lbl0)}…</li><li class="pend">⏳ Equilibrio…</li><li class="pend">⏳ ${esc(lbl2)}…</li></ul><div id="doc-v"></div>`;
    if (!skipping && window.innerWidth < 1100) { const rc = d.getBoundingClientRect(); if (rc.bottom > window.innerHeight - 70) window.scrollBy({ top: Math.min(rc.bottom - window.innerHeight + 140, rc.top - 60), behavior: 'smooth' }); } }
  function docItem(k, it) { const li = $$('#doc-ul li')[k]; if (li) { li.className = it.ok ? 'ok' : 'bad'; li.innerHTML = `<b>${it.ok ? '✓' : '✗'} ${it.label}:</b> ${esc(it.txt)}`; } }
  function docVerdict(check) {
    const v = $('#doc-v'); if (!v) return;
    v.className = 'verdict ' + (check.stop ? 'stop' : 'go');
    v.innerHTML = (check.extra ? `<div style="font-weight:600;margin-bottom:4px">${esc(check.extra)}</div>` : '') + (check.stop ? `⛔ El médico detiene el combate (${check.fails}/3 pruebas fallidas)` : `✅ Puede continuar (${3 - check.fails}/3 pruebas superadas)`);
  }
  function hideDoc() { $('#doc').classList.add('hidden'); $('#doc').innerHTML = ''; }

  function renderTelemetry(uptoN, pendingN) {
    const host = $('#telemetry-svg'); if (!host || !VIS || !VIS.telemetrySVG) return;
    if (!sim) { host.innerHTML = ''; return; }
    host.innerHTML = VIS.telemetrySVG(sim, uptoN == null ? teleN : uptoN, sim.fighters.map((f) => f.name), pendingN);
  }
  let teleN = 0;
  /* ---------- HUD y marcador ---------- */
  function renderHuds() {
    $('#huds').innerHTML = sim.fighters.map((f, i) => `<div class="hud ${i ? 'b' : 'a'}" id="hud${i}">
      <div class="nm">${esc(f.name)}</div><div class="sub">${f.sex} · ${f.age} años · ${fmt(f.height)} cm · ${fmt(f.weight, f.weight % 1 ? 1 : 0)} kg</div>
      <div class="hud-meta-v58" id="hmeta${i}">${(() => { const t0 = sim.events[0] || {}; const wc = t0.weightCut && t0.weightCut[i]; const ccl = t0.careerConcLoad ? t0.careerConcLoad[i] : 0; const kf = t0.koFear ? t0.koFear[i] : 0; const ws = t0.weakSide && t0.weakSide[i]; const sc = t0.scat && t0.scat[i]; const mg = f.mouthguard === 'custom' ? 'A medida' : 'Estándar'; return `${wc ? `<span>💧 Hidr. <b>${wc.hydration} %</b> (${esc(wc.label)})</span>` : ''}<span>🦷 ${mg}</span>${ccl > 0 ? `<span>🧠 Carga <b>${ccl} %</b></span>` : ''}${kf > 0 ? `<span class="kofear-tag">😨 Secuela KO <b>${kf} %</b></span>` : ''}${ws ? `<span class="weakside-tag">🎯 Lado débil <b>${ws.side === 'L' ? 'Izq.' : 'Der.'}</b></span>` : ''}${sc ? `<span class="scat-tag ${sc.borderline ? 'is-warn' : ''}">🧠 SCAT <b>${sc.score}/${sc.base}</b>${sc.borderline ? ' ⚠ justo' : ''}</span>` : ''}`; })()}</div>
      <div class="blabel"><span>Vitalidad</span><b id="vit${i}">100 %</b></div><div class="bar"><i id="vitb${i}" style="background:#2ecc71"></i></div>
      <div class="blabel"><span>Riesgo de conmoción acumulado</span><b id="bur${i}">0 %</b></div><div class="bar"><i id="burb${i}" style="width:0;background:#f1c40f"></i></div>
      <div class="hand-ind" id="hand${i}"><span id="handl${i}">✋ Mano ${f.dom === 'I' ? 'I' : 'D'}</span><span class="hand-bar"><i id="handb${i}"></i></span><b id="handt${i}">0 %</b></div>
      <div class="chin-ind" id="chin${i}"><span>🦴 Mandíbula</span><span class="chin-bar"><i id="chinb${i}"></i></span><b id="chint${i}">100 %</b></div>
      <div class="neck-ind" id="neck${i}"><span>🔩 Cuello</span><span class="neck-bar"><i id="neckb${i}"></i></span><b id="neckt${i}">100 %</b></div>
      <div class="shoulder-ind" id="shoulder${i}"><span>💪 Hombro</span><span class="shoulder-bar"><i id="shoulderb${i}" style="width:100%"></i></span><b id="shouldert${i}">100 %</b></div>
      <div class="bite-ind" id="bite${i}"><span>🦷 Mordida</span><span class="bite-bar"><i id="biteb${i}" style="width:90%"></i></span><b id="bitet${i}">Firme</b></div>
      <div class="mat-ind" id="mat${i}"><span>💧 Lona</span><span class="mat-bar"><i id="matb${i}" style="width:0%"></i></span><b id="matt${i}">0 % · seca</b></div>
      <div class="hud-badges" id="badges${i}"></div>
      <div class="blabel"><span id="inf${i}">Golpes recibidos: 0</span><span>${sim.init && sim.init[i] && sim.init[i].damage ? 'daño previo ' + fmt(sim.init[i].damage) + ' %' : ''}</span></div></div>`).join('');
  }
  const colFor = (p) => (p < 20 ? '#2ecc71' : p < 45 ? '#f1c40f' : p < 70 ? '#ff8a1f' : '#ff3b4a');
  function updateHandHud(wear, state) {
    if (!wear) return;
    [0, 1].forEach((i) => {
      const w = clamp(wear[i] || 0, 0, 100), b = g('handb' + i), t = g('handt' + i), l = g('handl' + i);
      const weak = state && state.weakHand && state.weakHand[i];
      const ah = (state && state.activeHand && state.activeHand[i]) || (sim && sim.fighters[i] ? sim.fighters[i].dom : 'D');
      if (l) l.textContent = weak ? `✋ Mano ${ah} (forzada)` : `✋ Mano ${ah}`;
      if (b) { b.style.width = w + '%'; b.style.background = weak || w >= 75 ? '#ff3b4a' : w >= 55 ? '#ff8a1f' : w >= 35 ? '#f1c40f' : '#2ecc71'; }
      if (t) t.textContent = weak ? `${fmt(w)} % · 🩹 débil` : fmt(w) + ' %' + (w >= 75 ? ' ⚠ grave' : w >= 55 ? ' ⚠ moderado' : w >= 35 ? ' · cargada' : '');
    });
  }
  function updateHud(state, received, hudOpts) {
    const ho = hudOpts || {};
    [0, 1].forEach((i) => {
      const vit = clamp(100 - state.dmg[i], 0, 100), bur = clamp(state.burden[i], 0, 100);
      g('vit' + i).textContent = fmt(vit) + ' %'; g('vitb' + i).style.width = vit + '%'; g('vitb' + i).style.background = colFor(100 - vit);
      g('bur' + i).textContent = fmt(bur) + ' %'; g('burb' + i).style.width = bur + '%'; g('burb' + i).style.background = colFor(bur);
      const ci = state.chin ? clamp(state.chin[i], 0, 100) : 100;
      const cb = g('chinb' + i), ct = g('chint' + i);
      if (cb) { cb.style.width = ci + '%'; cb.style.background = ci < 40 ? '#ff3b4a' : ci < 65 ? '#f1c40f' : '#2ecc71'; }
      if (ct) ct.textContent = fmt(ci) + ' %' + (ci < 40 ? ' ⚠ frágil' : ci < 65 ? ' · tocada' : '');
      const ns = state.neck ? clamp(state.neck[i], 0, 100) : 100;
      const nb = g('neckb' + i), nt = g('neckt' + i);
      if (nb) { nb.style.width = ns + '%'; nb.style.background = ns < 40 ? '#ff3b4a' : ns < 65 ? '#f1c40f' : '#2ecc71'; }
      if (nt) nt.textContent = fmt(ns) + ' %' + (ns < 40 ? ' ⚠ al límite' : ns < 65 ? ' · fatigado' : '');
      const sh = state.shoulder ? clamp(state.shoulder[i], 0, 100) : 100;
      const sb = g('shoulderb' + i), st = g('shouldert' + i);
      if (sb) { sb.style.width = sh + '%'; sb.style.background = sh < 40 ? '#ff3b4a' : sh < 65 ? '#f1c40f' : '#2ecc71'; }
      if (st) st.textContent = fmt(sh) + ' %' + (sh < 40 ? ' ⚠ sobrecargado' : sh < 65 ? ' · fatigado' : '');
      const bt = state.bite ? clamp(state.bite[i], 0, 100) : 90;
      const bb = g('biteb' + i), btt = g('bitet' + i);
      if (bb) { bb.style.width = bt + '%'; bb.style.background = bt < 48 ? '#ff3b4a' : bt < 75 ? '#f1c40f' : '#2ecc71'; }
      if (btt) btt.textContent = `${fmt(bt)} % · ${bt >= 75 ? 'firme' : bt >= 48 ? 'debilitada' : '⚠ comprometida'}`;
      if (state.mat) {
        const mw = i === 0 ? (state.mat.L || 0) : (state.mat.R || 0);
        const mbl = i === 0 ? (state.mat.bloodL || 0) : (state.mat.bloodR || 0);
        const mb = g('matb' + i), mt = g('matt' + i);
        if (mb) { mb.style.width = clamp(mw, 0, 100) + '%'; mb.style.background = mbl >= 12 ? '#e63946' : mw >= 50 ? '#ff8a1f' : mw >= 24 ? '#58b4ff' : '#2ecc71'; }
        if (mt) mt.textContent = `${fmt(mw)} %${mbl >= 12 ? ' · 🩸 resbaladiza' : mw >= 45 ? ' · ⚠ muy mojada' : mw >= 22 ? ' · húmeda' : ' · seca'}`;
        if (i === 0) updateMatVisual(state.mat);
      }
      const bg = g('badges' + i);
      if (bg) {
        const pills = [];
        const hideGroggy = ho.hideGroggyFor === i;
        if (!hideGroggy && state.adrenaline && state.adrenaline[i]) pills.push('<span class="hbadge is-adr">⚡ ADRENALINA</span>');
        if (!hideGroggy && state.groggy && state.groggy[i]) pills.push('<span class="hbadge is-groggy">😵 Groggy (recup. al límite)</span>');
        if (state.weakHand && state.weakHand[i]) pills.push('<span class="hbadge is-weak">🩹 MANO DÉBIL</span>');
        const eyeM = state.eyeSw && state.eyeSw[i] ? Math.max(state.eyeSw[i].L || 0, state.eyeSw[i].R || 0) : 0;
        if (eyeM >= 55) pills.push(`<span class="hbadge is-eye">👁 Ojo ${eyeM >= 85 ? 'cerrado' : 'infl.'} ${eyeM} %</span>`);
        const cutO = state.cut && state.cut[i];
        if (cutO && cutO.sev >= 18) pills.push(`<span class="hbadge is-cut">🩸 Corte ${cutO.sev} % (${esc(cutO.zone || 'facial')})</span>`);
        if (state.mgDisplaced && state.mgDisplaced[i]) pills.push('<span class="hbadge is-mg">🦷 PROTECTOR DESPLAZADO</span>');
        bg.innerHTML = pills.join('');
      }
      if (received) g('inf' + i).textContent = 'Golpes recibidos: ' + received[i];
      const sw = g('swell' + i), br = g('bruise' + i);
      if (sw) { sw.setAttribute('opacity', clamp(state.dmg[i] / 60, 0, 0.55)); br.setAttribute('opacity', clamp((state.dmg[i] - 15) / 90, 0, 0.5)); }
    });
  }
  const roundsDone = [];
  function renderScorebar(extra) {
    const jTot = [[0, 0], [0, 0], [0, 0]];
    roundsDone.forEach((r) => r.cards.forEach((c, j) => { jTot[j][0] += c[0]; jTot[j][1] += c[1]; }));
    const rc = roundsDone.map((r) => `<span class="chip">R${r.round}: ${r.cards.map((c) => c.join('-')).join(' · ')}</span>`).join('');
    const jChips = roundsDone.length ? `<span class="chip chip-j"><b>J1</b> ${jTot[0][0]}-${jTot[0][1]} · <b>J2</b> ${jTot[1][0]}-${jTot[1][1]} · <b>J3</b> ${jTot[2][0]}-${jTot[2][1]}</span>` : '';
    const ctxl = fightCtx.mode === 'tourney' || fightCtx.mode === 'challenge' ? ` · 🏆 ${esc(fightCtx.label)}` : '';
    const h2hBadge = fightCtx.preH2H && fightCtx.preH2H.total >= 1 ? ` <span class="rev-pill">🔥 Revancha (${fightCtx.preH2H.myWins}-${fightCtx.preH2H.oppWins})</span>` : '';
    $('#scorebar').innerHTML = `<div><b>${extra || 'Sorteo'}</b>${h2hBadge} <span class="muted">· ${sim.rounds === 5 ? 'Título (5 rondas)' : '3 rondas'} · semilla ${esc(sim.seed)}${ctxl}</span></div>
      <div class="cards">${rc || '<span class="muted">Tarjetas oficiales de 3 jueces tras cada ronda</span>'}${jChips}</div>`;
  }
  function renderOdds(odds) {
    const el = $('#odds-bar'); if (!el || !sim) return;
    if (!odds) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const f = sim.fighters;
    el.innerHTML = `<div class="odds-side a"><span class="odds-nm">🔴 ${esc(f[0].name)}</span><span class="odds-stat"><b>${odds.win[0]} %</b> · cuota ${fmt(odds.odds[0], 2)} · KO ${odds.ko[0]} %</span></div>
      <div class="odds-mid"><div class="odds-track"><i class="oa" style="width:${odds.win[0]}%"></i><i class="ob" style="width:${odds.win[1]}%"></i></div><span class="muted">Probabilidad en vivo</span></div>
      <div class="odds-side b"><span class="odds-stat"><b>${odds.win[1]} %</b> · cuota ${fmt(odds.odds[1], 2)} · KO ${odds.ko[1]} %</span><span class="odds-nm">${esc(f[1].name)} 🔵</span></div>`;
  }
  function renderTacticBar(ev) {
    const el = $('#tactic-bar'); if (!el) return;
    if (!ev || !ev.tactic) { el.classList.add('hidden'); return; }
    const S = sim.fighters[ev.striker], t = ev.tactic, cr = ev.crowd;
    el.classList.remove('hidden');
    el.innerHTML = `<span class="tac-pill tac-${t.id}">${t.icon} <b>${esc(t.label)}</b> · ${esc(S.name)}: ${esc(t.reason)}</span>${ev.windup ? `<span class="windup-pill">✋ ${esc(ev.windup.label)}</span>` : ''}${ev.range && ev.range.id !== 'clean' ? `<span class="range-pill">📏 ${esc(ev.range.label)}</span>` : ''}${ev.traj ? `<span class="traj-pill">Trayectoria ${ev.traj.icon} ${esc(ev.traj.label)}</span>` : ''}${ev.armStyle ? `<span class="arm-pill">${ev.armStyle.icon} ${esc(ev.armStyle.label)}</span>` : ''}${ev.contact ? `<span class="contact-pill contact-${ev.contact.id}">${ev.contact.icon} ${esc(ev.contact.label)}</span>` : ''}${ev.eyePoke ? `<span class="eyepoke-pill">👁️ Dedo en el ojo</span>` : ''}${ev.weakSideInfo ? `<span class="weakside-pill ${ev.weakSideInfo.hitOnWeak ? 'is-hit' : ''}">🎯 ${ev.weakSideInfo.hitOnWeak ? `Al lado débil (${ev.weakSideInfo.status === 'protegido' ? 'protegido' : 'expuesto'})` : `Al lado sano (${ev.weakSideInfo.status === 'contraparte_expuesta' ? 'contraparte expuesta' : 'sin protección extra'})`}</span>` : ''}${ev.matSlip && ev.matSlip.slipped ? `<span class="mat-pill">💧 Resbalón en lona (−${ev.matSlip.speedLossPct} % pot.)</span>` : ''}${ev.patternRead && ev.patternRead.read ? `<span class="read-pill">${ev.patternRead.broken ? '👁️ LECTURA ROTA (varió)' : '👁️ PATRÓN LEÍDO'}</span>` : ''}${ev.strikerAdrenaline ? `<span class="adr-pill">⚡ ADRENALINA (+${ev.strikerAdrenaline.boostPct} % pot.)</span>` : ''}${ev.strikerGroggy ? `<span class="groggy-pill">😵 Groggy (−${ev.strikerGroggy.penPct} % pot.)</span>` : ''}${ev.weakHand ? `<span class="weak-pill">🩹 MANO DÉBIL (${ev.strikerHand} · −22 % pot.)</span>` : ''}${ev.aim ? `<span class="aim-pill">${ev.aim.icon} ${esc(ev.aim.label)}</span>` : ''}${ev.stance ? `<span class="stance-pill">${ev.stance.icon} ${esc(sim.fighters[ev.receiver].name)}: ${esc(ev.stance.label)}</span>` : ''}${cr ? `<span class="crowd-pill">${cr.icon} ${esc(cr.label)}</span>` : ''}`;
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
    return li;
  }

  /* ---------- Informe médico ---------- */
  const lvl = (v, th) => (v >= th[2] ? 3 : v >= th[1] ? 2 : v >= th[0] ? 1 : 0);
  function timeTxt(days) {
    const hrs = days * 24;
    if (hrs < 1) return '< 1 hora';
    if (days < 1) return '≈ ' + fmt(hrs) + ' h';
    return '≈ ' + fmt(days) + (Math.round(days) === 1 ? ' día' : ' días');
  }
  function showReport(ev, opts) {
    const o = opts || { checkRevealed: 3, checkDone: true, recovDone: true };
    const ckRev = o.checkRevealed == null ? 3 : o.checkRevealed;
    const ckDone = o.checkDone !== false;
    const recDone = o.recovDone !== false;
    const kdDone = o.kdDone !== false, revDone = o.reviewDone !== false;
    const r = ev.report, S = sim.fighters[ev.striker], R = sim.fighters[ev.receiver], s = r.symptoms;
    const sym = (on, txt, mid) => `<span class="sym ${on ? 'on' : ''} ${on && mid ? 'mid' : ''}">${on ? '⚠ ' : '✓ '}${txt}</span>`;
    const ck = ev.check;
    $('#report').innerHTML = `<h2>🩺 Informe médico <span>· cachetada ${ev.n}/${ev.totalSlaps}</span></h2>
      <div class="rhead"><div class="t">Receptor: ${esc(R.name)}</div><div class="s">Golpeó ${esc(S.name)} · ronda ${ev.round} · ${ev.loc} (${ev.side}) · ${ev.windup ? `✋ ${esc(ev.windup.label)} · ` : ''}prep. ${ev.setup} s${ev.tactic ? ` · <span class="tac-inline tac-${ev.tactic.id}">${ev.tactic.icon} ${esc(ev.tactic.label)}</span>` : ''}${ev.strikerAdrenaline ? ` · <span class="adr-pill">⚡ ADRENALINA (+${ev.strikerAdrenaline.boostPct} %)</span>` : ''}</div>
        ${ev.aim || ev.stance || (ev.range && ev.range.id !== 'clean') ? `<div class="s aim-line">${ev.aim ? `<span class="aim-pill">${ev.aim.icon} Puntería: <b>${esc(ev.aim.label)}</b> (${esc(ev.aim.desc)})</span>` : ''}${ev.range && ev.range.id !== 'clean' ? `<span class="range-pill">📏 ${esc(ev.range.label)}</span>` : ''}${ev.traj ? `<span class="traj-pill">Trayectoria ${ev.traj.icon} <b>${esc(ev.traj.label)}</b> (${esc(ev.traj.desc)})</span>` : ''}${ev.armStyle ? `<span class="arm-pill">${ev.armStyle.icon} Mecánica: <b>${esc(ev.armStyle.label)}</b> (${esc(ev.armStyle.desc)})</span>` : ''}${ev.contact ? `<span class="contact-pill contact-${ev.contact.id}">${ev.contact.icon} Superficie: <b>${esc(ev.contact.label)}</b> (${esc(ev.contact.desc)})</span>` : ''}${ev.eyePoke ? `<span class="eyepoke-pill">👁️ Falta ocular: dedo en el ojo</span>` : ''}${ev.weakSideInfo ? `<span class="weakside-pill ${ev.weakSideInfo.hitOnWeak ? 'is-hit' : ''}">🎯 Lado débil (${esc(ev.weakSideInfo.weakLabel)}): <b>${ev.weakSideInfo.hitOnWeak ? (ev.weakSideInfo.status === 'protegido' ? 'impacto en lado débil protegido' : 'impacto directo en lado débil') : (ev.weakSideInfo.status === 'contraparte_expuesta' ? 'impacto en lado sano dejado expuesto' : 'impacto en lado sano')}</b></span>` : ''}${ev.matSlip && ev.matSlip.slipped ? `<span class="mat-pill">💧 Lona resbaladiza (${ev.matSlip.wet} %${ev.matSlip.hadBlood ? ', sangre/sudor' : ''}): perdió apoyo (−${ev.matSlip.speedLossPct} % pot., +riesgo Stepping)</span>` : ''}${ev.patternRead && ev.patternRead.read ? `<span class="read-pill">${ev.patternRead.broken ? '👁️ Lectura rota: el golpeador varió su patrón' : `👁️ PATRÓN LEÍDO: ${esc(R.name)} anticipó el golpe y mejoró su preparación (−flinching)`}</span>` : ''}${ev.stance ? `<span class="stance-pill">${ev.stance.icon} Postura de ${esc(R.name)}: <b>${esc(ev.stance.label)}</b> (${esc(ev.stance.desc)})</span>` : ''}</div>` : ''}</div>
      ${VIS ? `<div class="sec"><h3>🎯 Mapa de impacto</h3>${VIS.impactMapSVG(VIS.zonesFromSlap(ev), { compact: true, title: 'Mapa de impacto de la cachetada' })}</div>` : ''}
      <div class="sec" style="margin-top:4px"><div class="blabel"><span>Riesgo de conmoción</span><b class="lv${lvl(r.concRisk, [20, 45, 70])}">${fmt(r.concRisk)} %</b></div>
        <div class="gauge"><i style="left:calc(${clamp(r.concRisk, 0, 100)}% - 2px)"></i></div></div>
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
      ${ck ? `<div class="sec" id="rep-doc-sec"><h3>Evaluación del médico de ring ${!ckDone ? '<span class="doc-wait">⏳ En curso…</span>' : ''}</h3><div class="kv">${ck.items.map((it, idx) => idx < ckRev ? `<div>${it.label}</div><div class="lv${it.ok ? 0 : 3}">${it.ok ? 'Superada' : 'Fallida'}</div>` : `<div>${it.label}</div><div class="doc-pend">⏳ Evaluando…</div>`).join('')}<div>Decisión</div>${ckDone ? `<div class="lv${ck.stop ? 3 : 0}">${ck.stop ? 'Detiene el combate (TKO)' : 'Puede continuar'}</div>` : '<div class="doc-pend">⏳ Pendiente…</div>'}</div></div>` : ''}
      ${ev.faceAfter && ev.faceAfter[ev.receiver] ? `<div class="sec live-inj-sec"><h3>🩹 Lesiones faciales en directo</h3><div class="live-inj-row"><div class="live-face">${FACES.faceSVG(ev.faceAfter[ev.receiver], { size: 88, bg: '#141926', alt: R.name })}</div><div class="live-inj-tags">${(r.facialTags && r.facialTags.length) ? r.facialTags.map((t) => `<span class="inj-pill">🩹 ${esc(t)}</span>`).join('') : '<span class="muted">Sin lesiones faciales específicas todavía</span>'}</div></div></div>` : ''}
      <div class="sec"><h3>Tejidos blandos y oído</h3><div class="kv">
        <div>Hematoma (${ev.side})</div><div class="lv${r.bruise}">${r.bruiseTxt}</div>
        <div>Inflamación (${ev.side})</div><div class="lv${r.swell}">${r.swellTxt}</div>
        <div>🩸 Corte / laceración</div><div class="lv${r.cutSev >= 72 ? 3 : r.cutSev >= 38 ? 2 : r.cutSev >= 18 ? 1 : 0}">${r.cutSev >= 18 ? `${r.cutSev} % en ${esc(r.cutZone || 'mejilla')} (${esc(r.cutSide || ev.side)})${r.cutStitches ? ` · ≈${r.cutStitches} puntos` : ''}` : r.lacTxt}</div>
        <div>Oído · riesgo de perforación</div><div class="lv${r.eardrum ? 3 : 0}">${fmt(r.earRisk, 1)} % ${r.eardrum ? '· ⚠ sospecha de perforación timpánica' : '· sin lesión'}</div>
        <div>Zumbido (acúfenos)</div><div class="lv${r.tinnitus ? 1 : 0}">${r.tinnitus ? 'Transitorio' : 'No'}</div>
        <div>👂 Equilibrio vestibular</div><div class="lv${r.vestibularHit ? 3 : 0}">${r.vestibularHit ? '⚠ Vértigo vestibular agudo (impacto en oído)' : 'Estable'}</div></div></div>
      <div class="sec"><h3>Mandíbula / ATM y dientes</h3><div class="kv">
        <div>Riesgo de lesión de ATM</div><div class="lv${lvl(r.tmjRisk, [20, 45, 70])}">${fmt(r.tmjRisk)} %</div>
        <div>🦴 Integridad de mandíbula</div><div class="lv${r.chinIntegrity < 40 ? 3 : r.chinIntegrity < 65 ? 2 : 0}">${r.chinBefore != null ? r.chinBefore + ' % → ' : ''}${r.chinIntegrity != null ? r.chinIntegrity + ' %' : '100 %'}${r.chinIntegrity < 40 ? ' · ⚠ umbral KO reducido' : r.chinIntegrity < 65 ? ' · debilitada' : ''}</div>
        <div>👁 Inflamación ocular</div><div class="lv${Math.max(r.eyeSwellingL || 0, r.eyeSwellingR || 0) >= 85 ? 3 : Math.max(r.eyeSwellingL || 0, r.eyeSwellingR || 0) >= 55 ? 2 : 0}">Izq. ${r.eyeSwellingL || 0} % · Der. ${r.eyeSwellingR || 0} %${Math.max(r.eyeSwellingL || 0, r.eyeSwellingR || 0) >= 85 ? ' · ⚠ ojo cerrado' : Math.max(r.eyeSwellingL || 0, r.eyeSwellingR || 0) >= 55 ? ' · visión reducida' : ''}</div>
        <div>Mandíbula / ATM</div><div class="lv${r.tmj}">${['Sin afectación', 'Sobrecarga leve', 'Subluxación / dolor', 'Sospecha de fractura (' + fmt(r.fractRisk, 1) + ' %)'][r.tmj]}</div>
        <div>🦴 Fractura facial</div><div class="lv${r.fractureType ? (r.fractureType === 'dental' ? 2 : 3) : 0}">${r.fractureType ? `⚠ ${esc(r.fractureLabel)} (lado ${esc(ev.side)} · ${r.fractureObj && r.fractureObj.days ? r.fractureObj.days + ' d baja' : ''})` : 'Sin fractura detectada'}</div>
        ${ev.contact ? `<div>✋ Superficie de contacto</div><div class="lv${ev.eyePoke ? 3 : ev.contact.id === 'cupped' ? 2 : ev.contact.id === 'fingers' ? 1 : 0}">${ev.contact.icon} ${esc(ev.contact.label)} (transmisión ${Math.round(ev.contact.transF * 100)} %)${ev.eyePoke ? ' · ⚠ falta: dedo en el ojo' : ''}</div>` : ''}
        ${(r.secondImpact && ckDone) ? `<div>🚨 Alerta neurológica</div><div class="lv3">SÍNDROME DE SEGUNDO IMPACTO (encéfalo sin recuperar · emergencia médica)</div>` : ''}
        <div>Riesgo dental</div><div class="lv${lvl(r.dentalRisk, [15, 35, 60])}">${fmt(r.dentalRisk)} %</div>
        <div>Dientes</div><div class="lv${r.dental ? 2 : 0}">${['Sin daño', 'Posible astillado', 'Posible luxación / pérdida'][r.dental]}</div>
        <div>🦷 Protector bucal</div><div class="lv${r.mgDisplaced ? 2 : 0}">${r.mouthguard === 'custom' ? 'A medida' : 'Estándar'}${r.mgDisplaced ? (r.mgPauseSec ? ` · ⚠ DESPLAZADO (árbitro recoloca: +${r.mgPauseSec} s)` : ' · ⚠ PROTECTOR DESPLAZADO (peor absorción)') : ' · firme'}</div>
        ${ev.bite ? `<div>🦷 Mordida firme</div><div class="lv${ev.bite.pct < 48 ? 3 : ev.bite.pct < 75 ? 2 : 0}">${ev.bite.pct} % (${esc(ev.bite.label)} · transmisión ${ev.bite.transPct > 0 ? '+' : ''}${ev.bite.transPct} %${ev.bite.displaced ? ' · sin apoyo del protector' : ''})</div>` : ''}</div></div>
      <div class="sec"><h3>Columna cervical</h3><div class="kv"><div>🔩 Estabilidad de cuello</div><div class="lv${(r.neckStability != null ? r.neckStability : 100) < 40 ? 3 : (r.neckStability != null ? r.neckStability : 100) < 65 ? 2 : 0}">${r.neckBefore != null ? r.neckBefore + ' % → ' : ''}${r.neckStability != null ? r.neckStability + ' %' : '100 %'}${(r.neckStability != null ? r.neckStability : 100) < 40 ? ' · ⚠ cuello fatigado (+rad/s²)' : (r.neckStability != null ? r.neckStability : 100) < 65 ? ' · debilitado' : ''}</div><div>Estrés cervical</div><div class="lv${r.cerv}">${r.cervTxt}</div></div></div>
      <div class="sec"><h3>Daño acumulado y recuperación</h3>
        <div class="blabel"><span>Daño de este golpe: +${fmt(r.dmgInc, 1)}</span><b>${fmt(r.dmg)} / 100</b></div>
        <div class="mini"><i style="width:${clamp(r.dmg, 0, 100)}%;background:${colFor(r.dmg)}"></i></div>
        <div class="kv"><div>Recuperación en el ring</div>${!recDone && !s.loc ? '<div class="doc-pend">⏳ En curso (ventana de 60 s)…</div>' : `<div class="lv${r.ringRec > 60 ? 3 : r.ringRec > 42 ? 2 : r.ringRec > 18 ? 1 : 0}">${s.loc ? 'No se recupera (inconsciente)' : r.ringRec > 60 ? 'No se recupera en 60 s' : '≈ ' + r.ringRec + ' s de los 60 s' + (r.ringRec > 42 ? ' · 😵 al límite (Groggy en su turno)' : '')}</div>`}${recDone && ev.receiverGroggy ? `<div>Estado para su turno</div><div class="lv2">😵 Groggy (−${ev.receiverGroggy.penPct} % pot. · ${esc(ev.receiverGroggy.reason)})</div>` : ''}${recDone && ev.receiverAdrenaline ? `<div>Descarga de adrenalina</div><div class="lv1">⚡ ADRENALINA (+${ev.receiverAdrenaline.boostPct} % pot. próximo golpe · ${esc(ev.receiverAdrenaline.reason)})</div>` : ''}
        <div>Resolución clínica estimada</div><div>${timeTxt(r.clinDays)}</div></div></div>
      ${ev.review ? `<div class="sec" id="rep-review-sec"><h3>📺 Revisión arbitral</h3>${revDone ? `<p class="rev-verdict rev-${ev.review.verdict}" style="margin:6px 0 0"><b>${esc(ev.review.text)}</b><br><span class="muted">Posible ${esc(ev.review.suspected)}</span></p>` : `<p class="doc-pend" style="margin:6px 0 0">📺 Revisión arbitral en curso · analizando ${esc(ev.review.suspected)}…</p>`}</div>` : ''}
      ${ev.knockdown ? `<div class="sec" id="rep-kd-sec"><h3>🥊 Knockdown · cuenta de protección</h3>${kdDone ? `<p style="margin:6px 0 0"><b>${ev.knockdown.koByCount ? '⛔ No se levanta al llegar a 10: KO (cuenta de 10)' : `✅ Se levanta en el ${ev.knockdown.countTo}: sigue el combate (ronda 10-8 para el golpeador) y chequeo médico obligatorio`}</b></p>` : '<p class="doc-pend" style="margin:6px 0 0">⏳ Cuenta de protección en curso… el resultado se conocerá al terminar la cuenta.</p>'}</div>` : ''}
      ${ev.hand ? `<div class="sec" id="rep-hand-sec"><h3>✋ Mano y brazo del golpeador (${esc(S.name)})</h3><div class="kv"><div>Desgaste de mano/muñeca</div><div class="lv${ev.hand.after >= 75 ? 3 : ev.hand.after >= 55 ? 2 : ev.hand.after >= 35 ? 1 : 0}">${fmt(ev.hand.before)} % → ${fmt(ev.hand.after)} %</div><div>Potencia disponible</div><div>${ev.weakHand ? '−22 % (mano no dominante ' + ev.strikerHand + ')' : '−' + fmt(ev.hand.powerPct, 1) + ' % por desgaste'}</div><div>Estado de la mano</div><div class="lv${ev.hand.forcedSwitch || ev.weakHand ? 3 : ev.hand.inj}">${ev.hand.forcedSwitch ? '🩹 LESIÓN AGUDA · Cambio forzado a mano ' + ev.hand.activeHand + ' (débil)' : ev.weakHand ? '🩹 MANO DÉBIL FORZADA (' + ev.strikerHand + ')' : esc(ev.hand.label)}${ev.hand.newInj && !ev.hand.forcedSwitch ? ' · ⚠ nueva sobrecarga' : ''}</div></div></div>` : ''}
      ${ev.outcome.kind !== 'continue' && ((recDone && ckDone) || s.loc) && kdDone && revDone ? `<div class="sec"><h3>Desenlace</h3><p style="margin:6px 0 0"><b>${esc(ev.outcome.text)}</b></p></div>` : ''}
      ${VIS ? `<div class="sec"><h3>📈 Riesgo de conmoción acumulado</h3>${VIS.concussionChartSVG(sim, ev.n)}</div>` : ''}
      <p class="tiny">Estimación aproximada de una simulación. No es consejo médico.</p>`;
  }

  /* ---------- Inicio de combate ---------- */
  function beginFight(opt) {
    runId++;
    const ctxTmp = opt.ctx || { mode: 'single' };
    const cIds = ctxTmp.links || ctxTmp.careerIds || [null, null];
    const initV58 = [Object.assign({}, (opt.init && opt.init[0]) || {}), Object.assign({}, (opt.init && opt.init[1]) || {})];
    [0, 1].forEach((i) => {
      const cObj = cIds[i] ? CAR.get(cIds[i]) : (CAR.list().find((x) => x.data && x.data.name === (i ? opt.b.name : opt.a.name)) || null);
      if (initV58[i].careerConcLoad == null && cObj && CAR.concussionLoad) initV58[i].careerConcLoad = CAR.concussionLoad(cObj);
      if (initV58[i].koFear == null && cObj && CAR.koFear) initV58[i].koFear = CAR.koFear(cObj);
    });
    sim = SIM.simulateFight(opt.a, opt.b, { rounds: opt.rounds, seed: opt.seed, init: initV58, mustWin: opt.mustWin });
    sim.init = opt.init || [];
    sim.applied = false;
    fightCtx = opt.ctx || { mode: 'single' };
    fightCtx.preH2H = BC ? BC.lookupH2H(H2H, opt.a.name, opt.b.name) : null;
    roundsDone.length = 0; received[0] = received[1] = 0;
    idx = 0; busy = false; autoOn = false; paused = false; skipping = false; finished = false; usedSkip = false;
    $('#log').innerHTML = ''; $('#report').innerHTML = '<h2>🩺 Informe médico</h2><p class="muted">Tras cada cachetada aparecerá aquí el parte médico del receptor.</p>';
    $('#summary').innerHTML = '<div class="panel"><p class="muted">El resumen médico aparecerá cuando termine el combate.</p></div>';
    ['#btn-summary', '#btn-rematch', '#btn-replay', '#btn-tback', '#tactic-bar', '#title-banner'].forEach((b) => { const el = $(b); if (el) el.classList.add('hidden'); });
    teleN = 0;
    buildStage(); renderHuds(); updateHandHud([0, 0]); renderTelemetry(0); updateHud(sim.events[0].state, [0, 0]); renderScorebar('Sorteo');
    renderOdds(sim.events[0].preOdds || sim.events[0].odds); renderTacticBar(null);
    const tb = $('#title-banner');
    const t5 = $('#opt-title-5r'), mh = $('#modebar-hint');
    if (t5) {
      t5.checked = sim.rounds === 5;
      t5.disabled = fightCtx.mode === 'tourney' || fightCtx.mode === 'challenge';
    }
    if (mh) mh.textContent = sim.rounds === 5 ? '5 rondas · Campeonato / Defensa del Cinturón' : '3 rondas · combate normal';
    if (tb) {
      if (fightCtx.mode === 'challenge') { tb.innerHTML = `⭐ <b>SUPERPELEA / EXHIBICIÓN ESPECIAL (5 RONDAS) · NO VALE TÍTULO</b> · ${esc(sim.fighters[0].name)} vs 🔒 ${esc(sim.fighters[1].name)}`; tb.classList.remove('hidden'); }
      else if (fightCtx.mode === 'interim') { tb.innerHTML = `🥈 <b>COMBATE POR EL CINTURÓN INTERINO (5 RONDAS)</b> · ${esc(sim.fighters[0].name)} vs ${esc(sim.fighters[1].name)}`; tb.classList.remove('hidden'); }
      else if (fightCtx.mode === 'unification') { tb.innerHTML = `👑 <b>PELEA DE UNIFICACIÓN DE TÍTULOS (5 RONDAS)</b> · ${esc(sim.fighters[0].name)} vs 🥈 ${esc(sim.fighters[1].name)}`; tb.classList.remove('hidden'); }
      else if (sim.rounds === 5) { tb.innerHTML = `🏆 <b>COMBATE TITULAR · CAMPEONATO A 5 RONDAS</b> · ${esc(sim.fighters[0].name)} vs ${esc(sim.fighters[1].name)}`; tb.classList.remove('hidden'); }
      else tb.classList.add('hidden');
    }
    renderBcBar();
    narr('Pulsa «Reproducir» (tiempo real) o «Siguiente cachetada».');
    $('#btn-rematch').classList.toggle('hidden', true);
    const ppvF = $('#btn-ppv-fight'); if (ppvF) ppvF.classList.add('hidden');
    setButtons(); show('fight');
    if (!skipping) {
      const isBig = fightCtx.mode === 'challenge' || (fightCtx.mode === 'tourney' && T && (T.format === 'double' ? (fightCtx.r === 'GF_0' || fightCtx.r === 'GFR_0') : (T.rounds && fightCtx.r === T.rounds.length - 1)));
      if (isBig && AUD.crowd) AUD.crowd('drumroll');
      if (AUD.speak) {
        const remTxt = fightCtx.preH2H && fightCtx.preH2H.total >= 1 ? ' ¡Combate de revancha!' : '';
        const ctxIntro = fightCtx.mode === 'challenge' ? 'Superpelea / exhibición especial: no está el título en juego. ' : fightCtx.mode === 'tourney' ? `${fightCtx.label}. ` : '';
        AUD.speak(`${ctxIntro}${sim.fighters[0].name} contra ${sim.fighters[1].name}.${remTxt}`, 'high');
      }
    }
    if (opt.autoStart) { autoOn = true; paused = false; setButtons(); autoLoop(); }
  }
  function startSingle() {
    AUD.unlock();
    const miss = [0, 1].map((i) => missingFields(fighters[i]));
    if (miss[0].length || miss[1].length) {
      flashMsg('✍️ Completa las fichas antes de empezar: ' + [0, 1].filter((i) => miss[i].length).map((i) => `en la ${cornerName(i)} falta ${miss[i].join(', ')}`).join('; ') + '.', true);
      return;
    }
    for (let i = 0; i < 2; i++) {
      const c = links[i] && CAR.get(links[i]);
      const nm = c ? c.data.name : String(fighters[i].name || '').trim();
      const sd = c ? CAR.suspendedDays(c) : CAR.suspendedDaysByName(nm);
      const until = c ? CAR.suspendedUntilTs(c) : CAR.suspendedUntilByName(nm);
      if (sd > 0) { flashMsg(`⛔ ${nm} está de baja médica ${sd} ${sd === 1 ? 'día' : 'días'} más (hasta ${CAR.fmtDate(until)}). Las bajas médicas cuentan en tiempo real de calendario.`, true); return; }
    }
    // Guardado automático: cada ficha completa se guarda (o actualiza) en la biblioteca de perfiles
    const data = fighters.map(draftToData);
    if ((links[0] && links[0] === links[1]) || data[0].name.trim().toLowerCase() === data[1].name.trim().toLowerCase()) { flashMsg('⛔ Las dos esquinas tienen el mismo luchador. Elige dos perfiles distintos.', true); return; }
    for (let i = 0; i < 2; i++) {
      if (!links[i]) {
        const nm = data[i].name.trim().toLowerCase();
        const same = CAR.list().find((c) => c.data.name.trim().toLowerCase() === nm);
        if (same) links[i] = same.id;
      }
      const existed = !!(links[i] && CAR.get(links[i]));
      const c = CAR.upsert(data[i], existed ? links[i] : null);
      links[i] = c.id;
    }
    save(); renderForms(); renderLibrary();
    const rounds = parseInt($('#opt-rounds').value, 10) === 5 ? 5 : 3;
    const seedV = $('#opt-seed').value.trim();
    // v6.2: Test cognitivo previo tipo SCAT antes del combate individual
    const scats = links.map((id) => { const c = id && CAR.get(id); return c && CAR.runScatTest ? CAR.runScatTest(c) : null; });
    for (let i = 0; i < 2; i++) {
      if (scats[i] && !scats[i].passed) {
        flashMsg(`🧠 RETIRADA MÉDICA (Test SCAT): ${data[i].name} no supera la evaluación cognitiva previa (${scats[i].score}/${scats[i].base} · ${scats[i].reason}). No está apto para pelear.`, true);
        return;
      }
    }
    const init = links.map((id, i) => {
      const c = id && CAR.get(id);
      if (!c) return null;
      return {
        damage: c.damage,
        koFear: CAR.koFear ? CAR.koFear(c) : 0,
        careerConcLoad: CAR.concussionLoad ? CAR.concussionLoad(c) : 0,
        train: c.train ? Object.assign({}, c.train) : null,
        activeFractures: CAR.activeFracturesOf ? CAR.activeFracturesOf(c) : [],
        weakSide: CAR.weakSideStatus ? CAR.weakSideStatus(c) : null,
        scat: scats[i]
      };
    });
    const fightOpt = { a: data[0], b: data[1], rounds, seed: seedV === '' ? undefined : (isNaN(+seedV) ? seedV : +seedV), init, ctx: { mode: 'single', links: links.slice() } };
    const foChk = $('#opt-faceoff');
    if (foChk && foChk.checked && BC) {
      openFaceOff({ a: data[0], b: data[1], carA: CAR.get(links[0]), carB: CAR.get(links[1]), init, rounds, label: 'CARA A CARA · COMBATE INDIVIDUAL', onGo: () => beginFight(fightOpt) });
    } else beginFight(fightOpt);
  }
  function setButtons() {
    $('#btn-next').disabled = busy || finished || autoOn;
    $('#btn-skip').disabled = finished;
    $('#btn-auto').disabled = finished;
    $('#btn-auto').textContent = autoOn && !paused && !skipping ? '⏸ Pausa' : autoOn && paused ? '▶ Continuar' : '▶ Reproducir';
  }

  /* ---------- Reproducción ---------- */
  const received = [0, 0];
  async function playEvent(ev) {
    const run = runId; // si se pulsa «Reiniciar», este valor cambia y la reproducción se abandona
    if (ev.type === 'toss') {
      narr(`🪙 ${esc(ev.text)}`);
      const cov = $('#coin-ov');
      const wName = sim.fighters[ev.winner].name;
      if (!skipping && cov) {
        cov.innerHTML = `<div class="coin3d ${ev.winner ? 'b' : 'a'}"><div class="coin3d-f">🔴</div><div class="coin3d-b">🔵</div></div><div class="coin-txt"><b>🪙 SORTEO DE MONEDA</b><span>${esc(wName)} gana el sorteo y golpea primero</span></div>`;
        cov.classList.remove('hidden');
        AUD.bell();
        await sleep(1300);
        if (run !== runId) { cov.classList.add('hidden'); return; }
        cov.classList.add('hidden');
      }
      renderOdds(ev.odds);
      addLog(`🪙 ${esc(ev.text)}`, 'sys');
      renderScorebar('Ronda 1');
    } else if (ev.type === 'flinch') {
      narr(`🚩 ${esc(ev.text)}`);
      addLog(`🚩 ${esc(ev.text)}`, 'foul');
      if (!skipping) {
        if (AUD.whistle) AUD.whistle();
        if (AUD.crowd) AUD.crowd('boo');
        if (AUD.speak) AUD.speak(ev.text.replace(/[⚠⚖️]/g, ''), 'high');
        const pov = $('#prep-ov');
        if (pov) {
          pov.innerHTML = `<span class="prep-pill is-foul">⚠ FLINCHING · ${ev.penalty ? '−1 pt' : 'Aviso'} · ${ev.repeat ? 'Golpe repetido' : 'DQ'}</span>`;
          pov.classList.remove('hidden');
          await sleep(950);
          if (run !== runId) { pov.classList.add('hidden'); return; }
          pov.classList.add('hidden');
        }
      }
      await gameWait(0.6); if (run !== runId) return;
    } else if (ev.type === 'ot_toss') {
      renderScorebar('⚡ ASALTO EXTRA · MUERTE SÚBITA');
      const pov = $('#prep-ov');
      if (!skipping && pov) {
        pov.innerHTML = `<span class="prep-pill is-slap">⚡ ASALTO EXTRA · MUERTE SÚBITA</span>`;
        pov.classList.remove('hidden');
        setTimeout(() => { if (run === runId) pov.classList.add('hidden'); }, 1500);
      }
      if (!skipping) {
        const cov = $('#coin-ov'), coin = $('#coin3d'), cres = $('#coin-res');
        if (cov && coin && cres) {
          cres.textContent = '⚡ SORTEO DE DESEMPATE · OVERTIME…';
          coin.classList.remove('flip', 'land-0', 'land-1');
          cov.classList.remove('hidden');
          void coin.offsetWidth;
          coin.classList.add('flip', ev.first === 0 ? 'land-0' : 'land-1');
          if (AUD.coinFlip) AUD.coinFlip();
          await sleep(1400);
          if (run !== runId) { cov.classList.add('hidden'); return; }
          cres.innerHTML = `⚡ OVERTIME · Golpea primero: <b>${esc(sim.fighters[ev.first].name)}</b>`;
          await sleep(800);
          if (run !== runId) { cov.classList.add('hidden'); return; }
          cov.classList.add('hidden');
        }
      }
      narr(`⚡ ${esc(ev.text)}`); addLog(`⚡ ${esc(ev.text)}`, 'sys');
      await gameWait(0.8); if (run !== runId) return;
    } else if (ev.type === 'slap') {
      await playSlap(ev); if (run !== runId) return;
    } else if (ev.type === 'round') {
      roundsDone.push(ev); renderScorebar(`Fin de la ronda ${ev.round}`);
      if (ev.state) updateHud(ev.state, null);
      addLog(`📝 ${esc(ev.text)}`, 'sys');
      narr(`📝 Los jueces entregan las tarjetas. ${esc(ev.text)}`);
      hideTimer(); hideDoc();
      await gameWait(4); if (run !== runId) return;
    } else if (ev.type === 'cutman') {
      if (ev.state) updateHud(ev.state, null);
      addLog(esc(ev.text), 'sys cutman');
      narr(esc(ev.text));
      await gameWait(1.6); if (run !== runId) return;
    } else if (ev.type === 'mat_wipe') {
      if (ev.state) updateHud(ev.state, null);
      addLog(esc(ev.text), 'sys mat-wipe');
      narr(esc(ev.text));
      const povW = $('#prep-ov');
      if (!skipping && povW) {
        povW.innerHTML = `<span class="prep-pill is-wipe">🧹 PAUSA ARBITRAL · Secando la lona (${ev.pauseSec} s)</span>`;
        povW.classList.remove('hidden');
        await gameWait(1.6); if (run !== runId) { povW.classList.add('hidden'); return; }
        povW.classList.add('hidden');
      } else { await gameWait(1.0); if (run !== runId) return; }
    } else if (ev.type === 'corner_stop') {
      if (ev.state) updateHud(ev.state, null);
      renderScorebar('🏳️ Parada de esquina');
      addLog(esc(ev.text), 'sys corner-stop');
      narr(`<b>${esc(ev.text)}</b>`);
      const povC = $('#prep-ov');
      if (!skipping && povC) {
        povC.innerHTML = `<span class="prep-pill is-towel">🏳️ ¡TIRAN LA TOALLA! · Parada de esquina</span>`;
        povC.classList.remove('hidden');
        if (AUD.bell) AUD.bell();
        await gameWait(2.2); if (run !== runId) { povC.classList.add('hidden'); return; }
        povC.classList.add('hidden');
      } else { await gameWait(1.2); if (run !== runId) return; }
    } else if (ev.type === 'end') {
      await endFight(ev); if (run !== runId) return;
    }
  }
  async function playSlap(ev) {
    const run = runId; // si se pulsa «Reiniciar», este valor cambia y la reproducción se abandona
    const si = ev.striker, ri = ev.receiver, S = sim.fighters[si], R = sim.fighters[ri], r = ev.report;
    [0, 1].forEach((i) => resetFighterVisual(i, false));
    hideDoc();
    g('hud' + si).classList.add('active'); g('hud' + ri).classList.remove('active');
    renderScorebar(`${ev.isOT ? '⚡ ASALTO EXTRA (OT)' : `Ronda ${ev.round}/${sim.rounds}`} · cachetada ${ev.n}/${ev.totalSlaps}`);
    renderTacticBar(ev);
    const geo = slapGeo(si, ri), arm = g('arm' + si), sbody = g('body' + si);
    narr(`<b>${esc(R.name)}</b> se coloca con las manos a la espalda. <b>${esc(S.name)}</b> dispone de 30 s para golpear.`);
    // 1) Preparación del golpeador (tiempo real, máx. 30 s)
    showTimer('prep', `⏱ Preparación · ${S.name}`);
    let measured = false, back = false, wound = false;
    const t0 = performance.now();
    await gameWait(ev.setup, (t) => {
      setTimer(30 - t);
      if (!measured && t >= ev.setup * 0.3) { measured = true; arm.classList.add('measure'); arm.style.transform = `rotate(${geo.ang}deg)`; sbody.style.transform = `translateX(${geo.lunge * 0.9}px)`; narr(`<b>${esc(S.name)}</b> mide la distancia apoyando la mano en la mejilla de ${esc(R.name)}…`); }
      if (measured && !back && t >= ev.setup * 0.3 + 1.6) { back = true; arm.style.transform = ''; sbody.style.transform = ''; arm.classList.remove('measure'); }
      if (!wound && t >= ev.setup - 1.6) { wound = true; arm.classList.remove('measure'); arm.style.transform = ''; arm.classList.add('wind'); narr(`<b>${esc(S.name)}</b> arma el brazo: ${ev.windTxt}.`); }
    });
    if (run !== runId) return;
    timings.push({ phase: 'prep', game: ev.setup, wall: (performance.now() - t0) / 1000, speed, skip: skipping });
    doneTimer(`Golpea a los ${ev.setup} s`);
    for (const f of ev.fouls) {
      narr(`🚩 ${esc(f.text)}`); addLog(`🚩 ${esc(f.text)}`, 'foul');
      if (!skipping && AUD.whistle) AUD.whistle();
      await gameWait(0.8); if (run !== runId) return;
    }
    // Protocolo oficial visual de golpeo en vivo (✋ PREPARA… → 💥 ¡SLAP!)
    const pov = $('#prep-ov');
    if (!skipping && pov) {
      const wc = ev.windup ? ev.windup.count : 2;
      for (let wi = 1; wi <= wc; wi++) {
        const tag = wc === 1 ? '✋ AMAGO 1 (SECO)…' : (wi === 3 ? '✋ AMAGO 3 (IMPULSO)…' : `✋ AMAGO ${wi}…`);
        pov.innerHTML = `<span class="prep-pill is-prep">${tag}</span>`;
        pov.classList.remove('hidden');
        await sleep(Math.round((wc === 1 ? 260 : 210) / Math.max(1, speed)));
        if (run !== runId) { pov.classList.add('hidden'); return; }
      }
      pov.innerHTML = `<span class="prep-pill is-slap">💥 ¡SLAP!</span>${ev.traj ? ` <span class="prep-pill traj-pill">Trayectoria ${ev.traj.icon} ${esc(ev.traj.label)}</span>` : ''}${ev.armStyle ? ` <span class="prep-pill arm-pill">${ev.armStyle.icon} ${esc(ev.armStyle.label)}</span>` : ''}${ev.patternRead && ev.patternRead.read && !ev.patternRead.broken ? ' <span class="prep-pill read-pill">👁️ PATRÓN LEÍDO</span>' : ''}`;
      setTimeout(() => { if (run === runId) pov.classList.add('hidden'); }, Math.round(320 / Math.max(1, speed)));
    }
    // 2) Golpe
    arm.classList.remove('measure'); arm.classList.add('swing'); arm.style.transform = `rotate(${geo.ang}deg)`;
    sbody.style.transform = `translateX(${geo.lunge}px)`;
    await gameWait(0.15); if (run !== runId) return;
    impactFx(ev, geo);
    const live = !skipping;
    const kdPending = live && !!ev.knockdown;
    const revPending = live && !!ev.review;
    const livePending = live && !r.symptoms.loc && (!!ev.recov || kdPending);
    updateHud(ev.state, (received[ri]++, received.slice()), { hideGroggyFor: livePending ? ri : -1 });
    renderOdds(ev.odds);
    const repState = { checkRevealed: livePending ? 0 : 3, checkDone: livePending ? !ev.check : true, recovDone: !livePending, kdDone: !kdPending, reviewDone: !revPending };
    const updReport = (patch) => { Object.assign(repState, patch || {}); showReport(ev, repState); };
    updReport();
    updateHandHud(ev.handWear, ev.state);
    const reviewFoulHidden = revPending && ev.fouls.some((f) => f.review);
    const c = ev.fouls.length && !reviewFoulHidden ? ' ⚖️' : '';
    const tacTag = ev.tactic ? ` · ${ev.tactic.icon} ${esc(ev.tactic.label)}` : '';
    const foulHtml = ev.fouls.length && !reviewFoulHidden ? `<small class="foul-log">${ev.fouls.map((f) => esc(f.text)).join(' ')}</small>` : '';
    const aimTag = `${ev.aim ? ` · ${ev.aim.icon} ${esc(ev.aim.label)}` : ''}${ev.stance ? ` · ${ev.stance.icon} ${esc(ev.stance.label)}` : ''}`;
    const commLine = ev.commentary ? `<br><span class="comm-txt">${ev.crowd ? ev.crowd.icon + ' ' : ''}${esc(ev.commentary)}</span>` : '';
    const windTag = ev.windup ? ` · ✋ ${esc(ev.windup.short)}` : '';
    const adrTag = ev.strikerAdrenaline ? ` · ⚡ Adrenalina (+${ev.strikerAdrenaline.boostPct} %)` : '';
    const vestTag = r.vestibularHit ? ' · 👂 vértigo vestibular' : '';
    const rfTag = ev.range && ev.range.id !== 'clean' ? ` · 📏 ${esc(ev.range.short)}` : '';
    const trajTag = ev.traj ? ` · ${ev.traj.icon} ${esc(ev.traj.short)}` : '';
    const armTag = ev.armStyle ? ` · ${ev.armStyle.icon} ${esc(ev.armStyle.short)}` : '';
    const slipTag = ev.matSlip && ev.matSlip.slipped ? ` · 💧 resbalón (−${ev.matSlip.speedLossPct} %)` : '';
    const readTag = ev.patternRead && ev.patternRead.read ? (ev.patternRead.broken ? ' · 👁️ lectura rota' : ' · 👁️ PATRÓN LEÍDO') : '';
    const shTag = ev.shoulder && ev.shoulder.injury ? ` · 💪 lesión de hombro` : '';
    const cutTag = r.cutOpened ? ` · 🩸 corte ${r.cutSev} % (${esc(r.cutZone)})` : '';
    const mgTag = r.mgDisplaced ? ` · 🦷 protector desplazado${r.mgPauseSec ? ' (+' + r.mgPauseSec + ' s)' : ''}` : '';
    const baseMeta = `${esc(ev.headline)}${tacTag}${windTag}${rfTag}${trajTag}${armTag}${slipTag}${readTag}${shTag}${adrTag}${aimTag} · daño +${fmt(r.dmgInc, 1)}${vestTag}${cutTag}${mgTag}${r.eardrum ? ' · tímpano' : ''}${r.fracture ? ' · posible fractura' : ''}`;
    const recMeta = !livePending && ev.recov && ev.recov.readyAt != null ? ' · recuperación ' + ev.recov.readyAt + ' s' : (livePending ? ' · ⏳ evaluación en curso…' : '');
    const logLi = addLog(`<b>${ev.isOT ? '⚡ OT' : 'R' + ev.round} · #${ev.n}</b> ${esc(ev.text)}${c}<small class="slap-meta">${baseMeta}${recMeta}</small>${foulHtml}${ev.commentary ? `<small class="comm-log">${ev.crowd ? ev.crowd.icon + ' ' : ''}${esc(ev.commentary)}</small>` : ''}`, 'slap ' + (si ? 'b' : 'a'), ev);
    narr(`💥 ${esc(ev.text)}${ev.fouls.length && !reviewFoulHidden ? `<br><span class="foul-narr">${ev.fouls.map((f) => esc(f.text)).join(' ')}</span>` : ''}${commLine}<br><span class="muted">${esc(ev.headline)}</span>`);
    if (!skipping) {
      if (ev.fouls.length) {
        if (AUD.crowd) AUD.crowd('boo');
        if (AUD.speak) AUD.speak(ev.fouls[0].text.replace(/⚖️/g, ''), 'high');
      } else if (r.symptoms.loc || r.force >= 3800 || r.aLin >= 40) {
        if (AUD.crowdOoh) AUD.crowdOoh();
        if (AUD.crowd) AUD.crowd('roar');
        if (AUD.speak) AUD.speak(r.symptoms.loc ? `¡Brutal! ¡${R.name} cae a la lona!` : `¡Tremendo impacto de ${S.name}! ${Math.round(r.force)} newtons.`, 'high');
      } else if (r.force >= 2800 || r.concRisk >= 45) {
        if (AUD.crowdOoh) AUD.crowdOoh();
      }
      if (ev.check && AUD.speak && !r.symptoms.loc) AUD.speak(`Entra el médico de ring a revisar a ${R.name}.`);
    }
    await gameWait(0.7); if (run !== runId) return;
    const pov2 = $('#prep-ov');
    // v5.5: revisión arbitral en faltas al límite (sin adelantar el veredicto)
    if (ev.review) {
      if (!skipping && pov2) {
        pov2.innerHTML = `<span class="prep-pill is-review">📺 REVISIÓN ARBITRAL EN CURSO · Analizando ${esc(ev.review.suspected)}…</span>`;
        pov2.classList.remove('hidden');
        await gameWait(1.5); if (run !== runId) { pov2.classList.add('hidden'); return; }
        const v = ev.review.verdict;
        pov2.innerHTML = `<span class="prep-pill ${v === 'valid' ? 'is-slap' : 'is-foul'}">${esc(ev.review.text)}</span>`;
        if (v !== 'valid' && AUD.whistle) AUD.whistle();
        setTimeout(() => { if (run === runId) pov2.classList.add('hidden'); }, Math.round(1400 / Math.max(1, speed)));
      }
      updReport({ reviewDone: true });
      addLog(`${esc(ev.review.text)}<small>${esc(ev.review.detail)}</small>`, ev.review.verdict === 'valid' ? 'sys' : 'foul');
      narr(`📺 ${esc(ev.review.text)}`);
      if (reviewFoulHidden && logLi && ev.fouls.length) logLi.insertAdjacentHTML('beforeend', `<small class="foul-log">${ev.fouls.map((f) => esc(f.text)).join(' ')}</small>`);
      if (!skipping) await gameWait(0.6);
      if (run !== runId) return;
    }
    // v5.5: Knockdown con cuenta de protección de 10 s
    const kdOv = $('#kd-ov');
    if (ev.knockdown) {
      const kd = ev.knockdown, rbk = g('body' + ri);
      rbk.style.transition = 'transform .55s cubic-bezier(.5,0,.9,.6)';
      rbk.style.transform = `translateX(${ri ? 10 : -10}px) translateY(34px) rotate(${ri ? 58 : -58}deg)`;
      g('dizzy' + ri).classList.remove('hide');
      narr(`🥊 ¡<b>${esc(R.name)}</b> cae a la lona! El árbitro inicia la cuenta de protección.`);
      if (kdOv) { kdOv.classList.remove('hidden'); kdOv.innerHTML = `<div class="kd-lbl">🥊 KNOCKDOWN · CUENTA DE PROTECCIÓN</div><div class="kd-num" id="kd-num">1</div><div class="kd-dots">${Array.from({ length: 10 }, (_, i) => `<i data-k="${i + 1}"></i>`).join('')}</div>`; }
      let lastK = 0;
      await gameWait(kd.countTo, (t) => {
        const k = Math.max(1, Math.min(kd.countTo, Math.ceil(t - 1e-6)));
        if (k !== lastK) {
          lastK = k;
          const num = $('#kd-num'); if (num) num.textContent = String(k);
          if (kdOv) kdOv.querySelectorAll('.kd-dots i').forEach((d) => d.classList.toggle('on', +d.dataset.k <= k));
          if (!skipping) { if (AUD.countBeep) AUD.countBeep(k); else AUD.beep(700 + k * 40, 0.08, 0.12); }
        }
      });
      if (run !== runId) { if (kdOv) kdOv.classList.add('hidden'); return; }
      updReport({ kdDone: true });
      if (kd.koByCount) {
        if (kdOv) { kdOv.classList.add('kd-ko'); const l = kdOv.querySelector('.kd-lbl'); if (l) l.textContent = '⛔ ¡10! KO (CUENTA DE 10)'; }
        g('eyes' + ri).classList.add('hide'); g('eyesx' + ri).classList.remove('hide');
        rbk.style.transform = `translateX(${ri ? 26 : -26}px) rotate(${ri ? 86 : -86}deg)`;
        if (!skipping && AUD.koBell) AUD.koBell();
        addLog(`🥊 Cuenta de protección: ${esc(R.name)} no se levanta al llegar a 10 · KO (cuenta de 10)`, 'sys');
        teleN = ev.n; renderTelemetry();
        await gameWait(2.5); if (run !== runId) return;
      } else {
        if (kdOv) { kdOv.classList.add('kd-up'); const l = kdOv.querySelector('.kd-lbl'); if (l) l.textContent = `✅ ¡SE LEVANTA EN EL ${kd.countTo}!`; }
        rbk.style.transition = 'transform .7s ease-out'; rbk.style.transform = '';
        g('fg' + ri).classList.add('stagger');
        narr(`✅ <b>${esc(R.name)}</b> se levanta en el ${kd.countTo}, tambaleándose. Chequeo médico obligatorio.`);
        addLog(`🥊 Cuenta de protección: ${esc(R.name)} se levanta en el ${kd.countTo} · ronda 10-8 para ${esc(S.name)} · chequeo médico obligatorio`, 'sys');
        teleN = ev.n; renderTelemetry(ev.n, livePending ? ev.n : null);
        await gameWait(1.2); if (run !== runId) return;
      }
      if (kdOv) { kdOv.classList.add('hidden'); kdOv.classList.remove('kd-ko', 'kd-up'); }
      if (kd.koByCount) {
        if (logLi) { const sm = logLi.querySelector('.slap-meta'); if (sm) sm.innerHTML = `${baseMeta} · 🥊 KO (cuenta de 10)`; }
        updReport({ kdDone: true, checkRevealed: 3, checkDone: true, recovDone: true });
      }
    } else { teleN = ev.n; renderTelemetry(ev.n, livePending ? ev.n : null); }
    const s = r.symptoms, rb = g('body' + ri), head = g('head' + ri);
    head.classList.add('back'); head.style.transform = '';
    arm.classList.remove('swing', 'wind'); arm.style.transform = ''; sbody.style.transform = '';
    if (!(ev.knockdown && ev.knockdown.koByCount)) rb.style.transform = '';
    // 3) Recuperación del receptor (tiempo real, ventana de 30 s)
    if (ev.knockdown && ev.knockdown.koByCount) {
      hideTimer();
    } else if (s.loc) {
      hideTimer();
      g('eyes' + ri).classList.add('hide'); g('eyesx' + ri).classList.remove('hide');
      rb.style.transition = 'transform .8s cubic-bezier(.5,0,.9,.6)'; rb.style.transform = 'translateX(-28px) rotate(-86deg)';
      AUD.vibrate([200, 100, 300]);
      narr(`💤 ${esc(R.name)} cae inconsciente. El árbitro detiene el combate y entran los servicios médicos.`);
      await gameWait(4); if (run !== runId) return;
    } else {
      const rc = ev.recov;
      const winSec = rc.window || 60;
      showTimer('rec', `⏱ Recuperación · ${R.name}`, winSec);
      if (s.balance) g('fg' + ri).classList.add('stagger');
      if (s.balance || s.disorient) { g('dizzy' + ri).classList.remove('hide'); narr(`${esc(R.name)} ${s.balance ? 'se tambalea' : 'queda aturdid' + ao(R)} y tiene ${winSec} s para volver a su posición…`); }
      else narr(`${esc(R.name)} vuelve a su posición.`);
      if (ev.check) showDoc(R, ev.check);
      let ready = false, shown = 0, verdict = false, lastBeep = -1;
      const t1 = performance.now();
      await gameWait(rc.end, (t) => {
        if (!ready) setTimer(winSec - t);
        if (!ready && rc.readyAt != null && t >= rc.readyAt) {
          ready = true; g('fg' + ri).classList.remove('stagger'); g('dizzy' + ri).classList.add('hide');
          doneTimer(`✅ Recuperad${ao(R)} en ${rc.readyAt} s`);
          if (!ev.check) narr(`✅ ${esc(R.name)} se recupera en ${rc.readyAt} s${ev.receiverGroggy ? ' (al límite · 😵 Groggy para su turno)' : ''} y vuelve a poner las manos a la espalda.`);
          updateHud(ev.state, null);
          updReport({ checkRevealed: shown, checkDone: !ev.check || verdict, recovDone: true });
        }
        if (ev.check) {
          let changed = false;
          while (shown < 3 && t >= ev.check.dur * 0.3 * (shown + 1)) { docItem(shown, ev.check.items[shown]); shown++; changed = true; }
          if (!verdict && t >= ev.check.dur) { verdict = true; docVerdict(ev.check); changed = true; }
          if (changed) updReport({ checkRevealed: shown, checkDone: verdict, recovDone: ready || verdict });
        }
        const rem = winSec - t;
        if (!ready && !skipping && rem <= 5 && Math.ceil(rem) !== lastBeep) { lastBeep = Math.ceil(rem); AUD.beep(rem <= 1 ? 1400 : 1000, 0.07, 0.1); }
      });
      if (run !== runId) return;
      timings.push({ phase: 'rec', game: rc.end, wall: (performance.now() - t1) / 1000, speed, skip: skipping });
      if (rc.result === 'tko') { setTimer(0); doneTimer('⛔ ¡TIEMPO!'); }
      if (rc.result === 'doc') doneTimer('⛔ Parada médica');
      updateHud(ev.state, null);
      renderTelemetry(ev.n, null);
      updReport({ checkRevealed: 3, checkDone: true, recovDone: true });
      if (logLi) {
        const sm = logLi.querySelector('.slap-meta');
        if (sm) {
          const recTxt = rc.readyAt != null ? ` · recuperación ${rc.readyAt} s` : (rc.result === 'tko' ? ` · no se recupera (${winSec} s)` : '');
          const grTxt = ev.receiverGroggy ? ` · 😵 Groggy (−${ev.receiverGroggy.penPct} % pot.)` : '';
          const adrRecTxt = ev.receiverAdrenaline ? ` · ⚡ Adrenalina activada (+${ev.receiverAdrenaline.boostPct} %)` : '';
          const whTxt = ev.handSwitch ? ` · 🩹 cambio forzado a mano ${ev.hand.activeHand}` : '';
          const ckTxt = ev.check ? (ev.check.stop ? ' · médico: parada (TKO)' : ' · médico: apto') : '';
          const kdTxt = ev.knockdown && ev.knockdown.rose ? ` · 🥊 knockdown (se levanta en el ${ev.knockdown.countTo})` : '';
          sm.innerHTML = `${baseMeta}${recTxt}${grTxt}${adrRecTxt}${whTxt}${ckTxt}${kdTxt}`;
        }
      }
    }
    if (ev.outcome.kind !== 'continue') {
      narr(`🛑 ${esc(ev.outcome.text)}`); addLog(`🛑 ${esc(ev.outcome.text)}`, 'sys');
      if (!s.loc) resetFighterVisual(ri, false);
      await gameWait(2); if (run !== runId) return;
    } else {
      resetFighterVisual(ri, false); resetFighterVisual(si, false);
      await gameWait(1); if (run !== runId) return;
    }
    g('hud' + si).classList.remove('active');
  }
  function impactFx(ev, geo, slow) {
    const si = ev.striker, ri = ev.receiver, r = ev.report;
    const tr = g('slap-trail');
    if (tr) {
      const sx = si === 0 ? 185 : 535, sy = 158;
      const cx = (sx + geo.hx) / 2, cy = Math.min(sy, geo.hy) - clamp(34 + r.force / 140, 34, 76);
      tr.setAttribute('d', `M ${sx} ${sy} Q ${cx} ${cy} ${geo.hx} ${geo.hy}`);
      tr.setAttribute('stroke', r.force >= 3500 ? '#ff6b4a' : r.force >= 2500 ? '#ffb547' : '#8fd3ff');
      tr.setAttribute('stroke-width', String(clamp(3 + r.force / 750, 3, 10).toFixed(1)));
      tr.classList.remove('hide', 'on'); void tr.getBoundingClientRect(); tr.classList.add('on');
    }
    const sw = g('shockwave');
    if (sw) {
      sw.setAttribute('cx', String(geo.hx)); sw.setAttribute('cy', String(geo.hy));
      sw.setAttribute('stroke', colFor(r.concRisk));
      sw.classList.remove('hide', 'on'); void sw.getBoundingClientRect(); sw.classList.add('on');
    }
    const fl = g('flash'); fl.setAttribute('transform', `translate(${geo.hx} ${geo.hy}) scale(${clamp(0.6 + r.force / 6000, 0.7, 1.75)})`);
    fl.classList.remove('on'); void fl.getBoundingClientRect(); fl.classList.add('on');
    const whipDeg = clamp(10 + r.aLin * 0.95 + r.alpha / 420, 10, 56);
    const head = g('head' + ri); head.classList.remove('back'); head.style.transform = `rotate(${-whipDeg.toFixed(1)}deg)`;
    g('body' + ri).style.transform = `translateX(${-clamp(r.force / 550, 3, 16).toFixed(1)}px)`;
    const stg = $('#stage');
    if (stg && !skipping && (r.force >= 3000 || r.symptoms.loc)) {
      stg.classList.remove('stage-shake'); void stg.offsetWidth; stg.classList.add('stage-shake');
    }
    pop(geo.hx, geo.hy - 30, `${fmt(r.force)} N`, colFor(r.concRisk));
    pop(geo.hx, geo.hy - 8, `${fmt(r.aLin)} g`, '#fff');
    if (r.lac) g('blood' + ri).classList.remove('hide');
    if (!skipping || slow) {
      AUD.slap(r.force);
      if (r.force > 3500 || r.concRisk > 35) AUD.vibrate(Math.round(clamp(r.force / 30, 60, 300)));
    }
  }

  async function stepOnce() {
    if (busy || finished || !sim) return;
    busy = true; setButtons();
    const my = runId;
    try {
      let ev = sim.events[idx++]; await playEvent(ev);
      while (my === runId && idx < sim.events.length && (sim.events[idx].type === 'round' || sim.events[idx].type === 'cutman' || sim.events[idx].type === 'mat_wipe' || sim.events[idx].type === 'corner_stop' || sim.events[idx].type === 'end')) { ev = sim.events[idx++]; await playEvent(ev); }
    } catch (e) { console.error(e); }
    if (my === runId) { busy = false; setButtons(); }
  }
  async function autoLoop() {
    const my = runId;
    while (my === runId && autoOn && !finished) {
      await stepOnce();
      if (my !== runId) return;
    }
    if (my === runId) { skipping = false; autoOn = false; paused = false; setButtons(); }
  }
  $('#btn-start').addEventListener('click', startSingle);
  const labBtn = $('#btn-lab100');
  if (labBtn) labBtn.addEventListener('click', () => {
    const miss = [0, 1].map((i) => missingFields(fighters[i]));
    if (miss[0].length || miss[1].length) {
      flashMsg('✍️ Completa las dos fichas antes de lanzar el laboratorio «100 combates».', true);
      return;
    }
    const rounds = parseInt($('#opt-rounds').value, 10) === 5 ? 5 : 3;
    openLab100(draftToData(fighters[0]), draftToData(fighters[1]), rounds);
  });
  $('#btn-next').addEventListener('click', () => { AUD.unlock(); stepOnce(); });
  $('#btn-auto').addEventListener('click', () => {
    if (finished || !sim) return; AUD.unlock();
    if (autoOn) { paused = !paused; setButtons(); return; }
    autoOn = true; paused = false; setButtons();
    if (!busy) autoLoop();
    else { (async () => { const my = runId; while (busy && my === runId) await sleep(50); if (autoOn && my === runId) autoLoop(); })(); }
  });
  $('#btn-skip').addEventListener('click', () => {
    if (finished || !sim) return;
    if (AUD.stopSpeech) AUD.stopSpeech();
    skipping = true; usedSkip = true; paused = false; autoOn = true; setButtons();
    if (!busy) autoLoop();
    else { const my = runId; (async () => { while (busy && my === runId) await sleep(40); if (autoOn && !finished && my === runId) autoLoop(); })(); }
  });
  $$('#speed-seg button').forEach((b) => b.addEventListener('click', () => {
    speed = parseFloat(b.dataset.speed); $$('#speed-seg button').forEach((x) => x.classList.toggle('on', x === b));
  }));
  $('#btn-new').addEventListener('click', () => { runId++; busy = false; autoOn = false; skipping = false; paused = false; show(fightCtx.mode === 'tourney' ? 'tourney' : 'setup'); });
  $('#btn-summary').addEventListener('click', () => show('summary'));
  $('#btn-rematch').addEventListener('click', () => { if (!sim) return; $('#opt-seed').value = ''; startSingle(); });
  $('#btn-replay').addEventListener('click', () => replayHardest());
  $('#btn-tback').addEventListener('click', () => show('tourney'));
  const rb1 = $('#btn-radar-setup'); if (rb1) rb1.addEventListener('click', () => openRadarCompare());
  const rb2 = $('#btn-radar-fight'); if (rb2) rb2.addEventListener('click', () => openRadarCompare());
  const pf = $('#btn-ppv-fight'); if (pf) pf.addEventListener('click', () => downloadFightCardPNG());

  /* ---------- Fin del combate ---------- */
  async function endFight(ev) {
    if (!sim) return;
    finished = true; hideTimer(); hideDoc();
    const r = ev.result, w = r.winner;
    updateHud(ev.state);
    const isStop = r.method === 'KO' || String(r.method || '').startsWith('TKO');
    renderOdds(w === 0 ? { win: [100, 0], ko: [isStop ? 100 : 0, 0], odds: [1.0, 99] } : w === 1 ? { win: [0, 100], ko: [0, isStop ? 100 : 0], odds: [99, 1.0] } : { win: [50, 50], ko: [0, 0], odds: [2.0, 2.0] });
    const title = w === -1 || w == null ? 'Empate' : `Gana ${esc(sim.fighters[w].name)}`;
    $('#banner').innerHTML = `<div>${title}<br><span style="font-size:1.1rem;color:var(--accent)">${esc(r.method)}</span><small>${esc(r.text)}</small></div>`;
    $('#banner').classList.remove('hidden');
    addLog(`🏆 ${esc(r.text)}`, 'end'); narr(`🏆 ${esc(r.text)}`);
    const ppvF = $('#btn-ppv-fight'); if (ppvF) ppvF.classList.remove('hidden');
    if (!skipping) {
      if (isStop && AUD.koBell) AUD.koBell(); else AUD.bell();
      if (AUD.crowd) AUD.crowd('cheer');
      if (AUD.speak) AUD.speak(r.text.replace(/[⚖️🏆]/g, ''), 'high');
    }
    if (!sim.applied) { sim.applied = true; applyResults(ev); }
    renderSummary(ev);
    $('#btn-summary').classList.remove('hidden'); $('#btn-replay').classList.remove('hidden');
    if (fightCtx.mode === 'tourney' || fightCtx.mode === 'challenge') $('#btn-tback').classList.remove('hidden'); else $('#btn-rematch').classList.remove('hidden');
    renderScorebar('Combate terminado');
    if (bcState.active) {
      scheduleBroadcastNext();
    } else if (!usedSkip) { const my = runId; setTimeout(() => { if (my === runId) replayHardest(); }, 2500); }
  }
  function applyResults(ev) {
    const r = ev.result;
    if (fightCtx.mode === 'single') {
      (fightCtx.links || []).forEach((id, i) => { if (id) CAR.applyFight(id, ev.summary[i], r, i, sim.fighters[1 - i].name, 'Combate'); });
    } else if (fightCtx.mode === 'tourney') {
      tourneyResult(ev);
    } else if (fightCtx.mode === 'challenge') {
      challengeResult(ev);
    } else if (fightCtx.mode === 'interim') {
      interimFightResult(ev);
    } else if (fightCtx.mode === 'unification') {
      unificationFightResult(ev);
    }
    if (BC && sim && sim.fighters && sim.fighters.length === 2) {
      BC.recordH2H(H2H, sim.fighters[0].name, sim.fighters[1].name, r.winner, r.method, Date.now());
      saveH2H();
    }
    if (ELOM && sim && sim.fighters && sim.fighters.length === 2) {
      ELOM.updateElo(ELO, sim.fighters[0].name, sim.fighters[1].name, r.winner, r.method, Date.now());
      saveElo();
    }
    if (HOFM && sim) {
      RECORDS = HOFM.updateRecordsFromFight(RECORDS, sim, ev, Date.now());
      refreshRecordsFromState();
    }
    // Historial de combates (IndexedDB)
    const ids = (fightCtx.mode === 'tourney' || fightCtx.mode === 'challenge' || fightCtx.mode === 'interim' || fightCtx.mode === 'unification') ? (fightCtx.careerIds || []) : (fightCtx.links || []);
    DB.addFight({
      id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ts: Date.now(), day: CAR.day,
      mode: fightCtx.mode, ctx: fightCtx.label || 'Combate', seed: sim.seed,
      fighters: [0, 1].map((i) => ({ id: ids[i] || null, name: sim.fighters[i].name })),
      result: { winner: r.winner, method: r.method, text: r.text },
      damage: ev.summary.map((x) => Math.round(x.damage)), suspension: ev.summary.map((x) => x.suspensionDays)
    });
  }

  /* ---------- Repetición a cámara lenta ---------- */
  let replaying = false;
  async function replayHardest() {
    if (!sim || !finished || replaying) return;
    const slaps = sim.events.filter((e) => e.type === 'slap'); if (!slaps.length) return;
    const ev = slaps.reduce((a, b) => (b.report.force > a.report.force ? b : a));
    replaying = true; const my = runId;
    const sr = $('#stage-wrap').getBoundingClientRect(); if (sr.top < 50 || sr.bottom > window.innerHeight) $('#stage-wrap').scrollIntoView({ block: 'center' });
    const st = $('#stage'), si = ev.striker, ri = ev.receiver;
    $('#banner').classList.add('hidden'); $('#replay-lbl').classList.remove('hidden');
    [0, 1].forEach((i) => resetFighterVisual(i, false));
    const k = 8; st.style.setProperty('--slow', 1);
    const geo = slapGeo(si, ri), arm = g('arm' + si);
    narr(`🎬 Repetición: la cachetada más fuerte del combate — ${esc(sim.fighters[si].name)}, ${fmt(ev.report.force)} N (ronda ${ev.round}).`);
    await sleep(400); if (my !== runId) return done();
    arm.classList.add('wind'); await sleep(900); if (my !== runId) return done();
    st.style.setProperty('--slow', k);
    arm.classList.add('swing'); arm.style.transform = `rotate(${geo.ang}deg)`; g('body' + si).style.transform = `translateX(${geo.lunge}px)`;
    await sleep(130 * k); if (my !== runId) return done();
    impactFx(ev, geo, true);
    await sleep(1600); if (my !== runId) return done();
    st.style.setProperty('--slow', 1);
    [0, 1].forEach((i) => resetFighterVisual(i, false));
    const last = sim.events.filter((e) => e.type === 'slap').pop();
    if (last.report.symptoms.loc) { const rb = g('body' + last.receiver); g('eyes' + last.receiver).classList.add('hide'); g('eyesx' + last.receiver).classList.remove('hide'); rb.style.transform = 'translateX(-28px) rotate(-86deg)'; }
    return done();
    function done() { replaying = false; st.style.setProperty('--slow', 1); $('#replay-lbl').classList.add('hidden'); if (my === runId && finished) $('#banner').classList.remove('hidden'); }
  }

  /* ---------- Resumen final con caras ---------- */
  let shareBlob = null;
  function facesHTML(s, i) {
    const f = sim.fighters[i];
    return `<div class="faces">
      <div class="face">${FACES.faceSVG(s.face.before, { id: 'b' + i, alt: 'Cara de ' + f.name + ' antes del combate' })}<div class="cap">Antes</div><div class="desc">${esc(FACES.faceDesc(s.face.before))}</div></div>
      <div class="face">${FACES.faceSVG(s.face.after, { id: 'a' + i, alt: 'Cara de ' + f.name + ' después del combate' })}<div class="cap">Después</div><div class="desc">${esc(FACES.faceDesc(s.face.after))}</div></div></div>`;
  }
  function renderSummary(endEv) {
    const r = endEv.result, w = r.winner;
    const rds = sim.events.filter((e) => e.type === 'round');
    const jNames = r.judgeNames || ['Juez 1 (Potencia)', 'Juez 2 (Técnica)', 'Juez 3 (Daño)'];
    const cardTab = rds.length ? `<div class="panel" id="judges-panel"><h2>📋 Tarjetas oficiales de los 3 jueces (10-9 / 10-8)</h2>
      <p class="muted" style="margin:0 0 10px;font-size:.85rem">🔴 <b>${esc(sim.fighters[0].name)}</b> vs <b>${esc(sim.fighters[1].name)}</b> 🔵 · Puntuación asalto a asalto con deducciones por faltas.</p>
      <table class="cardtab"><thead><tr><th>Asalto</th>${jNames.map((jn) => `<th>${esc(jn)}</th>`).join('')}</tr></thead><tbody>
      ${rds.map((rd) => `<tr class="${rd.isOT ? 'ot-row' : ''}"><td><b>${rd.isOT ? '⚡ OT' : 'R' + rd.round}</b>${rd.ded && (rd.ded[0] || rd.ded[1]) ? ` <small class="muted">(${rd.ded[0] ? '−' + rd.ded[0] + ' R' : ''}${rd.ded[0] && rd.ded[1] ? ' / ' : ''}${rd.ded[1] ? '−' + rd.ded[1] + ' A' : ''})</small>` : ''}</td>${rd.cards.map((c) => {
        const big = Math.abs(c[0] - c[1]) >= 2;
        return `<td class="${big ? 'card-108' : ''}"><b>${c[0]}–${c[1]}</b>${big ? ' <span class="badge-108">10-8</span>' : ''}</td>`;
      }).join('')}</tr>`).join('')}
      </tbody><tfoot><tr><th>TOTAL</th>${r.cardsAll.map((c) => {
        const winNm = c[0] > c[1] ? sim.fighters[0].name : c[1] > c[0] ? sim.fighters[1].name : 'Empate';
        return `<th><b>${c[0]}–${c[1]}</b><div class="j-win">${esc(winNm)}</div></th>`;
      }).join('')}</tr></tfoot></table></div>` : '';
    const card = (s, i) => {
      const f = sim.fighters[i], I = s.inj;
      const lvlc = s.suspensionLevel === 'Muy alta' ? 3 : s.suspensionLevel === 'Alta' ? 2 : s.suspensionLevel === 'Media' ? 1 : 0;
      const cid = fightCtx.links ? fightCtx.links[i] : fightCtx.careerIds ? fightCtx.careerIds[i] : null;
      const c = cid && CAR.get(cid);
      return `<div class="sumcard ${i ? 'b' : 'a'}"><h2>${i ? '🔵' : '🔴'} ${esc(f.name)}${w === i ? ' 🏆' : ''}</h2>
        ${facesHTML(s, i)}
        ${VIS ? `<div class="sec"><h3>🎯 Mapa de impacto acumulado</h3>${VIS.impactMapSVG(VIS.zonesFromFight(sim, i).z, { title: 'Mapa de impacto de ' + f.name })}</div>` : ''}
        <div class="susp"><div class="big">${s.suspensionDays}</div><div><b>días de suspensión médica recomendada</b><div class="lvl">Carga lesional: <span class="lv${lvlc}">${s.suspensionLevel}</span></div></div></div>
        ${c ? `<div class="link-badge">📁 Carrera actualizada: ${c.w}-${c.l}-${c.d} · ${CAR.suspendedDays(c) ? `baja médica ${CAR.suspendedDays(c)} d (hasta ${CAR.fmtDate(CAR.suspendedUntilTs(c))})` : 'sin baja médica'} · riesgo cerebral a largo plazo ${fmt(CAR.brainRisk(c))} %</div>` : ''}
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
          <div>Cervicales</div><div>${s.cerv}</div>
          <div>🦴 Integridad de mandíbula</div><div class="lv${(s.chinIntegrity != null ? s.chinIntegrity : 100) < 40 ? 3 : (s.chinIntegrity != null ? s.chinIntegrity : 100) < 65 ? 2 : 0}">${s.chinIntegrity != null ? s.chinIntegrity : 100} %</div>
          <div>🔩 Estabilidad de cuello</div><div class="lv${(s.neckStability != null ? s.neckStability : 100) < 40 ? 3 : (s.neckStability != null ? s.neckStability : 100) < 65 ? 2 : 0}">${s.neckStability != null ? s.neckStability : 100} %</div>
          <div>👂 Impactos vestibulares</div><div class="lv${s.vestibularHits ? 2 : 0}">${s.vestibularHits || 0}${s.cornerStopped ? ' · 🏳️ Parada de esquina' : ''}</div>
          <div>🩸 Corte / puntos de sutura</div><div class="lv${s.cutSev >= 72 ? 3 : s.cutSev >= 38 ? 2 : s.cutSev >= 18 ? 1 : 0}">${s.cutSev >= 18 ? `${s.cutSev} % (${esc(s.cutZone || 'facial')}) · ≈${s.cutStitches || 0} puntos` : 'Sin cortes'}</div>
          <div>💧 Hidratación (corte de peso)</div><div class="lv${(s.hydration || 100) < 76 ? 3 : (s.hydration || 100) < 85 ? 2 : 0}">${s.hydration || 100} %${s.weightCut ? ` · ${esc(s.weightCut.label)} (corte ${s.weightCut.cutPct} %)` : ''}</div>
          <div>🦷 Protector bucal</div><div class="lv${s.mgDisplaceCount ? 1 : 0}">${s.mouthguard === 'custom' ? 'A medida' : 'Estándar'}${s.mgDisplaceCount ? ` · desplazado ${s.mgDisplaceCount}×` : ''}</div>
          <div>💪 Hombro (fatiga del golpeador)</div><div class="lv${(s.shoulder == null ? 100 : s.shoulder) < 40 ? 3 : (s.shoulder == null ? 100 : s.shoulder) < 65 ? 2 : 0}">${s.shoulder == null ? 100 : s.shoulder} %${s.shoulderInj ? ` · ⚠ lesión de hombro (${s.shoulderInj === 2 ? 'rotura parcial' : 'tendinopatía'})` : ''}</div>
          <div>↔️ Trayectorias lanzadas</div><div>${s.trajCount ? `↔️ ${s.trajCount.horizontal || 0} · ↘️ ${s.trajCount.descending || 0} · ↗️ ${s.trajCount.ascending || 0}` : '—'}</div>
          <div>🦾 Mecánica de brazo</div><div>${s.armStyleCount ? `⚡ Látigo ${s.armStyleCount.whip || 0} · 🧱 Rígido ${s.armStyleCount.rigid || 0}` : '—'}</div>
          <div>🦷 Mordida final</div><div class="lv${(s.bite == null ? 90 : s.bite) < 48 ? 3 : (s.bite == null ? 90 : s.bite) < 75 ? 2 : 0}">${s.bite == null ? 90 : s.bite} %</div>
          <div>💧 Resbalones en lona</div><div class="lv${s.matSlips ? 1 : 0}">${s.matSlips || 0}</div>
          <div>😨 Secuela de KO previa</div><div class="lv${(s.koFear || 0) >= 40 ? 2 : (s.koFear || 0) > 0 ? 1 : 0}">${s.koFear || 0} %</div>
          <div>👁️ Patrones leídos por el rival</div><div class="lv${s.patternReads ? 1 : 0}">${s.patternReads || 0}</div>
          <div>🕒 Conmoción retardada</div><div class="lv${s.delayedConc ? 2 : 0}">${s.delayedConc ? `En observación · posible aparición en ≈${s.delayedConc.revealHours} h (+${s.delayedConc.extraDays} d de baja si se confirma)` : 'No prevista'}</div>
          <div>🧠 Carga neurológica de carrera</div><div class="lv${(s.careerConcLoad || 0) >= 45 ? 3 : (s.careerConcLoad || 0) >= 20 ? 2 : 0}">${s.careerConcLoad || 0} %</div>
          <div>👁 Inflamación ocular máx.</div><div class="lv${Math.max(s.eyeSwellingL || 0, s.eyeSwellingR || 0) >= 85 ? 3 : Math.max(s.eyeSwellingL || 0, s.eyeSwellingR || 0) >= 55 ? 2 : 0}">Izq. ${s.eyeSwellingL || 0} % · Der. ${s.eyeSwellingR || 0} %</div>
          <div>✋ Mano/muñeca del golpeador</div><div class="lv${s.weakHandForced ? 3 : (s.handInj || 0)}">${s.weakHandForced ? '🩹 Cambio forzado a mano débil (' + s.activeHand + ')' : esc(s.handInjLabel || 'Sin molestias')} · desgaste ${s.handWear || 0} %</div>
          <div>Knockdowns sufridos</div><div class="lv${s.knockdowns ? 2 : 0}">${s.knockdowns || 0}</div></div></div>
        ${s.notes.length ? `<ul class="notes">${s.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p class="muted" style="font-size:.85rem">Sin hallazgos que requieran seguimiento específico; revisión médica de rutina antes de volver a competir.</p>'}
      </div>`;
    };
    $('#summary').innerHTML = `<div class="panel sum-head"><div class="muted">Resultado final${(fightCtx.mode === 'tourney' || fightCtx.mode === 'challenge') ? ' · ' + esc(fightCtx.label) : ''}</div><h1>${w === -1 || w == null ? 'Empate' : '🏆 ' + esc(sim.fighters[w].name)}</h1>
      <span class="meth">${esc(r.method)}</span><p style="margin:10px 0 0">${esc(r.text)}</p>
      <div class="controls" style="justify-content:center;margin-top:12px">
        <button class="btn primary" id="s-ppv" type="button">🖼 Descargar tarjeta PPV (PNG)</button>
        <button class="btn" id="s-share" type="button">📤 Compartir resumen</button>
        <button class="btn" id="s-replay" type="button">🎬 Repetición</button>
        <button class="btn" id="s-copy" type="button">📋 Copiar texto</button>
        <button class="btn ghost" id="s-new" type="button">${(fightCtx.mode === 'tourney' || fightCtx.mode === 'challenge') ? '🏆 Volver al torneo' : '✏️ Nuevo combate'}</button></div></div>
      ${cardTab}
      ${VIS ? `<div class="panel"><h2>📈 Progresión del riesgo de conmoción</h2>${VIS.concussionChartSVG(sim)}</div>` : ''}
      <div class="sum-grid">${endEv.summary.map(card).join('')}</div>
      <div class="disclaimer"><b>Aviso importante:</b> esto es una simulación deportiva ficticia con un modelo aproximado. Las cifras, riesgos, caras dibujadas y días de suspensión
      son estimaciones orientativas, <b>no son consejo médico</b> ni sustituyen la valoración de un profesional sanitario. Una persona real con síntomas tras un golpe en la cabeza debe ser atendida por un médico.</div>`;
    $('#s-new').addEventListener('click', () => show((fightCtx.mode === 'tourney' || fightCtx.mode === 'challenge') ? 'tourney' : 'setup'));
    $('#s-replay').addEventListener('click', () => { show('fight'); replayHardest(); });
    $('#s-copy').addEventListener('click', () => {
      const t = [`POWER SLAP SIM — ${r.text}`, ...endEv.summary.map((s) => `\n${s.name}: suspensión recomendada ${s.suspensionDays} días (${s.suspensionLevel}); daño ${fmt(s.damage)}/100; conmoción acumulada ${fmt(s.burden)} %; cara: ${FACES.faceDesc(s.face.after)}.`),
        '\nSimulación ficticia aproximada. No es consejo médico.'].join('\n');
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { $('#s-copy').textContent = '✓ Copiado'; }, () => { $('#s-copy').textContent = 'No se pudo copiar'; });
    });
    shareBlob = null;
    buildShareImage(endEv).then((b) => { shareBlob = b; }).catch((e) => console.warn('imagen', e));
    $('#s-share').addEventListener('click', () => shareResult(endEv));
    const sp = $('#s-ppv'); if (sp) sp.addEventListener('click', () => downloadFightCardPNG(endEv));
  }

  /* ---------- v5.3: Tarjeta PPV PNG (1200×675) y Comparador Radar ---------- */
  async function generateCurrentFightCard(endEv) {
    if (!BC || !sim) return null;
    const ev = endEv || sim.events[sim.events.length - 1];
    if (!ev || ev.type !== 'end') return null;
    const title = (fightCtx && fightCtx.label) ? fightCtx.label : `${sim.fighters[0].name} vs ${sim.fighters[1].name}`;
    return BC.generateFightCardDataURL({
      fighters: sim.fighters, summary: ev.summary, result: ev.result,
      rounds: sim.rounds, title, ts: Date.now()
    });
  }
  async function downloadFightCardPNG(endEv) {
    const url = await generateCurrentFightCard(endEv);
    if (!url) return null;
    const a = document.createElement('a');
    const nm = sim ? `${sim.fighters[0].name}-vs-${sim.fighters[1].name}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-') : 'combate';
    a.href = url; a.download = `power-slap-ppv-${nm}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    return url;
  }

  function closeRadarCompare() {
    const ov = $('#compare-overlay');
    if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
  }
  function openRadarCompare(idxA, idxB) {
    if (!CMP) return;
    const ov = $('#compare-overlay'); if (!ov) return;
    const pool = [];
    const seen = new Set();
    const addPool = (name, data) => {
      const k = String(name || '').trim().toLowerCase();
      if (!k || seen.has(k)) return;
      seen.add(k); pool.push({ name: data.name || name, data });
    };
    if (sim && sim.fighters && sim.fighters.length === 2) {
      addPool(sim.fighters[0].name, sim.fighters[0]);
      addPool(sim.fighters[1].name, sim.fighters[1]);
    }
    [0, 1].forEach((i) => {
      if (fighters[i] && !missingFields(fighters[i]).length) {
        const d = draftToData(fighters[i]);
        addPool(d.name, d);
      }
    });
    CAR.list().forEach((c) => addPool(c.data.name, c.data));
    if (pool.length < 2) {
      flashMsg('✍️ Añade al menos 2 competidores (o carga dos perfiles) para abrir el Comparador Radar.', true);
      return;
    }
    let a = idxA != null ? Math.min(idxA, pool.length - 1) : 0;
    let b = idxB != null ? Math.min(idxB, pool.length - 1) : Math.min(1, pool.length - 1);
    const renderCmp = () => {
      ov.innerHTML = CMP.modalHTML(SIM, pool, a, b);
      ov.classList.remove('hidden');
      const cl = $('#cmp-close'); if (cl) cl.addEventListener('click', closeRadarCompare);
      const sa = $('#cmp-sel-a'); if (sa) sa.addEventListener('change', (e) => { a = +e.target.value; renderCmp(); });
      const sb = $('#cmp-sel-b'); if (sb) sb.addEventListener('change', (e) => { b = +e.target.value; renderCmp(); });
      ov.onclick = (e) => { if (e.target === ov) closeRadarCompare(); };
    };
    renderCmp();
  }
  document.addEventListener('keydown', (e) => {
    const ov = $('#compare-overlay');
    if (e.key === 'Escape' && ov && !ov.classList.contains('hidden')) closeRadarCompare();
  });

  /* ---------- Compartir como imagen ---------- */
  function svgImg(svg) {
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  }
  function wrap(ctx, text, x, y, maxW, lh, maxLines) {
    const words = String(text).split(' '); let line = '', yy = y, n = 0;
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && line) { if (maxLines && n === maxLines - 1) { line += '…'; break; } ctx.fillText(line, x, yy); line = w; yy += lh; n++; } else line = t;
    }
    if (line) ctx.fillText(line, x, yy); return yy + lh;
  }
  async function buildShareImage(endEv) {
    const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d'), r = endEv.result, w = r.winner;
    const grd = c.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, '#1b2438'); grd.addColorStop(1, '#0b0d12'); c.fillStyle = grd; c.fillRect(0, 0, W, H);
    c.fillStyle = '#ff3b4a'; c.fillRect(0, 0, W, 10);
    c.textAlign = 'center'; c.fillStyle = '#ffb020'; c.font = '900 40px system-ui, sans-serif'; c.fillText('✋ POWER SLAP SIM', W / 2, 80);
    c.fillStyle = '#8d98ad'; c.font = '600 28px system-ui, sans-serif'; c.fillText((fightCtx.mode === 'tourney' || fightCtx.mode === 'interim' || fightCtx.mode === 'unification' || fightCtx.mode === 'challenge') ? fightCtx.label : 'Resultado del combate', W / 2, 124);
    c.fillStyle = '#ffffff'; c.font = '900 58px system-ui, sans-serif';
    c.fillText(w === -1 || w == null ? 'EMPATE' : '🏆 ' + sim.fighters[w].name.toUpperCase(), W / 2, 205, W - 80);
    c.fillStyle = '#ffb020'; c.font = '800 40px system-ui, sans-serif'; c.fillText(r.method, W / 2, 262);
    c.fillStyle = '#cfd6e6'; c.font = '500 28px system-ui, sans-serif'; let y = wrap(c, r.text, W / 2, 312, W - 140, 36);
    if (r.cardsAll && sim.events.some((e) => e.type === 'round')) { c.fillStyle = '#8d98ad'; c.font = '600 26px system-ui, sans-serif'; c.fillText('Tarjetas: ' + r.cardsAll.map((x) => x.join('-')).join(' · '), W / 2, y + 4); y += 40; }
    const imgs = await Promise.all(endEv.summary.map((s, i) => svgImg(FACES.faceSVG(s.face.after, { id: 'sh' + i, size: 420, bg: '#151a24' }))));
    const fy = Math.max(y + 16, 400);
    endEv.summary.forEach((s, i) => {
      const x = i ? W / 2 + 25 : 60, cw = W / 2 - 85;
      c.fillStyle = '#151a24'; c.strokeStyle = i ? '#3a8dff' : '#ff3b4a'; c.lineWidth = 6;
      c.beginPath(); if (c.roundRect) c.roundRect(x, fy, cw, 790, 24); else c.rect(x, fy, cw, 790); c.fill(); c.stroke();
      c.drawImage(imgs[i], x + (cw - 380) / 2, fy + 24, 380, 456);
      c.fillStyle = '#fff'; c.font = '800 30px system-ui, sans-serif'; c.fillText((w === i ? '🏆 ' : '') + s.name, x + cw / 2, fy + 520, cw - 30);
      c.fillStyle = '#ffb020'; c.font = '900 46px system-ui, sans-serif'; c.fillText(s.suspensionDays + ' días', x + cw / 2, fy + 580);
      c.fillStyle = '#8d98ad'; c.font = '500 22px system-ui, sans-serif'; c.fillText('suspensión médica recomendada', x + cw / 2, fy + 612);
      c.fillStyle = '#cfd6e6'; c.font = '500 21px system-ui, sans-serif'; wrap(c, FACES.faceDesc(s.face.after), x + cw / 2, fy + 650, cw - 40, 26, 5);
    });
    c.fillStyle = '#ffd9a0'; c.font = '500 22px system-ui, sans-serif';
    c.fillText('Simulación ficticia aproximada · no es consejo médico', W / 2, H - 62);
    c.fillStyle = '#8d98ad'; c.fillText('viksua71-albus.github.io/power-slap-sim', W / 2, H - 30);
    return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
  }
  async function shareResult(endEv) {
    const btn = $('#s-share');
    if (!shareBlob) { btn.textContent = '⏳ Generando…'; shareBlob = await buildShareImage(endEv); }
    const file = new File([shareBlob], 'power-slap-resultado.png', { type: 'image/png' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Power Slap Sim', text: endEv.result.text });
        btn.textContent = '✓ Compartido'; return;
      }
    } catch (e) { if (e && e.name === 'AbortError') { btn.textContent = '📤 Compartir como imagen'; return; } }
    const url = URL.createObjectURL(shareBlob), a = document.createElement('a');
    a.href = url; a.download = 'power-slap-resultado.png'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    btn.textContent = '⬇ Imagen descargada';
  }

  /* ---------- Biblioteca de perfiles / modo carrera ---------- */
  let delArm = null;
  function riskLevel(p) { return p < 15 ? ['Bajo', 0] : p < 35 ? ['Moderado', 1] : p < 60 ? ['Alto', 2] : ['Muy alto', 3]; }
  function refreshAll() { renderForms(); renderCompare(); renderLibrary(); renderCareer(); renderTourney(); renderHof(); }
  function deleteProfile(id) {
    const c0 = CAR.get(id); if (c0) archiveFighters([c0]);
    CAR.remove(id);
    links = links.map((l) => (l === id ? null : l));
    tSel.delete('c:' + id);
    save(); refreshAll();
  }
  function profileCard(c, withCareer) {
    const sd = CAR.suspendedDays(c), br = CAR.brainRisk(c), [rl, rlv] = riskLevel(br), d = c.data;
    const div = SIM.weightDivision ? SIM.weightDivision(d.weight) : null;
    const phys = `${d.sex === 'F' ? 'Femenino' : 'Masculino'} · ${d.age} años · ${fmt(d.height)} cm · ${fmt(d.weight)} kg${div ? ` · 🏷 ${div.label}` : ''} · ${SIM.EXP_LABELS[d.exp]}`;
    const calc = `<div class="calc-line">🧮 <span>Cuello ${fmt(d.neck, 1)} cm</span> · <span>Brazo ${fmt(d.reach, 1)} cm</span> · <span>Mano ${fmt(d.handLen, 1)} cm</span> <em class="calc-tag">calculado</em></div>`;
    return `<div class="ccard ${sd ? 'is-susp' : ''}" data-id="${c.id}">
        <h3><button class="fp-link" type="button" data-fighter-profile="${esc(d.name)}">${esc(d.name)}</button>${(() => { const nk = BC ? BC.normName(d.name) : d.name.toLowerCase().trim(); const mand = getMandatoryChallenger(); return `${BELT && BELT.holderKey === nk ? ' <span class="champ-pill">👑 Campeón</span>' : ''}${INTERIM_BELT && INTERIM_BELT.holderKey === nk ? ' <span class="int-pill">🥈 Interino</span>' : ''}${mand && mand.key === nk ? ' <span class="mand-pill">🎯 Retador obligatorio</span>' : ''}`; })()}</h3><div class="muted" style="font-size:.8rem">${phys}</div>
        ${calc}
        <div class="rec">${c.w}-${c.l}-${c.d} <span class="muted" style="font-size:.8rem;font-weight:600">(V-D-E) · ${c.koW} KO/TKO a favor · ${c.koL} en contra</span></div>
        <div class="st ${sd ? 'lv3' : 'lv0'}">${sd ? `⛔ Baja médica: ${sd} ${sd === 1 ? 'día' : 'días'} (hasta ${CAR.fmtDate(CAR.suspendedUntilTs(c))})` : `✅ Apt${ao(d)} para combatir`}</div>
        ${withCareer ? `<div class="blabel" style="margin-top:8px"><span>Daño actual (se recupera en tiempo real)</span><b>${fmt(c.damage)} %</b></div><div class="mini"><i style="width:${clamp(c.damage, 0, 100)}%;background:${colFor(c.damage)}"></i></div>
        <div class="blabel" style="margin-top:6px"><span>Riesgo de lesión cerebral a largo plazo</span><b class="lv${rlv}">${fmt(br)} % · ${rl}</b></div><div class="mini"><i style="width:${br}%;background:${colFor(br)}"></i></div>
        <div class="muted" style="font-size:.75rem;margin-top:4px">${c.conc} episodios de conmoción · ${c.locs} pérdidas de conciencia · ${c.fightsN} combates · 🧠 SCAT base ${c.scatBase || 93}${CAR.koFear && CAR.koFear(c) > 0 ? ` · 😨 Secuela KO ${CAR.koFear(c)} %` : ''}${c.sisCount > 0 ? ` · <b class="lv3">🚨 Síndrome 2.º impacto (${c.sisCount}×)</b>` : ''}</div>
        ${(() => { const ws = CAR.weakSideStatus ? CAR.weakSideStatus(c) : null; const af = CAR.activeFracturesOf ? CAR.activeFracturesOf(c) : []; const tr = c.train || {}; const trTxt = ['neck', 'tech', 'power', 'chin', 'cardio'].filter((k) => Math.abs(tr[k] || 0) >= 0.05).map((k) => `${({ neck: '🧣', tech: '🎯', power: '💥', chin: '🪨', cardio: '🫁' })[k]}${(tr[k] > 0 ? '+' : '') + Number(tr[k]).toFixed(1)}`).join(' '); const lastC = Array.isArray(c.campHistory) && c.campHistory[0] ? c.campHistory[0] : null; return `<div class="v62-car-meta">${ws ? `<span class="weakside-tag">🎯 Lado débil: <b>${ws.short}</b> (${ws.daysLeft} d)</span>` : ''}${af.map((x) => `<span class="frac-tag">🦴 ${esc(x.short || x.label)} (${x.daysLeft} d)</span>`).join('')}${trTxt ? `<span class="camp-tag">🏋️ ${trTxt}</span>` : ''}${lastC ? `<div class="muted" style="font-size:.73rem;margin-top:3px">🏋️ Último campamento (${esc(lastC.dateStr || '')}): ${esc(lastC.summary)}</div>` : ''}</div>`; })()}` : ''}
        <div class="acts">
          <button class="btn small" data-a="red" type="button" ${sd && withCareer ? 'disabled title="Suspendido"' : ''}>🔴 A esquina roja</button>
          <button class="btn small" data-a="blue" type="button" ${sd && withCareer ? 'disabled title="Suspendido"' : ''}>🔵 A esquina azul</button>
          <button class="btn small ghost" data-a="del" type="button">${delArm === c.id ? '⚠ Pulsa otra vez para borrar' : '🗑 Eliminar'}</button></div>
        ${withCareer ? `<details><summary>Historial médico (${c.history.length})</summary>${c.history.length ? `<ul class="hist">${c.history.map((h) => `<li><b>Día ${h.day}</b> · ${esc(h.res)} vs ${esc(h.opp)} (${esc(h.method)})${h.ctx ? ' · ' + esc(h.ctx) : ''}<br><span class="muted">Daño ${h.dmg} % · suspensión ${h.susp} días${h.inj.length ? ' · ' + esc(h.inj.join(', ')) : ''}</span></li>`).join('')}</ul>` : '<p class="muted">Sin combates todavía.</p>'}</details>` : ''}
        ${withCareer ? `<details><summary>🏋️ Historial de campamentos (${(c.campHistory || []).length})</summary>${(c.campHistory && c.campHistory.length) ? `<ul class="hist">${c.campHistory.slice(0, 8).map((h) => `<li><b>${esc(h.dateStr || '')}</b> · ${esc(h.reason || 'Campamento')}<br><span class="muted">${esc(h.summary || '')}</span></li>`).join('')}</ul>` : '<p class="muted">Sin campamentos completados todavía.</p>'}</details>` : ''}
      </div>`;
  }
  function bindCardActions(scope) {
    $$(scope + ' .ccard, ' + scope + ' .lrow').forEach((el) => {
      const id = el.dataset.id;
      el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
        const a = b.dataset.a, c = CAR.get(id); if (!c) return;
        if (a === 'lock') { CAR.setProtected(id, !c.protected); delArm = null; libMsg(c.protected ? `🔒 «${c.data.name}» protegido: no se borrará al reemplazar la biblioteca.` : `🔓 «${c.data.name}» desprotegido.`); renderLibrary(); renderCareer(); return; }
        if (a === 'del') {
          if (c.protected) { libMsg(`🔒 «${c.data.name}» está protegido. Desbloquea 🔒 para eliminar.`, true); return; }
          if (delArm === id) { delArm = null; deleteProfile(id); libMsg(`🗑 Perfil «${c.data.name}» eliminado.`); }
          else { delArm = id; renderLibrary(); renderCareer(); }
          return;
        }
        delArm = null;
        loadProfileToCorner(id, a === 'red' ? 0 : 1); refreshLibSelects(); show('setup');
      }));
    });
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function libMsg(t, err) {
    $$('.lib-msg').forEach((m) => { m.textContent = t; m.classList.remove('hidden'); m.classList.toggle('err', !!err); });
    clearTimeout(libMsg.t); libMsg.t = setTimeout(() => $$('.lib-msg').forEach((m) => m.classList.add('hidden')), 9000);
  }
  let libFilter = '', libDiv = 'all';
  const fold = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function libRow(c) {
    const d = c.data, sd = CAR.suspendedDays(c);
    const pr = c.protected === true;
    const div = SIM.weightDivision ? SIM.weightDivision(d.weight) : { id: 'libre', label: 'Libre' };
    return `<tr class="lrow ${sd ? 'is-susp' : ''} ${pr ? 'is-prot' : ''}" data-id="${c.id}" data-div="${esc(div.id)}" data-q="${esc(fold(d.name + ' ' + div.label + ' ' + (d.sex === 'F' ? 'femenino mujer' : 'masculino hombre')))}">
      <td class="nm">${pr ? '<span class="prot-badge" title="Perfil protegido">🔒</span> ' : ''}<button class="fp-link" type="button" data-fighter-profile="${esc(d.name)}"><b>${esc(d.name)}</b></button> <span class="div-pill">🏷 ${esc(div.label)}</span></td><td>${d.sex === 'F' ? 'F' : 'M'}</td><td>${d.age}</td><td>${fmt(d.height)}</td><td>${fmt(d.weight, 1)}</td>
      <td class="calc-td">${fmt(d.neck, 1)}</td><td class="calc-td">${fmt(d.reach, 1)}</td><td class="calc-td">${fmt(d.handLen, 1)}</td>
      <td>${c.w}-${c.l}-${c.d}</td><td>${sd ? `<span class="lv3" title="Baja médica en tiempo real hasta ${CAR.fmtDate(CAR.suspendedUntilTs(c))}">⛔ ${sd} d <small class="muted">(${CAR.fmtDate(CAR.suspendedUntilTs(c))})</small></span>` : '<span class="lv0">✅ Apt' + ao(d) + '</span>'}</td>
      <td class="acts-td"><button class="btn small" data-a="red" type="button" title="Poner en la esquina roja">🔴 Roja</button>
        <button class="btn small" data-a="blue" type="button" title="Poner en la esquina azul">🔵 Azul</button>
        <button class="btn small ${pr ? 'prot-on' : 'ghost'}" data-a="lock" type="button" title="${pr ? 'Protegido: no se borra al reemplazar. Pulsa para desbloquear' : 'Proteger este perfil'}" aria-pressed="${pr}">${pr ? '🔒' : '🔓'}</button>
        <button class="btn small ghost" data-a="del" type="button" ${pr ? 'disabled title="Desbloquea 🔒 para eliminar"' : 'title="Eliminar perfil"'}>${delArm === c.id ? '⚠ Confirmar' : '🗑'}</button></td></tr>`;
  }
  function libraryPanelHTML() {
    const list = CAR.list().slice().sort((x, y) => (y.protected === true) - (x.protected === true) || x.data.name.localeCompare(y.data.name, 'es'));
    const np = list.filter((c) => c.protected === true).length;
    return `<div class="panel lib" id="library">
      <div class="car-head"><h2 style="margin:0">💾 Biblioteca de perfiles <span class="muted" style="font-size:.85rem;font-weight:600">(${list.length}${np ? ` · ${np} protegido${np === 1 ? '' : 's'} 🔒` : ''})</span></h2>
        <div class="controls" style="margin:0">
          <button class="btn primary" id="btn-bulk" type="button">📥 Carga masiva</button>
          <button class="btn" data-io="export" type="button">⬇ Exportar JSON</button>
          <button class="btn" data-io="import" type="button">⬆ Importar JSON</button>
        </div></div>
      <p class="muted" style="margin:6px 0 10px">Todos los perfiles que uses en un combate se guardan aquí automáticamente (IndexedDB) y se conservan al cerrar el simulador.
        «📥 Carga masiva» añade muchos luchadores a la vez pegando una lista de Excel o subiendo un CSV. «Exportar JSON» descarga una copia de seguridad; «Importar JSON» la restaura.</p>
      <div class="lib-msg hidden" role="status"></div>
      <div class="io-choice hidden"></div>
      ${list.length ? `<div class="lib-tools"><input type="search" id="lib-search" placeholder="🔎 Buscar por nombre, categoría o sexo…" value="${esc(libFilter)}" autocomplete="off">
          <select id="lib-div" class="bc-sel" aria-label="Filtrar por categoría de peso"><option value="all" ${libDiv === 'all' ? 'selected' : ''}>Todas las categorías</option>${(SIM.DIVISIONS || []).map((dv) => `<option value="${dv.id}" ${libDiv === dv.id ? 'selected' : ''}>🏷 ${dv.label} (${dv.range})</option>`).join('')}</select>
          <span class="muted" id="lib-count"></span></div>
        <div class="lib-table-wrap"><table class="lib-table"><thead><tr><th>Nombre</th><th>Sexo</th><th>Edad</th><th>Altura (cm)</th><th>Peso (kg)</th>
          <th>Cuello <em class="calc-tag">calc.</em></th><th>Brazo <em class="calc-tag">calc.</em></th><th>Mano <em class="calc-tag">calc.</em></th><th>Récord</th><th>Estado</th><th></th></tr></thead>
          <tbody>${list.map(libRow).join('')}</tbody></table></div>`
        : '<div class="empty muted">Todavía no hay perfiles guardados. Rellena una ficha (nombre, sexo, altura y peso) y pulsa «🥊 ¡Empezar combate!», o usa «📥 Carga masiva».</div>'}
    </div>`;
  }
  function applyLibFilter() {
    const q = fold(libFilter.trim()); let n = 0, t = 0;
    $$('#library .lrow').forEach((r) => {
      t++;
      const okQ = !q || r.dataset.q.includes(q);
      const okD = libDiv === 'all' || r.dataset.div === libDiv;
      const ok = okQ && okD;
      r.classList.toggle('hidden', !ok); if (ok) n++;
    });
    const np = CAR.protectedList().length, ps = np ? ` · ${np} protegido${np === 1 ? '' : 's'} 🔒` : '';
    const c = $('#lib-count'); if (c) c.textContent = ((q || libDiv !== 'all') ? `${n} de ${t} perfiles` : `${t} perfiles`) + ps;
  }
  function renderLibrary() {
    const host = $('#library-host'); if (!host) return;
    CAR.syncRealTimeHeal();
    host.innerHTML = libraryPanelHTML();
    bindCardActions('#library-host');
    bindIO('#library-host');
    $('#btn-bulk').addEventListener('click', openBulk);
    const sb = $('#lib-search'); if (sb) sb.addEventListener('input', () => { libFilter = sb.value; applyLibFilter(); });
    const dv = $('#lib-div'); if (dv) dv.addEventListener('change', () => { libDiv = dv.value; applyLibFilter(); });
    applyLibFilter();
  }

  /* ---------- Carga masiva (v3.2) ---------- */
  const BULK = window.PBulk;
  let bulkRes = null;
  const SKIN_NAMES = FACES.SKINS.map((x) => x[0]);
  function bulkGuideHTML() {
    return `<details class="bulk-guide" open><summary>📋 Formato: una línea por luchador</summary>
      <p><b>Obligatorias (3):</b> <code>Nombre, Altura, Peso</code> · <b>Opcionales (en este orden):</b> <code>Edad, Grasa, Fuerza, Menton, Experiencia, Mano, Piel</code></p>
      <ul>
        <li><b>Separador:</b> tabulador (copiar y pegar desde Excel / Google Sheets), punto y coma <code>;</code> (Excel en español) o coma <code>,</code>. Se detecta solo; la fila de cabecera es opcional y se ignora.</li>
        <li><b>Sexo: no hace falta.</b> Se aplica el <b>sexo por defecto</b> elegido arriba (Masculino). Si alguna línea lleva sexo en la 2.ª columna (<code>M</code>/<code>F</code>, Masculino/Femenino, Hombre/Mujer) se respeta.</li>
        <li><b>Altura:</b> en cm (<code>180</code>) o en metros (<code>1,80</code> / <code>1.80</code>). <b>Peso</b> en kg (<code>70,5</code> o <code>70.5</code>). Con coma como separador usa punto decimal.</li>
        <li><b>Texto copiado de webs/plantillas funciona tal cual:</b> líneas como <code>Nombre Muy Largo · 5 P · 1,81 m · 84 kg</code> o <code>Nombre, 26 años · 192 cm · 185 lb</code> se leen solas (altura en m/cm, peso en kg/lb, edad en años). Sin límite de longitud en el nombre.</li>
        <li><b>Fuerza</b> y <b>Menton</b> 1–10 · <b>Experiencia</b> 1–5 · <b>Mano</b> D/I (derecha/izquierda) · <b>Piel</b> 1–6 o ${SKIN_NAMES.join(', ')}.</li>
        <li>Opcionales vacías o no válidas → valores por defecto (y si se salen de rango se ajustan al límite): edad 28, grasa 18 %, fuerza 5, mentón 5, experiencia 3, mano derecha, piel media.</li>
        <li><b>Cuello, brazo y mano se calculan automáticamente</b> a partir de altura, peso y sexo.</li>
      </ul>
      <p class="muted">Ejemplos: <code>Carlos Ruiz;180;85</code> · <code>Luis Martín;1,90;102;30</code> · <code>Iván Soto	190	110	33	22	8	8	5	D	Morena</code> · con sexo: <code>Ana López;F;170;65</code></p></details>`;
  }
  function openBulk() {
    const dlg = $('#bulk-dlg');
    dlg.innerHTML = `<div class="bulk-head"><h2 id="bulk-title">📥 Carga masiva de perfiles</h2><button class="btn ghost small" data-b="close" type="button" aria-label="Cerrar">✖</button></div>
      <div class="bulk-body">
        <div class="bulk-left">
          <div class="bulk-defsex" role="radiogroup" aria-label="Sexo por defecto"><b>Sexo por defecto:</b>
            <label><input type="radio" name="bulk-sex" value="M" checked> ♂ Masculino</label>
            <label><input type="radio" name="bulk-sex" value="F"> ♀ Femenino</label>
            <span class="muted">(para las líneas sin columna Sexo)</span></div>
          ${bulkGuideHTML()}
          <div class="bulk-src">
            <label class="field wide"><span>Pegar lista (texto)</span>
              <textarea id="bulk-text" spellcheck="false" placeholder="Nombre;Altura;Peso;Edad;Grasa;Fuerza;Menton;Experiencia;Mano;Piel&#10;Carlos Ruiz;1,80;85&#10;Luis Martín;175;80;30;15;7;6;4;D;Media"></textarea></label>
            <div class="controls" style="margin:8px 0 0">
              <button class="btn" data-b="file" type="button">📂 Subir archivo CSV</button>
              <button class="btn" data-b="tpl" type="button">⬇ Descargar plantilla CSV</button>
              <button class="btn ghost" data-b="clear" type="button">🧹 Vaciar</button>
              <span class="muted" id="bulk-file"></span>
            </div>
          </div>
        </div>
        <div class="bulk-right">
          <div class="bulk-sum" id="bulk-sum"></div>
          <div class="bulk-prev" id="bulk-prev"></div>
          <div class="bulk-errs" id="bulk-errs"></div>
        </div>
      </div>
      <div class="bulk-foot">
        <div class="bulk-tour" id="bulk-tour">
          <label><input type="checkbox" id="bulk-auto-t" checked> <b>🏆 Crear torneo por eliminatorias automáticamente al guardar</b></label>
          <select id="bulk-t-format" aria-label="Formato del torneo"><option value="single">⚡ Eliminación directa</option><option value="double">🏆 Doble eliminación oficial</option><option value="league">🏅 Liga (todos contra todos + Playoffs Top 4)</option></select>
          <select id="bulk-t-order" aria-label="Cruces"><option value="random">Cruces aleatorios</option><option value="elo">Cabezas de serie (ELO)</option><option value="list">Por orden de lista</option></select>
          <input type="text" id="bulk-edition" value="${esc(defaultEditionName())}" placeholder="Nombre de edición (ej. Edición #1)" aria-label="Nombre de edición del torneo" style="height:34px;padding:0 10px;border-radius:8px;background:#0e121c;color:#fff;border:1px solid rgba(255,255,255,.16);font-size:.84rem;min-width:170px">
          <span class="muted" id="bulk-t-note"></span>
          <div class="bulk-cd-row" id="bulk-cd-row">
            <span class="muted">📅 Inicio torneo (hora peninsular, opcional):</span>
            <input type="date" id="bulk-cd-date" value="${esc((CD && CD.dateStr) || '')}" aria-label="Fecha inicio torneo">
            <input type="time" id="bulk-cd-time" value="${esc((CD && CD.timeStr) || '')}" aria-label="Hora peninsular inicio torneo">
          </div>
        </div>
        <div class="bulk-mode" role="radiogroup" aria-label="Modo de guardado">
          <label><input type="radio" name="bulk-mode" value="append" checked> Añadir a la biblioteca actual</label>
          <label><input type="radio" name="bulk-mode" value="replace"> Reemplazar toda la biblioteca</label>
          <span class="muted" id="bulk-mode-note"></span>
        </div>
        <div class="controls" style="margin:0">
          <button class="btn ghost" data-b="close" type="button">Cancelar</button>
          <button class="btn primary big" id="bulk-save" data-b="save" type="button" disabled>💾 Guardar</button>
        </div>
      </div>
      <div class="bulk-done hidden" id="bulk-done" role="status"></div>`;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    const ta = $('#bulk-text');
    let tmr = null;
    ta.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(runBulk, 150); });
    $$('#bulk-dlg input[name=bulk-mode], #bulk-dlg input[name=bulk-sex], #bulk-auto-t, #bulk-t-order').forEach((r) => r.addEventListener('change', runBulk));
    runBulk();
    ta.focus();
  }
  function bulkMode() { const r = $('#bulk-dlg input[name=bulk-mode]:checked'); return r ? r.value : 'append'; }
  function bulkSex() { const r = $('#bulk-dlg input[name=bulk-sex]:checked'); return r ? r.value : 'M'; }
  function runBulk() {
    const ta = $('#bulk-text'); if (!ta) return;
    bulkRes = BULK.parse(ta.value, { defSex: bulkSex() });
    const { rows, errors } = bulkRes, mode = bulkMode();
    const existing = new Map(CAR.list().map((c) => [c.data.name.trim().toLowerCase(), c]));
    let upd = 0;
    rows.forEach((r) => { const ex = existing.get(r.data.name.trim().toLowerCase()) || null; r.existing = mode === 'append' ? ex : (ex && ex.protected === true ? ex : null); if (r.existing) upd++; });
    const n = rows.length;
    $('#bulk-sum').innerHTML = !n && !errors.length
      ? '<span class="badge">Pega una lista o sube un CSV para ver la vista previa</span>'
      : `<span class="badge ${n ? 'ok' : ''}">${n} listo${n === 1 ? '' : 's'}</span> <span class="badge ${errors.length ? 'bad' : ''}">${errors.length} con errores</span>
         ${bulkRes.header ? '<span class="badge">cabecera ignorada</span>' : ''} ${bulkRes.delims.length ? `<span class="badge">separador: ${bulkRes.delims.join(' + ')}</span>` : ''}
         ${upd ? `<span class="badge warn">${upd} ya existe${upd === 1 ? '' : 'n'}: se actualizará${upd === 1 ? '' : 'n'} sus datos físicos</span>` : ''}`;
    const sk = (i) => SKIN_NAMES[i] || '';
    $('#bulk-prev').innerHTML = n ? `<table class="lib-table bulk-table"><thead><tr><th>Línea</th><th>Nombre</th><th>Sexo</th><th>Altura</th><th>Peso</th>
        <th>Cuello <em class="calc-tag">calc.</em></th><th>Brazo <em class="calc-tag">calc.</em></th><th>Mano <em class="calc-tag">calc.</em></th>
        <th>Edad</th><th>Grasa</th><th>Fuerza</th><th>Mentón</th><th>Exp.</th><th>Mano dom.</th><th>Piel</th><th></th></tr></thead><tbody>
      ${rows.map((r) => { const d = r.data; return `<tr><td class="muted">${r.line}</td><td class="nm"><b>${esc(d.name)}</b></td><td>${d.sex === 'F' ? 'F · Femenino' : 'M · Masculino'}${r.sexGiven ? '' : ' <em class="calc-tag">def.</em>'}</td>
        <td>${fmt(d.height)} cm</td><td>${fmt(d.weight, 1)} kg</td><td class="calc-td">${fmt(d.neck, 1)}</td><td class="calc-td">${fmt(d.reach, 1)}</td><td class="calc-td">${fmt(d.handLen, 1)}</td>
        <td>${d.age}</td><td>${fmt(d.bodyFat, 1)} %</td><td>${d.hand}</td><td>${d.chin}</td><td>${d.exp}</td><td>${d.dom === 'I' ? 'Izquierda' : 'Derecha'}</td><td>${esc(sk(d.skin))}</td>
        <td>${r.existing ? '<span class="lv1">actualiza</span>' : '<span class="lv0">nuevo</span>'}</td></tr>`; }).join('')}</tbody></table>` : '';
    if ((bulkRes.warnings || []).length) {
      $('#bulk-sum').insertAdjacentHTML('beforeend', '<div class="bulk-warnings">' +
        bulkRes.warnings.map((w) => '<div>Línea ' + w.line + ' (' + esc(w.name) + '): ' + esc(w.warning) + '</div>').join('') + '</div>');
    }
    $('#bulk-errs').innerHTML = errors.length ? `<h3>⚠ Líneas con errores (no se guardarán)</h3><ul>${errors.map((e) => `<li><b>Línea ${e.line}:</b> ${esc(e.error)}<br><code>${esc(e.text.slice(0, 120))}</code></li>`).join('')}</ul>` : '';
    const cur = CAR.list().length, prot = CAR.protectedList(), unp = cur - prot.length;
    $('#bulk-mode-note').textContent = mode !== 'replace' ? '' : prot.length
      ? `⚠ Se borrarán los ${unp} perfiles no protegidos. Se conservan protegidos: ${prot.map((c) => '🔒 ' + c.data.name).join(', ')}.`
      : `⚠ Se borrarán los ${cur} perfiles actuales (con su carrera e historial médico).`;
    const btn = $('#bulk-save');
    btn.disabled = !n;
    btn.classList.toggle('danger', mode === 'replace');
    const at = $('#bulk-auto-t'), canT = n >= 2;
    at.disabled = !canT; $('#bulk-t-order').disabled = !canT || !at.checked;
    const bcr = $('#bulk-cd-row'); if (bcr) bcr.classList.toggle('hidden', !canT || !at.checked);
    const autoT = canT && at.checked;
    if (autoT) { const P = Math.pow(2, Math.ceil(Math.log2(n))), B = P - n; $('#bulk-t-note').textContent = `Cuadro de ${P}: ${n - B} en primera ronda${B ? `, ${B} pase${B === 1 ? '' : 's'} directo${B === 1 ? '' : 's'}` : ''} · ${n - 1} combates${T ? ' · sustituye al torneo actual' : ''}`; }
    else $('#bulk-t-note').textContent = canT ? '' : 'Necesitas al menos 2 perfiles válidos para un torneo.';
    btn.textContent = !n ? '💾 Guardar' : autoT ? `🏆 Guardar ${n} perfiles y crear torneo` : `💾 Guardar ${n === 1 ? 'el perfil' : `los ${n} perfiles`}${mode === 'replace' ? ' (reemplazar)' : ''}`;
  }
  async function saveBulk() {
    if (!bulkRes || !bulkRes.rows.length) return;
    const mode = bulkMode(), rows = bulkRes.rows;
    const at = $('#bulk-auto-t'), autoT = rows.length >= 2 && at && at.checked, tOrder = $('#bulk-t-order') ? $('#bulk-t-order').value : 'random', tFmt = $('#bulk-t-format') ? $('#bulk-t-format').value : 'single', bulkEd = $('#bulk-edition') ? $('#bulk-edition').value.trim() : '';
    const bulkCdD = $('#bulk-cd-date') ? $('#bulk-cd-date').value : '', bulkCdT = $('#bulk-cd-time') ? $('#bulk-cd-time').value : '';
    const st = CAR.snapshot();
    const keep = st.fighters.filter((c) => c.protected === true);
    if (mode === 'replace') archiveFighters(st.fighters.filter((c) => c.protected !== true));
    let fightersList = mode === 'replace' ? keep : st.fighters;
    const byName = new Map(fightersList.map((c) => [c.data.name.trim().toLowerCase(), c]));
    let added = 0, updated = 0; const imported = [];
    rows.forEach((r) => {
      const k = r.data.name.trim().toLowerCase(), ex = byName.get(k);
      if (ex) { ex.data = norm(r.data); updated++; imported.push(ex.id); } // si está protegido conserva protected, carrera e historial
      else { const c = newProfile(r.data); c.created = st.day || 1; fightersList.push(c); byName.set(k, c); added++; imported.push(c.id); }
    });
    const t0 = performance.now();
    CAR.load({ day: mode === 'replace' && !keep.length ? 1 : st.day, fighters: fightersList });
    if (mode === 'replace') {
      const keptIds = new Set(keep.map((c) => c.id));
      links = links.map((id) => (id && keptIds.has(id) ? id : null)); fighters = fighters.map((f, i) => (links[i] ? dataToDraft(CAR.get(links[i]).data) : emptyDraft()));
      T = null; tSel.clear(); saveT();
      // historial de combates: se conserva el de los perfiles protegidos
      const oldF = keptIds.size ? await DB.getAll('fights').catch(() => []) : [];
      await DB.clearFights().catch(() => {});
      for (const f of oldF || []) if (f && f.fighters && f.fighters.some((x) => x && keptIds.has(x.id))) await Promise.resolve(DB.addFight(f)).catch(() => {});
    } else links = links.map((id) => (id && CAR.get(id) ? id : null));
    await DB.saveCareer(CAR.snapshot()); // una sola transacción para todos los perfiles
    window.__psim.lastBulkMs = Math.round(performance.now() - t0);
    save(); libFilter = ''; refreshAll();
    const msg = mode === 'replace'
      ? `✅ Biblioteca reemplazada: ${plural(added, 'perfil guardado', 'perfiles guardados')}.${keep.length ? ` Se conservan protegidos: ${keep.map((c) => '🔒 ' + c.data.name).join(', ')}.` : ''}`
      : `✅ Carga masiva completada: ${plural(added, 'perfil nuevo', 'perfiles nuevos')}${updated ? ` y ${plural(updated, 'perfil actualizado', 'perfiles actualizados')}` : ''}.`;
    closeBulk();
    if (autoT) {
      const allImp = imported.map((id) => CAR.get(id)).filter(Boolean);
      const excluded = allImp.filter((c) => CAR.suspendedDays(c) > 0);
      const eligible = allImp.filter((c) => CAR.suspendedDays(c) === 0).map((c) => ({ name: c.data.name, data: norm(c.data), careerId: c.id }));
      const exclTxt = excluded.length
        ? `⛔ Excluidos del torneo por baja médica: ${excluded.map((c) => `${c.data.name} (${CAR.suspendedDays(c)} d, hasta ${CAR.fmtDate(CAR.suspendedUntilTs(c))})`).join(', ')}.`
        : '';
      if (eligible.length < 2) {
        tNotice = exclTxt;
        libMsg(`${msg} ⚠ No se pudo crear el torneo: quedan menos de 2 luchadores aptos. ${exclTxt}`, true);
        const lib = $('#library'); if (lib) lib.scrollIntoView({ block: 'start' });
        return;
      }
      tNotice = exclTxt;
      createTourneyFrom(eligible, tOrder, bulkEd, tFmt);
      if (bulkCdD && bulkCdT) setCountdown(bulkCdD, bulkCdT, (CD && CD.title) || '');
      try { await DB.setMeta('tournament', T); } catch (e) { /* ignorar */ }
      libMsg(msg + ` 🏆 Torneo de ${eligible.length} creado.` + (exclTxt ? ' ' + exclTxt : ''));
      show('tourney');
      return;
    }
    libMsg(msg);
    const lib = $('#library'); if (lib) lib.scrollIntoView({ block: 'start' });
  }
  function closeBulk() { const d = $('#bulk-dlg'); if (d.open && d.close) d.close(); else d.removeAttribute('open'); }
  function bulkTemplate() {
    const blob = new Blob([BULK.templateCSV()], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'plantilla-luchadores-power-slap.csv'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  async function bulkFile(file) {
    if (!file) return;
    let txt = '';
    try {
      const buf = await file.arrayBuffer();
      txt = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch (e) {
      try { txt = new TextDecoder('windows-1252').decode(await file.arrayBuffer()); } catch (e2) { $('#bulk-file').textContent = '❌ No se pudo leer el archivo.'; return; }
    }
    $('#bulk-text').value = txt.replace(/^\uFEFF/, '');
    $('#bulk-file').textContent = `📄 ${file.name} cargado`;
    runBulk();
  }
  $('#bulk-dlg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-b]'); if (!b) return;
    const a = b.dataset.b;
    if (a === 'close') closeBulk();
    else if (a === 'tpl') bulkTemplate();
    else if (a === 'file') { const i = $('#bulk-file-in'); i.value = ''; i.click(); }
    else if (a === 'clear') { $('#bulk-text').value = ''; $('#bulk-file').textContent = ''; runBulk(); }
    else if (a === 'save') saveBulk();
  });
  $('#bulk-file-in').addEventListener('change', (e) => bulkFile(e.target.files && e.target.files[0]));
  function renderCareer() {
    CAR.syncRealTimeHeal();
    const list = CAR.list();
    $('#career').innerHTML = `<div class="panel car-head"><div><div class="muted">Calendario de carrera</div><div class="day">📅 Día ${CAR.day}</div></div>
        <div class="controls" style="margin:0"><button class="btn" id="rest7" type="button">😴 Descansar 7 días</button><button class="btn" id="rest30" type="button">🏖 Descansar 30 días</button>
          <button class="btn" data-io="export" type="button">⬇ Exportar JSON</button><button class="btn" data-io="import" type="button">⬆ Importar JSON</button></div></div>
      <div class="lib-msg hidden" role="status"></div><div class="io-choice hidden"></div>
      <div class="panel"><p class="muted" style="margin:0">Cada perfil de tu biblioteca tiene su carrera: récord, daño residual y historial médico. El daño pasa de un combate a otro y <b>se recupera automáticamente en tiempo real</b> según el calendario real (curva exponencial, ~21 días), hasta su parte crónica, que depende de las conmociones y KO sufridos. Las <b>bajas médicas también cuentan en tiempo real</b>. Los botones de descanso adelantan la recuperación del daño, pero no acortan la baja médica. Puedes ver todas las bajas activas en «🏅 Salón de la Fama».</p></div>
      ${list.length ? `<div class="car-grid">${list.map((c) => profileCard(c, true)).join('')}</div>` : '<div class="panel empty">Todavía no hay perfiles guardados. Créalos rellenando las fichas en la pestaña Competidores.</div>'}`;
    $('#rest7').addEventListener('click', () => { CAR.rest(7); renderCareer(); renderForms(); });
    $('#rest30').addEventListener('click', () => { CAR.rest(30); renderCareer(); renderForms(); });
    bindCardActions('#career');
    bindIO('#career');
  }

  /* ---------- Exportar / importar JSON ---------- */
  const BACKUP_FORMAT = 'power-slap-sim-backup';
  async function exportBackup() {
    const fights = await DB.getAll('fights').catch(() => []);
    const data = {
      format: BACKUP_FORMAT, version: 3, exportedAt: new Date().toISOString(),
      career: CAR.snapshot(),
      fights: fights || [],
      corners: { f: fighters.map((f) => { const o = {}; CORNER_KEYS.forEach((k) => { o[k] = f[k]; }); o._r = f._r; return o; }), l: links.slice() },
      tournament: T,
      hof: HOF,
      hofArchive: HOFA,
      medSusp: CAR.medSuspSnapshot(),
      tourneyCountdown: CD,
      reigningBelt: BELT,
      interimBelt: INTERIM_BELT,
      h2h: H2H,
      elo: ELO,
      records: RECORDS
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const d = new Date(), pad = (n) => String(n).padStart(2, '0');
    const fname = `power-slap-perfiles-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = fname; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    libMsg(`⬇ Copia de seguridad descargada (${fname}): ${plural(data.career.fighters.length, 'perfil', 'perfiles')}, ${plural(data.fights.length, 'combate', 'combates')} en el historial.`);
    return fname;
  }
  function validateBackup(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return 'El archivo no contiene una copia de seguridad de Power Slap Sim.';
    if (obj.format !== BACKUP_FORMAT) return 'El archivo no es una copia de seguridad de Power Slap Sim (falta el identificador «' + BACKUP_FORMAT + '»).';
    if (!isFinite(+obj.version) || +obj.version < 3) return 'Versión de copia no compatible (' + esc(String(obj.version)) + ').';
    if (!obj.career || typeof obj.career !== 'object' || !Array.isArray(obj.career.fighters)) return 'La copia no contiene la lista de perfiles.';
    for (let i = 0; i < obj.career.fighters.length; i++) {
      const c = obj.career.fighters[i];
      if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !c.id || !c.data || typeof c.data !== 'object') return `El perfil nº ${i + 1} de la copia no es válido.`;
      if (typeof c.data.name !== 'string') return `El perfil nº ${i + 1} de la copia no tiene nombre.`;
    }
    if (obj.fights != null && !Array.isArray(obj.fights)) return 'El historial de combates de la copia no es válido.';
    return null;
  }
  const NUM_FIELDS = ['w', 'l', 'd', 'koW', 'koL', 'fightsN', 'damage', 'conc', 'locs', 'totalDamage', 'maxForce', 'maxG', 'streak', 'maxStreak', 'titles', 'suspendedUntil', 'suspendedUntilTs', 'created'];
  function cleanProfile(c) {
    const o = { id: String(c.id).slice(0, 40), data: norm(c.data), history: Array.isArray(c.history) ? c.history.filter((h) => h && typeof h === 'object').slice(0, 50).map((h) => Object.assign({}, h, { inj: Array.isArray(h.inj) ? h.inj : [] })) : [] };
    NUM_FIELDS.forEach((k) => { o[k] = isFinite(+c[k]) ? +c[k] : 0; });
    if (typeof c.protected === 'boolean') o.protected = c.protected;
    if (c.train && typeof c.train === 'object') o.train = Object.assign({ neck: 0, tech: 0, power: 0, chin: 0, cardio: 0 }, c.train);
    if (Array.isArray(c.campHistory)) o.campHistory = c.campHistory.slice(0, 20);
    if (isFinite(+c.lastCampTs)) o.lastCampTs = +c.lastCampTs;
    if (isFinite(+c.lastFightTs)) o.lastFightTs = +c.lastFightTs;
    if (isFinite(+c.lastConcTs)) o.lastConcTs = +c.lastConcTs;
    if (isFinite(+c.scatBase)) o.scatBase = +c.scatBase;
    if (isFinite(+c.sisCount)) o.sisCount = +c.sisCount;
    if (isFinite(+c.sisDate)) o.sisDate = +c.sisDate;
    if (typeof c.sisDateStr === 'string') o.sisDateStr = c.sisDateStr;
    if (Array.isArray(c.activeFractures)) o.activeFractures = c.activeFractures.slice(0, 12);
    if (Array.isArray(c.fractureHistory)) o.fractureHistory = c.fractureHistory.slice(0, 30);
    if (c.weakSide && typeof c.weakSide === 'object') o.weakSide = cp(c.weakSide);
    return o;
  }
  function cleanFight(f) { return f && typeof f === 'object' && typeof f.id === 'string' ? f : null; }
  async function applyImport(obj, mode) {
    const incoming = obj.career.fighters.map(cleanProfile);
    const cur = CAR.snapshot();
    let added = 0, updated = 0, state;
    if (mode === 'replace') {
      state = { day: isFinite(+obj.career.day) && +obj.career.day >= 1 ? +obj.career.day : 1, fighters: incoming };
      added = incoming.length;
      await DB.clearFights().catch(() => {});
      await DB.putFights((obj.fights || []).map(cleanFight).filter(Boolean)).catch(() => {});
      links = [null, null];
      if (obj.corners && Array.isArray(obj.corners.f) && obj.corners.f.length === 2) {
        fighters = obj.corners.f.map(restoreDraft);
        links = (obj.corners.l || [null, null]).slice(0, 2);
      }
      T = obj.tournament && typeof obj.tournament === 'object' ? upgradeT(obj.tournament) : null;
      if (Array.isArray(obj.hof)) HOF = obj.hof.slice(0, 500);
      if (obj.hofArchive && typeof obj.hofArchive === 'object') HOFA = Object.assign({}, obj.hofArchive);
      if (obj.medSusp && typeof obj.medSusp === 'object') CAR.loadMedSusp(obj.medSusp);
      CD = obj.tourneyCountdown && typeof obj.tourneyCountdown === 'object' && isFinite(+obj.tourneyCountdown.targetTs) ? obj.tourneyCountdown : null;
      BELT = obj.reigningBelt && typeof obj.reigningBelt === 'object' ? obj.reigningBelt : null;
      INTERIM_BELT = obj.interimBelt && typeof obj.interimBelt === 'object' ? obj.interimBelt : null;
      H2H = obj.h2h && typeof obj.h2h === 'object' ? Object.assign({}, obj.h2h) : {};
      ELO = obj.elo && typeof obj.elo === 'object' ? Object.assign({}, obj.elo) : {};
      RECORDS = obj.records && typeof obj.records === 'object' ? Object.assign({}, obj.records) : (HOFM ? HOFM.emptyRecords() : {});
    } else {
      const byId = new Map(cur.fighters.map((c) => [c.id, c]));
      incoming.forEach((c) => { if (byId.has(c.id)) { byId.set(c.id, c); updated++; } else { byId.set(c.id, c); added++; } });
      state = { day: Math.max(cur.day || 1, +obj.career.day || 1), fighters: [...byId.values()] };
      const have = new Set((await DB.getAll('fights').catch(() => [])).map((f) => f.id));
      await DB.putFights((obj.fights || []).map(cleanFight).filter(Boolean).filter((f) => !have.has(f.id))).catch(() => {});
    }
    CAR.load(state);
    // recalcular derivados de todos los perfiles importados
    CAR.list().forEach((c) => { c.data = norm(c.data); });
    CAR.touch();
    links = links.map((id) => (id && CAR.get(id) ? id : null));
    links.forEach((id, i) => { if (id) fighters[i] = dataToDraft(CAR.get(id).data); });
    if (mode !== 'replace' && obj.medSusp && typeof obj.medSusp === 'object') { const curM = CAR.medSuspSnapshot(); Object.keys(obj.medSusp).forEach((k) => { const e = obj.medSusp[k]; if (e && (!curM[k] || (+e.suspendedUntilTs || 0) > (+curM[k].suspendedUntilTs || 0))) curM[k] = e; }); CAR.loadMedSusp(curM); }
    if (mode !== 'replace' && obj.hofArchive && typeof obj.hofArchive === 'object') Object.keys(obj.hofArchive).forEach((k) => { const a = obj.hofArchive[k]; if (a && (!HOFA[k] || (a.fightsN || 0) > (HOFA[k].fightsN || 0))) HOFA[k] = a; });
    if (mode !== 'replace' && Array.isArray(obj.hof)) { const haveH = new Set(HOF.map((x) => x.id)); obj.hof.forEach((x) => { if (x && x.id && !haveH.has(x.id)) HOF.push(x); }); }
    DB.setMeta('medSusp', CAR.medSuspSnapshot()).catch(() => {});
    if (mode !== 'replace' && !CD && obj.tourneyCountdown && isFinite(+obj.tourneyCountdown.targetTs)) CD = obj.tourneyCountdown;
    if (mode !== 'replace' && obj.reigningBelt && typeof obj.reigningBelt === 'object' && (!BELT || (+obj.reigningBelt.wonAt || 0) > (+BELT.wonAt || 0))) BELT = obj.reigningBelt;
    if (mode !== 'replace' && obj.interimBelt && typeof obj.interimBelt === 'object' && (!INTERIM_BELT || (+obj.interimBelt.wonAt || 0) > (+INTERIM_BELT.wonAt || 0))) INTERIM_BELT = obj.interimBelt;
    if (mode !== 'replace' && obj.h2h && typeof obj.h2h === 'object') Object.keys(obj.h2h).forEach((k) => { const e = obj.h2h[k]; if (e && (!H2H[k] || (+e.total || 0) > (+H2H[k].total || 0))) H2H[k] = e; });
    if (mode !== 'replace' && obj.elo && typeof obj.elo === 'object') Object.keys(obj.elo).forEach((k) => { const e = obj.elo[k]; if (e && (!ELO[k] || (+e.matches || 0) > (+ELO[k].matches || 0))) ELO[k] = e; });
    if (mode !== 'replace' && obj.records && typeof obj.records === 'object') RECORDS = Object.assign({}, RECORDS, obj.records);
    refreshRecordsFromState();
    dedupeHof(); migrateSuperfightBelt();
    saveElo(); saveBelt(); saveInterimBelt(); saveH2H(); saveCd(); saveHof(); saveHofA(); saveT(); save(); tickCountdown();
    refreshAll();
    return { added, updated, total: incoming.length };
  }
  function restoreDraft(o) {
    const d = emptyDraft();
    if (o && typeof o === 'object') {
      CORNER_KEYS.forEach((k) => { if (!isEmptyVal(o[k])) d[k] = o[k]; });
      if (o._r && typeof o._r === 'object') d._r = { hand: !!o._r.hand, chin: !!o._r.chin };
    }
    applyDerived(d);
    return d;
  }
  async function handleImportFile(file) {
    if (!file) return;
    let text;
    try { text = await file.text(); } catch (e) { libMsg('❌ No se pudo leer el archivo.', true); return; }
    let obj;
    try { obj = JSON.parse(text); } catch (e) { libMsg(`❌ «${file.name}» no es un archivo JSON válido. No se ha importado nada.`, true); return; }
    const err = validateBackup(obj);
    if (err) { libMsg('❌ ' + err + ' No se ha importado nada.', true); return; }
    const n = obj.career.fighters.length, cur = CAR.list().length;
    $$('.io-choice').forEach((box) => {
      box.classList.remove('hidden');
      box.innerHTML = `<b>📥 Importar «${esc(file.name)}»</b>: ${plural(n, 'perfil', 'perfiles')} en la copia. Ahora tienes ${plural(cur, 'perfil guardado', 'perfiles guardados')}.
        <div class="controls" style="margin:8px 0 0">
          <button class="btn primary" data-imp="merge" type="button">➕ Combinar (añadir y actualizar)</button>
          <button class="btn" data-imp="replace" type="button">♻ Reemplazar todo</button>
          <button class="btn ghost" data-imp="cancel" type="button">Cancelar</button></div>
        <small class="muted">Combinar: conserva tus perfiles y añade los de la copia (si un perfil existe en ambos, se usa el de la copia). Reemplazar: borra tus perfiles e historial y deja solo los de la copia.</small>`;
      box.querySelectorAll('[data-imp]').forEach((b) => b.addEventListener('click', async () => {
        const mode = b.dataset.imp;
        $$('.io-choice').forEach((x) => { x.classList.add('hidden'); x.innerHTML = ''; });
        if (mode === 'cancel') { libMsg('Importación cancelada.'); return; }
        try {
          const r = await applyImport(obj, mode);
          libMsg(mode === 'replace'
            ? `✅ Importación completada (reemplazar): ${plural(r.total, 'perfil importado', 'perfiles importados')}.`
            : `✅ Importación completada (combinar): ${plural(r.added, 'perfil nuevo', 'perfiles nuevos')} y ${plural(r.updated, 'perfil actualizado', 'perfiles actualizados')}.`);
        } catch (e) { console.error(e); libMsg('❌ Error al importar: ' + (e && e.message || e), true); }
      }));
    });
  }
  function bindIO(scope) {
    $$(scope + ' [data-io=export]').forEach((b) => b.addEventListener('click', () => exportBackup()));
    $$(scope + ' [data-io=import]').forEach((b) => b.addEventListener('click', () => { const inp = $('#import-file'); inp.value = ''; inp.click(); }));
  }
  $('#import-file').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; handleImportFile(f); });

  /* ---------- Salón de la Fama (v4.0) + Cinturón vigente y H2H (v4.9) ---------- */
  let HOF = [];
  let HOFA = {}; // archivo permanente de estadísticas por luchador (id → ficha)
  let BELT = null; // cinturón de campeón vigente (persiste en meta.reigningBelt)
  let INTERIM_BELT = null; // v6.0: cinturón interino (persiste en meta.interimBelt)
  const INTERIM_SUSP_DAYS = 60;
  let H2H = {}; // historial permanente de revanchas (persiste en meta.h2h)
  let ELO = {}; // ranking ELO Libra por Libra (persiste en meta.elo)
  let RECORDS = HOFM ? HOFM.emptyRecords() : {}; // vitrina permanente de récords absolutos (meta.records)
  let hofSort = { key: 'titles', dir: 'desc' }, hofFilter = 'all', hofClearArm = false, medClearArm = false;
  const saveHof = () => { DB.setMeta('hof', HOF).catch(() => {}); };
  const saveHofA = () => { DB.setMeta('hofArchive', HOFA).catch(() => {}); };
  const saveBelt = () => { DB.setMeta('reigningBelt', BELT).catch(() => {}); };
  const saveInterimBelt = () => { DB.setMeta('interimBelt', INTERIM_BELT).catch(() => {}); };

  // v6.0: Retador obligatorio (#1 ELO no protegido y distinto del campeón vigente) + Top 2 para interino
  function rankedContenders(excludeChamp, onlyApt) {
    const nn = (x) => (BC ? BC.normName(x) : String(x || '').toLowerCase().trim());
    const beltKey = BELT && BELT.holderKey ? BELT.holderKey : null;
    return CAR.list()
      .filter((c) => c && c.data && c.protected !== true && (!excludeChamp || !beltKey || nn(c.data.name) !== beltKey) && (!onlyApt || CAR.suspendedDays(c) === 0))
      .map((c) => ({ id: c.id, key: nn(c.data.name), name: c.data.name, car: c, elo: ELOM ? ELOM.getRating(ELO, c.data.name) : 1000, suspDays: CAR.suspendedDays(c) }))
      .sort((a, b) => (b.elo - a.elo) || ((b.car.w || 0) - (a.car.w || 0)) || a.name.localeCompare(b.name, 'es'));
  }
  function getMandatoryChallenger() {
    const list = rankedContenders(true, false);
    return list.length ? list[0] : null;
  }
  function getTopTwoContenders() {
    return rankedContenders(true, true).slice(0, 2);
  }
  function holderSuspDays(beltObj) {
    if (!beltObj || !beltObj.holderName) return 0;
    const nn = (x) => (BC ? BC.normName(x) : String(x || '').toLowerCase().trim());
    const c = CAR.list().find((x) => x && x.data && nn(x.data.name) === nn(beltObj.holderName));
    return c ? CAR.suspendedDays(c) : CAR.suspendedDaysByName(beltObj.holderName);
  }
  function beltExtraOpts(withActions) {
    return {
      interim: INTERIM_BELT,
      champSuspDays: holderSuspDays(BELT),
      interimSuspDays: holderSuspDays(INTERIM_BELT),
      mandatory: getMandatoryChallenger(),
      topTwo: getTopTwoContenders(),
      actions: withActions !== false
    };
  }
  function bindBeltButtons(scope) {
    const bInt = $(scope + ' #btn-interim-fight');
    if (bInt) bInt.addEventListener('click', startInterimFight);
    const bUni = $(scope + ' #btn-unify-fight');
    if (bUni) bUni.addEventListener('click', startUnificationFight);
  }
  function startInterimFight() {
    const top2 = getTopTwoContenders();
    if (top2.length < 2) { flashMsg('Se necesitan al menos 2 luchadores aptos (no protegidos) para el cinturón interino.', true); return; }
    AUD.unlock();
    const [A, B] = top2;
    const aData = norm(A.car.data), bData = norm(B.car.data);
    const init = [{ damage: A.car.damage || 0 }, { damage: B.car.damage || 0 }];
    const opt = {
      a: aData, b: bData, rounds: 5, init, mustWin: true,
      ctx: { mode: 'interim', label: `🥈 Combate por el cinturón interino · ${A.name} vs ${B.name}`, careerIds: [A.id, B.id] }
    };
    if (BC) {
      openFaceOff({ a: aData, b: bData, carA: A.car, carB: B.car, init, rounds: 5, label: '🥈 CINTURÓN INTERINO · #1 vs #2 ELO', isInterim: true, onGo: () => beginFight(opt) });
    } else beginFight(opt);
  }
  function startUnificationFight() {
    if (!BELT || !INTERIM_BELT) return;
    const nn = (x) => (BC ? BC.normName(x) : String(x || '').toLowerCase().trim());
    const cA = CAR.list().find((x) => x && x.data && nn(x.data.name) === BELT.holderKey);
    const cB = CAR.list().find((x) => x && x.data && nn(x.data.name) === INTERIM_BELT.holderKey);
    if (!cA || !cB) { flashMsg('Ambos campeones deben estar en la biblioteca para unificar el cinturón.', true); return; }
    if (CAR.suspendedDays(cA) > 0 || CAR.suspendedDays(cB) > 0) { flashMsg('Ambos campeones deben tener el alta médica para la pelea de unificación.', true); return; }
    AUD.unlock();
    const aData = norm(cA.data), bData = norm(cB.data);
    const init = [{ damage: cA.damage || 0 }, { damage: cB.damage || 0 }];
    const opt = {
      a: aData, b: bData, rounds: 5, init, mustWin: true,
      ctx: { mode: 'unification', label: `👑 Pelea de unificación · ${cA.data.name} vs 🥈 ${cB.data.name}`, careerIds: [cA.id, cB.id] }
    };
    if (BC) {
      openFaceOff({ a: aData, b: bData, carA: cA, carB: cB, init, rounds: 5, label: '👑 UNIFICACIÓN DE TÍTULOS · 5 RONDAS', isUnification: true, onGo: () => beginFight(opt) });
    } else beginFight(opt);
  }
  function interimFightResult(ev) {
    const r = ev.result, wIdx = r.winner === 1 ? 1 : 0;
    const ids = fightCtx.careerIds || [];
    ids.forEach((cid, i) => {
      if (cid && CAR.get(cid)) CAR.applyFight(cid, ev.summary[i], r, i, sim.fighters[1 - i].name, 'Combate por el cinturón interino');
    });
    const wId = ids[wIdx], wCar = wId ? CAR.get(wId) : null;
    if (wCar) CAR.addTitle(wCar.id);
    if (BC) {
      INTERIM_BELT = BC.updateBelt(INTERIM_BELT, {
        winnerName: sim.fighters[wIdx].name, loserName: sim.fighters[1 - wIdx].name,
        isProtected: !!(wCar && wCar.protected), sex: sim.fighters[wIdx].sex,
        method: r.method || 'Interino', ts: Date.now(), reason: 'Cinturón interino (#1 vs #2 ELO)'
      });
      INTERIM_BELT.interim = true;
      saveInterimBelt();
    }
    HOF.push({
      id: 'hi' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      ts: Date.now(), size: 2, editionName: 'Combate por el cinturón interino', interim: true,
      champion: sim.fighters[wIdx].name, championId: wId || null, runnerUp: sim.fighters[1 - wIdx].name, thirdPlace: null, awards: null, challenge: null
    });
    saveHof(); refreshRecordsFromState();
    renderTourney(); renderHof(); renderLibrary(); renderCareer();
  }
  function unificationFightResult(ev) {
    const r = ev.result, wIdx = r.winner === 1 ? 1 : 0;
    const ids = fightCtx.careerIds || [];
    ids.forEach((cid, i) => {
      if (cid && CAR.get(cid)) CAR.applyFight(cid, ev.summary[i], r, i, sim.fighters[1 - i].name, 'Pelea de unificación de títulos');
    });
    const wId = ids[wIdx], wCar = wId ? CAR.get(wId) : null;
    if (wCar) CAR.addTitle(wCar.id);
    if (BC) {
      const prevUnifs = (BELT && BELT.unifications) || 0;
      BELT = BC.updateBelt(BELT, {
        winnerName: sim.fighters[wIdx].name, loserName: sim.fighters[1 - wIdx].name,
        isProtected: !!(wCar && wCar.protected), sex: sim.fighters[wIdx].sex,
        method: r.method || 'Unificación', ts: Date.now(), reason: 'Unificación de títulos'
      });
      BELT.unifications = prevUnifs + 1;
      INTERIM_BELT = null;
      saveBelt(); saveInterimBelt();
    }
    HOF.push({
      id: 'hu' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      ts: Date.now(), size: 2, editionName: 'Pelea de unificación', unification: true,
      champion: sim.fighters[wIdx].name, championId: wId || null, runnerUp: sim.fighters[1 - wIdx].name, thirdPlace: null, awards: null, challenge: null
    });
    saveHof(); refreshRecordsFromState();
    renderTourney(); renderHof(); renderLibrary(); renderCareer();
  }
  const saveH2H = () => { DB.setMeta('h2h', H2H).catch(() => {}); };
  const saveElo = () => { DB.setMeta('elo', ELO).catch(() => {}); };
  const saveRecords = () => { DB.setMeta('records', RECORDS).catch(() => {}); };
  function refreshRecordsFromState() {
    if (!HOFM) return;
    RECORDS = HOFM.updateRecordsFromState(RECORDS, CAR.list(), HOFA, HOF, BELT, CAR.medSuspSnapshot());
    saveRecords();
  }
  const defaultEditionName = () => `Edición #${HOF.length + 1}`;
  // Archiva (o actualiza) las fichas de quienes han combatido o tienen títulos
  function archiveFighters(list, persist) {
    let ch = false;
    (list || []).forEach((c) => { const snap = HOFM && HOFM.snapshotFighter(c); if (snap) { HOFA[snap.id] = snap; ch = true; } });
    if (ch && persist !== false) saveHofA();
    return ch;
  }
  function renderHof() {
    const host = $('#hof'); if (!host || !HOFM) return;
    CAR.syncRealTimeHeal();
    archiveFighters(CAR.list());
    const bEx = beltExtraOpts(true);
    const beltHtml = BC ? BC.beltCardHTML(BELT, BELT ? 'El campeón es siempre quien gana el torneo entero. La superpelea contra el perfil protegido es una exhibición y no cambia ningún cinturón.' : '', bEx) : '';
    host.innerHTML = beltHtml + HOFM.renderHofHTML(CAR.list(), HOF, hofSort.key, hofSort.dir, HOFA, hofFilter, hofClearArm, CAR.activeMedSusp(), medClearArm, ELO, RECORDS, { belt: BELT, interim: INTERIM_BELT, mandatory: bEx.mandatory });
    bindBeltButtons('#hof');
    $$('#hof [data-hf]').forEach((b) => b.addEventListener('click', () => { hofFilter = b.dataset.hf; hofClearArm = false; renderHof(); }));
    const hc = $('#hof-clear');
    if (hc) hc.addEventListener('click', () => {
      if (!hofClearArm) { hofClearArm = true; medClearArm = false; renderHof(); return; }
      hofClearArm = false; HOF = []; HOFA = {}; saveHof(); saveHofA();
      if (T) { T.hofId = T.hofId || 'cleared'; saveT(); }
      renderHof();
    });
    const mc = $('#hof-med-clear');
    if (mc) mc.addEventListener('click', () => {
      if (!medClearArm) { medClearArm = true; hofClearArm = false; renderHof(); return; }
      medClearArm = false; CAR.clearMedSusp(); refreshAll();
    });
    $$('#hof .hof-sort').forEach((th) => th.addEventListener('click', () => {
      const k = th.dataset.sort;
      if (hofSort.key === k) hofSort.dir = hofSort.dir === 'desc' ? 'asc' : 'desc';
      else { hofSort.key = k; hofSort.dir = k === 'name' ? 'asc' : 'desc'; }
      renderHof();
    }));
  }
  // Identificador estable del torneo (los antiguos sin id reciben uno determinista)
  function tourneyKey(t) {
    if (!t) return null;
    if (!t.id) {
      const champ = t.champion != null ? t.entrants[t.champion] : null;
      const fm = t.rounds && t.rounds[t.rounds.length - 1] && t.rounds[t.rounds.length - 1][0];
      t.id = 'tk-' + [t.size, t.created || '', champ ? (champ.careerId || champ.name) : '', fm && fm.seed != null ? fm.seed : ''].join('-');
    }
    return t.id;
  }
  function tourneyFacts(t) {
    const champ = t.entrants[t.champion];
    if (t.format === 'double' || t.format === 'league') {
      const runner = t.runnerUp != null && t.runnerUp !== 'BYE' ? t.entrants[t.runnerUp] : null;
      return { champ, runner };
    }
    const fm = t.rounds[t.rounds.length - 1][0];
    const ri = fm ? (fm.a === t.champion ? fm.b : fm.a) : null;
    return { champ, runner: ri != null ? t.entrants[ri] : null };
  }
  function finalizeTourney() {
    if (!T || T.champion == null) return;
    let dirty = false;
    if (!T.awards && HOFM) { T.awards = HOFM.computeAwards(T); dirty = true; }
    const tid = tourneyKey(T);
    if (!T.hofId || !HOF.some((h) => h.id === T.hofId)) {
      const { champ, runner } = tourneyFacts(T);
      const existing = HOF.find((h) => h.tourneyId === tid) || (T.hofId ? null : null);
      if (existing) { T.hofId = existing.id; dirty = true; }
      else if (!T.hofId) {
        if (champ && champ.careerId && CAR.get(champ.careerId)) CAR.addTitle(champ.careerId);
        const thirdEnt = T.thirdPlace != null ? T.entrants[T.thirdPlace] : (T.thirdMatch && T.thirdMatch.winner != null ? T.entrants[T.thirdMatch.winner] : null);
        const entry = {
          id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), tourneyId: tid,
          ts: Date.now(), size: T.size, editionName: T.editionName || '',
          champion: champ ? champ.name : '—', championId: champ ? champ.careerId : null,
          runnerUp: runner ? runner.name : '—', thirdPlace: thirdEnt ? thirdEnt.name : null,
          awards: T.awards || null, challenge: T.challenge || null
        };
        T.hofId = entry.id; HOF.push(entry); saveHof(); dirty = true;
      }
    }
    if (BC && !T.beltApplied) {
      const { champ, runner } = tourneyFacts(T);
      if (champ) {
        const fm = T.format === 'league' ? (T.playoffs && T.playoffs.fin) : T.format === 'double' ? (T.gfReset && T.gfReset.active && T.gfReset.done ? T.gfReset : T.gf) : (T.rounds[T.rounds.length - 1] && T.rounds[T.rounds.length - 1][0]);
        const carC = champ.careerId ? CAR.get(champ.careerId) : null;
        const champKey = BC.normName(champ.name);
        const cSusp = holderSuspDays(BELT);
        const isInterimTourney = !!(BELT && BELT.holderName && cSusp > INTERIM_SUSP_DAYS && BELT.holderKey !== champKey);
        if (isInterimTourney) {
          INTERIM_BELT = BC.updateBelt(INTERIM_BELT, {
            winnerName: champ.name, loserName: runner ? runner.name : '—',
            isProtected: !!(carC && carC.protected), sex: champ.data ? champ.data.sex : 'M',
            method: fm ? (fm.method || 'Campeón interino') : 'Campeón interino', ts: Date.now(), reason: `${T.editionName || 'Torneo'} · Cinturón interino`
          });
          INTERIM_BELT.interim = true;
          T.interimTourney = true;
          const he = HOF.find((x) => x.id === T.hofId);
          if (he) { he.interim = true; saveHof(); }
          saveInterimBelt();
        } else {
          BELT = BC.updateBelt(BELT, {
            winnerName: champ.name, loserName: runner ? runner.name : '—',
            isProtected: !!(carC && carC.protected), sex: champ.data ? champ.data.sex : 'M',
            method: fm ? (fm.method || 'Campeón') : 'Campeón', ts: Date.now(), reason: `${T.editionName || 'Torneo'} (${T.size} luchadores)`
          });
          if (INTERIM_BELT && INTERIM_BELT.holderKey === BELT.holderKey) { INTERIM_BELT = null; saveInterimBelt(); }
          saveBelt();
        }
        T.beltApplied = true; refreshRecordsFromState(); dirty = true;
      }
    }
    if (!T.campsApplied && CAR.runAllCamps) {
      const done = CAR.runAllCamps(`Post-${T.editionName || 'torneo'}`);
      T.campsApplied = true;
      T.nightLog = T.nightLog || [];
      if (done && done.length) T.nightLog.push({ ts: Date.now(), text: `🏋️ Campamentos entre torneos completados para ${done.length} perfiles (enfoque automático en el punto más débil).` });
      dirty = true;
    }
    if (dirty) saveT();
  }

  // v5.9: migración — la superpelea contra el perfil protegido (Alba) ya no cuenta para el cinturón.
  // Si el cinturón vigente o el registro de defensas vienen de una superpelea, se reconstruyen desde los ganadores reales de cada torneo.
  function migrateSuperfightBelt() {
    if (!BC) return null;
    const nn = (x) => BC.normName(String(x || ''));
    const challenges = [];
    HOF.forEach((h) => { if (h && h.challenge) challenges.push({ h, c: h.challenge }); });
    if (T && T.challenge && !challenges.some((x) => x.c === T.challenge || (x.c.ts === T.challenge.ts && x.c.winner === T.challenge.winner))) {
      const { champ } = T.champion != null ? tourneyFacts(T) : { champ: null };
      challenges.push({ h: { champion: champ ? champ.name : '' }, c: T.challenge });
    }
    const info = { challenges: challenges.length, beltFixed: false, titlesRemoved: [], before: BELT ? BELT.holderName : null };
    if (!challenges.length) { window.__psim_superfight_mig = info; return info; }
    const isChalReason = (x) => /desaf[ií]o/i.test(String((x && x.reason) || ''));
    const beltFromChallenge = !!(BELT && ((Array.isArray(BELT.history) && BELT.history.some(isChalReason)) || isChalReason(BELT)));
    const holderIsChallengerWinner = !!(BELT && challenges.some((x) => !x.c.defended && nn(x.c.winner) === nn(BELT.holderName)));
    // Reconstruir cinturón solo con los campeones de torneo, en orden cronológico
    let rebuilt = null, best = null;
    HOF.slice().sort((a, b) => (+a.ts || 0) - (+b.ts || 0)).forEach((h) => {
      if (!h || !h.champion || h.champion === '—') return;
      const c = CAR.list().find((x) => nn(x.data && x.data.name) === nn(h.champion));
      rebuilt = BC.updateBelt(rebuilt, {
        winnerName: h.champion, loserName: h.runnerUp || '—', isProtected: !!(c && c.protected), sex: c && c.data ? c.data.sex : 'M',
        method: h.awards && h.awards.bestKO && h.champion === h.awards.bestKO.winner ? 'Campeón' : 'Campeón del torneo', ts: h.ts || Date.now(),
        reason: `${h.editionName || 'Torneo'} (${h.size || '?'} luchadores)`
      });
      if (!best || (rebuilt.defenses || 0) > best.defenses) best = { fighter: rebuilt.holderName, defenses: rebuilt.defenses || 0, ts: rebuilt.wonAt };
    });
    if (rebuilt && (beltFromChallenge || holderIsChallengerWinner)) {
      if (!BELT || nn(BELT.holderName) !== nn(rebuilt.holderName) || (BELT.defenses || 0) !== (rebuilt.defenses || 0) || beltFromChallenge) info.beltFixed = !BELT || nn(BELT.holderName) !== nn(rebuilt.holderName) || (BELT.defenses || 0) !== (rebuilt.defenses || 0);
      BELT = rebuilt; saveBelt();
    }
    if (!BELT && rebuilt) { BELT = rebuilt; saveBelt(); }
    // Títulos otorgados indebidamente al perfil protegido cuando ganó la superpelea (una sola vez)
    // Títulos otorgados indebidamente al perfil protegido cuando ganó la superpelea (marcado por superpelea: idempotente)
    challenges.forEach((x) => {
      const c0 = x.c;
      if (!c0 || c0.defended || !c0.winner || c0.superfight || c0.titleRevoked) return;
      const name = nn(c0.winner);
      CAR.list().forEach((c) => { if (nn(c.data && c.data.name) === name && (c.titles || 0) > 0) { c.titles -= 1; info.titlesRemoved.push({ name: c.data.name, removed: 1 }); } });
      Object.values(HOFA).forEach((a) => { if (a && nn(a.name) === name && (a.titles || 0) > 0) a.titles -= 1; });
      c0.titleRevoked = true;
    });
    if (info.titlesRemoved.length) { CAR.touch(); saveHofA(); }
    // Marcar superpeleas antiguas
    HOF.forEach((h) => { if (h && h.challenge && !h.challenge.superfight) { h.challenge.superfight = true; h.challenge.exhibition = true; } });
    if (T && T.challenge && !T.challenge.superfight) { T.challenge.superfight = true; T.challenge.exhibition = true; saveT(); }
    saveHof();
    // Registro «Más defensas del cinturón»: recalcular desde el historial real del cinturón
    if (RECORDS && best) {
      const md = RECORDS.mostDefenses;
      const mdBad = md && (challenges.some((x) => !x.c.defended && nn(x.c.winner) === nn(md.fighter)) || (md.defenses || 0) > best.defenses);
      if (mdBad || beltFromChallenge || info.beltFixed) RECORDS.mostDefenses = best.defenses > 0 || !mdBad ? best : null;
    }
    refreshRecordsFromState();
    info.after = BELT ? BELT.holderName : null;
    window.__psim_superfight_mig = info;
    return info;
  }
  // Limpieza de duplicados creados por v4.0/v4.1 (el torneo terminado se volvía a registrar al recargar)
  function dedupeHof() {
    if (!T || T.champion == null || !HOF.length) return 0;
    const tid = tourneyKey(T);
    const { champ, runner } = tourneyFacts(T);
    const cName = champ ? champ.name : '—', rName = runner ? runner.name : '—';
    const same = HOF.filter((h) => h.tourneyId === tid || (!h.tourneyId && h.size === T.size && h.champion === cName && h.runnerUp === rName));
    let kept = same.find((h) => h.challenge) || same.slice().sort((x, y) => (x.ts || 0) - (y.ts || 0))[0];
    let removed = 0;
    if (same.length > 1) {
      const drop = new Set(same.filter((h) => h !== kept).map((h) => h.id));
      removed = drop.size;
      HOF = HOF.filter((h) => !drop.has(h.id));
      const cid = champ && champ.careerId;
      const c = cid && CAR.get(cid);
      if (c) { c.titles = Math.max(0, (c.titles || 0) - removed); CAR.touch(); }
      if (cid && HOFA[cid]) HOFA[cid].titles = Math.max(0, (HOFA[cid].titles || 0) - removed);
      else Object.values(HOFA).forEach((a) => { if (a.name === cName) a.titles = Math.max(0, (a.titles || 0) - removed); });
      saveHofA();
    }
    if (kept) {
      let ch = false;
      if (kept.tourneyId !== tid) { kept.tourneyId = tid; ch = true; }
      if (T.hofId !== kept.id) { T.hofId = kept.id; ch = true; }
      if (ch || removed) { saveHof(); saveT(); }
    }
    return removed;
  }
  function preFightChallenge(champ, chal) {
    T.nightLog = T.nightLog || [];
    const chkC = medicalPrecheck(champ);
    const chalCar = chal;
    const chalBad = false; // el perfil protegido solo disputa la superpelea
    if (chkC.ok && !chalBad) return false;
    if (!chkC.ok) T.nightLog.push({ ts: Date.now(), text: `🩺 Revisión médica previa a la superpelea: ${champ.name} no está apto (${chkC.reasons.join(', ')}). La superpelea no se disputa; el campeón del torneo sigue siendo ${champ.name}.` });
    else T.nightLog.push({ ts: Date.now(), text: `🩺 Revisión médica previa a la superpelea: 🔒 ${chal.data.name} tiene baja médica activa. La superpelea no se disputa.` });
    T.challenge = { challenger: chal.data.name, challengerId: chal.id, defended: true, winner: null, method: 'No disputada (revisión médica)', round: 0, ts: Date.now(), superfight: true, exhibition: true, cancelled: true };
    saveT(); renderTourney();
    return true;
  }
  function startTitleChallenge(challengerId) {
    if (!T || T.champion == null) return;
    const champ = T.entrants[T.champion];
    const chal = CAR.get(challengerId); if (!champ || !chal) return;
    AUD.unlock();
    const bData = norm(chal.data), init = [nightInit(champ), { damage: chal.damage || 0 }];
    if (preFightChallenge(champ, chal)) return;
    const opt = {
      a: champ.data, b: bData, rounds: 5, init, mustWin: true,
      ctx: { mode: 'challenge', label: `⭐ Superpelea / exhibición especial (no vale título) · ${champ.name} vs ${chal.data.name}`, careerIds: [champ.careerId, chal.id], champName: champ.name, challengerName: chal.data.name, challengerId: chal.id, hofId: T.hofId }
    };
    if (BC) {
      openFaceOff({ a: champ.data, b: bData, carA: champ.careerId ? CAR.get(champ.careerId) : null, carB: chal, init, rounds: 5, label: '⭐ SUPERPELEA / EXHIBICIÓN ESPECIAL · NO VALE TÍTULO', isTitle: false, onGo: () => beginFight(opt) });
    } else beginFight(opt);
  }
  function challengeResult(ev) {
    const r = ev.result, wIdx = r.winner === 1 ? 1 : 0;
    const ids = fightCtx.careerIds || [];
    ids.forEach((cid, i) => {
      if (cid && CAR.get(cid)) CAR.applyFight(cid, ev.summary[i], r, i, sim.fighters[1 - i].name, 'Superpelea / exhibición especial (no vale título)');
    });
    // v5.9: la superpelea contra el perfil protegido (Alba) NO otorga título, cinturón ni defensas, gane quien gane.
    const defended = wIdx === 0;
    const rec = { challenger: fightCtx.challengerName, challengerId: fightCtx.challengerId, defended, winner: sim.fighters[wIdx].name, method: r.method, round: r.round || 1, ts: Date.now(), superfight: true, exhibition: true };
    if (T) { T.challenge = rec; saveT(); }
    const he = HOF.find((x) => x.id === fightCtx.hofId);
    if (he) { he.challenge = rec; saveHof(); }
    if (BC) {
      refreshRecordsFromState();
    }
    renderTourney(); renderHof(); renderLibrary(); renderCareer();
  }

  /* ---------- Cuenta atrás épica del torneo (v4.4 · Europe/Madrid) ---------- */
  let CD = null; // { targetTs, dateStr, timeStr, title }
  let cdEdit = false, cdFs = false, cdLastDiff = null;
  const saveCd = () => { DB.setMeta('tourneyCountdown', CD).catch(() => {}); };

  function setCountdown(dateStr, timeStr, title) {
    if (!CDMOD) return false;
    const ts = CDMOD.madridToUtcTs(dateStr, timeStr);
    if (!ts || !isFinite(ts)) return false;
    CD = { targetTs: ts, dateStr: String(dateStr).trim(), timeStr: String(timeStr).trim(), title: String(title || '').trim() };
    cdEdit = false;
    cdLastDiff = ts - Date.now();
    saveCd();
    renderCountdown();
    tickCountdown();
    return true;
  }
  function clearCountdown() {
    CD = null; cdEdit = false; cdLastDiff = null;
    closeCdFullscreen();
    saveCd();
    renderCountdown();
    tickCountdown();
  }
  function openCdFullscreen() {
    if (!CD || !CD.targetTs || !CDMOD) return;
    cdFs = true;
    const ov = $('#cd-fs-overlay');
    if (ov) {
      ov.innerHTML = CDMOD.fullscreenHTML(CD, { tourneySize: T ? T.size : null });
      ov.classList.remove('hidden');
      const cl = $('#cd-fs-close'); if (cl) cl.addEventListener('click', closeCdFullscreen);
    }
    try { if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) { /* fallback CSS */ }
    tickCountdown();
  }
  function closeCdFullscreen() {
    cdFs = false;
    const ov = $('#cd-fs-overlay');
    if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); } catch (e) { /* ignorar */ }
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cdFs) closeCdFullscreen(); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && cdFs) closeCdFullscreen(); });
  const pillBtn = $('#btn-cd-pill');
  if (pillBtn) pillBtn.addEventListener('click', () => show('tourney'));

  function renderCountdown() {
    const host = $('#cd-host'); if (!host || !CDMOD) return;
    host.innerHTML = CDMOD.bannerHTML(CD, { editing: cdEdit, tourneySize: T ? T.size : null });
    const sv = $('#cd-save');
    if (sv) sv.addEventListener('click', () => {
      const d = $('#cd-date').value, t = $('#cd-time').value, ti = $('#cd-title') ? $('#cd-title').value : '';
      if (!setCountdown(d, t, ti)) {
        const er = $('#cd-err'); if (er) { er.textContent = '⚠ Indica una fecha y hora válidas en horario peninsular español.'; er.classList.remove('hidden'); }
      }
    });
    const cn = $('#cd-cancel'); if (cn) cn.addEventListener('click', () => { cdEdit = false; renderCountdown(); });
    const ed = $('#cd-edit-btn'); if (ed) ed.addEventListener('click', () => { cdEdit = !cdEdit; renderCountdown(); });
    const dl = $('#cd-del-btn'); if (dl) dl.addEventListener('click', clearCountdown);
    const fs = $('#cd-fs-btn'); if (fs) fs.addEventListener('click', openCdFullscreen);
  }

  function tickCountdown() {
    if (!CDMOD) return;
    const now = Date.now();
    const mn = $('#cd-madrid-now'); if (mn) mn.textContent = CDMOD.nowMadridStr(now);
    const fmn = $('#cdfs-madrid-now'); if (fmn) fmn.textContent = CDMOD.nowMadridStr(now);
    const pill = $('#btn-cd-pill');
    if (!CD || !CD.targetTs) {
      if (pill) pill.classList.add('hidden');
      return;
    }
    const p = CDMOD.parts(CD.targetTs, now);
    if (pill) {
      pill.classList.remove('hidden');
      pill.textContent = CDMOD.miniText(CD.targetTs, now);
      pill.classList.toggle('is-urgent', p.urgent);
      pill.classList.toggle('is-live', p.done);
    }
    // Transición en directo de >0 a 0: campana de ring una vez
    if (cdLastDiff != null && cdLastDiff > 0 && p.done) {
      try { AUD.bell(); } catch (e) { /* sin audio */ }
    }
    cdLastDiff = p.diff;

    const upd = (prefix, boxId, kId, lmId) => {
      const box = $(boxId); if (!box) return;
      box.classList.toggle('is-urgent', p.urgent);
      box.classList.toggle('is-live', p.done);
      ['d', 'h', 'm', 's'].forEach((k) => { const el = $(`#${prefix}-${k}`); if (el && el.textContent !== p[k]) el.textContent = p[k]; });
      const kt = $(kId); if (kt) kt.textContent = p.done ? '🔔 ¡EVENTO EN DIRECTO!' : p.urgent ? '⚡ ¡ÚLTIMOS SEGUNDOS PARA EL COMBATE!' : (prefix === 'cdfs' ? 'POWER SLAP SIM · CUENTA ATRÁS OFICIAL' : 'PRÓXIMO EVENTO · CUENTA ATRÁS OFICIAL');
      const lm = $(lmId); if (lm) lm.classList.toggle('hidden', !p.done);
    };
    upd('cd', '#cd-banner', '#cd-kicker-txt', '#cd-live-msg');
    if (cdFs) upd('cdfs', '#cdfs-box', '#cdfs-kicker-txt', '#cdfs-live-msg');
  }
  setInterval(tickCountdown, 1000);
  // v5.2: daño y bajas médicas en tiempo real
  function realTimeRefresh(force) {
    const ch = CAR.syncRealTimeHeal();
    if (!ch && !force) return;
    try { renderLibrary(); renderCareer(); renderHof(); } catch (e) { /* vistas aún no listas */ }
    const ov = $('#profile-overlay');
    if (fpOpenName && ov && !ov.classList.contains('hidden')) openFighterProfile(fpOpenName);
  }
  setInterval(() => realTimeRefresh(false), 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) realTimeRefresh(true); });

  /* ---------- Cara a cara, Retransmisión en directo y Póster (v4.9) ---------- */
  let bcState = { active: false, current: 0, total: 0, timer: null };
  let foState = { open: false, timer: null, interval: null, onGo: null };
  let tSearch = '', tBFilter = 'all';

  function renderBcBar() {
    const el = $('#bc-bar'); if (!el) return;
    if (!bcState.active) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    el.innerHTML = `<span class="bc-dot"></span><b>📺 RETRANSMISIÓN EN DIRECTO</b> · Combate <b>${bcState.current}/${bcState.total}</b> <button class="btn small danger" id="bc-stop" type="button">⏹ Detener retransmisión</button>`;
    const st = $('#bc-stop'); if (st) st.addEventListener('click', () => stopBroadcast(false));
  }

  function stopBroadcast(silent) {
    if (bcState.timer) { clearTimeout(bcState.timer); bcState.timer = null; }
    const was = bcState.active;
    bcState.active = false; bcState.current = 0; bcState.total = 0;
    renderBcBar();
    if (was && foState.open) closeFaceOff();
    if (!silent && was) narr('⏹ Retransmisión en directo detenida. El progreso del torneo se conserva.');
  }

  function closeFaceOff() {
    if (foState.timer) { clearTimeout(foState.timer); foState.timer = null; }
    if (foState.interval) { clearInterval(foState.interval); foState.interval = null; }
    foState.open = false; foState.onGo = null;
    const ov = $('#faceoff-overlay');
    if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
  }

  function openFaceOff(opts) {
    if (!BC) { if (opts.onGo) opts.onGo(); return; }
    closeFaceOff();
    const ov = $('#faceoff-overlay'); if (!ov) { if (opts.onGo) opts.onGo(); return; }
    const a = norm(opts.a), b = norm(opts.b);
    const sA = SIM.newState(a, opts.init && opts.init[0]);
    const sB = SIM.newState(b, opts.init && opts.init[1]);
    const odds = SIM.estimateOdds([sA, sB], { rem: [opts.rounds || 3, opts.rounds || 3] });
    const faceSvgA = FACES.faceSVG(SIM.faceOf(sA, true), { size: 108, bg: '#141926', alt: a.name });
    const faceSvgB = FACES.faceSVG(SIM.faceOf(sB, true), { size: 108, bg: '#141926', alt: b.name });
    const h2h = BC.lookupH2H(H2H, a.name, b.name);
    ov.innerHTML = BC.faceoffHTML({
      a, b, carA: opts.carA, carB: opts.carB, h2h, odds,
      label: opts.label, rounds: opts.rounds || 3, isTitle: !!opts.isTitle, isInterim: !!opts.isInterim, isUnification: !!opts.isUnification,
      autoSec: opts.autoSec || 0, isBroadcast: !!opts.isBroadcast,
      faceSvgA, faceSvgB, beltHolderKey: BELT ? BELT.holderKey : null,
      eloA: ELOM ? ELOM.getRating(ELO, a.name) : 1000, eloB: ELOM ? ELOM.getRating(ELO, b.name) : 1000
    });
    ov.classList.remove('hidden');
    foState.open = true;
    const go = () => { const fn = opts.onGo; closeFaceOff(); if (fn) fn(); };
    foState.onGo = go;
    const btnGo = $('#fo-go'); if (btnGo) btnGo.addEventListener('click', go);
    const btnCl = $('#fo-close'); if (btnCl) btnCl.addEventListener('click', () => { if (opts.isBroadcast) stopBroadcast(false); else closeFaceOff(); });
    const btnCa = $('#fo-cancel'); if (btnCa) btnCa.addEventListener('click', closeFaceOff);
    const btnBs = $('#fo-bc-stop'); if (btnBs) btnBs.addEventListener('click', () => stopBroadcast(false));
    const btnL100 = $('#fo-lab100'); if (btnL100) btnL100.addEventListener('click', () => openLab100(a, b, opts.rounds || 3));
    if (opts.autoSec > 0) {
      let rem = Math.ceil(opts.autoSec);
      foState.interval = setInterval(() => {
        rem = Math.max(0, rem - 1);
        const sEl = $('#fo-sec'); if (sEl) sEl.textContent = String(rem);
      }, 1000);
      foState.timer = setTimeout(() => { if (foState.open && bcState.active) go(); }, Math.round(opts.autoSec * 1000));
    }
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && foState.open) { if (bcState.active) stopBroadcast(false); else closeFaceOff(); }
  });

  /* ---------- Laboratorio «100 combates» (v5.1) ---------- */
  function closeLab100() {
    const ov = $('#lab100-overlay');
    if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
  }
  function openLab100(a, b, rounds) {
    if (!BC) return null;
    const ov = $('#lab100-overlay'); if (!ov) return null;
    const res = BC.runLab100(SIM, a, b, { n: 100, rounds: rounds === 5 ? 5 : 3 });
    ov.innerHTML = BC.lab100HTML(res);
    ov.classList.remove('hidden');
    const cl = $('#lab-close'); if (cl) cl.addEventListener('click', closeLab100);
    ov.onclick = (e) => { if (e.target === ov) closeLab100(); };
    return res;
  }
  document.addEventListener('keydown', (e) => {
    const ov = $('#lab100-overlay');
    if (e.key === 'Escape' && ov && !ov.classList.contains('hidden')) closeLab100();
  });

  /* ---------- Modal de ficha completa del luchador (v5.0) ---------- */
  function closeFighterProfile() {
    const ov = $('#profile-overlay');
    if (ov) { ov.classList.add('hidden'); ov.innerHTML = ''; }
  }
  let fpOpenName = null;
  function openFighterProfile(name) {
    if (!PROF || !name) return;
    const ov = $('#profile-overlay'); if (!ov) return;
    CAR.syncRealTimeHeal(); fpOpenName = name;
    const nk = BC ? BC.normName(name) : String(name).toLowerCase().trim();
    const car = CAR.list().find((c) => (BC ? BC.normName(c.data.name) : c.data.name.toLowerCase().trim()) === nk) || null;
    const arch = Object.values(HOFA || {}).find((a) => a && (BC ? BC.normName(a.name) : a.name.toLowerCase().trim()) === nk) || null;
    const eloEntry = (ELOM && ELO[nk]) ? ELO[nk] : { key: nk, name, rating: 1000, peak: 1000, matches: 0, history: [] };
    const med = (CAR.activeMedSusp() || []).find((m) => (m.key || (BC ? BC.normName(m.name) : m.name.toLowerCase().trim())) === nk) || null;
    const isBelt = !!(BELT && BELT.holderKey === nk);
    const isInterim = !!(INTERIM_BELT && INTERIM_BELT.holderKey === nk);
    const mand = getMandatoryChallenger();
    const isMandatory = !!(mand && mand.key === nk);
    const h2hList = [];
    Object.values(H2H || {}).forEach((e) => {
      if (!e || !e.total) return;
      if (e.aKey === nk) h2hList.push({ oppName: e.bName, myWins: e.aWins, oppWins: e.bWins, draws: e.draws || 0, myKos: e.aKos || 0, oppKos: e.bKos || 0, total: e.total, lastWinner: e.lastWinner, lastMethod: e.lastMethod });
      else if (e.bKey === nk) h2hList.push({ oppName: e.aName, myWins: e.bWins, oppWins: e.aWins, draws: e.draws || 0, myKos: e.bKos || 0, oppKos: e.aKos || 0, total: e.total, lastWinner: e.lastWinner, lastMethod: e.lastMethod });
    });
    h2hList.sort((x, y) => y.total - x.total);
    let faceSvg = '';
    if (car && car.data) {
      const st = SIM.newState(norm(car.data), { damage: 0 });
      faceSvg = FACES.faceSVG(SIM.faceOf(st, true), { size: 92, bg: '#141926', alt: car.data.name });
    }
    ov.innerHTML = PROF.renderProfileModalHTML({
      name: car ? car.data.name : (arch ? arch.name : name),
      car, arch, elo: eloEntry, med, isBelt, isInterim, isMandatory, h2hList, faceSvg,
      eloSvg: ELOM ? ELOM.sparklineSVG(eloEntry) : ''
    });
    ov.classList.remove('hidden');
    const cl = $('#fp-close'); if (cl) cl.addEventListener('click', closeFighterProfile);
    ov.onclick = (e) => { if (e.target === ov) closeFighterProfile(); };
  }
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-fighter-profile]') : null;
    if (!btn) return;
    e.stopPropagation();
    openFighterProfile(btn.dataset.fighterProfile);
  });
  document.addEventListener('keydown', (e) => {
    const ov = $('#profile-overlay');
    if (e.key === 'Escape' && ov && !ov.classList.contains('hidden')) closeFighterProfile();
  });

  function startBroadcast(phase) {
    if (!T) return;
    stopBroadcast(true);
    const targetSlots = phase === 'final' ? 2 : phase === 'sf' ? 4 : phase === 'qf' ? 8 : Infinity;
    if (isFinite(targetSlots)) simulateRest(false, targetSlots);
    const rem = T ? (T.format === 'league' && TRN ? Math.max(0, TRN.leagueCounts(T).total - TRN.leagueCounts(T).done) : T.format === 'double' && TRN ? Math.max(0, TRN.counts(T).total - TRN.counts(T).done) : (T.rounds.reduce((acc, rd) => acc + rd.filter((m) => !m.bye && m.winner == null).length, 0) + (T.thirdMatch && T.thirdMatch.winner == null ? 1 : 0))) : 0;
    if (!rem || T.champion != null) { renderTourney(); return; }
    bcState = { active: true, current: 0, total: rem, timer: null };
    launchNextBroadcastMatch();
  }

  function launchNextBroadcastMatch() {
    if (!bcState.active || !T) return;
    const nm = nextMatch();
    if (!nm || T.champion != null) {
      stopBroadcast(true);
      renderTourney(); show('tourney');
      return;
    }
    bcState.current++;
    renderBcBar();
    playTourneyMatch(nm.r, nm.mi, { isBroadcast: true, forceFaceOff: true });
  }

  function scheduleBroadcastNext() {
    if (!bcState.active) return;
    if (bcState.timer) clearTimeout(bcState.timer);
    bcState.timer = setTimeout(() => {
      bcState.timer = null;
      if (!bcState.active) return;
      launchNextBroadcastMatch();
    }, 3500);
  }

  async function downloadTourneyPoster() {
    if (!T || T.champion == null || !BC) return null;
    const data = BC.chronicleData(T);
    const res = await BC.buildTourneyPoster(T, data, BELT, CD && CD.title ? CD.title : '');
    const d = new Date(), pad = (n) => String(n).padStart(2, '0');
    const fname = `power-slap-torneo-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.png`;
    if (res && res.blob) {
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a'); a.href = url; a.download = fname; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 8000);
    }
    return res ? res.dataUrl : null;
  }

  function applyBracketFilter() {
    if (!T) return;
    const q = BC ? BC.normName(tSearch) : String(tSearch || '').toLowerCase().trim();
    const matched = new Set();
    if (q) {
      T.entrants.forEach((e, idx) => {
        const nk = BC ? BC.normName(e.name) : e.name.toLowerCase();
        if (nk.includes(q)) matched.add(idx);
      });
    }
    $$('#tourney .match').forEach((el) => {
      const a = el.dataset.a !== '' && el.dataset.a != null ? +el.dataset.a : null;
      const b = el.dataset.b !== '' && el.dataset.b != null ? +el.dataset.b : null;
      const hit = q && ((a != null && matched.has(a)) || (b != null && matched.has(b)));
      el.classList.toggle('match-hl', !!hit);
      el.classList.toggle('match-dim', !!q && !hit);
    });
    const chip = $('#t-search-chip');
    if (chip) {
      if (!q) { chip.textContent = ''; chip.classList.add('hidden'); }
      else if (!matched.size) { chip.textContent = 'Sin coincidencias en el cuadro'; chip.classList.remove('hidden'); }
      else if (matched.size === 1) {
        const idx = [...matched][0], e = T.entrants[idx];
        let fights = 0, lastLbl = '', losses = 0;
        if (T.format === 'double' && TRN) {
          TRN.allMatches(T).forEach((m) => {
            if (m.a === idx || m.b === idx) {
              if (!m.bye && m.done) fights++;
              lastLbl = m.label || '';
              if (m.done && !m.bye && m.winner !== idx) losses++;
            }
          });
        } else {
          (T.format === 'league' && TRN ? TRN.leagueAllMatches(T) : []).forEach((m) => { if (m.a === ki || m.b === ki) { alive = !m.done || m.winner === ki; lastLbl = m.label || ''; } });
          (T.rounds || []).forEach((rd, r) => rd.forEach((m) => {
            if (m.a === idx || m.b === idx) {
              if (!m.bye && m.winner != null) fights++;
              lastLbl = roundName(r);
              if (m.winner != null && m.winner !== idx) losses++;
            }
          }));
        }
        const elim = T.format === 'double' ? losses >= 2 : losses >= 1;
        const status = T.champion === idx ? '🏆 Campeón' : elim ? `Eliminado en ${lastLbl}` : `En ${lastLbl || 'cuadro'}`;
        chip.textContent = `${e.name} · ${fights} ${fights === 1 ? 'combate' : 'combates'} · ${status}`;
        chip.classList.remove('hidden');
      } else {
        chip.textContent = `${matched.size} luchadores encontrados`;
        chip.classList.remove('hidden');
      }
    }
    const cl = $('#t-search-clear'); if (cl) cl.classList.toggle('hidden', !q);
    $$('#tourney .bcol').forEach((col) => {
      const slots = +(col.dataset.slots || 0);
      col.classList.toggle('bcol-hidden', tBFilter === 'final' && slots > 8);
    });
    $$('#tourney [data-bfilter]').forEach((b) => b.classList.toggle('on', b.dataset.bfilter === tBFilter));
  }

  /* ---------- Modo torneo (v3.6: cuadro de cualquier tamaño, pases directos, simulación instantánea) ---------- */
  let T = null;
  const saveT = () => { DB.setMeta('tournament', T).catch(() => { /* sin persistencia */ }); };
  let tSel = new Set(), tSize = 'all', tDiv = 'all', tFmt = 'single', tAbort = false, tNotice = '';
  function candidates() {
    return CAR.list().map((c) => ({ key: 'c:' + c.id, name: c.data.name, data: norm(c.data), careerId: c.id, susp: CAR.suspendedDays(c), suspUntil: CAR.suspendedUntilTs(c), sub: `Carrera ${c.w}-${c.l}-${c.d} · daño ${fmt(c.damage)} %` }));
  }
  // Nombre de la ronda según las plazas que quedan en ella
  const slotName = (s) => (s === 2 ? 'Final' : s === 4 ? 'Semifinales' : s === 8 ? 'Cuartos' : s === 16 ? 'Octavos' : s === 32 ? 'Dieciseisavos' : 'Ronda de ' + s);
  const roundName = (r) => (r === 'third' ? '3.º puesto' : !T ? '' : T.format === 'league' && TRN ? ((TRN.leagueFindMatch(T, r) || {}).label || String(r)) : T.format === 'double' && TRN ? ((TRN.findMatch(T, r) || {}).label || String(r)) : slotName(T.P / Math.pow(2, r)));
  const realOf = (rd) => rd.filter((m) => !m.bye);
  // Migra torneos guardados por versiones anteriores (4/8 sin pases directos)
  function upgradeT(t) {
    if (!t) return null;
    if (t.format === 'league' && Array.isArray(t.jornadas)) { if (TRN) TRN.propagateLeague(t); return t; }
    if (t.format === 'double' && Array.isArray(t.winners)) { if (TRN) TRN.propagate(t); return t; }
    if (!t.rounds) return null;
    if (!t.P) { t.P = t.rounds[0].length * 2; t.total = t.entrants.length - 1; }
    return t;
  }
  function tooFewMsg(n, apt) {
    const total = CAR.list().length, susp = total - apt, falta = n - total;
    const perfil = (k) => `${k} perfil${k === 1 ? '' : 'es'}`;
    let t = `⚠️ Para un torneo de ${n} luchadores necesitas ${n} perfiles aptos. Ahora tienes ${perfil(total)} en tu biblioteca`;
    if (susp > 0) t += `, pero ${susp === 1 ? '1 está suspendido' : susp + ' están suspendidos'} por el médico (${apt} apto${apt === 1 ? '' : 's'})`;
    t += '. ';
    if (falta > 0) t += `Añade ${perfil(falta)} más con «📥 Carga masiva» o rellenando la ficha en «Competidores». `;
    if (susp > 0) t += 'Las bajas médicas cuentan en tiempo real de calendario hasta la fecha de alta.';
    return t.trim();
  }
  // Crea el cuadro con cualquier N >= 2. P = 2^ceil(log2 N); P-N pases directos repartidos por la primera ronda.
  function buildTourney(list, order, editionName) {
    const N = list.length; if (N < 2) return null;
    const P = Math.pow(2, Math.ceil(Math.log2(N))), half = P / 2, B = P - N;
    const ed = String(editionName || '').trim() || defaultEditionName();
    let entrants = [], rounds = [];
    if (order === 'elo' && ELOM) {
      const sb = ELOM.seededBracket(list, ELO);
      const slotIdx = sb.slots.map((p) => {
        if (!p) return null;
        const idx = entrants.length;
        entrants.push({ name: p.name, data: p.data, careerId: p.careerId, seed: p.seed, carry: { damage: p.careerId && CAR.get(p.careerId) ? CAR.get(p.careerId).damage : 0 } });
        return idx;
      });
      const r0 = [];
      for (let i = 0; i < half; i++) {
        const a = slotIdx[2 * i], b = slotIdx[2 * i + 1];
        if (a != null && b == null) r0.push({ a, b: null, bye: true, winner: a, method: 'Pase directo' });
        else if (a == null && b != null) r0.push({ a: b, b: null, bye: true, winner: b, method: 'Pase directo' });
        else r0.push({ a, b, winner: null, method: null });
      }
      rounds.push(r0);
    } else {
      const picked = list.slice();
      if (order !== 'list') for (let i = picked.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [picked[i], picked[j]] = [picked[j], picked[i]]; }
      entrants = picked.map((p) => ({ name: p.name, data: p.data, careerId: p.careerId, carry: { damage: p.careerId && CAR.get(p.careerId) ? CAR.get(p.careerId).damage : 0 } }));
      const byeAt = new Set(); for (let k = 0; k < B; k++) byeAt.add(Math.floor((k * half) / B));
      let e = 0;
      rounds.push(Array.from({ length: half }, (_, i) => {
        if (byeAt.has(i)) { const a = e++; return { a, b: null, bye: true, winner: a, method: 'Pase directo' }; }
        const a = e++, b = e++; return { a, b, winner: null, method: null };
      }));
    }
    for (let n = half / 2; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, () => ({ a: null, b: null, winner: null, method: null })));
    const hasThird = N >= 4;
    const t = {
      v: 3, id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      editionName: ed, seeded: order === 'elo',
      size: N, P, entrants, rounds, champion: null,
      thirdMatch: hasThird ? { a: null, b: null, winner: null, method: null } : null, thirdPlace: null,
      total: (N - 1) + (hasThird ? 1 : 0), created: Date.now()
    };
    rounds[0].forEach((m, mi) => { if (m.bye) advance(t, 0, mi, m.winner); });
    return t;
  }
  function advance(t, r, mi, w) {
    if (r === 'third') { t.thirdPlace = w; return; }
    if (r + 1 < t.rounds.length) {
      const nx = t.rounds[r + 1][Math.floor(mi / 2)];
      if (mi % 2 === 0) nx.a = w; else nx.b = w;
      if (t.thirdMatch && r === t.rounds.length - 2) {
        const m = t.rounds[r][mi];
        const loser = m.a === w ? m.b : m.a;
        if (mi === 0) t.thirdMatch.a = loser; else t.thirdMatch.b = loser;
      }
    } else t.champion = w;
  }
  function createTourneyFrom(list, order, editionName, format) {
    const initFn = (p) => ({ damage: p.careerId && CAR.get(p.careerId) ? CAR.get(p.careerId).damage : 0 });
    if (format === 'league' && TRN && list.length >= 4) {
      T = TRN.buildLeague(list, order, editionName || defaultEditionName(), ELO, initFn);
    } else if (format === 'double' && TRN && list.length >= 3) {
      T = TRN.buildDouble(list, order, editionName || defaultEditionName(), ELO, initFn);
    } else {
      T = buildTourney(list, order, editionName);
    }
    tAbort = false; saveT(); return T;
  }
  function playedCount() {
    if (!T) return 0;
    if (T.format === 'league' && TRN) return TRN.leagueCounts(T).done;
    if (T.format === 'double' && TRN) return TRN.counts(T).done;
    const base = T.rounds.reduce((s, rd) => s + rd.filter((m) => !m.bye && m.winner != null).length, 0);
    return base + (T.thirdMatch && T.thirdMatch.winner != null ? 1 : 0);
  }
  function totalCount() {
    if (!T) return 0;
    if (T.format === 'league' && TRN) return TRN.leagueCounts(T).total;
    if (T.format === 'double' && TRN) return TRN.counts(T).total;
    return T.total || 0;
  }
  function readyMatches() {
    const out = []; if (!T) return out;
    if (T.format === 'league' && TRN) {
      return TRN.leagueCurrentWave(T).map((m) => ({ r: m.id, mi: 0, m }));
    }
    if (T.format === 'double' && TRN) {
      return TRN.currentWaveMatches(T).map((m) => ({ r: m.id, mi: 0, m }));
    }
    T.rounds.forEach((rd, r) => {
      if (r === T.rounds.length - 1 && T.thirdMatch && T.thirdMatch.winner == null && T.thirdMatch.a != null && T.thirdMatch.b != null) {
        out.push({ r: 'third', mi: 0, m: T.thirdMatch });
      }
      rd.forEach((m, mi) => { if (m.winner == null && m.a != null && m.b != null) out.push({ r, mi, m }); });
    });
    return out;
  }
  function nextMatch() { const x = readyMatches(); return x.length ? x[0] : null; }
  function currentRound() { const n = nextMatch(); return n ? n.r : null; }

  function renderTourney() {
    const host = $('#tourney');
    if (!T) {
      const allCs = candidates();
      const cs = tDiv === 'all' ? allCs : allCs.filter((c) => SIM.weightDivision && SIM.weightDivision(c.data.weight).id === tDiv);
      const aptList = cs.filter((c) => !c.susp), apt = aptList.length;
      const ids = new Set(cs.map((c) => c.key)); [...tSel].forEach((k) => { if (!ids.has(k)) tSel.delete(k); });
      const minN = tFmt === 'league' ? 4 : tFmt === 'double' ? 3 : 2;
      const all = tSize === 'all', need = all ? Math.max(minN, apt) : tSize;
      const few = all ? apt < minN : apt < tSize;
      const sizes = [4, 8, 16, 32].map((n) => `<option value="${n}" ${tSize === n ? 'selected' : ''}>${n} luchadores (elegir)</option>`).join('');
      const beltEmpty = BC ? BC.beltCardHTML(BELT, BELT ? (holderSuspDays(BELT) > INTERIM_SUSP_DAYS ? `Campeón en baja larga (> ${INTERIM_SUSP_DAYS} d): el ganador del próximo torneo ganará el 🥈 Cinturón interino.` : 'El ganador del próximo torneo optará al cinturón.') : '', beltExtraOpts(true)) : '';
      host.innerHTML = `<div id="cd-host"></div>${beltEmpty}<div class="panel"><h2>🏆 Nuevo torneo por eliminatorias</h2>
        <p class="muted" style="margin-top:0">Elige eliminación directa (con 3.º puesto) o doble eliminación oficial (Ganadores + Repesca + Gran Final con Bracket Reset). El daño se arrastra durante el torneo.</p>
        <div class="opt-grid">
          <label class="field"><span>Formato</span><select id="t-format"><option value="single" ${tFmt === 'single' ? 'selected' : ''}>⚡ Eliminación directa</option><option value="double" ${tFmt === 'double' ? 'selected' : ''}>🏆 Doble eliminación oficial</option><option value="league" ${tFmt === 'league' ? 'selected' : ''}>🏅 Liga (todos contra todos + Playoffs Top 4)</option></select></label>
          <label class="field"><span>Categoría de peso</span><select id="t-div"><option value="all" ${tDiv === 'all' ? 'selected' : ''}>Todas / Libre</option>${(SIM.DIVISIONS || []).map((dv) => `<option value="${dv.id}" ${tDiv === dv.id ? 'selected' : ''}>🏷 ${dv.label} (${dv.range})</option>`).join('')}</select></label>
          <label class="field"><span>Participantes</span><select id="t-size"><option value="all" ${all ? 'selected' : ''}>Todos los aptos (${apt})</option>${sizes}</select></label>
          <label class="field"><span>Cruces</span><select id="t-order"><option value="random">Cruces aleatorios</option><option value="elo">Cabezas de serie (ELO)</option><option value="list">Por orden de lista</option></select></label>
          <label class="field"><span>Nombre de edición</span><input id="t-edition" type="text" value="${esc(defaultEditionName())}" placeholder="Ej.: Edición #1, Torneo de Navidad" autocomplete="off"></label>
          ${all ? '' : `<div class="field"><span>Seleccionados</span><div style="min-height:44px;display:flex;align-items:center;font-size:1.2rem;font-weight:800" id="t-count">${tSel.size} / ${tSize}</div></div>`}
        </div>
        ${few ? `<div class="errmsg" id="t-few" role="alert">${tooFewMsg(need, apt)}</div>` : ''}
        ${!all && cs.length ? `<div class="cand">${cs.map((c) => `<label class="${c.susp ? 'dis' : ''}"><input type="checkbox" value="${esc(c.key)}" ${tSel.has(c.key) ? 'checked' : ''} ${c.susp ? 'disabled' : ''}><span><b>${esc(c.name)}</b><small>${esc(c.sub)}${c.susp ? ` · ⛔ Baja médica: ${c.susp} d (hasta ${CAR.fmtDate(c.suspUntil)})` : ''}</small></span></label>`).join('')}</div>` : ''}
        <div class="controls">${few ? '<button class="btn" id="t-goto" type="button">✏️ Ir a crear perfiles</button>' : ''}<button class="btn primary" id="t-create" type="button" ${few || (!all && tSel.size !== tSize) ? 'disabled' : ''}>🏁 Crear torneo${all && !few ? ` de ${apt}` : ''}</button></div></div>`;
      $('#t-format').addEventListener('change', (e) => { tFmt = e.target.value; renderTourney(); });
      bindBeltButtons('#tourney');
      $('#t-div').addEventListener('change', (e) => { tDiv = e.target.value; tSel.clear(); renderTourney(); });
      $('#t-size').addEventListener('change', (e) => { tSize = e.target.value === 'all' ? 'all' : +e.target.value; if (tSize !== 'all') while (tSel.size > tSize) tSel.delete([...tSel].pop()); renderTourney(); });
      $$('#tourney .cand input').forEach((inp) => inp.addEventListener('change', () => {
        if (inp.checked) { if (tSel.size >= tSize) { inp.checked = false; return; } tSel.add(inp.value); } else tSel.delete(inp.value);
        $('#t-count').textContent = `${tSel.size} / ${tSize}`; $('#t-create').disabled = tSel.size !== tSize;
      }));
      const go = $('#t-goto'); if (go) go.addEventListener('click', () => show('setup'));
      $('#t-create').addEventListener('click', () => {
        const order = $('#t-order').value;
        const list = tSize === 'all' ? aptList : [...tSel].map((k) => cs.find((c) => c.key === k && !c.susp)).filter(Boolean);
        if (list.length < minN || (tSize !== 'all' && list.length !== tSize)) return;
        tNotice = '';
        const ed = $('#t-edition') ? $('#t-edition').value.trim() : '';
        createTourneyFrom(list, order, ed, tFmt); if (T) { T.division = tDiv || 'all'; saveT(); } renderTourney();
      });
      renderCountdown(); tickCountdown();
      return;
    }
    const isDbl = T.format === 'double' && !!TRN, isLg = T.format === 'league' && !!TRN;
    const next = nextMatch(), cr = currentRound();
    const ent = (k) => (k == null || k === 'BYE' ? null : T.entrants[k]);
    const done = playedCount(), totM = totalCount(), pct = totM ? Math.round((100 * done) / totM) : 100;
    const byes = isLg ? 0 : isDbl ? T.winners[0].filter((m) => m.bye).length : T.rounds[0].filter((m) => m.bye).length;
    let chalCard = '';
    if (T.champion != null) {
      finalizeTourney();
      const chEnt = T.entrants[T.champion];
      const prots = CAR.protectedList().filter((c) => c.id !== chEnt.careerId);
      if (prots.length) {
        const defP = prots.find((c) => /\balba\b/i.test(c.data.name)) || prots[0];
        const sel = prots.length > 1 ? `<select id="t-chal-sel" aria-label="Elegir aspirante protegido">${prots.map((c) => `<option value="${c.id}" ${c.id === defP.id ? 'selected' : ''}>🔒 ${esc(c.data.name)}</option>`).join('')}</select>` : '';
        const resHtml = T.challenge ? `<div class="chal-res ${T.challenge.defended ? 'def' : 'newc'}">⭐ Resultado de la superpelea (exhibición, no vale título): <b>${esc(T.challenge.winner)}</b> venció a ${esc(T.challenge.winner === chEnt.name ? T.challenge.challenger : chEnt.name)} (${esc(T.challenge.method)}, R${T.challenge.round}). 🏆 El campeón del torneo sigue siendo <b>${esc(chEnt.name)}</b>.</div>` : '';
        chalCard = `<div class="chal-card" id="t-chal-card"><div class="chal-info"><div class="chal-kicker">⭐ SUPERPELEA / EXHIBICIÓN ESPECIAL · 5 RONDAS · NO VALE TÍTULO</div><div class="chal-desc">Superpelea de exhibición entre el campeón del torneo (<b>${esc(chEnt.name)}</b>) y un perfil protegido de tu biblioteca. No otorga ni quita el cinturón: el campeón es siempre quien gana el torneo.</div>${resHtml}</div>
          <div class="chal-acts">${sel}<button class="btn primary big" id="t-chal-btn" type="button" data-cid="${defP.id}">⭐ Superpelea del campeón contra 🔒 ${esc(defP.data.name)}</button></div></div>`;
      }
    }
    const remFights = Math.max(0, totM - done);
    const defPhase = remFights > 8 && T.P >= 8 ? 'qf' : 'all';
    const beltHtml = BC ? BC.beltCardHTML(BELT, T.champion != null ? 'El campeón es quien ganó el torneo. La superpelea es una exhibición y no cambia ningún cinturón.' : (BELT ? `Torneo en curso · ${remFights} combates pendientes` : ''), beltExtraOpts(true)) : '';
    const nightHtml = (T.nightLog && T.nightLog.length) ? `<div class="panel night-log" id="t-night-log"><h3 style="margin:0 0 6px">🩺 Parte de la noche del torneo · revisión médica pre-combate</h3><ul>${T.nightLog.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul></div>` : '';
    const chronHtml = T.champion != null && BC ? BC.chronicleHTML(T, BC.chronicleData(T)) : '';
    host.innerHTML = `<div id="cd-host"></div>${beltHtml}${nightHtml}${tNotice ? `<div class="errmsg t-notice" id="t-notice" role="status">${esc(tNotice)}</div>` : ''}${T.champion != null ? `<div class="champ" id="t-champ">🏆 Campeón${T.entrants[T.champion].data.sex === 'F' ? 'a' : ''} del torneo: ${esc(T.entrants[T.champion].name)}</div>${HOFM && T.awards ? HOFM.awardsHTML(T.awards) : ''}${chalCard}${chronHtml}` : ''}
      <div class="panel"><div class="car-head"><div class="t-ed-head"><h2 style="margin:0">🏆 ${esc(T.editionName || ('Torneo de ' + T.size + ' luchadores'))}</h2><input id="t-ed-in" class="t-ed-in" type="text" value="${esc(T.editionName || '')}" placeholder="Nombre de edición…" title="Editar nombre de edición" aria-label="Nombre de edición del torneo"><span class="muted" style="font-size:.82rem">(${T.size} luchadores${T.seeded ? ' · Cabezas de serie ELO' : ''})</span></div>
        <div class="controls" style="margin:0">${next ? `<button class="btn primary" id="t-play" type="button">▶ Jugar siguiente combate: ${esc(ent(next.m.a).name)} vs ${esc(ent(next.m.b).name)}</button>
          <span class="bc-grp"><select id="t-bc-phase" class="bc-sel" aria-label="Fase a retransmitir"><option value="qf" ${defPhase === 'qf' ? 'selected' : ''}>Desde Cuartos</option><option value="sf">Desde Semifinales</option><option value="final">Solo Final</option><option value="all" ${defPhase === 'all' ? 'selected' : ''}>Todos los pendientes</option></select><button class="btn accent" id="t-broadcast" type="button">📺 Retransmitir fase final</button></span>
          <button class="btn" id="t-simr" type="button">⚡ Simular ronda actual</button><button class="btn" id="t-sima" type="button">⚡ Simular torneo entero</button>` : ''}
        ${T.champion == null ? '<button class="btn accent" id="t-enroll" type="button">➕ Inscribir competidor</button>' : ''}<button class="btn ghost" id="t-abort" type="button">${tAbort ? '⚠ Confirmar: abandonar' : (T.champion != null ? '🆕 Nuevo torneo' : '✖ Abandonar torneo')}</button></div></div>
        <div class="t-prog"><div class="t-prog-txt" id="t-prog-txt">Combates: ${done} / ${totM} · ${isLg ? '🏅 Liga + Playoffs Top 4 · ' : isDbl ? '🏆 Doble eliminación · ' : ''}${T.champion != null ? 'Torneo terminado' : 'Fase actual: ' + ((isDbl || isLg) && next ? next.m.label : roundName(cr))}${!isDbl && !isLg && byes ? ` · ${byes} pase${byes === 1 ? '' : 's'} directo${byes === 1 ? '' : 's'} a ${roundName(1)}` : ''}</div><div class="mini"><i style="width:${pct}%;background:var(--accent)"></i></div></div>
        ${T.division && T.division !== 'all' && SIM.DIVISIONS ? `<div class="muted" id="t-division" style="font-size:.8rem;margin-top:6px">🏷 División: ${esc((SIM.DIVISIONS.find((d) => d.id === T.division) || { label: T.division }).label)}</div>` : ''}${T.lateEntries && T.lateEntries.length ? `<div class="late-log" id="t-late-log">${T.lateEntries.map((x) => `<div>${esc(x.text)}</div>`).join('')}</div>` : ''}
        <div class="t-tools" id="t-tools">
          <div class="t-search-wrap"><input id="t-search" type="search" value="${esc(tSearch)}" placeholder="🔍 Buscar luchador en el cuadro…" autocomplete="off"><button id="t-search-clear" class="btn small ghost ${tSearch ? '' : 'hidden'}" type="button" title="Limpiar búsqueda">✖</button><span id="t-search-chip" class="t-search-chip hidden"></span></div>
          <div class="seg" role="group" aria-label="Filtro de rondas"><button type="button" data-bfilter="all" class="${tBFilter === 'all' ? 'on' : ''}">Todo el cuadro</button><button type="button" data-bfilter="final" class="${tBFilter === 'final' ? 'on' : ''}">🏆 Solo fase final (Cuartos → Final)</button></div>
        </div>
        ${isLg ? (() => {
          const st = TRN.leagueStandings(T);
          const mCard = (m, extraCls) => {
            const isNext = next && next.m === m, ready = !m.done && m.a != null && m.b != null;
            const row = (k) => { const e = ent(k); if (!e) return '<div class="p"><span class="muted">Por decidir</span></div>'; const cls = !m.done ? '' : m.winner === k ? 'w' : 'l'; return `<div class="p ${cls}"><button class="pn fp-link" type="button" data-fighter-profile="${esc(e.name)}">${esc(e.name)}</button><span class="dm">${fmt(e.carry.damage || 0)} %</span>${nightBadge(e)}</div>`; };
            const insp = m.done && m.seed != null;
            return `<div class="match ${extraCls || ''} ${isNext ? 'next' : ''} ${insp ? 'insp' : ''}" data-mid="${esc(m.id)}" data-a="${m.a != null ? m.a : ''}" data-b="${m.b != null ? m.b : ''}" ${insp ? `data-insp="${esc(m.id)}:0" title="Ver resumen médico"` : ''}>${row(m.a)}${row(m.b)}${m.method ? `<div class="mm">${esc(m.method)}${insp ? ' · 🔍 ver' : ''}</div>` : ''}${ready ? `<button class="btn small t-mplay" data-play="${esc(m.id)}:0" type="button">▶ Jugar</button>` : ''}</div>`;
          };
          const standHtml = `<div class="lg-sec" id="t-league-standings"><h3 class="dbl-h">📊 Clasificación general <small class="muted">(3 pts victoria · +1 pt bonus KO/TKO · Top 4 clasifican a Playoffs)</small></h3>
            <div class="table-wrap"><table class="lg-tbl" id="lg-standings-tbl"><thead><tr><th>Pos</th><th>Competidor</th><th>PJ</th><th>V</th><th>D</th><th>KO</th><th>Pts</th><th>Dif. daño</th><th>Daño act.</th></tr></thead><tbody>
              ${st.map((r, i) => `<tr class="${i < 4 ? 'lg-top4' : ''}"><td><b>${i + 1}.º</b>${i < 4 ? ' <span class="lg-q" title="Zona Playoffs Top 4">PO</span>' : ''}</td><td><button class="pn fp-link" type="button" data-fighter-profile="${esc(r.name)}">${esc(r.name)}</button></td><td>${r.pj}</td><td><b>${r.w}</b></td><td>${r.l}</td><td>${r.ko}</td><td class="lg-pts"><b>${r.pts}</b></td><td class="${r.dmgDiff >= 0 ? 'lv0' : 'lv3'}">${r.dmgDiff >= 0 ? '+' : ''}${r.dmgDiff}</td><td>${fmt(T.entrants[r.idx].carry.damage || 0)} %${nightBadge(T.entrants[r.idx])}</td></tr>`).join('')}
            </tbody></table></div></div>`;
          const po = T.playoffs;
          const poHtml = `<div class="lg-sec" id="t-league-playoffs"><h3 class="dbl-h">🏆 Playoffs Top 4 <small class="muted">(Semifinales 1.º vs 4.º · 2.º vs 3.º → Final + 3.º puesto)</small></h3>
            <div class="bracket big-bracket lg-po">
              <div class="bcol" data-slots="4"><h3>Semifinales</h3><div class="ms">${mCard(po.sf0)}${mCard(po.sf1)}</div></div>
              <div class="bcol cur" data-slots="2"><h3>🏆 Final y 3.º puesto</h3><div class="ms">${mCard(po.fin, 'gf-m')}<div class="third-tag" style="margin-top:8px">🥉 3.º puesto</div>${mCard(po.third, 'third-m')}</div></div>
            </div></div>`;
          const jHtml = `<div class="lg-sec" id="t-league-jornadas"><h3 class="dbl-h">📅 Fase regular · Jornadas (${T.jornadas.length})</h3>
            <div class="bracket big-bracket lg-jornadas">${T.jornadas.map((j, ji) => `<div class="bcol" data-slots="16"><h3>Jornada ${ji + 1} <small>(${j.length})</small></h3><div class="ms">${j.map((m) => mCard(m)).join('')}</div></div>`).join('')}</div></div>`;
          return standHtml + poHtml + jHtml;
        })() : isDbl ? (() => {
          const mCard = (m, extraCls) => {
            const isNext = next && next.m === m, ready = !m.done && m.a != null && m.b != null && m.a !== 'BYE' && m.b !== 'BYE';
            const row = (k) => { const e = ent(k); if (!e) return `<div class="p"><span class="muted">${k === 'BYE' || m.bye ? 'Pase directo' : 'Por decidir'}</span></div>`; const st = !m.done ? '' : m.winner === k ? 'w' : 'l'; const sd = e.seed ? `<span class="seed-b">#${e.seed}</span>` : ''; return `<div class="p ${st}">${sd}<button class="pn fp-link" type="button" data-fighter-profile="${esc(e.name)}">${esc(e.name)}</button><span class="dm">${fmt(e.carry.damage || 0)} %</span>${nightBadge(e)}</div>`; };
            if (m.bye) { const realK = m.a !== 'BYE' ? m.a : m.b; return `<div class="match bye" data-a="${realK != null && realK !== 'BYE' ? realK : ''}" data-b="">${row(realK)}<div class="mm bye-tag">⏭ Pase directo</div></div>`; }
            const insp = m.done && m.seed != null;
            const h2h = BC && m.a != null && m.b != null && m.a !== 'BYE' && m.b !== 'BYE' ? BC.lookupH2H(H2H, ent(m.a).name, ent(m.b).name) : null;
            const isRev = h2h && (!m.done ? h2h.total >= 1 : h2h.total >= 2);
            const revHtml = isRev ? `<div class="rev-tag">🔥 Revancha (${h2h.myWins}-${h2h.oppWins})</div>` : '';
            return `<div class="match ${extraCls || ''} ${isNext ? 'next' : ''} ${insp ? 'insp' : ''}" data-mid="${esc(m.id)}" data-a="${m.a != null && m.a !== 'BYE' ? m.a : ''}" data-b="${m.b != null && m.b !== 'BYE' ? m.b : ''}" ${insp ? `data-insp="${esc(m.id)}:0" title="Ver resumen médico"` : ''}>${revHtml}${row(m.a)}${row(m.b)}${m.method ? `<div class="mm">${esc(m.method)}${insp ? ' · 🔍 ver' : ''}</div>` : ''}${ready ? `<button class="btn small t-mplay" data-play="${esc(m.id)}:0" type="button">▶ Jugar</button>` : ''}</div>`;
          };
          const wCols = T.winners.map((rd, r) => `<div class="bcol" data-slots="${T.P / Math.pow(2, r)}"><h3>${esc(rd[0].label)} <small>(${rd.filter((m) => !m.bye).length})</small></h3><div class="ms">${rd.map((m) => mCard(m)).join('')}</div></div>`).join('');
          const lCols = T.losers.map((rd, lr) => `<div class="bcol" data-slots="${lr >= T.losers.length - 2 ? 4 : 16}"><h3>${esc(rd[0].label)} <small>(${rd.filter((m) => !m.bye).length})</small></h3><div class="ms">${rd.map((m) => mCard(m)).join('')}</div></div>`).join('');
          const gfCol = `<div class="bcol cur" data-slots="2"><h3>🏆 Gran Final</h3><div class="ms">${mCard(T.gf, 'gf-m')}${T.gfReset && T.gfReset.active ? `<div class="reset-tag">🔥 BRACKET RESET (DESEMPATE)</div>${mCard(T.gfReset, 'gfr-m')}` : ''}</div></div>`;
          return `<div class="dbl-sec" id="t-winners"><h3 class="dbl-h">👑 Cuadro de Ganadores (Invictos)</h3><div class="bracket big-bracket">${wCols}${gfCol}</div></div>
            <div class="dbl-sec" id="t-losers"><h3 class="dbl-h">🔥 Cuadro de Repesca (1 derrota · 3.º puesto al perdedor de la Final de Repesca)</h3><div class="bracket big-bracket">${lCols}</div></div>`;
        })() : `<div class="bracket big-bracket" style="margin-top:12px">${T.rounds.map((rd, r) => {
          const slots = T.P / Math.pow(2, r);
          return `<div class="bcol ${r === cr ? 'cur' : ''}" data-slots="${slots}"><h3>${roundName(r)} <small>(${realOf(rd).length})</small></h3><div class="ms">${rd.map((m, mi) => {
          const isNext = next && next.m === m, ready = m.winner == null && m.a != null && m.b != null;
          const row = (k) => { const e = ent(k); if (!e) return `<div class="p"><span class="muted">${m.bye ? 'Pase directo' : 'Por decidir'}</span></div>`; const st = m.winner == null ? '' : m.winner === k ? 'w' : 'l'; const sd = e.seed ? `<span class="seed-b">#${e.seed}</span>` : ''; return `<div class="p ${st}">${sd}<button class="pn fp-link" type="button" data-fighter-profile="${esc(e.name)}" title="Ver ficha de ${esc(e.name)}">${esc(e.name)}</button><span class="dm">${fmt(e.carry.damage || 0)} %</span>${nightBadge(e)}</div>`; };
          if (m.bye) return `<div class="match bye" data-a="${m.a != null ? m.a : ''}" data-b="">${row(m.a)}<div class="mm bye-tag">⏭ Pase directo</div></div>`;
          const insp = m.winner != null && m.seed != null;
          const h2h = BC && m.a != null && m.b != null ? BC.lookupH2H(H2H, ent(m.a).name, ent(m.b).name) : null;
          const isRev = h2h && (m.winner == null ? h2h.total >= 1 : h2h.total >= 2);
          const revHtml = isRev ? `<div class="rev-tag">🔥 Revancha (${h2h.myWins}-${h2h.oppWins})</div>` : '';
          return `<div class="match ${isNext ? 'next' : ''} ${insp ? 'insp' : ''}" data-a="${m.a != null ? m.a : ''}" data-b="${m.b != null ? m.b : ''}" ${insp ? `data-insp="${r}:${mi}" title="Ver resumen médico"` : ''}>${revHtml}${row(m.a)}${row(m.b)}${m.method ? `<div class="mm">${esc(m.method)}${insp ? ' · 🔍 ver' : ''}</div>` : ''}${ready ? `<button class="btn small t-mplay" data-play="${r}:${mi}" type="button">▶ Jugar</button>` : ''}</div>`;
        }).join('')}${r === T.rounds.length - 1 && T.thirdMatch ? (() => {
          const tm = T.thirdMatch, tReady = tm.winner == null && tm.a != null && tm.b != null, tNext = next && next.r === 'third', tInsp = tm.winner != null && tm.seed != null;
          const tRow = (k) => { const e = ent(k); if (!e) return '<div class="p"><span class="muted">Perdedor semifinal</span></div>'; const st = tm.winner == null ? '' : tm.winner === k ? 'w' : 'l'; const sd = e.seed ? `<span class="seed-b">#${e.seed}</span>` : ''; return `<div class="p ${st}">${sd}<button class="pn fp-link" type="button" data-fighter-profile="${esc(e.name)}">${esc(e.name)}</button><span class="dm">${fmt(e.carry.damage || 0)} %</span>${nightBadge(e)}</div>`; };
          return `<div class="match third-m ${tNext ? 'next' : ''} ${tInsp ? 'insp' : ''}" id="t-third-card" data-a="${tm.a != null ? tm.a : ''}" data-b="${tm.b != null ? tm.b : ''}" ${tInsp ? 'data-insp="third:0" title="Ver resumen médico"' : ''}><div class="third-tag">🥉 Combate por el 3.º puesto</div>${tRow(tm.a)}${tRow(tm.b)}${tm.method ? `<div class="mm">${esc(tm.method)}${tInsp ? ' · 🔍 ver' : ''}</div>` : ''}${tReady ? '<button class="btn small t-mplay" data-play="third:0" type="button">▶ Jugar 3.º puesto</button>' : ''}</div>`;
        })() : ''}</div></div>`;
        }).join('')}</div>`}
        <p class="muted" style="font-size:.78rem;margin:8px 0 0">El % junto a cada nombre es el daño acumulado que arrastra en el torneo. Pulsa un combate terminado para ver su resumen médico.</p></div>`;
    const play = $('#t-play'); if (play) play.addEventListener('click', () => playTourneyMatch());
    const bcBtn = $('#t-broadcast'); if (bcBtn) bcBtn.addEventListener('click', () => { const ph = $('#t-bc-phase'); startBroadcast(ph ? ph.value : 'qf'); });
    const sr = $('#t-simr'); if (sr) sr.addEventListener('click', () => simulateRest(true));
    bindBeltButtons('#tourney');
    const sa = $('#t-sima'); if (sa) sa.addEventListener('click', () => simulateRest(false));
    const pBtn = $('#t-poster-btn'); if (pBtn) pBtn.addEventListener('click', () => downloadTourneyPoster());
    const sIn = $('#t-search'); if (sIn) sIn.addEventListener('input', (e) => { tSearch = e.target.value; applyBracketFilter(); });
    const sCl = $('#t-search-clear'); if (sCl) sCl.addEventListener('click', () => { tSearch = ''; if (sIn) sIn.value = ''; applyBracketFilter(); });
    $$('#tourney [data-bfilter]').forEach((b) => b.addEventListener('click', () => { tBFilter = b.dataset.bfilter; applyBracketFilter(); }));
    applyBracketFilter();
    const edIn = $('#t-ed-in');
    if (edIn) edIn.addEventListener('change', () => { T.editionName = edIn.value.trim() || defaultEditionName(); saveT(); renderTourney(); });
    const parseR = (x) => (x === 'third' || isNaN(+x) ? x : +x);
    $$('#tourney [data-play]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); const parts = b.dataset.play.split(':'); playTourneyMatch(parseR(parts[0]), +parts[1]); }));
    $$('#tourney [data-insp]').forEach((b) => b.addEventListener('click', () => { const parts = b.dataset.insp.split(':'); inspectMatch(parseR(parts[0]), +parts[1]); }));
    const csel = $('#t-chal-sel'), cbtn = $('#t-chal-btn');
    if (csel && cbtn) csel.addEventListener('change', () => { const c = CAR.get(csel.value); if (c) { cbtn.dataset.cid = c.id; cbtn.textContent = `🔥 Retar al campeón contra 🔒 ${c.data.name}`; } });
    if (cbtn) cbtn.addEventListener('click', () => startTitleChallenge(csel ? csel.value : cbtn.dataset.cid));
    $('#t-abort').addEventListener('click', () => { if (T.champion != null || tAbort) { T = null; tAbort = false; tSel.clear(); saveT(); } else tAbort = true; renderTourney(); });
    const enroll = $('#t-enroll'); if (enroll) enroll.addEventListener('click', openLateDialog);
    renderCountdown(); tickCountdown();
  }

  const cp = (o) => JSON.parse(JSON.stringify(o || {}));
  function getMatch(r, mi) {
    if (!T) return null;
    if (T.format === 'league' && TRN) return TRN.leagueFindMatch(T, r);
    if (T.format === 'double' && TRN) return TRN.findMatch(T, r);
    return r === 'third' ? T.thirdMatch : (T.rounds[r] && T.rounds[r][mi]);
  }
  function matchOpts(r, mi) {
    const m = getMatch(r, mi), A = T.entrants[m.a], B = T.entrants[m.b];
    const rds = (T.format === 'double' || T.format === 'league') ? (m.rounds || 3) : (r === T.rounds.length - 1 ? 5 : 3);
    return { m, A, B, rounds: rds, init: [nightInit(A), nightInit(B)] };
  }

  /* ---------- v5.9: desgaste de la noche del torneo + revisión médica pre-combate ---------- */
  function recoverNight(carry) {
    const o = cp(carry || {});
    if (o.night !== true) return o;
    const up = (v, frac, cap) => (v == null ? v : Math.min(cap, v + (cap - v) * frac));
    o.damage = Math.max(0, (+o.damage || 0) * 0.82);
    o.chin = up(o.chin, 0.25, 100);
    o.neck = up(o.neck, 0.25, 100);
    if (o.eyeSwL != null) o.eyeSwL = o.eyeSwL * 0.7;
    if (o.eyeSwR != null) o.eyeSwR = o.eyeSwR * 0.7;
    if (o.handWear != null) o.handWear = o.handWear * 0.65;
    if (o.cutSev != null) o.cutSev = o.cutSev * 0.7;
    o.shoulder = up(o.shoulder, 0.35, 100);
    ['tisL', 'tisR', 'earL', 'earR'].forEach((k) => { if (o[k] != null) o[k] = o[k] * 0.85; });
    return o;
  }
  function nightBadge(e) {
    if (!e) return '';
    if (e.lateEntry) {
      const base = Object.assign({}, e, { lateEntry: false });
      return ' <span class="night-badge is-late" title="Inscripción con el torneo abierto">➕ inscripción tardía</span>' + nightBadge(base);
    }
    if (e.withdrawn) return ' <span class="night-badge is-out" title="Retirado en la revisión médica pre-combate">🩺 retirado</span>';
    if (e.reserve) return ' <span class="night-badge is-res" title="Reserva que entró por retirada médica">🔁 reserva</span>';
    const c = e.carry || {};
    if (c.night !== true) return '';
    const bits = [];
    if (c.chin != null && c.chin < 80) bits.push(`🦴${Math.round(c.chin)}`);
    if (c.neck != null && c.neck < 80) bits.push(`🔩${Math.round(c.neck)}`);
    if (Math.max(c.eyeSwL || 0, c.eyeSwR || 0) >= 30) bits.push(`👁${Math.round(Math.max(c.eyeSwL || 0, c.eyeSwR || 0))}`);
    if ((c.cutSev || 0) >= 18) bits.push(`🩸${Math.round(c.cutSev)}`);
    if (c.shoulder != null && c.shoulder < 85) bits.push(`💪${Math.round(c.shoulder)}`);
    return bits.length ? ` <span class="night-badge" title="Desgaste acumulado en la noche del torneo">${bits.join(' ')}</span>` : '';
  }
  function nightInit(ent) {
    const o = recoverNight(ent && ent.carry ? ent.carry : { damage: 0 });
    const car = ent && ent.careerId ? CAR.get(ent.careerId) : null;
    if (car && CAR.koFear) o.koFear = CAR.koFear(car);
    if (car && CAR.concussionLoad && o.careerConcLoad == null) o.careerConcLoad = CAR.concussionLoad(car);
    if (car && car.train) o.train = Object.assign({}, car.train);
    if (car && CAR.activeFracturesOf) o.activeFractures = CAR.activeFracturesOf(car);
    if (car && CAR.weakSideStatus) o.weakSide = CAR.weakSideStatus(car);
    if (ent && ent._scat) o.scat = ent._scat;
    return o;
  }
  function markNightCarry(carry) { const o = cp(carry || {}); o.night = true; return o; }
  function medicalPrecheck(ent) {
    if (!ent) return { ok: true };
    const c = recoverNight(ent.carry || {});
    const car = ent.careerId ? CAR.get(ent.careerId) : null;
    const reasons = [];
    // Solo una baja médica previa larga (≥ 30 d) retira; el desgaste de la misma noche se valora por el estado real
    if (car && CAR.suspendedDays(car) >= 30 && !(ent.carry && ent.carry.night === true)) reasons.push(`baja médica previa (${CAR.suspendedDays(car)} d)`);
    const ds = car && CAR.delayedStatus ? CAR.delayedStatus(car) : null;
    if (ds && ds.state === 'revealed') reasons.push('síntomas de conmoción retardada');
    if (c.chin != null && c.chin < 38) reasons.push(`mandíbula comprometida (${Math.round(c.chin)} %)`);
    if (Math.max(c.eyeSwL || 0, c.eyeSwR || 0) >= 85) reasons.push('ojo cerrado por inflamación');
    if ((c.cutSev || 0) >= 80) reasons.push(`corte grave sin cerrar (${Math.round(c.cutSev)} %)`);
    if ((c.damage || 0) >= 80) reasons.push(`daño acumulado ${Math.round(c.damage)} %`);
    if (c.neck != null && c.neck < 22) reasons.push(`cuello al límite (${Math.round(c.neck)} %)`);
    // v6.2: Test cognitivo previo tipo SCAT integrado en la revisión médica pre-combate
    let scat = null;
    if (CAR.runScatTest) {
      scat = CAR.runScatTest(car, { carry: c });
      ent._scat = scat;
      if (!scat.passed) reasons.push(`test SCAT fallado (${scat.score}/${scat.base} · ${scat.reason})`);
    }
    return { ok: reasons.length === 0, reasons, scat };
  }
  function allTourneyMatches(t) {
    if (!t) return [];
    if (t.format === 'double' && TRN) return TRN.allMatches ? TRN.allMatches(t) : [];
    if (t.format === 'league' && TRN) return TRN.leagueAllMatches ? TRN.leagueAllMatches(t) : [];
    const out = [];
    (t.rounds || []).forEach((rd) => rd.forEach((m) => out.push(m)));
    if (t.thirdMatch) out.push(t.thirdMatch);
    return out;
  }
  function findReserve(t) {
    const used = new Set((t.entrants || []).map((e) => e.careerId).filter(Boolean));
    const usedNames = new Set((t.entrants || []).map((e) => String(e.name || '').trim().toLowerCase()));
    return CAR.list().find((c) => c && c.protected !== true && !used.has(c.id) && !usedNames.has(String(c.data.name || '').trim().toLowerCase()) && CAR.suspendedDays(c) === 0) || null;
  }
  function replaceEntrantInPending(t, oldK, newK) {
    allTourneyMatches(t).forEach((m) => {
      if (!m) return;
      const done = m.done || m.winner != null;
      if (done) return;
      if (m.a === oldK) m.a = newK;
      if (m.b === oldK) m.b = newK;
    });
  }
  function walkoverMatch(r, mi, winnerSlot) {
    const m = getMatch(r, mi); if (!m) return false;
    const ids = [m.a, m.b];
    const wIdx = ids[0] === winnerSlot ? 0 : 1;
    const mk = (k) => ({ damage: (T.entrants[k] && T.entrants[k].carry && T.entrants[k].carry.damage) || 0, carry: (T.entrants[k] && T.entrants[k].carry) || { damage: 0 }, inj: {}, suspensionDays: 0, maxForce: 0, maxG: 0 });
    const ev = { result: { winner: wIdx, method: 'Walkover (retirada médica)', text: 'Walkover por retirada médica' }, summary: [mk(ids[0]), mk(ids[1])] };
    // registrar sin contar como combate ni KO
    if (T.format === 'league' && TRN) TRN.recordLeagueMatch(T, r, wIdx, { method: ev.result.method, rounds: 0 });
    else if (T.format === 'double' && TRN) TRN.recordDoubleMatch(T, r, wIdx, { method: ev.result.method, rounds: 0 });
    else { m.winner = ids[wIdx]; m.method = ev.result.method; advance(T, r, mi, m.winner); }
    m.walkover = true;
    if (T.champion != null) finalizeTourney();
    return true;
  }
  // Devuelve true si el cruce quedó resuelto sin pelear (walkover) o se sustituyó a alguien
  function preFightReview(r, mi) {
    const m = getMatch(r, mi); if (!m || m.done || m.winner != null || m.bye) return false;
    if (m.a == null || m.b == null || m.a === 'BYE' || m.b === 'BYE') return false;
    if (m.preChecked) return false;
    m.preChecked = true;
    T.nightLog = T.nightLog || [];
    const notes = [];
    [0, 1].forEach((side) => {
      const k = side === 0 ? m.a : m.b;
      const ent = T.entrants[k]; if (!ent || ent.withdrawn) return;
      const chk = medicalPrecheck(ent);
      if (chk.ok) {
        if (chk.scat && chk.scat.borderline) notes.push(`🧠 Revisión SCAT previa: ${ent.name} apto justo (${chk.scat.score}/${chk.scat.base} · riesgo de 2.º impacto).`);
        return;
      }
      ent.withdrawn = true;
      const res = findReserve(T);
      if (res) {
        const nk = T.entrants.length;
        T.entrants.push({ name: res.data.name, data: norm(res.data), careerId: res.id, carry: { damage: res.damage || 0 }, reserve: true });
        replaceEntrantInPending(T, k, nk);
        notes.push(`🩺 Revisión médica pre-combate: ${ent.name} retirado (${chk.reasons.join(', ')}). Entra el reserva ${res.data.name}.`);
      } else {
        notes.push(`🩺 Revisión médica pre-combate: ${ent.name} retirado (${chk.reasons.join(', ')}). Sin reservas disponibles.`);
        m._withdrawnSide = side;
      }
    });
    notes.forEach((t) => T.nightLog.push({ ts: Date.now(), text: t }));
    const aOut = T.entrants[m.a] && T.entrants[m.a].withdrawn;
    const bOut = T.entrants[m.b] && T.entrants[m.b].withdrawn;
    if (aOut || bOut) {
      let winnerK;
      if (aOut && bOut) {
        const dmg = (k) => (T.entrants[k].carry && T.entrants[k].carry.damage) || 0;
        winnerK = dmg(m.a) <= dmg(m.b) ? m.a : m.b;
      } else winnerK = aOut ? m.b : m.a;
      const loserK = winnerK === m.a ? m.b : m.a;
      T.entrants[winnerK].withdrawn = false;
      const loserName = T.entrants[loserK].name;
      const winName = T.entrants[winnerK].name;
      walkoverMatch(r, mi, winnerK);
      T.nightLog.push({ ts: Date.now(), text: `🚶 Walkover: ${winName} pasa sin pelear por retirada médica de ${loserName} (no cuenta como KO).` });
      saveT();
      return true;
    }
    if (notes.length) { m.preChecked = false; saveT(); }
    return false;
  }
  function playTourneyMatch(r, mi, opts) {
    opts = opts || {};
    if (!T) return;
    if (r == null) { const nm = nextMatch(); if (!nm) return; r = nm.r; mi = nm.mi; }
    const m = getMatch(r, mi); if (!m || m.done || m.winner != null || m.a == null || m.b == null || m.a === 'BYE' || m.b === 'BYE') return;
    if (preFightReview(r, mi)) { renderTourney(); return; }
    AUD.unlock();
    const o = matchOpts(r, mi);
    const isDbl = T.format === 'double' && !!TRN, isLg = T.format === 'league' && !!TRN;
    const isKey = isLg ? (m.phase === 'po') : isDbl ? TRN.isKeyDoubleMatch(T, m) : ((r === 'third' ? 3 : T.P / Math.pow(2, r)) <= 8);
    const lbl = (isDbl || isLg) ? m.label : roundName(r);
    const isTitle = isLg ? (m.id === 'PO_FIN') : isDbl ? (m.bracket === 'GF' || m.bracket === 'GFR') : (r === T.rounds.length - 1);
    const fightOpt = {
      a: o.A.data, b: o.B.data, rounds: o.rounds, init: o.init, mustWin: true, autoStart: !!opts.isBroadcast,
      ctx: { mode: 'tourney', r, mi, label: `${T.editionName || 'Torneo'} · ${lbl}`, careerIds: [o.A.careerId, o.B.careerId], tInit: cp(o.init), tRounds: o.rounds }
    };
    if (BC && (isKey || opts.forceFaceOff) && !opts.skipFaceOff) {
      openFaceOff({
        a: o.A.data, b: o.B.data,
        carA: o.A.careerId ? CAR.get(o.A.careerId) : null, carB: o.B.careerId ? CAR.get(o.B.careerId) : null,
        init: o.init, rounds: o.rounds, label: `🏆 ${(T.editionName || 'TORNEO').toUpperCase()} · ${lbl.toUpperCase()}`,
        isTitle, isBroadcast: !!opts.isBroadcast, autoSec: opts.isBroadcast ? 2.5 : 0,
        onGo: () => beginFight(fightOpt)
      });
    } else beginFight(fightOpt);
  }
  // Registra el resultado de un combate del torneo (en vivo o simulado, Single o Double)
  function recordMatch(r, mi, ev, meta) {
    const m = getMatch(r, mi); if (!m || m.done || m.winner != null) return false;
    const ids = [m.a, m.b], wIdx = ev.result.winner === 1 ? 1 : 0;
    const label = `Torneo · ${(T.format === 'double' || T.format === 'league') ? (m.label || r) : roundName(r)}`;
    ids.forEach((k, i) => {
      const prevConcN = (T.entrants[k].carry && T.entrants[k].carry.concNight) || 0;
      const nc = markNightCarry(ev.summary[i].carry);
      nc.concNight = prevConcN + ((ev.summary[i].inj && ev.summary[i].inj.concEvents) || 0);
      T.entrants[k].carry = nc;
      const cid = T.entrants[k].careerId; if (cid && CAR.get(cid)) CAR.applyFight(cid, ev.summary[i], ev.result, i, T.entrants[ids[1 - i]].name, label);
    });
    if (T.format === 'league' && TRN) {
      TRN.recordLeagueMatch(T, r, wIdx, { method: ev.result.method, seed: meta.seed, init: meta.init, rounds: meta.rounds, stats: meta.stats, dmgA: ev.summary[0].damage, dmgB: ev.summary[1].damage });
    } else if (T.format === 'double' && TRN) {
      TRN.recordDoubleMatch(T, r, wIdx, { method: ev.result.method, seed: meta.seed, init: meta.init, rounds: meta.rounds, stats: meta.stats });
    } else {
      m.winner = ids[wIdx]; m.method = ev.result.method; m.seed = meta.seed; m.init = meta.init; m.rounds = meta.rounds; if (meta.stats) m.stats = meta.stats;
      advance(T, r, mi, m.winner);
    }
    if (T.champion != null) finalizeTourney();
    return true;
  }
  function tourneyResult(ev) {
    if (!T) return;
    recordMatch(fightCtx.r, fightCtx.mi, ev, { seed: sim.seed, init: fightCtx.tInit || cp(sim.init), rounds: fightCtx.tRounds || ((T && T.format === 'double' ? (fightCtx.r === 'GF_0' || fightCtx.r === 'GFR_0') : (T && T.rounds && fightCtx.r === T.rounds.length - 1)) ? 5 : 3), stats: HOFM ? HOFM.matchStats(sim, ev) : null });
    saveT();
  }
  // ⚡ Simula al instante la ronda actual (onlyRound) o todo lo que queda
  function simulateRest(onlyRound, stopAtSlots) {
    if (!T) return 0;
    const isDbl = T.format === 'double' && !!TRN, isLg = T.format === 'league' && !!TRN;
    const cr = currentRound(); if (cr == null) return 0;
    const firstWaveIds = onlyRound && (isDbl || isLg) ? new Set((isLg ? TRN.leagueCurrentWave(T) : TRN.currentWaveMatches(T)).map((m) => m.id)) : null;
    const t0 = performance.now(); let n = 0; const logs = [];
    for (;;) {
      const nm = nextMatch();
      if (!nm) break;
      if (onlyRound) {
        if ((isDbl || isLg) && !firstWaveIds.has(nm.r)) break;
        if (!isDbl && !isLg && nm.r !== cr) break;
      }
      const mSlots = isLg ? (nm.m.phase === 'po' ? (nm.m.id === 'PO_FIN' ? 2 : 4) : 16) : isDbl ? (TRN.isKeyDoubleMatch(T, nm.m) ? (nm.m.bracket === 'GF' || nm.m.bracket === 'GFR' ? 2 : 4) : 16) : (nm.r === 'third' ? 3 : (T.P / Math.pow(2, nm.r)));
      if (stopAtSlots && mSlots <= stopAtSlots) break;
      if (preFightReview(nm.r, nm.mi)) { n++; continue; }
      const o = matchOpts(nm.r, nm.mi), seed = (Math.random() * 2 ** 31) >>> 0;
      const s = SIM.simulateFight(o.A.data, o.B.data, { rounds: o.rounds, seed, init: cp(o.init), mustWin: true });
      const ev = s.events[s.events.length - 1];
      recordMatch(nm.r, nm.mi, ev, { seed: s.seed != null ? s.seed : seed, init: o.init, rounds: o.rounds, stats: HOFM ? HOFM.matchStats(s, ev) : null });
      if (BC) BC.recordH2H(H2H, o.A.name, o.B.name, ev.result.winner, ev.result.method, Date.now());
      if (ELOM) ELOM.updateElo(ELO, o.A.name, o.B.name, ev.result.winner, ev.result.method, Date.now());
      if (HOFM) RECORDS = HOFM.updateRecordsFromFight(RECORDS, s, ev, Date.now());
      logs.push({ id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + n, ts: Date.now(), day: CAR.day, mode: 'tourney', ctx: `Torneo · ${roundName(nm.r)} (simulado)`, seed,
        fighters: [o.A, o.B].map((x) => ({ id: x.careerId || null, name: x.name })), result: { winner: ev.result.winner, method: ev.result.method, text: ev.result.text },
        damage: ev.summary.map((x) => Math.round(x.damage)), suspension: ev.summary.map((x) => x.suspensionDays) });
      n++;
    }
    logs.forEach((f) => DB.addFight(f));
    if (n > 0 && BC) saveH2H();
    if (n > 0 && ELOM) saveElo();
    if (n > 0) refreshRecordsFromState();
    saveT();
    window.__psim.lastSimMs = Math.round(performance.now() - t0);
    renderTourney(); renderHof(); renderLibrary(); renderCareer();
    return n;
  }
  // 🔍 Reabre el resumen médico de un combate terminado (se reproduce con la misma semilla)
  function inspectMatch(r, mi) {
    const m = getMatch(r, mi); if (!m || m.seed == null) return;
    const A = T.entrants[m.a], B = T.entrants[m.b];
    runId++;
    sim = SIM.simulateFight(A.data, B.data, { rounds: m.rounds || 3, seed: m.seed, init: cp(m.init), mustWin: true });
    sim.init = m.init || []; sim.applied = true; finished = true;
    fightCtx = { mode: 'tourney', r, mi, label: `Torneo · ${roundName(r)}`, careerIds: [A.careerId, B.careerId], inspect: true };
    const ev = sim.events[sim.events.length - 1];
    renderSummary(ev); show('summary');
  }


  /* ---------- v6.1: inscripción tardía con el torneo abierto ---------- */
  const lateEmpty = (v) => v == null || v === 'BYE';
  const latePlayed = (m) => !!m && !m.bye && !!(m.done || m.winner != null);
  const lateName = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  let lateState = null;

  function lateLockReason(t) {
    if (!t || t.champion != null) return 'No hay ningún torneo en curso.';
    if (typeof bcState !== 'undefined' && bcState && bcState.active) return 'Detén la retransmisión antes de inscribir a un competidor.';
    if (foState && foState.open) return 'Hay un cara a cara pendiente. Termínalo antes de inscribir a un competidor.';
    if (sim && !finished && fightCtx && fightCtx.mode === 'tourney' && !fightCtx.inspect && t === T) {
      const m = getMatch(fightCtx.r, fightCtx.mi);
      if (m && !m.done && m.winner == null) return 'Hay un combate del torneo en curso. Termínalo antes de inscribir a un competidor.';
    }
    return '';
  }
  function lateEnrolled(t, c) {
    return (t.entrants || []).some((e) => e && !e.lateRemoved && (e.careerId === c.id || lateName(e.name) === lateName(c.data.name)));
  }
  function lateHasFought(t, k) {
    return allTourneyMatches(t).some((m) => latePlayed(m) && (m.a === k || m.b === k || m.winner === k || m.loser === k));
  }
  function lateLeagueEnded(t) {
    return !!t && t.format === 'league' && (!!t.playoffsSeeded || (t.jornadas || []).every((j) => j.every((m) => m.done)));
  }
  function lateEntrantName(t, k) {
    return lateEmpty(k) || !t.entrants[k] ? 'hueco vacío' : t.entrants[k].name;
  }
  function doubleDescendants(t, start) {
    const all = TRN.allMatches(t);
    const seen = new Set([start]), queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const m = queue[i];
      [m.winTo, m.loseTo].filter(Boolean).forEach((to) => {
        const d = all.find((x) => x.id === to.id);
        if (d && !seen.has(d)) { seen.add(d); queue.push(d); }
      });
      if (m === t.gf && t.gfReset && t.gfReset.active && !seen.has(t.gfReset)) { seen.add(t.gfReset); queue.push(t.gfReset); }
    }
    return queue;
  }
  function resetLateResult(m) {
    m.winner = null;
    if ('loser' in m || 'done' in m) m.loser = null;
    if ('done' in m) m.done = false;
    m.bye = false;
    m.method = m.phase ? '' : null;
    delete m.preChecked;
  }

  // Huecos estructurales: no incluye las plazas que esperan al ganador de un combate anterior.
  function lateFreeSlots(t, includeBlocked) {
    const out = [];
    if (!t || t.champion != null) return out;
    const add = (key, m, slot, label, blocked) => {
      const other = slot === 'a' ? m.b : m.a;
      const desc = `${label} · ${lateEmpty(other) ? 'hueco vacío' : 'contra ' + lateEntrantName(t, other)}${m.bye ? ' (pase directo)' : ''}`;
      if (!blocked || includeBlocked) out.push({ key, slot, label: desc, blocked: !!blocked });
    };
    if (t.format === 'league') {
      if (!lateLeagueEnded(t)) out.push({ key: 'league', slot: '', label: 'Añadir a la liga: jugará contra todos los inscritos', blocked: false });
      return out;
    }
    if (t.format === 'double' && TRN) {
      const all = TRN.allMatches(t);
      all.forEach((m) => {
        if (latePlayed(m)) return;
        let offered = false;
        ['a', 'b'].forEach((slot, si) => {
          if (offered || !lateEmpty(m[slot])) return;
          if (m.bracket === 'GF' || m.bracket === 'GFR' || m.bracket === undefined) {
            if (!(m.bracket === 'W')) return;
          }
          const feeder = all.find((x) => (x.winTo && x.winTo.id === m.id && x.winTo.slot === si) || (x.loseTo && x.loseTo.id === m.id && x.loseTo.slot === si));
          if (!m.bye && m[slot] == null && feeder) {
            if (!feeder.done) return; // espera al ganador/perdedor anterior
          }
          if (!m.bye && !(m.bracket === 'W' && m.roundIdx === 0) && m[slot] !== 'BYE') {
            // hueco vacío solo si su origen ya terminó sin enviar a nadie
            if (!feeder || !feeder.done) return;
          }
          // Prioriza los pases directos iniciales; los pases de repesca también permiten entrar
          // si ninguna de sus continuaciones se ha jugado.
          const deps = doubleDescendants(t, m);
          const blocked = deps.some(latePlayed);
          add('D:' + m.id, m, slot, m.label || m.id, blocked);
          if (lateEmpty(m.a) && lateEmpty(m.b)) offered = true;
        });
      });
      // Prioridad: pases directos iniciales. Solo si ya no quedan, se ofrecen otros huecos
      // del cuadro de Ganadores, para que el nuevo competidor entre con cero derrotas.
      const initial = out.filter((x) => x.key.startsWith('D:W_0_'));
      if (initial.some((x) => !x.blocked)) return includeBlocked ? out.filter((x) => x.key.startsWith('D:W_')) : initial.filter((x) => !x.blocked);
      return out.filter((x) => x.key.startsWith('D:W_'));
    }
    (t.rounds || []).forEach((rd, r) => rd.forEach((m, mi) => {
      if (!m || latePlayed(m)) return;
      let offered = false;
      ['a', 'b'].forEach((slot, si) => {
        if (offered || !lateEmpty(m[slot])) return;
        if (r > 0 && !m.bye) {
          const feeder = t.rounds[r - 1] && t.rounds[r - 1][mi * 2 + si];
          if (!feeder || feeder.winner == null) return;
        }
        let blocked = false, rr = r, ii = mi, cur = m;
        while (rr + 1 < t.rounds.length) {
          const nr = rr + 1, ni = Math.floor(ii / 2), nx = t.rounds[nr][ni];
          if (latePlayed(nx)) { blocked = true; break; }
          if (cur.bye && t.thirdMatch && rr === t.rounds.length - 2 && latePlayed(t.thirdMatch)) { blocked = true; break; }
          if (!nx.bye) break;
          rr = nr; ii = ni; cur = nx;
        }
        add(`S:${r}:${mi}`, m, slot, slotName((t.P || t.rounds[0].length * 2) / Math.pow(2, r)), blocked);
        if (lateEmpty(m.a) && lateEmpty(m.b)) offered = true;
      });
    }));
    return out;
  }

  function lateReplaceable(t) {
    if (!t || t.champion != null) return [];
    const ms = allTourneyMatches(t).filter(Boolean);
    const out = [];
    (t.entrants || []).forEach((e, k) => {
      if (!e || e.lateRemoved || e.withdrawn) return;
      if (lateHasFought(t, k)) return;
      if (!ms.some((m) => m.a === k || m.b === k || (m.bye && m.winner === k))) return;
      out.push({ k, name: e.name });
    });
    return out;
  }

  function lateDivision(t) {
    let id = t && t.division;
    if (id === undefined) id = tDiv;
    if (!id || id === 'all') return null;
    return (SIM.DIVISIONS || []).find((d) => d.id === id) || null;
  }

  function lateCandidates(t) {
    return CAR.list().filter((c) => c && c.data && !lateEnrolled(t, c)).map((c) => {
      const susp = Math.max(CAR.suspendedDays(c) || 0, CAR.suspendedDaysByName(c.data.name) || 0);
      return { c, susp, suspUntil: Math.max(CAR.suspendedUntilTs(c) || 0, CAR.suspendedUntilByName(c.data.name) || 0) };
    });
  }

  function applyLateFreeSlot(t, choice, nk) {
    if (t.format === 'league') {
      const active = t.entrants.map((e, i) => i).filter((i) => i !== nk && t.entrants[i] && !t.entrants[i].lateRemoved);
      let current = t.jornadas.findIndex((j) => j.some((m) => !m.done));
      if (current < 0) current = t.jornadas.length;
      active.forEach((opp) => {
        let ji = -1;
        for (let j = current; j < t.jornadas.length; j++) {
          const round = t.jornadas[j];
          if (!round.some((m) => !m.done)) continue;
          if (round.some((m) => m.a === opp || m.b === opp || m.a === nk || m.b === nk)) continue;
          ji = j; break;
        }
        if (ji < 0) { t.jornadas.push([]); ji = t.jornadas.length - 1; }
        const used = new Set(TRN.leagueAllMatches(t).map((m) => m.id));
        let id = `LG_late_${nk}_${opp}`, n = 1;
        while (used.has(id)) id = `LG_late_${nk}_${opp}_${n++}`;
        t.jornadas[ji].push({
          id, phase: 'reg', jornada: ji + 1, label: `Jornada ${ji + 1}`,
          a: opp, b: nk, done: false, winner: null, loser: null,
          method: '', seed: null, init: null, rounds: 3, stats: null, dmgA: 0, dmgB: 0, lateEntry: true
        });
      });
      TRN.propagateLeague(t);
      return;
    }
    if (t.format === 'double') {
      const m = TRN.findMatch(t, choice.key.slice(2));
      const deps = doubleDescendants(t, m);
      deps.forEach((d) => {
        if (d !== m) { d.a = null; d.b = null; }
        if (d === m || d.bye || !d.done) resetLateResult(d);
      });
      m[choice.slot] = nk;
      TRN.propagate(t);
      return;
    }
    const [, rs, ms] = choice.key.split(':');
    const r = +rs, mi = +ms;
    // Retira los avances automáticos producidos por el pase directo.
    let rr = r, ii = mi;
    const m = t.rounds[r][mi];
    while (m && t.rounds[rr] && t.rounds[rr][ii] && t.rounds[rr][ii].bye) {
      const cur = t.rounds[rr][ii];
      const prev = cur.winner;
      resetLateResult(cur);
      if (rr + 1 >= t.rounds.length) break;
      const nr = rr + 1, ni = Math.floor(ii / 2), nx = t.rounds[nr][ni];
      const slot = ii % 2 === 0 ? 'a' : 'b';
      if (nx[slot] === prev) nx[slot] = null;
      delete nx.preChecked;
      rr = nr; ii = ni;
    }
    m[choice.slot] = nk;
    delete m.preChecked;
    t.total = (t.total || 0) + 1;
  }

  function enrollLate(cid, mode, target, confirmDivision) {
    const t = T;
    const fail = (error) => ({ ok: false, error });
    const lock = lateLockReason(t);
    if (lock) return fail(lock);
    const c = CAR.get(cid);
    if (!c || !c.data) return fail('Elige un competidor de la biblioteca.');
    if (lateEnrolled(t, c)) return fail(`${c.data.name} ya está inscrito en este torneo.`);
    const susp = Math.max(CAR.suspendedDays(c) || 0, CAR.suspendedDaysByName(c.data.name) || 0);
    if (susp > 0) return fail(`${c.data.name} tiene una baja médica: le quedan ${susp} día${susp === 1 ? '' : 's'}.`);
    const data = norm(c.data);
    const div = lateDivision(t);
    const myDiv = SIM.weightDivision(data.weight);
    if (div && myDiv.id !== div.id && !confirmDivision) return fail(`${data.name} está fuera de la división ${div.label}. Confirma que quieres inscribirlo igualmente.`);
    let choice = null, old = null;
    if (mode === 'free') {
      choice = lateFreeSlots(t).find((x) => x.key === target);
      if (!choice) return fail('Ese hueco ya no está disponible. Elige otro hueco o sustituye a un inscrito.');
    } else if (mode === 'replace') {
      if (target === '' || target == null) return fail('Elige a quién quieres sustituir.');
      old = lateReplaceable(t).find((x) => x.k === +target);
      if (!old) return fail('Ese inscrito no puede ser sustituido: ya ha peleado o ya no está en el cuadro.');
    } else return fail('Elige cómo entra el competidor.');

    // Aplica sobre una copia para no dejar el cuadro a medias si algo falla.
    const next = JSON.parse(JSON.stringify(t));
    const nk = next.entrants.length;
    const damage = CAR.currentDamage ? CAR.currentDamage(c) : (c.damage || 0);
    next.entrants.push({
      name: data.name, data: JSON.parse(JSON.stringify(data)), careerId: c.id,
      carry: { damage: Math.max(0, +damage || 0) }, lateEntry: true, lateMode: mode,
      lateAt: Date.now(), replaces: old ? old.k : null
    });
    if (mode === 'free') {
      applyLateFreeSlot(next, choice, nk);
      next.size = (next.size || 0) + 1;
      if (next.format !== 'double' && next.format !== 'league' && !next.thirdMatch && next.size >= 4 && next.rounds.length >= 2) {
        const semis = next.rounds[next.rounds.length - 2];
        const loser = (m) => (m && m.winner != null ? (m.a === m.winner ? m.b : m.a) : null);
        next.thirdMatch = { a: loser(semis[0]), b: loser(semis[1]), winner: null, method: null };
        next.total = (next.total || 0) + 1;
      }
    } else {
      replaceEntrantInPending(next, old.k, nk);
      // Los pases directos constan como resueltos, pero no son combates jugados.
      const byeChain = allTourneyMatches(next).slice();
      if (next.gfReset && !next.gfReset.active) byeChain.push(next.gfReset);
      byeChain.forEach((m) => {
        if (!m) return;
        if (m.bye) ['a', 'b', 'winner', 'loser'].forEach((f) => { if (m[f] === old.k) m[f] = nk; });
        if (!latePlayed(m) && (m.a === nk || m.b === nk)) delete m.preChecked;
      });
      const prev = next.entrants[old.k];
      prev.lateRemoved = true;
      prev.replacedBy = nk;
    }
    // La historia ya jugada debe permanecer intacta.
    const before = allTourneyMatches(t), after = allTourneyMatches(next);
    const same = before.filter(latePlayed).every((m) => {
      const idx0 = before.indexOf(m);
      let counterpart;
      if (m.id != null) counterpart = after.find((x) => x && x.id === m.id);
      else counterpart = after[idx0];
      return counterpart && counterpart.a === m.a && counterpart.b === m.b && counterpart.winner === m.winner;
    });
    if (!same) return fail('No se puede cambiar ese lugar porque alteraría un combate ya jugado.');

    const text = mode === 'free'
      ? (t.format === 'league' ? `➕ Inscripción tardía: ${data.name} entra fresco en la liga y jugará contra todos los inscritos.` : `➕ Inscripción tardía: ${data.name} entra fresco en el hueco libre (${choice.label}).`)
      : `➕ Inscripción tardía: ${data.name} entra fresco y sustituye a ${old.name}, que sale del cuadro sin derrota.`;
    next.lateEntries = (next.lateEntries || []).concat([{ ts: Date.now(), name: data.name, careerId: c.id, mode, replaced: old ? old.name : null, text }]);
    T = next;
    saveT();
    renderTourney();
    return { ok: true, message: text };
  }

  function closeLateDialog() {
    const ov = $('#late-overlay');
    if (ov) ov.remove();
    lateState = null;
  }

  function renderLateDialog(focusId) {
    let ov = $('#late-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'late-overlay';
      ov.className = 'fp-ov';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.setAttribute('aria-labelledby', 'late-title');
      document.body.appendChild(ov);
      ov.addEventListener('click', (e) => { if (e.target === ov) closeLateDialog(); });
    }
    const t = T, st = lateState;
    if (!t || !st) { closeLateDialog(); return; }
    if (t !== st.t && tourneyKey(t) !== st.tid) { closeLateDialog(); return; }
    const allFree = lateFreeSlots(t, true);
    const free = allFree.filter((x) => !x.blocked);
    const reps = lateReplaceable(t);
    const cands = lateCandidates(t);
    const div = lateDivision(t);
    let selected = cands.find((x) => String(x.c.id) === String(st.cid));
    if (selected && selected.susp > 0) { st.cid = ''; selected = null; }
    if (!free.length && !st.mode) st.mode = reps.length ? 'replace' : '';
    if (!st.mode && free.length) st.mode = 'free';
    const options = st.mode === 'free' ? free : st.mode === 'replace' ? reps.map((x) => ({ key: String(x.k), label: `${x.name} · todavía no ha peleado` })) : [];
    if (!options.some((x) => x.key === st.target)) st.target = options.length ? options[0].key : '';
    const c = selected && selected.c;
    const myDiv = c ? SIM.weightDivision(c.data.weight) : null;
    const outDiv = !!(c && div && myDiv.id !== div.id);
    let noFree = '';
    if (!free.length) {
      if (t.format === 'league') noFree = 'La fase de liga ya ha terminado y se han definido los playoffs; no se pueden añadir combates de liga.';
      else if (allFree.length) noFree = 'No quedan huecos libres disponibles: los competidores que recibieron pases directos, o los combates que dependían de esos pases, ya han jugado.';
      else noFree = 'No quedan huecos libres: el cuadro está completo y no hay pases directos ni plazas vacías en combates pendientes.';
    }
    const lock = lateLockReason(t);
    const enabled = cands.filter((x) => !x.susp).length;
    const opt = (x) => {
      const d = SIM.weightDivision(x.c.data.weight);
      const prot = x.c.protected === true ? '🔒 ' : '';
      const tail = x.susp ? ` · ⛔ Baja médica: quedan ${x.susp} día${x.susp === 1 ? '' : 's'} (hasta ${CAR.fmtDate(x.suspUntil)})` : (div && d.id !== div.id ? ' · ⚠ fuera de división' : '');
      return `<option value="${esc(x.c.id)}" ${x.susp ? 'disabled' : ''} ${String(st.cid) === String(x.c.id) ? 'selected' : ''}>${prot}${esc(x.c.data.name)} · ${esc(x.c.data.weight)} kg${esc(tail)}</option>`;
    };
    const sorted = cands.filter((x) => !x.susp).concat(cands.filter((x) => x.susp));
    const cd = CD && CD.targetTs ? `<p class="muted late-note" id="late-cd">⏱ Cuenta atrás del torneo conservada: ${esc(CDMOD ? CDMOD.formatMadridFull(CD.targetTs) : '')}.</p>` : '';
    ov.innerHTML = `<div class="late-box panel">
      <div class="late-head"><h2 id="late-title">➕ Inscribir competidor</h2><button class="btn small ghost" id="late-close" type="button" aria-label="Cerrar">✖</button></div>
      <p class="muted" style="margin-top:0">${esc(t.editionName || 'Torneo')}${div ? ` · 🏷 División ${esc(div.label)} (${esc(div.range)})` : ' · Todas las divisiones'} · El nuevo competidor entra fresco, sin cansancio acumulado de esta noche.</p>
      <label class="field"><span>Competidor de la biblioteca (no inscrito)</span>
        <select id="late-fighter"><option value="">${enabled ? 'Elige un competidor…' : 'No hay competidores aptos disponibles'}</option>${sorted.map(opt).join('')}</select>
      </label>
      <div class="late-new"><button class="btn small" type="button" id="late-create">✏️ Crear uno nuevo en Competidores</button><span class="muted">El torneo se conserva; vuelve a Torneo para inscribirlo.</span></div>
      ${cands.some((x) => x.susp) ? `<ul class="late-susp" id="late-susp">${cands.filter((x) => x.susp).map((x) => `<li>⛔ ${esc(x.c.data.name)} — baja médica: quedan ${x.susp} día${x.susp === 1 ? '' : 's'}</li>`).join('')}</ul>` : ''}
      <fieldset class="late-modes"><legend>¿Cómo entra?</legend>
        <label class="late-mode ${st.mode === 'free' ? 'on' : ''} ${free.length ? '' : 'dis'}"><input type="radio" name="late-mode" id="late-mode-free" value="free" ${st.mode === 'free' && free.length ? 'checked' : ''} ${free.length ? '' : 'disabled'}><span><b>1. Ocupar un hueco libre</b><small>${t.format === 'league' ? 'Se añade al calendario y juega contra todos los inscritos.' : 'Ocupa un pase directo o una plaza vacía de un combate aún no jugado.'}</small></span></label>
        <label class="late-mode ${st.mode === 'replace' ? 'on' : ''} ${reps.length ? '' : 'dis'}"><input type="radio" name="late-mode" id="late-mode-replace" value="replace" ${st.mode === 'replace' && reps.length ? 'checked' : ''} ${reps.length ? '' : 'disabled'}><span><b>2. Sustituir a un inscrito</b><small>Solo quien todavía no ha peleado en este torneo. Sale del cuadro sin derrota.</small></span></label>
      </fieldset>
      ${noFree ? `<div class="late-warn" id="late-no-free">${esc(noFree)} ${reps.length ? (st.mode === 'replace' ? 'Puedes sustituir a un inscrito que todavía no haya peleado.' : '<button class="btn small" type="button" id="late-offer-replace">Usar opción 2: sustituir a un inscrito</button>') : ''}</div>` : ''}
      ${options.length ? `<label class="field"><span>${st.mode === 'free' ? 'Hueco libre' : 'Inscrito al que sustituye'}</span><select id="late-target">${options.map((x) => `<option value="${esc(x.key)}" ${x.key === st.target ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>` : ''}
      ${!free.length && !reps.length ? '<div class="errmsg" id="late-none">Tampoco queda ningún inscrito que no haya peleado, así que no se puede añadir a nadie más en este momento.</div>' : ''}
      ${outDiv ? `<div class="late-warn" id="late-div-warn">⚠ ${esc(c.data.name)} pesa ${esc(c.data.weight)} kg (${esc(myDiv.label)}) y está fuera de la división del torneo: ${esc(div.label)} (${esc(div.range)}).<label class="late-confirm"><input type="checkbox" id="late-div-confirm" ${st.confirm ? 'checked' : ''}> Confirmo que quiero inscribirlo fuera de su división</label></div>` : ''}
      ${cd}
      ${lock || st.error ? `<div class="errmsg" id="late-error" role="alert">${esc(lock || st.error)}</div>` : ''}
      <div class="controls late-actions"><button class="btn ghost" type="button" id="late-cancel">Cancelar</button><button class="btn primary" type="button" id="late-submit" ${!c || !options.length || lock || (outDiv && !st.confirm) ? 'disabled' : ''}>➕ Inscribir</button></div>
    </div>`;
    $('#late-close').addEventListener('click', closeLateDialog);
    $('#late-cancel').addEventListener('click', closeLateDialog);
    $('#late-create').addEventListener('click', () => { closeLateDialog(); show('setup'); });
    $('#late-fighter').addEventListener('change', (e) => { st.cid = e.target.value; st.confirm = false; st.error = ''; renderLateDialog('late-fighter'); });
    $$('#late-overlay [name="late-mode"]').forEach((r) => r.addEventListener('change', () => { st.mode = r.value; st.target = ''; st.error = ''; renderLateDialog(r.id); }));
    const offer = $('#late-offer-replace'); if (offer) offer.addEventListener('click', () => { st.mode = 'replace'; st.target = ''; renderLateDialog('late-mode-replace'); });
    const tg = $('#late-target'); if (tg) tg.addEventListener('change', (e) => { st.target = e.target.value; st.error = ''; });
    const cf = $('#late-div-confirm'); if (cf) cf.addEventListener('change', (e) => { st.confirm = e.target.checked; renderLateDialog('late-div-confirm'); });
    $('#late-submit').addEventListener('click', () => {
      const res = enrollLate(st.cid, st.mode, st.target, st.confirm);
      if (!res.ok) { st.error = res.error; renderLateDialog(); return; }
      closeLateDialog();
    });
    if (focusId) { const el = document.getElementById(focusId); if (el) el.focus(); }
  }

  function openLateDialog() {
    if (!T || T.champion != null) return;
    CAR.syncRealTimeHeal();
    lateState = { t: T, tid: tourneyKey(T), cid: '', mode: '', target: '', confirm: false, error: '' };
    renderLateDialog('late-fighter');
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#late-overlay')) closeLateDialog(); });
  setInterval(() => {
    if (!$('#late-overlay') || !lateState || !T) return;
    const sig = lateCandidates(T).map((x) => x.c.id + ':' + x.susp).join('|');
    if (lateState.sig !== undefined && lateState.sig !== sig) renderLateDialog();
    lateState.sig = sig;
  }, 1000);

  /* ---------- Botón «Reiniciar» (v3.1) ---------- */
  const dlg = $('#reset-dlg');
  function stopEverything() {
    runId++; // invalida todos los temporizadores, cuentas atrás, bucles y repeticiones en curso
    busy = false; autoOn = false; paused = false; skipping = false; replaying = false;
    stopBroadcast(true); closeFaceOff();
    AUD.stopAll();
    hideTimer(); hideDoc();
    $('#replay-lbl').classList.add('hidden'); $('#banner').classList.add('hidden'); $('#pops').innerHTML = '';
    $('#stage').style.setProperty('--slow', 1);
  }
  function clearFightView() {
    sim = null; idx = 0; finished = false; usedSkip = false; fightCtx = { mode: 'single' };
    roundsDone.length = 0; received[0] = received[1] = 0;
    $('#stage').innerHTML = ''; $('#huds').innerHTML = ''; $('#scorebar').innerHTML = '';
    $('#log').innerHTML = ''; $('#pops').innerHTML = '';
    narr('No hay ningún combate en curso. Configura los luchadores en la pestaña «Luchadores».');
    $('#report').innerHTML = '<h2>🩺 Informe médico</h2><p class="muted">Tras cada cachetada aparecerá aquí el parte médico del receptor.</p>';
    $('#summary').innerHTML = '<div class="panel"><p class="muted">El resumen médico aparecerá cuando termine el combate.</p></div>';
    ['#btn-summary', '#btn-rematch', '#btn-replay', '#btn-tback', '#odds-bar', '#tactic-bar', '#title-banner'].forEach((b) => { const el = $(b); if (el) el.classList.add('hidden'); });
    setButtons();
  }
  function resetFight() {
    stopEverything();
    clearFightView();
    fighters = [emptyDraft(), emptyDraft()]; links = [null, null];
    $('#opt-seed').value = '';
    $('#start-msg').classList.add('hidden');
    save();
    refreshAll();
    show('setup');
    flashMsg('↺ Combate reiniciado: fichas vacías. Tus perfiles guardados, carreras e historial se conservan.', false);
  }
  function dlgHTML(step) {
    if (step === 'wipe') {
      const prot = CAR.protectedList(), unp = CAR.list().length - prot.length;
      const body = prot.length
        ? `<p>Se borrarán los <b>${unp} perfiles no protegidos</b>, el combate actual, las esquinas, el torneo en curso y el resto del historial. Esta acción <b>no se puede deshacer</b>.</p>
           <div class="prot-keep-box">🔒 <b>Se conservan:</b> ${prot.map((c) => '🔒 ' + esc(c.data.name)).join(', ')} (con su carrera, récord e historial médico), <b>el historial del Salón de la Fama 🏅 y las bajas médicas activas 🏥</b>.</div>`
        : `<p>Se borrarán <b>todos los perfiles guardados</b>, sus carreras (récord, daño, historial médico), el historial de combates, el torneo en curso y los datos antiguos de versiones anteriores. Esta acción <b>no se puede deshacer</b>.</p>
           <div class="prot-keep-box">🏅 <b>Se conservan el historial del Salón de la Fama y las bajas médicas activas</b> (campeones, estadísticas y días de baja en tiempo real).</div>`;
      return `<h2 id="reset-title">⚠ Borrar todo</h2>${body}
        <p class="muted">Recomendado: descarga antes una copia de seguridad.</p>
        <div class="dlg-actions">
          <button class="btn" data-r="export" type="button">⬇ Exportar copia JSON</button>
          <button class="btn danger" data-r="wipe-confirm" type="button">🗑 Sí, borrar todo definitivamente</button>
          <button class="btn ghost" data-r="back" type="button">← Volver</button>
        </div>
        <div class="dlg-note" id="dlg-note"></div>`;
    }
    return `<h2 id="reset-title">↺ Reiniciar</h2>
      <div class="dlg-opt">
        <button class="btn big" data-r="fight" type="button">↺ Reiniciar combate</button>
        <p class="muted">Detiene el combate, las cuentas atrás, el sonido y la repetición; borra el combate actual, el registro y el resumen; vacía las dos esquinas y vuelve a «Luchadores». <b>Conserva</b> tus perfiles guardados, carreras e historial.</p>
      </div>
      <div class="dlg-opt">
        <button class="btn big danger" data-r="wipe" type="button">🗑 Borrar todo</button>
        <p class="muted">Borra también los perfiles no protegidos, carreras, historial y torneo. Se conservan los perfiles 🔒 protegidos y el Salón de la Fama. Podrás exportar una copia JSON antes, y se pedirá confirmación.</p>
      </div>
      <div class="dlg-actions"><button class="btn ghost" data-r="cancel" type="button">Cancelar</button></div>`;
  }
  function openReset(step) {
    dlg.innerHTML = dlgHTML(step);
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
  }
  function closeReset() { if (dlg.open && dlg.close) dlg.close(); else dlg.removeAttribute('open'); }
  $('#btn-reset').addEventListener('click', () => openReset('menu'));
  dlg.addEventListener('click', async (e) => {
    if (e.target === dlg) { closeReset(); return; } // clic fuera
    const b = e.target.closest('[data-r]'); if (!b) return;
    const a = b.dataset.r;
    if (a === 'cancel') closeReset();
    else if (a === 'fight') { closeReset(); resetFight(); }
    else if (a === 'wipe' || a === 'back') openReset(a === 'wipe' ? 'wipe' : 'menu');
    else if (a === 'export') {
      const n = $('#dlg-note');
      try { const f = await exportBackup(); n.textContent = `⬇ Copia descargada: ${f}`; } catch (err) { n.textContent = '❌ No se pudo exportar la copia.'; }
    } else if (a === 'wipe-confirm') {
      b.disabled = true; b.textContent = 'Borrando…';
      stopEverything();
      const prot = CAR.snapshot().fighters.filter((c) => c.protected === true);
      const keepDay = CAR.day || 1;
      const keptIds = new Set(prot.map((c) => c.id));
      const oldFights = keptIds.size ? await DB.getAll('fights').catch(() => []) : [];
      const keptFights = (oldFights || []).filter((f) => f && f.fighters && f.fighters.some((x) => x && keptIds.has(x.id)));
      archiveFighters(CAR.list(), false);
      const keptHof = HOF.slice(), keptArch = Object.assign({}, HOFA), keptMed = CAR.medSuspSnapshot(), keptBelt = BELT ? Object.assign({}, BELT) : null, keptInterim = INTERIM_BELT ? Object.assign({}, INTERIM_BELT) : null, keptH2H = Object.assign({}, H2H), keptElo = Object.assign({}, ELO), keptRec = Object.assign({}, RECORDS);
      CAR.setSink(null); // que ningún guardado pendiente vuelva a escribir datos
      try { localStorage.clear(); } catch (e2) { /* ignorar */ }
      try {
        await DB.wipeAll();
        if (prot.length) {
          await DB.saveCareer({ day: keepDay, fighters: prot });
          if (keptFights.length) await DB.putFights(keptFights);
        }
        await DB.setMeta('hof', keptHof);
        await DB.setMeta('hofArchive', keptArch);
        await DB.setMeta('medSusp', keptMed);
        await DB.setMeta('reigningBelt', keptBelt);
        await DB.setMeta('interimBelt', keptInterim);
        await DB.setMeta('h2h', keptH2H);
        await DB.setMeta('elo', keptElo);
        await DB.setMeta('records', keptRec);
      } catch (e2) { console.warn(e2); }
      try { localStorage.clear(); } catch (e2) { /* ignorar */ }
      location.reload();
    }
  });

  /* ---------- Instalación PWA y service worker ---------- */
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#btn-install').classList.remove('hidden'); });
  $('#btn-install').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch (e) { /* ignorar */ } deferred = null; $('#btn-install').classList.add('hidden'); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { /* sin offline */ }));
  }

  /* ---------- Carga desde IndexedDB + migración desde v2 (localStorage) ---------- */
  const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  // Luchadores por defecto de v1/v2 (ya no existen): no se migran si estaban sin modificar
  const OLD_PRESETS = [
    { name: 'Bruno «El Muro» Valdés', sex: 'M', age: 31, height: 190, weight: 128, bodyFat: 24 },
    { name: 'Tiago «Trueno» Ferraz', sex: 'M', age: 27, height: 182, weight: 98, bodyFat: 14 },
    { name: 'Dani «Flash» Ortuño', sex: 'M', age: 23, height: 175, weight: 75, bodyFat: 11 },
    { name: 'Olek «Titán» Marchenko', sex: 'M', age: 38, height: 205, weight: 148, bodyFat: 27 },
    { name: 'Kwame «Pantera» Mensah', sex: 'M', age: 29, height: 186, weight: 105, bodyFat: 15 },
    { name: 'Lucía «Tormenta» Marín', sex: 'F', age: 29, height: 172, weight: 68, bodyFat: 20 },
    { name: 'Valeria «Roca» Cortés', sex: 'F', age: 33, height: 178, weight: 84, bodyFat: 22 },
    { name: 'Irene «Rayo» Solano', sex: 'F', age: 24, height: 165, weight: 58, bodyFat: 18 },
    { name: 'Marga «La Veterana» Ibarra', sex: 'F', age: 44, height: 168, weight: 72, bodyFat: 25 },
    { name: 'Amara «Leona» Diallo', sex: 'F', age: 27, height: 176, weight: 79, bodyFat: 19 }
  ];
  const isOldPreset = (d) => !!d && OLD_PRESETS.some((p) => p.name === d.name && p.sex === (d.sex === 'F' ? 'F' : 'M') && +p.height === +d.height && +p.weight === +d.weight && +p.age === +d.age);
  const uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function newProfile(data) {
    return { id: uid(), data: norm(data), w: 0, l: 0, d: 0, koW: 0, koL: 0, fightsN: 0, damage: 0, conc: 0, locs: 0, totalDamage: 0, maxForce: 0, maxG: 0, streak: 0, maxStreak: 0, titles: 0, suspendedUntil: 0, suspendedUntilTs: 0, history: [], created: 1 };
  }
  async function boot() {
    let careerState = { day: 1, fighters: [] }, corners = null, tour = null, hofData = null, hofArchData = null, medSuspData = null, cdData = null, beltData = null, interimBeltData = null, h2hData = null, eloData = null, recData = null;
    let migrated = false;
    try {
      migrated = !!(await DB.getMeta('migratedV2'));
      careerState = await DB.loadCareer();
      corners = await DB.getMeta('corners');
      tour = await DB.getMeta('tournament');
      hofData = await DB.getMeta('hof');
      hofArchData = await DB.getMeta('hofArchive');
      medSuspData = await DB.getMeta('medSusp');
      cdData = await DB.getMeta('tourneyCountdown');
      beltData = await DB.getMeta('reigningBelt');
      interimBeltData = await DB.getMeta('interimBelt');
      h2hData = await DB.getMeta('h2h');
      eloData = await DB.getMeta('elo');
      recData = await DB.getMeta('records');
    } catch (e) { console.warn('IndexedDB no disponible; los datos no se conservarán.', e); booted = true; cornersDirty = false; }
    if (!migrated) {
      const oldCar = lsGet('psim.career.v1');
      if (!careerState.fighters.length && oldCar && Array.isArray(oldCar.fighters)) {
        careerState = { day: +oldCar.day || 1, fighters: oldCar.fighters.filter((c) => c && c.data && typeof c.data === 'object').map((c) => Object.assign(cleanProfile(c), { id: String(c.id) })) };
      }
      if (tour == null) tour = lsGet('psim.tourney.v1');
      if (!corners) {
        const oldC = lsGet('psim.fighters.v2') || lsGet('psim.fighters.v1');
        const arr = oldC && Array.isArray(oldC.f) ? oldC.f : Array.isArray(oldC) && oldC.length === 2 ? oldC : null;
        if (arr) {
          const ids = (oldC.l || [null, null]).slice(0, 2);
          const out = [null, null], outIds = [null, null];
          arr.slice(0, 2).forEach((d, i) => {
            const linked = ids[i] && careerState.fighters.find((c) => c.id === ids[i]);
            if (linked) { out[i] = d; outIds[i] = linked.id; return; }
            if (isOldPreset(d)) return; // luchador por defecto de v2: se descarta
            // ficha introducida a mano en v2: pasa a la biblioteca
            const nm = String(d.name || '').trim().toLowerCase();
            let c = nm && careerState.fighters.find((x) => x.data.name.trim().toLowerCase() === nm);
            if (!c) { c = newProfile(d); careerState.fighters.push(c); }
            out[i] = d; outIds[i] = c.id;
          });
          corners = { f: out.map((d) => d || {}), l: outIds };
        }
      }
      try { await DB.saveCareer(careerState); await DB.setMeta('corners', corners || null); await DB.setMeta('tournament', tour || null); await DB.setMeta('migratedV2', true); } catch (e) { /* ignorar */ }
    }
    // Recalcular siempre los campos derivados de los perfiles guardados
    careerState.fighters.forEach((c) => { c.data = norm(c.data); });
    CAR.loadMedSusp(medSuspData);
    CAR.setMedSink((m) => DB.setMeta('medSusp', m).catch(() => {}));
    CAR.load(careerState);
    HOFA = hofArchData && typeof hofArchData === 'object' ? hofArchData : {};
    CAR.setSink((st) => { DB.saveCareer(st); if (archiveFighters(st.fighters, false)) saveHofA(); });
    CAR.touch();
    T = tour && typeof tour === 'object' && (Array.isArray(tour.rounds) || (tour.format === 'double' && Array.isArray(tour.winners)) || (tour.format === 'league' && Array.isArray(tour.jornadas))) ? upgradeT(tour) : null;
    HOF = Array.isArray(hofData) ? hofData : [];
    BELT = beltData && typeof beltData === 'object' && beltData.holderName ? beltData : (BC ? BC.migrateBeltFromHof(HOF, CAR.list()) : null);
    INTERIM_BELT = interimBeltData && typeof interimBeltData === 'object' && interimBeltData.holderName ? interimBeltData : null;
    if (INTERIM_BELT && BELT && INTERIM_BELT.holderKey === BELT.holderKey) { INTERIM_BELT = null; saveInterimBelt(); }
    if (!beltData && BELT) saveBelt();
    H2H = h2hData && typeof h2hData === 'object' ? h2hData : {};
    if (BC && !Object.keys(H2H).length) {
      const allF = await DB.getAll('fights').catch(() => []);
      if (BC.backfillH2H(H2H, allF)) saveH2H();
    }
    ELO = eloData && typeof eloData === 'object' ? eloData : {};
    if (ELOM && ELOM.backfillElo(ELO, CAR.list(), HOFA)) saveElo();
    RECORDS = recData && typeof recData === 'object' ? Object.assign(HOFM ? HOFM.emptyRecords() : {}, recData) : (HOFM ? HOFM.emptyRecords() : {});
    refreshRecordsFromState();
    CD = cdData && typeof cdData === 'object' && isFinite(+cdData.targetTs) ? cdData : null;
    cdLastDiff = CD ? CD.targetTs - Date.now() : null;
    window.__psim_dedup = dedupeHof();
    migrateSuperfightBelt();
    if (!cornersDirty && corners && Array.isArray(corners.f) && corners.f.length === 2) {
      fighters = corners.f.map(restoreDraft);
      links = (corners.l || [null, null]).slice(0, 2).map((id) => (id && CAR.get(id) ? id : null));
      links.forEach((id, i) => { if (id) fighters[i] = dataToDraft(CAR.get(id).data); });
    }
    booted = true;
    if (cornersDirty) save(); // cambios hechos mientras cargaba: guardarlos ya
    refreshAll();
    tickCountdown();
    // v4.8: al entrar se abre directamente la pestaña Torneo (si el usuario no cambió ya de pestaña)
    if ($('#view-tourney').classList.contains('active')) show('tourney');
  }

  /* ---------- Inicio ---------- */
  const t5El = $('#opt-title-5r'), optRds = $('#opt-rounds');
  if (t5El && optRds) {
    optRds.addEventListener('change', () => { t5El.checked = parseInt(optRds.value, 10) === 5; });
    t5El.addEventListener('change', () => {
      optRds.value = t5El.checked ? '5' : '3';
      const mh = $('#modebar-hint');
      if (mh) mh.textContent = t5El.checked ? '5 rondas · Campeonato / Defensa del Cinturón' : '3 rondas · combate normal';
      if (sim && (!fightCtx || fightCtx.mode === 'single')) {
        beginFight({ a: sim.fighters[0], b: sim.fighters[1], rounds: t5El.checked ? 5 : 3, init: sim.init, ctx: fightCtx });
      }
    });
  }
  renderForms(); renderCompare(); renderLibrary();
  try { renderTourney(); } catch (e) { /* se vuelve a pintar al cargar los datos */ }
  const ready = boot();
  window.__psim = { ready, enrollLate, openLateDialog, lateFreeSlots: () => lateFreeSlots(T), lateReplaceable: () => lateReplaceable(T), get sim() { return sim; }, get T() { return T; }, get HOF() { return HOF; }, get HOFA() { return HOFA; }, get CD() { return CD; }, get BELT() { return BELT; }, get INTERIM_BELT() { return INTERIM_BELT; }, getMandatoryChallenger, get H2H() { return H2H; }, get ELO() { return ELO; }, get RECORDS() { return RECORDS; }, openFighterProfile, openLab100, openRadarCompare, generateCurrentFightCard, createTourneyFrom, get broadcastState() { return bcState; }, setCountdown, tickCountdown, buildTourney, stopBroadcast, applyImport, buildTourneyPosterDataUrl: () => (T && T.champion != null && BC ? BC.buildTourneyPoster(T, BC.chronicleData(T), BELT, CD && CD.title ? CD.title : '').then((r) => r.dataUrl) : Promise.resolve(null)), timings, get finished() { return finished; }, exportBackup, validateBackup, buildShareImage: () => buildShareImage(sim.events[sim.events.length - 1]).then((b) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); })) };
})();

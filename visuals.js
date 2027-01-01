/* Power Slap Sim v4.0 — gráficos médicos SVG: mapa anatómico de impacto y progresión de riesgo de conmoción. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PVisuals = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 0) => Number(n).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });

  // Color por severidad (0..100): verde -> amarillo -> naranja -> rojo
  function heatCol(v) {
    if (v <= 0) return 'none';
    if (v < 25) return '#2ecc71';
    if (v < 50) return '#f1c40f';
    if (v < 75) return '#e67e22';
    return '#e74c3c';
  }
  function heatLbl(v) {
    if (v <= 0) return 'Sin impacto';
    if (v < 25) return 'Leve';
    if (v < 50) return 'Moderado';
    if (v < 75) return 'Alto';
    return 'Severo';
  }

  // Convierte un evento de cachetada en severidades (0..100) por zona anatómica
  function zonesFromSlap(ev) {
    const r = ev.report, L = ev.side === 'izquierda';
    const base = clamp(Math.round(r.concRisk * 0.85 + r.dmgInc * 1.4), 12, 100);
    const z = { cheekL: 0, cheekR: 0, jawL: 0, jawR: 0, mouth: 0, earL: 0, earR: 0, neck: 0 };
    if (ev.locId === 'mejilla') z[L ? 'cheekL' : 'cheekR'] = base;
    else if (ev.locId === 'mandibula') z[L ? 'jawL' : 'jawR'] = base;
    else if (ev.locId === 'boca') z.mouth = base;
    else if (ev.locId === 'oido') z[L ? 'earL' : 'earR'] = base;
    // Estrés secundario transmitido
    if (r.tmj > 0) z[L ? 'jawL' : 'jawR'] = Math.max(z[L ? 'jawL' : 'jawR'], r.tmj * 32);
    if (r.eardrum) z[L ? 'earL' : 'earR'] = Math.max(z[L ? 'earL' : 'earR'], 92);
    else if (r.tinnitus) z[L ? 'earL' : 'earR'] = Math.max(z[L ? 'earL' : 'earR'], 42);
    if (r.cerv > 0) z.neck = Math.max(z.neck, [0, 26, 58, 92][r.cerv]);
    if (r.fractureType) z._fractures = [{ type: r.fractureType, label: r.fractureLabel, side: (r.side || ev.side) === 'derecha' ? 'R' : 'L' }];
    return z;
  }

  // Acumula zonas de todos los golpes recibidos por el luchador `fighterIdx`
  function zonesFromFight(sim, fighterIdx) {
    const z = { cheekL: 0, cheekR: 0, jawL: 0, jawR: 0, mouth: 0, earL: 0, earR: 0, neck: 0 };
    const counts = { cheekL: 0, cheekR: 0, jawL: 0, jawR: 0, mouth: 0, earL: 0, earR: 0, neck: 0 };
    sim.events.filter((e) => e.type === 'slap' && e.receiver === fighterIdx).forEach((ev) => {
      const s = zonesFromSlap(ev);
      if (s._fractures) {
        z._fractures = z._fractures || [];
        s._fractures.forEach((fr) => {
          if (!z._fractures.some((x) => x.type === fr.type && x.side === fr.side)) z._fractures.push(fr);
        });
      }
      Object.keys(z).forEach((k) => { if (s[k] > 0) { counts[k]++; z[k] = Math.min(100, Math.max(z[k], s[k]) + (counts[k] > 1 ? 8 : 0)); } });
    });
    return { z, counts };
  }

  const Z_LABELS = {
    cheekL: 'Mejilla izq.', cheekR: 'Mejilla der.', jawL: 'Mandíbula / ATM izq.', jawR: 'Mandíbula / ATM der.',
    mouth: 'Labios / boca', earL: 'Oído / sien izq.', earR: 'Oído / sien der.', neck: 'Cuello / cervicales'
  };

  // Mapa anatómico SVG (vista frontal + perfil lateral)
  function impactMapSVG(zones, opts) {
    opts = opts || {};
    const z = zones || {};
    const compact = !!opts.compact;
    const w = compact ? 270 : 320, h = compact ? 155 : 178;
    const fill = (k) => { const v = z[k] || 0; return v > 0 ? heatCol(v) : 'rgba(255,255,255,0.03)'; };
    const op = (k) => { const v = z[k] || 0; return v > 0 ? (0.38 + 0.52 * (v / 100)).toFixed(2) : '0.4'; };
    const stroke = (k) => { const v = z[k] || 0; return v > 0 ? heatCol(v) : 'rgba(255,255,255,0.12)'; };
    // Nota anatómica: en vista frontal, la mejilla izquierda del receptor está a la derecha del espectador (x > 80)
    const sideEar = Math.max(z.earL || 0, z.earR || 0);
    const sideCheek = Math.max(z.cheekL || 0, z.cheekR || 0);
    const sideJaw = Math.max(z.jawL || 0, z.jawR || 0);
    const active = Object.keys(Z_LABELS).filter((k) => (z[k] || 0) > 0).sort((a, b) => z[b] - z[a]);
    const frs = Array.isArray(z._fractures) ? z._fractures : [];
    const frSvg = frs.map((fr) => {
      const left = fr.side !== 'R';
      let pos;
      if (fr.type === 'nasal') pos = [82, 77, 5.5];
      else if (fr.type === 'orbital') pos = [left ? 97 : 67, 72, 6.5];
      else if (fr.type === 'mandibular') pos = [left ? 103 : 61, 108, 6.5];
      else pos = [82, 100, 5.5];
      return `<g class="imap-fracture" data-fracture="${esc(fr.type)}"><title>${esc(fr.label || fr.type)}</title><circle cx="${pos[0]}" cy="${pos[1]}" r="${pos[2]}" fill="#ff3b4a" stroke="#fff" stroke-width="1.5"/><path d="M${pos[0]-2},${pos[1]-2} L${pos[0]+2},${pos[1]+2} M${pos[0]+2},${pos[1]-2} L${pos[0]-2},${pos[1]+2}" stroke="#fff" stroke-width="1.2"/></g>`;
    }).join('');

    const svg = `<svg class="imap-svg" data-cheek-l="${Math.round(z.cheekL || 0)}" data-cheek-r="${Math.round(z.cheekR || 0)}" viewBox="0 0 320 178" width="${w}" height="${h}" role="img" aria-label="${esc(opts.title || 'Mapa de impacto anatómico')}">
      <rect x="0" y="0" width="320" height="178" rx="10" fill="#0d121c" stroke="rgba(255,255,255,0.08)"/>
      <!-- Etiquetas de vista -->
      <text x="82" y="16" text-anchor="middle" fill="#8d98ad" font-size="9" font-weight="700" letter-spacing="0.8">VISTA FRONTAL</text>
      <text x="236" y="16" text-anchor="middle" fill="#8d98ad" font-size="9" font-weight="700" letter-spacing="0.8">PERFIL LATERAL</text>
      <line x1="160" y1="22" x2="160" y2="164" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 3"/>

      <!-- ===== VISTA FRONTAL (centro x=82) ===== -->
      <!-- Cuello / cervicales -->
      <path d="M64,124 L100,124 L104,162 L60,162 Z" fill="${fill('neck')}" fill-opacity="${op('neck')}" stroke="${stroke('neck')}" stroke-width="1.3"/>
      <line x1="82" y1="128" x2="82" y2="158" stroke="rgba(255,255,255,0.18)" stroke-dasharray="3 3" stroke-width="1.2"/>
      <!-- Silueta de la cabeza -->
      <path d="M44,68 C44,36 60,26 82,26 C104,26 120,36 120,68 C120,96 108,122 82,126 C56,122 44,96 44,68 Z" fill="#182030" stroke="#53617a" stroke-width="1.5"/>
      <!-- Oídos (derecha del receptor = x=40; izquierda del receptor = x=124) -->
      <ellipse cx="41" cy="76" rx="7" ry="15" fill="${fill('earR')}" fill-opacity="${op('earR')}" stroke="${stroke('earR')}" stroke-width="1.4"/>
      <ellipse cx="123" cy="76" rx="7" ry="15" fill="${fill('earL')}" fill-opacity="${op('earL')}" stroke="${stroke('earL')}" stroke-width="1.4"/>
      <!-- Ojos y nariz (referencia) -->
      <ellipse cx="67" cy="66" rx="6" ry="3" fill="none" stroke="#6d7a94" stroke-width="1.1"/>
      <ellipse cx="97" cy="66" rx="6" ry="3" fill="none" stroke="#6d7a94" stroke-width="1.1"/>
      <path d="M82,66 L80,84 L85,84" fill="none" stroke="#6d7a94" stroke-width="1.1"/>
      <!-- Mejillas -->
      <ellipse cx="59" cy="85" rx="12" ry="11" fill="${fill('cheekR')}" fill-opacity="${op('cheekR')}" stroke="${stroke('cheekR')}" stroke-width="1.3"/>
      <ellipse cx="105" cy="85" rx="12" ry="11" fill="${fill('cheekL')}" fill-opacity="${op('cheekL')}" stroke="${stroke('cheekL')}" stroke-width="1.3"/>
      <!-- Mandíbula / ATM -->
      <path d="M49,92 Q56,115 76,121 L76,105 Q60,104 54,91 Z" fill="${fill('jawR')}" fill-opacity="${op('jawR')}" stroke="${stroke('jawR')}" stroke-width="1.2"/>
      <path d="M115,92 Q108,115 88,121 L88,105 Q104,104 110,91 Z" fill="${fill('jawL')}" fill-opacity="${op('jawL')}" stroke="${stroke('jawL')}" stroke-width="1.2"/>
      <!-- Labios / boca -->
      <ellipse cx="82" cy="100" rx="12" ry="6" fill="${fill('mouth')}" fill-opacity="${op('mouth')}" stroke="${stroke('mouth')}" stroke-width="1.3"/>
      <text x="38" y="102" text-anchor="middle" fill="#6d7a94" font-size="8">D</text>
      <text x="126" y="102" text-anchor="middle" fill="#6d7a94" font-size="8">I</text>
      ${frSvg}

      <!-- ===== PERFIL LATERAL (centro x=236) ===== -->
      <!-- Columna cervical -->
      <path d="M222,120 L256,116 L262,162 L226,162 Z" fill="${fill('neck')}" fill-opacity="${op('neck')}" stroke="${stroke('neck')}" stroke-width="1.3"/>
      <path d="M245,120 L247,158" stroke="rgba(255,255,255,0.22)" stroke-dasharray="3 3" stroke-width="1.6"/>
      <!-- Silueta lateral (mirando a la izquierda) -->
      <path d="M204,68 C206,38 224,26 246,28 C272,30 282,52 280,78 C278,100 264,114 252,118 L218,122 C209,122 206,115 206,108 L201,103 L206,96 L196,86 L205,74 Z" fill="#182030" stroke="#53617a" stroke-width="1.5"/>
      <!-- Ojo perfil -->
      <path d="M210,66 Q216,64 220,67" fill="none" stroke="#6d7a94" stroke-width="1.2"/>
      <!-- Oído / sien perfil -->
      <ellipse cx="247" cy="76" rx="8" ry="13" fill="${sideEar > 0 ? heatCol(sideEar) : 'rgba(255,255,255,0.03)'}" fill-opacity="${sideEar > 0 ? (0.38 + 0.52 * sideEar / 100).toFixed(2) : '0.4'}" stroke="${sideEar > 0 ? heatCol(sideEar) : 'rgba(255,255,255,0.12)'}" stroke-width="1.4"/>
      <!-- Mejilla perfil -->
      <ellipse cx="222" cy="86" rx="12" ry="10" fill="${sideCheek > 0 ? heatCol(sideCheek) : 'rgba(255,255,255,0.03)'}" fill-opacity="${sideCheek > 0 ? (0.38 + 0.52 * sideCheek / 100).toFixed(2) : '0.4'}" stroke="${sideCheek > 0 ? heatCol(sideCheek) : 'rgba(255,255,255,0.12)'}" stroke-width="1.3"/>
      <!-- Mandíbula / ATM perfil -->
      <path d="M212,100 L242,92 L245,108 L218,119 Z" fill="${sideJaw > 0 ? heatCol(sideJaw) : 'rgba(255,255,255,0.03)'}" fill-opacity="${sideJaw > 0 ? (0.38 + 0.52 * sideJaw / 100).toFixed(2) : '0.4'}" stroke="${sideJaw > 0 ? heatCol(sideJaw) : 'rgba(255,255,255,0.12)'}" stroke-width="1.3"/>
      <!-- Labios perfil -->
      <ellipse cx="206" cy="99" rx="6" ry="5" fill="${fill('mouth')}" fill-opacity="${op('mouth')}" stroke="${stroke('mouth')}" stroke-width="1.3"/>
    </svg>`;

    const frTags = frs.slice(0, 3).map((fr) => `<span class="imap-tag" style="--hc:#ff3b4a"><i></i>🦴 <b>${esc(fr.label || fr.type)}</b></span>`).join('');
    const tags = (frTags + (active.length
      ? active.slice(0, 4).map((k) => `<span class="imap-tag" style="--hc:${heatCol(z[k])}"><i></i>${Z_LABELS[k]}: <b>${heatLbl(z[k])}</b></span>`).join('')
      : '')) || '<span class="muted" style="font-size:.78rem">Sin impactos recibidos</span>';
    return `<div class="imap-box">${svg}<div class="imap-tags">${tags}</div></div>`;
  }

  // Gráfica SVG de progresión del riesgo de conmoción acumulado (%) golpe a golpe
  function concussionChartSVG(sim, upToSlap) {
    if (!sim || !sim.events) return '';
    const slaps = sim.events.filter((e) => e.type === 'slap' && (upToSlap == null || e.n <= upToSlap));
    const initB = [0, 0];
    const pts = [{ n: 0, b: initB }];
    slaps.forEach((e) => pts.push({ n: e.n, b: e.state.burden.slice(), r: e.round, rec: e.receiver }));
    const W = 560, H = 185, padL = 42, padR = 18, padT = 18, padB = 28;
    const pw = W - padL - padR, ph = H - padT - padB;
    const maxN = Math.max(1, upToSlap == null ? (slaps.length || 1) : Math.max(slaps.length, sim.rounds * 2));
    const xOf = (n) => padL + (n / maxN) * pw;
    const yOf = (v) => padT + ph - (clamp(v, 0, 100) / 100) * ph;

    const lineFor = (i) => pts.map((p) => `${xOf(p.n).toFixed(1)},${yOf(p.b[i]).toFixed(1)}`).join(' ');
    const areaFor = (i) => `${xOf(0).toFixed(1)},${yOf(0).toFixed(1)} ` + lineFor(i) + ` ${xOf(pts[pts.length - 1].n).toFixed(1)},${yOf(0).toFixed(1)}`;
    const cols = ['#ff5252', '#4da3ff'];
    const last = pts[pts.length - 1];

    const grid = [0, 25, 50, 75, 100].map((v) => {
      const y = yOf(v).toFixed(1);
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${v === 50 || v === 75 ? 'rgba(255,159,67,0.22)' : 'rgba(255,255,255,0.07)'}" ${v === 50 || v === 75 ? 'stroke-dasharray="4 3"' : ''}/>
        <text x="${padL - 6}" y="${+y + 3}" text-anchor="end" fill="#8d98ad" font-size="9">${v}%</text>`;
    }).join('');

    const xTicks = [];
    for (let k = 0; k <= maxN; k++) {
      if (maxN > 10 && k % 2 !== 0 && k !== maxN) continue;
      const x = xOf(k).toFixed(1);
      xTicks.push(`<text x="${x}" y="${H - 8}" text-anchor="middle" fill="#8d98ad" font-size="9">${k === 0 ? 'Inicio' : '#' + k}</text>`);
    }

    const dots = [0, 1].map((i) => pts.map((p) => `<circle cx="${xOf(p.n).toFixed(1)}" cy="${yOf(p.b[i]).toFixed(1)}" r="${p.n === last.n ? 4 : 2.6}" fill="${cols[i]}" stroke="#0b0d12" stroke-width="1"/>`).join('')).join('');

    return `<div class="cchart-wrap">
      <div class="cchart-leg">
        <span><i style="background:${cols[0]}"></i>🔴 ${esc(sim.fighters[0].name)} <b>${fmt(last.b[0])} %</b></span>
        <span><i style="background:${cols[1]}"></i>🔵 ${esc(sim.fighters[1].name)} <b>${fmt(last.b[1])} %</b></span>
      </div>
      <svg class="cchart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Progresión del riesgo de conmoción acumulado">
        <rect x="0" y="0" width="${W}" height="${H}" rx="8" fill="#0d121c" stroke="rgba(255,255,255,0.08)"/>
        ${grid}${xTicks.join('')}
        <polygon points="${areaFor(0)}" fill="${cols[0]}" fill-opacity="0.10"/>
        <polygon points="${areaFor(1)}" fill="${cols[1]}" fill-opacity="0.10"/>
        <polyline points="${lineFor(0)}" fill="none" stroke="${cols[0]}" stroke-width="2.3" stroke-linejoin="round"/>
        <polyline points="${lineFor(1)}" fill="none" stroke="${cols[1]}" stroke-width="2.3" stroke-linejoin="round"/>
        ${dots}
      </svg>
    </div>`;
  }


  /* v5.5: telemetría biomecánica en vivo (solo golpes ya completados) */
  function telemetrySVG(sim, uptoN, names, pendingN) {
    const W = 640, H = 230, L = 44, R = 40, T = 18, B = 150;
    const slaps = (sim && sim.events ? sim.events : []).filter((e) => e.type === 'slap' && (uptoN == null || e.n <= uptoN));
    const total = Math.max(6, (sim && sim.rounds ? sim.rounds * 2 : 6) + ((sim && sim.events || []).some((e) => e.isOT) ? 2 : 0), ...slaps.map((e) => e.n));
    const maxN = Math.max(5000, ...slaps.map((e) => e.report.force)) * 1.08;
    const maxG = Math.max(60, ...slaps.map((e) => e.report.aLin)) * 1.08;
    const x = (n) => L + (n - 0.5) * (W - L - R) / total;
    const yN = (v) => B - clamp(v, 0, maxN) / maxN * (B - T);
    const yG = (v) => B - clamp(v, 0, maxG) / maxG * (B - T);
    const col = (i) => (i ? '#4d8dff' : '#ff4d5e');
    const bw = Math.max(6, Math.min(22, (W - L - R) / total * 0.42));
    let out = `<svg class="tele-svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Telemetría biomecánica en vivo" data-points="${slaps.length}">`;
    out += `<rect x="${L}" y="${T}" width="${W - L - R}" height="${B - T}" fill="#0e1320" rx="6"/>`;
    [0, 0.5, 1].forEach((f) => { const yy = B - f * (B - T); out += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="#2a3350" stroke-width="1"/><text x="${L - 5}" y="${yy + 3}" text-anchor="end" font-size="9" fill="#9aa7bd">${fmt(maxN * f)}</text><text x="${W - R + 5}" y="${yy + 3}" font-size="9" fill="#c9b6ff">${fmt(maxG * f)}</text>`; });
    const y35 = yG(35);
    out += `<line class="tele-thr" x1="${L}" x2="${W - R}" y1="${y35}" y2="${y35}" stroke="#ff3b4a" stroke-width="1.6" stroke-dasharray="6 4"/><text x="${W - R - 4}" y="${y35 - 4}" text-anchor="end" font-size="9" font-weight="700" fill="#ff6b78">umbral crítico ≈ 35 g</text>`;
    slaps.forEach((e) => {
      const cx = x(e.n), f = e.report.force, gg = e.report.aLin;
      out += `<rect class="tele-bar" data-n="${e.n}" x="${cx - bw / 2}" y="${yN(f)}" width="${bw}" height="${B - yN(f)}" fill="${col(e.striker)}" opacity=".78" rx="2"><title>#${e.n} · ${esc(names ? names[e.striker] : '')} · ${fmt(f)} N</title></rect>`;
      out += `<circle class="tele-g" data-n="${e.n}" cx="${cx}" cy="${yG(gg)}" r="4.2" fill="#fff" stroke="${gg >= 35 ? '#ff3b4a' : col(e.striker)}" stroke-width="2.2"><title>${fmt(gg, 1)} g</title></circle>`;
      out += `<text x="${cx}" y="${B + 12}" text-anchor="middle" font-size="9" fill="#9aa7bd">${e.isOT ? 'OT' : e.n}</text>`;
      const marks = [];
      if (e.knockdown) marks.push('KD');
      if (e.range && e.range.id !== 'clean') marks.push(e.range.id === 'short' ? 'RC' : 'RL');
      if (e.traj) marks.push(e.traj.id === 'horizontal' ? 'TH' : e.traj.id === 'descending' ? 'TD' : 'TA');
      if (e.armStyle) marks.push(e.armStyle.id === 'whip' ? 'BL' : 'BR');
      if (e.contact) marks.push(e.contact.code || (e.contact.id === 'fingers' ? 'DD' : e.contact.id === 'cupped' ? 'MA' : 'PP'));
      if (e.eyePoke) marks.push('OJ');
      if (e.matSlip && e.matSlip.slipped) marks.push('SL');
      if (e.patternRead && e.patternRead.read && !e.patternRead.broken) marks.push('PL');
      if (e.review || (e.fouls && e.fouls.length) || e.flinch) marks.push('FL');
      if (e.n !== pendingN && e.outcome && e.outcome.kind !== 'continue') marks.push(e.outcome.kind === 'DQ' ? 'DQ' : e.outcome.kind === 'KO' ? 'KO' : 'TKO');
      if (marks.length) out += `<text class="tele-mark" x="${cx}" y="${T - 6}" text-anchor="middle" font-size="9" font-weight="800" fill="${marks.includes('KO') || marks.includes('TKO') ? '#ff6b78' : '#ffd166'}">${marks.join('·')}</text>`;
    });
    // curvas de vitalidad
    const VT = B + 20, VB = H - 8;
    const yV = (v) => VB - clamp(v, 0, 100) / 100 * (VB - VT);
    out += `<line x1="${L}" x2="${W - R}" y1="${VB}" y2="${VB}" stroke="#2a3350"/>`;
    [0, 1].forEach((i) => {
      const pts = [[L, yV(100 - ((sim.init && sim.init[i] && sim.init[i].damage) || 0))]];
      slaps.forEach((e) => { if (e.state && e.state.dmg) pts.push([x(e.n), yV(100 - e.state.dmg[i])]); });
      out += `<polyline class="tele-vit" data-side="${i}" points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${col(i)}" stroke-width="2"/>`;
    });
    out += `<text x="${L}" y="${VT - 2}" font-size="9" fill="#9aa7bd">Vitalidad (%)</text>`;
    out += `</svg>`;
    return out;
  }
  return { telemetrySVG, impactMapSVG, concussionChartSVG, zonesFromSlap, zonesFromFight, heatCol, heatLbl };
});

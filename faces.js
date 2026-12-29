/* Power Slap Sim — caras en vista frontal (SVG) que reflejan las lesiones simuladas. */
(function (root) {
  'use strict';
  const SKINS = [
    ['Muy clara', '#f6d9c6'], ['Clara', '#eabd9a'], ['Media', '#d39b72'],
    ['Morena', '#b27650'], ['Oscura', '#8a5534'], ['Muy oscura', '#5e3a22']
  ];
  const HAIRS = ['#2b1d14', '#5a3a22', '#c99a4b', '#1a1a1a', '#7a3b1e', '#3b2b20'];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function shade(hex, k) { // k<0 oscurece, k>0 aclara
    const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const f = (c) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
    return '#' + [f(r), f(g), f(b)].map((c) => clamp(c, 0, 255).toString(16).padStart(2, '0')).join('');
  }
  const hash = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  const grade = (v, th) => (v >= th[2] ? 3 : v >= th[1] ? 2 : v >= th[0] ? 1 : 0);

  /* face: objeto de PSim.faceOf(). Lado «izquierda» del luchador = derecha de la pantalla. */
  function faceSVG(face, opts) {
    opts = opts || {};
    const id = (opts.id || 'f') + Math.random().toString(36).slice(2, 7);
    const skin = SKINS[clamp(face.skin | 0, 0, 5)][1], dark = shade(skin, -0.22), darker = shade(skin, -0.4);
    const hair = HAIRS[hash(face.name) % HAIRS.length];
    const F = face.sex === 'F';
    // pantalla: L = lado derecho del luchador, R = lado izquierdo del luchador
    const eyeSwL = Math.round(face.eyeSwellingL || 0), eyeSwR = Math.round(face.eyeSwellingR || 0);
    const S = { L: { sw: face.swellR, br: face.bruiseR, tis: face.tisR, eye: Math.max(face.eyeR || 0, eyeSwR >= 85 ? 2 : eyeSwR >= 55 ? 1 : 0), eyeSw: eyeSwR, ear: grade(face.earR, [0.3, 0.8, 1.4]), side: 'derecha' },
      R: { sw: face.swellL, br: face.bruiseL, tis: face.tisL, eye: Math.max(face.eyeL || 0, eyeSwL >= 85 ? 2 : eyeSwL >= 55 ? 1 : 0), eyeSw: eyeSwL, ear: grade(face.earL, [0.3, 0.8, 1.4]), side: 'izquierda' } };
    const bulge = [0, 3, 6, 10];
    const bL = bulge[S.L.sw], bR = bulge[S.R.sw];
    let dx = 0;
    if (face.tmj) { const m = [0, 2, 5, 8][face.tmj]; dx = face.tmjSide === 'izquierda' ? -m : m; }
    const sx = (k) => (k === 'L' ? -1 : 1);
    const cx = (k) => 100 + sx(k) * 32;

    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240" data-side-dmg-l="${Math.round((face.sideDamage && face.sideDamage.L) || 0)}" data-side-dmg-r="${Math.round((face.sideDamage && face.sideDamage.R) || 0)}" data-eye-sw-l="${eyeSwL}" data-eye-sw-r="${eyeSwR}" data-cut-sev="${Math.round(face.cutSev || 0)}" data-cut-zone="${face.cutZone || ''}" data-cut-side="${face.cutSide || ''}" width="${opts.size || 200}" height="${Math.round((opts.size || 200) * 1.2)}" role="img" aria-label="${opts.alt || 'Cara'}">`;
    s += `<defs><filter id="${id}b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>
      <filter id="${id}s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6"/></filter>
      <radialGradient id="${id}red"><stop offset="0" stop-color="#e0453a" stop-opacity=".9"/><stop offset="1" stop-color="#e0453a" stop-opacity="0"/></radialGradient>
      <clipPath id="${id}c"><path d="${facePath(bL, bR, dx)}"/></clipPath></defs>`;
    s += `<rect width="200" height="240" fill="${opts.bg || '#151a24'}"/>`;
    // pelo largo detrás
    if (F) s += `<path d="M40 100C30 40 70 14 100 14C130 14 170 40 160 100C166 150 170 200 158 228L138 228C150 190 150 150 150 112L50 112C50 150 50 190 62 228L42 228C30 200 34 150 40 100Z" fill="${hair}"/>`;
    // cuello y hombros
    s += `<path d="M14 240C24 214 58 206 80 200L80 176L120 176L120 200C142 206 176 214 186 240Z" fill="${dark}"/>`;
    s += `<path d="M80 176L120 176L120 200C110 206 90 206 80 200Z" fill="${darker}" opacity=".35"/>`;
    // orejas
    ['L', 'R'].forEach((k) => {
      const e = S[k].ear, x = k === 'L' ? 42 - bL * 0.3 : 158 + bR * 0.3;
      const col = e >= 2 ? '#8e3b6e' : e === 1 ? '#d0605a' : skin;
      s += `<ellipse cx="${x}" cy="110" rx="${8 + e * 2.5}" ry="${15 + e * 1.5}" fill="${skin}"/>`;
      if (e) s += `<ellipse cx="${x}" cy="110" rx="${8 + e * 2.5}" ry="${15 + e * 1.5}" fill="${col}" opacity="${0.3 + e * 0.15}" filter="url(#${id}s)"/>`;
      s += `<path d="M${x + sx(k) * 2} 102q${sx(k) * 3} 8 0 16" stroke="${darker}" stroke-width="1.5" fill="none" opacity=".6"/>`;
      if (face.eardrum && face.eardrumSide === S[k].side) s += `<path d="M${x} 118q-1 8 0 14" stroke="#b3121f" stroke-width="2.4" stroke-linecap="round" fill="none"/>`;
    });
    // cara
    s += `<path d="${facePath(bL, bR, dx)}" fill="${skin}"/>`;
    s += `<g clip-path="url(#${id}c)">`;
    // enrojecimiento, hematoma e inflamación por lado
    ['L', 'R'].forEach((k) => {
      const t = S[k], x = cx(k) + sx(k) * (k === 'L' ? bL : bR) * 0.3;
      if (t.tis > 0.05) s += `<circle cx="${x}" cy="138" r="${24 + (k === 'L' ? bL : bR)}" fill="url(#${id}red)" opacity="${clamp(t.tis * 0.55, 0.12, 0.7).toFixed(2)}"/>`;
      if (t.br >= 1) {
        const col = ['', '#c2414b', '#7b2d5b', '#3f2a66'][t.br], op = [0, 0.32, 0.5, 0.62][t.br];
        if (t.br === 3) s += `<ellipse cx="${x}" cy="140" rx="24" ry="19" fill="#9aa64a" opacity=".28" filter="url(#${id}b)"/>`;
        s += `<ellipse cx="${x + sx(k) * 2}" cy="139" rx="${11 + t.br * 4}" ry="${8 + t.br * 3}" fill="${col}" opacity="${op}" filter="url(#${id}b)"/>`;
      }
      if (t.sw >= 2) s += `<ellipse cx="${x + sx(k) * 6}" cy="134" rx="10" ry="7" fill="#fff" opacity=".10" filter="url(#${id}s)"/>`;
      // ojo morado
      if (t.eye) {
        const ex = k === 'L' ? 78 : 122;
        s += `<ellipse cx="${ex}" cy="106" rx="${15 + t.eye * 2}" ry="${10 + t.eye * 2}" fill="${t.eye === 2 ? '#3f2a66' : '#7b2d5b'}" opacity="${t.eye === 2 ? 0.6 : 0.42}" filter="url(#${id}b)"/>`;
      }
    });
    s += `</g>`;
    // cejas
    const dz = face.dazed, ko = face.ko;
    s += `<path d="M64 ${dz ? 88 : 90}q14 -7 27 0" stroke="${shade(hair, 0.05)}" stroke-width="${F ? 3 : 4.5}" fill="none" stroke-linecap="round"/>`;
    s += `<path d="M109 ${dz ? 91 : 90}q14 -7 27 ${dz ? 2 : 0}" stroke="${shade(hair, 0.05)}" stroke-width="${F ? 3 : 4.5}" fill="none" stroke-linecap="round"/>`;
    // ojos
    [['L', 78], ['R', 122]].forEach(([k, ex], j) => {
      const t = S[k];
      let open = 6;
      if (t.eyeSw >= 85) open = 0.8; else if (t.eyeSw >= 55) open = Math.max(1.8, 4.4 - ((t.eyeSw - 55) / 30) * 2.4); else { if (t.eye === 1) open = 4.2; if (t.eye === 2 || t.sw === 3) open = 1.6; }
      if (dz) open = Math.min(open, j ? 3.4 : 4.4);
      if (ko) open = Math.min(open, 1.2);
      s += `<ellipse cx="${ex}" cy="104" rx="11" ry="${open}" fill="#f8f4ee"/>`;
      if (open > 1.5) {
        const off = dz ? (j ? [2.5, 1.2] : [-2.5, -1]) : [0, 0];
        s += `<circle cx="${ex + off[0]}" cy="${104 + off[1]}" r="${Math.min(4.5, open)}" fill="#5a3b22"/><circle cx="${ex + off[0]}" cy="${104 + off[1]}" r="${Math.min(2, open / 2)}" fill="#111"/>`;
        if (t.eye >= 1) s += `<ellipse cx="${ex}" cy="104" rx="11" ry="${open}" fill="#d14a4a" opacity=".18"/>`;
      }
      // párpados
      s += `<path d="M${ex - 12} 104Q${ex} ${104 - open - 3} ${ex + 12} 104" stroke="${darker}" stroke-width="1.4" fill="none"/>`;
      if (t.eyeSw >= 55 || t.eye === 2 || t.sw === 3) { const shut = t.eyeSw >= 85; s += `<ellipse class="inj-eye-sw" cx="${ex}" cy="${shut ? 103 : 99}" rx="${shut ? 15 : 13}" ry="${shut ? 8.5 : 6.2}" fill="${skin}"/><ellipse cx="${ex}" cy="${shut ? 103 : 99}" rx="${shut ? 15 : 13}" ry="${shut ? 8.5 : 6.2}" fill="${shut ? '#6b1d4a' : '#5b2d6b'}" opacity="${shut ? '.46' : '.35'}"/>`; if (shut) s += `<path class="inj-eye-shut" d="M${ex - 11} 105Q${ex} 107.5 ${ex + 11} 105" stroke="#2d0c16" stroke-width="2.1" fill="none" stroke-linecap="round"/>`; }
      if (F) s += `<path d="M${ex + (j ? 10 : -10)} ${103 - open / 2}l${j ? 4 : -4} -3" stroke="#222" stroke-width="1.3"/>`;
    });
    // nariz
    s += `<path d="M100 108C98 124 93 133 92 138C96 142 104 142 108 138C107 133 102 124 100 108" fill="${shade(skin, -0.08)}" stroke="${darker}" stroke-width="1" opacity=".8"/>`;
    // boca
    const mx = 100 + dx * 0.8, tilt = dx * 0.35, lipCol = F ? '#c75b6a' : shade(skin, -0.3);
    const lipSw = face.lac && face.lacLoc === 'labio' ? 2.5 : 0;
    const open = dz || face.dental > 0;
    if (open) {
      s += `<path d="M${mx - 14} ${161 - tilt}Q${mx} ${170 + (ko ? 4 : 0)} ${mx + 14} ${161 + tilt}Q${mx} ${158} ${mx - 14} ${161 - tilt}Z" fill="#3a0f12"/>`;
      s += `<path d="M${mx - 9} ${161}h18v3h-18z" fill="#f5f1e6"/>`;
      if (face.dental) s += `<rect x="${mx + (face.dental === 2 ? -3 : 3)}" y="160.5" width="${face.dental === 2 ? 5 : 3}" height="${face.dental === 2 ? 4 : 2.2}" fill="#3a0f12"/>`;
    }
    s += `<path d="M${mx - 15} ${160 - tilt}Q${mx} ${154} ${mx + 15} ${160 + tilt}" stroke="${lipCol}" stroke-width="${3 + lipSw * 0.4}" fill="none" stroke-linecap="round"/>`;
    s += `<path d="M${mx - 14} ${161 - tilt}Q${mx} ${168 + lipSw + (open ? 3 : 0)} ${mx + 14} ${161 + tilt}" stroke="${lipCol}" stroke-width="${3.4 + lipSw}" fill="none" stroke-linecap="round"/>`;
    // laceraciones
    if (face.lac) {
      const k = face.lacSide === 'derecha' ? 'L' : 'R';
      if (face.lacLoc === 'labio') {
        const lx = mx + sx(k) * 9;
        s += `<path d="M${lx} 157l${sx(k) * 2} 9" stroke="#a3121f" stroke-width="${face.lac >= 2 ? 2.6 : 1.6}" stroke-linecap="round"/>`;
        if (face.lac >= 2) s += `<path d="M${lx + sx(k) * 2} 166q1 9 -1 ${12 + face.lac * 4}" stroke="#b3121f" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".9"/><circle cx="${lx + sx(k) * 1}" cy="${180 + face.lac * 4}" r="2" fill="#b3121f"/>`;
      } else {
        const lx = cx(k) + sx(k) * 4;
        s += `<path d="M${lx - 7} 124q7 ${face.lac >= 2 ? -5 : -3} 14 1" stroke="#a3121f" stroke-width="${face.lac >= 3 ? 3 : face.lac === 2 ? 2.2 : 1.4}" fill="none" stroke-linecap="round"/>`;
        if (face.lac >= 2) s += `<path d="M${lx} 124q1 8 0 ${10 + face.lac * 3}" stroke="#b3121f" stroke-width="2" fill="none" stroke-linecap="round" opacity=".85"/>`;
      }
    }
    // v5.8: Corte y sangrado progresivo (ceja, mejilla o labio, en el lado real impactado)
    const cutSev = Math.round(face.cutSev || 0);
    if (cutSev >= 18) {
      const ck = face.cutSide === 'derecha' ? 'L' : 'R';
      const cz = face.cutZone || 'mejilla';
      const swC = cutSev >= 72 ? 3.2 : cutSev >= 45 ? 2.4 : 1.7;
      if (cz === 'ceja') {
        const bx = ck === 'L' ? 76 : 124;
        s += `<path class="inj-cut inj-cut-ceja" d="M${bx - 8} 89q8 -3 16 1" stroke="#9b0d1b" stroke-width="${swC}" fill="none" stroke-linecap="round"/>`;
        if (cutSev >= 35) s += `<path class="inj-blood" d="M${bx + sx(ck) * 2} 90q${sx(ck) * 2} 14 -1 ${22 + Math.round(cutSev * 0.25)}" stroke="#b81020" stroke-width="${cutSev >= 70 ? 2.6 : 1.9}" fill="none" stroke-linecap="round" opacity=".92"/><circle cx="${bx + sx(ck) * 1}" cy="${114 + Math.round(cutSev * 0.25)}" r="${cutSev >= 70 ? 2.4 : 1.7}" fill="#b81020"/>`;
      } else if (cz === 'labio') {
        const lx = mx + sx(ck) * 8;
        s += `<path class="inj-cut inj-cut-labio" d="M${lx} 156l${sx(ck) * 2} 10" stroke="#9b0d1b" stroke-width="${swC}" stroke-linecap="round"/>`;
        if (cutSev >= 35) s += `<path class="inj-blood" d="M${lx + sx(ck) * 2} 166q1 10 -1 ${14 + Math.round(cutSev * 0.2)}" stroke="#b81020" stroke-width="${cutSev >= 70 ? 2.5 : 1.8}" fill="none" stroke-linecap="round" opacity=".9"/>`;
      } else {
        const cxC = cx(ck) + sx(ck) * 4;
        s += `<path class="inj-cut inj-cut-mejilla" d="M${cxC - 9} 126q9 -5 18 2" stroke="#9b0d1b" stroke-width="${swC}" fill="none" stroke-linecap="round"/>`;
        if (cutSev >= 35) s += `<path class="inj-blood" d="M${cxC} 126q1 12 -1 ${14 + Math.round(cutSev * 0.24)}" stroke="#b81020" stroke-width="${cutSev >= 70 ? 2.5 : 1.8}" fill="none" stroke-linecap="round" opacity=".9"/>`;
      }
    }
    // v5.1: lesiones faciales específicas (pómulo inflamado, ojo cerrado, labio partido, hemorragia nasal, contusión mandibular)
    const fj = face.facial || {};
    const fSide = fj.side === 'derecha' ? 'L' : 'R';
    if (fj.cheekSwell) {
      const fx = cx(fSide) + sx(fSide) * 4;
      s += `<ellipse class="inj-cheek" cx="${fx}" cy="136" rx="${14 + fj.cheekSwell * 3}" ry="${10 + fj.cheekSwell * 2}" fill="#8b2252" opacity="${(0.28 + fj.cheekSwell * 0.12).toFixed(2)}" filter="url(#${id}b)"/>`;
    }
    if (fj.eyeShut) {
      const ex = fSide === 'L' ? 78 : 122;
      s += `<ellipse class="inj-eye" cx="${ex}" cy="104" rx="${15 + fj.eyeShut * 2}" ry="${10 + fj.eyeShut * 2}" fill="#4a1d5e" opacity="${fj.eyeShut >= 2 ? '0.68' : '0.45'}" filter="url(#${id}b)"/>`;
      if (fj.eyeShut >= 2) s += `<ellipse cx="${ex}" cy="104" rx="13" ry="7" fill="${skin}"/><path d="M${ex - 11} 105Q${ex} 107 ${ex + 11} 105" stroke="#3a0f12" stroke-width="2" fill="none"/>`;
    }
    if (fj.noseBleed) {
      const nx = fSide === 'L' ? 97 : 103;
      s += `<path class="inj-nose" d="M${nx} 138q-1 9 1 ${13 + fj.noseBleed * 4}" stroke="#c1121f" stroke-width="${fj.noseBleed >= 2 ? 2.6 : 1.8}" fill="none" stroke-linecap="round"/><circle cx="${nx + 1}" cy="${152 + fj.noseBleed * 4}" r="${fj.noseBleed >= 2 ? 2.2 : 1.5}" fill="#c1121f"/>`;
    }
    if (fj.splitLip) {
      const lx = mx + sx(fSide) * 7;
      s += `<path class="inj-lip" d="M${lx} 160l${sx(fSide) * 2} 8" stroke="#a3121f" stroke-width="${fj.splitLip >= 2 ? 2.6 : 1.8}" stroke-linecap="round"/>`;
      if (fj.splitLip >= 2) s += `<path d="M${lx + sx(fSide) * 2} 168q1 7 -1 12" stroke="#b3121f" stroke-width="2.1" fill="none" stroke-linecap="round"/>`;
    }
    if (fj.jawBruise) {
      const jx = fSide === 'L' ? 70 : 130;
      s += `<ellipse class="inj-jaw" cx="${jx}" cy="176" rx="${13 + fj.jawBruise * 3}" ry="${8 + fj.jawBruise * 2}" fill="#3b2667" opacity="${(0.32 + fj.jawBruise * 0.14).toFixed(2)}" filter="url(#${id}b)"/>`;
    }
    // pelo superior
    if (F) s += `<path d="M46 98C42 50 72 22 100 22C130 22 160 50 154 98C146 70 126 52 100 50C80 56 62 70 46 98Z" fill="${hair}"/>`;
    else s += `<path d="M46 100C40 50 70 20 100 20C130 20 160 50 154 100C150 78 140 58 118 52C100 60 80 58 62 62C52 72 48 86 46 100Z" fill="${hair}"/>`;
    // aturdimiento
    if (dz) s += `<g fill="#ffd166" opacity=".9"><text x="56" y="20" font-size="16">✦</text><text x="128" y="16" font-size="12">✦</text><text x="92" y="12" font-size="10">✦</text></g>`;
    if (ko) s += `<text x="100" y="232" font-size="13" font-weight="900" fill="#ff3b4a" text-anchor="middle" font-family="system-ui,sans-serif">KO</text>`;
    s += `</svg>`;
    return s;
  }
  function facePath(bL, bR, dx) {
    return `M100 30C138 30 156 58 156 98C${156 + bR} 128 ${153 + bR} 150 ${144 + bR * 0.8} 168C132 190 ${114 + dx} 203 ${100 + dx} 205C${86 + dx} 203 68 190 ${56 - bL * 0.8} 168C${47 - bL} 150 ${44 - bL} 128 44 98C44 58 62 30 100 30Z`;
  }
  // Descripción textual de la cara (accesibilidad y resumen)
  function faceDesc(face) {
    const p = [];
    const sideTxt = (k) => (k === 'izquierda' ? 'izquierda' : 'derecha');
    [['izquierda', face.bruiseL, face.swellL], ['derecha', face.bruiseR, face.swellR]].forEach(([sd, b, sw]) => {
      if (b) p.push(['', 'enrojecimiento', 'hematoma', 'hematoma extenso'][b] + ' en la mejilla ' + sd + (sw >= 2 ? ' con inflamación' : ''));
    });
    if (face.eyeL || face.eyeR) p.push('ojo morado ' + (face.eyeL >= face.eyeR ? 'izquierdo' : 'derecho'));
    if (face.lac) p.push((face.lacLoc === 'labio' ? 'labio partido' : 'corte en la mejilla') + ' (' + sideTxt(face.lacSide) + ')');
    if (face.tmj >= 2) p.push('mandíbula desviada');
    if (face.earL >= 0.3 || face.earR >= 0.3) p.push('oreja inflamada');
    if (face.facial) {
      if (face.facial.cheekSwell) p.push('pómulo inflamado');
      if (face.facial.eyeShut >= 2) p.push('ojo cerrado por hematoma periorbital');
      if (face.facial.splitLip) p.push('labio partido');
      if (face.facial.noseBleed) p.push('hemorragia nasal');
      if (face.facial.jawBruise) p.push('contusión mandibular');
    }
    if (face.dazed) p.push(face.ko ? 'inconsciente / mirada perdida' : 'expresión aturdida');
    return p.length ? p.join(', ') : 'sin marcas visibles';
  }
  root.PFaces = { faceSVG, faceDesc, SKINS };
})(typeof self !== 'undefined' ? self : this);

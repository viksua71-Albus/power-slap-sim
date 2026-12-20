/* Power Slap Sim v5.3 — Comparador «Cara a Cara» con gráfico de radar SVG de 6 ejes y cuotas por sorteo de moneda. */
(function (root) {
  'use strict';

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const AXES = [
    { id: 'potencia', label: 'Potencia', icon: '💥', desc: 'Fuerza de golpeo (brazo, peso y explosividad)' },
    { id: 'mandibula', label: 'Mandíbula', icon: '🪨', desc: 'Aguante estructural ante impactos directos' },
    { id: 'cuello', label: 'Cuello', icon: '🛡', desc: 'Absorción rotacional y estabilidad cervical' },
    { id: 'envergadura', label: 'Envergadura', icon: '📏', desc: 'Alcance de brazo y palanca de golpeo' },
    { id: 'precision', label: 'Precisión', icon: '🎯', desc: 'Limpieza técnica y baja tasa de faltas' },
    { id: 'resistencia', label: 'Resistencia', icon: '🔋', desc: 'Tolerancia a conmociones y fatiga acumulada' }
  ];

  // Calcula los 6 índices normalizados (0–100) a partir del motor biomecánico SIM
  function computeMetrics(SIM, raw) {
    const f = SIM.normalize(raw);
    const d = SIM.derive(f);
    const nom = SIM.nominalSlap ? SIM.nominalSlap(f, f) : null;
    const nf = (nom && (nom.force || nom.F || (nom.rep && nom.rep.force))) || (1200 + f.weight * 18 + (f.hand || 5) * 140);
    const potencia = Math.round(clamp(((nf - 1100) / 3600) * 85 + ((f.hand || 5) - 1) * 1.6, 15, 99));
    const mandibula = Math.round(clamp((f.chin / 10) * 62 + ((f.weight - 50) / 90) * 28 + (f.sex === 'M' ? 7 : 3), 15, 99));
    const cuello = Math.round(clamp(((f.neck - 30) / 20) * 78 + ((f.hand || 5) / 10) * 20, 15, 99));
    const envergadura = Math.round(clamp(((f.reach - 60) / 32) * 80 + ((f.handLen - 15) / 8) * 18, 15, 99));
    const precision = Math.round(clamp(((f.exp - 1) / 5) * 68 + (1 - Math.abs(f.bodyFat - 16) / 35) * 20 + 10, 18, 99));
    const agePen = Math.max(0, (f.age - 33) * 1.1);
    const resistencia = Math.round(clamp((d.brace - 0.5) * 72 + (f.chin / 10) * 26 + ((f.exp - 1) / 5) * 16 - agePen, 15, 99));
    return {
      f,
      values: [potencia, mandibula, cuello, envergadura, precision, resistencia],
      map: { potencia, mandibula, cuello, envergadura, precision, resistencia }
    };
  }

  // Genera un gráfico de radar SVG hexagonal de 6 ejes (Rojo vs Azul)
  function radarSVG(mA, mB, nameA, nameB) {
    const W = 400, H = 340, cx = 200, cy = 172, R = 114;
    const pt = (i, val) => {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / 6;
      const r = (clamp(val, 0, 100) / 100) * R;
      return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
    };
    const polyPts = (vals) => vals.map((v, i) => pt(i, v).map((x) => x.toFixed(1)).join(',')).join(' ');
    const rings = [25, 50, 75, 100].map((lv) => {
      const pts = AXES.map((_, i) => pt(i, lv).map((x) => x.toFixed(1)).join(',')).join(' ');
      return `<polygon class="rad-ring" points="${pts}" fill="none" stroke="rgba(255,255,255,${lv === 100 ? '.20' : '.09'})" stroke-width="${lv === 100 ? 1.4 : 1}"/>`;
    }).join('');
    const spokes = AXES.map((ax, i) => {
      const [x2, y2] = pt(i, 100);
      const [lx, ly] = pt(i, 124);
      const anchor = Math.abs(lx - cx) < 12 ? 'middle' : lx > cx ? 'start' : 'end';
      return `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(255,255,255,.12)" stroke-width="1"/>
        <text class="rad-lbl" x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}" fill="#dbe6ff" font-size="12" font-weight="700">${ax.icon} ${esc(ax.label)}</text>`;
    }).join('');
    const dotsA = mA.values.map((v, i) => { const [x, y] = pt(i, v); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="#ff5a5f" stroke="#111522" stroke-width="1.5"><title>${esc(nameA)} · ${AXES[i].label}: ${v}/100</title></circle>`; }).join('');
    const dotsB = mB.values.map((v, i) => { const [x, y] = pt(i, v); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="#4f9cff" stroke="#111522" stroke-width="1.5"><title>${esc(nameB)} · ${AXES[i].label}: ${v}/100</title></circle>`; }).join('');

    return `<svg class="radar-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Gráfico de radar de 6 ejes: ${esc(nameA)} vs ${esc(nameB)}">
      ${rings}${spokes}
      <polygon class="rad-poly-a" points="${polyPts(mA.values)}" fill="rgba(255,90,95,.26)" stroke="#ff5a5f" stroke-width="2.4"/>
      <polygon class="rad-poly-b" points="${polyPts(mB.values)}" fill="rgba(79,156,255,.24)" stroke="#4f9cff" stroke-width="2.4"/>
      ${dotsA}${dotsB}
    </svg>`;
  }

  function modalHTML(SIM, pool, idxA, idxB) {
    const itemA = pool[idxA] || pool[0], itemB = pool[idxB] || pool[Math.min(1, pool.length - 1)];
    const mA = computeMetrics(SIM, itemA.data), mB = computeMetrics(SIM, itemB.data);
    const divA = SIM.weightDivision ? SIM.weightDivision(mA.f.weight) : { label: 'Libre' };
    const divB = SIM.weightDivision ? SIM.weightDivision(mB.f.weight) : { label: 'Libre' };
    const P = [SIM.newState(mA.f), SIM.newState(mB.f)];
    const oddsAFirst = SIM.estimateOdds(P, { rem: [3, 3], scoreDiff: 0, fouls: [0, 0], firstStriker: 0 });
    const oddsBFirst = SIM.estimateOdds(P, { rem: [3, 3], scoreDiff: 0, fouls: [0, 0], firstStriker: 1 });

    const opts = (sel) => pool.map((p, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(p.name)} (${Math.round(p.data.weight)} kg)</option>`).join('');
    const rows = AXES.map((ax, i) => {
      const va = mA.values[i], vb = mB.values[i];
      return `<tr>
        <td class="${va > vb ? 'cmp-win-a' : ''}"><b>${va}</b></td>
        <td class="cmp-ax">${ax.icon} ${esc(ax.label)}</td>
        <td class="${vb > va ? 'cmp-win-b' : ''}"><b>${vb}</b></td>
      </tr>`;
    }).join('');

    return `<div class="fp-card cmp-card">
      <div class="fp-head">
        <div>
          <h2 style="margin:0">🕸 Comparador «Cara a Cara» · Radar de 6 ejes</h2>
          <p class="muted" style="margin:3px 0 0;font-size:.86rem">Compara atributos biomecánicos (0–100) y el impacto del sorteo de moneda.</p>
        </div>
        <button id="cmp-close" class="btn small ghost" type="button" aria-label="Cerrar comparador">✖</button>
      </div>
      <div class="cmp-pickers">
        <label class="field cmp-pick a"><span>🔴 Esquina Roja · <em class="div-pill">🏷 ${esc(divA.label)}</em></span><select id="cmp-sel-a">${opts(idxA)}</select></label>
        <div class="cmp-vs">VS</div>
        <label class="field cmp-pick b"><span>🔵 Esquina Azul · <em class="div-pill">🏷 ${esc(divB.label)}</em></span><select id="cmp-sel-b">${opts(idxB)}</select></label>
      </div>
      <div class="cmp-body">
        <div class="cmp-radar-wrap">
          ${radarSVG(mA, mB, itemA.name, itemB.name)}
          <div class="cmp-legend">
            <span><i class="dot-a"></i> ${esc(itemA.name)}</span>
            <span><i class="dot-b"></i> ${esc(itemB.name)}</span>
          </div>
        </div>
        <div class="cmp-side">
          <table class="cmp-tbl">
            <thead><tr><th class="ca">${esc(itemA.name)}</th><th>Atributo (0–100)</th><th class="cb">${esc(itemB.name)}</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="cmp-toss-box" id="cmp-toss-odds">
            <h4>🪙 Cuotas según ganador del sorteo de moneda (3 rondas)</h4>
            <div class="cmp-toss-row">
              <div class="cmp-toss-lbl">Si golpea primero <b>${esc(itemA.name)}</b>:</div>
              <div class="cmp-toss-vals"><span class="ca">${oddsAFirst.win[0]} % (KO ${oddsAFirst.ko[0]} % · @${oddsAFirst.odds[0]})</span> <b>vs</b> <span class="cb">${oddsAFirst.win[1]} % (KO ${oddsAFirst.ko[1]} % · @${oddsAFirst.odds[1]})</span></div>
            </div>
            <div class="cmp-toss-row">
              <div class="cmp-toss-lbl">Si golpea primero <b>${esc(itemB.name)}</b>:</div>
              <div class="cmp-toss-vals"><span class="ca">${oddsBFirst.win[0]} % (KO ${oddsBFirst.ko[0]} % · @${oddsBFirst.odds[0]})</span> <b>vs</b> <span class="cb">${oddsBFirst.win[1]} % (KO ${oddsBFirst.ko[1]} % · @${oddsBFirst.odds[1]})</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>`;
  }

  root.PSCompare = { AXES, computeMetrics, radarSVG, modalHTML };
})(typeof self !== 'undefined' ? self : this);

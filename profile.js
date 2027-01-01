/* Power Slap Sim v5.0 — Modal de ficha completa del luchador (físico, carrera, ELO, rivalidades H2H y médico). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PProfile = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 0) => Number(n || 0).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });

  function renderProfileModalHTML(opts) {
    const name = opts.name || '—';
    const car = opts.car || null;
    const arch = opts.arch || null;
    const src = car || arch || {};
    const d = car && car.data ? car.data : null;
    const elo = opts.elo || { rating: 1000, peak: 1000, matches: 0, history: [] };
    const med = opts.med || null;
    const isBelt = !!opts.isBelt;
    const isInterim = !!opts.isInterim;
    const isMandatory = !!opts.isMandatory;
    const isProt = !!(car && car.protected);
    const isHist = !car && !!arch;
    const h2hList = Array.isArray(opts.h2hList) ? opts.h2hList : [];
    const recent = (car && Array.isArray(car.history) ? car.history : []).slice(0, 8);

    const w = src.w || 0, l = src.l || 0, dr = src.d || 0;
    const fightsN = src.fightsN || (w + l + dr);
    const koW = src.koW || 0, koPct = w > 0 ? Math.round((koW * 100) / w) : 0;
    const titles = src.titles || 0, maxStreak = src.maxStreak || 0;
    const maxForce = Math.round(src.maxForce || 0), maxG = Math.round((src.maxG || 0) * 10) / 10;

    const div = d && typeof window !== 'undefined' && window.PSim && window.PSim.weightDivision ? window.PSim.weightDivision(d.weight) : null;
    const badges = [
      div ? `<span class="fp-b fp-div">🏷 ${esc(div.label)}</span>` : '',
      isProt ? '<span class="fp-b fp-prot">🔒 Protegido</span>' : '',
      isBelt ? '<span class="fp-b fp-belt">👑 Campeón vigente</span>' : '',
      isInterim ? '<span class="fp-b fp-int">🥈 Campeón interino</span>' : '',
      isMandatory ? '<span class="fp-b fp-mand">🎯 Retador obligatorio (#1 ELO)</span>' : '',
      isHist ? '<span class="fp-b fp-hist">📜 Histórico</span>' : '',
      (car && car.sisCount > 0) ? `<span class="fp-b fp-med">🚨 Síndrome 2.º impacto (${car.sisCount}×)</span>` : '',
      med ? `<span class="fp-b fp-med">⛔ Baja médica: ${med.daysLeft} ${med.daysLeft === 1 ? 'día' : 'días'} (hasta ${esc(med.untilStr)})</span>` : '<span class="fp-b fp-ok">✅ Apto</span>'
    ].filter(Boolean).join('');

    const _an = d && window.PSim && PSim.anthro ? PSim.anthro(d.sex, d.height, d.weight) : null;
    const _g = (k) => (d && +d[k] > 0) ? d[k] : (_an ? _an[k] : 0);
    const physHTML = d ? `<div class="fp-sec"><h3>📏 Datos físicos</h3><div class="fp-specs">
      <div><span>Sexo</span><b>${d.sex === 'F' ? 'Femenino' : 'Masculino'}</b></div>
      <div><span>Edad</span><b>${fmt(d.age)} años</b></div>
      <div><span>Altura</span><b>${fmt(d.height)} cm</b></div>
      <div><span>Peso</span><b>${fmt(d.weight, d.weight % 1 ? 1 : 0)} kg</b></div>
      <div><span>Cuello</span><b>${fmt(_g('neck'), 1)} cm</b></div>
      <div><span>Brazo</span><b>${fmt(_g('reach'), 1)} cm</b></div>
      <div><span>Mano</span><b>${fmt(_g('handLen'), 1)} cm</b></div>
      <div><span>🦷 Protector bucal</span><b>${d.mouthguard === 'custom' ? 'A medida' : 'Estándar'}</b></div>
    </div></div>` : '<div class="fp-sec"><p class="muted" style="margin:0">Perfil histórico: los datos físicos ya no están en la biblioteca, pero su palmarés, ELO y rivalidades se conservan.</p></div>';

    const campHTML = car ? (() => {
      const tr = car.train || { neck: 0, tech: 0, power: 0, chin: 0, cardio: 0 };
      const fmtD = (v) => `${v >= 0 ? '+' : ''}${Number(v || 0).toFixed(2)}`;
      const hist = Array.isArray(car.campHistory) ? car.campHistory.slice(0, 5) : [];
      return `<div class="fp-sec"><h3>🏋️ Campamentos y evolución de carrera</h3>
        <div class="fp-specs">
          <div><span>🧣 Cuello</span><b>${fmtD(tr.neck)}</b></div>
          <div><span>🎯 Técnica</span><b>${fmtD(tr.tech)}</b></div>
          <div><span>💥 Fuerza</span><b>${fmtD(tr.power)}</b></div>
          <div><span>🪨 Mandíbula</span><b>${fmtD(tr.chin)}</b></div>
          <div><span>🫁 Cardio</span><b>${fmtD(tr.cardio)}</b></div>
        </div>
        ${hist.length ? `<ul class="fp-rec" style="margin-top:8px">${hist.map((h) => `<li><b>${esc(h.dateStr || '')}</b> · <span class="muted">${esc(h.reason || 'Campamento')}</span> — ${esc(h.summary || '')}</li>`).join('')}</ul>` : '<p class="muted" style="margin:6px 0 0">Sin campamentos completados todavía (se ejecutan entre torneos y con el paso del calendario).</p>'}
      </div>`;
    })() : '';

    const medHTML = car ? `<div class="fp-med-grid">
      <div><span>Daño actual</span><b>${fmt(window.PCareer && PCareer.currentDamage ? PCareer.currentDamage(car) : (car.damage || 0), 1)} %</b></div>
      <div><span>Conmociones</span><b>${car.conc || 0}</b></div>
      <div><span>Pérdidas de conciencia</span><b>${car.locs || 0}</b></div>
      <div><span>🧠 Carga de carrera</span><b>${window.PCareer && PCareer.concussionLoad ? PCareer.concussionLoad(car) : 0} %</b></div>
      <div><span>😨 Secuela de KO</span><b>${(() => { const kf = window.PCareer && PCareer.koFear ? PCareer.koFear(car) : 0; return kf >= 40 ? `${kf} % · alta` : kf > 0 ? `${kf} % · activa` : '0 % · ninguna'; })()}</b></div>
      <div><span>🧠 Base SCAT</span><b>${car.scatBase || 93} / 100${car.sisCount > 0 ? ' · 🚨 2.º impacto' : ''}</b></div>
      ${(() => { const ws = window.PCareer && PCareer.weakSideStatus ? PCareer.weakSideStatus(car) : null; return `<div><span>🎯 Lado débil</span><b>${ws ? `${ws.label} (${ws.daysLeft} d · ${esc(ws.reasons.join(', ') || 'lesión')})` : 'Ninguno'}</b></div>`; })()}
      ${(() => { const af = window.PCareer && PCareer.activeFracturesOf ? PCareer.activeFracturesOf(car) : []; return af.length ? `<div class="fp-delayed is-on"><span>🦴 Secuela de fractura activa</span><b>${af.map((x) => `${esc(x.label)} (${x.daysLeft} d · ${esc(x.sequela)})`).join(' · ')}</b></div>` : ''; })()}
      <div><span>Estado médico</span><b>${med ? `⛔ Baja ${med.daysLeft} d` : '✅ Apto'}</b></div>
      ${(() => { const ds = window.PCareer && PCareer.delayedStatus ? PCareer.delayedStatus(car) : null; if (!ds) return ''; return ds.state === 'pending' ? `<div class="fp-delayed"><span>🕒 Conmoción en observación</span><b>Posibles síntomas retardados (revisión en ≈${ds.hoursLeft} h)</b></div>` : `<div class="fp-delayed is-on"><span>🕒 Conmoción retardada</span><b>Síntomas diferidos confirmados · +${ds.extraDays} días de baja</b></div>`; })()}
    </div>` : `<div class="fp-med-grid"><div><span>Estado médico</span><b>${med ? `⛔ Baja ${med.daysLeft} d (hasta ${esc(med.untilStr)})` : '✅ Sin baja activa'}</b></div></div>`;

    const h2hHTML = h2hList.length
      ? `<table class="fp-tbl"><thead><tr><th>Rival</th><th>Balance (V-D-E)</th><th>KOs</th><th>Último combate</th></tr></thead><tbody>
          ${h2hList.map((r) => `<tr><td><button class="fp-link" type="button" data-fighter-profile="${esc(r.oppName)}">${esc(r.oppName)}</button></td><td><b>${r.myWins}-${r.oppWins}${r.draws ? '-' + r.draws : ''}</b> <span class="muted">(${r.total})</span></td><td>${r.myKos}-${r.oppKos}</td><td class="muted">${esc(r.lastWinner || '—')} (${esc(r.lastMethod || '—')})</td></tr>`).join('')}
        </tbody></table>`
      : '<p class="muted" style="margin:6px 0 0">Sin rivalidades registradas todavía.</p>';

    const recHTML = recent.length
      ? `<ul class="fp-rec">${recent.map((h) => { const r = String(h.res || ''); const isW = r === 'W' || /^v/i.test(r), isL = r === 'L' || /^d/i.test(r); return `<li><span class="fp-res ${isW ? 'w' : isL ? 'l' : 'd'}">${isW ? 'V' : isL ? 'D' : 'E'}</span> <b>vs ${esc(h.opp || '—')}</b> · ${esc(h.method || '—')} <span class="muted">(${esc(h.ctx || 'Combate')}${h.susp ? ` · ⛔ ${h.susp} d baja` : ''})</span></li>`; }).join('')}</ul>`
      : '<p class="muted" style="margin:6px 0 0">Sin combates recientes en ficha activa.</p>';

    return `<div class="fp-card">
      <div class="fp-head">
        ${opts.faceSvg ? `<div class="fp-face">${opts.faceSvg}</div>` : '<div class="fp-face fp-face-ph">✋</div>'}
        <div class="fp-title">
          <h2>${esc(name)}</h2>
          <div class="fp-badges">${badges}</div>
        </div>
        <button class="btn small ghost" id="fp-close" type="button" title="Cerrar (Esc)">✖</button>
      </div>
      <div class="fp-kpis">
        <div class="fp-kpi"><span>Récord V-D-E</span><b>${w}-${l}-${dr}</b><small>${fightsN} combates</small></div>
        <div class="fp-kpi"><span>% KO</span><b>${koPct} %</b><small>${koW} KOs</small></div>
        <div class="fp-kpi"><span>Títulos</span><b>🏆 ${titles}</b><small>Racha máx. 🔥 ${maxStreak}</small></div>
        <div class="fp-kpi"><span>Golpe máx.</span><b>${maxForce ? fmt(maxForce) + ' N' : '—'}</b><small>${maxForce ? fmt(maxG, 1) + ' g' : 'Sin registros'}</small></div>
        <div class="fp-kpi hi"><span>ELO actual</span><b>${Math.round(elo.rating || 1000)}</b><small>Máx. ${Math.round(elo.peak || 1000)}</small></div>
      </div>
      ${physHTML}
      ${campHTML}
      <div class="fp-sec">
        <h3>📈 Evolución ELO (Libra por Libra)</h3>
        <div class="fp-elo-wrap">${opts.eloSvg || ''}</div>
      </div>
      <div class="fp-cols">
        <div class="fp-sec"><h3>🔥 Rivalidades (Head-to-Head)</h3>${h2hHTML}</div>
        <div class="fp-sec"><h3>🩺 Historial médico y combates recientes</h3>${medHTML}${recHTML}</div>
      </div>
    </div>`;
  }

  return { renderProfileModalHTML };
});

/* Power Slap Sim v4.0 — Premios de torneo y Salón de la Fama (ranking global + historial de campeones y desafíos). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PHof = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 0) => Number(n).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });

  // Extrae estadísticas compactas de una simulación para guardarlas en cada combate del torneo
  function matchStats(s, ev) {
    const slaps = s.events.filter((e) => e.type === 'slap');
    let best = null;
    slaps.forEach((e) => {
      if (!best || e.report.force > best.force) best = { by: e.striker, force: Math.round(e.report.force), aLin: Math.round(e.report.aLin * 10) / 10, round: e.round };
    });
    const dmgTaken = ev.summary.map((x) => Math.round(Math.max(0, x.damage - (x.initDamage || 0)) * 10) / 10);
    const dmgEnd = ev.summary.map((x) => Math.round(x.damage * 10) / 10);
    const suspDays = ev.summary.map((x) => Math.max(0, Math.round(x.suspensionDays || 0)));
    const maxSuspIdx = suspDays[1] > suspDays[0] ? 1 : 0;
    const maxSusp = suspDays[maxSuspIdx] > 0 ? { by: maxSuspIdx, days: suspDays[maxSuspIdx] } : null;
    return {
      bestSlap: best,
      dmgTaken,
      dmgEnd,
      maxSusp,
      totalDmg: Math.round((dmgTaken[0] + dmgTaken[1]) * 10) / 10,
      slaps: slaps.length,
      round: ev.result.round || 1,
      method: ev.result.method,
      detail: ev.result.detail || '',
      winnerIdx: ev.result.winner === 1 ? 1 : 0
    };
  }

  // Calcula los 4 premios de un torneo terminado (Eliminación directa o Doble eliminación)
  function computeAwards(T) {
    if (!T || (!T.rounds && !T.winners)) return null;
    const ent = (k) => (k != null && k !== 'BYE' && T.entrants[k] ? T.entrants[k].name : '—');
    let bestKO = null, hardestHit = null, hardestFight = null, ironChin = null;
    const list = (typeof window !== 'undefined' && window.PTourney) ? window.PTourney.allMatchesForStats(T)
      : (T.rounds || []).reduce((acc, rd) => acc.concat(rd), []).filter((m) => m && !m.bye && m.winner != null && m.stats);

    list.forEach((m, r) => {
        if (m.bye || m.winner == null || !m.stats) return;
        const st = m.stats, ids = [m.a, m.b];
        const aName = ent(m.a), bName = ent(m.b), wName = ent(m.winner);
        const lName = ent(m.winner === m.a ? m.b : m.a);

        // 1) Mejor KO: el KO más rápido (o TKO/TKO médico si no hubo KO), desempatando por fuerza
        const isKO = st.method === 'KO', isStop = isKO || String(st.method || '').startsWith('TKO');
        if (isStop) {
          const score = (isKO ? 100000 : 50000) - st.slaps * 1000 + (st.bestSlap ? st.bestSlap.force / 10 : 0);
          if (!bestKO || score > bestKO.score) {
            bestKO = { score, winner: wName, loser: lName, method: st.method, round: st.round, slaps: st.slaps, force: st.bestSlap ? st.bestSlap.force : 0 };
          }
        }
        // 2) Golpe más fuerte
        if (st.bestSlap) {
          const bs = st.bestSlap, striker = ent(ids[bs.by]);
          if (!hardestHit || bs.force > hardestHit.force) {
            hardestHit = { fighter: striker, opp: ent(ids[1 - bs.by]), force: bs.force, aLin: bs.aLin, round: bs.round };
          }
        }
        // 3) Combate más duro (mayor daño combinado)
        if (!hardestFight || st.totalDmg > hardestFight.totalDmg) {
          hardestFight = { a: aName, b: bName, winner: wName, totalDmg: st.totalDmg, method: st.method, round: r + 1 };
        }
        // 4) Mayor resistencia (más daño absorbido sobreviviendo/ganando)
        const wIdx = st.winnerIdx;
        const wDmg = st.dmgTaken[wIdx];
        if (!ironChin || wDmg > ironChin.dmg) {
          ironChin = { fighter: wName, opp: lName, dmg: wDmg, dmgEnd: st.dmgEnd[wIdx], method: st.method };
        }
    });
    return { bestKO, hardestHit, hardestFight, ironChin };
  }

  function awardsHTML(aw) {
    if (!aw) return '';
    const card = (ico, title, main, sub) => `<div class="aw-card"><div class="aw-h">${ico} ${title}</div><div class="aw-m">${main}</div><div class="aw-s">${sub}</div></div>`;
    return `<div class="awards-strip" id="t-awards">
      ${aw.bestKO ? card('🏆', 'Mejor KO', esc(aw.bestKO.winner), `${esc(aw.bestKO.method)} a ${esc(aw.bestKO.loser)} · R${aw.bestKO.round} (${aw.bestKO.slaps} ${aw.bestKO.slaps === 1 ? 'golpe' : 'golpes'})`) : card('🏆', 'Mejor KO', 'Sin KO', 'Todos por decisión')}
      ${aw.hardestHit ? card('💥', 'Golpe más fuerte', esc(aw.hardestHit.fighter), `<b>${fmt(aw.hardestHit.force)} N</b> · ${fmt(aw.hardestHit.aLin, 1)} g (vs ${esc(aw.hardestHit.opp)})`) : ''}
      ${aw.hardestFight ? card('🥊', 'Combate más duro', `${esc(aw.hardestFight.a)} vs ${esc(aw.hardestFight.b)}`, `Daño combinado: <b>${fmt(aw.hardestFight.totalDmg, 1)}</b> · ${esc(aw.hardestFight.method)}`) : ''}
      ${aw.ironChin ? card('🛡️', 'Mayor resistencia', esc(aw.ironChin.fighter), `Absorbió <b>${fmt(aw.ironChin.dmg, 1)}</b> de daño y ganó (vs ${esc(aw.ironChin.opp)})`) : ''}
    </div>`;
  }

  function fmtDate(ts) {
    if (!ts) return '—';
    try { return new Date(ts).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return '—'; }
  }

  // Renderiza la pestaña «🏅 Salón de la Fama»
  // Ficha compacta para el archivo histórico (sólo quien ha combatido o tiene títulos)
  function snapshotFighter(c) {
    if (!c || !c.data) return null;
    if (!((c.fightsN || 0) > 0 || (c.titles || 0) > 0)) return null;
    return { id: c.id, name: c.data.name, w: c.w || 0, l: c.l || 0, d: c.d || 0, fightsN: c.fightsN || 0, koW: c.koW || 0,
      maxForce: c.maxForce || 0, maxG: c.maxG || 0, maxStreak: c.maxStreak || 0, titles: c.titles || 0, ts: Date.now() };
  }
  const normN = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    /* ---------- Vitrina de récords absolutos (v5.1) ---------- */
  function emptyRecords() {
    return { hardestSlap: null, fastestKO: null, longestStreak: null, mostDefenses: null, longestSusp: null };
  }
  function updateRecordsFromFight(rec, s, ev, ts) {
    rec = rec || emptyRecords();
    const now = ts || Date.now();
    const slaps = (s && s.events ? s.events : []).filter((e) => e.type === 'slap');
    slaps.forEach((e) => {
      const f = Math.round(e.report.force || 0), g = Math.round((e.report.aLin || 0) * 10) / 10;
      if (!rec.hardestSlap || f > rec.hardestSlap.force) {
        rec.hardestSlap = { fighter: s.fighters[e.striker].name, opp: s.fighters[e.receiver].name, force: f, aLin: g, ts: now };
      }
    });
    const r = ev && ev.result;
    if (r && (r.method === 'KO' || String(r.method || '').startsWith('TKO')) && (r.winner === 0 || r.winner === 1)) {
      const isKO = r.method === 'KO';
      const score = (isKO ? 100000 : 50000) - slaps.length * 1000 + (r.round ? -r.round * 50 : 0);
      if (!rec.fastestKO || score > (rec.fastestKO.score || 0)) {
        rec.fastestKO = { score, fighter: s.fighters[r.winner].name, opp: s.fighters[1 - r.winner].name, method: r.method, round: r.round || 1, slaps: slaps.length || 1, ts: now };
      }
    }
    if (ev && Array.isArray(ev.summary)) {
      ev.summary.forEach((sm, i) => {
        const d = Math.round(sm.suspensionDays || 0);
        if (d > 0 && (!rec.longestSusp || d > rec.longestSusp.days)) {
          rec.longestSusp = { fighter: s.fighters[i].name, opp: s.fighters[1 - i].name, days: d, ts: now };
        }
      });
    }
    return rec;
  }
  function updateRecordsFromState(rec, fighters, hofa, hofList, belt, medSusp) {
    rec = rec || emptyRecords();
    const now = Date.now();
    const allF = (fighters || []).map((c) => ({ name: c.data && c.data.name, maxForce: c.maxForce || 0, maxG: c.maxG || 0, maxStreak: c.maxStreak || 0 }))
      .concat(Object.values(hofa || {}).map((a) => ({ name: a && a.name, maxForce: (a && a.maxForce) || 0, maxG: (a && a.maxG) || 0, maxStreak: (a && a.maxStreak) || 0 })));
    allF.forEach((f) => {
      if (!f.name) return;
      if (f.maxForce > 0 && (!rec.hardestSlap || Math.round(f.maxForce) > rec.hardestSlap.force)) {
        rec.hardestSlap = { fighter: f.name, opp: '—', force: Math.round(f.maxForce), aLin: Math.round((f.maxG || 0) * 10) / 10, ts: now };
      }
      if (f.maxStreak > 0 && (!rec.longestStreak || f.maxStreak > rec.longestStreak.streak)) {
        rec.longestStreak = { fighter: f.name, streak: f.maxStreak, ts: now };
      }
    });
    (hofList || []).forEach((h) => {
      if (h && h.awards && h.awards.bestKO) {
        const bk = h.awards.bestKO;
        const score = (bk.method === 'KO' ? 100000 : 50000) - (bk.slaps || 1) * 1000;
        if (!rec.fastestKO || score > (rec.fastestKO.score || 0)) {
          rec.fastestKO = { score, fighter: bk.winner, opp: bk.loser, method: bk.method, round: bk.round || 1, slaps: bk.slaps || 1, ts: h.ts || now };
        }
      }
    });
    if (belt && belt.holderName && (belt.defenses || 0) >= 0) {
      if (!rec.mostDefenses || (belt.defenses || 0) > rec.mostDefenses.defenses) {
        rec.mostDefenses = { fighter: belt.holderName, defenses: belt.defenses || 0, ts: belt.wonAt || now };
      }
    }
    Object.values(medSusp || {}).forEach((m) => {
      if (m && m.name && (m.daysIssued || 0) > 0 && (!rec.longestSusp || m.daysIssued > rec.longestSusp.days)) {
        rec.longestSusp = { fighter: m.name, opp: '—', days: m.daysIssued, ts: m.updatedAt || now };
      }
    });
    return rec;
  }
  function recordsShowcaseHTML(rec) {
    rec = rec || emptyRecords();
    const btn = (nm) => nm ? `<button class="fp-link" type="button" data-fighter-profile="${esc(nm)}"><b>${esc(nm)}</b></button>` : '<span class="muted">Sin récord</span>';
    const card = (ico, title, who, val, sub) => `<div class="rec-card"><div class="rec-h">${ico} ${title}</div><div class="rec-v">${val}</div><div class="rec-w">${who}</div><div class="rec-s">${sub}</div></div>`;
    return `<div class="panel rec-showcase" id="hof-records">
      <div class="car-head"><h2 style="margin:0">🏅 Vitrina de récords absolutos</h2><span class="muted">Marcas históricas permanentes · pulsa cualquier nombre para ver su ficha</span></div>
      <div class="rec-grid">
        ${card('💥', 'Golpe más potente', rec.hardestSlap ? btn(rec.hardestSlap.fighter) : btn(null), rec.hardestSlap ? `${fmt(rec.hardestSlap.force)} N · ${fmt(rec.hardestSlap.aLin, 1)} g` : '—', rec.hardestSlap && rec.hardestSlap.opp && rec.hardestSlap.opp !== '—' ? `vs ${esc(rec.hardestSlap.opp)}` : 'Récord histórico')}
        ${card('⚡', 'KO más rápido', rec.fastestKO ? btn(rec.fastestKO.fighter) : btn(null), rec.fastestKO ? `${esc(rec.fastestKO.method)} · R${rec.fastestKO.round} (${rec.fastestKO.slaps} ${rec.fastestKO.slaps === 1 ? 'golpe' : 'golpes'})` : '—', rec.fastestKO ? `vs ${esc(rec.fastestKO.opp || '—')}` : 'Sin KO registrado')}
        ${card('🔥', 'Mayor racha', rec.longestStreak ? btn(rec.longestStreak.fighter) : btn(null), rec.longestStreak ? `${rec.longestStreak.streak} victorias` : '—', 'Victorias consecutivas')}
        ${card('👑', 'Más defensas del cinturón', rec.mostDefenses ? btn(rec.mostDefenses.fighter) : btn(null), rec.mostDefenses ? `${rec.mostDefenses.defenses} ${rec.mostDefenses.defenses === 1 ? 'defensa' : 'defensas'}` : '—', 'Cinturón vigente')}
        ${card('🏥', 'Baja médica más larga', rec.longestSusp ? btn(rec.longestSusp.fighter) : btn(null), rec.longestSusp ? `${rec.longestSusp.days} días` : '—', rec.longestSusp && rec.longestSusp.opp && rec.longestSusp.opp !== '—' ? `tras medirse a ${esc(rec.longestSusp.opp)}` : 'Suspensión médica')}
      </div>
    </div>`;
  }

  function renderHofHTML(fighters, hofList, sortKey, sortDir, archive, filter, clearArm, activeMed, medClearArm, eloMap, records, extra) {
    const ex = extra || {};
    const beltKey = ex.belt && ex.belt.holderKey ? ex.belt.holderKey : null;
    const interimKey = ex.interim && ex.interim.holderKey ? ex.interim.holderKey : null;
    const mandKey = ex.mandatory && ex.mandatory.key ? ex.mandatory.key : null;
    const medMap = new Map((activeMed || []).map((m) => [m.key || normN(m.name), m]));
    sortKey = sortKey || 'titles'; sortDir = sortDir || 'desc'; filter = filter || 'all';
    const dir = sortDir === 'asc' ? 1 : -1;
    const activeIds = new Set((fighters || []).map((c) => c.id));
    const arch = Object.values(archive || {}).filter((a) => a && !activeIds.has(a.id))
      .map((a) => ({ id: a.id, data: { name: a.name }, w: a.w, l: a.l, d: a.d, fightsN: a.fightsN, koW: a.koW, maxForce: a.maxForce, maxG: a.maxG, maxStreak: a.maxStreak, titles: a.titles, _hist: true }));
    let all = (fighters || []).concat(arch);
    if (filter === 'lib') all = all.filter((c) => !c._hist);
    else if (filter === 'champs') all = all.filter((c) => (c.titles || 0) > 0);
    const eloOf = (nm) => { const k = normN(nm), e = eloMap && k ? eloMap[k] : null; return e && isFinite(+e.rating) ? Math.round(+e.rating) : 1000; };
    const rows = all.map((c) => {
      const f = c.fightsN || 0, koPct = c.w > 0 ? Math.round((100 * (c.koW || 0)) / c.w) : 0;
      return {
        id: c.id, name: c.data.name, prot: c.protected === true, hist: !!c._hist, med: medMap.get(normN(c.data.name)) || null,
        elo: eloOf(c.data.name),
        w: c.w || 0, l: c.l || 0, d: c.d || 0, fights: f, koW: c.koW || 0, koPct,
        maxForce: Math.round(c.maxForce || 0), maxG: Math.round((c.maxG || 0) * 10) / 10,
        maxStreak: c.maxStreak || 0, titles: c.titles || 0
      };
    });
    const topElo = rows.length ? Math.max(...rows.map((r) => r.elo)) : 1000;

    const val = (r, k) => {
      if (k === 'name') return r.name;
      if (k === 'elo') return r.elo;
      if (k === 'rec') return r.w * 1000 - r.l * 10 + r.d;
      if (k === 'koPct') return r.koPct;
      if (k === 'maxForce') return r.maxForce;
      if (k === 'maxStreak') return r.maxStreak;
      return r.titles * 10000 + r.w * 100 - r.l;
    };
    rows.sort((a, b) => {
      const va = val(a, sortKey), vb = val(b, sortKey);
      if (typeof va === 'string') return dir * va.localeCompare(vb, 'es');
      if (va !== vb) return dir * (va - vb);
      return b.w - a.w || a.name.localeCompare(b.name, 'es');
    });

    const th = (k, lbl) => {
      const on = sortKey === k;
      return `<th class="hof-sort ${on ? 'on' : ''}" data-sort="${k}" title="Ordenar por ${lbl}">${lbl}${on ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}</th>`;
    };

    const hist = (hofList || []).slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));

    return `${recordsShowcaseHTML(records)}<div class="panel">
        <div class="car-head"><h2 style="margin:0">🏅 Salón de la Fama · Ranking global</h2><span class="muted">${rows.length} luchador${rows.length === 1 ? '' : 'es'} · pulsa cualquier columna para ordenar</span></div>
        <div class="hof-filters" role="group" aria-label="Filtro del ranking">
          <button class="btn small ${filter === 'all' ? 'on' : 'ghost'}" data-hf="all" type="button">Todos</button>
          <button class="btn small ${filter === 'lib' ? 'on' : 'ghost'}" data-hf="lib" type="button">En biblioteca</button>
          <button class="btn small ${filter === 'champs' ? 'on' : 'ghost'}" data-hf="champs" type="button">🏆 Solo campeones</button>
          <span class="muted" style="font-size:.78rem">📜 Histórico = ya no está en la biblioteca; sus estadísticas se conservan.</span>
        </div>
        ${rows.length ? `<div class="lib-table-wrap" style="margin-top:10px"><table class="lib-table hof-table"><thead><tr>
          <th>#</th>${th('name', 'Nombre')}${th('elo', 'ELO')}${th('rec', 'Récord V-D-E')}${th('koPct', '% KO')}${th('maxForce', 'Golpe máx. (N / g)')}${th('maxStreak', 'Racha máx.')}${th('titles', 'Títulos')}
        </tr></thead><tbody>${rows.map((r, i) => `<tr class="${r.prot ? 'is-prot' : ''} ${r.hist ? 'is-hist' : ''}" data-hid="${esc(r.id)}">
          <td class="muted">${i + 1}</td>
          <td class="nm">${r.prot ? '<span class="prot-badge" title="Perfil protegido">🔒</span> ' : ''}<button class="fp-link" type="button" data-fighter-profile="${esc(r.name)}"><b>${esc(r.name)}</b></button>${beltKey && normN(r.name) === beltKey ? ' <span class="champ-pill" title="Campeón vigente">👑 Campeón</span>' : ''}${interimKey && normN(r.name) === interimKey ? ' <span class="int-pill" title="Campeón interino">🥈 Interino</span>' : ''}${mandKey && normN(r.name) === mandKey ? ' <span class="mand-pill" title="Número 1 del ranking ELO · Retador obligatorio">🎯 Retador obligatorio</span>' : ''}${r.hist ? ' <span class="hist-badge" title="Ya no está en la biblioteca">📜 Histórico</span>' : ''}${r.med ? ` <span class="med-badge" title="Baja médica en tiempo real hasta ${esc(r.med.untilStr)}">⛔ Baja ${r.med.daysLeft} d</span>` : ''}</td>
          <td><b>${r.elo}</b>${r.elo === topElo && topElo > 1000 ? ' <span class="p4p-pill">#1 P4P</span>' : ''}</td>
          <td><b>${r.w}</b>-${r.l}-${r.d} <span class="muted">(${r.fights})</span></td>
          <td>${r.koPct} % <span class="muted">(${r.koW} KO)</span></td>
          <td>${r.maxForce ? `<b>${fmt(r.maxForce)} N</b> · ${fmt(r.maxG, 1)} g` : '<span class="muted">—</span>'}</td>
          <td>${r.maxStreak ? `🔥 ${r.maxStreak}` : '0'}</td>
          <td>${r.titles ? `<span class="title-pill">🏆 ${r.titles}</span>` : '<span class="muted">0</span>'}</td>
        </tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin-top:10px">Todavía no hay luchadores en la biblioteca. Juega combates o importa participantes para llenar el ranking.</p>'}
      </div>
      <div class="panel">
        <h2>🏆 Historial de torneos y superpeleas de exhibición</h2>
        ${hist.length ? `<div class="hof-list">${hist.map((t) => `<div class="hof-card">
          <div class="hof-top">
            <div>${t.editionName ? `<span class="ed-pill">${esc(t.editionName)}</span> ` : ''}${t.interim ? '<span class="int-pill">🥈 Cinturón interino</span> ' : ''}${t.unification ? '<span class="champ-pill">👑 Unificación</span> ' : ''}<span class="title-pill">🥇 <button class="fp-link" type="button" data-fighter-profile="${esc(t.champion)}">${esc(t.champion)}</button></span> <span class="muted">🥈 ${esc(t.runnerUp || '—')}${t.thirdPlace ? ` · 🥉 ${esc(t.thirdPlace)}` : ''}</span></div>
            <div class="muted">${t.size} participantes · ${fmtDate(t.ts)}</div>
          </div>
          ${t.awards ? `<div class="hof-aw">
            ${t.awards.bestKO ? `<span>🏆 Mejor KO: <b>${esc(t.awards.bestKO.winner)}</b> (${esc(t.awards.bestKO.method)} R${t.awards.bestKO.round})</span>` : ''}
            ${t.awards.hardestHit ? `<span>💥 Golpe más fuerte: <b>${esc(t.awards.hardestHit.fighter)}</b> (${fmt(t.awards.hardestHit.force)} N · ${fmt(t.awards.hardestHit.aLin, 1)} g)</span>` : ''}
            ${t.awards.hardestFight ? `<span>🥊 Combate más duro: <b>${esc(t.awards.hardestFight.a)} vs ${esc(t.awards.hardestFight.b)}</b> (${fmt(t.awards.hardestFight.totalDmg, 1)})</span>` : ''}
            ${t.awards.ironChin ? `<span>🛡️ Mayor resistencia: <b>${esc(t.awards.ironChin.fighter)}</b> (${fmt(t.awards.ironChin.dmg, 1)})</span>` : ''}
          </div>` : ''}
          ${t.challenge ? `<div class="hof-chal ${t.challenge.defended ? 'def' : 'newc'}">
            ⭐ <b>Superpelea / exhibición especial (no vale título):</b> ${esc(t.champion)} vs 🔒 ${esc(t.challenge.challenger)} →
            <b>ganó ${esc(t.challenge.winner || (t.challenge.defended ? t.champion : t.challenge.challenger))}</b> · 🏆 campeón del torneo: <b>${esc(t.champion)}</b>
            (${esc(t.challenge.method)}, R${t.challenge.round})
          </div>` : ''}
        </div>`).join('')}</div>` : '<p class="muted">Cuando completes un torneo aparecerán aquí sus campeones, premios y superpeleas de exhibición.</p>'}
        <div class="controls" style="justify-content:flex-end;margin-top:12px"><button class="btn small ${clearArm ? 'danger' : 'ghost'}" id="hof-clear" type="button">${clearArm ? '⚠ Confirmar: vaciar todo el Salón de la Fama' : '🗑 Vaciar Salón de la Fama'}</button></div>
      </div>
      <div class="panel" id="hof-med-panel">
        <div class="car-head"><h2 style="margin:0">🏥 Bajas médicas activas (tiempo real)</h2><span class="muted">${(activeMed || []).length ? `${activeMed.length} en baja médica · cuentan por días reales de calendario` : 'Ningún luchador de baja médica'}</span></div>
        ${(activeMed || []).length ? `<div class="lib-table-wrap" style="margin-top:10px"><table class="lib-table med-table"><thead><tr><th>Luchador</th><th>Días restantes</th><th>Alta médica</th><th>Motivo</th></tr></thead><tbody>
          ${activeMed.map((m) => `<tr><td class="nm"><button class="fp-link" type="button" data-fighter-profile="${esc(m.name)}"><b>${esc(m.name)}</b></button></td><td><span class="lv3">⛔ ${m.daysLeft} ${m.daysLeft === 1 ? 'día' : 'días'}</span></td><td>hasta <b>${esc(m.untilStr)}</b></td><td class="muted">${esc(m.reason || 'Baja médica')}</td></tr>`).join('')}
        </tbody></table></div>
        <div class="controls" style="justify-content:flex-end;margin-top:10px"><button class="btn small ${medClearArm ? 'danger' : 'ghost'}" id="hof-med-clear" type="button">${medClearArm ? '⚠ Confirmar: limpiar todas las bajas médicas' : '🗑 Limpiar bajas médicas'}</button></div>`
        : '<p class="muted" style="margin:8px 0 0">Las bajas médicas se guardan de forma permanente y se descuentan día a día en tiempo real, incluso si borras los perfiles de la biblioteca.</p>'}
      </div>`;
  }

  return { matchStats, computeAwards, awardsHTML, renderHofHTML, snapshotFighter, emptyRecords, updateRecordsFromFight, updateRecordsFromState, recordsShowcaseHTML };
});

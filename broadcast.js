/* Power Slap Sim v4.9 — Cara a cara, Cinturón vigente, Historial H2H (revanchas), Crónica oficial y Póster PNG. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PBroadcast = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 0) => Number(n || 0).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });
  const normName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function fmtDateMadrid(ts) {
    if (!ts || !isFinite(ts)) return '—';
    try {
      return new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(ts));
    } catch (e) {
      return new Date(ts).toLocaleDateString('es-ES');
    }
  }
  function fmtDateTimeMadrid(ts) {
    if (!ts || !isFinite(ts)) return '—';
    try {
      return new Intl.DateTimeFormat('es-ES', {
        timeZone: 'Europe/Madrid', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short'
      }).format(new Date(ts));
    } catch (e) {
      return fmtDateMadrid(ts);
    }
  }

  /* ======================= 1. Historial Head-to-Head (Revanchas) ======================= */
  function h2hKey(nameA, nameB) {
    const a = normName(nameA), b = normName(nameB);
    if (!a || !b || a === b) return null;
    return a < b ? a + '|' + b : b + '|' + a;
  }

  function recordH2H(map, nameA, nameB, winnerIdx, method, ts) {
    if (!map || typeof map !== 'object') return null;
    const ka = normName(nameA), kb = normName(nameB);
    if (!ka || !kb || ka === kb) return null;
    const swapped = ka > kb;
    const aKey = swapped ? kb : ka, bKey = swapped ? ka : kb;
    const aName = swapped ? String(nameB).trim() : String(nameA).trim();
    const bName = swapped ? String(nameA).trim() : String(nameB).trim();
    const key = aKey + '|' + bKey;
    const e = map[key] || { aKey, aName, bKey, bName, aWins: 0, bWins: 0, draws: 0, aKos: 0, bKos: 0, total: 0, lastWinner: null, lastMethod: null, lastTs: 0 };
    e.aName = aName; e.bName = bName;
    const isKO = method === 'KO' || String(method || '').startsWith('TKO');
    if (winnerIdx === 0 || winnerIdx === 1) {
      const canonicalWinner = swapped ? (1 - winnerIdx) : winnerIdx;
      if (canonicalWinner === 0) { e.aWins++; if (isKO) e.aKos++; e.lastWinner = e.aName; }
      else { e.bWins++; if (isKO) e.bKos++; e.lastWinner = e.bName; }
    } else {
      e.draws++; e.lastWinner = 'Empate';
    }
    e.total = (e.aWins || 0) + (e.bWins || 0) + (e.draws || 0);
    e.lastMethod = method || '';
    e.lastTs = ts || Date.now();
    map[key] = e;
    return e;
  }

  function lookupH2H(map, nameA, nameB) {
    if (!map || typeof map !== 'object') return null;
    const ka = normName(nameA), kb = normName(nameB);
    if (!ka || !kb || ka === kb) return null;
    const key = ka < kb ? ka + '|' + kb : kb + '|' + ka;
    const e = map[key];
    if (!e || !e.total) return null;
    const isA = e.aKey === ka;
    return {
      myWins: isA ? e.aWins : e.bWins,
      oppWins: isA ? e.bWins : e.aWins,
      draws: e.draws || 0,
      myKos: isA ? e.aKos : e.bKos,
      oppKos: isA ? e.bKos : e.aKos,
      total: e.total,
      lastWinner: e.lastWinner,
      lastMethod: e.lastMethod,
      lastTs: e.lastTs,
      raw: e
    };
  }

  function backfillH2H(map, fights) {
    if (!map || typeof map !== 'object' || Object.keys(map).length > 0) return false;
    if (!Array.isArray(fights) || !fights.length) return false;
    const sorted = fights.slice().sort((x, y) => (+x.ts || 0) - (+y.ts || 0));
    let count = 0;
    sorted.forEach((f) => {
      if (!f || !Array.isArray(f.fighters) || f.fighters.length < 2 || !f.result) return;
      const na = f.fighters[0] && f.fighters[0].name, nb = f.fighters[1] && f.fighters[1].name;
      if (na && nb && recordH2H(map, na, nb, f.result.winner, f.result.method, f.ts)) count++;
    });
    return count > 0;
  }

  /* ======================= 2. Cinturón de campeón vigente ======================= */
  function updateBelt(belt, opts) {
    const wName = String(opts.winnerName || '').trim();
    const wKey = normName(wName);
    if (!wKey) return belt;
    const now = opts.ts || Date.now();
    const same = belt && belt.holderKey === wKey;
    const hist = Array.isArray(belt && belt.history) ? belt.history.slice(-29) : [];
    hist.push({
      holderName: wName,
      opponent: String(opts.loserName || '—').trim(),
      method: opts.method || '',
      reason: opts.reason || 'Torneo',
      defended: !!same,
      ts: now
    });
    return {
      holderName: wName,
      holderKey: wKey,
      isProtected: !!opts.isProtected,
      sex: opts.sex === 'F' ? 'F' : 'M',
      defenses: same ? (belt.defenses || 0) + 1 : 0,
      wonAt: now,
      wonMethod: opts.method || '',
      lastOpponent: String(opts.loserName || '—').trim(),
      history: hist
    };
  }

  function migrateBeltFromHof(hof, carList) {
    if (!Array.isArray(hof) || !hof.length) return null;
    const sorted = hof.slice().sort((a, b) => (+a.ts || 0) - (+b.ts || 0));
    const byName = new Map((carList || []).map((c) => [normName(c.data && c.data.name), c]));
    let belt = null;
    sorted.forEach((h) => {
      if (!h || !h.champion || h.champion === '—') return;
      const c = byName.get(normName(h.champion));
      belt = updateBelt(belt, {
        winnerName: h.champion,
        loserName: h.runnerUp || '—',
        isProtected: !!(c && c.protected),
        sex: c && c.data ? c.data.sex : 'M',
        method: h.awards && h.awards.bestKO ? h.awards.bestKO.method : 'Torneo',
        ts: h.ts || Date.now(),
        reason: `Torneo (${h.size || '?'} luchadores)`
      });
      // La superpelea de exhibición no modifica el cinturón
    });
    return belt;
  }

  function beltCardHTML(belt, note, extra) {
    const ex = extra || {};
    const interim = ex.interim && ex.interim.holderName ? ex.interim : null;
    const mand = ex.mandatory || null;
    const cSusp = +ex.champSuspDays || 0;
    const iSusp = +ex.interimSuspDays || 0;
    const topTwo = Array.isArray(ex.topTwo) ? ex.topTwo : [];
    const showActs = ex.actions !== false;
    if (!belt || !belt.holderName) {
      const mandLine = mand ? `<div class="belt-extra-row"><span class="mand-pill">🎯 Retador obligatorio (#1 ELO)</span> <b>${esc(mand.name)}</b> <span class="muted">(ELO ${Math.round(mand.elo || 1000)})</span></div>` : '';
      return `<div class="belt-card empty" id="belt-card"><div class="belt-ico">👑</div><div class="belt-body"><div class="belt-kicker">CINTURÓN VIGENTE</div><div class="belt-vacant">Título vacante · Corona a un campeón terminando un torneo</div>${mandLine}</div></div>`;
    }
    const fem = belt.sex === 'F';
    const defTxt = belt.defenses === 1 ? '1 defensa' : `${belt.defenses || 0} defensas`;
    const suspTag = cSusp > 60 ? `<span class="belt-susp-pill">⛔ Baja médica larga (${cSusp} d) · Interino habilitado</span>` : (cSusp > 0 ? `<span class="belt-susp-pill is-short">⛔ Baja médica (${cSusp} d)</span>` : '');
    const unifTag = belt.unifications > 0 ? `<span class="belt-def">👑 Unificado ×${belt.unifications}</span>` : '';
    const interimHtml = interim ? `<div class="belt-interim-box" id="interim-belt-box">
      <div class="belt-kicker">🥈 CINTURÓN INTERINO · ${interim.sex === 'F' ? 'CAMPEONA INTERINA' : 'CAMPEÓN INTERINO'}</div>
      <div class="belt-name" style="font-size:1.02rem">🥈 ${esc(interim.holderName)} <span class="belt-def">🛡 Defensas: <b>${interim.defenses || 0}</b></span>${iSusp > 0 ? ` <span class="belt-susp-pill is-short">⛔ Baja ${iSusp} d</span>` : ''}</div>
      <div class="belt-meta">Ganado: <b>${esc(interim.wonMethod || 'Interino')}</b> vs ${esc(interim.lastOpponent || '—')} · ${esc(fmtDateMadrid(interim.wonAt))}</div>
    </div>` : '';
    const mandHtml = mand ? `<div class="belt-extra-row" id="mandatory-row"><span class="mand-pill">🎯 Retador obligatorio (#1 ELO)</span> <button class="fp-link" type="button" data-fighter-profile="${esc(mand.name)}"><b>${esc(mand.name)}</b></button> <span class="muted">(ELO ${Math.round(mand.elo || 1000)}${mand.suspDays ? ` · ⛔ baja ${mand.suspDays} d` : ''})</span></div>` : '';
    let actHtml = '';
    if (showActs) {
      if (interim && belt.holderKey !== interim.holderKey) {
        if (cSusp === 0 && iSusp === 0) {
          actHtml = `<div class="belt-actions"><button class="btn primary small" id="btn-unify-fight" type="button">👑 Pelea de unificación: ${esc(belt.holderName)} vs 🥈 ${esc(interim.holderName)}</button></div>`;
        } else {
          const waitBits = [];
          if (cSusp > 0) waitBits.push(`${esc(belt.holderName)} (${cSusp} d)`);
          if (iSusp > 0) waitBits.push(`${esc(interim.holderName)} (${iSusp} d)`);
          actHtml = `<div class="belt-actions"><span class="muted" style="font-size:.8rem">⏳ Pelea de unificación disponible tras el alta médica de: ${waitBits.join(' · ')}</span></div>`;
        }
      } else if (!interim && cSusp > 60 && topTwo.length === 2) {
        actHtml = `<div class="belt-actions"><button class="btn primary small" id="btn-interim-fight" type="button">🥈 Disputar cinturón interino (${esc(topTwo[0].name)} vs ${esc(topTwo[1].name)})</button><span class="muted" style="font-size:.78rem">También puedes disputar el interino ganando el próximo torneo.</span></div>`;
      }
    }
    return `<div class="belt-card" id="belt-card">
      <div class="belt-ico">👑</div>
      <div class="belt-body">
        <div class="belt-kicker">👑 CINTURÓN VIGENTE · ${fem ? 'CAMPEONA ACTUAL' : 'CAMPEÓN ACTUAL'}</div>
        <div class="belt-name">${belt.isProtected ? '🔒 ' : ''}${esc(belt.holderName)} <span class="belt-def">🛡 Defensas: <b>${belt.defenses || 0}</b></span> ${unifTag} ${suspTag}</div>
        <div class="belt-meta">Última victoria: <b>${esc(belt.wonMethod || 'Campeón')}</b> vs ${esc(belt.lastOpponent || '—')} · ${esc(fmtDateMadrid(belt.wonAt))} · ${defTxt} consecutivas</div>
        ${note ? `<div class="belt-note">${esc(note)}</div>` : ''}
        ${interimHtml}
        ${mandHtml}
        ${actHtml}
      </div>
    </div>`;
  }

  /* ======================= 3. Cara a cara previo (Pre-Fight Face-Off) ======================= */
  function fighterStats(car) {
    if (!car) return { rec: '0-0-0', koPct: 0, streak: 0, fightsN: 0 };
    const w = car.w || 0, l = car.l || 0, d = car.d || 0;
    const koPct = w > 0 ? Math.round(((car.koW || 0) * 100) / w) : 0;
    return { rec: `${w}-${l}-${d}`, koPct, streak: car.streak || 0, fightsN: car.fightsN || (w + l + d) };
  }

  function faceoffHTML(opts) {
    const a = opts.a, b = opts.b;
    const sa = fighterStats(opts.carA), sb = fighterStats(opts.carB);
    const h2h = opts.h2h;
    const odds = opts.odds || { win: [50, 50], ko: [25, 25], odds: [2, 2] };
    const isBeltA = opts.beltHolderKey && opts.beltHolderKey === normName(a.name);
    const isBeltB = opts.beltHolderKey && opts.beltHolderKey === normName(b.name);
    const protA = !!(opts.carA && opts.carA.protected), protB = !!(opts.carB && opts.carB.protected);
    const divOf = (x) => (typeof window !== 'undefined' && window.PSim && window.PSim.weightDivision ? window.PSim.weightDivision(x.weight).label : '');
    const divA = divOf(a), divB = divOf(b);

    const rows = [
      { lbl: 'Altura', va: `${fmt(a.height)} cm`, vb: `${fmt(b.height)} cm`, na: +a.height, nb: +b.height },
      { lbl: 'Peso', va: `${fmt(a.weight, a.weight % 1 ? 1 : 0)} kg`, vb: `${fmt(b.weight, b.weight % 1 ? 1 : 0)} kg`, na: +a.weight, nb: +b.weight },
      { lbl: 'Cuello', va: `${fmt(a.neck, 1)} cm`, vb: `${fmt(b.neck, 1)} cm`, na: +a.neck, nb: +b.neck },
      { lbl: 'Brazo', va: `${fmt(a.reach, 1)} cm`, vb: `${fmt(b.reach, 1)} cm`, na: +a.reach, nb: +b.reach },
      { lbl: 'Mano', va: `${fmt(a.handLen, 1)} cm`, vb: `${fmt(b.handLen, 1)} cm`, na: +a.handLen, nb: +b.handLen },
      { lbl: 'Récord (V-D-E)', va: sa.rec, vb: sb.rec, na: (opts.carA ? opts.carA.w : 0) - (opts.carA ? opts.carA.l : 0), nb: (opts.carB ? opts.carB.w : 0) - (opts.carB ? opts.carB.l : 0) },
      { lbl: '% KO', va: `${sa.koPct} %`, vb: `${sb.koPct} %`, na: sa.koPct, nb: sb.koPct },
      { lbl: 'Racha actual', va: sa.streak > 0 ? `🔥 ${sa.streak}` : '0', vb: sb.streak > 0 ? `🔥 ${sb.streak}` : '0', na: sa.streak, nb: sb.streak },
      { lbl: 'ELO (P4P)', va: `${Math.round(opts.eloA || 1000)}`, vb: `${Math.round(opts.eloB || 1000)}`, na: +(opts.eloA || 1000), nb: +(opts.eloB || 1000) },
      { lbl: '🦷 Protector bucal', va: a.mouthguard === 'custom' ? 'A medida' : 'Estándar', vb: b.mouthguard === 'custom' ? 'A medida' : 'Estándar', na: a.mouthguard === 'custom' ? 2 : 1, nb: b.mouthguard === 'custom' ? 2 : 1 },
      { lbl: '🧠 Carga de carrera', va: `${(typeof window !== 'undefined' && window.PCareer && PCareer.concussionLoad && opts.carA) ? PCareer.concussionLoad(opts.carA) : 0} %`, vb: `${(typeof window !== 'undefined' && window.PCareer && PCareer.concussionLoad && opts.carB) ? PCareer.concussionLoad(opts.carB) : 0} %`, na: 0, nb: 0 },
      { lbl: '😨 Secuela de KO', va: `${(typeof window !== 'undefined' && window.PCareer && PCareer.koFear && opts.carA) ? PCareer.koFear(opts.carA) : 0} %`, vb: `${(typeof window !== 'undefined' && window.PCareer && PCareer.koFear && opts.carB) ? PCareer.koFear(opts.carB) : 0} %`, na: 0, nb: 0 },
      (() => { const wa = opts.carA && typeof window !== 'undefined' && window.PCareer && PCareer.weakSideStatus ? PCareer.weakSideStatus(opts.carA) : null; const wb = opts.carB && typeof window !== 'undefined' && window.PCareer && PCareer.weakSideStatus ? PCareer.weakSideStatus(opts.carB) : null; return { lbl: '🎯 Lado débil', va: wa ? `${wa.short} (${wa.daysLeft} d)` : 'Ninguno', vb: wb ? `${wb.short} (${wb.daysLeft} d)` : 'Ninguno', na: wa ? -wa.sev : 0, nb: wb ? -wb.sev : 0 }; })()
    ];

    const h2hBanner = h2h && h2h.total >= 1
      ? `<div class="fo-h2h"><b>🔥 REVANCHA · Historial previo (${h2h.total} ${h2h.total === 1 ? 'combate' : 'combates'}):</b> ${esc(a.name)} <b>${h2h.myWins}</b> – <b>${h2h.oppWins}</b> ${esc(b.name)}${h2h.draws ? ` (${h2h.draws} emp.)` : ''} · KOs: ${h2h.myKos}-${h2h.oppKos} · Último: <b>${esc(h2h.lastWinner)}</b> (${esc(h2h.lastMethod || '—')})</div>`
      : '';

    const autoHint = opts.autoSec > 0 ? `<span class="fo-auto" id="fo-auto">📺 Comenzando en <b id="fo-sec">${Math.ceil(opts.autoSec)}</b> s…</span>` : '';

    return `<div class="fo-card">
      <div class="fo-head">
        <div class="fo-badges">
          <span class="fo-kicker">${esc(opts.label || 'CARA A CARA')} · ${opts.rounds === 5 ? '5 RONDAS' : '3 RONDAS'}</span>
          ${h2h && h2h.total >= 1 ? '<span class="rev-pill">🔥 REVANCHA</span>' : ''}
          ${opts.isUnification ? '<span class="belt-pill">👑 UNIFICACIÓN DE TÍTULOS</span>' : opts.isInterim ? '<span class="belt-pill">🥈 CINTURÓN INTERINO EN JUEGO</span>' : ((isBeltA || isBeltB || opts.isTitle) ? '<span class="belt-pill">👑 CINTURÓN EN JUEGO</span>' : '')}
        </div>
        <button class="btn small ghost" id="fo-close" type="button" title="Cerrar (Esc)">✕</button>
      </div>
      <div class="fo-grid">
        <div class="fo-side a">
          <div class="fo-face">${opts.faceSvgA || ''}</div>
          <div class="fo-corner">🔴 ESQUINA ROJA</div>
          <div class="fo-nm">${isBeltA ? '👑 ' : ''}${protA ? '🔒 ' : ''}${esc(a.name)}</div>
          <div class="fo-sub">${a.sex} · ${a.age} años · 🏷 ${esc(divA)} · Récord ${sa.rec}</div>
          <div class="fo-odds">Victoria <b>${odds.win[0]} %</b> · KO <b>${odds.ko[0]} %</b> · cuota ${fmt(odds.odds[0], 2)}</div>
        </div>
        <div class="fo-tape">
          <div class="fo-vs">VS</div>
          <table class="fo-table"><tbody>
            ${rows.map((r) => {
              const advA = r.na > r.nb ? 'adv-a' : '', advB = r.nb > r.na ? 'adv-b' : '';
              return `<tr><td class="va ${advA}">${r.va}</td><td class="vl">${r.lbl}</td><td class="vb ${advB}">${r.vb}</td></tr>`;
            }).join('')}
          </tbody></table>
        </div>
        <div class="fo-side b">
          <div class="fo-face">${opts.faceSvgB || ''}</div>
          <div class="fo-corner">🔵 ESQUINA AZUL</div>
          <div class="fo-nm">${isBeltB ? '👑 ' : ''}${protB ? '🔒 ' : ''}${esc(b.name)}</div>
          <div class="fo-sub">${b.sex} · ${b.age} años · 🏷 ${esc(divB)} · Récord ${sb.rec}</div>
          <div class="fo-odds">Victoria <b>${odds.win[1]} %</b> · KO <b>${odds.ko[1]} %</b> · cuota ${fmt(odds.odds[1], 2)}</div>
        </div>
      </div>
      <div class="fo-odds-bar"><div class="odds-track"><i class="oa" style="width:${odds.win[0]}%"></i><i class="ob" style="width:${odds.win[1]}%"></i></div></div>
      ${h2hBanner}
      <div class="fo-foot">
        ${autoHint}
        ${opts.isBroadcast ? '<button class="btn danger" id="fo-bc-stop" type="button">⏹ Detener retransmisión</button>' : '<button class="btn ghost" id="fo-cancel" type="button">Cancelar</button><button class="btn" id="fo-lab100" type="button">📊 Simular 100 combates</button>'}
        <button class="btn primary big" id="fo-go" type="button">🔔 ¡Al ring!</button>
      </div>
    </div>`;
  }

  /* ======================= 4. Crónica oficial del torneo y Póster PNG ======================= */
  function chronicleData(T) {
    if (!T || T.champion == null || (!Array.isArray(T.rounds) && !Array.isArray(T.winners))) return null;
    const ent = (k) => (k != null && k !== 'BYE' && T.entrants[k] ? T.entrants[k] : null);
    const champ = ent(T.champion);
    const isDbl = T.format === 'double';
    const fm = isDbl ? (T.gfReset && T.gfReset.active && T.gfReset.done ? T.gfReset : T.gf) : (T.rounds[T.rounds.length - 1] && T.rounds[T.rounds.length - 1][0]);
    const rIdx = isDbl && T.runnerUp != null ? T.runnerUp : (fm ? (fm.a === T.champion ? fm.b : fm.a) : null);
    const runner = ent(rIdx);
    const thirdEnt = T.thirdPlace != null ? ent(T.thirdPlace) : (T.thirdMatch && T.thirdMatch.winner != null ? ent(T.thirdMatch.winner) : null);
    let fastestKO = null, hardestSlap = null, toughestWar = null, longestSusp = null, played = 0;
    const matches = (typeof window !== 'undefined' && window.PTourney)
      ? (isDbl ? window.PTourney.allMatches(T).filter((m) => m.done && !m.bye) : (T.rounds || []).reduce((a, rd) => a.concat(rd), []).concat(T.thirdMatch ? [T.thirdMatch] : []).filter((m) => m && !m.bye && m.winner != null))
      : (T.rounds || []).reduce((a, rd) => a.concat(rd), []).filter((m) => m && !m.bye && m.winner != null);

    matches.forEach((m) => {
        played++;
        const st = m.stats; if (!st) return;
        const ids = [m.a, m.b];
        const aName = ent(m.a) ? ent(m.a).name : '—';
        const bName = ent(m.b) ? ent(m.b).name : '—';
        const wName = ent(m.winner) ? ent(m.winner).name : '—';
        const lName = ent(m.winner === m.a ? m.b : m.a) ? ent(m.winner === m.a ? m.b : m.a).name : '—';

        if (st.method === 'KO' || String(st.method || '').startsWith('TKO')) {
          const score = (st.method === 'KO' ? 100000 : 50000) - (st.slaps || 99) * 1000 + (st.bestSlap ? st.bestSlap.force / 10 : 0);
          if (!fastestKO || score > fastestKO.score) {
            fastestKO = { score, winner: wName, loser: lName, method: st.method, round: st.round || 1, slaps: st.slaps || 1 };
          }
        }
        if (st.bestSlap) {
          const bs = st.bestSlap;
          if (!hardestSlap || bs.force > hardestSlap.force) {
            hardestSlap = { fighter: ent(ids[bs.by]) ? ent(ids[bs.by]).name : '—', opp: ent(ids[1 - bs.by]) ? ent(ids[1 - bs.by]).name : '—', force: bs.force, aLin: bs.aLin, round: bs.round || 1 };
          }
        }
        if (!toughestWar || (st.totalDmg || 0) > toughestWar.totalDmg) {
          toughestWar = { a: aName, b: bName, winner: wName, totalDmg: st.totalDmg || 0, slaps: st.slaps || 0, method: st.method || '—' };
        }
        if (st.maxSusp && st.maxSusp.days > 0) {
          if (!longestSusp || st.maxSusp.days > longestSusp.days) {
            const who = ent(ids[st.maxSusp.by]) ? ent(ids[st.maxSusp.by]).name : '—';
            const opp = ent(ids[1 - st.maxSusp.by]) ? ent(ids[1 - st.maxSusp.by]).name : '—';
            longestSusp = { fighter: who, opp, days: st.maxSusp.days, method: st.method || '—' };
          }
        }
    });

    return {
      size: T.size,
      format: T.format || 'single',
      bracketReset: !!(isDbl && T.gfReset && T.gfReset.active && T.gfReset.done),
      editionName: T.editionName || '',
      played,
      champName: champ ? champ.name : '—',
      champSex: champ && champ.data ? champ.data.sex : 'M',
      runnerName: runner ? runner.name : '—',
      thirdName: thirdEnt ? thirdEnt.name : null,
      thirdMethod: T.thirdMatch && T.thirdMatch.method ? T.thirdMatch.method : null,
      finalMethod: fm ? (fm.method || 'Decisión') : '—',
      finalRound: fm && fm.stats ? (fm.stats.round || 1) : (fm && fm.rounds ? fm.rounds : 1),
      fastestKO,
      hardestSlap,
      toughestWar,
      longestSusp,
      challenge: T.challenge || null,
      ts: Date.now()
    };
  }

  function chronicleHTML(T, d) {
    if (!d) return '';
    const fem = d.champSex === 'F';
    const edTxt = d.editionName ? `«<b>${esc(d.editionName)}</b>» (` : 'del torneo (';
    const parts = [
      `<b>${esc(d.champName)}</b> se proclamó ${fem ? 'campeona' : 'campeón'} ${edTxt}<b>${d.size} luchadores</b>, ${d.played} combates) tras imponerse en la final a <b>${esc(d.runnerName)}</b> por <b>${esc(d.finalMethod)}</b> en el asalto ${d.finalRound}.`
    ];
    if (d.bracketReset) {
      parts.push(`¡Hubo <b>Final de desempate (Bracket Reset)</b> tras la remontada desde la repesca!`);
    }
    if (d.thirdName) {
      parts.push(`El podio lo completó <b>${esc(d.thirdName)}</b> (🥉 3.º puesto${d.thirdMethod ? ', ' + esc(d.thirdMethod) : ''}).`);
    }
    if (d.fastestKO) {
      parts.push(`El final más fulminante llevó la firma de <b>${esc(d.fastestKO.winner)}</b> sobre ${esc(d.fastestKO.loser)} (${esc(d.fastestKO.method)} en R${d.fastestKO.round}, solo ${d.fastestKO.slaps} ${d.fastestKO.slaps === 1 ? 'cachetada' : 'cachetadas'}).`);
    }
    if (d.hardestSlap) {
      parts.push(`El impacto más demoledor lo conectó <b>${esc(d.hardestSlap.fighter)}</b> con <b>${fmt(d.hardestSlap.force)} N</b> (${fmt(d.hardestSlap.aLin, 1)} g) ante ${esc(d.hardestSlap.opp)}.`);
    }
    if (d.toughestWar) {
      parts.push(`La batalla más desgastante enfrentó a <b>${esc(d.toughestWar.a)}</b> y <b>${esc(d.toughestWar.b)}</b>, con ${fmt(d.toughestWar.totalDmg, 1)} % de daño combinado en ${d.toughestWar.slaps} golpes (victoria de ${esc(d.toughestWar.winner)}).`);
    }
    if (d.longestSusp) {
      parts.push(`En el parte médico, la baja más larga del certamen recayó sobre <b>${esc(d.longestSusp.fighter)}</b> con <b>${d.longestSusp.days} ${d.longestSusp.days === 1 ? 'día' : 'días'}</b> de suspensión tras medirse a ${esc(d.longestSusp.opp)}.`);
    }
    if (d.challenge) {
      parts.push(`En la superpelea de exhibición (no vale título), <b>${esc(d.challenge.winner)}</b> venció por <b>${esc(d.challenge.method)}</b> en R${d.challenge.round}. El campeón del torneo no cambia.`);
    }

    const podiumHtml = `<div class="podium-strip" id="t-podium">
      <div class="pod p1"><span>🥇 Campeón${fem ? 'a' : ''}</span><b>${esc(d.champName)}</b></div>
      <div class="pod p2"><span>🥈 Subcampeón</span><b>${esc(d.runnerName)}</b></div>
      ${d.thirdName ? `<div class="pod p3"><span>🥉 3.º puesto</span><b>${esc(d.thirdName)}</b></div>` : ''}
    </div>`;
    return `<div class="panel chron-card" id="t-chronicle">
      <div class="car-head">
        <h2 style="margin:0">📰 Crónica oficial${d.editionName ? ' · ' + esc(d.editionName) : ' del torneo'}</h2>
        <button class="btn primary" id="t-poster-btn" type="button">🖼 Descargar póster PNG</button>
      </div>
      ${podiumHtml}
      <p class="chron-prose">${parts.join(' ')}</p>
      <div class="chron-stats">
        <div class="chron-chip"><span>⚡ KO más rápido</span><b>${d.fastestKO ? `${esc(d.fastestKO.winner)} · R${d.fastestKO.round} (${d.fastestKO.slaps} golpes)` : 'Sin KO'}</b></div>
        <div class="chron-chip"><span>💥 Golpe más fuerte</span><b>${d.hardestSlap ? `${esc(d.hardestSlap.fighter)} · ${fmt(d.hardestSlap.force)} N (${fmt(d.hardestSlap.aLin, 1)} g)` : '—'}</b></div>
        <div class="chron-chip"><span>🔥 Guerra más dura</span><b>${d.toughestWar ? `${esc(d.toughestWar.a)} vs ${esc(d.toughestWar.b)} · ${fmt(d.toughestWar.totalDmg, 1)} %` : '—'}</b></div>
        <div class="chron-chip"><span>🏥 Baja médica más larga</span><b>${d.longestSusp ? `${esc(d.longestSusp.fighter)} · ${d.longestSusp.days} días` : 'Sin bajas'}</b></div>
      </div>
    </div>`;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function fitText(ctx, text, maxW, startSize, minSize, weight) {
    let sz = startSize;
    while (sz > minSize) {
      ctx.font = `${weight || 900} ${sz}px system-ui, -apple-system, Segoe UI, sans-serif`;
      if (ctx.measureText(text).width <= maxW) break;
      sz -= 2;
    }
    return sz;
  }

  async function buildTourneyPoster(T, data, belt, eventTitle) {
    const d = data || chronicleData(T);
    const W = 1200, H = 675;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');

    // Fondo PPV oscuro con focos neón carmesí y dorado
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#090b12'); bg.addColorStop(0.5, '#131624'); bg.addColorStop(1, '#090b12');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    const g1 = ctx.createRadialGradient(220, 120, 10, 220, 120, 460);
    g1.addColorStop(0, 'rgba(230,57,70,0.35)'); g1.addColorStop(1, 'rgba(230,57,70,0)');
    ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H);

    const g2 = ctx.createRadialGradient(980, 150, 10, 980, 150, 460);
    g2.addColorStop(0, 'rgba(255,216,107,0.26)'); g2.addColorStop(1, 'rgba(255,216,107,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);

    // Marco exterior sutil
    ctx.strokeStyle = 'rgba(255,216,107,0.35)'; ctx.lineWidth = 2;
    roundRect(ctx, 20, 20, W - 40, H - 40, 18); ctx.stroke();

    // Cabecera PPV
    ctx.fillStyle = '#ff6b7a'; ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText('✋ POWER SLAP SIM · PPV OFICIAL', 54, 68);
    ctx.fillStyle = '#9aa6bf'; ctx.font = '600 16px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(fmtDateTimeMadrid(d.ts), W - 54, 68);
    ctx.textAlign = 'left';

    // Línea divisoria luminosa
    const hl = ctx.createLinearGradient(54, 0, W - 54, 0);
    hl.addColorStop(0, 'rgba(230,57,70,0.85)'); hl.addColorStop(0.5, 'rgba(255,216,107,0.9)'); hl.addColorStop(1, 'rgba(58,134,255,0.85)');
    ctx.fillStyle = hl; ctx.fillRect(54, 84, W - 108, 3);

    // Título del evento (prioriza nombre de edición)
    const title = (d.editionName || eventTitle || `TORNEO OFICIAL · ${d.size} LUCHADORES`).toUpperCase();
    ctx.fillStyle = '#e7edf7';
    fitText(ctx, title, W - 108, 30, 18, 900);
    ctx.fillText(title, 54, 132);

    // Bloque central del Campeón
    roundRect(ctx, 54, 158, W - 108, 224, 18);
    const cg = ctx.createLinearGradient(54, 158, W - 54, 382);
    cg.addColorStop(0, 'rgba(255,216,107,0.16)'); cg.addColorStop(0.5, 'rgba(230,57,70,0.14)'); cg.addColorStop(1, 'rgba(255,216,107,0.12)');
    ctx.fillStyle = cg; ctx.fill();
    ctx.strokeStyle = 'rgba(255,216,107,0.55)'; ctx.lineWidth = 2; ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd86b'; ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText(d.champSex === 'F' ? '👑 CAMPEONA DEL TORNEO' : '👑 CAMPEÓN DEL TORNEO', W / 2, 206);

    const cName = d.champName;
    ctx.fillStyle = '#ffffff';
    fitText(ctx, cName, W - 180, 62, 30, 900);
    ctx.fillText(cName, W / 2, 278);

    ctx.fillStyle = '#cbd5e1'; ctx.font = '700 21px system-ui, sans-serif';
    const podLine = d.thirdName
      ? `🥇 ${d.champName}   ·   🥈 ${d.runnerName} (${d.finalMethod}, R${d.finalRound})   ·   🥉 ${d.thirdName}`
      : `Final: venció a ${d.runnerName} por ${d.finalMethod} (Asalto ${d.finalRound})`;
    fitText(ctx, podLine, W - 150, 21, 14, 700);
    ctx.fillText(podLine, W / 2, 322);

    const subBits = [];
    if (T && T.interimTourney) subBits.push('🥈 Cinturón interino');
    else if (belt && belt.holderKey === normName(cName)) subBits.push(`🛡 Cinturón vigente · ${belt.defenses || 0} ${belt.defenses === 1 ? 'defensa' : 'defensas'}${belt.unifications ? ' · 👑 Unificado' : ''}`);
    if (d.challenge) subBits.push(`⭐ Superpelea / exhibición (no vale título): ganó ${d.challenge.winner} (${d.challenge.method}, R${d.challenge.round})`);
    if (subBits.length) {
      ctx.fillStyle = '#ffd86b'; ctx.font = '700 17px system-ui, sans-serif';
      ctx.fillText(subBits.join('  ·  '), W / 2, 358);
    }

    // 4 tarjetas de estadísticas clave
    const cards = [
      { k: '⚡ KO MÁS RÁPIDO', v: d.fastestKO ? d.fastestKO.winner : 'Sin KO', s: d.fastestKO ? `${d.fastestKO.method} · R${d.fastestKO.round} (${d.fastestKO.slaps} golpes)` : 'Todos por decisión' },
      { k: '💥 GOLPE MÁS FUERTE', v: d.hardestSlap ? d.hardestSlap.fighter : '—', s: d.hardestSlap ? `${fmt(d.hardestSlap.force)} N · ${fmt(d.hardestSlap.aLin, 1)} g` : '—' },
      { k: '🔥 COMBATE MÁS DURO', v: d.toughestWar ? `${d.toughestWar.a} vs ${d.toughestWar.b}` : '—', s: d.toughestWar ? `${fmt(d.toughestWar.totalDmg, 1)} % daño · ${d.toughestWar.slaps} golpes` : '—' },
      { k: '🏥 BAJA MÉDICA MÁX.', v: d.longestSusp ? d.longestSusp.fighter : 'Sin bajas', s: d.longestSusp ? `${d.longestSusp.days} días de suspensión` : 'Todos aptos' }
    ];
    const cw = 260, ch = 155, gap = 17, startX = 54, startY = 412;
    ctx.textAlign = 'left';
    cards.forEach((c, i) => {
      const x = startX + i * (cw + gap);
      roundRect(ctx, x, startY, cw, ch, 14);
      ctx.fillStyle = 'rgba(20,25,38,0.9)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#9aa6bf'; ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillText(c.k, x + 16, startY + 32);
      ctx.fillStyle = '#ffffff';
      fitText(ctx, c.v, cw - 32, 21, 13, 800);
      ctx.fillText(c.v, x + 16, startY + 78);
      ctx.fillStyle = '#ffd86b';
      fitText(ctx, c.s, cw - 32, 15, 11, 600);
      ctx.fillText(c.s, x + 16, startY + 118);
    });

    // Pie de página
    ctx.fillStyle = '#7e8ba4'; ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('POWER SLAP SIM v5.4 · Simulación deportiva ficticia', 54, H - 42);
    ctx.textAlign = 'right';
    ctx.fillText('viksua71-albus.github.io/power-slap-sim', W - 54, H - 42);

    return new Promise((resolve) => {
      if (cv.toBlob) cv.toBlob((blob) => resolve({ blob, dataUrl: cv.toDataURL('image/png') }), 'image/png');
      else resolve({ blob: null, dataUrl: cv.toDataURL('image/png') });
    });
  }

  /* ======================= 5. Laboratorio «100 combates» (v5.4) ======================= */
  function runLab100(SIM, aRaw, bRaw, opts) {
    opts = opts || {};
    const N = opts.n || 100, rounds = opts.rounds === 5 ? 5 : 3;
    const a = SIM.normalize(aRaw), b = SIM.normalize(bRaw);
    const baseSeed = opts.seed != null ? (+opts.seed || 1000) : ((Date.now() & 0xfffff) + 137);
    const wins = [0, 0], kos = [0, 0], tkos = [0, 0], dqs = [0, 0], decs = [0, 0];
    const sumF = [0, 0], cntF = [0, 0], maxF = [0, 0], maxG = [0, 0], sumSusp = [0, 0];
    let draws = 0, sumRound = 0;

    for (let i = 0; i < N; i++) {
      const s = SIM.simulateFight(a, b, { rounds, seed: baseSeed + i * 7919, mustWin: false });
      const ev = s.events[s.events.length - 1], r = ev.result;
      sumRound += (r.round || rounds);
      if (r.winner === 0 || r.winner === 1) {
        const w = r.winner; wins[w]++;
        if (r.method === 'KO') kos[w]++;
        else if (String(r.method || '').startsWith('TKO')) tkos[w]++;
        else if (r.method === 'DQ') dqs[w]++;
        else decs[w]++;
      } else draws++;
      s.events.forEach((e) => {
        if (e.type !== 'slap') return;
        const si = e.striker, f = e.report.force || 0, g = e.report.aLin || 0;
        sumF[si] += f; cntF[si]++;
        if (f > maxF[si]) maxF[si] = f;
        if (g > maxG[si]) maxG[si] = g;
      });
      ev.summary.forEach((sm, k) => { sumSusp[k] += (sm.suspensionDays || 0); });
    }
    return {
      n: N, rounds, aName: a.name, bName: b.name,
      wins, draws,
      winPct: [Math.round((wins[0] * 1000) / N) / 10, Math.round((wins[1] * 1000) / N) / 10],
      kos, tkos, dqs, decs,
      koPct: [Math.round(((kos[0] + tkos[0]) * 1000) / N) / 10, Math.round(((kos[1] + tkos[1]) * 1000) / N) / 10],
      avgRound: Math.round((sumRound * 10) / N) / 10,
      avgForce: [cntF[0] ? Math.round(sumF[0] / cntF[0]) : 0, cntF[1] ? Math.round(sumF[1] / cntF[1]) : 0],
      maxForce: [Math.round(maxF[0]), Math.round(maxF[1])],
      maxG: [Math.round(maxG[0] * 10) / 10, Math.round(maxG[1] * 10) / 10],
      avgSusp: [Math.round((sumSusp[0] * 10) / N) / 10, Math.round((sumSusp[1] * 10) / N) / 10]
    };
  }

  function lab100HTML(res) {
    return `<div class="lab-card">
      <div class="fo-head">
        <div class="fo-badges"><span class="fo-kicker">📊 LABORATORIO «${res.n} COMBATES» · ${res.rounds} RONDAS</span><span class="muted" style="font-size:.8rem">Simulación pura · no altera tu carrera, ELO ni récords</span></div>
        <button class="btn small ghost" id="lab-close" type="button" title="Cerrar (Esc)">✖</button>
      </div>
      <div class="lab-hero">
        <div class="lab-side a"><div class="lab-nm">🔴 ${esc(res.aName)}</div><div class="lab-big">${fmt(res.winPct[0], 1)} %</div><div class="muted">${res.wins[0]} victorias · KO/TKO ${fmt(res.koPct[0], 1)} %</div></div>
        <div class="lab-mid"><div class="lab-r">${fmt(res.avgRound, 1)}</div><div class="muted">Asalto medio</div>${res.draws ? `<div class="muted">${res.draws} empates</div>` : ''}</div>
        <div class="lab-side b"><div class="lab-nm">${esc(res.bName)} 🔵</div><div class="lab-big">${fmt(res.winPct[1], 1)} %</div><div class="muted">${res.wins[1]} victorias · KO/TKO ${fmt(res.koPct[1], 1)} %</div></div>
      </div>
      <div class="odds-track" style="height:12px;margin:12px 0 16px"><i class="oa" style="width:${res.winPct[0]}%"></i><i class="ob" style="width:${res.winPct[1]}%"></i></div>
      <table class="fo-table lab-tbl"><tbody>
        <tr><td class="va">${res.kos[0]}</td><td class="vl">KO</td><td class="vb">${res.kos[1]}</td></tr>
        <tr><td class="va">${res.tkos[0]}</td><td class="vl">TKO / TKO médico</td><td class="vb">${res.tkos[1]}</td></tr>
        <tr><td class="va">${res.dqs[0]}</td><td class="vl">DQ (faltas)</td><td class="vb">${res.dqs[1]}</td></tr>
        <tr><td class="va">${res.decs[0]}</td><td class="vl">Decisión</td><td class="vb">${res.decs[1]}</td></tr>
        <tr><td class="va">${fmt(res.avgForce[0])} N</td><td class="vl">Fuerza media</td><td class="vb">${fmt(res.avgForce[1])} N</td></tr>
        <tr><td class="va">${fmt(res.maxForce[0])} N (${fmt(res.maxG[0], 1)} g)</td><td class="vl">Pico máximo</td><td class="vb">${fmt(res.maxForce[1])} N (${fmt(res.maxG[1], 1)} g)</td></tr>
        <tr><td class="va">${fmt(res.avgSusp[0], 1)} días</td><td class="vl">Baja médica media</td><td class="vb">${fmt(res.avgSusp[1], 1)} días</td></tr>
      </tbody></table>
    </div>`;
  }


  // ---------- v5.4: Tarjeta PPV descargable en PNG (1200×675) de cualquier combate ----------
  function svgToImg(svgStr) {
    return new Promise((resolve) => {
      if (!svgStr) { resolve(null); return; }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
    });
  }

  async function generateFightCardDataURL(fd) {
    if (!fd || !fd.fighters || fd.fighters.length < 2) return null;
    const W = 1200, H = 675;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const A = fd.fighters[0], B = fd.fighters[1];
    const sA = (fd.summary && fd.summary[0]) || {}, sB = (fd.summary && fd.summary[1]) || {};
    const r = fd.result || {};
    const w = r.winner;

    // Fondo PPV oscuro con focos rojo/azul y halo dorado
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#090c14'); bg.addColorStop(0.5, '#121828'); bg.addColorStop(1, '#090c14');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const rL = ctx.createRadialGradient(180, 260, 20, 180, 260, 420);
    rL.addColorStop(0, 'rgba(230,57,70,0.34)'); rL.addColorStop(1, 'rgba(230,57,70,0)');
    ctx.fillStyle = rL; ctx.fillRect(0, 0, W, H);
    const rR = ctx.createRadialGradient(W - 180, 260, 20, W - 180, 260, 420);
    rR.addColorStop(0, 'rgba(58,134,255,0.34)'); rR.addColorStop(1, 'rgba(58,134,255,0)');
    ctx.fillStyle = rR; ctx.fillRect(0, 0, W, H);
    const rC = ctx.createRadialGradient(W / 2, 220, 10, W / 2, 220, 320);
    rC.addColorStop(0, 'rgba(255,216,107,0.22)'); rC.addColorStop(1, 'rgba(255,216,107,0)');
    ctx.fillStyle = rC; ctx.fillRect(0, 0, W, H);

    // Marco exterior dorado
    roundRect(ctx, 20, 20, W - 40, H - 40, 20);
    ctx.strokeStyle = 'rgba(255,216,107,0.45)'; ctx.lineWidth = 2; ctx.stroke();

    // Cabecera PPV
    ctx.fillStyle = '#ff6b7a'; ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillText('✋ POWER SLAP SIM · TARJETA PPV OFICIAL', 50, 62);
    ctx.fillStyle = '#9aa6bf'; ctx.font = '600 15px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(fmtDateTimeMadrid(fd.ts || Date.now()), W - 50, 62);
    ctx.textAlign = 'left';

    const hl = ctx.createLinearGradient(50, 0, W - 50, 0);
    hl.addColorStop(0, 'rgba(230,57,70,0.9)'); hl.addColorStop(0.5, 'rgba(255,216,107,0.95)'); hl.addColorStop(1, 'rgba(58,134,255,0.9)');
    ctx.fillStyle = hl; ctx.fillRect(50, 76, W - 100, 3);

    // Título y categoría de peso
    const SIM = typeof window !== 'undefined' ? window.PSim : null;
    const FACES = typeof window !== 'undefined' ? window.PFaces : null;
    const divA = SIM && SIM.weightDivision ? SIM.weightDivision(A.weight).label : '';
    const divB = SIM && SIM.weightDivision ? SIM.weightDivision(B.weight).label : '';
    const divTxt = divA && divB ? (divA === divB ? `🏷 Categoría ${divA}` : `🏷 ${divA} vs ${divB}`) : '';
    const title = (fd.title || 'COMBATE OFICIAL POWER SLAP').toUpperCase();
    ctx.fillStyle = '#ffffff';
    fitText(ctx, title, W - 360, 26, 16, 900);
    ctx.fillText(title, 50, 114);
    if (divTxt) {
      ctx.textAlign = 'right'; ctx.fillStyle = '#b7d4ff'; ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText(divTxt, W - 50, 114);
      ctx.textAlign = 'left';
    }

    // Rasterizar ambos rostros post-combate
    let imgA = null, imgB = null;
    if (FACES && sA.face && sA.face.after) imgA = await svgToImg(FACES.faceSVG(sA.face.after, { size: 170, bg: '#111624' }));
    if (FACES && sB.face && sB.face.after) imgB = await svgToImg(FACES.faceSVG(sB.face.after, { size: 170, bg: '#111624' }));

    const drawFighterBox = (x, f, sum, img, idx, accent) => {
      const isWin = w === idx;
      roundRect(ctx, x, 138, 430, 326, 16);
      ctx.fillStyle = isWin ? 'rgba(255,216,107,0.11)' : 'rgba(255,255,255,0.035)';
      ctx.fill();
      ctx.strokeStyle = isWin ? 'rgba(255,216,107,0.85)' : accent;
      ctx.lineWidth = isWin ? 3 : 1.5; ctx.stroke();

      // Retrato facial
      const fx = x + 22, fy = 160;
      roundRect(ctx, fx, fy, 152, 152, 14);
      ctx.fillStyle = '#111624'; ctx.fill();
      if (img) {
        ctx.save(); roundRect(ctx, fx, fy, 152, 152, 14); ctx.clip();
        ctx.drawImage(img, fx, fy, 152, 152);
        ctx.restore();
      }
      ctx.strokeStyle = accent; ctx.lineWidth = 2; roundRect(ctx, fx, fy, 152, 152, 14); ctx.stroke();

      // Datos del luchador
      const tx = fx + 170;
      ctx.fillStyle = isWin ? '#ffd86b' : '#9aa6bf';
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillText(isWin ? '👑 GANADOR' + (f.sex === 'F' ? 'A' : '') : (idx === 0 ? '🔴 ESQUINA ROJA' : '🔵 ESQUINA AZUL'), tx, 182);

      ctx.fillStyle = '#ffffff';
      fitText(ctx, f.name, 224, 28, 17, 900);
      ctx.fillText(f.name, tx, 218);

      ctx.fillStyle = '#b9c6df'; ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillText(`${Math.round(f.height)} cm · ${Math.round(f.weight)} kg`, tx, 244);

      const mf = Math.round(sum.maxForce || 0), mg = (sum.maxG || 0).toFixed(1).replace('.', ',');
      ctx.fillStyle = '#ffd86b'; ctx.font = '800 16px system-ui, sans-serif';
      ctx.fillText(`💥 ${mf} N · ${mg} g`, tx, 278);

      ctx.fillStyle = '#e7edf7'; ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillText(`Daño final: ${Math.round(sum.damage || 0)} %`, tx, 304);

      // Barra inferior de estado médico
      roundRect(ctx, x + 22, 336, 386, 106, 10);
      ctx.fillStyle = 'rgba(11,14,22,0.72)'; ctx.fill();
      ctx.fillStyle = '#9aa6bf'; ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillText('PARTE MÉDICO', x + 36, 358);
      ctx.fillStyle = '#e7edf7'; ctx.font = '600 14px system-ui, sans-serif';
      const susp = sum.suspensionDays ? `⛔ Baja recomendada: ${sum.suspensionDays} días` : '✅ Sin baja médica';
      ctx.fillText(susp, x + 36, 384);
      const conc = sum.inj && sum.inj.concEvents ? `Conmociones: ${sum.inj.concEvents}` : 'Sin episodio de conmoción';
      ctx.fillStyle = '#b9c6df'; ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillText(conc + (sum.inj && sum.inj.loc ? ' · Pérdida de conciencia' : ''), x + 36, 410);
      ctx.fillText(`Golpes lanzados: ${sum.slapsThrown || 0} · Faltas: ${sum.fouls || 0}`, x + 36, 430);
    };

    drawFighterBox(50, A, sA, imgA, 0, 'rgba(230,57,70,0.6)');
    drawFighterBox(W - 480, B, sB, imgB, 1, 'rgba(58,134,255,0.6)');

    // Centro: VS + Método + Asalto
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd86b'; ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText('VS', W / 2, 240);
    roundRect(ctx, W / 2 - 110, 264, 220, 120, 14);
    ctx.fillStyle = 'rgba(255,216,107,0.12)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,216,107,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#9aa6bf'; ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillText('RESULTADO OFICIAL', W / 2, 290);
    ctx.fillStyle = '#ffffff';
    fitText(ctx, String(r.method || 'FINAL').toUpperCase(), 200, 22, 13, 900);
    ctx.fillText(String(r.method || 'FINAL').toUpperCase(), W / 2, 326);
    ctx.fillStyle = '#ffd86b'; ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(`Ronda ${r.round || fd.rounds || 3} · ${r.slap || 0} golpes`, W / 2, 358);

    // Franja inferior: Tarjetas de los 3 jueces (si llegó a decisión o hubo asaltos puntuados)
    roundRect(ctx, 50, 484, W - 100, 128, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1.2; ctx.stroke();

    const cardsAll = r.cardsAll || [[0, 0], [0, 0], [0, 0]];
    const hasCards = cardsAll.some((c) => c[0] > 0 || c[1] > 0);
    const jNames = r.judgeNames || ['Juez 1 (Potencia)', 'Juez 2 (Técnica)', 'Juez 3 (Daño)'];
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd86b'; ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(hasCards ? '📋 TARJETAS OFICIALES DE LOS 3 JUECES' : '🏆 DESENLACE ANTES DEL LÍMITE', 74, 514);
    if (hasCards) {
      const colW = (W - 148) / 3;
      for (let j = 0; j < 3; j++) {
        const bx = 74 + j * colW;
        roundRect(ctx, bx, 526, colW - 16, 70, 10);
        ctx.fillStyle = 'rgba(11,14,22,0.75)'; ctx.fill();
        ctx.fillStyle = '#9aa6bf'; ctx.font = '700 13px system-ui, sans-serif';
        ctx.fillText(jNames[j] || `Juez ${j + 1}`, bx + 14, 550);
        ctx.fillStyle = '#ffffff'; ctx.font = '900 22px system-ui, sans-serif';
        ctx.fillText(`${cardsAll[j][0]} – ${cardsAll[j][1]}`, bx + 14, 582);
        const wj = cardsAll[j][0] > cardsAll[j][1] ? A.name : cardsAll[j][1] > cardsAll[j][0] ? B.name : 'Empate';
        ctx.fillStyle = cardsAll[j][0] > cardsAll[j][1] ? '#ff7b82' : cardsAll[j][1] > cardsAll[j][0] ? '#7bb6ff' : '#ffd86b';
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(wj, bx + colW - 30, 580);
        ctx.textAlign = 'left';
      }
    } else {
      ctx.fillStyle = '#dbe6ff'; ctx.font = '600 16px system-ui, sans-serif';
      ctx.fillText(r.text || 'Combate finalizado por parada oficial.', 74, 558);
    }

    // Pie
    ctx.fillStyle = '#6f7c96'; ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('Power Slap Sim v5.4 · Simulación biomecánica y médica ficticia', 50, H - 30);
    ctx.textAlign = 'right';
    ctx.fillText('1200×675 PPV FIGHT CARD', W - 50, H - 30);
    return cv.toDataURL('image/png');
  }

  return {
    normName, h2hKey, recordH2H, lookupH2H, backfillH2H,
    updateBelt, migrateBeltFromHof, beltCardHTML,
    faceoffHTML, chronicleData, chronicleHTML, buildTourneyPoster,
    generateFightCardDataURL,
    runLab100, lab100HTML
  };
});

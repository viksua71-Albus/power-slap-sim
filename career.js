/* Power Slap Sim v5.2 — biblioteca de perfiles + modo carrera + bajas médicas en tiempo real. Persistencia en IndexedDB (db.js). */
(function (root) {
  'use strict';
  const DAY_MS = 86400000;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const normName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const fmtDate = (ts) => {
    if (!ts || !isFinite(ts)) return '—';
    try { return new Date(ts).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
    catch (e) { return '—'; }
  };

  let db = { day: 1, fighters: [] };
  let medSusp = {}; // normName -> { key, name, suspendedUntilTs, daysIssued, reason, updatedAt }
  let sink = null, medSink = null;

  const autoProt = () => {
    let ch = false;
    db.fighters.forEach((c) => {
      if (c && c.protected === undefined && /\balba\b/i.test(String((c.data && c.data.name) || ''))) { c.protected = true; ch = true; }
    });
    return ch;
  };
  const saveMed = () => { if (medSink) { try { medSink(JSON.parse(JSON.stringify(medSusp))); } catch (e) { /* ignorar */ } } };
  const save = () => { autoProt(); if (sink) { try { sink(JSON.parse(JSON.stringify(db))); } catch (e) { /* ignorar */ } } };
  const uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // Sincroniza bajas médicas en tiempo real y migra bajas antiguas (suspendedUntil > db.day)
  function syncSuspOne(c, now) {
    if (!c || !c.data) return false;
    now = now || Date.now();
    const name = String(c.data.name || '').trim(), k = normName(name);
    let medChanged = false;
    // Migración automática de bajas antiguas basadas en db.day
    if ((!c.suspendedUntilTs || c.suspendedUntilTs <= 0) && (c.suspendedUntil || 0) > db.day) {
      const rem = c.suspendedUntil - db.day;
      c.suspendedUntilTs = now + rem * DAY_MS;
      c.suspendedUntil = 0;
      const prev = medSusp[k] && medSusp[k].suspendedUntilTs ? medSusp[k].suspendedUntilTs : 0;
      if (c.suspendedUntilTs > prev) {
        medSusp[k] = { key: k, name, suspendedUntilTs: c.suspendedUntilTs, daysIssued: rem, reason: 'Migración baja médica', updatedAt: now };
        medChanged = true;
      }
    }
    const entry = k ? medSusp[k] : null;
    if (entry && entry.suspendedUntilTs > now) {
      if ((c.suspendedUntilTs || 0) < entry.suspendedUntilTs) c.suspendedUntilTs = entry.suspendedUntilTs;
    } else if (entry && entry.suspendedUntilTs <= now) {
      delete medSusp[k]; medChanged = true;
    }
    if ((c.suspendedUntilTs || 0) > now && k) {
      const prev = medSusp[k] && medSusp[k].suspendedUntilTs ? medSusp[k].suspendedUntilTs : 0;
      if (c.suspendedUntilTs > prev) {
        medSusp[k] = { key: k, name, suspendedUntilTs: c.suspendedUntilTs, daysIssued: Math.ceil((c.suspendedUntilTs - now) / DAY_MS), reason: 'Baja médica', updatedAt: now };
        medChanged = true;
      }
    } else if (c.suspendedUntilTs && c.suspendedUntilTs <= now) {
      c.suspendedUntilTs = 0; c.suspendedUntil = 0;
    }
    return medChanged;
  }

  function brainRisk(c) {
    const ageF = 1 + Math.max(0, (c.data.age || 28) - 30) * 0.02;
    return clamp(100 * (1 - Math.exp(-(0.05 * c.conc + 0.16 * c.locs + 0.003 * c.totalDamage + 0.01 * c.fightsN) * ageF)), 0, 99);
  }
  function chronic(c) { return clamp(1.5 * c.locs + 0.5 * c.conc, 0, 30); }
  // v5.8: Carga neurológica de carrera (0-100) desde historial guardado (KO, TKO, conmociones)
  function concussionLoad(c) {
    if (!c) return 0;
    const hist = Array.isArray(c.history) ? c.history : [];
    const tkoL = hist.filter((h) => h && (h.res === 'L' || /^d/i.test(String(h.res || ''))) && /^(KO|TKO)/i.test(String(h.method || ''))).length;
    const koL = Math.max(c.koL || 0, tkoL);
    const raw = (c.locs || 0) * 14 + (c.conc || 0) * 5.5 + koL * 8 + (c.totalDamage || 0) * 0.035;
    return Math.round(clamp(raw, 0, 100));
  }
  // v6.0: Miedo tras un KO (😨 Secuela de KO, 0-100): distinto de la carga de carrera; baja con cada victoria posterior
  function computeKoFearFromHistory(c) {
    if (!c) return 0;
    const hist = Array.isArray(c.history) ? c.history : [];
    let fear = 0;
    for (let i = hist.length - 1; i >= 0; i--) {
      const h = hist[i];
      if (!h) continue;
      const r = String(h.res || '');
      const m = String(h.method || '');
      if (/^parte m/i.test(r)) continue;
      const isW = r === 'W' || /^v/i.test(r);
      const isL = r === 'L' || /^d/i.test(r);
      const isD = r === 'D' || /^e/i.test(r);
      if (isL && /^KO/i.test(m)) fear = clamp(fear + 44, 0, 100);
      else if (isL && /^TKO/i.test(m)) fear = clamp(fear + 30, 0, 100);
      else if (isW) fear = clamp(fear - (/^(KO|TKO)/i.test(m) ? 28 : 22), 0, 100);
      else if (isD) fear = clamp(fear - 6, 0, 100);
    }
    return Math.round(fear);
  }
  function koFear(c) {
    if (!c) return 0;
    if (typeof c.koFear === 'number' && isFinite(c.koFear)) return Math.round(clamp(c.koFear, 0, 100));
    return computeKoFearFromHistory(c);
  }
  // v5.2: recuperación del daño en tiempo real (calendario real)
  function healedDamage(c, now) {
    const ch = chronic(c), base = +c.damage || 0;
    if (base <= ch) return base;
    const days = Math.max(0, (now - (c.lastHealTs || now)) / DAY_MS);
    let d = ch + (base - ch) * Math.exp(-days / 21);
    if (d - ch < 0.05) d = ch;
    return d;
  }
  function syncRealTimeHeal(now) {
    now = now || Date.now();
    let changed = false, medCh = false;
    db.fighters.forEach((c) => {
      if (!c) return;
      if (!c.lastHealTs) { c.lastHealTs = now; changed = true; return; }
      const days = (now - c.lastHealTs) / DAY_MS;
      if (days <= 0) return;
      const nd = healedDamage(c, now);
      if (Math.abs(nd - c.damage) >= 0.05 || days >= 0.02) { c.damage = nd; c.lastHealTs = now; changed = true; }
      if (syncSuspOne(c, now)) medCh = true;
    });
    db.fighters.forEach((c) => { if (c && resolveDelayed(c, now)) { changed = true; medCh = true; } });
    if (medCh) saveMed();
    if (changed) save();
    return changed || medCh;
  }
  // v5.9: síntomas de conmoción retardados (aparecen horas después del combate)
  function resolveDelayed(c, now) {
    const d = c && c.delayedConc;
    if (!d || d.revealed || !(+d.revealAt > 0) || now < +d.revealAt) return false;
    d.revealed = true; d.revealedAt = now;
    const extra = Math.max(1, Math.round(+d.extraDays || 7));
    const base = Math.max(now, c.suspendedUntilTs || 0);
    c.suspendedUntilTs = base + extra * DAY_MS;
    c.suspendedUntil = 0;
    const k = normName(c.data && c.data.name);
    if (k) {
      const prev = medSusp[k] && medSusp[k].suspendedUntilTs ? medSusp[k].suspendedUntilTs : 0;
      medSusp[k] = { key: k, name: c.data.name, suspendedUntilTs: Math.max(prev, c.suspendedUntilTs), daysIssued: extra, reason: 'Conmoción retardada (síntomas diferidos)', updatedAt: now };
    }
    c.conc = (c.conc || 0) + 1;
    c.history = Array.isArray(c.history) ? c.history : [];
    c.history.unshift({ day: db.day, opp: d.opp || '—', res: 'Parte médico', method: 'Conmoción retardada', ctx: 'Síntomas diferidos', dmg: Math.round(c.damage || 0), susp: extra, inj: [`conmoción retardada (+${extra} días de baja)`] });
    c.history = c.history.slice(0, 50);
    return true;
  }
  function delayedStatus(c, now) {
    now = now || Date.now();
    const d = c && c.delayedConc;
    if (!d) return null;
    if (d.revealed) return { state: 'revealed', extraDays: d.extraDays, revealAt: d.revealAt };
    if (now >= d.revealAt) return { state: 'revealed', extraDays: d.extraDays, revealAt: d.revealAt };
    return { state: 'pending', extraDays: d.extraDays, revealAt: d.revealAt, hoursLeft: Math.max(1, Math.ceil((d.revealAt - now) / 3600000)) };
  }

  const C = {
    DAY_MS, normName, fmtDate,
    get day() { return db.day; },
    list: () => db.fighters,
    get: (id) => db.fighters.find((f) => f.id === id) || null,
    upsert(data, id) {
      let c = id && C.get(id);
      if (c) { c.data = Object.assign({}, data); }
      else {
        c = { id: uid(), data: Object.assign({}, data), w: 0, l: 0, d: 0, koW: 0, koL: 0, fightsN: 0, damage: 0, lastHealTs: Date.now(), conc: 0, locs: 0, totalDamage: 0, maxForce: 0, maxG: 0, streak: 0, maxStreak: 0, titles: 0, suspendedUntil: 0, suspendedUntilTs: 0, history: [], created: db.day };
        db.fighters.push(c);
      }
      if (syncSuspOne(c)) saveMed();
      save(); return c;
    },
    remove(id) { db.fighters = db.fighters.filter((f) => f.id !== id); save(); },
    suspendedUntilByName(name) {
      const k = normName(name), e = k && medSusp[k];
      return e && e.suspendedUntilTs > Date.now() ? e.suspendedUntilTs : 0;
    },
    suspendedDaysByName(name) {
      const ts = C.suspendedUntilByName(name);
      return ts > Date.now() ? Math.max(1, Math.ceil((ts - Date.now()) / DAY_MS)) : 0;
    },
    suspendedUntilTs(c) {
      if (!c) return 0;
      const now = Date.now();
      const own = c.suspendedUntilTs || 0;
      const byN = c.data && c.data.name ? C.suspendedUntilByName(c.data.name) : 0;
      const ts = Math.max(own, byN);
      return ts > now ? ts : 0;
    },
    suspendedDays(c) {
      const ts = C.suspendedUntilTs(c);
      return ts > Date.now() ? Math.max(1, Math.ceil((ts - Date.now()) / DAY_MS)) : 0;
    },
    brainRisk, chronic, concussionLoad, koFear, computeKoFearFromHistory, syncRealTimeHeal, delayedStatus, resolveDelayed,
    currentDamage: (c, now) => (c ? healedDamage(c, now || Date.now()) : 0),
    // Descansar cura daño residual/fatiga, pero NO altera las bajas médicas en tiempo real
    rest(days) {
      db.day += days;
      syncRealTimeHeal();
      db.fighters.forEach((c) => { c.lastHealTs = Date.now(); const ch = chronic(c); c.damage = ch + Math.max(0, c.damage - ch) * Math.exp(-days / 21); });
      save();
    },
    applyFight(id, sum, result, idx, oppName, ctxLabel) {
      const c = C.get(id); if (!c) return;
      const won = result.winner === idx, draw = result.winner === -1 || result.winner == null;
      const stop = result.method === 'KO' || String(result.method || '').startsWith('TKO');
      c.fightsN++;
      if (draw) { c.d++; c.streak = 0; } else if (won) { c.w++; if (stop) c.koW++; c.streak = (c.streak || 0) + 1; c.maxStreak = Math.max(c.maxStreak || 0, c.streak); } else { c.l++; if (stop) c.koL++; c.streak = 0; }
      // v6.0: actualizar secuela de KO (sube tras derrota por KO/TKO, baja con cada victoria)
      const prevFear = koFear(c);
      if (!draw && !won && stop) c.koFear = Math.round(clamp(prevFear + (result.method === 'KO' ? 44 : 30), 0, 100));
      else if (won) c.koFear = Math.round(clamp(prevFear - (stop ? 28 : 22), 0, 100));
      else if (draw) c.koFear = Math.round(clamp(prevFear - 6, 0, 100));
      else c.koFear = prevFear;
      c.maxForce = Math.max(c.maxForce || 0, sum.maxForce || 0); c.maxG = Math.max(c.maxG || 0, sum.maxG || 0);
      c.damage = clamp(sum.damage, 0, 100); c.lastHealTs = Date.now();
      c.conc += sum.inj.concEvents; if (sum.inj.loc) c.locs++;
      c.totalDamage += Math.max(0, sum.damage - (sum.initDamage || 0));
      // v5.9: registrar posible conmoción retardada
      if (sum.delayedConc && sum.delayedConc.revealHours) {
        const t0 = Date.now();
        c.delayedConc = { fightTs: t0, revealAt: t0 + sum.delayedConc.revealHours * 3600000, revealHours: sum.delayedConc.revealHours, extraDays: sum.delayedConc.extraDays, revealed: false, opp: oppName };
      } else if (c.delayedConc && c.delayedConc.revealed) {
        c.delayedConc = null;
      }
      if (sum.suspensionDays > 0) {
        const now = Date.now(), until = now + sum.suspensionDays * DAY_MS;
        c.suspendedUntilTs = Math.max(c.suspendedUntilTs || 0, until);
        c.suspendedUntil = 0;
        const k = normName(c.data.name);
        if (k) {
          const prev = medSusp[k] && medSusp[k].suspendedUntilTs ? medSusp[k].suspendedUntilTs : 0;
          medSusp[k] = { key: k, name: c.data.name, suspendedUntilTs: Math.max(prev, until), daysIssued: sum.suspensionDays, reason: ctxLabel || 'Combate', updatedAt: now };
          saveMed();
        }
      }
      c.history.unshift({
        day: db.day, opp: oppName, res: draw ? 'Empate' : won ? 'Victoria' : 'Derrota', method: result.method, ctx: ctxLabel || '',
        dmg: Math.round(sum.damage), susp: sum.suspensionDays,
        inj: [sum.inj.loc ? 'pérdida de conciencia' : null, sum.inj.concEvents ? sum.inj.concEvents + ' episodio(s) de conmoción' : null,
          sum.inj.lacMax >= 2 ? 'laceración' : null, sum.inj.eardrum ? 'tímpano' : null, sum.inj.fracture ? 'posible fractura mandibular' : null, sum.inj.tmj >= 2 ? 'ATM' : null,
          sum.inj.dental ? 'dental' : null, sum.inj.cervMax >= 2 ? 'cervical' : null].filter(Boolean)
      });
      c.history = c.history.slice(0, 50);
      save();
    },
    setSink(fn) { sink = fn; },
    setMedSink(fn) { medSink = fn; },
    touch: () => save(),
    setProtected(id, v) { const c = C.get(id); if (c) { c.protected = !!v; save(); } return c; },
    protectedList: () => db.fighters.filter((c) => c.protected === true),
    addTitle(id) { const c = C.get(id); if (c) { c.titles = (c.titles || 0) + 1; save(); } return c; },
    loadMedSusp(obj) {
      medSusp = {};
      const now = Date.now();
      if (obj && typeof obj === 'object') {
        Object.keys(obj).forEach((k) => {
          const e = obj[k];
          if (e && isFinite(+e.suspendedUntilTs) && +e.suspendedUntilTs > now) {
            const nk = normName(e.name || k);
            if (nk) medSusp[nk] = { key: nk, name: String(e.name || k), suspendedUntilTs: +e.suspendedUntilTs, daysIssued: +e.daysIssued || 0, reason: String(e.reason || 'Baja médica'), updatedAt: +e.updatedAt || now };
          }
        });
      }
    },
    medSuspSnapshot() {
      const now = Date.now(), out = {};
      Object.keys(medSusp).forEach((k) => { if (medSusp[k] && medSusp[k].suspendedUntilTs > now) out[k] = Object.assign({}, medSusp[k]); });
      return out;
    },
    activeMedSusp() {
      const now = Date.now();
      return Object.values(medSusp).filter((e) => e && e.suspendedUntilTs > now)
        .map((e) => Object.assign({}, e, { daysLeft: Math.max(1, Math.ceil((e.suspendedUntilTs - now) / DAY_MS)), untilStr: fmtDate(e.suspendedUntilTs) }))
        .sort((a, b) => b.suspendedUntilTs - a.suspendedUntilTs);
    },
    clearMedSusp() {
      medSusp = {};
      db.fighters.forEach((c) => { c.suspendedUntilTs = 0; c.suspendedUntil = 0; });
      saveMed(); save();
    },
    load(state) {
      db = state && Array.isArray(state.fighters) ? JSON.parse(JSON.stringify(state)) : { day: 1, fighters: [] };
      if (!isFinite(db.day) || db.day < 1) db.day = 1;
      autoProt();
      const now = Date.now(); let medCh = false;
      db.fighters.forEach((c) => { if (c && (typeof c.koFear !== 'number' || !isFinite(c.koFear))) c.koFear = computeKoFearFromHistory(c); if (syncSuspOne(c, now)) medCh = true; });
      if (medCh) saveMed();
      syncRealTimeHeal(now);
    },
    snapshot: () => JSON.parse(JSON.stringify(db)),
    reset() { db = { day: 1, fighters: [] }; save(); }
  };
  root.PCareer = C;
})(typeof self !== 'undefined' ? self : this);

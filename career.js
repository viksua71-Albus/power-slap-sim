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
      if (ensureV62(c, now)) changed = true;
      if (cleanExpiredV62(c, now)) changed = true;
      // Campamento automático por tiempo real de calendario (>= 30 días desde el último campamento)
      const campDays = c.lastCampTs ? (now - c.lastCampTs) / DAY_MS : 0;
      if (campDays >= 30) {
        const blocks = Math.min(6, Math.floor(campDays / 30));
        for (let bi = 0; bi < blocks; bi++) runCamp(c, { reason: 'Campamento de calendario', now: c.lastCampTs + 30 * DAY_MS, noSave: true });
        c.lastCampTs = now;
        changed = true;
      }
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

  // ================= v6.2: Campamentos, SCAT previo, fracturas activas y lado débil =================
  const CAMP_AREAS = {
    neck: { id: 'neck', icon: '🧣', label: 'Cuello y estabilidad' },
    tech: { id: 'tech', icon: '🎯', label: 'Técnica y lectura' },
    power: { id: 'power', icon: '💥', label: 'Fuerza y potencia' },
    chin: { id: 'chin', icon: '🪨', label: 'Mandíbula y resistencia' },
    cardio: { id: 'cardio', icon: '🫁', label: 'Cardio y recuperación' }
  };
  function hashNum(str) {
    let h = 2166136261;
    const tx = String(str || 'x');
    for (let i = 0; i < tx.length; i++) { h ^= tx.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) / 4294967296;
  }
  function r2(x) { return Math.round(x * 100) / 100; }
  function ensureV62(c, now) {
    if (!c) return false;
    now = now || Date.now();
    let ch = false;
    if (!c.train || typeof c.train !== 'object') {
      c.train = { neck: 0, tech: 0, power: 0, chin: 0, cardio: 0 }; ch = true;
    } else {
      ['neck', 'tech', 'power', 'chin', 'cardio'].forEach((k) => {
        if (typeof c.train[k] !== 'number' || !isFinite(c.train[k])) { c.train[k] = 0; ch = true; }
      });
    }
    if (!Array.isArray(c.campHistory)) { c.campHistory = []; ch = true; }
    if (!c.lastCampTs) { c.lastCampTs = now; ch = true; }
    if (typeof c.scatBase !== 'number' || !isFinite(c.scatBase)) {
      const d = c.data || {};
      const expB = ((+d.exp || 3) - 3) * 1.4;
      const ageP = (+d.age || 28) > 36 ? -((+d.age - 36) * 0.35) : 0;
      const jitter = Math.round((hashNum((d.name || '') + (c.id || '')) - 0.5) * 6);
      c.scatBase = Math.round(clamp(93 + expB + ageP + jitter, 86, 99));
      ch = true;
    }
    if (typeof c.sisCount !== 'number' || !isFinite(c.sisCount)) { c.sisCount = 0; ch = true; }
    if (!Array.isArray(c.activeFractures)) { c.activeFractures = []; ch = true; }
    if (!Array.isArray(c.fractureHistory)) { c.fractureHistory = []; ch = true; }
    if (!c.weakSide || typeof c.weakSide !== 'object') { c.weakSide = { L: null, R: null }; ch = true; }
    return ch;
  }

  function cleanExpiredV62(c, now) {
    if (!c) return false;
    now = now || Date.now();
    let ch = false;
    if (Array.isArray(c.activeFractures) && c.activeFractures.length) {
      const next = c.activeFractures.filter((x) => x && +x.untilTs > now);
      if (next.length !== c.activeFractures.length) { c.activeFractures = next; ch = true; }
    }
    if (c.weakSide && typeof c.weakSide === 'object') {
      ['L', 'R'].forEach((s) => {
        if (c.weakSide[s] && (!(+c.weakSide[s].untilTs > now) || !(+c.weakSide[s].sev > 0))) {
          c.weakSide[s] = null; ch = true;
        }
      });
    }
    return ch;
  }

  function weakSideStatus(c, now) {
    if (!c || !c.weakSide) return null;
    now = now || Date.now();
    const l = c.weakSide.L && c.weakSide.L.untilTs > now ? c.weakSide.L : null;
    const r = c.weakSide.R && c.weakSide.R.untilTs > now ? c.weakSide.R : null;
    if (!l && !r) return null;
    const pickL = l && (!r || l.sev >= r.sev);
    const chosen = pickL ? l : r;
    const side = pickL ? 'L' : 'R';
    const daysLeft = Math.max(1, Math.ceil((chosen.untilTs - now) / DAY_MS));
    return {
      side, label: side === 'L' ? 'izquierda' : 'derecha', short: side === 'L' ? 'Izq.' : 'Der.',
      sev: Math.round(chosen.sev), daysLeft, untilTs: chosen.untilTs, untilStr: fmtDate(chosen.untilTs),
      reasons: (chosen.reasons || []).slice(0, 3)
    };
  }

  function activeFracturesOf(c, now) {
    if (!c || !Array.isArray(c.activeFractures)) return [];
    now = now || Date.now();
    return c.activeFractures.filter((x) => x && +x.untilTs > now).map((x) => Object.assign({}, x, {
      daysLeft: Math.max(1, Math.ceil((x.untilTs - now) / DAY_MS)),
      untilStr: fmtDate(x.untilTs)
    }));
  }

  // Campamento automático centrado en el punto más débil del luchador (nunca toca altura ni peso)
  function runCamp(c, opts) {
    if (!c || !c.data) return null;
    opts = opts || {};
    const now = opts.now || Date.now();
    ensureV62(c, now);
    const d = c.data;
    const age = clamp(+d.age || 28, 18, 60);
    const tr = c.train;
    // Evaluar puntuaciones actuales (0..100) para detectar punto más débil
    const scores = {
      neck: clamp(((+d.neck || 39) - 30) * 4.5 + tr.neck * 12, 0, 100),
      tech: clamp(((+d.exp || 3) * 16) + tr.tech * 12, 0, 100),
      power: clamp(((+d.hand || 3) * 16) + tr.power * 12, 0, 100),
      chin: clamp(((+d.chin || 3) * 16) + tr.chin * 12, 0, 100),
      cardio: clamp(56 - Math.max(0, (+d.bodyFat || 18) - 14) * 1.6 + tr.cardio * 12, 0, 100)
    };
    let focus = opts.focus && CAMP_AREAS[opts.focus] ? opts.focus : 'neck';
    if (!opts.focus) {
      let bestScore = Infinity;
      Object.keys(scores).forEach((k) => { if (scores[k] < bestScore) { bestScore = scores[k]; focus = k; } });
    }
    // Curva de edad: pico 27-32, crecimiento joven <27, declive real >32
    let ageLabel = 'pico';
    let ageGainF = 1.0;
    let ageDecline = 0;
    if (age < 27) { ageLabel = 'desarrollo'; ageGainF = 0.88 + (age - 18) * 0.012; }
    else if (age <= 32) { ageLabel = 'pico (27–32)'; ageGainF = 1.05; }
    else if (age <= 36) { ageLabel = 'veterano'; ageGainF = Math.max(0.45, 1.0 - (age - 32) * 0.13); ageDecline = (age - 32) * 0.025; }
    else { ageLabel = 'declive'; ageGainF = Math.max(0.18, 0.45 - (age - 36) * 0.045); ageDecline = 0.10 + (age - 36) * 0.032; }

    // Óxido por inactividad (>120 días desde el último combate)
    const daysSinceFight = c.lastFightTs ? Math.floor((now - c.lastFightTs) / DAY_MS) : (opts.daysSinceFight || 0);
    const hasRust = (c.fightsN > 0 || opts.daysSinceFight > 120) && daysSinceFight > 120;
    const rustPen = hasRust ? clamp((daysSinceFight - 120) / 360 * 0.28 + 0.10, 0.10, 0.38) : 0;

    // Rendimientos decrecientes según nivel ya entrenado
    const cur = tr[focus] || 0;
    const dimF = clamp(1 - Math.max(0, cur) / 3.8, 0.14, 1.0);
    let gain = 0.42 * ageGainF * dimF;

    // Carga cerebral y secuela de KO limitan la mejora de la mandíbula
    const cLoad = concussionLoad(c);
    const kFear = koFear(c);
    let chinCapped = false;
    if (focus === 'chin') {
      const brainLim = clamp(1 - (cLoad * 0.008 + kFear * 0.006 + (c.sisCount || 0) * 0.45), 0.08, 1.0);
      if (brainLim < 0.65) chinCapped = true;
      gain *= brainLim;
      const maxChin = clamp(3.2 - cLoad * 0.025 - (c.sisCount || 0) * 1.5, 0.4, 3.2);
      if (cur + gain > maxChin) { gain = Math.max(0, maxChin - cur); chinCapped = true; }
    }

    const deltas = { neck: 0, tech: 0, power: 0, chin: 0, cardio: 0 };
    // Aplicar mejora del enfoque principal
    deltas[focus] += gain;
    // Aplicar declive físico por edad (>32) a capacidades físicas (técnica se preserva mejor)
    if (ageDecline > 0) {
      deltas.power -= ageDecline * 0.95;
      deltas.cardio -= ageDecline * 1.05;
      deltas.chin -= ageDecline * 0.85;
      deltas.neck -= ageDecline * 0.55;
    }
    // Aplicar óxido por inactividad
    if (rustPen > 0) {
      deltas.tech -= rustPen * 0.75;
      deltas.cardio -= rustPen * 0.85;
      deltas.power -= rustPen * 0.55;
    }

    Object.keys(deltas).forEach((k) => {
      const nv = clamp(r2((tr[k] || 0) + deltas[k]), -3.0, 4.0);
      deltas[k] = r2(nv - (tr[k] || 0));
      tr[k] = nv;
    });

    const parts = [];
    const ar = CAMP_AREAS[focus];
    parts.push(`${ar.icon} ${ar.label}: ${deltas[focus] >= 0 ? '+' : ''}${deltas[focus].toFixed(2)}`);
    if (chinCapped) parts.push('🧠 mejora de mandíbula limitada por carga cerebral/secuela KO');
    if (ageDecline > 0) parts.push(`⏳ declive por edad (${age} años)`);
    if (hasRust) parts.push(`🦴 óxido por inactividad (${daysSinceFight} d)`);

    const entry = {
      ts: now, dateStr: fmtDate(now), reason: opts.reason || 'Campamento',
      focus, focusLabel: ar.label, focusIcon: ar.icon,
      delta: deltas[focus], deltas, age, ageLabel,
      rustDays: hasRust ? daysSinceFight : 0, chinCapped,
      summary: parts.join(' · ')
    };
    c.campHistory.unshift(entry);
    c.campHistory = c.campHistory.slice(0, 20);
    c.lastCampTs = now;
    if (!opts.noSave) save();
    return entry;
  }

  function runAllCamps(reason, now) {
    now = now || Date.now();
    const out = [];
    db.fighters.forEach((c) => {
      if (!c || !c.data) return;
      const e = runCamp(c, { reason: reason || 'Entre torneos', now, noSave: true });
      if (e) out.push({ id: c.id, name: c.data.name, entry: e });
    });
    if (out.length) save();
    return out;
  }

  // Test cognitivo previo tipo SCAT comparado con la base del luchador
  function runScatTest(c, opts) {
    opts = opts || {};
    const now = opts.now || Date.now();
    const rng = opts.rng || Math.random;
    if (c) ensureV62(c, now);
    const base = c ? c.scatBase : 93;
    let penalty = 0;
    const reasons = [];
    if (c) {
      const cLoad = concussionLoad(c);
      const kFear = koFear(c);
      const curDmg = healedDamage(c, now);
      // Conmoción reciente (fuera de la misma noche de torneo) o conmoción retardada activa/pendiente
      const sameNight = !!(opts.carry && opts.carry.night);
      const dSt = delayedStatus(c, now);
      if (dSt && dSt.state === 'pending') { penalty += 9 + rng() * 5.5; reasons.push('síntomas diferidos en curso'); }
      else if (dSt && dSt.state === 'revealed') { penalty += 8 + rng() * 5; reasons.push('conmoción retardada reciente'); }
      const daysSinceConc = c.lastConcTs ? (now - c.lastConcTs) / DAY_MS : 999;
      if (daysSinceConc < 30 && !(sameNight && daysSinceConc < 0.5)) {
        const recP = clamp((30 - daysSinceConc) / 30 * 7.5, 1.0, 7.5) * (0.65 + rng() * 0.65);
        penalty += recP;
        reasons.push(`conmoción reciente (hace ${Math.max(1, Math.round(daysSinceConc))} d)`);
      }
      if (cLoad >= 45) { penalty += ((cLoad - 45) / 55) * 4.5; reasons.push(`carga cerebral acumulada (${cLoad}%)`); }
      if (!sameNight && curDmg >= 35) { penalty += ((curDmg - 35) / 65) * 3.5; }
      if (c.sisCount > 0) { penalty += 4 + c.sisCount * 2.5; reasons.push('antecedente de síndrome de 2.º impacto'); }
      if (kFear >= 60) { penalty += 1.2; }
    }
    // Desgaste acumulado de la propia noche en torneo (1 conmoción suele dejar al luchador justo/borderline; >=2 o daño alto puede hacerle fallar SCAT)
    if (opts.carry) {
      const cd = opts.carry.damage || 0;
      const cc = opts.carry.concNight || 0;
      if (cc > 0) { penalty += cc * (3.2 + rng() * 2.4); reasons.push(`${cc} episodio(s) de conmoción esta noche`); }
      if (cd >= 50) { penalty += ((cd - 50) / 50) * 3.5; }
    }
    // Ruido cognitivo leve normal (0..3 pts)
    const noise = rng() * 3.2;
    const score = Math.round(clamp(base - penalty - noise, 45, base));
    const drop = Math.max(0, base - score);
    const passed = drop < 12;
    const borderline = passed && drop >= 6;
    const label = !passed ? 'NO APTO (fallo SCAT)' : borderline ? 'APTO JUSTO (riesgo 2.º impacto)' : 'APTO (SCAT normal)';
    return {
      base, score, drop, passed, borderline, label,
      reason: reasons.length ? reasons.join(' · ') : (passed ? 'sin alteraciones cognitivas respecto a base' : 'descenso cognitivo significativo respecto a base')
    };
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
      const normData = (typeof root !== 'undefined' && root.PSim && root.PSim.normalize) ? root.PSim.normalize(data) : Object.assign({}, data);
      if (c) { c.data = Object.assign({}, normData); }
      else {
        c = { id: uid(), data: Object.assign({}, normData), w: 0, l: 0, d: 0, koW: 0, koL: 0, fightsN: 0, damage: 0, lastHealTs: Date.now(), lastCampTs: Date.now(), lastFightTs: 0, conc: 0, locs: 0, totalDamage: 0, maxForce: 0, maxG: 0, streak: 0, maxStreak: 0, titles: 0, suspendedUntil: 0, suspendedUntilTs: 0, history: [], created: db.day };
        ensureV62(c);
        db.fighters.push(c);
      }
      ensureV62(c);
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
    brainRisk, chronic, concussionLoad, koFear, computeKoFearFromHistory, syncRealTimeHeal, delayedStatus, resolveDelayed, CAMP_AREAS, ensureV62, runCamp, runAllCamps, runScatTest, weakSideStatus, activeFracturesOf,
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
      const nowTs = Date.now();
      ensureV62(c, nowTs);
      c.damage = clamp(sum.damage, 0, 100); c.lastHealTs = nowTs; c.lastFightTs = nowTs;
      c.conc += sum.inj.concEvents; if (sum.inj.loc) c.locs++;
      if (sum.inj.concEvents > 0 || sum.inj.loc) c.lastConcTs = nowTs;
      c.totalDamage += Math.max(0, sum.damage - (sum.initDamage || 0));
      // v6.2: marca permanente de Síndrome de segundo impacto
      if (sum.secondImpact) {
        c.sisCount = (c.sisCount || 0) + 1;
        c.sisDate = nowTs;
        c.sisDateStr = fmtDate(nowTs);
      }
      // v6.2: fracturas faciales concretas con secuelas temporales en tiempo real
      const frList = Array.isArray(sum.fractures) ? sum.fractures : [];
      frList.forEach((fr) => {
        if (!fr || !fr.type) return;
        const durDays = fr.days || 35;
        const untilTs = nowTs + durDays * DAY_MS;
        c.activeFractures.push({ type: fr.type, label: fr.label, short: fr.short || fr.type, side: fr.side || 'izquierda', days: durDays, untilTs, sequela: fr.sequela || '' });
        c.fractureHistory.unshift({ ts: nowTs, dateStr: fmtDate(nowTs), type: fr.type, label: fr.label, side: fr.side || 'izquierda', opp: oppName, days: durDays });
        c.fractureHistory = c.fractureHistory.slice(0, 30);
      });
      // v6.2: lado débil persistente en tiempo real por lesiones unilaterales (tímpano, corte, ojo hinchado, fractura)
      const addWeak = (sideStr, sevAdd, daysDur, reason) => {
        const sk = (sideStr === 'derecha' || sideStr === 'R') ? 'R' : 'L';
        const prev = c.weakSide[sk] && c.weakSide[sk].untilTs > nowTs ? c.weakSide[sk] : { sev: 0, untilTs: nowTs, reasons: [] };
        const nSev = clamp(prev.sev + sevAdd, 0, 100);
        const nUntil = Math.max(prev.untilTs, nowTs + daysDur * DAY_MS);
        const rSet = prev.reasons.includes(reason) ? prev.reasons : prev.reasons.concat([reason]).slice(-4);
        c.weakSide[sk] = { sev: nSev, untilTs: nUntil, reasons: rSet };
      };
      if (sum.eardrum) addWeak(sum.eardrumSide || 'izquierda', 45, 42, 'tímpano perforado');
      if (sum.cut && sum.cut.sev >= 25) addWeak(sum.cut.side || 'izquierda', 30, 28, `corte (${sum.cut.zone || 'facial'})`);
      if ((sum.eyeSwellingL || 0) >= 55) addWeak('L', 25, 21, 'ojo izquierdo hinchado');
      if ((sum.eyeSwellingR || 0) >= 55) addWeak('R', 25, 21, 'ojo derecho hinchado');
      frList.forEach((fr) => addWeak(fr.side || 'izquierda', 50, Math.max(30, fr.days || 40), fr.label.toLowerCase()));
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
          sum.secondImpact ? '🚨 síndrome de segundo impacto' : null, sum.inj.lacMax >= 2 ? 'laceración' : null, sum.inj.eardrum ? 'tímpano' : null, ...(Array.isArray(sum.fractures) && sum.fractures.length ? sum.fractures.map((x) => x.label.toLowerCase()) : [sum.inj.fracture ? 'fractura facial' : null]), sum.inj.tmj >= 2 ? 'ATM' : null,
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
      db.fighters.forEach((c) => { if (c) { ensureV62(c, now); cleanExpiredV62(c, now); if (typeof c.koFear !== 'number' || !isFinite(c.koFear)) c.koFear = computeKoFearFromHistory(c); if (syncSuspOne(c, now)) medCh = true; } });
      if (medCh) saveMed();
      syncRealTimeHeal(now);
    },
    snapshot: () => JSON.parse(JSON.stringify(db)),
    reset() { db = { day: 1, fighters: [] }; save(); }
  };
  root.PCareer = C;
})(typeof self !== 'undefined' ? self : this);

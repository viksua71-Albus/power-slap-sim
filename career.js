/* Power Slap Sim v3 — biblioteca de perfiles + modo carrera. Persistencia en IndexedDB (db.js). */
(function (root) {
  'use strict';
  const KEY = 'psim.career.v1';
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  let db = { day: 1, fighters: [] };
  let sink = null; // función que persiste el estado (IndexedDB)
  // v3.7: el perfil de Alba se protege solo (salvo que el usuario lo haya desbloqueado: protected === false)
  const autoProt = () => { let ch = false; db.fighters.forEach((c) => { if (c && c.protected === undefined && /\balba\b/i.test(String((c.data && c.data.name) || ''))) { c.protected = true; ch = true; } }); return ch; };
  const save = () => { autoProt(); if (sink) { try { sink(JSON.parse(JSON.stringify(db))); } catch (e) { /* ignorar */ } } };
  const uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function brainRisk(c) {
    const ageF = 1 + Math.max(0, (c.data.age || 28) - 30) * 0.02;
    return clamp(100 * (1 - Math.exp(-(0.05 * c.conc + 0.16 * c.locs + 0.003 * c.totalDamage + 0.01 * c.fightsN) * ageF)), 0, 99);
  }
  function chronic(c) { return clamp(1.5 * c.locs + 0.5 * c.conc, 0, 30); }
  const C = {
    get day() { return db.day; },
    list: () => db.fighters,
    get: (id) => db.fighters.find((f) => f.id === id) || null,
    upsert(data, id) {
      let c = id && C.get(id);
      if (c) { c.data = Object.assign({}, data); }
      else {
        c = { id: uid(), data: Object.assign({}, data), w: 0, l: 0, d: 0, koW: 0, koL: 0, fightsN: 0, damage: 0, conc: 0, locs: 0, totalDamage: 0, maxForce: 0, maxG: 0, streak: 0, maxStreak: 0, titles: 0, suspendedUntil: 0, history: [], created: db.day };
        db.fighters.push(c);
      }
      save(); return c;
    },
    remove(id) { db.fighters = db.fighters.filter((f) => f.id !== id); save(); },
    suspendedDays: (c) => Math.max(0, (c.suspendedUntil || 0) - db.day),
    brainRisk, chronic,
    rest(days) {
      db.day += days;
      db.fighters.forEach((c) => { const ch = chronic(c); c.damage = ch + Math.max(0, c.damage - ch) * Math.exp(-days / 21); });
      save();
    },
    applyFight(id, sum, result, idx, oppName, ctxLabel) {
      const c = C.get(id); if (!c) return;
      const won = result.winner === idx, draw = result.winner === -1 || result.winner == null;
      const stop = result.method === 'KO' || result.method === 'TKO';
      c.fightsN++;
      if (draw) { c.d++; c.streak = 0; } else if (won) { c.w++; if (stop) c.koW++; c.streak = (c.streak || 0) + 1; c.maxStreak = Math.max(c.maxStreak || 0, c.streak); } else { c.l++; if (stop) c.koL++; c.streak = 0; }
      c.maxForce = Math.max(c.maxForce || 0, sum.maxForce || 0); c.maxG = Math.max(c.maxG || 0, sum.maxG || 0);
      c.damage = clamp(sum.damage, 0, 100);
      c.conc += sum.inj.concEvents; if (sum.inj.loc) c.locs++;
      c.totalDamage += Math.max(0, sum.damage - (sum.initDamage || 0));
      c.suspendedUntil = Math.max(c.suspendedUntil || 0, db.day + sum.suspensionDays);
      c.history.unshift({
        day: db.day, opp: oppName, res: draw ? 'Empate' : won ? 'Victoria' : 'Derrota', method: result.method, ctx: ctxLabel || '',
        dmg: Math.round(sum.damage), susp: sum.suspensionDays,
        inj: [sum.inj.loc ? 'pérdida de conciencia' : null, sum.inj.concEvents ? sum.inj.concEvents + ' episodio(s) de conmoción' : null,
          sum.inj.lacMax >= 2 ? 'laceración' : null, sum.inj.eardrum ? 'tímpano' : null, sum.inj.fracture ? 'posible fractura mandibular' : sum.inj.tmj >= 2 ? 'ATM' : null,
          sum.inj.dental ? 'dental' : null, sum.inj.cervMax >= 2 ? 'cervical' : null].filter(Boolean)
      });
      c.history = c.history.slice(0, 50);
      save();
    },
    setSink(fn) { sink = fn; },
    touch: () => save(),
    setProtected(id, v) { const c = C.get(id); if (c) { c.protected = !!v; save(); } return c; },
    protectedList: () => db.fighters.filter((c) => c.protected === true),
    addTitle(id) { const c = C.get(id); if (c) { c.titles = (c.titles || 0) + 1; save(); } return c; },
    load(state) { db = state && Array.isArray(state.fighters) ? JSON.parse(JSON.stringify(state)) : { day: 1, fighters: [] }; if (!isFinite(db.day) || db.day < 1) db.day = 1; autoProt(); },
    snapshot: () => JSON.parse(JSON.stringify(db)),
    reset() { db = { day: 1, fighters: [] }; save(); }
  };
  root.PCareer = C;
})(typeof self !== 'undefined' ? self : this);

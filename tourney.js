/* Power Slap Sim v5.1 — Motor de torneos de Doble Eliminación oficial (Ganadores + Repesca + Gran Final + Bracket Reset) y utilidades comunes. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.PTourney = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  function nextPow2(n) { let p = 1; while (p < n) p <<= 1; return p; }

  // Orden estándar de cabezas de serie: #1 y #2 en mitades opuestas, BYEs favorecen a los mejores
  function seedOrder(p) {
    let ord = [0, 1];
    while (ord.length < p) {
      const next = [], sum = ord.length * 2 - 1;
      for (let i = 0; i < ord.length; i++) next.push(ord[i], sum - ord[i]);
      ord = next;
    }
    return ord;
  }

  function makeMatch(id, bracket, roundIdx, matchIdx, label, rounds) {
    return {
      id, bracket, // 'W' | 'L' | 'GF' | 'GFR'
      roundIdx, matchIdx, label,
      rounds: rounds || 3,
      a: null, b: null, // entrant index (0..N-1) o 'BYE' o null
      done: false, bye: false,
      winner: null, loser: null,
      method: null, seed: null, init: null, stats: null,
      winTo: null, loseTo: null
    };
  }

  function buildDouble(list, order, editionName, eloMap, getCarry) {
    const N = list.length;
    if (N < 3) return null;
    const P = nextPow2(Math.max(4, N));
    const W = Math.round(Math.log2(P)); // >= 2
    const L = 2 * (W - 1);              // >= 2
    const ord = seedOrder(P);

    let ordered = list.slice();
    if (order === 'elo' && root.PElo) {
      ordered.sort((a, b) => {
        const ra = root.PElo.getRating(eloMap, a.name), rb = root.PElo.getRating(eloMap, b.name);
        if (rb !== ra) return rb - ra;
        return String(a.name).localeCompare(String(b.name), 'es');
      });
    } else if (order !== 'list') {
      for (let i = ordered.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = ordered[i]; ordered[i] = ordered[j]; ordered[j] = tmp;
      }
    }

    const entrants = ordered.map((p, i) => ({
      name: p.name, data: p.data, careerId: p.careerId,
      seed: order === 'elo' ? i + 1 : undefined,
      carry: getCarry ? getCarry(p) : { damage: 0 }
    }));

    const t = {
      v: 4, format: 'double',
      id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      editionName: String(editionName || '').trim() || 'Edición #1',
      seeded: order === 'elo',
      size: N, P, entrants,
      winners: [], losers: [],
      gf: null, gfReset: null,
      champion: null, runnerUp: null, thirdPlace: null,
      created: Date.now()
    };

    const byId = {};
    const reg = (m) => { byId[m.id] = m; return m; };

    // 1. Cuadro de Ganadores (invictos)
    for (let r = 0; r < W; r++) {
      const count = P >> (r + 1);
      const lbl = r === W - 1 ? 'Final Ganadores' : r === W - 2 ? 'Semis Ganadores' : `Ganadores R${r + 1}`;
      const round = [];
      for (let mi = 0; mi < count; mi++) {
        const m = reg(makeMatch(`W_${r}_${mi}`, 'W', r, mi, lbl, 3));
        if (r === 0) {
          const s0 = ord[2 * mi], s1 = ord[2 * mi + 1];
          m.a = s0 < N ? s0 : 'BYE';
          m.b = s1 < N ? s1 : 'BYE';
        }
        round.push(m);
      }
      t.winners.push(round);
    }

    // 2. Cuadro de Repesca (1 derrota)
    for (let lr = 0; lr < L; lr++) {
      const k = Math.floor(lr / 2);
      const count = P >> (k + 2);
      const lbl = lr === L - 1 ? 'Final Repesca' : lr === L - 2 ? 'Semis Repesca' : `Repesca R${lr + 1}`;
      const round = [];
      for (let mi = 0; mi < count; mi++) round.push(reg(makeMatch(`L_${lr}_${mi}`, 'L', lr, mi, lbl, 3)));
      t.losers.push(round);
    }

    // 3. Gran Final + Desempate (Bracket Reset) — 5 rondas
    t.gf = reg(makeMatch('GF_0', 'GF', 0, 0, 'Gran Final (Invicto vs Repesca)', 5));
    t.gfReset = reg(makeMatch('GFR_0', 'GFR', 0, 0, '🔥 Final de desempate (Bracket Reset)', 5));
    t.gfReset.active = false;

    // Enlaces Ganadores
    for (let r = 0; r < W - 1; r++) {
      for (let mi = 0; mi < t.winners[r].length; mi++) {
        t.winners[r][mi].winTo = { id: `W_${r + 1}_${mi >> 1}`, slot: mi % 2 };
      }
    }
    t.winners[W - 1][0].winTo = { id: 'GF_0', slot: 0 };

    // Perdedores de Ganadores → Repesca
    for (let mi = 0; mi < t.winners[0].length; mi++) {
      t.winners[0][mi].loseTo = { id: `L_0_${mi >> 1}`, slot: mi % 2 };
    }
    for (let k = 0; k < W - 1; k++) {
      const wr = t.winners[k + 1], lrIdx = 2 * k + 1, M = wr.length;
      for (let mi = 0; mi < M; mi++) {
        const targetM = (k % 2 === 0) ? (M - 1 - mi) : mi;
        wr[mi].loseTo = { id: `L_${lrIdx}_${targetM}`, slot: 1 };
      }
    }

    // Enlaces dentro de Repesca
    for (let lr = 0; lr < L - 1; lr++) {
      const rd = t.losers[lr];
      if (lr % 2 === 0) {
        for (let mi = 0; mi < rd.length; mi++) rd[mi].winTo = { id: `L_${lr + 1}_${mi}`, slot: 0 };
      } else {
        for (let mi = 0; mi < rd.length; mi++) rd[mi].winTo = { id: `L_${lr + 1}_${mi >> 1}`, slot: mi % 2 };
      }
    }
    t.losers[L - 1][0].winTo = { id: 'GF_0', slot: 1 };

    propagate(t);
    return t;
  }

  function allMatches(t) {
    const out = [];
    if (!t || t.format !== 'double') return out;
    (t.winners || []).forEach((rd) => rd.forEach((m) => out.push(m)));
    (t.losers || []).forEach((rd) => rd.forEach((m) => out.push(m)));
    if (t.gf) out.push(t.gf);
    if (t.gfReset && t.gfReset.active) out.push(t.gfReset);
    return out;
  }

  function findMatch(t, id) {
    if (!t || t.format !== 'double') return null;
    if (t.gf && t.gf.id === id) return t.gf;
    if (t.gfReset && t.gfReset.id === id) return t.gfReset;
    for (const rd of (t.winners || [])) for (const m of rd) if (m.id === id) return m;
    for (const rd of (t.losers || [])) for (const m of rd) if (m.id === id) return m;
    return null;
  }

  function setSlot(m, slot, val) {
    if (slot === 0) { if (m.a !== val) { m.a = val; return true; } }
    else { if (m.b !== val) { m.b = val; return true; } }
    return false;
  }

  function propagate(t) {
    if (!t || t.format !== 'double') return;
    let changed = true, guard = 0;
    while (changed && guard < 200) {
      changed = false; guard++;
      for (const m of allMatches(t)) {
        if (!m.done) {
          if (m.a === 'BYE' && m.b === 'BYE') {
            m.done = true; m.bye = true; m.winner = 'BYE'; m.loser = 'BYE'; m.method = 'Pase directo'; changed = true;
          } else if (m.a === 'BYE' && m.b != null && m.b !== 'BYE') {
            m.done = true; m.bye = true; m.winner = m.b; m.loser = 'BYE'; m.method = 'Pase directo'; changed = true;
          } else if (m.b === 'BYE' && m.a != null && m.a !== 'BYE') {
            m.done = true; m.bye = true; m.winner = m.a; m.loser = 'BYE'; m.method = 'Pase directo'; changed = true;
          }
        }
        if (m.done) {
          if (m.winTo && m.winner != null) {
            const dst = findMatch(t, m.winTo.id);
            if (dst && setSlot(dst, m.winTo.slot, m.winner)) changed = true;
          }
          if (m.loseTo && m.loser != null) {
            const dst = findMatch(t, m.loseTo.id);
            if (dst && setSlot(dst, m.loseTo.slot, m.loser)) changed = true;
          }
        }
      }
      // 3.º puesto = perdedor de Final de Repesca
      const lFin = t.losers[t.losers.length - 1][0];
      if (lFin && lFin.done && lFin.loser != null && lFin.loser !== 'BYE') t.thirdPlace = lFin.loser;
      // Gran Final + Bracket Reset
      if (t.gf && t.gf.done) {
        if (t.gf.winner === t.gf.a) {
          // Ganó el invicto de Ganadores → Campeón directo
          t.champion = t.gf.a; t.runnerUp = t.gf.b;
        } else {
          // Ganó el superviviente de Repesca → Bracket Reset!
          if (t.gfReset && !t.gfReset.active) {
            t.gfReset.active = true;
            t.gfReset.a = t.gf.a; t.gfReset.b = t.gf.b;
            changed = true;
          }
          if (t.gfReset && t.gfReset.done) {
            t.champion = t.gfReset.winner; t.runnerUp = t.gfReset.loser;
          }
        }
      }
    }
  }

  function playableMatches(t) {
    return allMatches(t).filter((m) => !m.done && m.a != null && m.b != null && m.a !== 'BYE' && m.b !== 'BYE');
  }

  function waveRank(m) {
    if (m.bracket === 'W') return m.roundIdx * 2;
    if (m.bracket === 'L') return m.roundIdx + 1;
    if (m.bracket === 'GF') return 95;
    return 100;
  }

  function currentWaveMatches(t) {
    const ready = playableMatches(t);
    if (!ready.length) return [];
    const minR = Math.min(...ready.map(waveRank));
    return ready.filter((m) => waveRank(m) === minR);
  }

  function nextDoubleMatch(t) {
    const w = currentWaveMatches(t);
    return w.length ? w[0] : null;
  }

  function isKeyDoubleMatch(t, m) {
    if (!m) return false;
    if (m.bracket === 'GF' || m.bracket === 'GFR') return true;
    if (m.bracket === 'W' && m.roundIdx >= t.winners.length - 2) return true;
    if (m.bracket === 'L' && m.roundIdx >= t.losers.length - 2) return true;
    return false;
  }

  function recordDoubleMatch(t, matchId, wIdx, meta) {
    const m = findMatch(t, matchId);
    if (!m || m.done) return null;
    m.done = true;
    m.winner = wIdx === 1 ? m.b : m.a;
    m.loser = wIdx === 1 ? m.a : m.b;
    m.method = meta.method || '';
    m.seed = meta.seed;
    m.init = meta.init;
    m.rounds = meta.rounds || m.rounds;
    if (meta.stats) m.stats = meta.stats;
    propagate(t);
    return m;
  }

  function counts(t) {
    const real = allMatches(t).filter((m) => !m.bye && m.a !== 'BYE' && m.b !== 'BYE');
    const done = real.filter((m) => m.done).length;
    return { done, total: Math.max(done, real.length) };
  }

  // Lista plana de combates terminados con estadísticas (válido para Single y Double)
  function allMatchesForStats(t) {
    if (!t) return [];
    if (t.format === 'double') return allMatches(t).filter((m) => m.done && !m.bye && m.stats);
    const out = [];
    (t.rounds || []).forEach((rd) => rd.forEach((m) => { if (m && !m.bye && m.winner != null && m.stats) out.push(m); }));
    if (t.thirdMatch && t.thirdMatch.winner != null && t.thirdMatch.stats) out.push(t.thirdMatch);
    return out;
  }

  return {
    buildDouble, allMatches, findMatch, propagate, playableMatches,
    currentWaveMatches, nextDoubleMatch, isKeyDoubleMatch, recordDoubleMatch,
    counts, allMatchesForStats
  };
});

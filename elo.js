/* Power Slap Sim v5.0 — Ranking ELO (Libra por Libra), cabezas de serie y gráfico de evolución SVG. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PElo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const START = 1000, K = 32, KO_MULT = 1.2;
  const normName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function ensure(map, name) {
    if (!map || typeof map !== 'object') return null;
    const nm = String(name || '').trim(), key = normName(nm);
    if (!key) return null;
    if (!map[key]) {
      map[key] = { key, name: nm, rating: START, peak: START, matches: 0, history: [] };
    } else if (nm) {
      map[key].name = nm;
    }
    return map[key];
  }

  function getRating(map, name) {
    if (!map || typeof map !== 'object') return START;
    const k = normName(name);
    return (k && map[k] && isFinite(+map[k].rating)) ? Math.round(+map[k].rating) : START;
  }

  function updateElo(map, nameA, nameB, winnerIdx, method, ts) {
    if (!map || typeof map !== 'object') return null;
    const a = ensure(map, nameA), b = ensure(map, nameB);
    if (!a || !b || a.key === b.key) return null;
    const ra = a.rating, rb = b.rating;
    const ea = 1 / (1 + Math.pow(10, (rb - ra) / 400));
    const eb = 1 - ea;
    const sa = winnerIdx === 0 ? 1 : winnerIdx === 1 ? 0 : 0.5;
    const sb = 1 - sa;
    const mult = (method === 'KO' || String(method || '').startsWith('TKO')) ? KO_MULT : 1.0;
    const dA = Math.round(K * mult * (sa - ea));
    const dB = Math.round(K * mult * (sb - eb));
    const now = ts || Date.now();

    a.rating = Math.max(400, ra + dA);
    b.rating = Math.max(400, rb + dB);
    a.peak = Math.max(a.peak || START, a.rating);
    b.peak = Math.max(b.peak || START, b.rating);
    a.matches = (a.matches || 0) + 1;
    b.matches = (b.matches || 0) + 1;

    a.history = (Array.isArray(a.history) ? a.history : []).slice(-39);
    b.history = (Array.isArray(b.history) ? b.history : []).slice(-39);
    a.history.push({ ts: now, rating: a.rating, delta: dA, opp: b.name, res: winnerIdx === 0 ? 'W' : winnerIdx === 1 ? 'L' : 'D' });
    b.history.push({ ts: now, rating: b.rating, delta: dB, opp: a.name, res: winnerIdx === 1 ? 'W' : winnerIdx === 0 ? 'L' : 'D' });

    return { a, b, dA, dB };
  }

  function backfillElo(map, fighters, hofa) {
    if (!map || typeof map !== 'object') return false;
    let ch = false;
    (fighters || []).forEach((c) => {
      if (c && c.data && c.data.name && !map[normName(c.data.name)]) { ensure(map, c.data.name); ch = true; }
    });
    Object.values(hofa || {}).forEach((a) => {
      if (a && a.name && !map[normName(a.name)]) { ensure(map, a.name); ch = true; }
    });
    return ch;
  }

  // Permutación estándar de cabezas de serie para potencia de 2 P:
  // #1 en posición 0 (mitad superior), #2 en posición P-1 (mitad inferior), #1-#4 en cuartos distintos.
  function bracketSeedSlots(P) {
    let arr = [1];
    for (let size = 2; size <= P; size *= 2) {
      const next = [];
      for (let i = 0; i < arr.length; i++) {
        const s = arr[i];
        if (i % 2 === 0) { next.push(s); next.push(size + 1 - s); }
        else { next.push(size + 1 - s); next.push(s); }
      }
      arr = next;
    }
    return arr; // valores 1..P
  }

  // Ordena participantes por ELO y devuelve los P slots de primera ronda (null = pase directo para los cabezas de serie)
  function seededBracket(list, map) {
    const N = list.length;
    const P = Math.pow(2, Math.ceil(Math.log2(Math.max(2, N))));
    const ranked = list.slice().sort((a, b) => {
      const ra = getRating(map, a.name), rb = getRating(map, b.name);
      if (rb !== ra) return rb - ra;
      return String(a.name).localeCompare(String(b.name), 'es');
    });
    const order = bracketSeedSlots(P);
    const slots = order.map((seedNum) => {
      if (seedNum <= N) return Object.assign({}, ranked[seedNum - 1], { seed: seedNum });
      return null; // bye
    });
    return { P, slots, ranked };
  }

  // Gráfico SVG compacto de evolución del ELO
  function sparklineSVG(entry) {
    const hist = entry && Array.isArray(entry.history) ? entry.history : [];
    const pts = [START].concat(hist.map((h) => h.rating));
    const W = 420, H = 96, padX = 14, padY = 14;
    if (pts.length < 2) {
      return `<svg viewBox="0 0 ${W} ${H}" class="elo-svg" role="img" aria-label="Evolución ELO"><rect width="${W}" height="${H}" rx="10" fill="rgba(11,13,18,.65)"/><line x1="${padX}" y1="${H / 2}" x2="${W - padX}" y2="${H / 2}" stroke="rgba(255,216,107,.35)" stroke-dasharray="4 4"/><text x="${W / 2}" y="${H / 2 - 6}" text-anchor="middle" fill="#9aa6bf" font-size="12">ELO inicial: ${START} (sin historial todavía)</text></svg>`;
    }
    const mn = Math.min(...pts) - 15, mx = Math.max(...pts) + 15, span = Math.max(20, mx - mn);
    const xAt = (i) => padX + (i / (pts.length - 1)) * (W - padX * 2);
    const yAt = (v) => H - padY - ((v - mn) / span) * (H - padY * 2);
    const poly = pts.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
    const area = `${xAt(0).toFixed(1)},${H - padY} ${poly} ${xAt(pts.length - 1).toFixed(1)},${H - padY}`;
    const last = pts[pts.length - 1], ly = yAt(last), lx = xAt(pts.length - 1);
    const base1000 = yAt(START);
    return `<svg viewBox="0 0 ${W} ${H}" class="elo-svg" role="img" aria-label="Evolución ELO">
      <defs><linearGradient id="elog" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffd86b" stop-opacity=".35"/><stop offset="100%" stop-color="#ffd86b" stop-opacity="0"/></linearGradient></defs>
      <rect width="${W}" height="${H}" rx="10" fill="rgba(11,13,18,.65)"/>
      <line x1="${padX}" y1="${base1000.toFixed(1)}" x2="${W - padX}" y2="${base1000.toFixed(1)}" stroke="rgba(255,255,255,.14)" stroke-dasharray="4 4"/>
      <polygon points="${area}" fill="url(#elog)"/>
      <polyline points="${poly}" fill="none" stroke="#ffd86b" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="4" fill="#ffd86b" stroke="#0b0d12" stroke-width="1.5"/>
      <text x="${padX}" y="13" fill="#9aa6bf" font-size="10">Máx ${Math.round(Math.max(...pts))}</text>
      <text x="${W - padX}" y="13" text-anchor="end" fill="#ffd86b" font-size="11" font-weight="700">Actual ${Math.round(last)}</text>
    </svg>`;
  }

  return { START, K, KO_MULT, normName, ensure, getRating, updateElo, backfillElo, bracketSeedSlots, seededBracket, sparklineSVG };
});

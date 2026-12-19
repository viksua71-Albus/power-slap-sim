/* Power Slap Sim — motor de simulación (sin dependencias, sin DOM).
   Modelo físico aproximado y con fines de entretenimiento. NO es consejo médico. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PSim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const logistic = (x) => 1 / (1 + Math.exp(-x));
  // Función de distribución normal estándar (aprox. Abramowitz-Stegun)
  function Phi(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const d = 0.3989423 * Math.exp(-z * z / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  }

  function hashSeed(s) {
    if (typeof s === 'number' && isFinite(s)) return (s >>> 0) || 1;
    let h = 2166136261 >>> 0;
    s = String(s);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h || 1;
  }
  function makeRng(seed) {
    let a = hashSeed(seed);
    const r = function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.normal = () => { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    r.chance = (p) => r() < p;
    r.range = (a, b) => a + (b - a) * r();
    r.int = (a, b) => Math.floor(a + (b - a + 1) * r());
    r.pick = (arr) => arr[Math.floor(r() * arr.length)];
    return r;
  }

  const LIMITS = {
    age: [14, 90, 28], height: [100, 250, 175], weight: [30, 300, 75], bodyFat: [3, 60, 18],
    neck: [28, 56, 37], reach: [55, 95, 72], handLen: [15, 24, 19], hand: [1, 10, 5],
    exp: [1, 5, 3], chin: [1, 10, 5]
  };
  const EXP_LABELS = ['', 'Novato', 'Amateur', 'Semiprofesional', 'Profesional', 'Élite'];

  function normalize(f) {
    const o = {
      name: String(f.name || 'Sin nombre').trim().slice(0, 200) || 'Sin nombre',
      sex: f.sex === 'F' ? 'F' : 'M',
      dom: f.dom === 'I' ? 'I' : 'D',
      skin: clamp(Math.round(isFinite(+f.skin) && f.skin !== '' && f.skin != null ? +f.skin : 2), 0, 5)
    };
    Object.keys(LIMITS).forEach((k) => {
      let v = parseFloat(f[k]);
      if (!isFinite(v)) v = LIMITS[k][2];
      o[k] = clamp(v, LIMITS[k][0], LIMITS[k][1]);
    });
    // v3: cuello, brazo y mano siempre calculados a partir de sexo, altura y peso
    const an = anthro(o.sex, o.height, o.weight);
    if (an) DERIVED.forEach((k) => { o[k] = an[k]; });
    o.exp = Math.round(o.exp); o.hand = Math.round(o.hand); o.chin = Math.round(o.chin); o.age = Math.round(o.age);
    return o;
  }

  /* Antropometría calculada (v3): cuello, longitud de brazo y largo de mano a partir de sexo + altura + peso.
     - Longitud de brazo (acromion → punta del dedo medio): ANSUR II (2012): 78,6/175,5 = 44,8 % (H), 72,0/162,6 = 44,3 % (M).
     - Largo de mano: ≈ 10,8 % (H) / 10,6 % (F) de la estatura (proporciones ANSUR/Drillis-Contini, ~11 %).
     - Perímetro de cuello: regresión inversa de Frontiers Public Health 2025 (IMC = −25,021 + 1,343·cuello H; IMC = −17,940 + 1,234·cuello M),
       con escala alométrica por estatura (cuello ∝ estatura^0,33 a igual IMC) y compresión suave del IMC en valores extremos
       para que siga siendo plausible en todo el rango de entrada. */
  const ANTHRO = {
    arm: { M: 78.6 / 175.5, F: 72.0 / 162.6 },
    hand: { M: 0.108, F: 0.106 },
    neck: { M: { a: 25.021, b: 1.343, refH: 175.6, max: 56 }, F: { a: 17.94, b: 1.234, refH: 162.9, max: 50 } },
    bmiKnee: 32, bmiSlope: 0.45
  };
  const r1 = (x) => Math.round(x * 10) / 10;
  function anthro(sex, height, weight) {
    const sx = sex === 'F' ? 'F' : 'M';
    const h = parseFloat(height), w = parseFloat(weight);
    if (!isFinite(h) || !isFinite(w) || h < LIMITS.height[0] || h > LIMITS.height[1] || w < LIMITS.weight[0] || w > LIMITS.weight[1]) return null;
    const bmi = w / Math.pow(h / 100, 2);
    const bmiEff = bmi <= ANTHRO.bmiKnee ? bmi : ANTHRO.bmiKnee + ANTHRO.bmiSlope * (bmi - ANTHRO.bmiKnee);
    const nk = ANTHRO.neck[sx];
    let neck = (nk.a + bmiEff) / nk.b * Math.pow(h / nk.refH, 0.33);
    neck = clamp(neck, 27, nk.max);
    return { neck: r1(neck), reach: r1(h * ANTHRO.arm[sx]), handLen: r1(h * ANTHRO.hand[sx]), bmi: r1(bmi) };
  }
  const DERIVED = ['neck', 'reach', 'handLen'];

  // Magnitudes derivadas de los datos físicos introducidos (sin bonus por sexo)
  function derive(f) {
    const bf = f.bodyFat / 100;
    const lean = f.weight * (1 - bf);
    const headMass = clamp(3.9 + 0.012 * (f.weight - 60), 3.7, 5.4);
    const neckArea = f.neck * f.neck / (4 * Math.PI);
    const leanFac = clamp(1 - 0.8 * (bf - 0.15), 0.7, 1.1);
    const neckStr = (neckArea * leanFac / 115) * (0.92 + 0.03 * f.exp);
    const handArea = (f.handLen * 0.45) * (f.handLen * 0.42);
    const mEff = 0.058 * lean + 0.5;
    const ageF = f.age < 22 ? 0.96 + 0.01 * (f.age - 18) : f.age <= 32 ? 1 : Math.max(0.7, 1 - 0.007 * (f.age - 32));
    const baseSpeed = 8.6 * Math.pow(f.reach / 75, 0.9) * (0.80 + 0.045 * f.hand) *
      Math.pow(lean / 62, 0.22) * (0.84 + 0.06 * f.exp) * ageF;
    const chinF = 0.7 + 0.06 * f.chin;
    const ageRes = f.age <= 35 ? 1 : Math.max(0.7, 1 - 0.006 * (f.age - 35));
    return {
      lean, headMass, neckArea, neckStr, handArea, mEff, ageF, baseSpeed, chinF, ageRes,
      thr: chinF * ageRes, brace: 0.8 + 0.06 * f.exp,
      bmi: f.weight / Math.pow(f.height / 100, 2)
    };
  }

  const LOCS = [
    { id: 'mejilla', label: 'mejilla', r: 0.085, jaw: 1.0, ear: 0.05, lac: 0.9 },
    { id: 'mandibula', label: 'mandíbula', r: 0.105, jaw: 1.6, ear: 0.05, lac: 1.0 },
    { id: 'oido', label: 'oído / sien', r: 0.080, jaw: 0.9, ear: 1.0, lac: 0.4 },
    { id: 'boca', label: 'boca / labios', r: 0.075, jaw: 1.15, ear: 0.05, lac: 2.2 }
  ];
  function pickLoc(rng, striker) {
    const pc = 0.45 + 0.05 * striker.f.exp;
    const rest = 1 - pc;
    const w = [pc, rest * 0.30, rest * 0.38, rest * 0.32];
    let u = rng(), acc = 0;
    for (let i = 0; i < 4; i++) { acc += w[i]; if (u < acc) return LOCS[i]; }
    return LOCS[0];
  }

  // Física de un impacto. S = golpeador, R = receptor (objetos de estado)
  function physics(S, R, o) {
    const sd = 1 - 0.10 * (o.dmgS || 0) / 100;
    const v = S.d.baseSpeed * o.speedF * sd * (o.club ? 1.10 : 1) * (o.step ? 1.06 : 1);
    const nk = R.d.neckStr * o.brace;
    const headEff = R.d.headMass * (1 + 0.75 * nk);
    const mH = headEff + 0.01 * R.f.weight * nk;
    const mu = S.d.mEff * mH / (S.d.mEff + mH);
    const J = mu * 1.1 * v;                                   // impulso (N·s)
    const dt = (0.014 + 0.012 * R.f.bodyFat / 100) * o.dtN;   // tiempo de contacto (s)
    const F = 1.57 * J / dt;                                  // fuerza pico (pulso semisinusoidal)
    const aLin = (F / headEff) / 9.81 * 0.80;                 // g
    const I = R.d.headMass * 0.0144 + 0.02;
    const alpha = F * o.loc.r / I / (1 + 0.75 * nk);          // rad/s²
    const pressure = F / (S.d.handArea * 1e-4) / 1000;        // kPa
    const c = 0.5 * aLin / 52 + 0.5 * alpha / 3100;
    const thr = R.d.thr * (1 - 0.4 * (o.dmgR || 0) / 100);
    return { v, F, aLin, alpha, pressure, c, ceff: c / thr, nk, J, dt };
  }

  function newState(raw, init) {
    const f = normalize(raw);
    init = init || {};
    const n0 = (v, m) => clamp(+v || 0, 0, m);
    const st = {
      f, d: derive(f), damage: n0(init.damage, 90), noConc: 1, fouls: 0,
      tis: { izquierda: n0(init.tisL, 3), derecha: n0(init.tisR, 3) },
      ear: { izquierda: n0(init.earL, 3), derecha: n0(init.earR, 3) },
      slapsThrown: 0, slapsTaken: 0, hist: [],
      inj: { lacSide: null, lacLoc: null, tmjSide: null, lacMax: 0, eardrum: false, tinnitus: 0, tmj: 0, fracture: false, dental: 0, cervMax: 0, cervHits: 0, disorient: 0, balance: 0, loc: false, fencing: false, concEvents: 0 },
      maxF: 0, maxG: 0, maxAlpha: 0, sumF: 0, maxRisk: 0
    };
    st.init = { damage: st.damage, tisL: st.tis.izquierda, tisR: st.tis.derecha, earL: st.ear.izquierda, earR: st.ear.derecha };
    Object.defineProperty(st, 'tissue', { get() { return Math.max(this.tis.izquierda, this.tis.derecha); } });
    return st;
  }

  const BRUISE = ['Sin marca visible', 'Enrojecimiento leve', 'Hematoma moderado', 'Hematoma extenso'];
  const SWELL = ['Sin inflamación', 'Inflamación leve', 'Inflamación moderada', 'Inflamación severa (ojo casi cerrado)'];
  const LAC = ['Sin heridas', 'Erosión superficial', 'Corte en labio/mejilla (sangra)', 'Herida profunda (requiere sutura)'];
  const CERV = ['Sin molestias', 'Tensión muscular leve', 'Esguince cervical moderado', 'Lesión cervical severa (imagen urgente)'];
  const grade = (v, th) => v >= th[2] ? 3 : v >= th[1] ? 2 : v >= th[0] ? 1 : 0;

  // Informe médico de una cachetada
  function medical(S, R, ph, o, rng) {
    const loc = o.loc;
    const ceff = ph.ceff;
    const s = ceff + 0.12 * rng.normal();   // latente de gravedad (comparte ruido entre síntomas)
    const concRisk = 100 * logistic(5 * (ceff - 1.0));
    const locRisk = 100 * (1 - Phi((1.20 - ceff) / 0.12));
    const disorient = s > 0.72, balance = s > 0.88, loc_ = s > 1.20;
    const fencing = loc_ && rng.chance(clamp(0.45 + 0.4 * (s - 1.2), 0.3, 0.9));

    // Tejidos blandos (acumulativos)
    const side = o.side || 'izquierda';
    const inc = ph.pressure / 1500 * (0.8 + R.f.bodyFat / 100);
    R.tis[side] += inc * rng.range(0.8, 1.2) * (loc.id === 'oido' ? 0.6 : 1);
    if (loc.id === 'oido') R.ear[side] += inc * rng.range(1.0, 1.5);
    const tSide = R.tis[side];
    const bruise = grade(tSide, [0.12, 0.5, 1.1]);
    const swell = grade(tSide * (0.8 + R.f.bodyFat / 100), [0.15, 0.6, 1.2]);
    const lacRisk = clamp(0.02 + 0.12 * Math.pow(ph.F / 5000, 2) * loc.lac + 0.03 * tSide, 0, 0.7);
    let lac = 0;
    if (rng.chance(lacRisk)) lac = ph.F > 6500 ? 3 : ph.F > 4200 ? 2 : (rng.chance(0.5) ? 2 : 1);
    if (lac === 3 && !rng.chance(0.5)) lac = 2;
    const earRisk = clamp((ph.F - 3500) / 25000, 0, 0.12) * (loc.ear >= 1 ? 1 : 0.05);
    const eardrum = rng.chance(earRisk);
    const tinnitus = loc.ear >= 1 ? rng.chance(clamp(0.25 + 0.5 * ceff, 0.2, 0.9)) : false;

    // Mandíbula / ATM / dientes
    const jawLoad = ph.F * loc.jaw / (5000 * (0.8 + 0.04 * R.f.chin) * (1 + 0.1 * (R.d.neckStr - 1)));
    const tmjRisk = 100 * logistic(5 * (jawLoad - 1.2));
    const fractRisk = 100 * logistic(8 * (jawLoad - 1.95));
    const fracture = rng.chance(fractRisk / 100);
    const tmj = fracture ? 3 : rng.chance(tmjRisk / 100) ? (rng.chance(0.3) ? 2 : 1) : 0;
    const dentalRisk = clamp(tmjRisk * 0.55 * (loc.id === 'boca' ? 1.6 : loc.id === 'mandibula' ? 1.1 : 0.6), 0, 95);
    const dental = rng.chance(dentalRisk / 100) ? (rng.chance(0.25) ? 2 : 1) : 0;

    // Columna cervical
    const cervRatio = (ph.aLin / 52) * (0.5 + 0.5 * ph.alpha / 3100) / (R.d.neckStr * (0.85 + 0.15 * o.brace)) * (1 + 0.3 * R.damage / 100);
    const cerv = grade(cervRatio, [0.55, 1.2, 1.9]);

    // Daño acumulado
    const dmgInc = Math.min(100 - R.damage, 9 * Math.pow(Math.max(ceff, 0), 1.6) + (loc_ ? 25 : 0) + (fracture ? 10 : 0));
    R.damage = clamp(R.damage + dmgInc, 0, 100);
    R.noConc *= (1 - concRisk / 100);

    // Recuperación
    let ringRec = 0;
    if (loc_) ringRec = 60 + Math.round(rng.range(10, 60));
    else if (s >= 0.65) ringRec = 4 + 38 * Math.pow(clamp((s - 0.65) / 0.7, 0, 1.5), 1.4) + (balance ? 3 : 0) + rng.range(-2, 2);
    else ringRec = rng.range(1, 4);
    ringRec = Math.max(1, Math.round(ringRec));
    const clinDays = clamp(0.2 + 16 * Math.pow(Math.max(0, ceff - 0.45), 1.4) * (1 + R.damage / 100), 0, 60);

    // Actualiza lesiones acumuladas
    const I = R.inj;
    if (disorient) I.disorient++; if (balance) I.balance++;
    if (loc_) I.loc = true; if (fencing) I.fencing = true;
    if (disorient || loc_) I.concEvents++;
    if (lac > 0 && lac >= I.lacMax) { I.lacSide = side; I.lacLoc = loc.id === 'boca' ? 'labio' : 'mejilla'; }
    I.lacMax = Math.max(I.lacMax, lac); if (eardrum) { I.eardrum = true; I.eardrumSide = side; } if (tinnitus) I.tinnitus++;
    if (tmj > I.tmj) I.tmjSide = side;
    I.tmj = Math.max(I.tmj, tmj); if (fracture) I.fracture = true; I.dental = Math.max(I.dental, dental);
    I.cervMax = Math.max(I.cervMax, cerv); if (cerv >= 1) I.cervHits++;

    return {
      side, force: ph.F, aLin: ph.aLin, alpha: ph.alpha, pressure: ph.pressure, handSpeed: ph.v, ceff,
      concRisk, locRisk, burden: 100 * (1 - R.noConc),
      symptoms: { disorient, balance, fencing, loc: loc_ },
      bruise, swell, lac, eardrum, earRisk: earRisk * 100, tinnitus,
      tmj, tmjRisk, fractRisk, fracture, dental, dentalRisk,
      cerv, cervRatio,
      dmgInc, dmg: R.damage, ringRec, clinDays, sev: s, tissue: R.tissue,
      bruiseTxt: BRUISE[bruise], swellTxt: SWELL[swell], lacTxt: LAC[lac], cervTxt: CERV[cerv]
    };
  }

  function nominalSlap(Sraw, Rraw) {
    const S = newState(Sraw), R = newState(Rraw);
    const ph = physics(S, R, { speedF: 1, brace: R.d.brace, dtN: 1, loc: LOCS[0], dmgS: 0, dmgR: 0 });
    return { force: ph.F, aLin: ph.aLin, alpha: ph.alpha, concRisk: 100 * logistic(5 * (ph.ceff - 1.0)), speed: ph.v, ceff: ph.ceff };
  }

  const ao = (f) => f.sex === 'F' ? 'a' : 'o';
  const fmt = (n, d = 0) => Number(n).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d });

  // Simulación completa
  function simulateFight(rawA, rawB, opts) {
    opts = opts || {};
    const rounds = opts.rounds === 5 ? 5 : 3;
    const seed = opts.seed != null && opts.seed !== '' ? opts.seed : Math.floor(Math.random() * 4294967295);
    const rng = makeRng(seed);
    const init = opts.init || [];
    const P = [newState(rawA, init[0]), newState(rawB, init[1])];
    const ev = [];
    const snap = () => ({ dmg: P.map((p) => p.damage), burden: P.map((p) => 100 * (1 - p.noConc)) });

    // Sorteo
    const winToss = rng() < 0.5 ? 0 : 1;
    const heads = rng() < 0.5;
    ev.push({
      type: 'toss', winner: winToss, heads, rounds,
      text: `Sorteo con moneda: sale ${heads ? 'cara' : 'cruz'}. ${P[winToss].f.name} gana el sorteo y golpeará primero.`,
      state: snap()
    });
    const order = [winToss, 1 - winToss];

    const roundEffects = []; // por ronda: efecto recibido por cada luchador
    const foulPts = [];      // deducciones por ronda
    let n = 0, ended = null;
    for (let r = 1; r <= rounds && !ended; r++) {
      const eff = [0, 0], effSym = [0, 0]; const ded = [0, 0];
      for (let k = 0; k < 2 && !ended; k++) {
        n++;
        const si = order[k], ri = 1 - si, S = P[si], R = P[ri];
        const fouls = [];
        const e = S.f.exp;
        const club = rng.chance(0.012 + (6 - e) * 0.008);
        const step = rng.chance(0.010 + (6 - e) * 0.006);
        const flinch = rng.chance(clamp(0.010 + (6 - e) * 0.007 + 0.03 * clamp(S.d.baseSpeed / 10, 0, 1.5) + R.damage * 0.0006, 0, 0.25));
        if (club) { S.fouls++; ded[si]++; fouls.push({ by: si, kind: 'clubbing', text: `Falta de ${S.f.name}: «clubbing» (golpe con el antebrazo/puño cerrado). −1 punto.` }); }
        if (step) { S.fouls++; ded[si]++; fouls.push({ by: si, kind: 'paso', text: `Falta de ${S.f.name}: paso ilegal al golpear. −1 punto.` }); }
        if (flinch) { R.fouls++; ded[ri]++; fouls.push({ by: ri, kind: 'flinch', text: `Falta de ${R.f.name}: se encoge/retira la cara («flinching») al recibir. −1 punto.` }); }

        const loc = pickLoc(rng, S);
        const windQ = clamp(1 + 0.06 * rng.normal(), 0.85, 1.15);
        const brace = clamp(R.d.brace + 0.1 * rng.normal(), 0.5, 1.2) * (flinch ? 0.6 : 1);
        const ph = physics(S, R, { speedF: windQ, brace, dtN: clamp(1 + 0.08 * rng.normal(), 0.8, 1.25), loc, club, step, dmgS: S.damage, dmgR: R.damage });
        const dmgBefore = R.damage;
        const side = S.f.dom === 'D' ? 'izquierda' : 'derecha'; // mano derecha golpea la mejilla izquierda del rival
        const rep = medical(S, R, ph, { loc, brace, side }, rng);
        S.slapsThrown++; R.slapsTaken++;
        S.maxF = Math.max(S.maxF, rep.force); S.maxG = Math.max(S.maxG, rep.aLin); S.maxAlpha = Math.max(S.maxAlpha, rep.alpha);
        S.sumF += rep.force; R.maxRisk = Math.max(R.maxRisk, rep.concRisk);
        const windTxt = windQ > 1.06 ? 'una preparación explosiva' : windQ < 0.94 ? 'una preparación algo titubeante' : 'una preparación firme';

        // Tiempo real: preparación del golpeador (máx. 30 s según reglamento)
        const setup = Math.round(clamp(11 + 4.5 * rng.normal() + (S.f.exp - 3) * 1.2 + S.damage / 25, 5, 28));
        const sym = rep.symptoms;
        // Revisión del médico de ring si el receptor está tocado
        const hurt = !sym.loc && (sym.disorient || sym.balance || rep.concRisk >= 45 || rep.lac >= 2 || rep.cerv >= 2 || rep.eardrum || rep.fracture || rep.tmj >= 2);
        let check = null;
        if (hurt) {
          const sv = rep.sev;
          const eyesOk = sv + 0.10 * rng.normal() <= 1.06;
          const balOk = !(sym.balance && sv > 0.98 && rng.chance(0.7)) && sv + 0.08 * rng.normal() <= 1.12;
          const qOk = sv + 0.10 * rng.normal() <= 1.12;
          const Q = rng.pick([['¿Dónde estás?', 'en el ring'], ['¿En qué ronda estamos?', 'ronda ' + r], ['¿Cómo te llamas?', R.f.name.split(' ')[0]], ['¿Quién te ha golpeado?', S.f.name.split(' ')[0]]]);
          const items = [
            { k: 'ojos', label: 'Seguimiento ocular', ok: eyesOk, txt: eyesOk ? 'Sigue la luz con ambos ojos sin nistagmo.' : 'Le cuesta seguir el dedo; mirada lenta/nistagmo.' },
            { k: 'equilibrio', label: 'Equilibrio (tándem)', ok: balOk, txt: balOk ? 'Mantiene el equilibrio con los ojos cerrados.' : 'Se tambalea al caminar en línea.' },
            { k: 'preguntas', label: 'Preguntas de orientación', ok: qOk, txt: qOk ? `${Q[0]} → «${Q[1]}». Correcto.` : `${Q[0]} → duda y responde de forma confusa.` }
          ];
          const extra = rep.eardrum ? 'Sangrado/dolor en el oído.' : rep.fracture ? 'Dolor y deformidad mandibular.' : rep.lac === 3 ? 'Herida profunda sangrante.' : rep.cerv === 3 ? 'Dolor cervical intenso.' : rep.lac === 2 ? 'Corte en el labio/mejilla: se controla el sangrado.' : null;
          const fails = items.filter((x) => !x.ok).length;
          check = { items, extra, fails, dur: Math.round(clamp(Math.max(10, Math.min(rep.ringRec, 30) * 0.8) + 4 * rng(), 10, 27)), stop: false };
        }
        // Resultado
        let outcome = { kind: 'continue' };
        const doc = (check && check.fails >= 2) || rep.eardrum || rep.fracture || rep.lac === 3 || rep.cerv === 3 ||
          (sym.disorient && sym.balance && rep.ceff > 1.08) || R.damage >= 85 || (rep.concRisk >= 75 && sym.disorient);
        if (sym.loc) {
          if (club) outcome = { kind: 'DQ', winner: ri, text: `${S.f.name} deja KO a ${R.f.name} con un golpe ilegal (clubbing). Descalificación de ${S.f.name}.` };
          else outcome = { kind: 'KO', winner: si, text: `¡KO! ${R.f.name} pierde el conocimiento${sym.fencing ? ' y adopta la postura de esgrima' : ''}. ${S.f.name} gana por KO.` };
        } else if (doc) {
          const why = rep.eardrum ? 'sospecha de perforación timpánica' : rep.fracture ? 'sospecha de fractura mandibular' : rep.lac === 3 ? 'herida profunda' : rep.cerv === 3 ? 'lesión cervical severa' : check && check.fails >= 2 ? 'fallar la evaluación neurológica (' + check.fails + '/3 pruebas)' : 'signos de conmoción cerebral';
          if (check) check.stop = true;
          outcome = { kind: 'TKO_DOC', winner: si, text: `El médico detiene el combate por ${why}. ${S.f.name} gana por TKO (parada médica).` };
        } else if (rep.ringRec > 30) {
          outcome = { kind: 'TKO_REC', winner: si, text: `${R.f.name} no se recupera en 30 s (≈${rep.ringRec} s). ${S.f.name} gana por TKO.` };
        } else if (S.fouls >= 3) {
          outcome = { kind: 'DQ', winner: ri, text: `${S.f.name} acumula 3 faltas y es descalificad${ao(S.f)}.` };
        } else if (R.fouls >= 3) {
          outcome = { kind: 'DQ', winner: si, text: `${R.f.name} acumula 3 faltas y es descalificad${ao(R.f)}.` };
        }

        // Fase de recuperación en tiempo real (ventana de 30 s)
        let recov = null;
        if (!sym.loc) {
          const stopAt = outcome.kind === 'TKO_DOC' ? (check ? check.dur : Math.min(Math.max(rep.ringRec, 8), 30)) : null;
          const end = stopAt != null ? stopAt : rep.ringRec > 30 ? 30 : Math.max(rep.ringRec, check ? check.dur : 0);
          recov = { window: 30, readyAt: rep.ringRec <= 30 && (stopAt == null || rep.ringRec <= stopAt) ? rep.ringRec : null, end, result: outcome.kind === 'TKO_DOC' ? 'doc' : outcome.kind === 'TKO_REC' ? 'tko' : 'ok' };
        }

        // Efecto percibido por los jueces
        eff[ri] = rep.ceff + (sym.disorient ? 0.18 : 0) + (sym.balance ? 0.25 : 0) + 0.004 * Math.min(rep.ringRec, 40) + (sym.loc ? 1 : 0);
        effSym[ri] = (sym.balance && rep.ringRec > 15) ? 1 : 0;

        let line;
        const nm = (x) => x.f.name;
        if (sym.loc) line = `${nm(R)} cae inconsciente`;
        else if (sym.balance) line = `${nm(R)} pierde el equilibrio${sym.disorient ? ' y queda desorientad' + ao(R.f) : ''}; se recupera en ≈${rep.ringRec} s`;
        else if (sym.disorient) line = `${nm(R)} queda desorientad${ao(R.f)} unos segundos (≈${rep.ringRec} s)`;
        else line = `${nm(R)} aguanta bien el golpe`;

        ev.push({
          type: 'slap', n, round: r, k, totalSlaps: rounds * 2, striker: si, receiver: ri, loc: loc.label, locId: loc.id,
          side, windQ, windTxt, brace, club, step, flinch, fouls, report: rep, setup, check, recov,
          headline: `${fmt(rep.force)} N · ${fmt(rep.aLin)} g · conmoción ${fmt(rep.concRisk)} %`,
          text: `${nm(S)} golpea a ${nm(R)} en ${loc.label} (${side}) tras ${windTxt}: ${line}.`,
          outcome, dmgBefore, state: snap()
        });
        if (outcome.kind !== 'continue') { ended = { si, ri, outcome, round: r }; }
      }
      roundEffects.push(eff); foulPts.push(ded);
      if (!ended) {
        // Tarjetas de los 3 jueces
        const cards = [];
        for (let j = 0; j < 3; j++) {
          const pj = [eff[0] + 0.07 * rng.normal(), eff[1] + 0.07 * rng.normal()]; // efecto percibido
          // eff[i] = efecto recibido por i; el que más daña gana la ronda
          const m = pj[1] - pj[0]; // >0: A (0) hirió más a B
          let a = 10, b = 10;
          const big = Math.abs(m) > 0.75 || ((m > 0 ? effSym[1] : effSym[0]) && Math.abs(m) > 0.4);
          if (m > 0.04) { a = 10; b = big ? 8 : 9; } else if (m < -0.04) { b = 10; a = big ? 8 : 9; }
          a -= ded[0]; b -= ded[1];
          cards.push([a, b]);
        }
        ev.push({ type: 'round', round: r, cards, ded, text: roundText(P, cards, r, ded), state: snap() });
      }
    }

    // Resultado final
    const tot = [0, 0]; const cardsAll = [[0, 0], [0, 0], [0, 0]];
    ev.filter((e) => e.type === 'round').forEach((e) => e.cards.forEach((c, j) => { cardsAll[j][0] += c[0]; cardsAll[j][1] += c[1]; tot[0] += c[0]; tot[1] += c[1]; }));
    let result;
    if (ended) {
      const o = ended.outcome;
      const method = o.kind === 'KO' ? 'KO' : o.kind === 'DQ' ? 'DQ' : 'TKO';
      result = { method, detail: o.kind, winner: o.winner, text: o.text, round: ended.round, slap: n };
    } else {
      const wins = cardsAll.map((c) => c[0] > c[1] ? 0 : c[1] > c[0] ? 1 : -1);
      const a = wins.filter((w) => w === 0).length, b = wins.filter((w) => w === 1).length;
      let winner = a > b ? 0 : b > a ? 1 : -1, kind;
      let tb = false;
      if (winner === -1 && opts.mustWin) { winner = P[0].damage < P[1].damage ? 0 : P[1].damage < P[0].damage ? 1 : (rng() < 0.5 ? 0 : 1); tb = true; }
      if (tb) kind = 'Desempate (menos daño recibido)';
      else if (winner === -1) kind = 'Empate';
      else if (Math.max(a, b) === 3) kind = 'Decisión unánime';
      else kind = (Math.min(a, b) === 1 && wins.includes(-1)) || (Math.min(a, b) === 0) ? 'Decisión mayoritaria' : 'Decisión dividida';
      const cs = cardsAll.map((c) => c.join('-')).join(', ');
      result = { method: kind, detail: 'decision', winner, round: rounds, slap: n, cards: cardsAll,
        text: winner === -1 ? `Combate empatado en las tarjetas (${cs}).` : `${P[winner].f.name} gana por ${kind.toLowerCase()} (${cs}).` };
    }
    result.totals = tot; result.cardsAll = cardsAll;
    const summary = P.map((p, i) => summarize(p, i, result));
    ev.push({ type: 'end', result, summary, state: snap(), text: result.text });
    return { events: ev, result, summary, seed, rounds, fighters: P.map((p) => p.f) };
  }

  function roundText(P, cards, r, ded) {
    const t = [0, 0]; cards.forEach((c) => { t[0] += c[0]; t[1] += c[1]; });
    const w = t[0] > t[1] ? P[0].f.name : t[1] > t[0] ? P[1].f.name : null;
    return `Ronda ${r}: ${cards.map((c) => c.join('-')).join(' · ')} — ${w ? 'la gana ' + w : 'ronda igualada'}.`;
  }

  // Resumen médico final y suspensión recomendada
  function summarize(p, i, result) {
    const I = p.inj;
    const notes = [];
    let days = 0;
    days += I.disorient * 4 + I.balance * 4;
    if (I.loc) { days += 45; notes.push('Pérdida de conciencia: neuroimagen (TAC/RM) y valoración neurológica antes de volver.'); }
    if (I.fencing) days += 5;
    days += p.damage * 0.35;
    if (I.eardrum) { days += 21; notes.push('Posible perforación timpánica: valoración otorrinolaringológica y audiometría.'); }
    if (I.fracture) { days += 60; notes.push('Sospecha de fractura mandibular: radiografía/TAC maxilofacial.'); }
    else if (I.tmj >= 1) { days += I.tmj === 2 ? 14 : 7; notes.push('Dolor/sobrecarga de la articulación temporomandibular: reposo y valoración.'); }
    if (I.dental >= 1) { days += I.dental === 2 ? 10 : 4; notes.push('Posible daño dental: revisión odontológica.'); }
    days += [0, 3, 7, 14][I.lacMax];
    if (I.lacMax >= 2) notes.push('Herida en labio/mejilla: limpieza, valorar sutura y profilaxis antitetánica.');
    days += [0, 0, 10, 30][I.cervMax];
    if (I.cervMax >= 2) notes.push('Estrés cervical significativo: valoración de columna cervical.');
    const stopped = result.detail === 'TKO_DOC' || result.detail === 'TKO_REC' || result.detail === 'KO' || result.detail === 'DQ';
    const received = p.slapsTaken > 0;
    if (result.winner !== i && stopped && result.detail !== 'DQ') days += 14;
    if (I.concEvents > 0) notes.push('Protocolo de retorno gradual (reposo cognitivo y físico, sin contacto hasta estar asintomátic' + (p.f.sex === 'F' ? 'a' : 'o') + ').');
    if (!received) days = 0; else days = Math.max(7, days);
    days = Math.round(Math.min(days, 365));
    const level = days >= 90 ? 'Muy alta' : days >= 45 ? 'Alta' : days >= 21 ? 'Media' : 'Baja';
    return {
      index: i, name: p.f.name, damage: p.damage, burden: 100 * (1 - p.noConc),
      slapsThrown: p.slapsThrown, slapsTaken: p.slapsTaken,
      maxForce: p.maxF, avgForce: p.slapsThrown ? p.sumF / p.slapsThrown : 0, maxG: p.maxG, maxAlpha: p.maxAlpha, maxRisk: p.maxRisk,
      bruise: BRUISE[grade(p.tissue, [0.12, 0.5, 1.1])], swell: SWELL[grade(p.tissue * (0.8 + p.f.bodyFat / 100), [0.15, 0.6, 1.2])],
      lac: LAC[I.lacMax], eardrum: I.eardrum, tinnitus: I.tinnitus, tmj: ['Sin afectación', 'Sobrecarga leve de ATM', 'Subluxación/dolor de ATM', 'Sospecha de fractura mandibular'][I.tmj],
      dental: ['Sin daño dental', 'Posible astillado dental', 'Posible luxación/avulsión dental'][I.dental],
      cerv: CERV[I.cervMax], inj: I, fouls: p.fouls,
      face: { before: faceOf(p, true), after: faceOf(p, false) },
      carry: { damage: p.damage, tisL: p.tis.izquierda, tisR: p.tis.derecha, earL: p.ear.izquierda, earR: p.ear.derecha },
      initDamage: p.init.damage,
      suspensionDays: days, suspensionLevel: level, notes
    };
  }

  // Estado visual de la cara (vista frontal) para el dibujo antes/después
  function faceOf(p, before) {
    const I = p.inj;
    const tL = before ? p.init.tisL : p.tis.izquierda, tR = before ? p.init.tisR : p.tis.derecha;
    const eL = before ? p.init.earL : p.ear.izquierda, eR = before ? p.init.earR : p.ear.derecha;
    const eye = (t, e) => (t + 0.5 * e >= 1.35 ? 2 : t + 0.5 * e >= 0.85 ? 1 : 0);
    const bf = p.f.bodyFat / 100;
    return {
      sex: p.f.sex, skin: p.f.skin, name: p.f.name, bf,
      tisL: tL, tisR: tR, earL: eL, earR: eR,
      bruiseL: grade(tL, [0.12, 0.5, 1.1]), bruiseR: grade(tR, [0.12, 0.5, 1.1]),
      swellL: grade(tL * (0.8 + bf), [0.15, 0.6, 1.2]), swellR: grade(tR * (0.8 + bf), [0.15, 0.6, 1.2]),
      eyeL: eye(tL, eL), eyeR: eye(tR, eR),
      lac: before ? 0 : I.lacMax, lacSide: I.lacSide, lacLoc: I.lacLoc,
      tmj: before ? 0 : I.tmj, tmjSide: I.tmjSide, dental: before ? 0 : I.dental,
      eardrum: !before && I.eardrum, eardrumSide: I.eardrumSide,
      dazed: !before && (I.concEvents > 0 || I.loc), ko: !before && I.loc, damage: before ? p.init.damage : p.damage
    };
  }

  return { simulateFight, faceOf, nominalSlap, normalize, derive, anthro, DERIVED, makeRng, LIMITS, EXP_LABELS, fmt, newState, physics, LOCS };
});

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
      dom: (f.dom === 'I' || f.hand === 'I') ? 'I' : 'D',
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
    o.mouthguard = (f.mouthguard === 'custom' || f.mouthguard === 'standard') ? f.mouthguard : (o.exp >= 4 ? 'custom' : 'standard');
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

  // Magnitudes derivadas de los datos físicos introducidos (sin bonus por sexo) + evolución de campamento v6.2
  function derive(f, train) {
    const tr = train || (f && f.train) || {};
    const tNeck = clamp(+tr.neck || 0, -3, 4);
    const tTech = clamp(+tr.tech || 0, -3, 4);
    const tPow = clamp(+tr.power || 0, -3, 4);
    const tChin = clamp(+tr.chin || 0, -3, 4);
    const tCard = clamp(+tr.cardio || 0, -3, 4);
    const bf = f.bodyFat / 100;
    const lean = f.weight * (1 - bf);
    const headMass = clamp(3.9 + 0.012 * (f.weight - 60), 3.7, 5.4);
    const neckArea = f.neck * f.neck / (4 * Math.PI);
    const leanFac = clamp(1 - 0.8 * (bf - 0.15), 0.7, 1.1);
    const neckStr = (neckArea * leanFac / 115) * (0.92 + 0.03 * f.exp) * (1 + tNeck * 0.045);
    const handArea = (f.handLen * 0.45) * (f.handLen * 0.42);
    const mEff = (0.058 * lean + 0.5) * (1 + tPow * 0.015);
    const ageF = f.age < 22 ? 0.96 + 0.01 * (f.age - 18) : f.age <= 32 ? 1 : Math.max(0.7, 1 - 0.007 * (f.age - 32));
    const baseSpeed = 8.6 * Math.pow(f.reach / 75, 0.9) * (0.80 + 0.045 * f.hand) *
      Math.pow(lean / 62, 0.22) * (0.84 + 0.06 * f.exp) * ageF * (1 + tPow * 0.022);
    const chinF = (0.7 + 0.06 * f.chin) * (1 + tChin * 0.035);
    const ageRes = f.age <= 35 ? 1 : Math.max(0.7, 1 - 0.006 * (f.age - 35));
    return {
      lean, headMass, neckArea, neckStr, handArea, mEff, ageF, baseSpeed, chinF, ageRes,
      thr: chinF * ageRes, brace: 0.8 + 0.06 * f.exp + tTech * 0.022,
      techBonus: tTech * 0.028, cardioF: clamp(1 - tCard * 0.045, 0.78, 1.18),
      bmi: f.weight / Math.pow(f.height / 100, 2)
    };
  }

  const LOCS = [
    { id: 'mejilla', label: 'mejilla', r: 0.085, jaw: 1.0, ear: 0.05, lac: 0.9 },
    { id: 'mandibula', label: 'mandíbula', r: 0.105, jaw: 1.6, ear: 0.05, lac: 1.0 },
    { id: 'oido', label: 'oído / sien', r: 0.080, jaw: 0.9, ear: 1.0, lac: 0.4 },
    { id: 'boca', label: 'boca / labios', r: 0.075, jaw: 1.15, ear: 0.05, lac: 2.2 }
  ];
  function pickLoc(rng, striker, accBonus) {
    const pc = clamp(0.45 + 0.05 * striker.f.exp + (accBonus || 0), 0.35, 0.90);
    const rest = 1 - pc;
    const w = [pc, rest * 0.30, rest * 0.38, rest * 0.32];
    let u = rng(), acc = 0;
    for (let i = 0; i < 4; i++) { acc += w[i]; if (u < acc) return LOCS[i]; }
    return LOCS[0];
  }

  // Física de un impacto. S = golpeador, R = receptor (objetos de estado)
  function physics(S, R, o) {
    const armId = o.armStyle ? o.armStyle.id : null;
    const armSpd = armId === 'whip' ? 1.09 : armId === 'rigid' ? 0.93 : 1.0;
    const armMass = armId === 'whip' ? 0.91 : armId === 'rigid' ? 1.16 : 1.0;
    const sd = (1 - 0.10 * (o.dmgS || 0) / 100) * (o.wearF == null ? 1 : o.wearF);
    const v = S.d.baseSpeed * o.speedF * armSpd * sd * (o.club ? 1.10 : 1) * (o.step ? 1.06 : 1);
    const nk = R.d.neckStr * o.brace;
    const headEff = R.d.headMass * (1 + 0.75 * nk);
    const mH = headEff + 0.01 * R.f.weight * nk;
    const mEff = S.d.mEff * armMass;
    const mu = mEff * mH / (mEff + mH);
    const J = mu * 1.1 * v;                                   // impulso (N·s)
    const dt = (0.014 + 0.012 * R.f.bodyFat / 100) * o.dtN;   // tiempo de contacto (s)
    const contactF = o.contactTransF == null ? 1.0 : o.contactTransF;
    const F = 1.57 * J / dt * contactF;                       // fuerza pico (pulso semisinusoidal · superficie contacto)
    const biteF = (o.biteTransF == null ? 1.0 : o.biteTransF) * (o.weakSideTransF == null ? 1.0 : o.weakSideTransF);
    const aLin = (F / headEff) / 9.81 * 0.80 * (armId === 'rigid' ? 1.11 : armId === 'whip' ? 0.95 : 1.0) * biteF; // g
    const I = R.d.headMass * 0.0144 + 0.02;
    const alpha = F * o.loc.r / I / (1 + 0.75 * nk) * (armId === 'whip' ? 1.14 : armId === 'rigid' ? 0.94 : 1.0) * biteF; // rad/s²
    const pressure = F / (S.d.handArea * 1e-4) / 1000;        // kPa
    const c = 0.5 * aLin / 52 + 0.5 * alpha / 3100;
    const ci = o.chinInt == null ? 100 : clamp(o.chinInt, 0, 100);
    const chinF = ci < 40 ? (0.72 + 0.004 * ci) : ci < 65 ? (0.88 + 0.0048 * (ci - 40)) : 1.0;
    const hyd = o.hydration == null ? 100 : clamp(o.hydration, 55, 100);
    const hydF = hyd < 88 ? clamp(1 - (88 - hyd) * 0.0048, 0.84, 1.0) : 1.0;
    const ccl = clamp(+o.careerConcLoad || 0, 0, 100);
    const careerF = clamp(1 - ccl * 0.0028, 0.72, 1.0);
    const thr = R.d.thr * (1 - 0.4 * (o.dmgR || 0) / 100) * chinF * hydF * careerF;
    return { v, F, aLin, alpha, pressure, c, ceff: c / thr, nk, J, dt };
  }

  const DIVISIONS = [
    { id: 'pluma', label: 'Pluma', range: '< 70 kg', max: 70 },
    { id: 'ligero', label: 'Ligero', range: '70–77,9 kg', max: 78 },
    { id: 'welter', label: 'Wélter', range: '78–84,9 kg', max: 85 },
    { id: 'medio', label: 'Medio', range: '85–93,9 kg', max: 94 },
    { id: 'semipesado', label: 'Semipesado', range: '94–104,9 kg', max: 105 },
    { id: 'pesado', label: 'Pesado', range: '105–119,9 kg', max: 120 },
    { id: 'superpesado', label: 'Superpesado', range: '≥ 120 kg', max: Infinity }
  ];
  function weightDivision(weight) {
    const w = +weight || 0;
    for (let i = 0; i < DIVISIONS.length; i++) if (w < DIVISIONS[i].max) return DIVISIONS[i];
    return DIVISIONS[DIVISIONS.length - 1];
  }

  // v5.8: Corte de peso y deshidratación (Weight Cut) según proximidad al límite de división
  function computeWeightCut(f, rng) {
    const div = weightDivision(f.weight);
    const margin = isFinite(div.max) ? Math.max(0.1, div.max - f.weight) : 12;
    const cutPct = isFinite(div.max) ? clamp(margin <= 1.5 ? rng.range(5.0, 7.6) : margin <= 3.5 ? rng.range(3.0, 5.2) : margin <= 6.5 ? rng.range(1.2, 3.2) : rng.range(0.2, 1.4), 0, 8.5) : rng.range(0, 0.8);
    const dehydWeighIn = Math.round(clamp(cutPct * 5.8 + rng.range(-3, 5), 0, 48));
    const rehydPct = Math.round(clamp(rng.range(48, 92) - (cutPct >= 5.5 ? 10 : 0), 32, 96));
    const hydration = Math.round(clamp(100 - dehydWeighIn * (1 - rehydPct / 100), 62, 100));
    const label = hydration >= 92 ? 'Óptima' : hydration >= 83 ? 'Moderada' : hydration >= 74 ? 'Deshidratado' : 'Corte severo';
    return { divLabel: div.label, cutPct: Math.round(cutPct * 10) / 10, dehydWeighIn, rehydPct, hydration, label };
  }
  // v5.8: Error de medición de distancia (Range Finding)
  function chooseRangeFinding(S, rng) {
    const errP = clamp(0.08 + (S.damage / 260) + (S.handWear / 320) + (S.weakHandForced ? 0.14 : 0) + (S.groggy ? 0.13 : 0) + (Math.max(S.eyeSwellingL, S.eyeSwellingR) >= 55 ? 0.08 : 0) + (5 - S.f.exp) * 0.018, 0.05, 0.56);
    if (!rng.chance(errP)) return { id: 'clean', label: 'Medición limpia', short: 'distancia limpia', speedF: 1.0, clubMult: 1.0 };
    if (rng.chance(0.52)) return { id: 'short', label: 'GOLPE CORTO (punta de dedos)', short: 'golpe corto', speedF: 0.76, clubMult: 0.5 };
    return { id: 'long', label: 'GOLPE LARGO (base de la mano)', short: 'golpe largo', speedF: 1.03, clubMult: 2.35 };
  }
  function newState(raw, init) {
    const f = normalize(raw);
    init = init || {};
    const n0 = (v, m) => clamp(+v || 0, 0, m);
    const tr = init.train || (raw && raw.train) || { neck: 0, tech: 0, power: 0, chin: 0, cardio: 0 };
    const actFr = Array.isArray(init.activeFractures) ? init.activeFractures.slice() : [];
    const hasOrbitalSeq = actFr.some((x) => x && x.type === 'orbital');
    const hasMandibSeq = actFr.some((x) => x && x.type === 'mandibular');
    const st = {
      f, train: Object.assign({ neck: 0, tech: 0, power: 0, chin: 0, cardio: 0 }, tr),
      d: derive(f, tr), damage: n0(init.damage, 90), noConc: 1, fouls: 0, flinches: 0,
      tis: { izquierda: n0(init.tisL, 3), derecha: n0(init.tisR, 3) },
      ear: { izquierda: n0(init.earL, 3), derecha: n0(init.earR, 3) },
      sideDamage: { L: n0(init.sideDmgL, 100), R: n0(init.sideDmgR, 100) },
      sideInj: { L: { swelling: 0, bruise: 0, cut: 0, jaw: 0 }, R: { swelling: 0, bruise: 0, cut: 0, jaw: 0 } },
      slapsThrown: 0, slapsTaken: 0, hist: [], handWear: n0(init.handWear, 100), handInj: Math.round(n0(init.handInj, 3)), knockdowns: 0,
      chinIntegrity: init.chin != null ? clamp(+init.chin, 0, 100) : clamp(100 - n0(init.damage, 90) * 0.35, 25, 100),
      neckStability: init.neck != null ? clamp(+init.neck, 0, 100) : clamp(100 - n0(init.damage, 90) * 0.28, 30, 100),
      groggy: false, groggyPen: 0, groggyReason: '',
      adrenaline: null, adrenalineExposed: false,
      activeHand: f.dom, weakHandForced: false, weakHandRound: null,
      eyeSwellingL: n0(init.eyeSwL, 100), eyeSwellingR: n0(init.eyeSwR, 100),
      vestibularHits: 0, cornerStopped: false,
      cutSev: n0(init.cutSev, 100), cutZone: init.cutSev > 0 ? (init.cutZone || 'mejilla') : null, cutSide: init.cutSev > 0 ? (init.cutSide || null) : null, cutStitches: init.cutSev >= 78 ? 8 : init.cutSev >= 55 ? 5 : init.cutSev >= 28 ? 3 : 0, cutmanSaves: 0,
      mouthguard: f.mouthguard, mgDisplaced: false, mgDisplaceCount: 0,
      hydration: 100, weightCut: null, careerConcLoad: n0(init.careerConcLoad, 100),
      // v5.9: hombro del golpeador + lectura de patrones
      shoulder: init.shoulder == null ? 100 : clamp(+init.shoulder || 0, 0, 100), shoulderInj: 0, maxPowerSlaps: 0,
      patternHist: [], patternReads: 0, trajCount: { horizontal: 0, descending: 0, ascending: 0 },
      // v6.0: mecánica de brazo, mordida firme, secuela de KO, resbalones en lona
      bite: f.mouthguard === 'custom' ? 96 : 84,
      koFear: n0(init.koFear, 100),
      armStyleCount: { whip: 0, rigid: 0 }, matSlips: 0,
      // v6.2: SCAT previo, segundo impacto, fracturas concretas, superficie de contacto, lado débil
      scat: init.scat || null,
      scatBorderline: !!(init.scat && init.scat.borderline),
      secondImpact: false,
      activeFractures: actFr,
      orbitalSequela: hasOrbitalSeq,
      mandibularSequela: hasMandibSeq,
      weakSide: init.weakSide && init.weakSide.side ? Object.assign({}, init.weakSide) : null,
      contactCount: { palm: 0, fingers: 0, cupped: 0 },
      eyePokes: 0, eyePokeInj: 0,
      weakSideHitsTaken: 0, healthySideHitsTaken: 0,
      inj: { lacSide: null, lacLoc: null, tmjSide: null, lacMax: 0, eardrum: false, tinnitus: 0, tmj: 0, fracture: false, fractures: [], dental: 0, eyePoke: 0, secondImpact: false, cervMax: 0, cervHits: 0, disorient: 0, balance: 0, loc: false, fencing: false, concEvents: 0, facial: { cheekSwell: 0, eyeShut: 0, splitLip: 0, noseBleed: 0, jawBruise: 0, side: 'izquierda' } },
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
    const expF = o.adrenalineExposed ? 1.11 : 1.0;
    const ceff = ph.ceff * expF;
    const s = ceff + 0.12 * rng.normal();   // latente de gravedad (comparte ruido entre síntomas)
    const concRisk = 100 * logistic(5 * (ceff - 1.0));
    const locRisk = 100 * (1 - Phi((1.20 - ceff) / 0.12));
    // v5.7: Impacto en oído y equilibrio vestibular (Equilibrium Hit)
    const vestProb = loc.id === 'oido' ? clamp(0.28 + 0.34 * ceff + (ph.F - 2400) / 9000, 0.18, 0.82)
      : (loc.id === 'mandibula' && ph.alpha >= 2600) ? clamp(0.06 + (ph.alpha - 2600) / 14000, 0.04, 0.24) : 0;
    const vestibularHit = !!(vestProb > 0 && rng.chance(vestProb));
    if (vestibularHit) R.vestibularHits++;
    const disorient = s > 0.72 || (vestibularHit && rng.chance(0.55));
    const balance = s > 0.88 || vestibularHit;
    const loc_ = s > 1.20;
    const fencing = loc_ && rng.chance(clamp(0.45 + 0.4 * (s - 1.2), 0.3, 0.9));

    // Tejidos blandos (acumulativos)
    const side = o.side || 'izquierda';
    const inc = ph.pressure / 1500 * (0.8 + R.f.bodyFat / 100);
    R.tis[side] += inc * rng.range(0.8, 1.2) * (loc.id === 'oido' ? 0.6 : 1);
    if (loc.id === 'oido') R.ear[side] += inc * rng.range(1.0, 1.5);
    const tSide = R.tis[side];
    const bruise = grade(tSide, [0.12, 0.5, 1.1]);
    const swell = grade(tSide * (0.8 + R.f.bodyFat / 100), [0.15, 0.6, 1.2]);
    // v5.8: Cortes y sangrado (Lacerations, 0-100%) escalado por fuerza, zona, handWear e hinchazón previa
    const handWearS = (S && S.handWear) || 0;
    const prevSw = (side === 'izquierda' ? (R.eyeSwellingL || 0) : (R.eyeSwellingR || 0)) / 100;
    const cutProb = clamp(0.07 + 0.18 * Math.pow(ph.F / 4200, 1.7) * Math.max(0.65, loc.lac) + handWearS / 360 + prevSw * 0.22 + 0.04 * tSide + (R.cutSev > 0 && R.cutSide === side ? 0.28 : 0), 0.04, 0.84);
    const cutBefore = R.cutSev || 0;
    let cutOpened = false;
    if (rng.chance(cutProb)) {
      cutOpened = true;
      const incCut = (R.cutSev > 0 && R.cutSide === side ? rng.range(18, 34) : rng.range(24, 46)) * clamp(ph.F / 3400, 0.75, 1.45);
      R.cutSev = clamp(R.cutSev + incCut, 0, 100);
      if (!R.cutZone) {
        R.cutZone = loc.id === 'boca' ? 'labio' : (loc.id === 'mejilla' ? (rng.chance(0.52) ? 'ceja' : 'mejilla') : (rng.chance(0.45) ? 'labio' : 'mejilla'));
      }
      R.cutSide = side;
      R.cutStitches = Math.max(R.cutStitches, R.cutSev >= 78 ? 8 : R.cutSev >= 55 ? 5 : R.cutSev >= 28 ? 3 : 0);
    }
    const lac = R.cutSev >= 72 ? 3 : R.cutSev >= 38 ? 2 : (cutOpened || R.cutSev >= 18 ? 1 : 0);
    const contact = o.contact || { id: 'palm' };
    const weakMult = o.weakSideVulnMult || 1.0;
    const cuppedEarMult = contact.id === 'cupped' ? 3.8 : 1.0;
    const earRisk = clamp((ph.F - 2900) / 22000 * (loc.ear >= 1 ? 1 : 0.06) * cuppedEarMult * weakMult, 0, 0.42);
    const eardrum = rng.chance(earRisk);
    const tinnitus = (loc.ear >= 1 || contact.id === 'cupped') ? rng.chance(clamp(0.25 + 0.5 * ceff + (contact.id === 'cupped' ? 0.22 : 0), 0.2, 0.95)) : false;

    // v5.8 + v6.2: Protector bucal y fracturas faciales concretas (nasal, suelo de órbita, mandíbula, dental)
    const mgWasDisplaced = !!R.mgDisplaced;
    const mgAbsorb = mgWasDisplaced ? 1.32 : (R.mouthguard === 'custom' ? 0.78 : 1.0);
    const trajId = o.traj ? o.traj.id : 'horizontal';
    const mandibSeqF = R.mandibularSequela ? 1.24 : 1.0;
    const jawLoad = ph.F * loc.jaw * mgAbsorb * mandibSeqF * weakMult * (trajId === 'ascending' ? 1.34 : trajId === 'horizontal' ? 0.94 : 1.0) / (5000 * (0.8 + 0.04 * R.f.chin) * (1 + 0.1 * (R.d.neckStr - 1)));
    const tmjRisk = 100 * logistic(5 * (jawLoad - 1.2));
    const dentalRisk = clamp(tmjRisk * 0.55 * (mgWasDisplaced ? 1.45 : R.mouthguard === 'custom' ? 0.76 : 1.0) * (loc.id === 'boca' ? 1.6 : loc.id === 'mandibula' ? 1.1 : 0.6), 0, 95);
    const dental = rng.chance(dentalRisk / 100) ? (rng.chance(0.28) ? 2 : 1) : 0;

    // Probabilidades realistas de fractura facial concreta según zona (LOCS) y trayectoria
    const fForce = clamp((ph.F - 2400) / 3000, 0, 1.5);
    const pNasal = (loc.id === 'mejilla' || loc.id === 'boca') ? clamp(0.012 + 0.036 * fForce * (trajId === 'horizontal' ? 1.35 : trajId === 'descending' ? 1.2 : 0.7) * weakMult, 0, 0.14) : 0.002 * fForce;
    const pOrbital = (loc.id === 'mejilla') ? clamp(0.006 + 0.024 * fForce * (trajId === 'ascending' ? 1.5 : trajId === 'horizontal' ? 1.15 : 0.7) * weakMult, 0, 0.10) : (loc.id === 'oido' ? 0.003 * fForce : 0);
    const pMandib = (loc.id === 'mandibula') ? clamp(0.008 + 0.034 * Math.pow(Math.max(0, jawLoad - 0.65), 1.4) * (trajId === 'ascending' ? 1.4 : trajId === 'horizontal' ? 1.1 : 0.8), 0, 0.13) : (loc.id === 'mejilla' ? 0.003 * fForce : 0);
    const pDentalFr = dental >= 2 ? clamp(0.45 + (loc.id === 'boca' ? 0.25 : 0) + (mgWasDisplaced ? 0.2 : 0), 0, 0.85) : 0;
    // v6.2.1: calibración del riesgo de fractura (~0,6–1 % de las cachetadas en total)
    const qNasal = pNasal * 0.22, qDentalFr = pDentalFr * 0.17, qMandib = pMandib * 0.105, qOrbital = pOrbital * 0.055;
    const fractRisk = clamp((qNasal + qOrbital + qMandib + (dental >= 2 ? qDentalFr : 0)) * 100, 0, 65);
    let fractureObj = null;
    if (rng.chance(qMandib)) fractureObj = { type: 'mandibular', label: 'Fractura de mandíbula', short: 'Mandíbula', side, days: 75, sequela: 'reduce mordida firme y resistencia de mandíbula' };
    else if (rng.chance(qOrbital)) fractureObj = { type: 'orbital', label: 'Fractura de suelo de órbita', short: 'Suelo de órbita', side, days: 55, sequela: 'reduce visión periférica y lectura de patrón' };
    else if (rng.chance(qNasal)) fractureObj = { type: 'nasal', label: 'Fractura nasal', short: 'Nasal', side, days: 28, sequela: 'hemorragia nasal y sensibilidad facial' };
    else if (qDentalFr > 0 && rng.chance(qDentalFr)) fractureObj = { type: 'dental', label: 'Fractura dental', short: 'Dental', side, days: 14, sequela: 'sensibilidad dental al morder el protector' };
    const fracture = !!fractureObj;
    const tmj = (fractureObj && fractureObj.type === 'mandibular') ? 3 : rng.chance(tmjRisk / 100) ? (rng.chance(0.3) ? 2 : 1) : 0;
    const mgDispProb = (ph.F >= 2900 || loc.id === 'mandibula' || loc.id === 'boca') ? clamp(((ph.F - 2400) / 5200) * (R.mouthguard === 'custom' ? 0.45 : 0.85) * (loc.id === 'mandibula' || loc.id === 'boca' ? 1.35 : 0.8), 0.04, 0.52) : 0;
    const mgDisplacedNow = !!(mgDispProb > 0 && rng.chance(mgDispProb));
    let mgPauseSec = 0;
    if (mgDisplacedNow) {
      R.mgDisplaceCount++;
      if (rng.chance(0.55)) { mgPauseSec = rng.int(4, 9); R.mgDisplaced = false; }
      else { R.mgDisplaced = true; }
    } else if (mgWasDisplaced) {
      R.mgDisplaced = false;
    }

    // v5.7: Fatiga real de cuello (Neck Stability, 100% -> 0%) y riesgo de esguince cervical
    const neckBefore = R.neckStability == null ? 100 : R.neckStability;
    const neckCircF = clamp(42 / Math.max(32, R.f.neck || 40), 0.78, 1.28);
    const tenseTax = o.stance && o.stance.id === 'tense' ? 1.28 : 0.92;
    const trajNeckF = o.traj ? (o.traj.id === 'descending' ? 1.42 : o.traj.id === 'ascending' ? 0.92 : 1.0) : 1.0;
    const neckLoss = clamp((ph.alpha / 145 + ph.aLin * 0.18) * neckCircF * tenseTax * trajNeckF * (R.d.cardioF || 1.0), 3, 36);
    R.neckStability = clamp(neckBefore - neckLoss, 0, 100);
    const neckFatigueMult = 1 + (100 - R.neckStability) / 140;
    // Columna cervical
    const cervRatio = (ph.aLin / 52) * (0.5 + 0.5 * ph.alpha / 3100) / (R.d.neckStr * (0.85 + 0.15 * o.brace)) * (1 + 0.3 * R.damage / 100) * neckFatigueMult * (o.traj && o.traj.id === 'descending' ? 1.3 : 1.0);
    const cerv = grade(cervRatio, [0.55, 1.2, 1.9]);

    // v5.6: Degradación real de mandíbula (Chin Integrity, 100% -> 0%)
    const chinBefore = R.chinIntegrity;
    const hydTax = R.hydration < 86 ? (1 + (86 - R.hydration) / 140) : 1.0;
    const chinLoss = clamp((ph.aLin * 0.24 + ph.F / 420) * (o.traj && o.traj.id === 'ascending' ? 1.3 : 1.0) * (loc.id === 'mandibula' ? 1.42 : 0.92) * (1.15 - 0.03 * R.f.chin) * (R.mouthguard === 'custom' && !mgWasDisplaced ? 0.92 : 1.0) * hydTax * (R.mandibularSequela ? 1.25 : 1.0), 2, 34);
    R.chinIntegrity = clamp(R.chinIntegrity - chinLoss, 0, 100);
    // v5.6: Inflamación progresiva del ojo (Eye Swelling, 0-100%) en el lado real impactado
    const eyeKey = side === 'izquierda' ? 'eyeSwellingL' : 'eyeSwellingR';
    const eyePokeInj = !!o.eyePoke;
    const eyeInc = ((loc.id === 'mejilla' ? 1.38 : loc.id === 'oido' ? 0.96 : 0.44) * (ph.pressure / 128 + ph.F / 315) * rng.range(0.86, 1.20) * weakMult) + (eyePokeInj ? rng.range(24, 40) : 0);
    R[eyeKey] = clamp((R[eyeKey] || 0) + eyeInc, 0, 100);
    if (eyePokeInj) { R.eyePokeInj++; R.inj.eyePoke = (R.inj.eyePoke || 0) + 1; }
    // v6.2: Síndrome de segundo impacto (muy raro pero gravísimo si pelea con cerebro sin recuperar)
    const sisEligible = !!(R.scatBorderline || (R.inj.concEvents >= 1 && R.careerConcLoad >= 50));
    // v6.2.1: ~0,5–1 % de los combates con SCAT justo
    const sisProb = R.scatBorderline ? (ph.aLin >= 16 || ceff >= 0.40 ? 0.075 * clamp(0.032 + Math.max(0, ceff - 0.40) * 0.045, 0.03, 0.09) : 0)
      : (sisEligible && (ph.aLin >= 24 || ceff >= 0.65) ? 0.00002 : 0);
    const secondImpact = !!(sisProb > 0 && rng.chance(sisProb));
    if (secondImpact) { R.secondImpact = true; R.inj.secondImpact = true; }
    // Daño acumulado
    let dmgInc = Math.min(100 - R.damage, (9 * Math.pow(Math.max(ceff, 0), 1.6) * weakMult) + (loc_ ? 25 : 0) + (fracture ? 10 : 0));
    if (secondImpact) dmgInc = Math.min(100 - R.damage, Math.max(dmgInc * 2.6, 52));
    R.damage = clamp(R.damage + dmgInc, 0, 100);
    const sk = side === 'izquierda' ? 'L' : 'R';
    R.sideDamage[sk] = clamp((R.sideDamage[sk] || 0) + dmgInc, 0, 100);
    const siObj = R.sideInj[sk];
    siObj.swelling = Math.max(siObj.swelling, swell);
    siObj.bruise = Math.max(siObj.bruise, bruise);
    siObj.cut = Math.max(siObj.cut, lac);
    siObj.jaw = Math.max(siObj.jaw, tmj);
    R.noConc *= (1 - concRisk / 100);

    // Recuperación
    let ringRec = 0;
    if (loc_) ringRec = 65 + Math.round(rng.range(10, 55));
    else if (s >= 0.62) ringRec = 6 + 52 * Math.pow(clamp((s - 0.62) / 0.62, 0, 1.4), 1.35) + (balance ? 8 : 0) + rng.range(-2, 4);
    else ringRec = rng.range(2, 6);
    ringRec = Math.max(1, Math.round(ringRec + mgPauseSec));
    const clinDays = clamp(0.2 + 16 * Math.pow(Math.max(0, ceff - 0.45), 1.4) * (1 + R.damage / 100), 0, 60);

    // Actualiza lesiones acumuladas
    const I = R.inj;
    if (disorient) I.disorient++; if (balance) I.balance++;
    if (loc_) I.loc = true; if (fencing) I.fencing = true;
    if (disorient || loc_) I.concEvents++;
    if (lac > 0 && lac >= I.lacMax) { I.lacSide = side; I.lacLoc = loc.id === 'boca' ? 'labio' : 'mejilla'; }
    I.lacMax = Math.max(I.lacMax, lac); if (eardrum) { I.eardrum = true; I.eardrumSide = side; } if (tinnitus) I.tinnitus++;
    if (tmj > I.tmj) I.tmjSide = side;
    I.tmj = Math.max(I.tmj, tmj);
    if (fractureObj) {
      I.fracture = true;
      I.fractures = I.fractures || [];
      if (!I.fractures.some((x) => x.type === fractureObj.type && x.side === fractureObj.side)) I.fractures.push(fractureObj);
      if (fractureObj.type === 'orbital') R.orbitalSequela = true;
      if (fractureObj.type === 'mandibular') R.mandibularSequela = true;
    }
    I.dental = Math.max(I.dental, dental);
    I.cervMax = Math.max(I.cervMax, cerv); if (cerv >= 1) I.cervHits++;

    // v5.1: lesiones faciales específicas acumuladas durante el combate
    const F = I.facial || (I.facial = { cheekSwell: 0, eyeShut: 0, splitLip: 0, noseBleed: 0, jawBruise: 0, side });
    F.side = side;
    if (swell >= 1 || ph.F >= 2600) F.cheekSwell = Math.max(F.cheekSwell, Math.min(3, Math.max(swell, ph.F >= 4200 ? 3 : ph.F >= 3300 ? 2 : 1)));
    if (R[eyeKey] >= 85 || swell >= 2 || (ph.F >= 3600 && rng.chance(0.32)) || (R.tissue >= 1.15 && rng.chance(0.45))) F.eyeShut = Math.max(F.eyeShut, (R[eyeKey] >= 85 || swell >= 3 || R.tissue >= 1.45) ? 2 : 1);
    else if (R[eyeKey] >= 55) F.eyeShut = Math.max(F.eyeShut, 1);
    if ((lac >= 1 && I.lacLoc === 'labio') || (ph.F >= 3400 && rng.chance(0.28))) F.splitLip = Math.max(F.splitLip, lac >= 2 || ph.F >= 4400 ? 2 : 1);
    if (ph.aLin >= 32 || (ph.F >= 3500 && rng.chance(0.30))) F.noseBleed = Math.max(F.noseBleed, ph.aLin >= 46 || ph.F >= 4600 ? 2 : 1);
    if (tmj >= 1 || ph.F >= 3200 && rng.chance(0.35)) F.jawBruise = Math.max(F.jawBruise, tmj >= 2 || ph.F >= 4300 ? 2 : 1);
    const facialTags = [];
    if (F.cheekSwell) facialTags.push('Pómulo inflamado');
    if (F.eyeShut) facialTags.push(F.eyeShut >= 2 ? 'Ojo cerrado (hematoma periorbital)' : 'Hematoma periorbital');
    if (F.splitLip) facialTags.push('Labio partido');
    if (F.noseBleed) facialTags.push('Hemorragia nasal');
    if (F.jawBruise) facialTags.push('Contusión mandibular');
    if (fractureObj) facialTags.push(`🦴 ${fractureObj.label}`);
    if (eyePokeInj) facialTags.push('👁️ Lesión ocular por dedo en el ojo');
    if (secondImpact) facialTags.push('🚨 Síndrome de segundo impacto');

    const finalLoc = loc_ || secondImpact;
    const finalConcRisk = secondImpact ? 99 : concRisk;
    if (secondImpact) { I.loc = true; I.concEvents++; }

    return {
      side, force: ph.F, aLin: ph.aLin, alpha: ph.alpha, pressure: ph.pressure, handSpeed: ph.v, ceff,
      facial: Object.assign({}, F), facialTags,
      concRisk: finalConcRisk, locRisk: secondImpact ? 98 : locRisk, burden: 100 * (1 - R.noConc),
      symptoms: { disorient: disorient || secondImpact, balance: balance || secondImpact, fencing, loc: finalLoc },
      bruise, swell, lac, eardrum, earRisk: earRisk * 100, tinnitus,
      tmj, tmjRisk, fractRisk, fracture, fractureType: fractureObj ? fractureObj.type : null, fractureLabel: fractureObj ? fractureObj.label : null, fractureObj,
      dental, dentalRisk, eyePoke: eyePokeInj, secondImpact,
      cerv, cervRatio,
      dmgInc, dmg: R.damage, ringRec, clinDays, sev: s, tissue: R.tissue,
      chinBefore: Math.round(chinBefore), chinIntegrity: Math.round(R.chinIntegrity), chinLoss: Math.round(chinLoss),
      neckBefore: Math.round(neckBefore), neckStability: Math.round(R.neckStability), neckLoss: Math.round(neckLoss),
      vestibularHit: !!vestibularHit,
      cutBefore: Math.round(cutBefore), cutSev: Math.round(R.cutSev), cutZone: R.cutZone, cutSide: R.cutSide, cutOpened, cutStitches: R.cutStitches,
      mgDisplaced: mgDisplacedNow, mgActiveDisplaced: !!R.mgDisplaced, mgPauseSec, mouthguard: R.mouthguard,
      eyeSwellingL: Math.round(R.eyeSwellingL), eyeSwellingR: Math.round(R.eyeSwellingR), eyeSwellingSide: Math.round(R[eyeKey]),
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

  /* ---------- v4.0: Táctica automática por turno, probabilidades en vivo y comentarios ---------- */
  const TACTICS = {
    safe:     { id: 'safe',     icon: '🛡️', label: 'Golpe seguro', speedF: 0.92, foulF: 0.30, accBonus: 0.14 },
    balanced: { id: 'balanced', icon: '⚖️', label: 'Equilibrado',  speedF: 1.00, foulF: 1.00, accBonus: 0.00 },
    ko:       { id: 'ko',       icon: '💥', label: 'A por el KO',  speedF: 1.11, foulF: 2.10, accBonus: -0.06 }
  };

  function chooseTactic(S, R, ctx, rng) {
    const { r, rounds, scoreDiff, myFouls } = ctx; // scoreDiff > 0 => S va ganando en tarjetas
    const lastRound = r === rounds;
    const oppHurt = R.damage >= 42 || (100 * (1 - R.noConc)) >= 55;
    const myTired = S.damage >= 50;
    const u = rng();

    // Si acumula 2 faltas (a 1 de DQ), prioriza seguridad salvo desesperación en última ronda
    if (myFouls >= 2 && !(lastRound && scoreDiff < -1)) {
      return Object.assign({}, TACTICS.safe, { reason: 'roza la descalificación por faltas' });
    }
    // Última ronda perdiendo en tarjetas -> a por el KO
    if (lastRound && scoreDiff < 0) {
      return Object.assign({}, TACTICS.ko, { reason: 'última ronda por detrás en tarjetas' });
    }
    // Rival muy tocado -> oler sangre (con leve varianza según experiencia)
    if (oppHurt && u < 0.72 + (S.f.exp - 3) * 0.04) {
      return Object.assign({}, TACTICS.ko, { reason: 'huele el KO ante un rival tocado' });
    }
    // Va claramente por detrás -> arriesgar
    if (scoreDiff <= -2 && u < 0.78) {
      return Object.assign({}, TACTICS.ko, { reason: 'va por detrás en tarjetas' });
    }
    // Va ganando con ventaja o en la última ronda -> proteger
    if ((scoreDiff >= 2 || (lastRound && scoreDiff > 0)) && u < 0.76) {
      return Object.assign({}, TACTICS.safe, { reason: 'protege su ventaja en las tarjetas' });
    }
    // Golpeador muy desgastado con poca experiencia -> asegurar o quemar naves
    if (myTired && S.f.chin <= 5 && u < 0.55) {
      return Object.assign({}, TACTICS.safe, { reason: 'dosifica energía tras el castigo' });
    }
    // Varianza de personalidad (pegadores fuertes o novatos agresivos buscan KO a veces)
    const agg = clamp(0.18 + (S.f.hand - 5) * 0.035 + (R.f.weight - S.f.weight >= 12 ? 0.12 : 0) - (S.f.exp - 3) * 0.02, 0.08, 0.45);
    if (u < agg) return Object.assign({}, TACTICS.ko, { reason: R.f.weight - S.f.weight >= 12 ? 'busca compensar la diferencia de peso' : 'busca un golpe definitivo' });
    if (u > 1 - 0.18 - (S.f.exp - 3) * 0.02) return Object.assign({}, TACTICS.safe, { reason: 'prioriza precisión y evitar faltas' });
    return Object.assign({}, TACTICS.balanced, { reason: 'mantiene ritmo y control' });
  }

  // Estimación determinista ultrarrápida (<0,1 ms) de probabilidad de victoria, KO y cuota decimal
  function estimateOdds(P, ctx) {
    ctx = ctx || {};
    const rem = ctx.rem || [3, 3]; // golpes restantes para cada luchador [rem0, rem1]
    const scoreDiff = ctx.scoreDiff || 0; // puntos acumulados de P[0] - P[1] (suma de 3 jueces)
    const fouls = ctx.fouls || [P[0].fouls || 0, P[1].fouls || 0];

    // Capacidad de daño y probabilidad de parada por golpe para cada uno
    const ceff = [0, 0], stopPerSlap = [0, 0];
    for (let i = 0; i < 2; i++) {
      const S = P[i], R = P[1 - i];
      const ph = physics(S, R, { speedF: 1, brace: R.d.brace, dtN: 1, loc: LOCS[0], dmgS: S.damage, dmgR: R.damage });
      ceff[i] = ph.ceff;
      const conc = logistic(5 * (ph.ceff - 1.0));
      const locP = logistic(7 * (ph.ceff - 1.32));
      const tkoP = clamp((conc * 0.42 + locP * 0.75) * (1 + R.damage / 160), 0.02, 0.82);
      stopPerSlap[i] = tkoP;
    }

    // Probabilidad acumulada de acabar por KO/TKO en los golpes que le quedan
    const rawKo0 = 1 - Math.pow(1 - stopPerSlap[0], Math.max(0, rem[0]));
    const rawKo1 = 1 - Math.pow(1 - stopPerSlap[1], Math.max(0, rem[1]));
    const noStop = (1 - rawKo0) * (1 - rawKo1);

    // Peso relativo de quién acaba primero si ambos tienen amenaza de KO
    const koSum = rawKo0 + rawKo1;
    const stopTotal = 1 - noStop;
    const pKo0 = koSum > 0 ? stopTotal * (rawKo0 / koSum) : 0;
    const pKo1 = koSum > 0 ? stopTotal * (rawKo1 / koSum) : 0;

    // Si llega a decisión: ventaja por tarjetas + diferencial de pegada + daño + faltas
    const foulPen = (fouls[1] - fouls[0]) * 0.65 + (fouls[1] >= 2 ? 0.55 : 0) - (fouls[0] >= 2 ? 0.55 : 0);
    const dmgAdv = (P[1].damage - P[0].damage) * 0.022;
    const effAdv = (ceff[0] - ceff[1]) * (0.9 + 0.35 * Math.max(rem[0], rem[1]));
    const cardAdv = scoreDiff * 0.28;
    const firstAdv = ctx.firstStriker === 0 ? 0.18 : ctx.firstStriker === 1 ? -0.18 : 0;
    const pDec0 = logistic(effAdv + cardAdv + dmgAdv + foulPen + firstAdv);

    let p0 = pKo0 + noStop * pDec0;
    p0 = clamp(p0, 0.03, 0.97);
    const w0 = Math.round(p0 * 100), w1 = 100 - w0;
    const ko0 = clamp(Math.round(pKo0 * 100), 1, Math.max(1, w0));
    const ko1 = clamp(Math.round(pKo1 * 100), 1, Math.max(1, w1));
    const odd = (p) => Math.round(clamp(100 / Math.max(2, p), 1.02, 50) * 100) / 100;
    return { win: [w0, w1], ko: [ko0, ko1], odds: [odd(w0), odd(w1)] };
  }

  // Comentarios deportivos y ambiente del público en español (España)
  function buildCommentary(S, R, o, rng) {
    const { rep, fouls, tactic, outcome, dmgBeforeS, weightDiff, heightDiff } = o;
    const s = rep.symptoms;
    const upset = (weightDiff >= 10 || heightDiff >= 10) && (s.loc || s.balance || rep.concRisk >= 45);
    const comeback = dmgBeforeS >= 45 && (s.loc || rep.concRisk >= 50 || rep.force >= 4500);
    let crowd = { icon: '📢', label: 'Ambiente encendido' };
    const bits = [];

    if (fouls.length) {
      crowd = { icon: '👎', label: 'Abucheos del público' };
      bits.push(rng.pick(['¡Abucheo sonoro en la grada por la falta!', 'El público protesta la acción ilegal.', 'Silbidos en el pabellón tras la penalización.']));
    }
    if (outcome.kind === 'KO') {
      crowd = { icon: '🔥', label: 'Pabellón en pie' };
      if (upset) bits.push(`¡Campanada histórica! ${S.f.name} tumba a un rival mucho más grande (${fmt(R.f.weight, 0)} kg) con un impacto demoledor.`);
      else if (comeback) bits.push(`¡Remontada épica! Cuando parecía al límite, ${S.f.name} conecta un guantazo fulminante.`);
      else bits.push(rng.pick([`¡BRUTAL! El pabellón estalla mientras ${R.f.name} se desploma.`, `¡Silencio helado primero y rugido después! Qué KO de ${S.f.name}.`, `¡Tremendo impacto de ${fmt(rep.force)} N! Se acabó el combate.`]));
    } else if (outcome.kind === 'TKO_DOC' || outcome.kind === 'TKO_REC') {
      crowd = { icon: '🤫', label: 'Silencio tenso' };
      bits.push(rng.pick([`Silencio respetuoso en la arena: el equipo médico prioriza la salud de ${R.f.name}.`, `El público aplaude el esfuerzo de ${R.f.name} tras la parada.`]));
    } else if (upset) {
      crowd = { icon: '😮', label: 'Asombro en la grada' };
      bits.push(`¡Sorpresa de tamaño! ${S.f.name} (${fmt(S.f.weight, 0)} kg) hace tambalear a ${R.f.name} (${fmt(R.f.weight, 0)} kg).`);
    } else if (comeback) {
      crowd = { icon: '👏', label: 'Ovación' };
      bits.push(`¡Reacción de carácter! ${S.f.name} aguanta el castigo y responde con un golpe de ${fmt(rep.force)} N.`);
    } else if (s.balance || rep.concRisk >= 50) {
      crowd = { icon: '😮', label: 'Murmullo tenso' };
      bits.push(rng.pick([`¡Las piernas de ${R.f.name} flaquean! El público se lleva las manos a la cabeza.`, `¡Qué sacudida de ${fmt(rep.aLin, 1)} g! ${R.f.name} lucha por mantenerse en pie.`]));
    } else if (rep.force >= 4200 && !s.disorient && !s.balance) {
      crowd = { icon: '👏', label: 'Ovación' };
      bits.push(rng.pick([`¡Mentón de granito! ${R.f.name} encaja ${fmt(rep.force)} N sin pestañear y el público aplaude.`, `¡Impresionante encaje de ${R.f.name}! Ni un paso atrás.`]));
    } else if (tactic.id === 'ko' && !fouls.length) {
      crowd = { icon: '🔥', label: 'Tensión máxima' };
      bits.push(`${S.f.name} carga con todo buscando terminar por la vía rápida.`);
    } else if (tactic.id === 'safe' && !fouls.length) {
      crowd = { icon: '👏', label: 'Aplauso técnico' };
      bits.push(`Ejecución limpia y medida de ${S.f.name} para sumar sin arriesgar.`);
    } else {
      bits.push(rng.pick(['Intercambio sólido en el centro del escenario.', 'El público contiene la respiración antes del siguiente turno.', 'Buena conexión; ambos mantienen la compostura.']));
    }
    return { commentary: bits.join(' '), crowd };
  }


  /* ===== v5.5: desgaste de mano, puntería/postura, knockdown y revisión arbitral ===== */
  const HAND_LBL = ['Sin molestias', 'Sobrecarga ligera de mano/muñeca', 'Sobrecarga moderada de mano/muñeca', 'Lesión grave de mano/muñeca'];
  const wearFactor = (w) => 1 - 0.18 * Math.pow(clamp(w || 0, 0, 100) / 100, 1.3);
  function applyHandWear(S, F, rng, armStyle) {
    let inc = 3 + F / 900;
    if (F > 2600) inc += 4 + (F - 2600) / 220;
    if (F > 3200) inc += 6 + (F - 3200) / 140;
    const armWearM = armStyle && armStyle.id === 'whip' ? 1.32 : armStyle && armStyle.id === 'rigid' ? 0.82 : 1.0;
    S.handWear = clamp(S.handWear + inc * armWearM, 0, 100);
    const prev = S.handInj;
    let inj = S.handWear >= 80 ? 3 : S.handWear >= 60 ? 2 : S.handWear >= 40 ? 1 : 0;
    if (armStyle && armStyle.id === 'whip' && S.handWear >= 32 && rng.chance(0.12)) inj = Math.max(inj, S.handWear >= 62 ? 2 : 1);
    if (F > 3400 && rng.chance(clamp((F - 3400) / 4000 + (armStyle && armStyle.id === 'whip' ? 0.06 : 0), 0, 0.42))) inj = Math.max(inj, 2);
    if (F > 4200 && rng.chance(armStyle && armStyle.id === 'whip' ? 0.16 : 0.12)) inj = 3;
    S.handInj = Math.max(S.handInj, inj);
    let forcedSwitch = false;
    if (!S.weakHandForced && ((S.handWear >= 75 && rng.chance(0.11)) || (S.handWear >= 92 && rng.chance(0.16)))) {
      S.weakHandForced = true;
      S.activeHand = S.f.dom === 'D' ? 'I' : 'D';
      S.handInj = Math.max(S.handInj, 2);
      forcedSwitch = true;
    }
    return { after: S.handWear, inj: S.handInj, newInj: S.handInj > prev, forcedSwitch, weakHandForced: !!S.weakHandForced, activeHand: S.activeHand, powerPct: Math.round((1 - wearFactor(S.handWear)) * 1000) / 10, label: HAND_LBL[S.handInj] };
  }
  const AIMS = {
    jaw: { id: 'jaw', icon: '🎯', label: 'Mandíbula', desc: 'busca el KO' },
    cheek: { id: 'cheek', icon: '🎯', label: 'Pómulo / Mejilla', desc: 'golpe limpio' }
  };
  const STANCES = {
    tense: { id: 'tense', icon: '🛡', label: 'Cuello tenso', desc: 'absorbe la rotación' },
    yield: { id: 'yield', icon: '↩', label: 'Ceder giro', desc: 'acompaña el impacto' }
  };
  function chooseAim(S, R, tactic, rng) {
    let pJaw = tactic.id === 'ko' ? 0.74 : tactic.id === 'safe' ? 0.22 : 0.46;
    pJaw += (S.handWear || 0) / 400;
    return rng.chance(clamp(pJaw, 0.1, 0.85)) ? AIMS.jaw : AIMS.cheek;
  }
  function chooseStance(R, rng) {
    const pTense = clamp(0.5 + (R.f.chin - 5) * 0.04 + (R.f.exp - 3) * 0.03 - R.damage / 300, 0.2, 0.8);
    return rng.chance(pTense) ? STANCES.tense : STANCES.yield;
  }
  // v5.7: Regla oficial de amagos (Wind-up de 1, 2 o 3)
  const WINDUPS = {
    1: { count: 1, label: '1 amago (seco)', short: '1 amago', speedF: 0.965, flinchF: 1.58, braceBonus: -0.06, desc: 'golpe seco sorpresa (+riesgo de flinching)' },
    2: { count: 2, label: '2 amagos (estándar)', short: '2 amagos', speedF: 1.00, flinchF: 1.00, braceBonus: 0, desc: 'cadencia equilibrada' },
    3: { count: 3, label: '3 amagos (impulso máx.)', short: '3 amagos', speedF: 1.05, flinchF: 0.65, braceBonus: 0.08, desc: '+5 % velocidad/potencia, telegrafía el ritmo' }
  };
  function chooseWindup(S, R, tactic, r, rng) {
    const oppHurt = R.damage >= 38 || R.chinIntegrity < 65 || R.groggy;
    const u = rng();
    if (tactic.id === 'ko') {
      if (u < 0.56) return WINDUPS[3];
      if (u < 0.82 && oppHurt) return WINDUPS[1];
      return WINDUPS[2];
    }
    if (tactic.id === 'safe') {
      if (oppHurt && u < 0.44) return WINDUPS[1];
      if (u < 0.78) return WINDUPS[2];
      return WINDUPS[1];
    }
    if (oppHurt && u < 0.36) return WINDUPS[1];
    if (S.damage >= 48 && u < 0.34) return WINDUPS[1];
    if (r >= 3 && u > 0.66) return WINDUPS[3];
    return u < 0.24 ? WINDUPS[1] : u > 0.72 ? WINDUPS[3] : WINDUPS[2];
  }
  // v5.9: Trayectoria del golpe (automática)
  const TRAJS = {
    horizontal: { id: 'horizontal', icon: '↔️', label: 'Horizontal', short: 'Horizontal', desc: 'más rotación: mayor aceleración angular y riesgo de conmoción' },
    descending: { id: 'descending', icon: '↘️', label: 'Descendente', short: 'Descendente', desc: 'más carga cervical: castiga el cuello' },
    ascending: { id: 'ascending', icon: '↗️', label: 'Ascendente', short: 'Ascendente', desc: 'más impacto en la mandíbula: mayor riesgo de fractura' }
  };
  function rhythmOf(setup) { return setup <= 11 ? 'rapido' : setup <= 17 ? 'medio' : 'lento'; }
  // v5.9: Lectura del rival — el receptor detecta patrones repetidos (amagos, ritmo, trayectoria)
  function patternRead(S, R) {
    const h = S.patternHist;
    if (h.length < 2) return { read: false, level: 0 };
    const a = h[h.length - 1], b = h[h.length - 2];
    // Cada señal (amagos, ritmo, trayectoria) se lee por separado
    let cues = ['windup', 'rhythm', 'traj'].filter((k) => a[k] === b[k]);
    // Una sola señal repetida se lee si se mantiene durante tres golpes; dos o más, con dos golpes
    if (cues.length === 1) {
      const c = h[h.length - 3];
      if (!(c && c[cues[0]] === a[cues[0]])) return { read: false, level: 0, same: 1 };
    }
    if (!cues.length) return { read: false, level: 0, same: 0 };
    let streak = 2;
    for (let i = h.length - 3; i >= 0; i--) { const x = h[i]; if (cues.some((k) => x[k] === a[k])) streak++; else break; }
    const orbPen = R.orbitalSequela ? 0.62 : 1.0;
    const eyePen = Math.max(R.eyeSwellingL || 0, R.eyeSwellingR || 0) >= 65 ? 0.80 : 1.0;
    const level = clamp((0.30 + 0.18 * cues.length + 0.06 * (streak - 2) + (R.f.exp - 3) * 0.03 + (R.d.techBonus || 0)) * orbPen * eyePen, 0.20, 0.95);
    return { read: true, level, streak, pattern: a, cues, orbitalReduced: !!R.orbitalSequela };
  }
  function chooseTrajectory(S, R, tactic, aim, rng, read) {
    const w = { horizontal: 0.36, descending: 0.32, ascending: 0.32 };
    if (tactic.id === 'ko') { w.horizontal += 0.16; w.ascending += 0.06; }
    if (tactic.id === 'safe') { w.descending += 0.12; }
    if (aim && aim.id === 'jaw') w.ascending += 0.18; else if (aim && aim.id === 'cheek') w.horizontal += 0.08;
    if (R.neckStability != null && R.neckStability < 60) w.descending += 0.14;
    if (R.chinIntegrity < 60) w.ascending += 0.12;
    // El golpeador sabe que le han leído el patrón y varía para romper la lectura
    if (read && read.read && read.pattern && (!read.cues || read.cues.includes('traj'))) w[read.pattern.traj] *= 0.45;
    const tot = w.horizontal + w.descending + w.ascending;
    let u = rng() * tot;
    for (const k of ['horizontal', 'descending', 'ascending']) { u -= w[k]; if (u <= 0) return TRAJS[k]; }
    return TRAJS.horizontal;
  }
  function applyTrajectory(ph, traj) {
    const a0 = ph.aLin, al0 = ph.alpha;
    if (traj.id === 'horizontal') { ph.alpha *= 1.17; ph.aLin *= 0.97; }
    else if (traj.id === 'descending') { ph.alpha *= 0.95; ph.aLin *= 1.05; }
    else if (traj.id === 'ascending') { ph.aLin *= 1.07; ph.alpha *= 0.98; }
    const c0 = 0.5 * a0 / 52 + 0.5 * al0 / 3100, c1 = 0.5 * ph.aLin / 52 + 0.5 * ph.alpha / 3100;
    if (c0 > 0) ph.ceff *= c1 / c0;
    return ph;
  }
  function shoulderSpeedF(S, r) {
    const sh = S.shoulder == null ? 100 : S.shoulder;
    if (sh >= 75) return 1;
    const late = r >= 4 ? 1.35 : r >= 3 ? 1.15 : 0.8;
    return clamp(1 - (75 - sh) / 100 * 0.42 * late, 0.7, 1);
  }
  // v6.0: Brazo látigo vs Brazo rígido (automático)
  const ARM_STYLES = {
    whip: { id: 'whip', icon: '⚡', label: 'Brazo látigo', short: 'Látigo', desc: 'más velocidad de mano y aceleración angular, mayor carga en muñeca' },
    rigid: { id: 'rigid', icon: '🧱', label: 'Brazo rígido', short: 'Rígido', desc: 'más masa efectiva y aceleración lineal, mano más lenta' }
  };
  function chooseArmStyle(S, R, tactic, traj, rng) {
    let pWhip = 0.50;
    if (tactic.id === 'ko') pWhip += 0.12;
    if (tactic.id === 'safe') pWhip -= 0.16;
    if (traj && traj.id === 'horizontal') pWhip += 0.14;
    if (traj && traj.id === 'ascending') pWhip -= 0.10;
    if (S.f.reach >= 76) pWhip += 0.08;
    if (S.f.weight >= 105) pWhip -= 0.10;
    if (S.handWear >= 50 || S.handInj >= 2) pWhip -= 0.22; // protege muñeca cargada
    return rng.chance(clamp(pWhip, 0.15, 0.85)) ? ARM_STYLES.whip : ARM_STYLES.rigid;
  }
  // v6.2: Superficie de contacto de la mano (palma plena, dedos, mano ahuecada)
  const CONTACT_SURFACES = {
    palm: { id: 'palm', icon: '✋', label: 'Palma plena', short: 'Palma', code: 'PP', transF: 1.00, desc: 'transmisión completa de la energía' },
    fingers: { id: 'fingers', icon: '🖐️', label: 'Solo dedos', short: 'Dedos', code: 'DD', transF: 0.72, desc: 'menor transmisión y riesgo de falta por dedo en el ojo' },
    cupped: { id: 'cupped', icon: '👂', label: 'Mano ahuecada', short: 'Ahuecada', code: 'MA', transF: 0.93, desc: 'cámara de aire sobre la oreja: alto riesgo de perforar el tímpano' }
  };
  function chooseContactSurface(S, R, range, loc, rng) {
    const reachGap = (R.f.height - S.f.height) * 0.004;
    const handF = clamp((19.5 - S.f.handLen) * 0.025, -0.06, 0.10);
    const techF = clamp((3 - S.f.exp) * 0.025 - (S.d.techBonus || 0) * 0.5, -0.08, 0.10);
    let pFingers = clamp((range.id === 'short' ? 0.58 : 0.07) + reachGap + handF + techF, 0.03, 0.78);
    let pCupped = clamp((loc.id === 'oido' ? 0.46 : range.id === 'long' ? 0.18 : 0.06) + Math.max(0, (S.f.handLen - 19) * 0.02) + techF * 0.6, 0.03, 0.65);
    if (pFingers + pCupped > 0.85) { const sc = 0.85 / (pFingers + pCupped); pFingers *= sc; pCupped *= sc; }
    const u = rng();
    if (u < pFingers) return CONTACT_SURFACES.fingers;
    if (u < pFingers + pCupped) return CONTACT_SURFACES.cupped;
    return CONTACT_SURFACES.palm;
  }
  // v6.2: Lado débil activo (carrera + lesiones en el propio combate)
  function activeWeakSideOf(R) {
    let side = R.weakSide && R.weakSide.side ? R.weakSide.side : null;
    let sev = R.weakSide && R.weakSide.sev ? R.weakSide.sev : 0;
    const lFight = (R.eyeSwellingL >= 55 ? 25 : 0) + (R.cutSide === 'izquierda' && R.cutSev >= 28 ? 30 : 0) + (R.inj.eardrum && R.inj.eardrumSide === 'izquierda' ? 40 : 0);
    const rFight = (R.eyeSwellingR >= 55 ? 25 : 0) + (R.cutSide === 'derecha' && R.cutSev >= 28 ? 30 : 0) + (R.inj.eardrum && R.inj.eardrumSide === 'derecha' ? 40 : 0);
    if (lFight > sev && lFight >= rFight) { side = 'L'; sev = lFight; }
    else if (rFight > sev && rFight > lFight) { side = 'R'; sev = rFight; }
    return side ? { side, label: side === 'L' ? 'izquierda' : 'derecha', sev } : null;
  }
  // v6.0: Mordida firme contra el protector bucal
  function computeBite(R, r) {
    const base = R.mouthguard === 'custom' ? 96 : 84;
    const raw = base
      - (R.mgDisplaced ? 48 : 0)
      - R.damage * 0.42
      - (R.inj.concEvents || 0) * 14
      - (R.groggy ? 22 : 0)
      - Math.max(0, r - 2) * 5
      - Math.max(0, 75 - R.chinIntegrity) * 0.25
      - (R.mandibularSequela ? 24 : 0)
      + Math.round((1 - (R.d.cardioF || 1.0)) * 35);
    const pct = Math.round(clamp(raw, 10, 100));
    const label = pct >= 75 ? 'Firme' : pct >= 48 ? 'Debilitada' : 'Comprometida';
    // Mordida firme (>65%) reduce transmisión; comprometida (<55%) aumenta transmisión
    const transF = clamp(1.16 - (pct / 100) * 0.30, 0.86, 1.20);
    return { pct, label, transF, transPct: Math.round((transF - 1) * 100), displaced: !!R.mgDisplaced };
  }

  function applyAimStance(ph, aim, stance, neckStab) {
    const a0 = ph.aLin, al0 = ph.alpha;
    const ns = neckStab == null ? 100 : clamp(neckStab, 0, 100);
    if (aim.id === 'jaw') { ph.alpha *= 1.14; ph.aLin *= 1.03; }
    else { ph.alpha *= 0.95; }
    if (stance.id === 'tense') {
      const tenseAlphaF = 0.88 + (100 - ns) / 100 * 0.13;
      ph.alpha *= tenseAlphaF; ph.aLin *= 1.05; ph.F *= 1.03; ph.pressure *= 1.03;
    } else { ph.aLin *= 0.90; ph.alpha *= 1.05; }
    if (ns < 80) ph.alpha *= (1 + (80 - ns) / 360);
    const c0 = 0.5 * a0 / 52 + 0.5 * al0 / 3100, c1 = 0.5 * ph.aLin / 52 + 0.5 * ph.alpha / 3100;
    if (c0 > 0) ph.ceff *= c1 / c0;
    return ph;
  }
  function makeKnockdown(R, rep, outcome, rng) {
    const sym = rep.symptoms;
    if (sym.loc || outcome.kind === 'DQ') return null;
    const ci = R.chinIntegrity == null ? 100 : R.chinIntegrity;
    const crThr = ci < 40 ? 38 : ci < 65 ? 45 : 52;
    const gThr = ci < 40 ? 29 : ci < 65 ? 33 : 36;
    const vestKd = !!(rep.vestibularHit && sym.balance && rng.chance(0.42));
    const hard = vestKd || rep.concRisk >= crThr || rep.aLin >= gThr || (rep.dmgInc >= 15 && sym.disorient);
    const trig = vestKd || (hard && (sym.balance || (sym.disorient && rep.concRisk >= crThr)) && rng.chance(clamp(0.45 + (rep.concRisk - crThr) * 0.009 + (ci < 40 ? 0.16 : ci < 65 ? 0.08 : 0), 0.35, 0.86)));
    if (!trig) return null;
    const pKo = vestKd ? clamp(0.10 + R.damage / 500, 0.08, 0.32) : clamp(0.05 + (rep.concRisk - 52) * 0.011 + (rep.aLin - 35) * 0.012 + R.damage / 420 + (ci < 40 ? 0.18 : ci < 65 ? 0.07 : 0) - (R.f.chin - 5) * 0.025, 0.04, 0.68);
    const koByCount = rng.chance(pKo);
    const rose = !koByCount;
    const countTo = rose ? rng.int(6, 9) : 10;
    R.knockdowns++;
    return { countTo, rose, koByCount, count: countTo, reason: vestKd ? 'vértigo vestibular (pérdida de equilibrio)' : 'impacto contundente' };
  }
  function makeReview(S, R, o, rng) {
    const { fouls, flinch, aim, stance, force } = o;
    const high = force >= 2800 || (aim && aim.id === 'jaw');
    const p = clamp((high ? 0.15 : 0.07) + (stance && stance.id === 'yield' ? 0.03 : 0) + (aim && aim.id === 'jaw' ? 0.02 : 0), 0.05, 0.22);
    if (!rng.chance(p)) return null;
    const kinds = [['stepping', 'Stepping (pie de apoyo)'], ['clubbing', 'Clubbing (golpe ilegal)'], ['flinching', 'Flinching (encogimiento)'], ['eyepoke', 'Dedo en el ojo (falta ocular)']];
    let k;
    if (fouls.length) k = kinds.find((x) => x[0] === fouls[0].kind);
    else if (flinch) k = kinds[2];
    else k = rng.pick(kinds);
    if (!k) k = kinds[0];
    const byReceiver = k[0] === 'flinching';
    const offender = byReceiver ? R : S;
    let verdict;
    if (fouls.length && !byReceiver) verdict = offender.fouls >= 3 ? 'dq' : 'deduct';
    else if (byReceiver && flinch) verdict = R.fouls >= 3 ? 'dq' : R.flinches >= 2 ? 'deduct' : 'repeat';
    else verdict = rng.chance(0.55) ? 'valid' : 'deduct';
    const TXT = {
      valid: '✅ Revisión arbitral: golpe válido, sin falta',
      repeat: '🔄 Revisión arbitral: Flinching confirmado, se repite el golpe',
      deduct: '⚖️ Revisión arbitral: falta confirmada (−1 punto)',
      dq: '🟥 Revisión arbitral: falta grave / 3.ª falta — Descalificación'
    };
    return { suspected: k[1], kind: k[0], verdict, text: TXT[verdict], penalty: verdict === 'deduct' ? -1 : 0, offender: byReceiver ? 'receiver' : 'striker',
      detail: `El árbitro revisa la acción por posible ${k[1]} de ${offender.f.name}. ${TXT[verdict]}.` };
  }

  // Simulación completa
  function simulateFight(rawA, rawB, opts) {
    opts = opts || {};
    const rounds = opts.rounds === 5 ? 5 : 3;
    const seed = opts.seed != null && opts.seed !== '' ? opts.seed : Math.floor(Math.random() * 4294967295);
    const rng = makeRng(seed);
    const init = opts.init || [];
    const P = [newState(rawA, init[0]), newState(rawB, init[1])];
    P.forEach((p) => { p.weightCut = computeWeightCut(p.f, rng); p.hydration = p.weightCut.hydration; });
    const mat = { L: 0, R: 0, bloodL: 0, bloodR: 0, wipes: 0 };
    const ev = [];
    const snap = () => ({
      dmg: P.map((p) => p.damage), burden: P.map((p) => 100 * (1 - p.noConc)),
      chin: P.map((p) => Math.round(p.chinIntegrity)),
      neck: P.map((p) => Math.round(p.neckStability)),
      groggy: P.map((p) => !!p.groggy),
      adrenaline: P.map((p) => !!(p.adrenaline && p.adrenaline.active)),
      activeHand: P.map((p) => p.activeHand),
      weakHand: P.map((p) => !!p.weakHandForced),
      eyeSw: P.map((p) => ({ L: Math.round(p.eyeSwellingL), R: Math.round(p.eyeSwellingR) })),
      cut: P.map((p) => ({ sev: Math.round(p.cutSev), zone: p.cutZone, side: p.cutSide })),
      mgDisplaced: P.map((p) => !!p.mgDisplaced),
      hydration: P.map((p) => p.hydration),
      shoulder: P.map((p) => Math.round(p.shoulder)),
      bite: P.map((p) => Math.round(p.bite)),
      koFear: P.map((p) => Math.round(p.koFear || 0)),
      weakSide: P.map((p) => activeWeakSideOf(p)),
      mat: { L: Math.round(mat.L), R: Math.round(mat.R), bloodL: Math.round(mat.bloodL), bloodR: Math.round(mat.bloodR), max: Math.round(Math.max(mat.L, mat.R)), wipes: mat.wipes }
    });

    // Sorteo
    const winToss = rng() < 0.5 ? 0 : 1;
    const heads = rng() < 0.5;
    const preOdds = estimateOdds(P, { rem: [rounds, rounds], scoreDiff: 0, fouls: [0, 0] });
    const tossOdds = estimateOdds(P, { rem: [rounds, rounds], scoreDiff: 0, fouls: [0, 0], firstStriker: winToss });
    ev.push({
      type: 'toss', winner: winToss, heads, rounds, preOdds, odds: tossOdds,
      weightCut: P.map((p) => p.weightCut), careerConcLoad: P.map((p) => p.careerConcLoad), koFear: P.map((p) => p.koFear), weakSide: P.map((p) => activeWeakSideOf(p)), scat: P.map((p) => p.scat), mouthguards: P.map((p) => p.mouthguard),
      text: `Sorteo con moneda: sale ${heads ? 'cara' : 'cruz'}. ${P[winToss].f.name} gana el sorteo y golpeará primero.`,
      state: snap()
    });
    const order = [winToss, 1 - winToss];

    const roundEffects = []; // por ronda: efecto recibido por cada luchador
    const foulPts = [];      // deducciones por ronda
    let n = 0, ended = null, scoreDiff0 = 0; // P[0] - P[1] acumulado en tarjetas
    const remSlaps = [rounds, rounds];
    const JUDGE_NAMES = ['Juez 1 (Potencia)', 'Juez 2 (Técnica)', 'Juez 3 (Daño)'];
    const roundCards = [];
    for (let r = 1; r <= rounds && !ended; r++) {
      const eff = [0, 0], effSym = [0, 0], rForce = [0, 0], rTech = [0, 0], rVis = [0, 0];
      const ded = [0, 0], kdRound = [0, 0];
      for (let k = 0; k < 2 && !ended; k++) {
        const si = order[k], ri = 1 - si, S = P[si], R = P[ri];
        const refTag = (cnt) => cnt >= 3 ? '3.ª falta · ¡DESCALIFICACIÓN (DQ)!' : cnt === 2 ? '2.ª falta · Última advertencia del árbitro (−1 pt)' : '1.ª falta · Aviso oficial del árbitro (−1 pt)';
        // v5.3: Protocolo oficial de Flinching (encogimiento del receptor antes del impacto)
        const rWeak = activeWeakSideOf(R);
        let stance = chooseStance(R, rng);
        if (rWeak && rng.chance(clamp(0.42 + (R.f.exp - 3) * 0.06 + (rWeak.sev / 260), 0.30, 0.72))) {
          stance = { id: 'protect_weak', icon: '🛡️', label: `Proteger lado ${rWeak.side === 'L' ? 'izquierdo' : 'derecho'}`, desc: `cubre el lado débil (${rWeak.label}), deja el lado contrario más expuesto`, weakSide: rWeak.side };
        }
        const sScoreDiff = si === 0 ? scoreDiff0 : -scoreDiff0;
        const tactic = chooseTactic(S, R, { r, rounds, scoreDiff: sScoreDiff, myFouls: S.fouls }, rng);
        // v5.9: tiempo de preparación (ritmo) calculado antes para la lectura de patrones
        let setup = Math.round(clamp(11 + 4.5 * rng.normal() + (S.f.exp - 3) * 1.2 + S.damage / 25, 5, 28));
        const read = patternRead(S, R);
        let windup = chooseWindup(S, R, tactic, r, rng);
        const prevPat = S.patternHist[S.patternHist.length - 1];
        // Sin lectura del rival, algunos golpeadores tienden a repetir su rutina habitual
        if (!read.read && prevPat) {
          if (rng.chance(0.30)) windup = WINDUPS[prevPat.windup];
          if (rng.chance(0.30) && prevPat.setup) setup = prevPat.setup;
        }
        if (read.read && read.pattern && read.cues.includes('rhythm') && rhythmOf(setup) === read.pattern.rhythm && rng.chance(0.45)) {
          setup = read.pattern.rhythm === 'rapido' ? 14 : read.pattern.rhythm === 'medio' ? 9 : 14;
        }
        if (read.read && read.pattern && read.cues.includes('windup') && windup.count === read.pattern.windup && rng.chance(0.45)) {
          const alt = [1, 2, 3].filter((c) => c !== windup.count);
          windup = WINDUPS[rng.pick(alt)];
        }
        const koFearFlinchF = 1 + (R.koFear || 0) / 95;
        const flinchProb = clamp((0.032 + (6 - R.f.exp) * 0.012 + R.damage * 0.0015 + R.inj.concEvents * 0.045 + (R.groggy ? 0.05 : 0)) * (stance.id === 'yield' ? 1.6 : 0.85) * windup.flinchF * (read.read ? (1 - 0.6 * read.level) : 1) * koFearFlinchF, 0.01, 0.58);
        let flinch = false;
        if (rng.chance(flinchProb)) {
          flinch = true;
          R.flinches++;
          if (R.flinches === 1) {
            ev.push({
              type: 'flinch', round: r, striker: si, receiver: ri, count: 1, fouls: R.fouls, penalty: 0, repeat: true,
              text: `⚠ FLINCHING (encogimiento) de ${R.f.name} — Aviso y golpe repetido. ${S.f.name} vuelve a lanzar.`,
              state: snap()
            });
          } else {
            R.fouls++; ded[ri]++;
            const isDq = R.fouls >= 3;
            ev.push({
              type: 'flinch', round: r, striker: si, receiver: ri, count: R.flinches, fouls: R.fouls, penalty: -1, repeat: !isDq, dq: isDq,
              text: isDq
                ? `⚖️ FLINCHING reincidente (${R.flinches}.º) de ${R.f.name} — 3.ª falta acumulada: ¡DESCALIFICACIÓN (DQ)!`
                : `⚠ FLINCHING reincidente (${R.flinches}.º) de ${R.f.name} — Aviso grave (−1 pt en las tarjetas) y golpe repetido.`,
              state: snap()
            });
            if (isDq) {
              ended = { si, ri, round: r, outcome: { kind: 'DQ', winner: si, text: `${R.f.name} acumula 3 faltas (Flinching reincidente) y es descalificad${ao(R.f)}.` } };
              break;
            }
          }
        }
        n++;
        const fouls = [];
        const e = S.f.exp;
        const aim = chooseAim(S, R, tactic, rng);
        let traj = chooseTrajectory(S, R, tactic, aim, rng, read);
        if (!read.read && prevPat && rng.chance(0.30)) traj = TRAJS[prevPat.traj];
        else if (read.read && !read.cues.includes('traj') && prevPat && rng.chance(0.15)) traj = TRAJS[prevPat.traj];
        const strikerGroggy = S.groggy ? { active: true, penPct: Math.round(S.groggyPen * 100), reason: S.groggyReason } : null;
        const weakHandBefore = !!S.weakHandForced;
        const strikerHand = S.activeHand;
        const groggyFoulF = S.groggy ? 1.38 : 1.0;
        const fatigueF = (1 + clamp(S.damage / 110, 0, 0.55)) * (aim.id === 'jaw' ? 1.45 : 0.8) * (1 + S.handWear / 150) * groggyFoulF;
        const range = chooseRangeFinding(S, rng);
        // v6.0: Lona resbaladiza (sudor + sangre) y secuela de KO afectan apoyo y Stepping
        const sweatInc = rng.range(5, 11) * (1 + r * 0.12);
        mat.L = clamp(mat.L + sweatInc * (si === 0 ? 1.15 : 0.85), 0, 100);
        mat.R = clamp(mat.R + sweatInc * (si === 1 ? 1.15 : 0.85), 0, 100);
        const sZone = si === 0 ? 'L' : 'R';
        const wetNow = mat[sZone];
        const hadBloodZone = (si === 0 ? mat.bloodL : mat.bloodR) >= 12;
        const slipped = wetNow >= 22 && rng.chance(clamp((wetNow - 16) / 110 + (hadBloodZone ? 0.08 : 0), 0.06, 0.65));
        const matSpeedF = slipped ? rng.range(0.83, 0.92) : 1.0;
        if (slipped) S.matSlips++;
        const matSlip = { zone: sZone, wet: Math.round(wetNow), hadBlood: hadBloodZone, slipped, speedLossPct: slipped ? Math.round((1 - matSpeedF) * 100) : 0 };
        const stepMatMult = slipped ? (1 + wetNow / 48) : (wetNow >= 30 ? 1 + (wetNow - 25) / 140 : 1.0);
        const koFearStepF = 1 + (S.koFear || 0) / 110;
        const club = rng.chance(clamp((0.034 + (6 - e) * 0.009) * tactic.foulF * fatigueF * (weakHandBefore ? 1.55 : 1) * range.clubMult, 0.008, 0.52));
        const step = rng.chance(clamp((0.036 + (6 - e) * 0.009) * tactic.foulF * fatigueF * stepMatMult * koFearStepF, 0.008, 0.55));
        if (club) {
          S.fouls++; ded[si]++;
          const rt = refTag(S.fouls);
          fouls.push({ by: si, kind: 'clubbing', count: S.fouls, penalty: -1, refCall: rt, text: `⚖️ FALTA — Golpe ilegal (Clubbing) de ${S.f.name} (talón de la palma/cuello/sien). ${rt}.` });
        }
        if (step) {
          S.fouls++; ded[si]++;
          const rt = refTag(S.fouls);
          fouls.push({ by: si, kind: 'stepping', count: S.fouls, penalty: -1, refCall: rt, text: `⚖️ FALTA — Falta de pie (Stepping) de ${S.f.name} (${slipped ? 'perdió el apoyo en la lona mojada' : 'levantó el pie de apoyo'}). ${rt}.` });
        }

        const eyeAccPen = Math.max(S.eyeSwellingL, S.eyeSwellingR) >= 55 ? -0.12 : 0;
        const groggyAccPen = S.groggy ? -0.14 : 0;
        const orbAccPen = S.orbitalSequela ? -0.10 : 0;
        let loc = pickLoc(rng, S, tactic.accBonus + (S.d.techBonus || 0) + (aim.id === 'cheek' ? 0.08 : -0.04) - S.handWear / 500 - S.handInj * 0.03 + eyeAccPen + groggyAccPen + orbAccPen);
        if (aim.id === 'jaw' && loc.id !== 'mandibula' && rng.chance(0.55)) loc = LOCS[1];
        if (aim.id === 'cheek' && loc.id !== 'mejilla' && rng.chance(0.55)) loc = LOCS[0];
        const windQ = clamp(1 + 0.06 * rng.normal(), 0.85, 1.15);
        const brace = clamp(R.d.brace + windup.braceBonus + 0.1 * rng.normal(), 0.5, 1.25) * (flinch ? 0.6 : 1) * (stance.id === 'tense' ? 1.08 : 0.96) * (read.read && read.cues.some((k) => read.pattern[k] === (k === 'windup' ? windup.count : k === 'rhythm' ? rhythmOf(setup) : traj.id)) ? (1 + 0.16 * read.level) : 1);
        const dmgBeforeS = S.damage;
        const wearBefore = S.handWear;
        const groggySpdF = S.groggy ? (1 - S.groggyPen) : 1.0;
        const weakSpdF = weakHandBefore ? 0.78 : 1.0;
        // v5.7: Descarga de adrenalina puntual (+8-12% velocidad/potencia, deja al golpeador más expuesto si encaja)
        const strikerAdrenaline = S.adrenaline && S.adrenaline.active ? Object.assign({}, S.adrenaline) : null;
        const adrSpdF = strikerAdrenaline ? (1 + strikerAdrenaline.boostPct / 100) : 1.0;
        if (strikerAdrenaline) { S.adrenaline = null; S.adrenalineExposed = true; }
        const receiverExposed = !!R.adrenalineExposed;
        if (receiverExposed) R.adrenalineExposed = false;
        // v6.2: Superficie de contacto de la mano + puntería al lado débil del receptor
        const contact = chooseContactSurface(S, R, range, loc, rng);
        S.contactCount[contact.id]++;
        let eyePoke = false;
        if (contact.id === 'fingers' && (loc.id === 'mejilla' || loc.id === 'oido' || rng.chance(0.35))) {
          const pokeP = 0.27 * clamp(0.24 + (range.id === 'short' ? 0.14 : 0) + (5 - S.f.exp) * 0.02, 0.15, 0.48); // v6.2.1: ~0,5–1 % de las cachetadas
          if (rng.chance(pokeP)) {
            eyePoke = true;
            S.eyePokes++;
            S.fouls++; ded[si]++;
            const rt = refTag(S.fouls);
            fouls.push({ by: si, kind: 'eyepoke', count: S.fouls, penalty: -1, refCall: rt, text: `⚖️ FALTA — Dedo en el ojo (contacto con punta de dedos) de ${S.f.name}. ${rt}.` });
          }
        }
        // Determinar lado impactado: si el receptor tiene lado débil, la puntería automática lo busca según técnica/inteligencia
        const defaultSide = strikerHand === 'D' ? 'izquierda' : 'derecha';
        let side = defaultSide;
        let targetedWeak = false;
        if (rWeak) {
          const pTargetWeak = clamp(0.62 + (S.f.exp - 3) * 0.06 + (S.d.techBonus || 0) * 1.4, 0.52, 0.86);
          if (rng.chance(pTargetWeak)) { side = rWeak.label; targetedWeak = true; }
          else { side = rWeak.side === 'L' ? 'derecha' : 'izquierda'; }
        }
        const hitSideKey = side === 'izquierda' ? 'L' : 'R';
        const hitOnWeak = !!(rWeak && rWeak.side === hitSideKey);
        if (rWeak) {
          if (hitOnWeak) R.weakSideHitsTaken++;
          else R.healthySideHitsTaken++;
        }
        let weakSideTransF = 1.0, weakSideVulnMult = 1.0, weakSideStatus = null;
        if (rWeak) {
          const protectedWeak = stance.id === 'protect_weak' && stance.weakSide === rWeak.side;
          if (hitOnWeak) {
            weakSideTransF = protectedWeak ? 0.86 : 1.09;
            weakSideVulnMult = protectedWeak ? 0.78 : 1.18;
            weakSideStatus = protectedWeak ? 'protegido' : 'expuesto';
          } else {
            weakSideTransF = protectedWeak ? 1.14 : 1.0;
            weakSideVulnMult = protectedWeak ? 1.24 : 1.0;
            weakSideStatus = protectedWeak ? 'contraparte_expuesta' : 'sano';
          }
        }
        const weakSideInfo = rWeak ? { weakSide: rWeak.side, weakLabel: rWeak.label, hitSide: hitSideKey, hitLabel: side, hitOnWeak, targetedWeak, status: weakSideStatus } : null;

        const armStyle = chooseArmStyle(S, R, tactic, traj, rng);
        S.armStyleCount[armStyle.id]++;
        const bite = computeBite(R, r);
        R.bite = bite.pct;
        const ph = physics(S, R, { speedF: windQ * windup.speedF * range.speedF * tactic.speedF * groggySpdF * weakSpdF * adrSpdF * shoulderSpeedF(S, r) * matSpeedF, armStyle, contactTransF: contact.transF, biteTransF: bite.transF, weakSideTransF, brace, dtN: clamp(1 + 0.08 * rng.normal(), 0.8, 1.25), loc, club, step, dmgS: S.damage, dmgR: R.damage, chinInt: R.chinIntegrity, hydration: R.hydration, careerConcLoad: R.careerConcLoad, wearF: weakHandBefore ? 1.0 : wearFactor(wearBefore) });
        applyAimStance(ph, aim, stance, R.neckStability);
        applyTrajectory(ph, traj);
        // registrar patrón del golpeador y comprobar si la variación rompió la lectura
        const rhythm = rhythmOf(setup);
        const curPat = { windup: windup.count, rhythm, traj: traj.id };
        const keptCues = read.read && read.pattern ? read.cues.filter((k) => read.pattern[k] === curPat[k]) : [];
        const varied = !!(read.read && read.pattern && keptCues.length === 0);
        S.patternHist.push(Object.assign({ setup }, curPat));
        S.trajCount[traj.id]++;
        if (read.read && !varied) R.patternReads++;
        const patternReadInfo = read.read ? { read: true, broken: varied, level: Math.round(read.level * 100), streak: read.streak } : { read: false, broken: false };
        // v5.9: Fatiga de hombro del golpeador
        const shoulderBefore = S.shoulder;
        const maxPow = tactic.id === 'ko' || windup.count === 3;
        if (maxPow) S.maxPowerSlaps++;
        const shLoss = (maxPow ? rng.range(6.5, 10.5) : rng.range(3.2, 5.6)) * (1 + S.damage / 160) * (S.weakHandForced ? 1.25 : 1);
        S.shoulder = clamp(S.shoulder - shLoss, 0, 100);
        let shoulderInjury = null;
        if (S.shoulderInj === 0 && S.shoulder < 72) {
          const pInj = clamp((72 - S.shoulder) / 100 * 0.9 + (maxPow ? 0.05 : 0) + (r >= 4 ? 0.05 : 0), 0, 0.5);
          if (rng.chance(pInj)) {
            S.shoulderInj = S.shoulder < 32 ? 2 : 1;
            shoulderInjury = { level: S.shoulderInj, days: S.shoulderInj === 2 ? 28 : 12, label: S.shoulderInj === 2 ? 'rotura parcial del manguito rotador' : 'tendinopatía del manguito rotador' };
          }
        }
        const shoulderInfo = { before: Math.round(shoulderBefore), after: Math.round(S.shoulder), maxPower: maxPow, injury: shoulderInjury, speedPct: Math.round((1 - shoulderSpeedF(S, r)) * 100) };
        remSlaps[si] = Math.max(0, remSlaps[si] - 1);
        const dmgBefore = R.damage;
        const rep = medical(S, R, ph, { loc, brace, side, stance, adrenalineExposed: receiverExposed, traj, contact, eyePoke, weakSideVulnMult }, rng);
        S.slapsThrown++; R.slapsTaken++;
        const hand = applyHandWear(S, rep.force, rng, armStyle);
        // Sangre de cortes moja la lona tras el impacto
        if (rep.cutOpened || R.cutSev >= 22) {
          const bInc = clamp((rep.cutOpened ? 14 : 6) + R.cutSev * 0.20, 6, 30);
          const rZone = ri === 0 ? 'L' : 'R';
          if (rZone === 'L') { mat.bloodL = clamp(mat.bloodL + bInc, 0, 100); mat.L = clamp(mat.L + bInc * 0.9, 0, 100); mat.R = clamp(mat.R + bInc * 0.35, 0, 100); }
          else { mat.bloodR = clamp(mat.bloodR + bInc, 0, 100); mat.R = clamp(mat.R + bInc * 0.9, 0, 100); mat.L = clamp(mat.L + bInc * 0.35, 0, 100); }
        }
        hand.before = wearBefore;
        S.maxF = Math.max(S.maxF, rep.force); S.maxG = Math.max(S.maxG, rep.aLin); S.maxAlpha = Math.max(S.maxAlpha, rep.alpha);
        S.sumF += rep.force; R.maxRisk = Math.max(R.maxRisk, rep.concRisk);
        const windTxt = windQ > 1.06 ? 'una preparación explosiva' : windQ < 0.94 ? 'una preparación algo titubeante' : 'una preparación firme';

        // Tiempo real: preparación del golpeador (máx. 30 s según reglamento)
        const sym = rep.symptoms;
        // Revisión del médico de ring si el receptor está tocado
        const maxEyeR = Math.max(R.eyeSwellingL, R.eyeSwellingR);
        const cutThreat = R.cutSev >= 66;
        const hurt = !sym.loc && (sym.disorient || sym.balance || rep.vestibularHit || cutThreat || rep.concRisk >= 45 || rep.lac >= 2 || rep.cerv >= 2 || rep.eardrum || rep.fracture || rep.tmj >= 2 || maxEyeR >= 85);
        let check = null;
        if (hurt) {
          const sv = rep.sev;
          const eyesOk = sv + 0.10 * rng.normal() <= 1.06;
          const balOk = rep.vestibularHit ? rng.chance(0.28) : (!(sym.balance && sv > 0.98 && rng.chance(0.7)) && sv + 0.08 * rng.normal() <= 1.12);
          const qOk = sv + 0.10 * rng.normal() <= 1.12;
          const Q = rng.pick([['¿Dónde estás?', 'en el ring'], ['¿En qué ronda estamos?', 'ronda ' + r], ['¿Cómo te llamas?', R.f.name.split(' ')[0]], ['¿Quién te ha golpeado?', S.f.name.split(' ')[0]]]);
          const eyeVisOk = maxEyeR < 85 ? true : (maxEyeR < 94 && rng.chance(0.32));
          const items = [
            { k: 'ojos', label: maxEyeR >= 85 ? 'Visión y ojo cerrado' : 'Seguimiento ocular', ok: maxEyeR >= 85 ? eyeVisOk : eyesOk, txt: maxEyeR >= 85 ? (eyeVisOk ? 'El ojo está muy inflamado pero aún distingue dedos.' : 'Ojo cerrado por inflamación severa: visión obstruida.') : (eyesOk ? 'Sigue la luz con ambos ojos sin nistagmo.' : 'Le cuesta seguir el dedo; mirada lenta/nistagmo.') },
            { k: 'equilibrio', label: 'Equilibrio (tándem)', ok: balOk, txt: balOk ? 'Mantiene el equilibrio con los ojos cerrados.' : (rep.vestibularHit ? 'Vértigo vestibular agudo tras impacto en el oído: pierde la línea al instante.' : 'Se tambalea al caminar en línea.') },
            { k: 'preguntas', label: 'Preguntas de orientación', ok: qOk, txt: qOk ? `${Q[0]} → «${Q[1]}». Correcto.` : `${Q[0]} → duda y responde de forma confusa.` }
          ];
          const cutStop = !!(R.cutSev >= 82 || (R.cutSev >= 72 && R.cutZone === 'ceja' && rng.chance(0.55)));
          if (cutThreat) {
            items[2] = { k: 'corte', label: 'Control de corte y hemorragia', ok: !cutStop, txt: cutStop ? `Corte profundo en ${R.cutZone} (${Math.round(R.cutSev)} %): hemorragia activa incontrolable.` : `Corte en ${R.cutZone} (${Math.round(R.cutSev)} %): sangrado controlado por ahora.` };
          }
          const extra = cutStop ? `Hemorragia severa en ${R.cutZone} (${Math.round(R.cutSev)} %): se requiere sutura urgente.` : rep.eardrum ? 'Sangrado/dolor en el oído.' : (rep.fracture && rep.fractureType !== 'dental') ? (`Sospecha de ${rep.fractureLabel.toLowerCase()}.`) : rep.lac === 3 ? 'Herida profunda sangrante.' : rep.cerv === 3 ? 'Dolor cervical intenso.' : rep.lac === 2 ? 'Corte en el labio/mejilla: se controla el sangrado.' : null;
          const fails = items.filter((x) => !x.ok).length;
          check = { items, extra, fails, dur: Math.round(clamp(Math.max(10, Math.min(rep.ringRec, 30) * 0.8) + 4 * rng(), 10, 27)), stop: false };
        }
        // Resultado
        let outcome = { kind: 'continue' };
        const eyeObstructed = maxEyeR >= 85 && check && !check.items[0].ok;
        const eyeTrauma = eyeObstructed || (R.inj.facial && R.inj.facial.eyeShut >= 2 && (R.inj.facial.cheekSwell >= 2 || R.inj.facial.splitLip >= 1 || R.inj.facial.noseBleed >= 1));
        const vestStop = !!(rep.vestibularHit && check && !check.items[1].ok && (rep.eardrum || rep.tinnitus || check.fails >= 2 || rng.chance(0.45)));
        const cutStopDoc = !!(check && check.items[2] && check.items[2].k === 'corte' && !check.items[2].ok);
        const seriousFrac = !!(rep.fracture && rep.fractureType !== 'dental');
        const doc = cutStopDoc || vestStop || (check && check.fails >= 2) || eyeTrauma || rep.eardrum || seriousFrac || rep.lac === 3 || rep.cerv === 3 ||
          (sym.disorient && sym.balance && rep.ceff > 1.08) || R.damage >= 85 || (rep.concRisk >= 75 && sym.disorient);
        if (sym.loc) {
          if (club) outcome = { kind: 'DQ', winner: ri, text: `⚖️ ¡DESCALIFICACIÓN! ${S.f.name} deja KO a ${R.f.name} con un golpe ilegal (Clubbing). ${R.f.name} gana por DQ.` };
          else outcome = { kind: 'KO', winner: si, text: `¡KO! ${R.f.name} pierde el conocimiento${sym.fencing ? ' y adopta la postura de esgrima' : ''}. ${S.f.name} gana por KO.` };
        } else if (club && (doc || rep.ringRec > 60)) {
          // Un golpe ilegal (clubbing) no otorga TKO limpio al infractor: el receptor recibe tiempo extra de recuperación (o DQ si el infractor llega a 3 faltas)
          rep.ringRec = Math.min(rep.ringRec, 25);
          if (S.fouls >= 3) outcome = { kind: 'DQ', winner: ri, text: `⚖️ ¡DESCALIFICACIÓN! ${S.f.name} acumula 3 faltas tras un golpe ilegal (Clubbing). ${R.f.name} gana por DQ.` };
        } else if (doc) {
          const why = cutStopDoc ? `corte grave sin controlar en ${R.cutZone} (${Math.round(R.cutSev)} %)` : vestStop ? 'afectación vestibular severa (vértigo e inestabilidad sin pérdida de conciencia)' : eyeObstructed ? 'visión obstruida (ojo cerrado por inflamación severa)' : eyeTrauma ? 'ojo cerrado por hematoma periorbital y trauma facial severo' : rep.eardrum ? 'sospecha de perforación timpánica' : seriousFrac ? `sospecha de ${(rep.fractureLabel || 'fractura facial').toLowerCase()}` : rep.lac === 3 ? 'herida profunda' : rep.cerv === 3 ? 'lesión cervical severa' : check && check.fails >= 2 ? 'fallar la evaluación neurológica (' + check.fails + '/3 pruebas)' : 'signos de conmoción cerebral';
          if (check) check.stop = true;
          if (cutStopDoc) outcome = { kind: 'TKO_CUT', winner: si, text: `🩸 El médico de ring detiene el combate por ${why}. ${S.f.name} gana por TKO (Corte).` };
          else outcome = { kind: 'TKO_DOC', winner: si, text: `🩺 El médico de ring detiene el combate por ${why}. ${S.f.name} gana por TKO médico.` };
        } else if (rep.ringRec > 60) {
          outcome = { kind: 'TKO_REC', winner: si, text: `${R.f.name} no se recupera en 60 s (≈${rep.ringRec} s). ${S.f.name} gana por TKO.` };
        } else if (S.fouls >= 3) {
          outcome = { kind: 'DQ', winner: ri, text: `${S.f.name} acumula 3 faltas y es descalificad${ao(S.f)}.` };
        } else if (R.fouls >= 3) {
          outcome = { kind: 'DQ', winner: si, text: `${R.f.name} acumula 3 faltas y es descalificad${ao(R.f)}.` };
        }

        // v5.5: Knockdown con cuenta de protección de 10 s
        const knockdown = makeKnockdown(R, rep, outcome, rng);
        if (knockdown) {
          if (knockdown.koByCount) {
            outcome = { kind: 'KO', koByCount: true, winner: si, text: `🥊 KO (cuenta de 10): ${R.f.name} cae a la lona y no logra levantarse antes del 10. ${S.f.name} gana por KO (cuenta de 10).` };
            if (check) check.stop = true;
          } else {
            kdRound[ri] = Math.max(kdRound[ri] || 0, knockdown.countTo);
            if (!check) {
              const sv = rep.sev;
              const eyesOk = sv + 0.10 * rng.normal() <= 1.08, balOk = sv + 0.08 * rng.normal() <= 1.12, qOk = sv + 0.10 * rng.normal() <= 1.14;
              check = { items: [
                { k: 'ojos', label: 'Seguimiento ocular', ok: eyesOk, txt: eyesOk ? 'Sigue la luz con ambos ojos sin nistagmo.' : 'Le cuesta seguir el dedo; mirada lenta/nistagmo.' },
                { k: 'equilibrio', label: 'Equilibrio (tándem)', ok: balOk, txt: balOk ? 'Mantiene el equilibrio con los ojos cerrados.' : 'Se tambalea al caminar en línea.' },
                { k: 'preguntas', label: 'Preguntas de orientación', ok: qOk, txt: qOk ? 'Responde con claridad a las preguntas.' : 'Duda y responde de forma confusa.' }], extra: 'Evaluación obligatoria tras knockdown.', fails: [eyesOk, balOk, qOk].filter((x) => !x).length, dur: Math.round(clamp(12 + 6 * rng(), 12, 20)), stop: false, afterKnockdown: true };
              if (check.fails >= 2 && outcome.kind === 'continue') { check.stop = true; outcome = { kind: 'TKO_DOC', winner: si, text: `🩺 Tras el knockdown, el médico de ring detiene el combate por fallar la evaluación neurológica (${check.fails}/3 pruebas). ${S.f.name} gana por TKO médico.` }; }
            }
            knockdown.checkMandatory = true;
          }
        }
        const review = makeReview(S, R, { fouls, flinch, aim, stance, force: rep.force }, rng);
        if (review && review.verdict === 'deduct' && !fouls.length && !(review.kind === 'flinching' && flinch) && outcome.kind !== 'KO') {
          const off = review.offender === 'receiver' ? R : S, oi = review.offender === 'receiver' ? ri : si;
          off.fouls++; ded[oi]++;
          review.applied = true;
          fouls.push({ by: oi, kind: review.kind, count: off.fouls, penalty: -1, review: true, text: `⚖️ ${review.text} · ${off.f.name} (${review.suspected}).` });
          if (off.fouls >= 3 && outcome.kind === 'continue') { review.verdict = 'dq'; review.text = '🟥 Revisión arbitral: falta grave / 3.ª falta — Descalificación'; }
        }
        if (review && review.verdict === 'dq' && outcome.kind === 'continue') {
          const oi = review.offender === 'receiver' ? ri : si;
          outcome = { kind: 'DQ', winner: 1 - oi, text: `🟥 ${review.text.replace(/^🟥 /, '')}: ${P[oi].f.name} es descalificad${ao(P[oi].f)}.` };
        }

        // Fase de recuperación en tiempo real (ventana de 30 s)
        let recov = null;
        if (!sym.loc && !(knockdown && knockdown.koByCount)) {
          const isDocStop = outcome.kind === 'TKO_DOC' || outcome.kind === 'TKO_CUT';
          const stopAt = isDocStop ? (check ? check.dur : Math.min(Math.max(rep.ringRec, 8), 60)) : null;
          const end = stopAt != null ? stopAt : rep.ringRec > 60 ? 60 : Math.max(rep.ringRec, check ? check.dur : 0);
          recov = { window: 60, readyAt: rep.ringRec <= 60 && (stopAt == null || rep.ringRec <= stopAt) ? rep.ringRec : null, end, result: isDocStop ? 'doc' : outcome.kind === 'TKO_REC' ? 'tko' : 'ok' };
          // v5.6: penalización real Groggy por recuperación al límite (>42 s de 60 s) o sobrevivir a Knockdown
          if (outcome.kind === 'continue') {
            if (knockdown && knockdown.rose) {
              R.groggy = true;
              R.groggyPen = clamp(0.12 + (knockdown.countTo - 6) * 0.02, 0.12, 0.18);
              R.groggyReason = `superviviente de Knockdown (cuenta de ${knockdown.countTo})`;
              if ((R.damage >= 35 || R.chinIntegrity < 70) && rng.chance(0.80)) {
                R.adrenaline = { active: true, boostPct: rng.int(8, 12), reason: 'supervivencia a Knockdown' };
              }
            } else if (rep.ringRec > 42 && rep.ringRec <= 60) {
              R.groggy = true;
              R.groggyPen = clamp(0.10 + ((rep.ringRec - 42) / 18) * 0.08, 0.10, 0.18);
              R.groggyReason = `recuperación al límite (${rep.ringRec} s / 60 s)`;
            } else {
              R.groggy = false; R.groggyPen = 0; R.groggyReason = '';
            }
          }
        }

        // Efecto percibido por los 3 jueces (potencia, técnica/limpieza y daño visible)
        eff[ri] = rep.ceff + (sym.disorient ? 0.18 : 0) + (sym.balance ? 0.25 : 0) + 0.004 * Math.min(rep.ringRec, 40) + (sym.loc ? 1 : 0);
        effSym[ri] = (sym.balance && rep.ringRec > 15) || rep.concRisk >= 62 ? 1 : 0;
        rForce[si] = (rep.force / 3200) + (rep.aLin / 75);
        rTech[si] = (loc.id === 'cheek' ? 0.55 : loc.id === 'jaw' ? 0.45 : 0.25) + (fouls.length ? -0.45 : 0.25) + (tactic.id === 'safe' ? 0.18 : 0) + rep.ceff * 0.45;
        rVis[si] = (rep.dmgInc / 18) + (rep.facialTags ? rep.facialTags.length * 0.22 : 0) + (sym.balance ? 0.4 : 0) + (sym.disorient ? 0.25 : 0);

        let line;
        const nm = (x) => x.f.name;
        if (sym.loc) line = `${nm(R)} cae inconsciente`;
        else if (knockdown) line = `${nm(R)} cae a la lona: ¡el árbitro inicia la cuenta de protección!`;
        else if (sym.balance) line = `${nm(R)} pierde el equilibrio${sym.disorient ? ' y queda desorientad' + ao(R.f) : ''}; se recupera en ≈${rep.ringRec} s`;
        else if (sym.disorient) line = `${nm(R)} queda desorientad${ao(R.f)} unos segundos (≈${rep.ringRec} s)`;
        else line = `${nm(R)} aguanta bien el golpe`;

        const comm = buildCommentary(S, R, { rep, fouls, tactic, outcome, dmgBeforeS, weightDiff: R.f.weight - S.f.weight, heightDiff: R.f.height - S.f.height }, rng);
        const postOdds = outcome.kind !== 'continue'
          ? { win: outcome.winner === 0 ? [100, 0] : [0, 100], ko: outcome.winner === 0 ? [outcome.kind === 'KO' || outcome.kind.startsWith('TKO') ? 100 : 0, 0] : [0, outcome.kind === 'KO' || outcome.kind.startsWith('TKO') ? 100 : 0], odds: outcome.winner === 0 ? [1.0, 99] : [99, 1.0] }
          : estimateOdds(P, { rem: remSlaps, scoreDiff: scoreDiff0 + (ded[1] - ded[0]) * 3, fouls: [P[0].fouls, P[1].fouls] });
        ev.push({
          type: 'slap', n, round: r, k, totalSlaps: rounds * 2, striker: si, receiver: ri, loc: loc.label, locId: loc.id,
          side, faceSide: side === 'izquierda' ? 'L' : 'R', windQ, windTxt, brace, club, step, flinch, fouls, tactic, report: rep, setup, check, recov,
          aim, stance, windup, range, knockdown, review, hand, handWear: [P[0].handWear, P[1].handWear], cutStopDoc: !!cutStopDoc,
          traj, armStyle, contact, eyePoke, weakSideInfo, bite, matSlip, patternRead: patternReadInfo, shoulder: shoulderInfo, shoulderState: [Math.round(P[0].shoulder), Math.round(P[1].shoulder)],
          strikerGroggy, receiverGroggy: R.groggy ? { active: true, penPct: Math.round(R.groggyPen * 100), reason: R.groggyReason } : null,
          strikerAdrenaline, receiverAdrenaline: R.adrenaline && R.adrenaline.active ? Object.assign({}, R.adrenaline) : null,
          receiverExposed, vestibularHit: !!rep.vestibularHit, vestStop: !!vestStop,
          strikerHand, weakHand: weakHandBefore, handSwitch: !!(hand && hand.forcedSwitch),
          eyeObstructed: !!eyeObstructed,
          odds: postOdds, commentary: comm.commentary, crowd: comm.crowd,
          headline: `${fmt(rep.force)} N · ${fmt(rep.aLin)} g · conmoción ${fmt(rep.concRisk)} %`,
          text: `${nm(S)} golpea a ${nm(R)} en ${loc.label} (${side}) tras ${windTxt}: ${line}.`,
          outcome, dmgBefore, faceAfter: [faceOf(P[0], false), faceOf(P[1], false)], state: snap()
        });
        if (outcome.kind !== 'continue') { ended = { si, ri, outcome, round: r }; }
        else {
          // v6.0: pausa arbitral para limpiar la lona si está muy mojada
          const maxWet = Math.max(mat.L, mat.R);
          if (maxWet >= 54 && rng.chance(clamp((maxWet - 44) / 65, 0.35, 0.85))) {
            const hadBlood = Math.max(mat.bloodL, mat.bloodR) >= 12;
            const pauseSec = rng.int(18, 32);
            const wetBefore = Math.round(maxWet);
            mat.L = Math.round(mat.L * 0.14); mat.R = Math.round(mat.R * 0.14);
            mat.bloodL = Math.round(mat.bloodL * 0.10); mat.bloodR = Math.round(mat.bloodR * 0.10);
            mat.wipes++;
            P.forEach((p) => {
              p.shoulder = clamp(p.shoulder + 4, 0, 100);
              p.neckStability = clamp(p.neckStability + 3, 0, 100);
              if (p.groggy && rng.chance(0.45)) { p.groggy = false; p.groggyPen = 0; p.groggyReason = ''; }
              p.patternHist = []; // la pausa corta el ritmo del golpeador
            });
            ev.push({
              type: 'mat_wipe', round: r, pauseSec, hadBlood, wetBefore,
              text: `🧹 Pausa arbitral (${pauseSec} s): secan la lona (${hadBlood ? 'sangre y sudor' : 'sudor'}, ${wetBefore} % de humedad). Se corta el ritmo y ambos recuperan aire.`,
              state: snap()
            });
          }
        }
      }
      roundEffects.push(eff); foulPts.push(ded);
      if (!ended) {
        // v5.3: 3 jueces independientes con sesgos realistas (Potencia / Técnica / Daño visible) → 10-9 o 10-8
        const baseDiff = eff[1] - eff[0];
        const fDiff = rForce[0] - rForce[1];
        const tDiff = rTech[0] - rTech[1];
        const vDiff = rVis[0] - rVis[1];
        const judgeMargins = [
          0.60 * baseDiff + 0.40 * fDiff + 0.14 * rng.normal(),
          0.50 * baseDiff + 0.50 * tDiff + 0.14 * rng.normal(),
          0.48 * baseDiff + 0.52 * vDiff + 0.14 * rng.normal()
        ];
        const cards = judgeMargins.map((m) => {
          let a = 10, b = 10;
          const big = Math.abs(m) > 0.68 || ((m > 0 ? effSym[1] : effSym[0]) && Math.abs(m) > 0.34);
          if (m > 0.04) { a = 10; b = big ? 8 : 9; } else if (m < -0.04) { b = 10; a = big ? 8 : 9; }
          a = Math.max(6, a - ded[0]); b = Math.max(6, b - ded[1]);
          return [a, b];
        });
        let kdWinner = -1;
        if (kdRound[0] && !kdRound[1]) kdWinner = 1; else if (kdRound[1] && !kdRound[0]) kdWinner = 0;
        else if (kdRound[0] && kdRound[1] && kdRound[0] !== kdRound[1]) kdWinner = kdRound[0] > kdRound[1] ? 1 : 0;
        if (kdWinner >= 0) cards.forEach((c) => { c[kdWinner] = 10; c[1 - kdWinner] = Math.min(c[1 - kdWinner], 8); });
        cards.forEach((c) => { scoreDiff0 += c[0] - c[1]; });
        roundCards.push({ round: r, cards, ded: ded.slice(), knockdown: kdWinner >= 0, kdCounts: kdRound.slice() });
        // v5.7: Adrenalina al sobrevivir una ronda 10-8 en contra con vitalidad/mandíbula crítica
        const lost108 = [0, 1].find((idx) => cards.filter((c) => c[1 - idx] - c[idx] >= 2).length >= 2);
        if (lost108 != null && !P[lost108].adrenaline && (P[lost108].damage >= 40 || P[lost108].chinIntegrity < 65) && rng.chance(0.70)) {
          P[lost108].adrenaline = { active: true, boostPct: rng.int(8, 12), reason: `ronda ${r} (10-8 en contra)` };
        }
        ev.push({ type: 'round', round: r, cards, ded, knockdown: kdWinner >= 0, kdCounts: kdRound.slice(), judgeNames: JUDGE_NAMES, text: roundText(P, cards, r, ded) + (kdWinner >= 0 ? ` 🥊 Knockdown: ronda 10-8 para ${P[kdWinner].f.name}.` : ''), state: snap() });
        // v5.8: Intervención del cutman entre rondas para cerrar cortes activos
        if (r < rounds && !ended) {
          for (const ci of [0, 1]) {
            const pC = P[ci];
            if (pC.cutSev >= 22) {
              const before = Math.round(pC.cutSev);
              const good = rng.chance(pC.cutSev >= 72 ? 0.45 : 0.72);
              const drop = good ? rng.range(16, 32) : rng.range(4, 11);
              pC.cutSev = clamp(pC.cutSev - drop, 8, 100);
              const after = Math.round(pC.cutSev);
              if (good) pC.cutmanSaves++;
              ev.push({
                type: 'cutman', round: r, fighter: ci, zone: pC.cutZone, side: pC.cutSide,
                before, after, ok: good, state: snap(),
                text: good
                  ? `🩹 Cutman controla el corte en ${pC.cutZone} de ${pC.f.name} (${before} % → ${after} %) con adrenalina y vaselina.`
                  : `🩸 El cutman intenta cerrar el corte en ${pC.cutZone} de ${pC.f.name}, pero sigue sangrando (${before} % → ${after} %).`
              });
            }
          }
        }
        // v5.7: Parada de esquina / Tirar la toalla (Corner Stoppage) entre rondas
        if (r < rounds && !ended) {
          for (const li of [0, 1]) {
            const behind = (li === 0 ? -scoreDiff0 : scoreDiff0);
            const pL = P[li], reasons = [];
            if (pL.chinIntegrity < 42) reasons.push(`mandíbula crítica (${Math.round(pL.chinIntegrity)} %)`);
            if (Math.max(pL.eyeSwellingL, pL.eyeSwellingR) >= 72) reasons.push(`ojo muy inflamado (${Math.round(Math.max(pL.eyeSwellingL, pL.eyeSwellingR))} %)`);
            if (pL.weakHandForced) reasons.push('mano dominante lesionada');
            if (pL.neckStability < 42) reasons.push(`cuello al límite (${Math.round(pL.neckStability)} %)`);
            if (pL.damage >= 66) reasons.push(`daño severo (${Math.round(pL.damage)} %)`);
            if (behind >= 2 && reasons.length >= 2 && rng.chance(clamp(0.32 + (reasons.length - 2) * 0.22 + (behind >= 4 ? 0.18 : 0), 0.30, 0.85))) {
              pL.cornerStopped = true;
              const wi = 1 - li;
              const stopTxt = `🏳️ PARADA DE ESQUINA: la esquina de ${pL.f.name} tira la toalla tras la ronda ${r} (${reasons.join(', ')}) para evitar una lesión grave. ${P[wi].f.name} gana por TKO (Parada de esquina).`;
              const cornerOutcome = { kind: 'TKO_CORNER', winner: wi, text: stopTxt };
              ev.push({ type: 'corner_stop', round: r, loser: li, winner: wi, reasons, state: snap(), text: stopTxt });
              ended = { si: wi, ri: li, outcome: cornerOutcome, round: r };
              break;
            }
          }
        }
      }
    }

    // Comprobar si hay empate tras las rondas reglamentarias → v5.4 Asalto Extra (Overtime / Muerte súbita)
    let overtime = false;
    const sumCards = () => {
      const t2 = [0, 0], cAll = [[0, 0], [0, 0], [0, 0]];
      ev.filter((e) => e.type === 'round').forEach((e) => e.cards.forEach((c, j) => { cAll[j][0] += c[0]; cAll[j][1] += c[1]; t2[0] += c[0]; t2[1] += c[1]; }));
      const ws = cAll.map((c) => c[0] > c[1] ? 0 : c[1] > c[0] ? 1 : -1);
      const wa = ws.filter((w) => w === 0).length, wb = ws.filter((w) => w === 1).length;
      return { tot: t2, cardsAll: cAll, wins: ws, a: wa, b: wb, winner: wa > wb ? 0 : wb > wa ? 1 : -1 };
    };
    if (!ended && sumCards().winner === -1 && opts.noOvertime !== true) {
      overtime = true;
      const otRound = rounds + 1;
      const otWin = rng() < 0.5 ? 0 : 1, otHeads = rng() < 0.5;
      const otOrder = [otWin, 1 - otWin];
      const otOdds = estimateOdds(P, { rem: [1, 1], scoreDiff: scoreDiff0, fouls: [P[0].fouls, P[1].fouls], firstStriker: otWin });
      ev.push({
        type: 'ot_toss', round: otRound, isOT: true, winner: otWin, heads: otHeads, odds: otOdds,
        text: `⚡ SORTEO DE DESEMPATE · OVERTIME: sale ${otHeads ? 'cara' : 'cruz'}. ${P[otWin].f.name} golpea primero en el asalto extra.`,
        state: snap()
      });
      const eff = [0, 0], effSym = [0, 0], rForce = [0, 0], rTech = [0, 0], rVis = [0, 0], ded = [0, 0];
      for (let k = 0; k < 2 && !ended; k++) {
        const si = otOrder[k], ri = 1 - si, S = P[si], R = P[ri];
        n++;
        const tactic = chooseTactic(S, R, { r: otRound, rounds: otRound, scoreDiff: 0, myFouls: S.fouls }, rng);
        const fouls = [];
        const e = S.f.exp, fatigueF = 1 + clamp(S.damage / 110, 0, 0.55);
        const club = rng.chance(clamp((0.034 + (6 - e) * 0.009) * tactic.foulF * fatigueF, 0.008, 0.30));
        const step = rng.chance(clamp((0.036 + (6 - e) * 0.009) * tactic.foulF * fatigueF, 0.008, 0.28));
        const refTag = (cnt) => cnt >= 3 ? '3.ª falta · ¡DESCALIFICACIÓN (DQ)!' : cnt === 2 ? '2.ª falta · Última advertencia (−1 pt)' : '1.ª falta · Aviso oficial (−1 pt)';
        if (club) { S.fouls++; ded[si]++; fouls.push({ by: si, kind: 'clubbing', count: S.fouls, penalty: -1, refCall: refTag(S.fouls), text: `⚖️ FALTA (OT) — Clubbing de ${S.f.name}. ${refTag(S.fouls)}.` }); }
        if (step) { S.fouls++; ded[si]++; fouls.push({ by: si, kind: 'stepping', count: S.fouls, penalty: -1, refCall: refTag(S.fouls), text: `⚖️ FALTA (OT) — Stepping de ${S.f.name}. ${refTag(S.fouls)}.` }); }
        const loc = pickLoc(rng, S, tactic.accBonus);
        const windQ = clamp(1 + 0.06 * rng.normal(), 0.85, 1.15);
        const brace = clamp(R.d.brace + 0.1 * rng.normal(), 0.5, 1.2);
        const dmgBeforeS = S.damage, dmgBefore = [P[0].damage, P[1].damage];
        const ph = physics(S, R, { speedF: windQ * tactic.speedF * (S.weakHandForced ? 0.78 : 1) * (S.groggy ? (1 - S.groggyPen) : 1) * (club ? 1.07 : 1) * (step ? 1.05 : 1), brace, dtN: clamp(1 + 0.06 * rng.normal(), 0.88, 1.15), loc, dmgS: S.damage, dmgR: R.damage, chinInt: R.chinIntegrity, wearF: S.weakHandForced ? 1.0 : wearFactor(S.handWear) });
        const side = S.activeHand === 'D' ? 'izquierda' : 'derecha';
        const rep = medical(S, R, ph, { loc, brace, side }, rng);
        const sym = rep.symptoms;
        const setup = Math.round(clamp(7 + rng.normal() * 3, 4, 24));
        const windTxt = windQ > 1.05 ? 'carga completa' : windQ < 0.94 ? 'carga corta' : 'carga media';
        let outcome = { kind: 'continue', text: '' }, check = null;
        if (sym.loc) outcome = { kind: 'KO', winner: si, text: `${R.f.name} cae inconsciente en Overtime. KO definitivo.` };
        else if (rep.ringRec > 30) outcome = { kind: 'TKO_REC', winner: si, text: `${R.f.name} no logra recuperarse en 30 s en Overtime. TKO.` };
        else {
          const needCheck = sym.balance || sym.disorient || rep.concRisk >= 35 || rep.eardrum || rep.fracture || (rep.facial && rep.facial.eyeShut >= 2);
          if (needCheck) {
            const pEye = !sym.disorient && rng.chance(clamp(1 - rep.concRisk / 130, 0.25, 0.98));
            const pBal = !sym.balance && rng.chance(clamp(1 - rep.concRisk / 120, 0.25, 0.98));
            const pOri = rng.chance(clamp(1 - rep.concRisk / 110, 0.3, 0.99));
            const fails = [!pEye, !pBal, !pOri].filter(Boolean).length;
            const eyeTrauma = !!(rep.facial && rep.facial.eyeShut >= 2 && R.damage >= 42);
            const stop = fails >= 2 || rep.fracture || (R.damage >= 88 && rep.concRisk >= 55) || eyeTrauma;
            check = { dur: Math.round(clamp(8 + fails * 3 + rng.range(0, 3), 8, 18)), stop, items: [{ label: 'Seguimiento ocular', ok: pEye }, { label: 'Equilibrio', ok: pBal }, { label: 'Preguntas de orientación', ok: pOri }] };
            if (stop) outcome = { kind: 'TKO_DOC', winner: si, text: `El médico de ring detiene el combate en Overtime (TKO médico).` };
          }
        }
        if (outcome.kind === 'continue' && S.fouls >= 3) outcome = { kind: 'DQ', winner: ri, text: `${S.f.name} acumula 3 faltas en Overtime y es descalificad${ao(S.f)}.` };
        let recov = null;
        if (!sym.loc) {
          const stopAt = outcome.kind === 'TKO_DOC' ? (check ? check.dur : Math.min(Math.max(rep.ringRec, 8), 30)) : null;
          const end = stopAt != null ? stopAt : rep.ringRec > 30 ? 30 : Math.max(rep.ringRec, check ? check.dur : 0);
          recov = { window: 30, readyAt: rep.ringRec <= 30 && (stopAt == null || rep.ringRec <= stopAt) ? rep.ringRec : null, end, result: outcome.kind === 'TKO_DOC' ? 'doc' : outcome.kind === 'TKO_REC' ? 'tko' : 'ok' };
        }
        eff[ri] = rep.ceff + (sym.disorient ? 0.18 : 0) + (sym.balance ? 0.25 : 0) + 0.004 * Math.min(rep.ringRec, 40) + (sym.loc ? 1 : 0);
        effSym[ri] = (sym.balance && rep.ringRec > 15) || rep.concRisk >= 62 ? 1 : 0;
        rForce[si] = (rep.force / 3200) + (rep.aLin / 75);
        rTech[si] = (loc.id === 'cheek' ? 0.55 : loc.id === 'jaw' ? 0.45 : 0.25) + (fouls.length ? -0.45 : 0.25) + rep.ceff * 0.45;
        rVis[si] = (rep.dmgInc / 18) + (rep.facialTags ? rep.facialTags.length * 0.22 : 0) + (sym.balance ? 0.4 : 0) + (sym.disorient ? 0.25 : 0);
        const nm = (x) => x.f.name;
        const line = sym.loc ? `${nm(R)} cae inconsciente` : sym.balance ? `${nm(R)} pierde el equilibrio (≈${rep.ringRec} s)` : sym.disorient ? `${nm(R)} queda desorientad${ao(R.f)}` : `${nm(R)} aguanta el impacto`;
        const comm = buildCommentary(S, R, { rep, fouls, tactic, outcome, dmgBeforeS, weightDiff: R.f.weight - S.f.weight, heightDiff: R.f.height - S.f.height }, rng);
        ev.push({
          type: 'slap', n, round: otRound, isOT: true, roundLabel: 'OT', k, totalSlaps: rounds * 2 + 2, striker: si, receiver: ri, loc: loc.label, locId: loc.id,
          side, faceSide: side === 'izquierda' ? 'L' : 'R', windQ, windTxt, brace, club, step, flinch: false, fouls, tactic, report: rep, setup, check, recov,
          odds: otOdds, commentary: comm.commentary, crowd: comm.crowd,
          headline: `⚡ OT · ${fmt(rep.force)} N · ${fmt(rep.aLin)} g · conmoción ${fmt(rep.concRisk)} %`,
          text: `[OT] ${nm(S)} golpea a ${nm(R)} en ${loc.label} (${side}): ${line}.`,
          outcome, dmgBefore, faceAfter: [faceOf(P[0], false), faceOf(P[1], false)], state: snap()
        });
        if (outcome.kind !== 'continue') { ended = { si, ri, outcome, round: otRound }; }
      }
      if (!ended) {
        const baseDiff = eff[1] - eff[0], fDiff = rForce[0] - rForce[1], tDiff = rTech[0] - rTech[1], vDiff = rVis[0] - rVis[1];
        const margins = [0.60 * baseDiff + 0.40 * fDiff + 0.08 * rng.normal(), 0.50 * baseDiff + 0.50 * tDiff + 0.08 * rng.normal(), 0.48 * baseDiff + 0.52 * vDiff + 0.08 * rng.normal()];
        // En Overtime no se permiten rondas 10-10: cada juez debe decantarse por uno
        const otCards = margins.map((m) => {
          const w0 = m >= 0;
          const big = Math.abs(m) > 0.65;
          let a = w0 ? 10 : (big ? 8 : 9), b = w0 ? (big ? 8 : 9) : 10;
          a = Math.max(6, a - ded[0]); b = Math.max(6, b - ded[1]);
          if (a === b) { if (w0) a++; else b++; }
          return [a, b];
        });
        roundCards.push({ round: otRound, isOT: true, label: 'OT', cards: otCards, ded: ded.slice() });
        ev.push({ type: 'round', round: otRound, isOT: true, label: 'OT', cards: otCards, ded, judgeNames: JUDGE_NAMES, text: `⚡ Asalto Extra (OT): ${otCards.map((c) => c.join('-')).join(' · ')}.`, state: snap() });
      }
    }

    // Resultado final
    const sc = sumCards();
    const tot = sc.tot, cardsAll = sc.cardsAll;
    let result;
    if (ended) {
      const o = ended.outcome;
      const method = o.kind === 'KO' ? (o.koByCount ? 'KO (cuenta de 10)' : 'KO') : o.kind === 'DQ' ? 'DQ' : o.kind === 'TKO_CUT' ? 'TKO (Corte)' : o.kind === 'TKO_CORNER' ? 'TKO (Parada de esquina)' : o.kind === 'TKO_DOC' ? 'TKO médico' : 'TKO';
      result = { method, detail: o.kind, winner: o.winner, text: o.text, round: ended.round, slap: n, overtime };
    } else {
      const wins = sc.wins, a = sc.a, b = sc.b;
      let winner = sc.winner, kind;
      if (winner === -1) {
        const otEv = ev.find((e) => e.type === 'round' && e.isOT);
        if (otEv) {
          const ow0 = otEv.cards.filter((c) => c[0] > c[1]).length;
          winner = ow0 >= 2 ? 0 : 1;
        } else {
          winner = P[0].damage <= P[1].damage ? 0 : 1;
        }
      }
      const ties = wins.filter((w) => w === -1).length;
      if (overtime) kind = 'Decisión en Overtime';
      else if (Math.max(a, b) === 3) kind = 'Decisión unánime';
      else kind = (Math.min(a, b) === 0 && ties >= 1) ? 'Decisión mayoritaria' : 'Decisión dividida';
      const cs = cardsAll.map((c) => c.join('-')).join(', ');
      result = { method: kind, detail: 'decision', winner, round: overtime ? rounds + 1 : rounds, slap: n, cards: cardsAll, overtime,
        text: `${P[winner].f.name} gana por ${kind.toLowerCase()} (${cs}).` };
    }
    result.totals = tot; result.cardsAll = cardsAll; result.roundCards = roundCards; result.judgeNames = JUDGE_NAMES;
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
    if (p.vestibularHits > 0) { days += 12 * Math.min(p.vestibularHits, 2); notes.push(`Afectación vestibular / equilibrio (${p.vestibularHits} impacto${p.vestibularHits === 1 ? '' : 's'} en oído): valoración ORL y pruebas vestibulares.`); }
    if (I.fractures && I.fractures.length) {
      I.fractures.forEach((fr) => {
        days += fr.days || 35;
        notes.push(`🦴 ${fr.label} (lado ${fr.side}): baja estimada de ${fr.days} días (${fr.sequela}).`);
      });
    } else if (I.fracture) { days += 60; notes.push('Sospecha de fractura facial: radiografía/TAC maxilofacial.'); }
    if (I.secondImpact) { days = Math.max(days + 210, 240); notes.push('🚨 SÍNDROME DE SEGUNDO IMPACTO: lesión cerebral catastrófica sobre encéfalo no recuperado. Baja médica prolongada y marca permanente en la ficha.'); }
    if (I.eyePoke > 0) { days += 10; notes.push('👁️ Lesión ocular por dedo en el ojo: valoración oftalmológica urgente.'); }
    else if (I.tmj >= 1) { days += I.tmj === 2 ? 14 : 7; notes.push('Dolor/sobrecarga de la articulación temporomandibular: reposo y valoración.'); }
    if (I.dental >= 1) { days += I.dental === 2 ? 10 : 4; notes.push('Posible daño dental: revisión odontológica.'); }
    days += [0, 3, 7, 14][I.lacMax];
    if (I.lacMax >= 2) notes.push('Herida en labio/mejilla: limpieza, valorar sutura y profilaxis antitetánica.');
    days += [0, 0, 10, 30][I.cervMax];
    if (I.cervMax >= 2) notes.push('Estrés cervical significativo: valoración de columna cervical.');
    if (p.weakHandForced) { days += 14; notes.push(`Lesión aguda de mano dominante en combate (forzado a cambiar a mano ${p.activeHand === 'I' ? 'izquierda' : 'derecha'}): inmovilización y valoración traumatológica.`); }
    else if (p.handInj >= 1) { days += [0, 3, 10, 28][p.handInj]; notes.push(`${HAND_LBL[p.handInj]} por los impactos lanzados: reposo y valoración traumatológica de mano/muñeca.`); }
    if (p.knockdowns > 0) { days += 14 * Math.min(p.knockdowns, 2); notes.push(`Sufrió ${p.knockdowns} knockdown${p.knockdowns === 1 ? '' : 's'}: protocolo de conmoción y revisión neurológica.`); }
    if (p.cutStitches > 0) { days += p.cutStitches >= 8 ? 18 : p.cutStitches >= 5 ? 12 : 7; notes.push(`🩸 Laceración facial en ${p.cutZone || 'mejilla'} (≈${p.cutStitches} puntos de sutura): cura estéril y retirada de puntos en 7–10 días.`); }
    if (p.mgDisplaceCount > 0) { notes.push(`🦷 El protector bucal (${p.mouthguard === 'custom' ? 'a medida' : 'estándar'}) se desplazó ${p.mgDisplaceCount} ${p.mgDisplaceCount === 1 ? 'vez' : 'veces'} durante el combate.`); }
    if (p.hydration < 82) { notes.push(`💧 Deshidratación acusada tras el corte de peso (hidratación ${p.hydration} %): rehidratación oral/IV y control renal.`); }
    if (p.careerConcLoad >= 25) { notes.push(`🧠 Carga neurológica de carrera acumulada (${p.careerConcLoad} %): seguimiento neurológico estricto.`); }
    const stopped = result.detail === 'TKO_DOC' || result.detail === 'TKO_CUT' || result.detail === 'TKO_REC' || result.detail === 'KO' || result.detail === 'DQ';
    const received = p.slapsTaken > 0;
    if (p.shoulderInj > 0) { days += p.shoulderInj === 2 ? 28 : 12; notes.push(`💪 Lesión de hombro (${p.shoulderInj === 2 ? 'rotura parcial' : 'tendinopatía'} del manguito rotador, hombro al ${Math.round(p.shoulder)} %): reposo y valoración traumatológica.`); }
    else if (p.shoulder < 45) { days += 3; notes.push(`💪 Sobrecarga severa de hombro (${Math.round(p.shoulder)} %): fisioterapia.`); }
    // v5.9: conmoción retardada no diagnosticada en el combate (aparece horas después)
    let delayed = null;
    if (received && !I.loc && (I.concEvents > 0 || p.maxRisk >= 38)) {
      const pDel = clamp(0.16 + I.concEvents * 0.09 + Math.max(0, p.maxRisk - 38) * 0.006 + p.knockdowns * 0.06, 0.12, 0.62);
      const h = ((p.maxRisk * 7.3 + p.damage * 3.1 + p.slapsTaken * 11 + i * 17) % 100) / 100;
      if (h < pDel) delayed = { revealHours: Math.round(2 + ((p.damage * 5 + p.maxRisk) % 7)), extraDays: Math.round(7 + I.concEvents * 4 + Math.max(0, p.maxRisk - 40) * 0.2), revealed: false };
    }
    if (p.cornerStopped) { notes.push('🏳️ Parada preventiva de esquina (tiraron la toalla): se evitó castigo extremo y 30–60 días adicionales de baja neurológica.'); }
    else if (result.winner !== i && stopped && result.detail !== 'DQ') days += 14;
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
      cerv: CERV[I.cervMax], inj: I, fouls: p.fouls, handWear: Math.round(p.handWear), handInj: p.handInj, handInjLabel: HAND_LBL[p.handInj], knockdowns: p.knockdowns,
      chinIntegrity: Math.round(p.chinIntegrity), neckStability: Math.round(p.neckStability == null ? 100 : p.neckStability),
      vestibularHits: p.vestibularHits || 0, cornerStopped: !!p.cornerStopped,
      cutSev: Math.round(p.cutSev || 0), cutZone: p.cutZone, cutSide: p.cutSide, cutStitches: p.cutStitches || 0,
      hydration: p.hydration, weightCut: p.weightCut, mouthguard: p.mouthguard, mgDisplaceCount: p.mgDisplaceCount || 0,
      careerConcLoad: Math.round(p.careerConcLoad || 0),
      weakHandForced: !!p.weakHandForced, activeHand: p.activeHand,
      eyeSwellingL: Math.round(p.eyeSwellingL), eyeSwellingR: Math.round(p.eyeSwellingR),
      face: { before: faceOf(p, true), after: faceOf(p, false) },
      sideDamage: Object.assign({}, p.sideDamage), sideInj: { L: Object.assign({}, p.sideInj.L), R: Object.assign({}, p.sideInj.R) },
      carry: { damage: p.damage, tisL: p.tis.izquierda, tisR: p.tis.derecha, earL: p.ear.izquierda, earR: p.ear.derecha, sideDmgL: p.sideDamage.L, sideDmgR: p.sideDamage.R,
        chin: Math.round(p.chinIntegrity), neck: Math.round(p.neckStability == null ? 100 : p.neckStability), eyeSwL: Math.round(p.eyeSwellingL), eyeSwR: Math.round(p.eyeSwellingR),
        handWear: Math.round(p.handWear), handInj: p.handInj, cutSev: Math.round(p.cutSev || 0), cutZone: p.cutZone, cutSide: p.cutSide, shoulder: Math.round(p.shoulder) },
      shoulder: Math.round(p.shoulder), shoulderInj: p.shoulderInj || 0, patternReads: p.patternReads || 0, trajCount: Object.assign({}, p.trajCount),
      armStyleCount: Object.assign({}, p.armStyleCount), contactCount: Object.assign({}, p.contactCount), eyePokes: p.eyePokes || 0,
      fractures: (I.fractures || []).slice(), secondImpact: !!I.secondImpact,
      weakSideHitsTaken: p.weakSideHitsTaken || 0, healthySideHitsTaken: p.healthySideHitsTaken || 0,
      bite: Math.round(p.bite), koFear: Math.round(p.koFear || 0), matSlips: p.matSlips || 0,
      delayedConc: delayed,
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
      eyeL: Math.max(eye(tL, eL), before ? 0 : (p.eyeSwellingL >= 85 ? 2 : p.eyeSwellingL >= 55 ? 1 : 0)),
      eyeR: Math.max(eye(tR, eR), before ? 0 : (p.eyeSwellingR >= 85 ? 2 : p.eyeSwellingR >= 55 ? 1 : 0)),
      eyeSwellingL: before ? 0 : Math.round(p.eyeSwellingL || 0), eyeSwellingR: before ? 0 : Math.round(p.eyeSwellingR || 0),
      cutSev: before ? 0 : Math.round(p.cutSev || 0), cutZone: before ? null : p.cutZone, cutSide: before ? null : p.cutSide,
      lac: before ? 0 : I.lacMax, lacSide: I.lacSide, lacLoc: I.lacLoc,
      tmj: before ? 0 : I.tmj, tmjSide: I.tmjSide, dental: before ? 0 : I.dental,
      eardrum: !before && I.eardrum, eardrumSide: I.eardrumSide,
      dazed: !before && (I.concEvents > 0 || I.loc), ko: !before && I.loc, damage: before ? p.init.damage : p.damage,
      sideDamage: before ? { L: 0, R: 0 } : Object.assign({}, p.sideDamage || { L: 0, R: 0 }),
      sideInj: before ? { L: { swelling: 0, bruise: 0, cut: 0, jaw: 0 }, R: { swelling: 0, bruise: 0, cut: 0, jaw: 0 } } : { L: Object.assign({}, (p.sideInj && p.sideInj.L) || {}), R: Object.assign({}, (p.sideInj && p.sideInj.R) || {}) },
      facial: before ? { cheekSwell: 0, eyeShut: 0, splitLip: 0, noseBleed: 0, jawBruise: 0, side: 'izquierda' } : Object.assign({}, I.facial || {})
    };
  }

  return { TRAJS, ARM_STYLES, CONTACT_SURFACES, simulateFight, faceOf, nominalSlap, estimateOdds, TACTICS, DIVISIONS, weightDivision, normalize, derive, anthro, DERIVED, makeRng, LIMITS, EXP_LABELS, fmt, newState, physics, LOCS };
});

/* Calibración v6.2.1 con motor puro (Node). Muestras grandes y reproducibles. */
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const path = require('path');
const fs = require('fs');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');

const fa = { name: 'Alpha', sex: 'M', age: 29, height: 184, weight: 96, neck: 41, handLen: 19.5, reach: 77, hand: 4, chin: 3, exp: 4, bodyFat: 15, dominant: 'D' };
const fb = { name: 'Beta', sex: 'M', age: 30, height: 182, weight: 94, neck: 40, handLen: 19, reach: 75, hand: 4, chin: 3, exp: 3, bodyFat: 16, dominant: 'D' };
const BORDER = { base: 94, score: 85, drop: 9, passed: true, borderline: true };

function forcedSis() {
  // Copia aislada del motor: solo esta copia fuerza la tirada del segundo impacto.
  let src = fs.readFileSync(path.join(ROOT, 'sim.js'), 'utf8');
  const needle = 'const secondImpact = !!(sisProb > 0 && rng.chance(sisProb));';
  if (!src.includes(needle)) throw new Error('No se encontró la tirada de segundo impacto');
  src = src.replace(needle, 'const secondImpact = !!(sisProb > 0 && (rng(), true));');
  const mod = { exports: {} };
  vm.runInNewContext(src, { module: mod, exports: mod.exports, console });
  const S = mod.exports;
  const healthy = S.simulateFight(fa, fb, { seed: 4242, rounds: 3 });
  const forced = S.simulateFight(fa, fb, { seed: 4242, rounds: 3, init: [{}, { scat: BORDER }] });
  const ev = forced.events.find((e) => e.report && e.report.secondImpact);
  const sum = forced.summary[1];
  global.window = global; global.self = global;
  require(path.join(ROOT, 'career.js'));
  const C = global.PCareer;
  C.reset();
  const c = C.upsert(fb);
  C.applyFight(c.id, sum, forced.result, 1, fa.name, 'Prueba forzada');
  return {
    sis: !!ev, result: forced.result.method, suspensionDays: sum.suspensionDays,
    permanent: c.sisCount, healthySis: healthy.events.some((e) => e.report && e.report.secondImpact)
  };
}

function runChunk(from, to) {
  global.window = global; global.self = global;
  const S = require(path.join(ROOT, 'sim.js'));
  require(path.join(ROOT, 'career.js'));
  const C = global.PCareer;
  C.reset();
  const healthy = C.upsert(Object.assign({}, fa, { name: 'Sano' }));
  const worn = C.upsert(Object.assign({}, fb, { name: 'Reciente' }));
  worn.conc = 5; worn.lastConcTs = Date.now() - 10 * C.DAY_MS; worn.damage = 38;

  const out = {};
  const add = (k, v = 1) => { out[k] = (out[k] || 0) + v; };
  const GENERAL = 16000, BORDER_N = 10000;

  for (let idx = from; idx < to; idx++) {
    if (idx < GENERAL) {
      const rng = S.makeRng(700000 + idx);
      let sc, isWorn;
      // La mayoría de los luchadores llegan recuperados; 3 % conserva secuelas de una conmoción reciente.
      do {
        isWorn = [rng() < 0.03, rng() < 0.03];
        sc = isWorn.map((w) => C.runScatTest(w ? worn : healthy, { rng, carry: w ? { damage: 35 } : undefined }));
      } while (!sc[0].passed || !sc[1].passed);
      const init = sc.map((s, j) => ({
        scat: s,
        careerConcLoad: isWorn[j] ? C.concussionLoad(worn) : 0,
        weakSide: j === 1 && idx % 4 === 0 ? { side: 'R', sev: 60 } : null
      }));
      const sim = S.simulateFight(fa, fb, { seed: 20000 + idx * 13, rounds: 3, init });
      add('fights');
      const border = sc.some((s) => s.borderline);
      if (border) add('mixBorder');
      let hadFr = false, hadSis = false;
      for (const e of sim.events) {
        if (!e.report) continue;
        const r = e.report;
        add('slaps');
        if (r.fractureType) { hadFr = true; add('fractures'); add('fr_' + r.fractureType); }
        if (r.secondImpact) hadSis = true;
        if (e.contact) add('contact_' + e.contact.id);
        if (e.eyePoke) add('eyePokes');
        if (r.eardrum) add('eardrum');
        if (r.dental) add('dental');
        if (r.tmj) add('tmj');
        if (r.lac) add('lac');
        if (r.cerv) add('cerv');
        if (r.symptoms && r.symptoms.loc) add('loc');
      }
      if (hadFr) add('fractureFights');
      if (hadSis) { add('sis'); if (!border) add('sisNonBorder'); }
    } else {
      const j = idx - GENERAL;
      const rng = S.makeRng(900000 + j);
      let sc;
      do { sc = C.runScatTest(worn, { rng, carry: { damage: 35 } }); } while (!sc.passed || !sc.borderline);
      const sideA = j % 2 === 1;
      const init = sideA ? [{ scat: sc }, {}] : [{}, { scat: sc }];
      const sim = S.simulateFight(fa, fb, { seed: 400000 + j * 17, rounds: 3, init });
      add('borderFights');
      if (sim.events.some((e) => e.report && e.report.secondImpact)) add('sisBorder');
    }
  }
  return out;
}

if (!isMainThread) {
  parentPort.postMessage(runChunk(workerData.from, workerData.to));
} else {
  const totalN = 26000;
  const W = Math.max(1, Math.min(6, require('os').cpus().length));
  const total = {};
  let done = 0;
  run();

  function run() {
    for (let w = 0; w < W; w++) {
      const from = Math.floor(totalN * w / W), to = Math.floor(totalN * (w + 1) / W);
      const wk = new Worker(__filename, { workerData: { from, to } });
      wk.on('message', (o) => {
        for (const k of Object.keys(o)) total[k] = (total[k] || 0) + o[k];
        done++;
        if (done === W) finish();
      });
      wk.on('error', (e) => { console.error(e); process.exit(1); });
    }
  }
  function finish() {
    const n = (k) => total[k] || 0;
    const p = (a, b) => +(100 * n(a) / b).toFixed(3);
    const res = {
      fights: n('fights'), slaps: n('slaps'),
      fractures: { total: n('fractures'), nasal: n('fr_nasal'), dental: n('fr_dental'), mandibular: n('fr_mandibular'), orbital: n('fr_orbital') },
      fracturePct: p('fractures', n('slaps')),
      fractureByTypePct: { nasal: p('fr_nasal', n('slaps')), dental: p('fr_dental', n('slaps')), mandibular: p('fr_mandibular', n('slaps')), orbital: p('fr_orbital', n('slaps')) },
      fractureFights: n('fractureFights'), fractureFightsPct: p('fractureFights', n('fights')),
      borderFights: n('borderFights'), sisBorder: n('sisBorder'), sisBorderPct: p('sisBorder', n('borderFights')),
      mixBorder: n('mixBorder'), mixBorderPct: p('mixBorder', n('fights')),
      sis: n('sis'), sisTotalPct: p('sis', n('fights')), sisNonBorder: n('sisNonBorder'),
      contactPct: { palm: p('contact_palm', n('slaps')), fingers: p('contact_fingers', n('slaps')), cupped: p('contact_cupped', n('slaps')) },
      eyePokes: n('eyePokes'), eyePokePct: p('eyePokes', n('slaps')),
      otherPct: Object.fromEntries(['eardrum', 'dental', 'tmj', 'lac', 'cerv', 'loc'].map((k) => [k, p(k, n('slaps'))])),
      forced: forcedSis()
    };
    console.log(JSON.stringify(res));
  }
}

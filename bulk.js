/* Power Slap Sim v3.4 — «Carga masiva»: analizador de listas pegadas desde Excel/Sheets o CSV.
   Columnas: Nombre, Altura, Peso [, Edad, Grasa, Fuerza, Menton, Experiencia, Mano, Piel]
   Sexo opcional: si la columna 2 es M/F/Masculino/... (o la cabecera dice «Sexo») se usa; si no, el sexo por defecto. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sim.js'));
  else root.PBulk = factory(root.PSim);
})(typeof self !== 'undefined' ? self : this, function (SIM) {
  'use strict';
  const COLS = ['name', 'height', 'weight', 'age', 'bodyFat', 'hand', 'chin', 'exp', 'dom', 'skin'];
  const HEAD = ['Nombre', 'Altura', 'Peso', 'Edad', 'Grasa', 'Fuerza', 'Menton', 'Experiencia', 'Mano', 'Piel'];
  const DEF = { age: 28, bodyFat: 18, hand: 5, chin: 5, exp: 3, dom: 'D', skin: 2 };
  const SKINS = ['muy clara', 'clara', 'media', 'morena', 'oscura', 'muy oscura'];
  const strip = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const HEAD_WORDS = new Set(['nombre', 'name', 'sexo', 'sex', 'genero', 'altura', 'estatura', 'height', 'peso', 'weight']);

  // Divide una línea respetando comillas dobles
  function split(line, d) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"' && cur.trim() === '') { q = true; cur = ''; }
      else if (ch === d) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map((x) => x.trim());
  }
  // Delimitador por línea: tabulador > punto y coma > coma
  // Con coma como separador: si se usa «, » (coma + espacio) entre columnas, la coma pegada entre cifras es decimal
  function splitLine(line, d) {
    if (d === ',' && /,\s/.test(line) && /\d,\d/.test(line)) return split(line.replace(/(\d),(\d)/g, '$1\u0001$2'), ',').map((x) => x.replace(/\u0001/g, ','));
    return split(line, d);
  }
  // Línea «libre» (copiada de una web): separadores · • | — o unidades explícitas de altura y peso
  const FREE_SEP = /[·•|—–]/;
  const B = '(?<![0-9.,])';
  const RX_HM = new RegExp(B + '(\\d[.,]\\d{1,2})\\s*m(?:ts?)?\\b'), RX_HMI = new RegExp(B + '(\\d[.,]\\d{1,2})\\s*m(?:ts?)?\\b', 'i');
  const RX_HCM = new RegExp(B + '(\\d{2,3}(?:[.,]\\d+)?)\\s*cm\\b', 'i');
  const RX_KG = new RegExp(B + '(\\d{2,3}(?:[.,]\\d+)?)\\s*(?:kgs?|kilos?)\\b', 'i'), RX_LB = new RegExp(B + '(\\d{2,3}(?:[.,]\\d+)?)\\s*lbs?\\b', 'i');
  const RX_AGE = new RegExp(B + '(\\d{2})\\s*a(?:ñ|n)os?\\b', 'i');
  // Altura en metros plausible (1,00–2,50): primero «m» minúscula, luego «M»
  function metersOf(line) {
    for (const rx of [RX_HM, RX_HMI]) {
      for (const m of line.matchAll(new RegExp(rx.source, rx.flags + 'g'))) { const v = parseFloat(m[1].replace(',', '.')); if (v >= 1 && v <= 2.5) return Math.round(v * 1000) / 10; }
    }
    return null;
  }
  function isFree(line) {
    if (line.includes('\t')) return false;
    return FREE_SEP.test(line) || ((metersOf(line) != null || RX_HCM.test(line)) && (RX_KG.test(line) || RX_LB.test(line)));
  }
  function parseFree(line, defSex) {
    const f = (x) => parseFloat(x.replace(',', '.'));
    const d = {}; const errs = [];
    let m;
    if ((m = line.match(RX_HCM))) d.height = f(m[1]); else { const hm = metersOf(line); if (hm != null) d.height = hm; }
    if ((m = line.match(RX_KG))) d.weight = f(m[1]); else if ((m = line.match(RX_LB))) d.weight = Math.round(f(m[1]) * 0.45359237 * 10) / 10;
    if ((m = line.match(RX_AGE))) d.age = parseInt(m[1], 10);
    const segs = line.split(/\s*[·•|—–;\t]\s*|\s+-\s+|,\s+/).map((x) => x.trim()).filter(Boolean);
    const sx = segs.map(sexOf).find(Boolean); d.sex = sx || defSex;
    let name = segs[0] || '';
    const k = name.search(/\d/); if (k > 0 && (metersOf(name) != null || RX_HCM.test(name) || RX_KG.test(name))) name = name.slice(0, k);
    name = name.replace(/^[\s\-–—•·*#\d.)]+(?=\D)/, '').replace(/[\s,;:\-–—•·|]+$/, '').trim();
    d.name = name;
    if (!name) errs.push('no se encuentra el nombre al principio de la línea');
    if (d.height == null) errs.push('no se encuentra la altura (p. ej. «1,81 m» o «181 cm»)');
    if (d.weight == null) errs.push('no se encuentra el peso (p. ej. «84 kg» o «185 lb»)');
    return { d, errs, sexGiven: !!sx };
  }
  function delim(line) {
    if (line.includes('\t')) return '\t';
    if (line.includes(';')) return ';';
    return ',';
  }
  // número con unidades opcionales (cm, m, kg, lb, años, %)
  function num(v) {
    let s = strip(v).replace(/\s+/g, '');
    s = s.replace(/(cm|mts?|m|kgs?|kilos?|lbs?|anos?|a|%)\.?$/, '');
    if (!/^-?\d+([.,]\d+)?$/.test(s)) return NaN;
    return parseFloat(s.replace(',', '.'));
  }
  const unitOf = (v) => { const m = strip(v).replace(/\s+/g, '').match(/(cm|mts?|m|kgs?|kilos?|lbs?)\.?$/); return m ? m[1] : ''; };
  function heightOf(v) { let h = num(v); if (!isFinite(h)) return NaN; const u = unitOf(v); if (u.startsWith('m') && h < 3) h *= 100; else if (!u && h > 0 && h <= 2.5) h *= 100; return Math.round(h * 10) / 10; }
  function weightOf(v) { let w = num(v); if (!isFinite(w)) return NaN; if (unitOf(v).startsWith('lb')) w *= 0.45359237; return Math.round(w * 10) / 10; }
  const clampv = (x, a, b) => Math.min(b, Math.max(a, x));
  function sexOf(v) {
    const s = strip(v);
    if (['m', 'masculino', 'hombre', 'h', 'male', 'varon', 'chico'].includes(s)) return 'M';
    if (['f', 'femenino', 'mujer', 'female', 'chica'].includes(s)) return 'F';
    return null;
  }
  function domOf(v) {
    const s = strip(v);
    if (['d', 'derecha', 'diestro', 'diestra', 'r', 'right'].includes(s)) return 'D';
    if (['i', 'izquierda', 'zurdo', 'zurda', 'l', 'left'].includes(s)) return 'I';
    return null;
  }
  function skinOf(v) {
    const s = strip(v);
    const i = SKINS.indexOf(s); if (i >= 0) return i;
    const n = num(v); if (isFinite(n) && Number.isInteger(n)) { if (n >= 1 && n <= 6) return n - 1; if (n === 0) return 0; }
    return null;
  }
  const isHeader = (cells) => cells.slice(0, 4).filter((c) => HEAD_WORDS.has(strip(c))).length >= 2;

  // ¿La columna 2 es un sexo? (true / false). hint: true/false según cabecera, undefined = detectar
  function hasSexCol(cells, hint) {
    if (hint === true || hint === false) return hint;
    const c = cells[1]; if (c == null || c === '') return false;
    if (sexOf(c)) return true;
    // texto no numérico en columna 2 con altura y peso numéricos detrás → sexo mal escrito
    return !isFinite(num(c)) && cells.length >= 4 && isFinite(num(cells[2])) && isFinite(num(cells[3]));
  }
  // Valida/ajusta y calcula. Obligatorios fuera de rango → error; opcionales fuera de rango → se ajustan.
  function finish(d, errs, sexGiven, full) {
    const L = SIM.LIMITS;
    if (d.name && d.name.length > 200) d.name = d.name.slice(0, 200);
    if (isFinite(d.height) && (d.height < L.height[0] || d.height > L.height[1])) errs.push(`altura ${d.height} cm fuera de rango (${L.height[0]}–${L.height[1]} cm)`);
    if (isFinite(d.weight) && (d.weight < L.weight[0] || d.weight > L.weight[1])) errs.push(`peso ${d.weight} kg fuera de rango (${L.weight[0]}–${L.weight[1]} kg)`);
    ['age', 'bodyFat', 'hand', 'chin', 'exp'].forEach((k) => {
      if (d[k] == null || !isFinite(d[k])) { d[k] = DEF[k]; return; }
      d[k] = clampv(k === 'bodyFat' ? d[k] : Math.round(d[k]), L[k][0], L[k][1]);
    });
    if (!d.dom) d.dom = DEF.dom; if (d.skin == null) d.skin = DEF.skin;
    if (errs.length) return { error: errs.join('; ') };
    return { data: SIM.normalize(d), full, sexGiven };
  }
  // Una línea estructurada → { data } o { error }. opts: { defSex, sexCol }
  function parseLine(cells, opts) {
    opts = opts || {};
    const defSex = opts.defSex === 'F' ? 'F' : 'M';
    const errs = [];
    cells = cells.slice();
    while (cells.length && cells[cells.length - 1] === '') cells.pop();
    const d = {};
    let sexGiven = false;
    if (hasSexCol(cells, opts.sexCol)) {
      const raw = cells.splice(1, 1)[0]; sexGiven = true;
      const sx = sexOf(raw); if (!sx) errs.push(`sexo «${raw}» no válido (usa M = Masculino o F = Femenino, o quita la columna)`); d.sex = sx;
    } else d.sex = defSex;
    if (cells.length < 3) return { error: `faltan columnas: se necesitan al menos Nombre, Altura y Peso (hay ${cells.length})` };
    const name = cells[0].trim();
    if (!name) errs.push('falta el nombre');
    d.name = name;
    d.height = heightOf(cells[1]); if (!isFinite(d.height)) errs.push(`altura «${cells[1]}» no es un número`);
    d.weight = weightOf(cells[2]); if (!isFinite(d.weight)) errs.push(`peso «${cells[2]}» no es un número`);
    ['age', 'bodyFat', 'hand', 'chin', 'exp'].forEach((k, j) => { const n = num(cells[3 + j] == null ? '' : cells[3 + j]); d[k] = isFinite(n) ? n : null; });
    const dm = cells[8]; d.dom = (dm && domOf(dm)) || DEF.dom;
    const sk = cells[9]; const sv = sk ? skinOf(sk) : null; d.skin = sv == null ? DEF.skin : sv;
    return finish(d, errs, sexGiven, cells.length > 3);
  }

  function parse(text, opts) {
    opts = opts || {}; let sexCol; // undefined = detectar por línea
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
    const rows = [], errors = []; let header = false; const seen = new Map(); let delims = new Set();
    lines.forEach((raw, i) => {
      const ln = i + 1;
      if (!raw.trim() || raw.trim().startsWith('#')) return;
      if (isFree(raw)) {
        delims.add('libre');
        const fr = parseFree(raw, opts.defSex === 'F' ? 'F' : 'M');
        const r = finish(fr.d, fr.errs, fr.sexGiven, true);
        if (r.error) { errors.push({ line: ln, text: raw, error: r.error }); return; }
        const key = r.data.name.toLowerCase();
        if (seen.has(key)) { errors.push({ line: ln, text: raw, error: `nombre repetido (ya aparece en la línea ${seen.get(key)})` }); return; }
        seen.set(key, ln); rows.push({ line: ln, data: r.data, full: true, sexGiven: r.sexGiven }); return;
      }
      const d = delim(raw); const cells = splitLine(raw, d);
      if (!header && !rows.length && !errors.length && isHeader(cells)) { header = true; sexCol = ['sexo', 'sex', 'genero'].includes(strip(cells[1] || '')); return; }
      delims.add(d);
      const r = parseLine(cells, { defSex: opts.defSex, sexCol });
      if (r.error) { errors.push({ line: ln, text: raw, error: r.error }); return; }
      const key = r.data.name.toLowerCase();
      if (seen.has(key)) { errors.push({ line: ln, text: raw, error: `nombre repetido (ya aparece en la línea ${seen.get(key)})` }); return; }
      seen.set(key, ln);
      rows.push({ line: ln, data: r.data, full: r.full, sexGiven: r.sexGiven });
    });
    return { rows, errors, header, delims: [...delims].map((d) => (d === '\t' ? 'tabulador' : d === ';' ? 'punto y coma' : d === 'libre' ? 'texto libre (· m kg)' : 'coma')) };
  }

  function templateCSV() {
    const rows = [HEAD.join(';'),
      'Carlos Ruiz;1,80;85;29;16;7;6;4;D;Clara',
      'Luis Martín;175;80;;;;;;;',
      'Pedro Gil;190;102;31;20;8;7;3;Izquierda;3',
      'Iván Soto;1,93;110;33;22;8;8;5;D;Morena'];
    return '\uFEFF' + rows.join('\r\n') + '\r\n';
  }
  return { parse, parseLine, parseFree, isFree, sexOf, split, delim, templateCSV, COLS, HEAD, DEF, SKINS };
});

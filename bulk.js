/* Power Slap Sim v3.3 — «Carga masiva»: analizador de listas pegadas desde Excel/Sheets o CSV.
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
  function delim(line) {
    if (line.includes('\t')) return '\t';
    if (line.includes(';')) return ';';
    return ',';
  }
  function num(v) {
    const s = String(v).trim().replace(/\s/g, '');
    if (!/^-?\d+([.,]\d+)?$/.test(s)) return NaN;
    return parseFloat(s.replace(',', '.'));
  }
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
  // Una línea → { data } o { error }. opts: { defSex: 'M'|'F', sexCol: true|false|undefined }
  function parseLine(cells, opts) {
    opts = opts || {};
    const defSex = opts.defSex === 'F' ? 'F' : 'M';
    const L = SIM.LIMITS, errs = [];
    cells = cells.slice();
    while (cells.length && cells[cells.length - 1] === '') cells.pop();
    const d = {};
    let sexGiven = false;
    if (hasSexCol(cells, opts.sexCol)) {
      const raw = cells.splice(1, 1)[0]; sexGiven = true;
      const sx = sexOf(raw); if (!sx) errs.push(`sexo «${raw}» no válido (usa M = Masculino o F = Femenino, o quita la columna)`); d.sex = sx;
    } else d.sex = defSex;
    if (cells.length < 3) return { error: `faltan columnas: se necesitan al menos 3 (Nombre, Altura, Peso) y hay ${cells.length}` };
    if (cells.length > COLS.length) errs.push(`hay ${cells.length} columnas; el máximo es ${COLS.length}`);
    const name = cells[0].trim();
    if (!name) errs.push('falta el nombre'); else if (name.length > 32) errs.push('el nombre tiene más de 32 caracteres');
    d.name = name;
    let h = num(cells[1]);
    if (!isFinite(h)) errs.push(`altura «${cells[1]}» no es un número`);
    else { if (h > 0 && h <= 2.5) h = Math.round(h * 1000) / 10; if (h < L.height[0] || h > L.height[1]) errs.push(`altura ${cells[1]} fuera de rango (${L.height[0]}–${L.height[1]} cm o 1,40–2,15 m)`); }
    d.height = h;
    const w = num(cells[2]);
    if (!isFinite(w)) errs.push(`peso «${cells[2]}» no es un número`);
    else if (w < L.weight[0] || w > L.weight[1]) errs.push(`peso ${cells[2]} fuera de rango (${L.weight[0]}–${L.weight[1]} kg)`);
    d.weight = w;
    const opt = [['age', 'edad', 'age', true], ['bodyFat', 'grasa', 'bodyFat', false], ['hand', 'fuerza', 'hand', true], ['chin', 'mentón', 'chin', true], ['exp', 'experiencia', 'exp', true]];
    opt.forEach(([k, lbl, lim, int], j) => {
      const raw = cells[3 + j]; if (raw == null || raw === '') { d[k] = DEF[k]; return; }
      const n = num(raw);
      if (!isFinite(n)) { errs.push(`${lbl} «${raw}» no es un número`); return; }
      if (int && !Number.isInteger(n)) { errs.push(`${lbl} «${raw}» debe ser un número entero`); return; }
      if (n < L[lim][0] || n > L[lim][1]) { errs.push(`${lbl} ${raw} fuera de rango (${L[lim][0]}–${L[lim][1]})`); return; }
      d[k] = n;
    });
    const dm = cells[8]; if (dm == null || dm === '') d.dom = DEF.dom; else { const v = domOf(dm); if (!v) errs.push(`mano «${dm}» no válida (usa D = derecha o I = izquierda)`); else d.dom = v; }
    const sk = cells[9]; if (sk == null || sk === '') d.skin = DEF.skin; else { const v = skinOf(sk); if (v == null) errs.push(`piel «${sk}» no válida (1–6 o Muy clara, Clara, Media, Morena, Oscura, Muy oscura)`); else d.skin = v; }
    if (errs.length) return { error: errs.join('; ') };
    const n = SIM.normalize(d); // aplica también la antropometría calculada (cuello, brazo, mano)
    return { data: n, full: cells.length > 3, sexGiven };
  }

  function parse(text, opts) {
    opts = opts || {}; let sexCol; // undefined = detectar por línea
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
    const rows = [], errors = []; let header = false; const seen = new Map(); let delims = new Set();
    lines.forEach((raw, i) => {
      const ln = i + 1;
      if (!raw.trim() || raw.trim().startsWith('#')) return;
      const d = delim(raw); const cells = split(raw, d);
      if (!header && !rows.length && !errors.length && isHeader(cells)) { header = true; sexCol = ['sexo', 'sex', 'genero'].includes(strip(cells[1] || '')); return; }
      delims.add(d);
      const r = parseLine(cells, { defSex: opts.defSex, sexCol });
      if (r.error) { errors.push({ line: ln, text: raw, error: r.error }); return; }
      const key = r.data.name.toLowerCase();
      if (seen.has(key)) { errors.push({ line: ln, text: raw, error: `nombre repetido (ya aparece en la línea ${seen.get(key)})` }); return; }
      seen.set(key, ln);
      rows.push({ line: ln, data: r.data, full: r.full, sexGiven: r.sexGiven });
    });
    return { rows, errors, header, delims: [...delims].map((d) => (d === '\t' ? 'tabulador' : d === ';' ? 'punto y coma' : 'coma')) };
  }

  function templateCSV() {
    const rows = [HEAD.join(';'),
      'Carlos Ruiz;1,80;85;29;16;7;6;4;D;Clara',
      'Luis Martín;175;80;;;;;;;',
      'Pedro Gil;190;102;31;20;8;7;3;Izquierda;3',
      'Iván Soto;1,93;110;33;22;8;8;5;D;Morena'];
    return '\uFEFF' + rows.join('\r\n') + '\r\n';
  }
  return { parse, parseLine, sexOf, split, delim, templateCSV, COLS, HEAD, DEF, SKINS };
});

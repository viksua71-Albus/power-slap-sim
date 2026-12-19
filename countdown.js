/* Power Slap Sim v4.4 — Cuenta atrás épica del torneo en horario peninsular español (Europe/Madrid · CET/CEST). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PCountdown = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TZ = 'Europe/Madrid';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = (n) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

  const partsFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });

  function madridWallParts(utcMs) {
    const p = {};
    partsFmt.formatToParts(new Date(utcMs)).forEach((x) => { if (x.type !== 'literal') p[x.type] = +x.value; });
    return p;
  }

  // Convierte una fecha (YYYY-MM-DD) y hora (HH:MM) en Europe/Madrid al instante UTC exacto (ms),
  // independiente de la zona horaria del navegador (Canarias, UTC, etc.) y respetando CET (UTC+1) y CEST (UTC+2).
  function madridToUtcTs(dateStr, timeStr) {
    const dm = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const tm = String(timeStr || '').trim().match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (!dm || !tm) return null;
    const y = +dm[1], m = +dm[2], d = +dm[3], H = +tm[1], M = +tm[2], S = +(tm[3] || 0);
    const targetWallUtc = Date.UTC(y, m - 1, d, H, M, S);
    let guess = targetWallUtc - 3600000; // estimación inicial CET
    for (let i = 0; i < 3; i++) {
      const p = madridWallParts(guess);
      const wallAtGuess = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      const delta = targetWallUtc - wallAtGuess;
      if (delta === 0) break;
      guess += delta;
    }
    return guess;
  }

  // Devuelve 'CET' (invierno, UTC+1) o 'CEST' (verano, UTC+2) para el instante dado en Europe/Madrid
  function madridZoneLabel(utcMs) {
    const p = madridWallParts(utcMs);
    const wallUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offMin = Math.round((wallUtc - utcMs) / 60000);
    return offMin >= 120 ? 'CEST' : 'CET';
  }

  // Formato legible en español (horario peninsular)
  function formatMadridFull(utcMs) {
    if (!utcMs || !isFinite(utcMs)) return '—';
    const dStr = new Intl.DateTimeFormat('es-ES', {
      timeZone: TZ, weekday: 'long', day: 'numeric', month: 'short', year: 'numeric'
    }).format(new Date(utcMs));
    const tStr = new Intl.DateTimeFormat('es-ES', {
      timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).format(new Date(utcMs));
    const cap = dStr.charAt(0).toUpperCase() + dStr.slice(1);
    return `${cap} · ${tStr} (hora peninsular · ${madridZoneLabel(utcMs)})`;
  }

  function nowMadridStr(nowMs) {
    const ts = nowMs || Date.now();
    const t = new Intl.DateTimeFormat('es-ES', {
      timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).format(new Date(ts));
    return `${t} (${madridZoneLabel(ts)})`;
  }

  // Sugerencia por defecto para el formulario: hoy o mañana a las 21:00 hora peninsular
  function defaultInputs(nowMs) {
    const p = madridWallParts((nowMs || Date.now()) + 3600000);
    const dateStr = `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
    return { dateStr, timeStr: '21:00' };
  }

  function parts(targetTs, nowMs) {
    const now = nowMs != null ? nowMs : Date.now();
    const diff = (targetTs || 0) - now;
    if (diff <= 0) return { diff: 0, done: true, urgent: false, d: '00', h: '00', m: '00', s: '00' };
    const totalSec = Math.ceil(diff / 1000);
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return { diff, done: false, urgent: totalSec <= 60, d: pad2(d), h: pad2(h), m: pad2(m), s: pad2(s) };
  }

  function miniText(targetTs, nowMs) {
    const p = parts(targetTs, nowMs);
    if (p.done) return '🔔 ¡HORA DEL COMBATE!';
    return +p.d > 0 ? `⏱ ${p.d}d ${p.h}:${p.m}:${p.s}` : `⏱ ${p.h}:${p.m}:${p.s}`;
  }

  function tilesHTML(p, prefix) {
    const tile = (id, val, lbl, extra) => `<div class="cd-tile ${extra || ''}"><div class="cd-num" id="${prefix}-${id}">${val}</div><div class="cd-lbl">${lbl}</div></div>`;
    return `<div class="cd-grid">
      ${tile('d', p.d, 'DÍAS')}
      <div class="cd-sep" aria-hidden="true">:</div>
      ${tile('h', p.h, 'HORAS')}
      <div class="cd-sep" aria-hidden="true">:</div>
      ${tile('m', p.m, 'MINUTOS')}
      <div class="cd-sep" aria-hidden="true">:</div>
      ${tile('s', p.s, 'SEGUNDOS', 'cd-sec')}
    </div>`;
  }

  function formHTML(cfg, isEdit) {
    const def = defaultInputs();
    const dVal = (cfg && cfg.dateStr) || def.dateStr;
    const tVal = (cfg && cfg.timeStr) || def.timeStr;
    const titleVal = (cfg && cfg.title) || '';
    return `<div class="cd-form" id="cd-form">
      <div class="cd-form-head">
        <b>📅 ${isEdit ? 'Editar fecha y hora del torneo' : 'Programar cuenta atrás del torneo'}</b>
        <span class="muted">Horario peninsular español (Madrid · CET/CEST) · Ahora en Madrid: <b id="cd-madrid-now">${nowMadridStr()}</b></span>
      </div>
      <div class="cd-form-row">
        <label class="field"><span>Fecha</span><input type="date" id="cd-date" value="${esc(dVal)}"></label>
        <label class="field"><span>Hora (peninsular)</span><input type="time" id="cd-time" value="${esc(tVal)}"></label>
        <label class="field wide"><span>Nombre del evento (opcional)</span><input type="text" id="cd-title" maxlength="80" value="${esc(titleVal)}" placeholder="NOCHE DE COMBATE · TORNEO POWER SLAP"></label>
        <div class="cd-form-btns">
          <button class="btn primary" id="cd-save" type="button">🔥 Activar cuenta atrás</button>
          ${isEdit ? '<button class="btn ghost" id="cd-cancel" type="button">Cancelar</button>' : ''}
        </div>
      </div>
      <div class="errmsg hidden" id="cd-err" role="alert"></div>
    </div>`;
  }

  function bannerHTML(cfg, opts) {
    opts = opts || {};
    if (!cfg || !cfg.targetTs) {
      return `<div class="panel cd-prompt" id="cd-banner">${formHTML(null, false)}</div>`;
    }
    const p = parts(cfg.targetTs);
    const title = (cfg.title && cfg.title.trim()) || (opts.tourneySize ? `NOCHE DE COMBATE · TORNEO DE ${opts.tourneySize} LUCHADORES` : 'NOCHE DE COMBATE · TORNEO POWER SLAP');
    const kicker = p.done ? '🔔 ¡EVENTO EN DIRECTO!' : p.urgent ? '⚡ ¡ÚLTIMOS SEGUNDOS PARA EL COMBATE!' : 'PRÓXIMO EVENTO · CUENTA ATRÁS OFICIAL';
    const cls = p.done ? 'is-live' : p.urgent ? 'is-urgent' : '';
    return `<div class="cd-hero ${cls}" id="cd-banner">
      <div class="cd-sheen" aria-hidden="true"></div>
      <div class="cd-top">
        <div class="cd-kicker" id="cd-kicker"><span class="cd-dot"></span><span id="cd-kicker-txt">${kicker}</span></div>
        <div class="cd-acts">
          <button class="btn small" id="cd-fs-btn" type="button" title="Mostrar cuenta atrás a pantalla completa">🖥 Pantalla completa</button>
          <button class="btn small ghost" id="cd-edit-btn" type="button">✏ Editar fecha</button>
          <button class="btn small ghost" id="cd-del-btn" type="button" title="Quitar cuenta atrás">✖ Quitar</button>
        </div>
      </div>
      <div class="cd-title">${esc(title)}</div>
      <div class="cd-date-sub">📅 ${esc(formatMadridFull(cfg.targetTs))}</div>
      ${tilesHTML(p, 'cd')}
      <div class="cd-live-msg ${p.done ? '' : 'hidden'}" id="cd-live-msg">🔔 ¡HORA DEL COMBATE! EL TORNEO HA COMENZADO</div>
      ${opts.editing ? formHTML(cfg, true) : ''}
    </div>`;
  }

  function fullscreenHTML(cfg, opts) {
    opts = opts || {};
    if (!cfg || !cfg.targetTs) return '';
    const p = parts(cfg.targetTs);
    const title = (cfg.title && cfg.title.trim()) || (opts.tourneySize ? `NOCHE DE COMBATE · TORNEO DE ${opts.tourneySize} LUCHADORES` : 'NOCHE DE COMBATE · TORNEO POWER SLAP');
    const kicker = p.done ? '🔔 ¡EVENTO EN DIRECTO!' : p.urgent ? '⚡ ¡ÚLTIMOS SEGUNDOS!' : 'POWER SLAP SIM · CUENTA ATRÁS OFICIAL';
    const cls = p.done ? 'is-live' : p.urgent ? 'is-urgent' : '';
    return `<div class="cd-fs-inner ${cls}" id="cdfs-box">
      <button class="btn ghost cd-fs-close" id="cd-fs-close" type="button">✖ Salir de pantalla completa (Esc)</button>
      <div class="cd-kicker"><span class="cd-dot"></span><span id="cdfs-kicker-txt">${kicker}</span></div>
      <div class="cd-fs-brand">✋ POWER SLAP SIM</div>
      <div class="cd-fs-title">${esc(title)}</div>
      <div class="cd-fs-date">📅 ${esc(formatMadridFull(cfg.targetTs))}</div>
      ${tilesHTML(p, 'cdfs')}
      <div class="cd-live-msg ${p.done ? '' : 'hidden'}" id="cdfs-live-msg">🔔 ¡HORA DEL COMBATE! EL TORNEO HA COMENZADO</div>
      <div class="cd-fs-foot">Hora peninsular actual (Madrid): <b id="cdfs-madrid-now">${nowMadridStr()}</b></div>
    </div>`;
  }

  return { TZ, madridToUtcTs, madridZoneLabel, formatMadridFull, nowMadridStr, defaultInputs, parts, miniText, bannerHTML, fullscreenHTML };
});

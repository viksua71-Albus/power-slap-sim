/* Power Slap Sim v5.0 — sonido sintetizado (Web Audio), ambiente de arena y locutor en español (solo salida de voz, sin micrófono). */
(function (root) {
  'use strict';
  let ctx = null, on = true, announcer = false, master = null, live = [];
  function out(c) { if (!master) { master = c.createGain(); master.connect(c.destination); } return master; }
  function track(n) { live.push(n); n.onended = () => { live = live.filter((x) => x !== n); }; }
  try { on = localStorage.getItem('psim.sound') !== '0'; } catch (e) { /* ignorar */ }
  try { announcer = localStorage.getItem('psim.announcer') === '1'; } catch (e) { /* ignorar */ }

  function ac() {
    if (!on) return null;
    const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return null;
    if (!ctx) { try { ctx = new AC(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function slap(force) {
    const c = ac(); if (!c) return;
    const t = c.currentTime, vol = Math.min(1, 0.25 + force / 7000);
    const len = Math.floor(c.sampleRate * 0.22), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const n = c.createBufferSource(); n.buffer = buf;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800 + Math.random() * 600; bp.Q.value = 0.7;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    n.connect(bp).connect(g).connect(out(c)); track(n); n.start(t);
    const o = c.createOscillator(), og = c.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    og.gain.setValueAtTime(vol * 0.8, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(og).connect(out(c)); track(o); o.start(t); o.stop(t + 0.16);
  }

  function beep(freq, dur, vol) {
    const c = ac(); if (!c) return;
    const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = freq || 1000;
    g.gain.setValueAtTime(vol || 0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + (dur || 0.08));
    o.connect(g).connect(out(c)); track(o); o.start(t); o.stop(t + (dur || 0.08) + 0.02);
  }

  function bell() { [880, 1320, 1760].forEach((f, i) => beep(f, 1.2 - i * 0.3, 0.12 / (i + 1))); }

  // Ambiente de arena sintetizado: 'roar' (impacto/KO), 'boo' (falta), 'cheer' (victoria/campeón), 'drumroll' (final/título)
  function crowd(kind) {
    const c = ac(); if (!c) return;
    const t = c.currentTime;
    const dur = kind === 'cheer' ? 2.1 : kind === 'roar' ? 1.5 : kind === 'drumroll' ? 1.3 : 1.1;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    // Ruido rosa aproximado para textura natural de público
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048;
      d[i] = (b0 + b1 + b2 + w * 0.08) * 1.6;
    }
    const n = c.createBufferSource(); n.buffer = buf;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass';
    const g = c.createGain();
    if (kind === 'boo') {
      bp.frequency.setValueAtTime(340, t); bp.frequency.linearRampToValueAtTime(240, t + dur); bp.Q.value = 1.8;
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.28, t + 0.18); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    } else if (kind === 'drumroll') {
      bp.frequency.setValueAtTime(160, t); bp.Q.value = 1.2;
      g.gain.setValueAtTime(0.02, t); g.gain.linearRampToValueAtTime(0.26, t + dur * 0.85); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    } else if (kind === 'cheer') {
      bp.frequency.setValueAtTime(920, t); bp.frequency.linearRampToValueAtTime(1280, t + 0.5); bp.Q.value = 0.85;
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.32, t + 0.25); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    } else {
      bp.frequency.setValueAtTime(750, t); bp.frequency.exponentialRampToValueAtTime(1350, t + 0.22); bp.frequency.exponentialRampToValueAtTime(620, t + dur); bp.Q.value = 0.9;
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.3, t + 0.12); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    }
    n.connect(bp).connect(g).connect(out(c)); track(n); n.start(t);
  }

  // Locutor con voz en español (Web Speech API, solo salida — nunca micrófono)
  function pickEsVoice() {
    try {
      const vs = root.speechSynthesis && root.speechSynthesis.getVoices ? root.speechSynthesis.getVoices() : [];
      return vs.find((v) => /^es-ES/i.test(v.lang)) || vs.find((v) => /^es/i.test(v.lang)) || null;
    } catch (e) { return null; }
  }
  function stopSpeech() {
    try { if (root.speechSynthesis && root.speechSynthesis.cancel) root.speechSynthesis.cancel(); } catch (e) { /* ignorar */ }
  }
  function speak(text, priority) {
    if (!announcer || !on || !text) return;
    try {
      if (!root.speechSynthesis || typeof root.SpeechSynthesisUtterance !== 'function') return;
      if (priority === 'high') root.speechSynthesis.cancel();
      const u = new root.SpeechSynthesisUtterance(String(text));
      u.lang = 'es-ES'; u.rate = 1.06; u.pitch = 1.0; u.volume = 0.95;
      const v = pickEsVoice(); if (v) u.voice = v;
      root.speechSynthesis.speak(u);
    } catch (e) { /* sin soporte de voz */ }
  }

  // Corta todos los sonidos en curso, locutor y vibración
  function stopAll() {
    live.forEach((n) => { try { n.stop(); } catch (e) { /* ya terminado */ } }); live = [];
    stopSpeech();
    if (navigator.vibrate) { try { navigator.vibrate(0); } catch (e) { /* ignorar */ } }
  }
  function vibrate(p) { if (on && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* ignorar */ } } }

  root.PAudio = {
    get on() { return on; },
    set(v) { on = !!v; try { localStorage.setItem('psim.sound', on ? '1' : '0'); } catch (e) { /* ignorar */ } if (!on) stopSpeech(); else ac(); },
    get announcer() { return announcer; },
    setAnnouncer(v) { announcer = !!v; try { localStorage.setItem('psim.announcer', announcer ? '1' : '0'); } catch (e) { /* ignorar */ } if (!announcer) stopSpeech(); },
    unlock: ac, slap, beep, bell, crowd, speak, stopSpeech, vibrate, stopAll
  };
})(typeof self !== 'undefined' ? self : this);

/* Power Slap Sim — sonido sintetizado (Web Audio) y vibración. Sin archivos y sin micrófono. */
(function (root) {
  'use strict';
  let ctx = null, on = true, master = null, live = [];
  function out(c) { if (!master) { master = c.createGain(); master.connect(c.destination); } return master; }
  function track(n) { live.push(n); n.onended = () => { live = live.filter((x) => x !== n); }; }
  try { on = localStorage.getItem('psim.sound') !== '0'; } catch (e) { /* ignorar */ }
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
  // Corta todos los sonidos en curso y la vibración (botón Reiniciar)
  function stopAll() {
    live.forEach((n) => { try { n.stop(); } catch (e) { /* ya terminado */ } }); live = [];
    if (navigator.vibrate) { try { navigator.vibrate(0); } catch (e) { /* ignorar */ } }
  }
  function vibrate(p) { if (on && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* ignorar */ } } }
  root.PAudio = {
    get on() { return on; },
    set(v) { on = !!v; try { localStorage.setItem('psim.sound', on ? '1' : '0'); } catch (e) { /* ignorar */ } if (on) ac(); },
    unlock: ac, slap, beep, bell, vibrate, stopAll
  };
})(typeof self !== 'undefined' ? self : this);

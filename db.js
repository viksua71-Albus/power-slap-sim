/* Power Slap Sim v3 — almacenamiento persistente en IndexedDB.
   Almacenes: profiles (perfiles de luchador con su carrera), meta (calendario, esquinas, torneo, ajustes), fights (historial de combates). */
(function (root) {
  'use strict';
  const NAME = 'power-slap-sim', VER = 1;
  let dbp = null, available = true;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      if (!root.indexedDB) { reject(new Error('IndexedDB no disponible')); return; }
      const req = root.indexedDB.open(NAME, VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('profiles')) db.createObjectStore('profiles', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('fights')) { const s = db.createObjectStore('fights', { keyPath: 'id' }); s.createIndex('ts', 'ts'); }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB bloqueada'));
    }).catch((e) => { available = false; throw e; });
    return dbp;
  }
  const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
  const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  async function getAll(store) { const db = await open(); return reqP(db.transaction(store, 'readonly').objectStore(store).getAll()); }
  async function getMeta(key) { const db = await open(); const r = await reqP(db.transaction('meta', 'readonly').objectStore('meta').get(key)); return r ? r.value : undefined; }
  async function setMeta(key, value) { const db = await open(); const tx = db.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ key, value }); return done(tx); }

  // Guarda el estado de carrera: perfiles (reemplaza la lista completa) + día
  let chain = Promise.resolve();
  function saveCareer(state) {
    chain = chain.then(async () => {
      const db = await open();
      const tx = db.transaction(['profiles', 'meta'], 'readwrite');
      const ps = tx.objectStore('profiles');
      ps.clear();
      (state.fighters || []).forEach((f) => ps.put(f));
      tx.objectStore('meta').put({ key: 'careerDay', value: state.day });
      return done(tx);
    }).catch((e) => { console.warn('No se pudo guardar en IndexedDB', e); });
    return chain;
  }
  async function loadCareer() {
    const fighters = await getAll('profiles');
    const day = await getMeta('careerDay');
    return { day: isFinite(day) ? day : 1, fighters: fighters || [] };
  }
  async function addFight(rec) {
    try { const db = await open(); const tx = db.transaction('fights', 'readwrite'); tx.objectStore('fights').put(rec); return done(tx); }
    catch (e) { console.warn(e); }
  }
  async function clearFights() { const db = await open(); const tx = db.transaction('fights', 'readwrite'); tx.objectStore('fights').clear(); return done(tx); }
  async function putFights(list) {
    const db = await open(); const tx = db.transaction('fights', 'readwrite'); const s = tx.objectStore('fights');
    (list || []).forEach((f) => s.put(f)); return done(tx);
  }

  // Borra todos los almacenes (perfiles, ajustes, historial) y deja marcada la migración v2 como hecha,
  // para que los datos antiguos de localStorage no vuelvan a aparecer tras «Borrar todo».
  function wipeAll() {
    chain = chain.then(async () => {
      const db = await open();
      const tx = db.transaction(['profiles', 'meta', 'fights'], 'readwrite');
      ['profiles', 'meta', 'fights'].forEach((st) => tx.objectStore(st).clear());
      tx.objectStore('meta').put({ key: 'migratedV2', value: true });
      tx.objectStore('meta').put({ key: 'wipedAt', value: Date.now() });
      return done(tx);
    });
    return chain;
  }
  root.PDB = { wipeAll, open, getAll, getMeta, setMeta, saveCareer, loadCareer, addFight, clearFights, putFights, isAvailable: () => available, NAME };
})(typeof self !== 'undefined' ? self : this);

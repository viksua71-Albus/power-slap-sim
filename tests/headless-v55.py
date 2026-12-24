import os, sys, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = '/workspace/power-slap-sim'
SHOTS = '/workspace/power-slap-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
LIVE = sys.argv[1] if len(sys.argv) > 1 else None
CSV = """Nombre;Altura;Peso;Edad
Víctor Martillo;189;104;30
Raúl Zurdo;185;99;28
Carlos Roca;191;108;33
Elena Furia;174;72;27"""

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw): super().__init__(*a, directory=ROOT, **kw)
    def log_message(self, *a): pass

srv = None
if LIVE: URL = LIVE
else:
    srv = socketserver.TCPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = f'http://127.0.0.1:{srv.server_address[1]}/index.html'

errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary')
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errors.append('CONSOLE ' + m.text) if m.type == 'error' else None)
    pg.goto(URL, wait_until='networkidle')
    badge = pg.locator('.ver').first.inner_text().strip()
    assert badge.startswith('v5.'), badge
    sw = pg.evaluate("async () => (await fetch('sw.js', {cache:'no-store'})).text()")
    assert 'power-slap-sim-v5.' in sw
    hs = lambda: pg.evaluate('Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)')
    assert hs() == 0

    # 2. Motor
    eng = pg.evaluate('''() => {
      const S = window.PSim;
      const A = { name: 'A', sex: 'M', age: 29, weight: 100, height: 188, chin: 5, hand: 8 };
      const B = { name: 'B', sex: 'M', age: 29, weight: 98, height: 186, chin: 4, hand: 8 };
      const out = { kdRose: 0, kdKo: 0, kd108: 0, wearGrows: true, wearReduces: false, aim: {}, stance: {}, rev: {}, seeds: {} };
      for (let seed = 1; seed <= 500; seed++) {
        const s = S.simulateFight(A, B, { rounds: 5, seed });
        const last = {};
        for (const e of s.events) {
          if (e.type === 'slap') {
            if (e.knockdown) { if (e.knockdown.koByCount) { out.kdKo++; out.seeds.ko = out.seeds.ko || seed; } else { out.kdRose++; out.seeds.rose = out.seeds.rose || seed; if (!e.check) throw new Error('KD rose without check'); } }
            if (e.aim) out.aim[e.aim.id] = 1; if (e.stance) out.stance[e.stance.id] = 1;
            if (e.review) { out.rev[e.review.verdict] = 1; out.seeds['rev_' + e.review.verdict] = out.seeds['rev_' + e.review.verdict] || seed; }
            const h = e.hand; if (h) { if (!(h.after >= h.before)) out.wearGrows = false; if (h.powerPct > 0 && h.after > 30) out.wearReduces = true; }
            last[e.striker] = h;
          }
          if (e.type === 'round' && e.knockdown && e.cards.every(c => Math.abs(c[0] - c[1]) >= 2)) out.kd108++;
        }
      }
      return out;
    }''')
    print('ENGINE', eng)
    assert eng['kdRose'] > 0 and eng['kdKo'] > 0 and eng['kd108'] > 0
    assert eng['wearGrows'] and eng['wearReduces']
    assert 'jaw' in eng['aim'] and 'cheek' in eng['aim'] and 'tense' in eng['stance'] and 'yield' in eng['stance']
    for v in ('valid', 'deduct', 'repeat'): assert v in eng['rev'], v

    pg.click('#tabs-top [data-view="setup"]'); pg.click('#btn-bulk'); pg.wait_for_selector('#bulk-text')
    pg.fill('#bulk-text', CSV); pg.uncheck('#bulk-auto-t'); pg.click('#bulk-save'); pg.wait_for_selector('#library .lrow')

    def start(seed):
        pg.click('#tabs-top [data-view="setup"]')
        pg.locator('#library .lrow', has_text='Víctor Martillo').locator('[data-a="red"]').click()
        pg.locator('#library .lrow', has_text='Raúl Zurdo').locator('[data-a="blue"]').click()
        pg.fill('#opt-seed', str(seed)); pg.click('#btn-start'); pg.wait_for_selector('#view-fight.active')

    # find seeds for these two library fighters
    seeds = pg.evaluate('''() => {
      const L = window.PCareer.list();
      const A = L.find(x => x.data.name === 'Víctor Martillo').data, B = L.find(x => x.data.name === 'Raúl Zurdo').data;
      const r = {};
      for (let seed = 1; seed <= 800; seed++) {
        const s = window.PSim.simulateFight(A, B, { rounds: 3, seed });
        const sl = s.events.filter(e => e.type === 'slap');
        const fi = sl.findIndex(e => e.review);
        if (!r.rev && fi >= 0 && !sl.slice(0, fi).some(e => e.review || e.knockdown) && !sl[fi].knockdown) r.rev = seed;
        for (const e of sl) {
          if (!r.rose && e.knockdown && e.knockdown.rose) r.rose = seed;
          if (!r.ko && e.knockdown && e.knockdown.koByCount) r.ko = seed;
                  }
        if (!r.chk && sl[0] && sl[0].check && !sl[0].knockdown && !sl[0].report.symptoms.loc && sl[0].recov && sl[0].recov.end >= 8) r.chk = seed;
        if (!r.tele && sl.length >= 4 && !sl.some(e => e.knockdown)) r.tele = seed;
      }
      return r;
    }''')
    print('SEEDS', seeds)

    # 3 + screenshot 1: telemetría en vivo con puntería/postura y desgaste
    start(seeds.get('tele', 1))
    pg.click('#speed-seg [data-speed="4"]')
    pg.click('#btn-auto')
    pg.wait_for_function("document.querySelectorAll('#telemetry-svg .tele-bar').length >= 3", timeout=90000)
    tele = pg.evaluate('''() => ({ bars: document.querySelectorAll('#telemetry-svg .tele-bar').length, gs: document.querySelectorAll('#telemetry-svg .tele-g').length,
      thr: !!document.querySelector('#telemetry-svg .tele-thr'), vit: document.querySelectorAll('#telemetry-svg .tele-vit').length,
      aim: document.querySelectorAll('#tactic-bar .aim-pill').length, stance: document.querySelectorAll('#tactic-bar .stance-pill').length,
      hand: [...document.querySelectorAll('.hand-ind b')].map(x => x.textContent), logSlaps: document.querySelectorAll('#log li.slap').length })''')
    print('TELE', tele)
    assert tele['bars'] >= 3 and tele['gs'] == tele['bars'] and tele['thr'] and tele['vit'] == 2
    assert tele['aim'] == 1 and tele['stance'] == 1
    assert tele['bars'] <= tele['logSlaps'] + 1
    pg.evaluate("document.querySelector('#btn-auto').click()")  # pausa
    pg.locator('#telemetry-panel').scroll_into_view_if_needed()
    pg.evaluate("window.scrollBy(0, -260)")
    if not LIVE: pg.screenshot(path=f'{SHOTS}/v55-1-arena-telemetry.png', full_page=True)
    pg.click('#btn-skip')
    assert hs() == 0

    def fresh():
        # contexto nuevo: evita que las bajas médicas del combate anterior bloqueen el siguiente
        global pg
        c2 = b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary')
        pg = c2.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text) if m.type == 'error' else None)
        pg.goto(URL, wait_until='networkidle')
        pg.click('#tabs-top [data-view="setup"]'); pg.click('#btn-bulk'); pg.wait_for_selector('#bulk-text')
        pg.fill('#bulk-text', CSV); pg.uncheck('#bulk-auto-t'); pg.click('#bulk-save'); pg.wait_for_selector('#library .lrow')

    # 4a. Knockdown recuperado: sin spoilers durante la cuenta
    if seeds.get('rose'):
        fresh(); start(seeds['rose']); pg.click('#speed-seg [data-speed="2"]'); pg.click('#btn-auto')
        pg.wait_for_selector('#kd-ov:not(.hidden)', timeout=120000)
        st = pg.evaluate('''() => ({ rep: document.querySelector('#report').innerText, log: document.querySelector('#log').innerText, kd: document.querySelector('#kd-num')?.textContent })''')
        low = (st['rep'] + ' ' + st['log']).lower()
        assert 'cuenta de protección en curso' in st['rep'].lower(), st['rep'][-600:]
        for bad in ['se levanta en el', 'ko (cuenta de 10)', 'no se levanta al llegar']:
            assert bad not in low, ('KD SPOILER', bad)
        print('KD mid-count OK, count =', st['kd'])
        if not LIVE: pg.screenshot(path=f'{SHOTS}/v55-2-knockdown-review.png', full_page=True)
        pg.click('#speed-seg [data-speed="4"]')
        pg.wait_for_function("document.querySelector('#log').innerText.includes('se levanta en el')", timeout=60000)
        print('KD resolved OK')
        pg.click('#btn-skip')

    # 4b. Revisión arbitral sin spoilers
    if seeds.get('rev'):
        fresh(); start(seeds['rev']); pg.click('#speed-seg [data-speed="2"]'); pg.click('#btn-auto')
        pg.wait_for_selector('.prep-pill.is-review', timeout=150000)
        st = pg.evaluate('''() => ({ rep: document.querySelector('#report').innerText, log: document.querySelector('#log').innerText })''')
        assert 'Revisión arbitral en curso' in st['rep'], st['rep'][-500:]
        assert 'Revisión arbitral:' not in st['rep'] and 'Revisión arbitral:' not in st['log'], 'REVIEW SPOILER'
        print('REVIEW mid OK')
        pg.wait_for_function("document.querySelector('#log').innerText.includes('Revisión arbitral:')", timeout=30000)
        print('REVIEW resolved OK')
        pg.click('#btn-skip')

    # 4c. chequeo médico sin spoilers (v5.4) sigue vigente
    fresh(); start(seeds.get('chk', 1)); pg.click('#speed-seg [data-speed="2"]')
    pg.click('#btn-next'); pg.wait_for_function('!document.querySelector("#btn-next").disabled', timeout=20000); pg.click('#btn-next')
    try:
        pg.wait_for_function('''() => { const d = document.querySelector('#doc'); return d && !d.classList.contains('hidden') && d.querySelectorAll('#doc-ul li.pend').length > 0; }''', timeout=30000)
        mid = pg.evaluate("() => ({ pend: document.querySelectorAll('#rep-doc-sec .doc-pend').length, curso: document.querySelector('#report').innerText.includes('En curso') })")
        assert mid['pend'] > 0 and mid['curso'], mid
        print('CHECK sync OK', mid)
    except Exception as ex:
        raise AssertionError('CHECK sync failed: ' + str(ex))
    assert hs() == 0
    assert not errors, errors
    b.close()
if srv: srv.shutdown()
print('ALL v5.5 TESTS PASSED')
